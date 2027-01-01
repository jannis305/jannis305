import { describe, expect, it } from 'vitest';
import { suggestCards } from '../src/analysis/playtests';
import { candidates } from '../src/analysis/suggestCards';
import type { Deck } from '../src/types';
import { loadData, loadReference } from './reference';
import reference from './reference.json';

const data = loadData();
const find = (n: string) => data.index.find(n)!;
const decks = loadReference(reference as never, data);

describe('Karten vorschlagen', () => {
  const krenko: Deck = { name: 'x', combos: [], commanders: [find('Krenko, Mob Boss')], main: [
    ['Mountain', 36], ['Goblin Warchief', 1], ['Goblin King', 1], ['Goblin Piledriver', 1], ['Skirk Prospector', 1], ['Goblin Matron', 1], ['Mogg War Marshal', 1],
    ['Raging Goblin', 20], ['Shatter', 37]].map(([n, qty]) => ({ card: find(n as string), qty: qty as number })) };
  const pool = candidates(krenko, data.index.cards);
  it('wählt nur erlaubte, messbare Karten in den Farben des Decks', () => {
    expect(pool).toHaveLength(60);
    for (const c of pool) expect([...c.ci].every((x) => x === 'R') && !c.land && !c.gc && !c.banned && !c.wins && !c.counter && !krenko.main.some((d) => d.card === c)).toBe(true);
  });
  it('bevorzugt Karten, die zum Deck passen', () => {
    expect(pool.filter((c) => /Goblin/.test(c.type + (c.kin ?? ''))).length).toBeGreaterThan(20);
    for (const { deck } of decks.slice(0, 5)) expect(new Set(candidates(deck, data.index.cards).map((c) => c.id)).size).toBe(60);
  });
  it('findet die Karten, die das Deck schneller machen', () => {
    const bad = ['Stone Rain', 'Shock', 'Lava Spike', 'Boil'].map(find);
    const names = suggestCards(krenko, [find('Goblin Chieftain'), find('Goblin Lackey'), ...bad], 4, 24).map((x) => x.name);
    expect(names[0]).toMatch(/Goblin Chieftain|Goblin Lackey/);
    for (const b of bad) expect(names).not.toContain(b.name);
  });
});
