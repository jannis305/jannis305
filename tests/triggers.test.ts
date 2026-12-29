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

describe('Burn', () => {
  it.each([
    ['Lightning Bolt', 'burn', [3, 3]], ['Gray Merchant of Asphodel', 'burn', [6, 2]], ['Exsanguinate', 'burnX', 3],
  ])('%s', (name, key, want) => expect(card(name)[key as 'burn']).toEqual(want));
  it('liest Auslöser durch Gegner', () => {
    expect(card('Fate Unraveler').trig?.[0]).toMatchObject({ rivals: 3, hit: 1, per: 1 });
    expect(card('Roiling Vortex').trig).toEqual([{ on: 'turn', of: '', rivals: 3, hit: 1, per: 1 }]);
    expect(card('Blood Seeker').trig?.[0]).toMatchObject({ rivals: 1.5, hit: 1 });
    expect(card('Rhystic Study').trig).toBeUndefined();
  });
  const ob = (extra: string) => simulate({
    name: 'x', commanders: [card('Ob Nixilis, Captive Kingpin')], combos: [],
    main: [{ card: card('Swamp'), qty: 38 }, { card: card(extra), qty: 12 }, { card: card('Gray Ogre'), qty: 49 }],
  }, 500);
  it('gibt Ob Nixilis Karten, wenn Gegner genau 1 Leben verlieren', () => {
    const plain = ob('Gray Ogre'), pings = ob('Underworld Dreams'), bolts = ob('Lightning Bolt');
    expect(pings.cards).toBeGreaterThan(plain.cards + 2);
    expect(bolts.cards).toBeCloseTo(plain.cards, 0);
    expect(pings.burnShare).toBeGreaterThan(0.1);
    expect(plain.burnShare).toBe(0);
  });
});
