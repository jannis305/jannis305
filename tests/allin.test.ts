import { describe, expect, it } from 'vitest';
import { simulate } from '../src/analysis/simulate';
import { playPod } from '../src/analysis/podGame';
import { prepare } from '../src/analysis/simulate';
import { card, data, events, without, type Entry } from './play';
import type { Card } from '../src/types';

const deck = (list: Entry[], cmd = 'Tymna the Weaver') => {
  const main = list.map(([c, qty]) => ({ card: typeof c === 'string' ? card(c) : c, qty })), commanders = [card(cmd)];
  return { name: 'x', commanders, main, combos: data.combos.find([...commanders, ...main.map((m) => m.card)], commanders) };
};
/** Beide Hälften der Combo in vielen Exemplaren: Nur das Mana bremst. */
const combo: Entry[] = [["Thassa's Oracle", 15], ['Demonic Consultation', 15]];
const sim = (list: Entry[]) => simulate(deck(list), 600);

describe('Alles auf einen Zug', () => {
  it('liest die Karten aus dem Regeltext', () => {
    for (const n of ['Final Fortune', 'Last Chance', "Warrior's Oath"]) expect(card(n).fortune, n).toBe(1);
    expect(card('Time Warp').fortune).toBeUndefined();
    expect(card('Rain of Filth').filth).toBe(1);
    expect(card('City of Traitors').brittle).toBe(1);
    expect(card('Ancient Tomb').brittle).toBeUndefined();
    expect(card('Tataru Taru').trig).toContainEqual({ on: 'turn', of: '', rivals: 0.5, coins: 1, gold: 1 });
  });
  it('Final Fortune gewinnt einen Zug früher, wenn die Combo bereitliegt', () => {
    const list = (c: string | Card): Entry[] => [...combo, ['Command Tower', 45], [c, 24]], now = sim(list('Final Fortune')), before = sim(list(without('Final Fortune', 'fortune')));
    expect(now.typical).toBeLessThan(before.typical);
  });
  it('Rain of Filth gibt je Land ein Mana und kostet alle Länder, aber nur für den Sieg', () => {
    const list = (c: string | Card): Entry[] => [...combo, ['Command Tower', 45], [c, 24]], now = sim(list('Rain of Filth'));
    expect(now.typical).toBeLessThan(sim(list('Divination')).typical);
    expect(events(now)).toMatch(/Cast Rain of Filth, sacrificing \d lands · |Cast Rain of Filth, sacrificing \d lands\nCombo/);
    // Ohne Combo bleibt die Karte auf der Hand.
    expect(events(sim([['Command Tower', 40], ['Rain of Filth', 20], ['Grizzly Bears', 39]]))).not.toContain('Rain of Filth');
  });
  it('City of Traitors geht mit dem nächsten Land', () => {
    const r = sim([['Command Tower', 30], ['City of Traitors', 10], ['Hill Giant', 59]]);
    const list = (c: string | Card): Entry[] => [['Command Tower', 30], [c, 10], ['Hill Giant', 59]];
    expect(r.typical).toBeGreaterThan(sim(list(without('City of Traitors', 'brittle'))).typical);
  });
  it('am Tisch verliert, wer den Extrazug nicht nutzt', () => {
    const fortune = deck([...combo, ['Command Tower', 45], ['Final Fortune', 24]]), foe = deck([['Island', 45], ['Counterspell', 40], ['Grizzly Bears', 14]], 'Talrand, Sky Summoner');
    const seats = [prepare(fortune, 4, 7, undefined, true), ...[1, 2, 3].map(() => prepare(foe, 4, 7, undefined, true))];
    let lost = 0, extra = 0;
    for (let g = 0; g < 60; g++) { const log = JSON.stringify(playPod(seats, g, ['A', 'B', 'C', 'D'])); if (log.includes('Loses to Final Fortune')) lost++; if (log.includes('Extra turn')) extra++; }
    expect(lost).toBeGreaterThan(0);
    expect(extra).toBeGreaterThan(lost);
  });
});
