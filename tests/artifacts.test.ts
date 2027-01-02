import { describe, expect, it } from 'vitest';
import { prepare, simulate } from '../src/analysis/simulate';
import { card, data, events, without, type Entry } from './play';
import type { Card } from '../src/types';

const deck = (list: Entry[], cmd = 'Breya, Etherium Shaper') => {
  const main = list.map(([c, qty]) => ({ card: typeof c === 'string' ? card(c) : c, qty })), commanders = [card(cmd)];
  return { name: 'x', commanders, main, combos: data.combos.find([...commanders, ...main.map((m) => m.card)], commanders) };
};
const sim = (list: Entry[], cmd?: string) => simulate(deck(list, cmd), 400);
/** Viele Partien mitlesen. */
const logs = (list: Entry[], cmd?: string) => { const p = prepare(deck(list, cmd), 4, 7); return Array.from({ length: 80 }, (_, g) => { const log: { turn: number; events: string[] }[] = [], q = p.start(g, log); while (q.step()); return log; }); };
const all = (list: Entry[], cmd?: string) => logs(list, cmd).map((l) => l.map((t) => `T${t.turn}: ${t.events.join(' · ')}`).join('\n')).join('\n');

describe('Artefakt-Decks wie Breya', () => {
  it('liest die Karten aus dem Regeltext', () => {
    expect(card('Arcum Dagsson').probe).toEqual([0, 1, 4, 1, 'Artifact+!Creature', 99]);
    expect(card('Moonsilver Key').probe).toEqual([1, 1, 3, 0, 'Artifact+$', 99]);
    expect(card('Uthros Research Craft').trig).toContainEqual({ on: 'cast', of: 'Artifact', cards: 1, min: [3, 'force'] });
    expect(card('Jolted Awake').now).toEqual({ regain: 'Artifact|Creature', light: 2 });
    expect(card('Trash for Treasure').now).toEqual({ regain: 'Artifact', eats: ['Artifact', 1] });
    expect(card('Tezzeret, Cruel Captain').walk?.[1][1]).toEqual([-3, { fetch: ['Artifact', 1] }]);
    expect(card('Tezzeret, Cruel Captain').trig).toContainEqual({ on: 'etb', of: 'Artifact', loyal: 1 });
    expect(card('The Reality Chip')).toMatchObject({ topcast: ['', 0], tops: 1, hitch: 3 });
  });
  it('Arcum opfert einen Thopter und legt ein Artefakt ins Spiel, das keine Kreatur ist', () => {
    const log = all([['Command Tower', 40], ['Arcum Dagsson', 20], ["Bolas's Citadel", 2], ['Myr Battlesphere', 20], ['Divination', 17]]);
    expect(log).toContain("Arcum Dagsson finds Bolas's Citadel");
    expect(log).not.toContain('Arcum Dagsson finds Myr Battlesphere');
  });
  it('Moonsilver Key kostet {1}, opfert sich und findet nur Artefakte mit Mana', () => {
    const log = all([['Command Tower', 40], ['Moonsilver Key', 20], ["Ashnod's Altar", 2], ['Aetherflux Reservoir', 2], ['Divination', 35]]);
    expect(log).toContain("Moonsilver Key finds Ashnod's Altar");
    expect(log).not.toContain('Moonsilver Key finds Aetherflux Reservoir');
    expect(log).not.toMatch(/T2: [^\n]*Moonsilver Key finds/);
  });
  it('Jolted Awake wartet auf eine billige Karte im Graveyard', () => {
    expect(all([['Command Tower', 50], ['Jolted Awake', 20], ['Divination', 29]])).not.toContain('Jolted Awake');
    expect(all([['Command Tower', 45], ['Jolted Awake', 14], ['Moonsilver Key', 20], ["Ashnod's Altar", 20]])).toContain('Back from the graveyard: Moonsilver Key');
  });
  it('Copy Artifact wartet auf etwas zum Kopieren', () => {
    const log = all([['Command Tower', 45], ['Copy Artifact', 30], ['Divination', 24]]);
    expect(log).not.toMatch(/T[12]: [^\n]*Cast Copy Artifact/);
    expect(log).toContain("copies an opponent's mana rock");
    expect(all([['Command Tower', 40], ['Copy Artifact', 20], ['Sol Ring', 39]])).toMatch(/T2: [^\n]*Copy Artifact copies Sol Ring/);
  });
  it('Tezzeret bekommt Loyalität durch Artefakte und sucht damit mehrmals', () => {
    const list = (t: string | Card): Entry[] => [['Command Tower', 40], [t, 12], ['Sol Ring', 1], ['Lotus Petal', 1], ["Sensei's Divining Top", 1], ['Talisman of Progress', 10], ['Talisman of Dominance', 10], ['Divination', 24]];
    const often = (log: string) => log.split('Finds ').length;
    expect(often(all(list('Tezzeret, Cruel Captain')))).toBeGreaterThan(often(all(list(without('Tezzeret, Cruel Captain', 'trig')))));
  });
  it('Uthros Research Craft zieht erst, wenn Kreaturen es geladen haben', () => {
    const list = (c: string, beast: string): Entry[] => [['Command Tower', 35], [c, 12], ['Talisman of Progress', 26], [beast, 26]];
    const gap = (beast: string) => sim(list('Uthros Research Craft', beast)).cards - sim(list('Darksteel Relic', beast)).cards;
    expect(gap('Hill Giant')).toBeGreaterThan(1);
  });
  it('The Reality Chip wirkt erst angelegt, das kostet 3 Mana', () => {
    const log = logs([['Command Tower', 40], ['The Reality Chip', 20], ['Talisman of Progress', 39]]).map((l) => l.flatMap((t) => t.events).join('\n'));
    const used = log.filter((l) => l.includes('from the library'));
    expect(used.length).toBeGreaterThan(0);
    for (const l of used) expect(l.indexOf('Attaches The Reality Chip')).toBeLessThan(l.indexOf('from the library'));
    for (const l of used) expect(l).toContain('Attaches The Reality Chip');
  });
  it('Combos mit Ausrüstung, die sich selbst anlegt, kosten kein Anlegen', () => {
    const mana = (names: string[]) => data.combos.find(names.map(card), [card('Breya, Etherium Shaper')]).filter((c) => c.cards.length === names.length).map((c) => c.mana);
    expect(mana(['Nim Deathmantle', "Ashnod's Altar", 'Breya, Etherium Shaper'])).toEqual([2]);
    expect(mana(["Sensei's Divining Top", 'Etherium Sculptor', 'The Reality Chip'])).toEqual([3]);
  });
  it('Skullclamp nimmt neben einem großen Token die kleinen', () => {
    const r = sim([['Command Tower', 40], ['Skullclamp', 20], ['Call of the Herd', 39]]);
    expect(events(r)).toContain('Skullclamp on a token');
  });
});
