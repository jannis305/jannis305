import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BOT_LEVELS, botDecks, tableLevel, type BotFile } from '../src/data/bots';
import { data } from './play';

const file = JSON.parse(readFileSync('public/bots.json', 'utf8')) as BotFile;
const decks = BOT_LEVELS.map((b) => botDecks(file, b, data.index, data.combos));

describe('Bots', () => {
  it('haben je Bracket genug vollständige Decks', () => {
    for (const d of decks) expect(d.length).toBeGreaterThanOrEqual(15);
    for (const d of decks.flat()) {
      expect(d.commanders.length, d.name).toBeGreaterThan(0);
      const size = d.main.reduce((n, x) => n + x.qty, 0) + d.commanders.length;
      expect(size, d.name).toBeGreaterThanOrEqual(96);
      expect(size, d.name).toBeLessThanOrEqual(101);
    }
  });
  it('alle Karten sind noch bekannt', () => expect(file.names.filter((n) => !data.index.find(n))).toEqual([]));
  it('kennen auch Combos mit ihrem Commander', () => {
    for (const name of ['Kinnan', 'Magda', 'Niv-Mizzet', 'The Gitrog Monster', 'Inalla']) {
      const d = decks[3].find((x) => x.name === name)!;
      expect(d.combos.some((c) => c.cards.includes(d.commanders[0].name)), name).toBe(true);
    }
  });
  it('spielen so stark wie der Tisch', () => {
    expect([tableLevel([]), tableLevel([2, 3, 3]), tableLevel([4, 5]), tableLevel([1])]).toEqual([3, 3, 5, 2]);
  });
});
