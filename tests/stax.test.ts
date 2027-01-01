import { describe, expect, it } from 'vitest';
import { tapsOwn } from '../src/analysis/stax';
import { card } from './play';

describe('Stax-Karten lesen', () => {
  it('weiß, wie viel noch enttappt und wen es trifft', () => {
    expect(card('Winter Orb').lock).toEqual({ lands: 1, both: 1, idle: 1 });
    expect(card('Static Orb').lock).toEqual({ rest: 2, both: 1, idle: 1 });
    expect(card('Hokori, Dust Drinker').lock).toEqual({ lands: 1, both: 1 });
    expect(card('Rule of Law').lock).toMatchObject({ once: 1, both: 1 });
    expect(card('Null Rod').lock).toMatchObject({ rocks: 1, both: 1 });
    for (const n of ['Drannith Magistrate', 'Narset, Parter of Veils', 'Thalia, Heretic Cathar', 'Grand Arbiter Augustin IV', 'Grand Abolisher']) expect(card(n).lock?.both, n).toBeUndefined();
  });
  it('erkennt, wer ein eigenes Artefakt jederzeit tappen kann', () => {
    for (const n of ['Urza, Lord High Artificer', 'Clock of Omens', 'Icy Manipulator', 'Relic Barrier', 'Opposition', 'Whirler Rogue']) expect(card(n).stills, n).toBe(1);
    for (const n of ['Sol Ring', 'Winter Orb', 'Derevi, Empyrial Tactician', 'Goblin Welder', 'Cryptolith Rite', 'Tezzeret the Seeker']) expect(card(n).stills, n).toBeUndefined();
    expect(tapsOwn('tap an untapped artifact you control: add {u}. activate only as a sorcery.')).toBe(false);
    expect(tapsOwn('tap two untapped artifact creatures you control: draw a card.')).toBe(false);
  });
});
