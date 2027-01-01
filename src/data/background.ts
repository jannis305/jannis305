import type { Pace } from '../rules/brackets';
import type { Deck } from '../types';
import { botDecks, loadBots, type BotLevel } from './bots';
import type { ComboIndex } from './combos';
import type { CardIndex } from '../import/resolve';
import { paces, type Known } from './results';
import { compute } from './worker';

/** Kurzer Schlüssel für eine Liste, unabhängig von der Reihenfolge der Karten. */
export function listKey(deck: Deck): string {
  const text = `${deck.commanders.map((c) => c.name).sort().join('+')}|${deck.main.map((m) => `${m.qty}${m.card.name}`).sort().join('|')}`;
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}

export type Job = { pace: Deck; from: number; bots?: { level: number; decks: Deck[] }[] } | { pod: Deck[] };
const running = new Map<string, Promise<unknown>>();

/** Rechnet im Hintergrund. Was schon bekannt ist, kommt sofort, mit `again` wird trotzdem neu gerechnet. */
function run<T extends Pace | number[]>(key: string, job: () => Promise<(known: Set<number>) => Job>, again = false): Promise<T> {
  const known = again ? undefined : paces.get(key);
  if (known) return Promise.resolve(known.value as T);
  let p = running.get(key) as Promise<T> | undefined;
  if (!p) {
    p = job().then((make) => compute<T>((has) => ({ id: 0, job: make(has) }))).then((x) => { paces.set(key, x); return x; }).finally(() => running.delete(key));
    running.set(key, p);
  }
  return p;
}

export const knownPace = (key: string, from: number) => paces.get(`${from}:${key}`) as Known<Pace> | undefined;
const pools = new Map<BotLevel, Deck[]>();
export const paceOf = (key: string, deck: Deck, from: number, index: CardIndex, combos: ComboIndex, again = false) => run<Pace>(`${from}:${key}`, async () => {
  const file = await loadBots();
  // Jeder Worker bekommt die Bots nur einmal, jedes Deck braucht dieselben.
  return (known) => ({ pace: deck, from, bots: ([2, 3, 4] as BotLevel[]).filter((b) => b >= from && !known.has(b)).map((level) => {
    known.add(level);
    if (!pools.has(level)) pools.set(level, botDecks(file, level, index, combos));
    return { level, decks: pools.get(level)! };
  }) });
}, again);
export const sharesOf = (decks: Deck[]) => run<number[]>(`pod:${decks.map(listKey).join('-')}`, async () => () => ({ pod: decks }));
