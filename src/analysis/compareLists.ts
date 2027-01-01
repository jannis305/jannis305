import type { Card, DeckCard } from '../types';
import type { Analysis } from './score';
import { AXES, AXIS_LABELS } from './weights';

export interface Change { label: string; from: string; to: string; better: boolean | null }

/** Kleinere Unterschiede im Anteil gewonnener Partien können Zufall sein. */
export const CLEAR_SHARE = 0.02;

/** Was sich zwischen zwei Listen ändert. Punkte und Tempo stehen immer da, der Rest nur bei Änderungen. */
export function compareLists(before: Analysis, after: Analysis): { changes: Change[]; clear: boolean; gained: string[]; lost: string[] } {
  // Der Turn, in dem etwa die Hälfte gewonnen ist, zeigt Unterschiede am deutlichsten.
  const turn = Math.min(before.sim.win[1], before.sim.wonBy.length);
  const [a, b] = [before, after].map((x) => x.sim.wonBy[turn - 1]);
  const row = (label: string, from: number | string, to: number | string, better: boolean | null): Change => ({ label, from: String(from), to: String(to), better });
  const up = (x: number, y: number) => (x === y ? null : y > x);
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  const names = (x: Analysis) => new Set(x.combos.map((c) => c.cards.join(' + ')));
  const [had, has] = [names(before), names(after)];
  return {
    changes: [
      row('Score', before.raw, after.raw, up(before.raw, after.raw)),
      row(`Test games won by Turn ${turn}`, pct(a), pct(b), Math.abs(b - a) < CLEAR_SHARE ? null : b > a),
      ...AXES.filter((k) => before.axes[k].score !== after.axes[k].score)
        .map((k) => row(AXIS_LABELS[k], before.axes[k].score, after.axes[k].score, after.axes[k].score > before.axes[k].score)),
      ...(before.bracket.cards === after.bracket.cards ? [] : [row('Lowest legal bracket', before.bracket.cards, after.bracket.cards, null)]),
    ],
    clear: before.raw !== after.raw || Math.abs(b - a) >= CLEAR_SHARE || before.bracket.cards !== after.bracket.cards,
    gained: [...has].filter((x) => !had.has(x)), lost: [...had].filter((x) => !has.has(x)),
  };
}

type Cards = { cards: DeckCard[]; commanders: Card[] };
/** Welche Karten dazugekommen und herausgefallen sind, mit Anzahl, wenn es mehrere gleiche sind. */
export function cardChanges(before: Cards, after: Cards): { added: string[]; removed: string[] } {
  const count = (x: Cards) => {
    const n = new Map<string, number>();
    for (const { card, qty } of x.cards) n.set(card.name, (n.get(card.name) ?? 0) + qty);
    for (const c of x.commanders) if (!n.has(c.name)) n.set(c.name, 1);
    return n;
  };
  const [a, b] = [count(before), count(after)];
  const more = (x: Map<string, number>, y: Map<string, number>) => [...x].map(([name, n]) => [name, n - (y.get(name) ?? 0)] as const)
    .filter(([, n]) => n > 0).map(([name, n]) => (n > 1 ? `${n} ${name}` : name));
  return { added: more(b, a), removed: more(a, b) };
}
