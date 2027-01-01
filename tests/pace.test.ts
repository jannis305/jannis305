import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { measurePace } from '../src/analysis/pace';
import { analyze } from '../src/analysis/score';
import { simulate } from '../src/analysis/simulate';
import { DEFAULTS } from '../src/analysis/weights';
import { botDecks, type BotFile, type BotLevel } from '../src/data/bots';
import { listKey } from '../src/data/background';
import { EARLY_LIMIT, minBracket, withPace } from '../src/rules/brackets';
import { card, data } from './play';
import { loadReference } from './reference';

const ref = loadReference(JSON.parse(readFileSync('tests/reference.json', 'utf8')), data);
const find = (c: string, l: string) => ref.find((r) => r.commander === c && r.level === l)!.deck;
const file = JSON.parse(readFileSync('public/bots.json', 'utf8')) as BotFile;
const pools = new Map<number, ReturnType<typeof botDecks>>();
const bots = (b: number) => { if (!pools.has(b)) pools.set(b, botDecks(file, b as BotLevel, data.index, data.combos)); return pools.get(b)!; };

describe('Bracket mit Sieg-Turn', () => {
  it('ein langsames Deck bleibt, wo es ist', () => {
    const p = measurePace(find('giada-font-of-hope', 'core'), 2, bots);
    expect(p.bracket).toBe(2);
    expect(p.steps).toHaveLength(1);
  });
  it('ein schnelles steigt und wird im nächsten Bracket noch einmal geprüft', () => {
    const p = measurePace(find('kinnan-bonder-prodigy', 'optimized'), 3, bots);
    expect(p.bracket).toBeGreaterThan(3);
    expect(p.steps[0].share).toBeGreaterThanOrEqual(EARLY_LIMIT[3]);
    expect(p.steps.length).toBeGreaterThan(1);
  });
  it('sinkt nie, und Bracket 5 wird nicht geprüft', () => {
    const b = minBracket([card('Winter Orb'), card('Armageddon')], []);
    expect(b.min).toBe(5);
    expect(withPace({ ...b, min: 4, cards: 4 }, { bracket: 2, steps: [] }).min).toBe(4);
    expect(measurePace(find('giada-font-of-hope', 'core'), 5, bots)).toEqual({ bracket: 5, steps: [] });
  });
  it('ändert Punkte und cEDH-Erkennung nicht', () => {
    const d = find('krenko-mob-boss', 'core'), sim = simulate(d, 200);
    const a = analyze(d, DEFAULTS, sim), b = analyze(d, DEFAULTS, sim, { bracket: 4, steps: [] });
    expect([b.raw, b.cedh, b.axes, b.bracket.cards]).toEqual([a.raw, a.cedh, a.axes, a.bracket.min]);
    expect(b.bracket.min).toBe(4);
    expect(b.fine.startsWith('4')).toBe(true);
  });
  it('erkennt dieselbe Liste in anderer Reihenfolge', () => {
    const d = find('krenko-mob-boss', 'core');
    expect(listKey({ ...d, main: [...d.main].reverse() })).toBe(listKey(d));
    expect(listKey({ ...d, main: d.main.slice(1) })).not.toBe(listKey(d));
  });
});
