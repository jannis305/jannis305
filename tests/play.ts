import { expect } from 'vitest';
import { simulate } from '../src/analysis/simulate';
import type { Card } from '../src/types';
import { anyColor, loadData } from './reference';

export const data = loadData();
export const { index } = data;
export const card = anyColor(data);
export type Entry = [string | Card, number];
export const run = (cmd: string | Card, cards: Entry[], n = 400) => simulate({
  name: 'x', combos: [], commanders: [typeof cmd === 'string' ? card(cmd) : cmd],
  main: cards.map(([c, qty]) => ({ card: typeof c === 'string' ? card(c) : c, qty })),
}, n);
export const events = (r: ReturnType<typeof run>) => r.example.flatMap((t) => t.events).join('\n');
/** Mit diesen Merkmalen des Commanders gewinnt das Deck früher. */
export const faster = (cmd: string, keys: (keyof Card)[], list: Entry[]) => expect(run(cmd, list).typical).toBeLessThan(run(without(cmd, ...keys), list).typical);
/** Dieselbe Karte ohne bestimmte Merkmale, zum Vergleich. */
export const without = (n: string, ...keys: (keyof Card)[]): Card => { const c = { ...card(n) }; for (const k of keys) delete c[k]; return c; };
