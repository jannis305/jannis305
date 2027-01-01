import { describe, expect, it } from 'vitest';
import { binding, tapsOwn } from '../src/analysis/stax';
import { card } from './play';

describe('Stax-Karten lesen', () => {
  it('weiß, wie viel noch enttappt und wen es trifft', () => {
    expect(card('Winter Orb').lock).toEqual({ lands: 1, both: 1, idle: 1 });
    expect(card('Static Orb').lock).toEqual({ rest: 2, wake: 1, both: 1, idle: 1 });
    expect(card('Hokori, Dust Drinker').lock).toEqual({ lands: 1, both: 1 });
    expect(card('Rule of Law').lock).toMatchObject({ once: 1, both: 1 });
    expect(card('Null Rod').lock).toMatchObject({ rocks: 1, both: 1 });
    for (const n of ['Drannith Magistrate', 'Narset, Parter of Veils', 'Thalia, Heretic Cathar', 'Grand Arbiter Augustin IV', 'Grand Abolisher']) expect(card(n).lock?.both, n).toBeUndefined();
  });
  it('liest, was getappt bleibt, getappt kommt und nichts auslöst', () => {
    expect(card('Stasis').lock).toMatchObject({ wake: 0 });
    expect(card('Intruder Alarm').lock?.wake).toBeUndefined();
    for (const n of ['Authority of the Consuls', 'Blind Obedience', 'Urabrask the Hidden']) expect(card(n).lock, n).toEqual({ dazed: 1 });
    expect(card('Torpor Orb').lock).toEqual({ hollow: 1, both: 1 });
    expect(card('Elesh Norn, Mother of Machines').lock).toEqual({ hollow: 2 });
    expect(card('Winter Moon').lock).toEqual({ moon: 1, both: 1 });
    expect(card('Aura of Silence').lock).toEqual({ toll: 1 });
    expect(card('Damping Sphere').lock).toMatchObject({ creep: 1 });
  });
  it('sperrt nur mit Karten aus, die Mana oder Zauber nehmen', () => {
    for (const n of ['Winter Orb', 'Rule of Law', 'Null Rod', 'Stasis', 'Thalia, Heretic Cathar']) expect(binding(card(n)), n).toBe(true);
    for (const n of ['Authority of the Consuls', 'Torpor Orb', 'Grand Abolisher', 'Propaganda', 'Silent Arbiter', 'Sol Ring']) expect(binding(card(n)), n).toBe(false);
  });
  it('kennt Preis und Grenze für Angriffe', () => {
    expect(card('Propaganda').gate).toEqual({ pay: 2 });
    expect(card('Baird, Steward of Argive').gate).toEqual({ pay: 1 });
    expect(card('Crawlspace').gate).toEqual({ few: 2 });
    expect(card('Silent Arbiter').gate).toEqual({ few: 1, all: 1 });
    expect(card('Moat').gate).toBeUndefined();
    // Schützt nur den Planeswalker selbst.
    expect(card('The Eternal Wanderer').moat).toBeUndefined();
  });
  it('erkennt, wer ein eigenes Artefakt jederzeit tappen kann', () => {
    for (const n of ['Urza, Lord High Artificer', 'Clock of Omens', 'Icy Manipulator', 'Relic Barrier', 'Opposition', 'Whirler Rogue']) expect(card(n).stills, n).toBe(1);
    for (const n of ['Sol Ring', 'Winter Orb', 'Derevi, Empyrial Tactician', 'Goblin Welder', 'Cryptolith Rite', 'Tezzeret the Seeker']) expect(card(n).stills, n).toBeUndefined();
    expect(tapsOwn('tap an untapped artifact you control: add {u}. activate only as a sorcery.')).toBe(false);
    expect(tapsOwn('tap two untapped artifact creatures you control: draw a card.')).toBe(false);
  });
});
