import { describe, expect, it } from 'vitest';
import { readDrip } from '../src/analysis/drip';
import { card } from './play';

describe('Karten pro Zug von liegenden Permanents', () => {
  it('zählt ohne besondere Angabe eine Karte', () => {
    expect(readDrip("at the beginning of each player's draw step, that player draws an additional card.")).toBe(1);
  });
  it('zählt reines Austauschen kaum', () => {
    expect(readDrip("at the beginning of each player's draw step, that player puts the cards in their hand on the bottom of their library in any order, then draws that many cards.")).toBeLessThan(0.5);
    expect(readDrip('whenever this creature attacks, draw a card, then discard a card.')).toBeLessThan(0.5);
  });
  it('füllt die Hand nur auf, wenn es jeden Zug passiert', () => {
    expect(readDrip('at the beginning of your end step, if you have fewer than ten cards in hand, draw cards equal to the difference.')).toBe(3);
    expect(readDrip('when you cast this spell, if you have fewer than seven cards in hand, draw cards equal to the difference.')).toBe(1);
  });
  it('liest die fertigen Karten', () => {
    expect(card("Teferi's Puzzle Box").drip).toBeLessThan(0.5);
    expect(card("Herald's Horn").drip).toBeLessThan(1);
    expect(card('Font of Mythos').drip).toBe(2);
    expect(card('Howling Mine').drip).toBeUndefined();
  });
});
