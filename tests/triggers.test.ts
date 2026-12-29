import { describe, expect, it } from 'vitest';
import { readTeam } from '../src/analysis/triggers';
import { keeps, simulate, worstCard } from '../src/analysis/simulate';
import type { Card, Deck } from '../src/types';
import { loadData } from './reference';

const { index } = loadData();
const card = (n: string): Card => index.find(n)!;

describe('Auslösende Fähigkeiten', () => {
  it.each([
    ['Impact Tremors', { on: 'etb', hit: 3 }],
    ['Guttersnipe', { on: 'cast', of: 'spell', hit: 6 }],
    ['Krenko, Mob Boss', { on: 'turn', swarm: 1 }],
    ['Kaalia of the Vast', { on: 'turn', put: ['Angel', 'Demon', 'Dragon'] }],
    ["Yuriko, the Tiger's Shadow", { on: 'attacker', of: 'Ninja', hit: 6, cards: 1 }],
    ['Beast Whisperer', { on: 'cast', of: 'Creature', cards: 1 }],
  ])('%s', (name, want) => expect(card(name).trig?.[0]).toMatchObject(want));
  it('liest Team-Boni', () => {
    expect(card('Glorious Anthem').anthem).toBe(1);
    expect(card('Craterhoof Behemoth').overrun).toBe(-1);
    expect(card('Doubling Season').doubleTokens).toBe(1);
  });
  it('ignoriert Auslöser der Gegner', () => {
    expect(readTeam('whenever an opponent casts a spell, create a 1/1 white soldier creature token.', 'X', false).trig).toBeUndefined();
  });
});

describe('Wirkung in den Testpartien', () => {
  const run = (extra: string[], commander = 'Krenko, Mob Boss') => {
    const base = ['Goblin Instigator', 'Mogg War Marshal', 'Dragon Fodder', "Krenko's Command", 'Hordeling Outburst', 'Raging Goblin'];
    const main = [...base.map((n) => ({ card: card(n), qty: 8 })), ...extra.map((n) => ({ card: card(n), qty: 5 })), { card: card('Mountain'), qty: 36 }];
    const have = main.reduce((s, d) => s + d.qty, 0);
    main.push({ card: card('Gray Ogre'), qty: 99 - have });
    const deck: Deck = { name: 'x', commanders: [card(commander)], main, combos: [] };
    return simulate(deck, 500).wonBy.reduce((a, b) => a + b, 0);
  };
  it.each([[['Impact Tremors']], [['Goblin Chieftain']], [['Fervor']], [['Purphoros, God of the Forge']]])('%s beschleunigt ein Token-Deck', (extra) => {
    expect(run(extra)).toBeGreaterThan(run([]));
  });
  it('macht Krenko schneller als einen Commander ohne Fähigkeit', () => {
    expect(run([])).toBeGreaterThan(run([], 'Jedit Ojanen'));
  });
});

describe('Mulligan', () => {
  const hand = (lands: number, ...spells: string[]) => [...Array(lands).fill(card('Forest')), ...spells.map(card)];
  it('behält spielbare Hände und gibt schlechte zurück', () => {
    expect(keeps(hand(3, 'Grizzly Bears', 'Craw Wurm', 'Craw Wurm', 'Craw Wurm'))).toBe(true);
    expect(keeps(hand(2, 'Sol Ring', 'Craw Wurm', 'Craw Wurm', 'Craw Wurm', 'Craw Wurm'))).toBe(true);
    expect(keeps(hand(2, 'Grizzly Bears', 'Craw Wurm', 'Craw Wurm', 'Craw Wurm', 'Craw Wurm'))).toBe(false);
    expect(keeps(hand(6, 'Grizzly Bears'))).toBe(false);
    expect(keeps(hand(3, 'Craw Wurm', 'Craw Wurm', 'Craw Wurm', 'Craw Wurm'))).toBe(false);
  });
  it('legt teure Karten oder überzählige Länder ab', () => {
    const a = hand(3, 'Grizzly Bears', 'Craw Wurm');
    expect(a[worstCard(a)].name).toBe('Craw Wurm');
    const b = hand(5, 'Craw Wurm');
    expect(b[worstCard(b)].land).toBe(1);
  });
});
