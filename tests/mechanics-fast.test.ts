import { describe, expect, it } from 'vitest';
import { simulate } from '../src/analysis/simulate';
import type { Card } from '../src/types';
import { card, data, run, type Entry } from './play';

const play = (commanders: string[], list: Entry[], n = 400, seed = 0, players = 4) => {
  const cmds = commanders.map((c) => card(c)), main = list.map(([c, qty]) => ({ card: typeof c === 'string' ? card(c) : c, qty }));
  return simulate({ name: 'x', commanders: cmds, main, combos: data.combos.find([...cmds, ...main.map((m) => m.card)], cmds) }, n, seed, players);
};
const log = (commanders: string[], list: Entry[], games = 60) => Array.from({ length: games }, (_, seed) => play(commanders, list, 1, seed).example.flatMap((t) => t.events)).flat().join('\n');

describe('Schnelle Decks', () => {
  it('liest Karten, die mit den Gegnern oder mit der Zeit wachsen', () => {
    expect(card('Rhystic Study').trig).toEqual([{ on: 'turn', of: '', rivals: 1.5, cards: 1 }]);
    expect(card('Esper Sentinel').trig).toEqual([{ on: 'turn', of: '', rivals: 0.75, cards: 1 }]);
    expect(card('Mystic Remora').trig?.[0].rivals).toBeCloseTo(1.2);
    expect(card('The One Ring').trig).toEqual([{ on: 'turn', of: '', tap: 1, cards: 1, climb: 1 }]);
    expect(card('Tymna the Weaver').trig).toEqual([{ on: 'turn', of: '', reach: 1, cards: 1 }]);
    expect(card("Yawgmoth's Will").now?.recite).toEqual([99, 3, 1, 0]);
  });
  it('behandelt Spirit Guides als einmaliges Mana aus der Hand', () => {
    for (const n of ['Simian Spirit Guide', 'Elvish Spirit Guide']) { expect(card(n)).toMatchObject({ burst: 1, exile: 1 }); expect(card(n).ramp).toBeUndefined(); }
  });
  it('zieht mit The One Ring jeden Turn mehr', () => {
    const list = (c: Card): Entry[] => [['Command Tower', 45], [c, 20], ['Steel Overseer', 34]];
    const flat = { ...card('The One Ring'), trig: [{ on: 'turn' as const, of: '', tap: 1 as const, cards: 1 }] };
    expect(run('Breya, Etherium Shaper', list(card('The One Ring'))).cards).toBeGreaterThan(run('Breya, Etherium Shaper', list(flat)).cards * 1.3);
  });
  it('zieht mit Tymna je getroffenem Gegner eine Karte', () => {
    const list: Entry[] = [['Command Tower', 42], ['Memnite', 57]];
    const cards = (players: number) => play(['Tymna the Weaver'], list, 400, 0, players).cards;
    expect(cards(4)).toBeGreaterThan(cards(2) * 1.5);
  });
  it('bezahlt mit Ritualen Necropotence und den Tutor für das letzte Combo-Teil', () => {
    expect(log(['Tymna the Weaver'], [['Command Tower', 40], ['Dark Ritual', 25], ['Necropotence', 34]])).toMatch(/Cast Dark Ritual\nCast Necropotence/);
    expect(log(['Kraum, Ludevic\'s Opus', 'Tymna the Weaver'], [['Command Tower', 40], ['Dark Ritual', 25], ["Thassa's Oracle", 8], ['Demonic Consultation', 1], ['Grim Tutor', 25]])).toMatch(/Cast Dark Ritual\nTutor: Grim Tutor/);
  });
  it('gräbt mit Necropotence nach der Combo statt nur auf sieben Karten aufzufüllen', () => {
    const list = (combo: number): Entry[] => [['Command Tower', 40], ['Dark Ritual', 20], ['Necropotence', 20], ["Thassa's Oracle", combo], ['Demonic Consultation', combo], ['Ornithopter', 19 - 2 * combo]];
    const plan = (n: number) => play(['Kraum, Ludevic\'s Opus', 'Tymna the Weaver'], list(n), 300);
    expect(plan(1).cards).toBeGreaterThan(plan(0).cards * 1.3);
    expect(plan(1).comboShare).toBeGreaterThan(0.35);
  });
  it('bezahlt Combo-Karten von der Hand nur einmal', () => {
    // Thassa's Oracle und Demonic Consultation kosten zusammen 3 Mana. Commander Spellbook nennt diese 3 als Preis der ganzen Combo.
    const list: Entry[] = [['Command Tower', 45], ["Thassa's Oracle", 18], ['Demonic Consultation', 18], ['Ornithopter', 18]];
    expect(play(['Kraum, Ludevic\'s Opus', 'Tymna the Weaver'], list, 300).wonBy[3]).toBeGreaterThan(0.6);
  });
  it('hebt austauschbare Combo-Teile auf: Stella Lee braucht einen Cantrip', () => {
    const r = play(['Stella Lee, Wild Card'], [['Command Tower', 40], ['Cerulean Wisps', 1], ['Refocus', 1], ['Twitch', 1], ['Grapeshot', 8], ['Ornithopter', 48]], 300);
    expect(r.wonBy[7]).toBeGreaterThan(0.25);
  });
  it('opfert Underworld Breach am Ende des Zuges', () => {
    const r = log(['Ob Nixilis, Captive Kingpin'], [['Command Tower', 40], ['Underworld Breach', 8], ["Wrenn's Resolve", 10], ['Lightning Bolt', 41]], 30);
    expect(r).toMatch(/Cast Underworld Breach\nCast [^\n]* from the graveyard/);
  });
  it('spielt Combo-Teile mit Underworld Breach aus dem Graveyard', () => {
    // Brain Freeze landet im Graveyard, sobald es als Zauber gespielt oder abgeworfen wird.
    const list = (loot: string): Entry[] => [['Command Tower', 40], ['Underworld Breach', 6], ["Lion's Eye Diamond", 6], ['Brain Freeze', 6], [loot, 20], ['Ornithopter', 21]];
    expect(play(['Kess, Dissident Mage'], list('Faithless Looting'), 600).wonBy[9]).toBeGreaterThan(0.67);
  });
  it("liest Jeska's Will als viel Mana und drei Karten", () => {
    expect(card("Jeska's Will")).toMatchObject({ burst: 3, draw: 1 });
    expect(card('Mana Geyser').burst).toBe(4);
    expect(card('Seething Song').burst).toBe(2);
    const list = (c: Card): Entry[] => [['Command Tower', 40], [c, 15], ['Craw Wurm', 44]];
    expect(run('Krenko, Mob Boss', list(card("Jeska's Will"))).cards).toBeGreaterThan(run('Krenko, Mob Boss', list(card('Seething Song'))).cards + 1);
  });
  it('sucht in Combo-Decks beim Mulligan schnelles Mana, Tutoren und Motoren', () => {
    const list = (tutor: string): Entry[] => [['Command Tower', 38], [tutor, 12], ["Thassa's Oracle", 1], ['Demonic Consultation', 1], ['Ornithopter', 47]];
    const plan = (t: string) => play(['Kraum, Ludevic\'s Opus', 'Tymna the Weaver'], list(t), 300).mulligans;
    expect(plan('Demonic Tutor')).toBeGreaterThan(plan('Divination') + 0.2);
  });
  it('sucht mit dem Commander, wenn er eintritt: Godo holt Helm of the Host', () => {
    const list: Entry[] = [['Command Tower', 45], ['Helm of the Host', 1], ['Sol Ring', 10], ['Ornithopter', 43]];
    expect(log(['Godo, Bandit Warlord'], list)).toContain('Finds Helm of the Host');
    expect(play(['Godo, Bandit Warlord'], list).typical).toBeLessThan(play(['Godo, Bandit Warlord'], [['Command Tower', 45], ['Sol Ring', 10], ['Ornithopter', 44]]).typical);
  });
  it('rechnet das Anlegen der Ausrüstung zu den Kosten der Combo', () => {
    const helm = data.combos.find([card('Godo, Bandit Warlord'), card('Helm of the Host')], [card('Godo, Bandit Warlord')])[0];
    expect(helm.mana).toBe(5);
  });
});

