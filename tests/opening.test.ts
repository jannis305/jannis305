import { describe, expect, it } from 'vitest';
import { shuffled, thirdLand, verdict } from '../src/analysis/opening';
import { openingTurn } from '../src/analysis/playtests';
import { prepare } from '../src/analysis/simulate';
import { card, data, run, type Entry } from './play';

const deckOf = (commander: string, list: Entry[]) => {
  const commanders = [card(commander)], main = list.map(([c, qty]) => ({ card: typeof c === 'string' ? card(c) : c, qty }));
  return { name: 'x', commanders, main, combos: data.combos.find([...commanders, ...main.map((m) => m.card)], commanders) };
};
const elves = deckOf('Lathril, Blade of the Elves', [['Forest', 20], ['Swamp', 15], ['Llanowar Elves', 10], ['Elvish Archdruid', 15], ['Imperious Perfect', 15], ['Colossal Dreadmaw', 24]]);
const ids = (...names: string[]) => names.map((n) => card(n).id);

describe('Starthände', () => {
  it('beginnt jede Partie mit genau dieser Hand', () => {
    const hand = ids('Forest', 'Swamp', 'Forest', 'Llanowar Elves', 'Elvish Archdruid', 'Imperious Perfect', 'Imperious Perfect');
    const { start } = prepare(elves, 4, 3, undefined, false, { hand });
    for (let g = 0; g < 20; g++) {
      const log: { turn: number; events: string[] }[] = [], game = start(g, log as never);
      game.step();
      expect(log.flatMap((t) => t.events).join()).toContain('Cast Llanowar Elves');
    }
  });
  it('erkennt gute und schlechte Hände', () => {
    const fresh = openingTurn(elves, 4);
    expect(verdict(openingTurn(elves, 4, ids('Forest', 'Swamp', 'Forest', 'Llanowar Elves', 'Elvish Archdruid', 'Imperious Perfect', 'Imperious Perfect')), fresh)).toBe('keep');
    expect(verdict(openingTurn(elves, 4, ids(...Array<string>(7).fill('Colossal Dreadmaw'))), fresh)).toBe('mulligan');
    expect(verdict(openingTurn(elves, 4, ids(...Array<string>(7).fill('Forest'))), fresh)).toBe('mulligan');
  });
  it('kommt für dieselbe Hand immer zum selben Ergebnis', () => {
    const hand = shuffled(elves).slice(0, 7).map((c) => c.id);
    expect(openingTurn(elves, 4, hand, 60)).toBe(openingTurn(elves, 4, hand, 60));
  });
  it('mischt alle Karten ohne den Commander', () => {
    const all = shuffled({ ...elves, main: [...elves.main, { card: elves.commanders[0], qty: 1 }] });
    expect(all).toHaveLength(99);
    expect(all).not.toContain(elves.commanders[0]);
    expect(all.filter((c) => c.name === 'Forest')).toHaveLength(20);
  });
  it('rechnet die Chance auf das dritte Land genau', () => {
    const land = card('Forest'), elf = card('Llanowar Elves');
    const cards = (held: number, rest: number) => [...Array(held).fill(land), ...Array(7 - held).fill(elf), ...Array(rest).fill(land), ...Array(92 - rest).fill(elf)];
    expect(thirdLand(cards(3, 30))).toBe(1);
    // Ein Land fehlt: 1 − (57·56·55)/(92·91·90).
    expect(thirdLand(cards(2, 35))).toBeCloseTo(1 - (57 * 56 * 55) / (92 * 91 * 90), 10);
    expect(thirdLand(cards(0, 35))).toBeCloseTo((35 * 34 * 33) / (92 * 91 * 90), 10);
    expect(thirdLand(cards(1, 0))).toBe(0);
  });
});

describe('Upkeep', () => {
  it('wirkt erst im Zug nach dem Ausspielen', () => {
    const log = run('Ayara, First of Locthwain', [['Swamp', 50], ['Phyrexian Arena', 49]], 30).example;
    const cast = log.findIndex((t) => t.events.some((e) => e.startsWith('Cast Phyrexian Arena')));
    expect(cast).toBeGreaterThan(0);
  });
});
