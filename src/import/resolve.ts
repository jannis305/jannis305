import type { Card, DeckCard } from '../types';
import type { ParsedLine } from './parseDecklist';

export const normalize = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/æ/g, 'ae').replace(/\s*\/+\s*/g, ' / ')
    .replace(/[^a-z0-9/ ]/g, '').replace(/\s+/g, ' ').trim();

export class CardIndex {
  private byName = new Map<string, Card>();
  constructor(readonly cards: Card[]) {
    // Die Kartendatei spart sich die ID, siehe build-card-data.ts.
    for (const c of cards) c.id ??= c.name;
    // Zuerst Hauptnamen, damit Zweitnamen sie nie verdrängen.
    for (const c of cards) this.byName.set(normalize(c.name), c);
    for (const c of cards) for (const a of c.alt ?? []) {
      const k = normalize(a);
      if (!this.byName.has(k)) this.byName.set(k, c);
    }
  }
  find(name: string): Card | undefined {
    const k = normalize(name);
    return this.byName.get(k) ?? this.byName.get(k.split(' / ')[0]);
  }
  suggest(name: string, n = 3): Card[] {
    const k = normalize(name);
    const max = Math.max(2, Math.floor(k.length / 3));
    const hits: [number, Card][] = [];
    for (const [key, card] of this.byName) {
      if (key.startsWith(k) && k.length > 3) { hits.push([0.5, card]); continue; }
      if (Math.abs(key.length - k.length) > max) continue;
      const d = distance(k, key, max);
      if (d <= max) hits.push([d, card]);
    }
    hits.sort((a, b) => a[0] - b[0]);
    return [...new Set(hits.map((h) => h[1]))].slice(0, n);
  }
}

function distance(a: string, b: string, max: number): number {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      best = Math.min(best, cur[j]);
    }
    if (best > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

/** Vorschlag für den Decknamen. Partner stehen beide drin: „Kraum / Tymna“. */
export function deckName(commanders: Pick<Card, 'name'>[]): string {
  const short = commanders.map((c) => c.name.split(/,| \/\/ /)[0]);
  // „Tymna the Weaver“ → „Tymna“, aber nicht „Agent of the Iron Throne“ → „Agent of“.
  return (short.length > 1 ? short.map((n) => n.replace(/(\S+) the .*/, (all, w: string) => (w === 'of' ? all : w))) : short).join(' / ');
}

export interface Unknown { name: string; qty: number; suggestions: Card[] }
export interface Resolved {
  cards: DeckCard[];
  commanders: Card[];
  /** true, wenn der Commander nur geraten ist. */
  guessed: boolean;
  candidates: Card[];
  unknown: Unknown[];
}

export function resolveDeck(lines: ParsedLine[], index: CardIndex): Resolved {
  const merged = new Map<string, DeckCard>();
  const unknown: Unknown[] = [];
  const groups = new Map<number, Card[]>();
  let commanders: Card[] = [];

  for (const l of lines) {
    const card = index.find(l.name);
    if (!card) { unknown.push({ name: l.name, qty: l.qty, suggestions: index.suggest(l.name) }); continue; }
    const have = merged.get(card.id);
    if (have) { if (!l.commander) have.qty += l.qty; } else merged.set(card.id, { card, qty: l.qty });
    if (l.commander && !commanders.includes(card)) commanders.push(card);
    groups.set(l.group, [...(groups.get(l.group) ?? []), card]);
  }

  const cards = [...merged.values()];
  const candidates = cards.map((c) => c.card).filter((c) => c.cmd);
  let guessed = false;
  if (!commanders.length && candidates.length) {
    guessed = true;
    const legalPair = (g: Card[]) =>
      g.length > 0 && g.length <= 2 && g.every((c) => c.cmd) && (g.length === 1 || g.every((c) => c.partner));
    const list = [...groups.values()];
    // Übliche Exporte: Commander allein im ersten oder letzten Block.
    const block = [list[0], list[list.length - 1]].find((g) => g && legalPair(g));
    const identity = new Set(cards.flatMap((c) => [...c.card.ci]));
    const covers = candidates.filter((c) => [...identity].every((x) => c.ci.includes(x)));
    commanders = block ?? [covers[0] ?? candidates[0]];
  }
  return { cards, commanders, guessed, candidates, unknown };
}