describe('Einmaliges Mana und Suspend', () => {
  it('zählt Karten, die sich für Mana opfern, nicht als dauerhafte Quelle', () => {
    expect(card('Tinder Wall')).toMatchObject({ spare: 2, flow: 1 });
    expect(card('Verdant Eidolon').spare).toBe(2);
    expect(card('Lotus Petal')).toMatchObject({ burst: 1 });
    expect(card('Lotus Petal').spare).toBeUndefined();
    // Tooth of Ramos tappt jeden Turn für Mana.
    expect(card('Tooth of Ramos')).toMatchObject({ ramp: 1 });
    expect(card('Tooth of Ramos').spare).toBeUndefined();
    // Lion's Eye Diamond leert die Hand.
    for (const k of ['ramp', 'burst', 'spare', 'makes'] as const) expect(card("Lion's Eye Diamond")[k]).toBeUndefined();
    expect(card("Lion's Eye Diamond").gc).toBe('fastmana');
  });
  it('bringt mit Tinder Wall den Commander früher, aber weniger Mana als mit Llanowar Elves', () => {
    const list = (x: string): Entry[] => [['Forest', 24], ['Mountain', 14], [x, 20], ['Craw Wurm', 41]];
    const turn = (x: string) => play(['Jedit Ojanen'], list(x)).typical;
    expect(turn('Llanowar Elves')).toBeLessThan(turn('Tinder Wall'));
  });
  it('lässt Suspend-Karten ohne Manakosten warten', () => {
    expect(card('Ancestral Vision').suspend).toEqual([4, 1]);
    expect(card('Lotus Bloom').suspend).toEqual([3, 0]);
    expect(card('Rift Bolt').suspend).toBeUndefined();
    const list: Entry[] = [['Island', 38], ['Ancestral Vision', 30], ['Craw Wurm', 31]];
    for (let seed = 0; seed < 20; seed++) {
      const turns = play(['Jedit Ojanen'], list, 1, seed).example.map((t) => t.events);
      const first = (x: string) => turns.findIndex((e) => e.some((y) => y.startsWith(x)));
      expect(turns.flat().some((x) => x === 'Cast Ancestral Vision')).toBe(false);
      if (first('Suspend ends') >= 0) expect(first('Suspend ends') - first('Suspends')).toBe(4);
    }
    expect(log(['Jedit Ojanen'], list, 20)).toContain('Suspend ends: Ancestral Vision');
  });
});

