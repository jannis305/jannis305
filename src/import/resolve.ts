import type { Card, DeckCard } from '../types';
import type { ParsedLine } from './parseDecklist';

export const normalize = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/æ/g, 'ae').replace(/\s*\/+\s*/g, ' / ')
    .replace(/[^a-z0-9/ ]/g, '').replace(/\s+/g, ' ').trim();

/** Dürfen diese beiden zusammen Commander sein? */
export function paired(a: Card, b: Card): boolean {
  const x = a.partner, y = b.partner, name = (c: Card) => c.name.split(' // ')[0];
  if (!x || !y || a === b) return false;
  if (x.startsWith('with:') || y.startsWith('with:')) return x === `with:${name(b)}` || y === `with:${name(a)}`;
  const halves = [['choose', 'background'], ['companion', 'doctor']];
  for (const h of halves) if (h.includes(x) || h.includes(y)) return h.includes(x) && h.includes(y) && x !== y;
  return x === y;
}

/** Name und Zweitnamen einer Zeile der Kartendatei, ohne die ganze Karte zu lesen. */
function namesIn(line: string): [name: string, alt: string[]] {
  const end = line.indexOf('"', 9), slash = line.indexOf('\\');
  if (!line.startsWith('{"name":"') || (slash > 0 && slash < end)) { const c = read(line); return [c.name, c.alt ?? []]; }
  const alt = line.indexOf('"alt":[', end);
  return [line.slice(9, end), alt < 0 ? [] : JSON.parse(line.slice(alt + 6, line.indexOf(']', alt) + 1)) as string[]];
}
const read = (line: string) => JSON.parse(line.endsWith(',') ? line.slice(0, -1) : line) as Card;

/**
 * Alle Karten, nach Namen auffindbar. Die Datei hat eine Karte je Zeile, die beliebten zuerst.
 * Beim Öffnen der App liest sie nur so weit, bis die Karten der Decks gefunden sind, und packt nur diese aus.
 */
export class CardIndex {
  private lines: string[] = [];
  private known: (Card | undefined)[];
  /** Die Namen genau wie gedruckt, bis zur Zeile `seen`. In der Datei gehört jeder Name nur einer Karte, in einer Liste geht der Hauptname vor. */
  private printed = new Map<string, number>();
  private other = new Map<string, number>();
  private seen = 0;
  /** So viele Karten sind der Reihe nach ausgepackt. */
  private full = 0;
  private loose?: Map<string, number>;
  private plain?: [name: string, i: number][];
  /** Stand der Kartendaten. */
  readonly date: string = '';
  constructor(source: Card[] | string) {
    if (typeof source === 'string') {
      this.lines = source.split('\n');
      this.date = /"date":"([^"]*)"/.exec(this.lines.shift()!)?.[1] ?? '';
      this.lines.pop();
      this.known = new Array<undefined>(this.lines.length);
    } else this.known = source;
  }
  /** Die Zeile mit diesem Namen. Liest weiter, bis er gefunden ist. */
  private line(name: string): number | undefined {
    const unique = this.lines.length > 0, have = this.printed.get(name) ?? (unique ? this.other.get(name) : undefined);
    if (have !== undefined) return have;
    while (this.seen < this.known.length) {
      const i = this.seen++, c = this.known[i], [own, alt] = c ? [c.name, c.alt ?? []] : namesIn(this.lines[i]);
      if (!this.printed.has(own)) this.printed.set(own, i);
      for (const a of alt) if (!this.other.has(a)) this.other.set(a, i);
      if (own === name || (unique && alt.includes(name))) return i;
    }
    return this.other.get(name);
  }
  private at(i: number): Card {
    const c = this.known[i] ?? read(this.lines[i]);
    // Die Kartendatei spart sich die ID, siehe build-card-data.ts.
    c.id ??= c.name;
    return (this.known[i] = c);
  }
  /** Alle Karten, für die Suche. */
  get cards(): Card[] {
    for (; this.full < this.known.length; this.full++) this.at(this.full);
    return this.known as Card[];
  }
  /** Ohne Akzente, Satzzeichen und Großbuchstaben. Entsteht erst, wenn jemand einen Namen anders schreibt. */
  private get byName() {
    if (this.loose) return this.loose;
    this.line('');
    this.loose = new Map();
    for (const names of [this.printed, this.other]) for (const [name, i] of names) {
      const k = normalize(name);
      // Von japanischen Namen bleibt hier nichts übrig. Sie gelten nur genau so, wie sie gedruckt sind.
      if (k && !this.loose.has(k)) this.loose.set(k, i);
    }
    return this.loose;
  }
  find(name: string): Card | undefined {
    // Manche Exporte trennen die Seiten einer Karte mit nur einem Strich.
    const exact = this.line(name.replace(/ \/ /, ' // '));
    if (exact !== undefined) return this.at(exact);
    const k = normalize(name);
    const i = this.byName.get(k) ?? this.byName.get(k.split(' / ')[0]);
    return i === undefined ? undefined : this.at(i);
  }
  /** Alle Hauptnamen. */
  names(): Iterable<string> { this.line(''); return this.printed.keys(); }
  /** Karten, deren Hauptname einen Rang unter 9 bekommt, in der Reihenfolge der Datei. */
  search(rank: (name: string) => number): [number, Card][] {
    this.line('');
    this.plain ??= [...this.printed].map(([name, i]) => [normalize(name), i]);
    return this.plain.flatMap(([name, i]) => { const r = rank(name); return r < 9 ? [[r, this.at(i)]] : []; });
  }
  suggest(name: string, n = 3): Card[] {
    const k = normalize(name);
    const max = Math.max(2, Math.floor(k.length / 3));
    const hits: [number, number][] = [];
    for (const [key, card] of this.byName) {
      if (key.startsWith(k) && k.length > 3) { hits.push([0.5, card]); continue; }
      if (Math.abs(key.length - k.length) > max) continue;
      const d = distance(k, key, max);
      if (d <= max) hits.push([d, card]);
    }
    hits.sort((a, b) => a[0] - b[0]);
    return [...new Set(hits.map((h) => h[1]))].slice(0, n).map((i) => this.at(i));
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
      g.length > 0 && g.length <= 2 && g.every((c) => c.cmd) && (g.length === 1 || paired(g[0], g[1]));
    const list = [...groups.values()];
    // Übliche Exporte: Commander allein im ersten oder letzten Block.
    const block = [list[0], list[list.length - 1]].find((g) => g && legalPair(g));
    const identity = new Set(cards.flatMap((c) => [...c.card.ci]));
    const covers = (g: Card[]) => [...identity].every((x) => g.some((c) => c.ci.includes(x)));
    const single = candidates.find((c) => covers([c]) && c.partner !== 'background');
    // Passt keiner allein zu den Farben der Liste, sind es oft zwei Partner.
    const two = block || single ? undefined : candidates.flatMap((a, i) => candidates.slice(i + 1).filter((b) => paired(a, b)).map((b) => [a, b])).find(covers);
    commanders = block ?? (single ? [single] : two ?? [candidates[0]]);
  }
  return { cards, commanders, guessed, candidates, unknown };
}
