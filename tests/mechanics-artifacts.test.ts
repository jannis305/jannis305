import { describe, expect, it } from 'vitest';
import { simulate } from '../src/analysis/simulate';
import { card, events, faster, run, without, type Entry } from './play';

/** Anteil der Siege über alle Turns: größer heißt früher. */
const pace = (cmd: Parameters<typeof run>[0], list: Entry[]) => run(cmd, list, 800).wonBy.reduce((a, b) => a + b, 0);

describe('Artefakt-Decks', () => {
  it('liest Breya und andere Fähigkeiten, die Artefakte opfern', () => {
    expect(card('Breya, Etherium Shaper')).toMatchObject({ kin: 'Thopter Artifact', sinks: [[2, 0, { hit: 3, per: 3, eats: ['Artifact', 2] }]] });
    expect(card('Time Sieve').sinks).toEqual([[0, 1, { turns: 1, eats: ['Artifact', 5] }]]);
    expect(card('Thopter Foundry').sinks?.[0][2].eats).toEqual(['Artifact', 1, 1]);
    expect(card('Goblin Welder').sinks).toEqual([[0, 1, { regain: 'Artifact', eats: ['Artifact', 1] }]]);
    expect(card('Master Transmuter').sinks).toEqual([[1, 1, { put: ['Artifact'] }]]);
    expect(card('Krark-Clan Ironworks').smelt).toBe(2);
    expect(card('Emry, Lurker of the Loch').unbury).toEqual([['Artifact', 99]]);
  });
  it('zählt Fabricate: Servos, oder Marken, wenn die eigene Stärke zählt', () => {
    expect(card('Angel of Invention')).toMatchObject({ bodies: 2, kin: 'Servo Artifact' });
    expect(card('Marionette Master')).toMatchObject({ power: 4, marks: 3, trig: [{ on: 'sac', of: 'Artifact', drain: 1, hit: 4, per: 4 }] });
  });
  it('zählt Thopter als Artefakte', () => {
    // Sai macht zu jedem Artefakt einen Thopter, und jeder Thopter löst Reckless Fireweaver noch einmal aus.
    const own = card('Reckless Fireweaver');
    faster('Sai, Master Thopterist', ['trig'], [['Command Tower', 40], ['Ornithopter', 30], [own, 29]]);
    const list: Entry[] = [['Command Tower', 45], [own, 54]];
    expect(pace('Breya, Etherium Shaper', list)).toBeGreaterThan(pace({ ...card('Breya, Etherium Shaper'), kin: 'Thopter' }, list));
  });
  it('beendet die Partie mit Breyas Fähigkeit und opfert für Ironworks-Mana', () => {
    const list: Entry[] = [['Command Tower', 42], ['Steel Overseer', 57]];
    const deck = { name: 'x', combos: [], commanders: [card('Breya, Etherium Shaper')], main: list.map(([c, qty]) => ({ card: card(c as string), qty })) };
    expect(Array.from({ length: 80 }, (_, seed) => events(simulate(deck, 1, seed))).join()).toMatch(/Uses Breya, Etherium Shaper \d+ times/);
    expect(pace('Breya, Etherium Shaper', list)).toBeGreaterThan(pace(without('Breya, Etherium Shaper', 'sinks'), list));
    const forge = (c: ReturnType<typeof card>): Entry[] => [['Command Tower', 40], [c, 20], ['Myr Battlesphere', 39]];
    expect(pace('Breya, Etherium Shaper', forge(card('Krark-Clan Ironworks')))).toBeGreaterThan(pace('Breya, Etherium Shaper', forge(without('Krark-Clan Ironworks', 'smelt'))));
  });
  it('spielt Zauber von der Bibliothek', () => {
    expect(card('Mystic Forge').topcast).toEqual(['Artifact|Colorless', 0]);
    expect(card("Bolas's Citadel").topcast).toEqual(['', 1]);
    expect(card('Realmwalker').topcast).toEqual(['tribe', 0]);
    expect(card('Experimental Frenzy').topcast).toBeUndefined();
    expect(events(run('Breya, Etherium Shaper', [['Command Tower', 42], ['Mystic Forge', 20], ['Steel Overseer', 37]]))).toContain('Steel Overseer from the library');
    const deck = (c: ReturnType<typeof card>): Entry[] => [['Command Tower', 42], [c, 17], ['Steel Overseer', 40]];
    expect(pace('Breya, Etherium Shaper', deck(card("Bolas's Citadel")))).toBeGreaterThan(pace('Breya, Etherium Shaper', deck(without("Bolas's Citadel", 'topcast'))));
  });
});

describe('Tutoren und Combo-Teile', () => {
  it('liest, was ein Tutor findet', () => {
    expect(card('Demonic Tutor').hunt).toEqual(['', 99, 0, 1]);
    expect(card('Enlightened Tutor').hunt).toEqual(['Artifact|Enchantment', 99, 0, 1]);
    expect(card('Trinket Mage').hunt).toEqual(['Artifact', 1, 0, 1]);
    expect(card('Tribute Mage').hunt).toEqual(['Artifact', 2, 2, 1]);
    // Bedingungen, die niemand prüft, bleiben Glückssache.
    expect(card('Recruiter of the Guard').hunt).toBeUndefined();
    expect(card('Fauna Shaman').hunt?.[3]).toBe(0);
  });
  it('bezahlt Karten mit Leben', () => {
    for (const [n, how] of [['Ad Nauseam', 'reveal'], ['Necropotence', 'fill'], ['Griselbrand', 'seven'], ['Peer into the Abyss', 'half']]) expect(card(n).bleed).toBe(how);
    expect(events(run('Breya, Etherium Shaper', [['Command Tower', 42], ['Ad Nauseam', 20], ['Steel Overseer', 37]]))).toMatch(/Pays life for \d+ cards/);
  });
});