describe('Tappen ohne Angriff', () => {
  it('liest Crew, Springleaf Drum und „becomes tapped“', () => {
    expect(card("Smuggler's Copter").seats).toBe(1);
    expect(card('Parhelion II').seats).toBe(2);
    expect(card('Springleaf Drum').seats).toBe(1);
    expect(card('Earthcraft').seats).toBe(9);
    expect(card('Craw Wurm').seats).toBeUndefined();
    expect(card('Magda, Brazen Outlaw').trig).toContainEqual(expect.objectContaining({ on: 'attacker', of: 'Dwarf', taps: 1 }));
  });
  it('gibt Magda mit Vehicles mehr Treasures, auch für frische Dwarves', () => {
    const first = (x: Card) => Array.from({ length: 60 }, (_, seed) => {
      const turns = play(['Magda, Brazen Outlaw'], [['Mountain', 36], ['Dwarven Trader', 30], ['Portal to Phyrexia', 5], [x, 28]], 1, seed).example;
      return turns.find((t) => t.events.some((e) => e.startsWith('Sacrifice 5 Treasures')))?.turn ?? 15;
    }).reduce((s, t) => s + t, 0) / 60;
    const car = card('Clown Car');
    expect(first(car)).toBeLessThan(first({ ...car, seats: undefined }) - 0.2);
  });
});

describe('Kaalia of the Vast', () => {
  const turns = (x: Entry[], seed: number) => play(['Kaalia of the Vast'], [['Plains', 13], ['Swamp', 13], ['Mountain', 13], ...x], 1, seed).example.map((t) => t.events);
  it('hebt den teuersten Dragon für den Gratis-Angriff auf', () => {
    let free = 0, paid = 0;
    for (let seed = 0; seed < 30; seed++) {
      const games = turns([['Shivan Dragon', 20], ['Gray Ogre', 40]], seed), from = games.findIndex((e) => e.some((x) => x.startsWith('Commander'))) + 1;
      if (!from) continue;
      for (const e of games.slice(from)) {
        if (e.some((x) => x.startsWith('Free: Shivan Dragon'))) free++;
        else if (e.includes('Cast Shivan Dragon')) paid++;
      }
    }
    expect(free).toBeGreaterThan(30);
    // Für volles Mana kommt ein Dragon nur zusätzlich zu dem, der gratis angreift.
    expect(paid).toBe(0);
  });
  it('greift mit Lightning Greaves sofort an', () => {
    const atOnce = (x: string) => Array.from({ length: 30 }, (_, seed) => turns([['Shivan Dragon', 30], [x, 30]], seed)).filter((g) => g.some((e) => e.some((y) => y.startsWith('Commander')) && e.some((y) => y.startsWith('Free: ')))).length;
    expect(atOnce('Lightning Greaves')).toBeGreaterThan(20);
    expect(atOnce('Gray Ogre')).toBe(0);
  });
});
