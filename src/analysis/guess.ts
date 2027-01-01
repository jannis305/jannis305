import { minBracket, type BracketResult } from '../rules/brackets';
import type { Card, Combo, Deck, DeckCard } from '../types';
import { MAX_ADJUST } from './weights';

/** Ein Deck ohne Liste: was die Spieler darüber wissen und worauf die Schätzung beruht. */
export interface Guess {
  /** 1 bis 5, oder 0, wenn niemand es weiß. */
  bracket: number;
  theme?: { slug: string; name: string };
  /** Turn, in dem das Deck gewöhnlich gewinnt. */
  turn?: number;
  /** Karten, die jemand im Deck gesehen hat. */
  seen: string[];
  /** Bracket der typischen Liste, 0 = alle zusammen. */
  base: number;
  /** So viele Decks stecken in dieser Liste. */
  decks: number;
  /** Für das Paar gab es keine Liste, sie ist aus denen beider Commander gemischt. */
  mixed?: 1;
  /** Das Deck ist ein Precon, in dem etwa so viele Karten getauscht sind. */
  precon?: { slug: string; name: string; swaps: number };
  /** Die Korrektur aus `shiftOf`. Steht im Deck eine andere, hat sie jemand von Hand gesetzt. */
  auto: number;
  /** So viele Partien des Decks waren bei der letzten Schätzung eingetragen. Nach weiteren fragt die App nach neuen Karten. */
  games?: number;
}

/** Die Brackets, wie EDHREC sie in Adressen nennt. */
const LEVELS = ['', 'exhibition', 'core', 'upgraded', 'optimized', 'cedh'];
/** Spielweisen, die nur in wenigen Decks stecken, ergeben keine brauchbare Liste. */
const THEME_FROM = 10;
/** So viele gesehene Karten passen in eine Schätzung. Wer mehr kennt, schreibt besser die Liste. */
export const MAX_SEEN = 40;

