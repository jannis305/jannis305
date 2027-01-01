import type { Card, Deck } from '../types';
import type { CardIndex } from '../import/resolve';
import type { ComboIndex } from './combos';

/** Die Decks der Bots. Karten stehen als Platz in `names`, mehrfache als [Platz, Anzahl]. */
export interface BotFile { date: string; names: string[]; decks: { b: number; c: number[]; m: (number | [number, number])[] }[] }
/** Bracket, das die Bots spielen. */
export type BotLevel = 2 | 3 | 4 | 5;
export const BOT_LEVELS: BotLevel[] = [2, 3, 4, 5];

let file: Promise<BotFile> | undefined;
/** Lädt die Bots beim ersten Bedarf. Schlägt das fehl, versucht es der nächste Aufruf noch einmal. */
export const loadBots = () => (file ??= fetch('./bots.json').then((r) => { if (!r.ok) throw new Error('bots.json'); return r.json() as Promise<BotFile>; }).catch((e: unknown) => { file = undefined; throw e; }));

export function botDecks(bots: BotFile, level: BotLevel, index: CardIndex, combos: ComboIndex): Deck[] {
  const get = (i: number): Card[] => { const c = index.find(bots.names[i]); return c ? [c] : []; };
  return bots.decks.filter((d) => d.b === level).map((d) => {
    const commanders = d.c.flatMap(get);
    const main = d.m.flatMap((x) => { const [i, qty] = typeof x === 'number' ? [x, 1] : x; return get(i).map((card) => ({ card, qty })); });
    return { name: commanders.map((c) => c.name.split(/,| \/\/ | of | the /)[0]).join(' & '), commanders, main, combos: combos.find([...commanders, ...main.map((m) => m.card)], commanders) };
  });
}

/** Das Bracket, das am besten zu den Decks am Tisch passt. */
export const tableLevel = (brackets: number[]): BotLevel =>
  (brackets.length ? Math.max(2, Math.min(5, Math.round(brackets.reduce((a, b) => a + b, 0) / brackets.length))) : 3) as BotLevel;
