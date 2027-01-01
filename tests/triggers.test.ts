import { describe, expect, it } from 'vitest';
import { readTeam, scales } from '../src/analysis/triggers';
import { keeps, simulate, worstCard } from '../src/analysis/simulate';
import { discount } from '../src/analysis/turns';
import type { Card, Deck } from '../src/types';
import { asFourPlayers } from '../src/analysis/weights';
import { cleanPodSize } from '../src/data/store';
import { anyColor, loadData } from './reference';

const card = anyColor(loadData());

describe('Auslösende Fähigkeiten', () => {
  it.each([
    ['Impact Tremors', { on: 'etb', hit: 3 }],
    ['Guttersnipe', { on: 'cast', of: 'spell', hit: 6 }],
    ['Krenko, Mob Boss', { on: 'turn', bodies: 1, by: 'Goblin' }],
    ['Kaalia of the Vast', { on: 'turn', put: ['Angel', 'Demon', 'Dragon'] }],
    ["Yuriko, the Tiger's Shadow", { on: 'attacker', of: 'Ninja', hit: 6, cards: 1 }],
    ['Beast Whisperer', { on: 'cast', of: 'Creature', cards: 1 }],
  ])('%s', (name, want) => expect(card(name).trig?.[0]).toMatchObject(want));
  it('liest Team-Boni', () => {
    expect(card('Glorious Anthem').anthem).toBe(1);
    expect(card('Craterhoof Behemoth').overrun).toBe(-1);
    expect(card('Doubling Season').doubleTokens).toBe(1);
  });
  it('zählt Auslöser der Gegner nur, wenn sie dir helfen', () => {
    expect(readTeam('whenever an opponent casts a spell, create a 1/1 white soldier creature token.', 'X', false).trig).toEqual([{ on: 'turn', of: '', rivals: 3, kin: 'Soldier', bodies: 1, power: 1 }]);
    expect(readTeam('whenever an opponent casts a spell, that player draws a card.', 'X', false).trig).toBeUndefined();
    expect(readTeam('whenever an opponent casts a spell, you may draw a card unless that player pays {1}.', 'X', false).trig).toEqual([{ on: 'turn', of: '', rivals: 1.5, cards: 1 }]);
    expect(card('Vazi, Keen Negotiator').trig).toBeUndefined();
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
    // Ein Land reicht mit zwei schnellen Manaquellen.
    expect(keeps(hand(1, 'Sol Ring', 'Mana Crypt', 'Craw Wurm', 'Craw Wurm', 'Craw Wurm', 'Craw Wurm'))).toBe(true);
    expect(keeps(hand(1, 'Sol Ring', 'Craw Wurm', 'Craw Wurm', 'Craw Wurm', 'Craw Wurm', 'Craw Wurm'))).toBe(false);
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
    ['Lightning Bolt', 'burn', [3, 3]], ['Gray Merchant of Asphodel', 'burn', [6, 2]], ['Exsanguinate', 'x', { n: 1, min: 5, burn: 3 }],
  ])('%s', (name, key, want) => expect(card(name)[key as 'burn']).toEqual(want));
  it('liest Auslöser durch Gegner', () => {
    expect(card('Fate Unraveler').trig?.[0]).toMatchObject({ rivals: 3, hit: 1, per: 1 });
    expect(card('Roiling Vortex').trig).toEqual([{ on: 'turn', of: '', rivals: 3, hit: 1, per: 1 }]);
    expect(card('Blood Seeker').trig?.[0]).toMatchObject({ rivals: 1.5, hit: 1 });
    expect(card('Rhystic Study').trig).toEqual([{ on: 'turn', of: '', rivals: 1.5, cards: 1 }]);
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

describe('Pod-Größe', () => {
  const run = (cmd: string, extra: string, players: number) => simulate({
    name: 'x', commanders: [card(cmd)], combos: [],
    main: [{ card: card('Mountain'), qty: 38 }, { card: card(extra), qty: 12 }, { card: card('Gray Ogre'), qty: 49 }],
  }, 500, 7, players);
  const pace = (r: ReturnType<typeof run>) => asFourPlayers(r.typical, r.players);

  it('lässt Norin in jedem Zug jedes Spielers zurückkehren', () => {
    const log = run('Norin the Wary', 'Impact Tremors', 5).example.flatMap((t) => t.events);
    expect(log.some((x) => x.includes('returns 5 times'))).toBe(true);
    expect(run('Norin the Wary', 'Impact Tremors', 4).typical).toBeLessThan(run('Norin the Wary', 'Gray Ogre', 4).typical - 1);
  });
  it('macht Norin in größeren Pods schneller, Angriffsdecks langsamer', () => {
    const norin = [3, 4, 5].map((n) => run('Norin the Wary', 'Impact Tremors', n));
    expect(pace(norin[1])).toBeLessThan(pace(norin[0]));
    expect(pace(norin[2])).toBeLessThan(pace(norin[1]));
    const ogres = [3, 4, 5].map((n) => run('Jedit Ojanen', 'Gray Ogre', n).typical);
    expect(ogres[0]).toBeLessThan(ogres[1]);
    expect(ogres[1]).toBeLessThan(ogres[2]);
  });
  it('verstärkt Burn', () => {
    expect(card('Fiery Emancipation').amp).toEqual([3, 1]);
    expect(card('Torbran, Thane of Red Fell').plus).toEqual([2, 1]);
    expect(card('Curse of Bloodletting').amp).toBeUndefined();
    expect(card('Warstorm Surge').trig?.[0]).toMatchObject({ on: 'etb', might: 1 });
  });
  it('übernimmt nur gültige Pod-Größen', () => {
    expect([3, 5, 1, 9, 2.5, undefined, '3'].map(cleanPodSize)).toEqual([3, 5, 4, 4, 4, 4, 4]);
  });
});

describe('Commander, die mit der Spielerzahl skalieren', () => {
  it.each(['Etali, Primal Conqueror', 'Etali, Primal Storm', 'Adeline, Resplendent Cathar', 'Koma, Cosmos Serpent', 'Nezahal, Primal Tide', 'Kaervek the Merciless', 'Norin the Wary', 'Purphoros, God of the Forge'])(
    '%s', (name) => expect(scales(card(name))).toBe(true));
  it.each(['Krenko, Mob Boss', 'Jedit Ojanen', 'Dragonlord Kolaghan', 'Lightning Bolt'])('%s nicht', (name) => expect(scales(card(name))).toBe(false));
  it('zählt Etalis Gratis-Zauber je Spieler', () => {
    const run = (players: number) => simulate({
      name: 'x', commanders: [card('Etali, Primal Conqueror')], combos: [],
      main: [{ card: card('Mountain'), qty: 40 }, { card: card('Sol Ring'), qty: 20 }, { card: card('Gray Ogre'), qty: 39 }],
    }, 500, 7, players);
    const best = (players: number) => Math.max(0, ...run(players).example.flatMap((t) => t.events).map((x) => Number(/^(\d+) free spells/.exec(x)?.[1] ?? 0)));
    expect([best(3), best(5)]).toEqual([3, 5]);
  });
});

describe('Graveyard', () => {
  it('liest Mill, Opfern, Reanimation und Mutate', () => {
    expect(card("Stitcher's Supplier").mill).toBe(3);
    expect(card('Satyr Wayfinder').mill).toBe(3);
    expect(card('Golgari Grave-Troll')).toMatchObject({ dredge: 6, marks: -1 });
    expect(card('Buried Alive').bury).toBe(3);
    expect(card('Viscera Seer').outlet).toBe('free');
    expect(card("Ashnod's Altar").outlet).toBe(2);
    expect(card('Luminous Broodmoth').again).toBe(1);
    expect(card('Living Death').raise).toEqual([99, 99, 99]);
    expect(card('Victimize').raise).toEqual([2, 99, 99]);
    expect(card('Nethroi, Apex of Death')).toMatchObject({ mutate: 7, mutRaise: [99, 10, 99] });
    expect(card('Blood Artist').trig).toEqual([{ on: 'dies', of: '', per: 1, hit: 1, heal: 1 }]);
    expect(card('Altar of Dementia').mill).toBeUndefined();
    expect(card('Maddening Cacophony').mill).toBeUndefined();
  });
  const run = (cards: string[], commander = 'Nethroi, Apex of Death') => {
    const main = [{ card: card('Forest'), qty: 38 }, ...cards.map((n) => ({ card: card(n), qty: 5 }))];
    main.push({ card: card('Gray Ogre'), qty: 99 - 38 - 5 * cards.length });
    return simulate({ name: 'x', commanders: [card(commander)], main, combos: [] }, 400);
  };
  const base = ['Zulaport Cutthroat', "Stitcher's Supplier", 'Llanowar Elves', 'Cubwarden'];
  it('macht Nethroi mit Mill, Sac Outlet und Broodmoth schneller', () => {
    const plain = run([...base]);
    const outlet = run([...base, 'Viscera Seer']);
    const full = run([...base, 'Viscera Seer', 'Luminous Broodmoth']);
    expect(outlet.typical).toBeLessThan(plain.typical);
    expect(full.typical).toBeLessThan(outlet.typical);
  });
  it('nutzt Nethrois Mutate', () => {
    const cards = [...base, 'Viscera Seer', 'Grisly Salvage', 'Sol Ring'];
    const log = run(cards).example.flatMap((t) => t.events);
    expect(log.some((x) => /Mutate .*Nethroi/.test(x))).toBe(true);
    expect(log.some((x) => x.startsWith('Back from the graveyard'))).toBe(true);
    expect(run(cards).typical).toBeLessThan(run(cards, 'Jedit Ojanen').typical - 0.3);
  });
});

describe('Nethroi-Liste aus der Runde', () => {
  it('liest Mill-Motoren, Protean Hulk und Karten mit Land-Rückseite', () => {
    expect(card('Hermit Druid').sinks).toEqual([[1, 1, { mill: -1, cards: 1 }]]);
    expect(card('Mesmeric Orb').trig?.[0].mill).toBe(-2);
    expect(card('Out of the Tombs').trig?.[0]).toMatchObject({ mill: 2, more: 2 });
    expect(card('Doom Whisperer').mill).toBe(6);
    expect(card('Protean Hulk').legacy).toBe(6);
    expect(card('Razaketh, the Foulblooded').outlet).toBe('free');
    expect(card('Greater Good').outlet).toBe('draw');
    expect(card('Guardian Project').trig?.[0]).toMatchObject({ on: 'etb', cards: 1 });
    expect(card('Boggart Trawler')).toMatchObject({ orLand: 1 });
    expect(card('Boggart Trawler').ramp).toBeUndefined();
  });
  it('wertet „you lose the game“ nicht als Sieg', () => {
    expect(card('Pact of Negation').finisher).toBeUndefined();
    expect(card("Thassa's Oracle").finisher).toBe(1);
    expect(card('Door to Nothingness').finisher).toBe(1);
  });
  it('opfert Protean Hulk für neue Kreaturen', () => {
    const main = [{ card: card('Forest'), qty: 38 }, { card: card('Sol Ring'), qty: 10 }, ...['Protean Hulk', 'Viscera Seer', 'Zulaport Cutthroat'].map((n) => ({ card: card(n), qty: 12 })), { card: card('Gray Ogre'), qty: 15 }];
    // Über viele Partien gezählt, eine einzelne hängt zu sehr vom Zufall ab. Gemessen: gut 65 %.
    const fetches = Array.from({ length: 40 }, (_, seed) => simulate({ name: 'x', commanders: [card('Jedit Ojanen')], main, combos: [] }, 1, seed))
      .filter((r) => r.example.some((t) => t.events.some((x) => x.startsWith('Protean Hulk fetches')))).length;
    expect(fetches).toBeGreaterThan(18);
  });
});

describe('Haste', () => {
  it('unterscheidet Haste und Fähigkeiten „as though those creatures had haste“', () => {
    for (const n of ['Tyvar, Jubilant Brawler', 'Shang-Chi, Master of Kung Fu', 'Thousand-Year Elixir']) {
      expect(card(n).quick).toBe(1);
      expect(card(n).haste).toBeUndefined();
    }
    expect(card('Concordant Crossroads').haste).toBe(1);
    expect(card('Fervor').haste).toBe(1);
    expect(card('Craterhoof Behemoth').quick).toBeUndefined();
  });
  it('zählt Mana nur für Fähigkeiten nicht als Ramp', () => {
    expect(card('Shang-Chi, Master of Kung Fu').ramp).toBeUndefined();
    expect(card('Automated Artificer').ramp).toBe(1);
  });
  it('macht Decks mit vielen Manakreaturen schneller', () => {
    const run = (extra: Card) => simulate({ name: 'x', commanders: [card('Jedit Ojanen')], combos: [], main: [
      { card: card('Forest'), qty: 36 }, { card: card('Llanowar Elves'), qty: 20 }, { card: card('Colossal Dreadmaw'), qty: 33 }, { card: extra, qty: 10 }] }, 1500).typical;
    // Dieselbe Karte mit und ohne die Wirkung.
    const elixir = card('Thousand-Year Elixir'), crossroads = card('Concordant Crossroads');
    const [slow, quick] = [run({ ...elixir, quick: undefined, draw: 0.1 }), run({ ...elixir, draw: 0.1 })];
    expect(quick).toBeLessThan(slow);
    expect(run(crossroads)).toBeLessThan(run({ ...crossroads, haste: undefined }) - 0.2);
  });
});

describe('Mana Dorks und Kostensenker', () => {
  it('liest, welche Zauber billiger werden', () => {
    expect(card('Etherium Sculptor').cheaper).toEqual([1, ['artifact']]);
    expect(card('Goblin Electromancer').cheaper).toEqual([1, ['instant', 'sorcery']]);
    expect(card('Ruby Medallion').cheaper).toEqual([1, ['red']]);
    expect(card("Oketra's Monument").cheaper).toEqual([1, ['white creature']]);
    expect(card("Urza's Incubator").cheaper).toEqual([2, ['tribe']]);
    expect(card('Cloud Key').cheaper).toEqual([1, ['kind']]);
    expect(card('Helm of Awakening').cheaper).toEqual([1, []]);
    expect(card('Thalia, Guardian of Thraben').cheaper).toBeUndefined();
  });
  it('senkt nur passende Zauber und nie farbiges Mana', () => {
    const none = { tribe: 'Elf', kind: 'Creature' };
    expect(discount(card('Etherium Sculptor'), card('Sol Ring'), none)).toBe(1);
    expect(discount(card('Etherium Sculptor'), card('Llanowar Elves'), none)).toBe(0);
    expect(discount(card("Urza's Incubator"), card('Llanowar Elves'), none)).toBe(2);
    expect(discount(card("Oketra's Monument"), card('Gray Ogre'), none)).toBe(0);
  });
  it('erkennt mitwachsende Dorks', () => {
    expect(card('Priest of Titania').bloom).toBe('Elf');
    expect(card('Wirewood Channeler').bloom).toBe('Elf');
    expect(card('Circle of Dreams Druid').bloom).toBe('Creature');
    expect(card('Selvala, Heart of the Wilds').bloom).toBe('power');
    expect(card('Llanowar Elves').bloom).toBeUndefined();
    expect(card('Overgrown Battlement').bloom).toBeUndefined();
  });
  it('macht passende Decks schneller, unpassende nicht', () => {
    const run = (x: Card, rest: string) => simulate({ name: 'x', commanders: [card('Jedit Ojanen')], combos: [], main: [
      { card: card('Island'), qty: 37 }, { card: x, qty: 12 }, { card: card(rest), qty: 50 }] }, 1500).typical;
    const s = card('Etherium Sculptor'), plain = { ...s, cheaper: undefined };
    expect(run(s, 'Darksteel Gargoyle')).toBeLessThanOrEqual(run(plain, 'Darksteel Gargoyle'));
    expect(run(s, 'Myr Enforcer')).toBeLessThan(run(plain, 'Myr Enforcer') - 0.2);
    expect(run(s, 'Colossal Dreadmaw')).toBeCloseTo(run(plain, 'Colossal Dreadmaw'), 0);
  });
});

describe('Elfen-Deck aus der Runde', () => {
  const run = (cmd: string | Card, cards: [string | Card, number][], n = 600) => simulate({
    name: 'x', combos: [], commanders: [typeof cmd === 'string' ? card(cmd) : cmd],
    main: cards.map(([c, qty]) => ({ card: typeof c === 'string' ? card(c) : c, qty })),
  }, n);
  it('liest Mana aus Kreaturen', () => {
    expect(card('Cryptolith Rite')).toMatchObject({ lends: ['Creature', 1, 1, 0] });
    expect(card('Cryptolith Rite').ramp).toBeUndefined();
    expect(card('Heritage Druid').lends).toEqual(['Elf', 1, 3, 1]);
    expect(card('Marwyn, the Nurturer')).toMatchObject({ bloom: 'self', ramp: 1 });
    expect(card('Cloudpost').bloom).toBe('Locus');
    expect(card('Wirewood Symbiote').wake).toBe(1);
    expect(card('Chromatic Lantern').ramp).toBe(1);
    expect(card('Joiner Adept').ramp).toBeUndefined();
  });
  it('liest Lathril, Lords und Pump-Fähigkeiten', () => {
    expect(card('Lathril, Blade of the Elves')).toMatchObject({ crew: [10, 'Elf', 10] });
    expect(card('Lathril, Blade of the Elves').trig?.[0]).toMatchObject({ kin: 'Elf Warrior', fight: 1 });
    expect(card('Etali, Primal Storm').trig?.[0].fight).toBe(1);
    expect(card('Elvish Warmaster').trig?.[0]).toMatchObject({ on: 'etb', of: 'Elf', once: 1 });
    expect(card('Galadhrim Brigade').anthem).toBe(1);
    expect(card('Elvish Champion').anthem).toBe(1);
    expect(card('Ezuri, Renegade Leader').pump).toEqual([5, 3, 0]);
    expect(card('Tyvar, the Pummeler').pump).toEqual([5, -1, 0]);
  });
  it('wird mit Cryptolith Rite und Marwyn schneller', () => {
    const rest: [string, number][] = [['Forest', 34], ['Elvish Warrior', 28], ['Colossal Dreadmaw', 25]];
    for (const n of ['Cryptolith Rite', 'Marwyn, the Nurturer']) {
      const c = card(n);
      const off = { ...c, lends: undefined, bloom: undefined };
      expect(run('Jedit Ojanen', [...rest, [c, 12]]).typical).toBeLessThan(run('Jedit Ojanen', [...rest, [off, 12]]).typical);
    }
  });
  it('tappt mit Lathril zehn Elfen für 10 Schaden je Gegner', () => {
    const cards: [string, number][] = [['Forest', 36], ['Elvish Warrior', 45], ['Elvish Promenade', 18]];
    const x = run('Lathril, Blade of the Elves', cards);
    expect(x.example.flatMap((t) => t.events).some((e) => /tap 10 for 10 each/.test(e))).toBe(true);
    expect(x.typical).toBeLessThan(run({ ...card('Lathril, Blade of the Elves'), crew: undefined }, cards).typical);
  });
});