/** Der Name eines Commanders in einer EDHREC-Adresse: „Atraxa, Praetors' Voice“ → „atraxa-praetors-voice“. */
export const slugOf = (names: string[]): string => names.map((n) => n.split(' // ')[0].normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[^a-z0-9 /-]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')).sort().join('-');
/** Zuerst das Bracket, dann die Spielweise. Andersherum gibt es die Seite nicht. */
export const pathOf = (slug: string, bracket: number, theme?: string) => [slug, LEVELS[bracket], theme].filter(Boolean).join('/');

export interface Typical { cards: [name: string, qty: number][]; /** Decks je Bracket, 0 = alle. */ decks: Record<number, number>; themes: { slug: string; name: string; decks: number }[] }

/** Liest eine Seite „Average Deck“. Fremde Daten, deshalb geprüft. Null, wenn keine Liste darin steht. */
export function readTypical(page: unknown, commanders: string[]): Typical | null {
  const x = page as { deck?: { cards?: Record<string, unknown> }; bracket_counts?: Record<string, unknown>; tag_counts?: unknown } | null;
  const front = (n: string) => n.split(' // ')[0], leaders = new Set(commanders.map(front));
  const cards = Object.values(x?.deck?.cards ?? {}).flatMap((l) => (Array.isArray(l) ? l : []))
    .filter((c): c is [string, number] => Array.isArray(c) && typeof c[0] === 'string' && Number(c[1]) > 0 && !leaders.has(front(c[0])))
    .map(([n, q]): [string, number] => [n, Math.min(99, Math.round(q))]);
  if (cards.reduce((s, c) => s + c[1], 0) < 60) return null;
  const decks: Record<number, number> = { 0: 0 };
  for (let b = 1; b <= 5; b++) { decks[b] = Math.max(0, Number(x?.bracket_counts?.[b]) || 0); decks[0] += decks[b]; }
  const themes = (Array.isArray(x?.tag_counts) ? x.tag_counts as Record<string, unknown>[] : [])
    .map((t) => ({ slug: String(t?.slug ?? ''), name: String(t?.value ?? ''), decks: Number(t?.count) || 0 }))
    .filter((t) => /^[a-z0-9-]+$/.test(t.slug) && t.name && t.decks >= THEME_FROM).slice(0, 30);
  return { cards, decks, themes };
}

const KINDS = ['Creature', 'Instant', 'Sorcery', 'Artifact', 'Enchantment', 'Planeswalker'];
const kind = (c: Card) => KINDS.find((k) => c.type.includes(k));
const JOBS: ((c: Card) => unknown)[] = [(c) => c.wipe, (c) => c.counter, (c) => c.removal, (c) => c.tutor, (c) => c.ramp, (c) => c.draw];
const basic = (c: Card) => /^Basic /.test(c.type);
const job = (c: Card) => JOBS.findIndex((fits) => fits(c));
/** Wie schlecht sich eine Karte als Platzhalter für die gesehene eignet. Ähnliche Aufgabe, Art und Kosten halten das Deck im Gleichgewicht. */
const far = (c: Card, s: Card) => (job(c) === job(s) ? 0 : 3) + (kind(c) === kind(s) ? 0 : 2) + Math.min(4, Math.abs(c.mv - s.mv)) * 0.5;

/** Die Karte, die am ehesten für `s` Platz macht: die ähnlichste, bei Ländern eine Basic. Was in `fixed` steht, bleibt. */
export const swapFor = (list: DeckCard[], s: Card, fixed: Set<Card>): DeckCard | undefined => list.filter((x) => Boolean(x.card.land) === Boolean(s.land) && !fixed.has(x.card))
  .sort((a, b) => (s.land ? Number(basic(b.card)) - Number(basic(a.card)) || b.qty - a.qty : far(a.card, s) - far(b.card, s)))[0];

/** Setzt gesehene Karten in die typische Liste ein. Jede verdrängt die ähnlichste Karte, Länder verdrängen Länder. Am Ende sind es mit den Commandern 100. */
export function fitSeen(list: DeckCard[], seen: Card[], size: number): DeckCard[] {
  const out = list.map((x) => ({ ...x })), fixed = new Set(seen);
  const less = (x: DeckCard) => { if (x.qty > 1) x.qty--; else out.splice(out.indexOf(x), 1); };
  for (const s of fixed) {
    if (out.some((x) => x.card === s)) continue;
    const gone = swapFor(out, s, fixed);
    if (gone) less(gone);
    out.push({ card: s, qty: 1 });
  }
  // EDHREC rundet: Mal fehlt eine Karte, mal ist eine zu viel. Die häufigste Basic gleicht es aus.
  const total = () => out.reduce((n, x) => n + x.qty, 0), most = () => out.filter((x) => basic(x.card)).sort((a, b) => b.qty - a.qty)[0];
  while (total() > size) { const b = most(); if (!b) break; less(b); }
  const b = most();
  if (b) b.qty += Math.max(0, size - total());
  return out;
}

/**
 * Mischt die typischen Listen zweier Partner, wenn es für das Paar keine gibt: erst was in beiden steht, dann abwechselnd aus jeder.
 * Beide enthalten nur Karten in den Farben des Paars. Auf die genaue Zahl bringt sie danach `fitSeen`.
 */
export function blend(a: DeckCard[], b: DeckCard[], size: number): DeckCard[] {
  const basic = (x: DeckCard) => /^Basic /.test(x.card.type), land = (x: DeckCard) => Boolean(x.card.land), sum = (l: DeckCard[]) => l.reduce((n, x) => n + x.qty, 0);
  const out: DeckCard[] = [], has = (c: Card) => out.some((x) => x.card === c);
  const merge = (part: (x: DeckCard) => boolean, want: number) => {
    const [p, q] = [a.filter(part), b.filter(part)], both = p.filter((x) => q.some((y) => y.card === x.card));
    const rest = [p, q].map((l) => l.filter((x) => !both.some((y) => y.card === x.card)));
    let left = want;
    const take = (x: DeckCard) => { if (left > 0 && !has(x.card)) { out.push({ card: x.card, qty: 1 }); left--; } };
    both.forEach(take);
    // Aus jeder Liste gleichmäßig verteilt, damit keine Kartenart fehlt.
    const each = rest.map((l, i) => { const n = Math.min(l.length, i ? Math.floor(left / 2) : Math.ceil(left / 2)); return Array.from({ length: n }, (_, k) => l[Math.floor((k * l.length) / n)]); });
    each.flat().forEach(take);
    rest.flat().forEach(take);
  };
  const lands = Math.round((sum(a.filter(land)) + sum(b.filter(land))) / 2), special = Math.round((a.filter((x) => land(x) && !basic(x)).length + b.filter((x) => land(x) && !basic(x)).length) / 2);
  merge((x) => !land(x), size - lands);
  merge((x) => land(x) && !basic(x), special);
  const basics = new Map<Card, number>();
  for (const x of [...a, ...b].filter(basic)) basics.set(x.card, (basics.get(x.card) ?? 0) + x.qty);
  const all = [...basics.values()].reduce((x, y) => x + y, 0), room = size - sum(out);
  for (const [card, n] of basics) { const qty = Math.round((n / all) * room); if (qty) out.push({ card, qty }); }
  return out;
}

/** Die Schätzung als Liste, wie man sie auch einfügen könnte. */
export const guessText = (commanders: Card[], list: DeckCard[]) =>
  `Commander\n${commanders.map((c) => `1 ${c.name}`).join('\n')}\n\nDeck\n${list.map((x) => `${x.qty} ${x.card.name}`).join('\n')}`;

/**
 * Um so viele Punkte weicht ein echtes Deck im Schnitt von der typischen Liste ab.
 * Gemessen an 126 echten Decks mit Bracket-Angabe: Starke typische Listen sind besser gebaut als die meisten Decks, und jeder Turn Unterschied beim Sieg macht rund zwei Punkte aus.
 * Ohne Bracket-Angabe stimmt der Schnitt schon, nur die Streuung ist größer.
 * Danach liegt die Schätzung bei der Hälfte der Decks höchstens 5 Punkte daneben, bei vier von fünf höchstens 11.
 */
export const shiftOf = (raw: number, win: number, { bracket, turn }: Pick<Guess, 'bracket' | 'turn'>): number => {
  const polish = Math.max(0, raw - 44) * (!bracket ? 0 : bracket === 5 ? 0.2 : 0.35), slow = turn === undefined ? 0 : Math.max(-4, Math.min(4, turn - win));
  return Math.max(-MAX_ADJUST, Math.min(MAX_ADJUST, Math.round(-polish - 2 * slow) || 0));
};

/** Das Bracket eines geschätzten Decks: die Angabe der Spieler, außer der Commander oder gesehene Karten verlangen mehr. Was sonst in der typischen Liste steht, zählt nicht. Null, wenn niemand ein Bracket kennt. */
export function guessBracket({ bracket, seen }: Pick<Guess, 'bracket' | 'seen'>, { commanders, main, combos }: Deck): BracketResult | null {
  if (!bracket) return null;
  const facts = [...commanders, ...main.map((m) => m.card).filter((c) => seen.includes(c.name) && !commanders.includes(c))], names = new Set(facts.map((c) => c.name));
  const sure = (c: Combo) => c.extra === 0 && c.cards.every((n) => names.has(n));
  const known = minBracket(facts, combos.filter(sure)), min = Math.max(2, bracket, known.cards);
  return { min, cards: min, reasons: [`You entered Bracket ${bracket}`, ...(known.cards > bracket ? known.reasons : [])] };
}

/** Prüft gespeicherte oder geteilte Angaben. */
export function cleanGuess(x: unknown): Guess | undefined {
  if (typeof x !== 'object' || x === null) return undefined;
  const g = x as Record<string, unknown>, int = (v: unknown, min: number, max: number) => (Number.isInteger(v) && Number(v) >= min && Number(v) <= max ? Number(v) : undefined);
  const t = g.theme as { slug?: unknown; name?: unknown } | undefined, turn = int(g.turn, 1, 20), games = int(g.games, 1, 1e5), p = g.precon as { slug?: unknown; name?: unknown; swaps?: unknown } | undefined;
  return {
    bracket: int(g.bracket, 0, 5) ?? 0, base: int(g.base, 0, 5) ?? 0, decks: int(g.decks, 0, 1e7) ?? 0, ...(g.mixed === 1 ? { mixed: 1 as const } : {}),
    ...(p && typeof p.slug === 'string' && /^[a-z0-9-]{1,80}$/.test(p.slug) && typeof p.name === 'string' ? { precon: { slug: p.slug, name: p.name.slice(0, 80), swaps: int(p.swaps, 0, 99) ?? 0 } } : {}), auto: int(g.auto, -MAX_ADJUST, MAX_ADJUST) ?? 0, ...(turn ? { turn } : {}), ...(games ? { games } : {}),
    ...(t && typeof t.slug === 'string' && /^[a-z0-9-]{1,60}$/.test(t.slug) && typeof t.name === 'string' ? { theme: { slug: t.slug, name: t.name.slice(0, 60) } } : {}),
    seen: Array.isArray(g.seen) ? g.seen.filter((s): s is string => typeof s === 'string').map((s) => s.slice(0, 150)).slice(0, MAX_SEEN) : [],
  };
}
