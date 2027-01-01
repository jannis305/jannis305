import { describe, expect, it } from 'vitest';
import type { Card } from '../src/types';
import { card, events, faster, index, run, without, type Entry } from './play';

describe('Schutz', () => {
  it('zählt Umlenken, Schweigen und dauerhaften Schutz zur Interaktion', () => {
    for (const n of ['Deflecting Swat', 'Silence', 'Grand Abolisher', 'Mother of Runes', 'Selfless Spirit', 'Spellskite', 'Greater Auramancy', 'Lightning Greaves', 'Destiny Spinner']) expect(card(n).protect, n).toBeGreaterThan(0);
    for (const n of ['Sol Ring', 'Gaddock Teeg', 'Twincast', 'Craterhoof Behemoth', 'Cavern of Souls', 'Slippery Bogle', 'Grave Titan']) expect(card(n).protect, n).toBeUndefined();
  });
});

describe('Game Changer', () => {
  it('ordnet doppelseitige Karten nach der Vorderseite ein', () => {
    // Als „fastmana“ stünde jedes Deck mit Tergrid mindestens in Bracket 4.
    expect(index.find('Tergrid, God of Fright')!.gc).toBe('disruption');
    expect(card('Mana Vault').gc).toBe('fastmana');
  });
});

describe('„Another creature“', () => {
  it('löst nicht durch die Karte selbst aus', () => {
    expect(card('Terror of the Peaks').trig?.[0]).toMatchObject({ on: 'etb', other: 1 });
    expect(card('Zulaport Cutthroat').trig?.[0].other).toBeUndefined();
    expect(card('Impact Tremors').trig?.[0].other).toBeUndefined();
    const log = events(run('Terror of the Peaks', [['Mountain', 99]], 50));
    expect(log).toContain('Commander: Terror of the Peaks');
    expect(log).not.toContain('Burn');
  });
});

describe('Planeswalker', () => {
  it('liest Loyalität, Kosten und Wirkung', () => {
    expect(card("Elspeth, Sun's Champion").walk).toEqual([4, [[1, { bodies: 3, power: 3, kin: 'Soldier' }], [-3, {}], [-7, {}]]]);
    expect(card('Garruk Wildspeaker')).toMatchObject({ flow: 1, walk: [3, [[1, { coins: 2 }], [-1, { bodies: 1 }], [-4, { flare: 3 }]]] });
    expect(card('Wrenn and Seven').walk![1][2]).toEqual([-3, { bodies: 1, power: 1, tall: 1, by: 'Land' }]);
    // Der Rest der Karte zählt weiter.
    expect(card('Liliana, Dreadhorde General').trig).toEqual([expect.objectContaining({ on: 'dies', cards: 1 })]);
  });
  it('nutzt eine Fähigkeit pro Zug und verliert dabei Loyalität', () => {
    const log = run("Elspeth, Sun's Champion", [['Plains', 99]], 50).example.map((t) => t.events.join('. '));
    const from = log.findIndex((x) => x.includes('Commander: Elspeth'));
    expect(log.slice(from).every((x) => x.split("Elspeth, Sun's Champion: +1").length === 2)).toBe(true);
    faster("Elspeth, Sun's Champion", ['walk'], [['Plains', 99]]);
    expect(events(run('Garruk Wildspeaker', [['Forest', 60], ['Grizzly Bears', 39]], 50))).toMatch(/Garruk Wildspeaker: −[14]/);
  });
});

describe('Zauber, die mehr tun als auf der Karte steht', () => {
  it('liest Cascade, Flashback, Storm, Myriad, Discover und enttappte Länder', () => {
    expect(card('Maelstrom Wanderer').cascade).toBe(2);
    expect(card('Zhulodok, Void Gorger').grants).toEqual(['colorless', 7, 2, 'hand']);
    expect(card('Faithless Looting').flashback).toBe(3);
    expect(card('Dread Return').flashback).toBeUndefined(); // kostet Kreaturen statt Mana
    expect(card('Grapeshot').storm).toBe(1);
    expect(card('Scurry of Squirrels').myriad).toBe(1);
    expect(card('Blade of Selves').gear).toMatchObject({ myriad: 1, equip: 4 });
    expect(card('Trumpeting Carnosaur').now).toEqual({ find: 5 });
    expect(card('Frantic Search').rewind).toBe(3);
    expect(card('Army of the Damned')).toMatchObject({ bodies: 13, power: 26, flashback: 10 });
  });
  it('deckt mit Cascade Gratis-Zauber auf', () => {
    const list: Entry[] = [['Forest', 50], ['Llanowar Elves', 20], ['Gigantosaurus', 29]];
    expect(events(run('Maelstrom Wanderer', list, 100))).toMatch(/Free from Maelstrom Wanderer: \w+[^]*(Free from Maelstrom Wanderer|\(2 times\))/);
    faster('Maelstrom Wanderer', ['cascade'], list);
  });
  it('kopiert mit Storm und spielt Flashback ein zweites Mal', () => {
    const log = events(run(without('Norin the Wary', 'blink'), [['Mountain', 40], ['Memnite', 30], ['Grapeshot', 29]], 50));
    expect(log).toMatch(/Cast Grapeshot\nStorm: \d+ cop/);
    const turns = (c: string | Card) => run('Isamaru, Hound of Konda', [['Plains', 45], [c, 54]]).typical;
    expect(turns('Lingering Souls')).toBeLessThan(turns(without('Lingering Souls', 'flashback')) - 0.5);
  });
  it('greift mit Myriad alle Gegner an', () => {
    const big = { ...card('The Master, Multiplied'), power: 8 };
    const turns = (c: Card) => run(c, [['Mountain', 50], ['Swamp', 49]]).typical;
    expect(turns(big)).toBeLessThan(turns({ ...big, myriad: undefined }) - 1);
  });
});

describe('Länder, Token und „choose one“', () => {
  it('liest Bedingungen, Token-Auslöser und Auswahlen', () => {
    expect(card('Field of the Dead').trig).toEqual([expect.objectContaining({ on: 'land', bodies: 1, min: [8, 'Land'] })]);
    expect(card('Valakut, the Molten Pinnacle').trig).toEqual([{ on: 'land', of: 'Mountain', per: 3, hit: 3, min: [6, 'Mountain'] }]);
    expect(card('Emeria, the Sky Ruin').trig![0].min).toEqual([7, 'Plains']);
    expect(card('Mirkwood Bats').trig).toEqual([expect.objectContaining({ on: 'sac', of: 'Token', hit: 3 }), expect.objectContaining({ on: 'token', hit: 3 })]);
    expect(card('Felidar Retreat').trig).toEqual([expect.objectContaining({ on: 'land', each: 1 })]);
    expect(card('Galadriel, Light of Valinor').trig![0].steps).toHaveLength(3);
    expect(card('Black Market Connections').trig![0]).toMatchObject({ on: 'turn', bodies: 1, cards: 1, coins: 1 });
    expect(card('Serra Ascendant').power).toBe(6); // 40 Leben reichen von Anfang an
    // Der Schaden steht auf dem Token und kommt erst, wenn es stirbt.
    expect(card('Judith, Carnage Connoisseur').trig).toEqual([expect.not.objectContaining({ hit: expect.anything() })]);
  });
  it('holt mit Splendid Reclamation Länder zurück und tauscht sie mit Scapeshift', () => {
    expect(card('Splendid Reclamation').relands).toBe(1);
    expect(card('Scapeshift').relands).toBe(2);
    const log = events(run('Omnath, Locus of Rage', [['Forest', 40], ['Mountain', 30], ['Scapeshift', 29]], 50));
    expect(log).toMatch(/Cast Scapeshift\nSwaps \d+ lands/);
  });
  it('löst bei jedem Token aus und zahlt Leben für Aetherflux Reservoir', () => {
    const quiet = { ...card('Mirkwood Bats'), trig: undefined };
    const turns = (c: Card) => run('Krenko, Mob Boss', [['Mountain', 60], [c, 39]].map(([c, n]) => [c === 'Mountain' ? c : { ...(c as Card), pips: '' }, n]) as Entry[]).typical;
    expect(turns(card('Mirkwood Bats'))).toBeLessThan(turns(quiet));
    expect(card('Aetherflux Reservoir').nuke).toBe(50);
  });
});

describe('X-Zauber', () => {
  it('liest, was X bewirkt', () => {
    expect(card('Walking Ballista').x).toMatchObject({ n: 2, power: 1 });
    expect(card('Hydroid Krasis').x).toMatchObject({ power: 1, cards: 0.5 });
    expect(card('Exsanguinate').x).toEqual({ n: 1, min: 5, burn: 3 });
    expect(card('Crackle with Power').x).toMatchObject({ n: 3, burn: 15 });
    expect(card('Secure the Wastes')).toMatchObject({ x: { bodies: 1, might: 1 } });
    expect(card('Secure the Wastes').bodies).toBeUndefined(); // gab früher immer drei Token für eine Mana
    expect(card("Green Sun's Zenith").x).toMatchObject({ find: 'Creature' });
    expect(card('Finale of Devastation').x).toMatchObject({ find: 'Creature', over: 10 });
    expect(card('Genesis Wave').x).toMatchObject({ wave: 1 });
    expect(card('Exocrine').x).toMatchObject({ power: 1 }); // Ravenous
    expect(card('Astral Cornucopia').x).toMatchObject({ n: 3, ramp: 1 });
    expect(card('Zaxara, the Exemplary').trig).toEqual([expect.objectContaining({ on: 'cast', of: '{X}', bodies: 1, tall: 1, by: 'x' })]);
    expect(card('Nev, the Practical Dean').trig).toEqual([{ on: 'cast', of: '{X}', once: 1, power: 1, by: 'x' }]);
    expect(card('Lightning Bolt').x).toBeUndefined();
  });
  it('zahlt X mit dem übrigen Mana und nie X = 0 ohne Grund', () => {
    const log = events(run('Norin the Wary', [['Mountain', 60], ['Hungering Hydra', 39]].map(([n, q]) => [n === 'Mountain' ? n : { ...card(n as string), pips: '' }, q]) as Entry[], 50));
    const xs = [...log.matchAll(/Cast Hungering Hydra, X = (\d+)/g)].map((m) => Number(m[1]));
    expect(xs.length).toBeGreaterThan(2);
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(3);
  });
  it('sucht mit Green Sun’s Zenith direkt ins Spiel und wirkt Exsanguinate groß', () => {
    expect(events(run('Azusa, Lost but Seeking', [['Forest', 50], ["Green Sun's Zenith", 20], ['Gigantosaurus', 29]], 50))).toMatch(/Cast Green Sun's Zenith, X = 5: Gigantosaurus/);
    expect(events(run('Norin the Wary', [['Swamp', 60], ['Exsanguinate', 39]], 50))).toMatch(/Cast Exsanguinate, X = [5-9]/);
  });
  it('gibt Zaxara eine Hydra so groß wie X', () => faster('Zaxara, the Exemplary', ['trig'], [['Forest', 60], ['Hungering Hydra', 39]]));
});

describe('Food, Clue und Treasure', () => {
  it('liest die Token und was sie vermehrt', () => {
    expect(card('Samwise Gamgee').trig).toEqual([expect.objectContaining({ on: 'etb', food: 1 })]);
    expect(card('Tireless Tracker').trig).toContainEqual(expect.objectContaining({ on: 'land', clue: 1 }));
    expect(card('Thraben Inspector').now).toEqual({ clue: 1 });
    expect(card('Academy Manufactor').maker).toBe(1);
    expect(card('Xorn').hoard).toBe(1);
    expect(card('Peregrin Took').baker).toBe(1);
    expect(card('Beastmaster Ascension').quest).toEqual([7, 5]);
    expect(card('Cyberdrive Awakener').awaken).toBe(4);
    // Ein d20 ergibt im Schnitt gut zehn.
    expect(card('Ancient Copper Dragon').trig![0]).toMatchObject({ fight: 1, coins: 10 });
    expect(card('Ancient Silver Dragon').trig![0]).toMatchObject({ fight: 1, cards: 10 });
    expect(card('Ancient Gold Dragon').trig![0]).toMatchObject({ fight: 1, bodies: 10 });
  });
  it('macht mit Academy Manufactor und Beastmaster Ascension schneller', () => {
    const list = (key?: 'maker' | 'quest'): Entry[] => [['Mountain', 40], [{ ...card('Academy Manufactor'), ...(key === 'maker' && { maker: undefined }) }, 10], ['Goldspan Dragon', 10], ['Reckless Fireweaver', 20],
      [{ ...card('Beastmaster Ascension'), pips: '', ...(key === 'quest' && { quest: undefined }) }, 10], ['Lotho, Corrupt Shirriff', 9]];
    const turns = (key?: 'maker' | 'quest') => run('Krenko, Mob Boss', list(key)).typical;
    expect(turns()).toBeLessThan(turns('quest'));
    expect(turns()).toBeLessThan(turns('maker'));
  });
});

describe('Auslöser mit Einschränkung', () => {
  it('liest Herkunft und Mindest-Manawert', () => {
    expect(card('Fire Lord Zuko').trig![0]).toMatchObject({ on: 'cast', src: 'exile', each: 1 });
    expect(card('Celes, Rune Knight').trig![0]).toMatchObject({ on: 'etb', src: 'grave' });
    expect(card('Vega, the Watcher').trig![0]).toMatchObject({ src: 'away' });
    expect(card('Satoru, the Infiltrator').trig![0]).toMatchObject({ src: 'put' });
    expect(card("Y'shtola, Night's Blessed").trig).toContainEqual(expect.objectContaining({ of: 'noncreature', heavy: 3 }));
    expect(card('Smaug, Wicked Worm').trig![0].min).toEqual([1, 'Treasure']);
    expect(card('Guttersnipe').trig![0].src).toBeUndefined();
  });
  it('löst nur bei passenden Zaubern aus', () => {
    const list = (spell: string): Entry[] => [['Mountain', 50], [spell, 49]];
    const hits = (spell: string) => events(run({ ...card('Angry Rabble'), cmd: 1 }, list(spell), 50)).match(/Burn: \d+ damage/g)?.length ?? 0;
    expect(hits('Memnite')).toBe(0); // Manawert 0
    expect(hits('Hill Giant')).toBeGreaterThan(2); // Manawert 4
  });
  it('zählt „aus dem Exil“ nach dem Anteil passender Karten im Deck', () => {
    const turns = (filler: string) => run({ ...card('Fire Lord Zuko'), power: 1 }, [['Mountain', 50], ['Memnite', 25], [filler, 24]]).typical;
    expect(card('Reckless Impulse').impulse).toBe(1);
    expect(turns('Reckless Impulse')).toBeLessThan(turns('Divination'));
  });
});

describe('Auslöser mit Wenn-Bedingung', () => {
  it('liest Lebensgewinn, Commander, City\'s Blessing und „control no …“', () => {
    expect(card('Resplendent Angel').trig![0].min).toEqual([5, 'life']);
    expect(card('Loyal Apprentice').trig![0].min).toEqual([1, 'boss']);
    expect(card('Twilight Prophet').trig![0].min).toEqual([10, 'all']);
    expect(card("Inventors' Fair").trig![0].min).toEqual([3, 'Artifact']);
    expect(card('Ophiomancer').trig!.every((t) => t.none === 'Snake')).toBe(true);
    // Ohne fremde Karten trifft die Bedingung nie zu.
    expect(card('Agent of Treachery').trig).toBeUndefined();
  });
  it('isst Food, wenn eine Karte auf Leben wartet', () => {
    const turns = (food: number) => run({ ...card('Resplendent Angel'), cmd: 1, trig: [{ ...card('Resplendent Angel').trig![0], min: [3, 'life'] }] }, [['Plains', 60], [{ ...card('Memnite'), now: food ? { food } : undefined }, 39]]).typical;
    expect(turns(1)).toBeLessThan(turns(0));
  });
  it('wartet auf die Bedingung', () => {
    const turns = (angel: Partial<Card>) => run({ ...card('Resplendent Angel'), cmd: 1, ...angel }, [['Plains', 60], ['Memnite', 39]]).typical;
    const free = card('Resplendent Angel').trig!.map(({ min: _, ...t }) => t);
    expect(turns({})).toBeGreaterThan(turns({ trig: free }));
  });
});

describe('Karten, die Partien entscheiden', () => {
  it('liest Gratis-Zauber, Massen-Infect und Massen-Reanimation', () => {
    expect(card('Omniscience').gratis).toEqual(['', 99]);
    expect(card('Dracogenesis').gratis).toEqual(['Dragon', 99]);
    expect(card('Rooftop Storm').gratis).toEqual(['Zombie', 99]);
    expect(card('Fierce Guardianship').gratis).toBeUndefined();
    expect(card('Triumph of the Hordes')).toMatchObject({ plague: 1, overrun: 1 });
    expect(card('Mirror Entity').even).toBe(1);
    expect(card('Banner of Kinship').banner).toBe(1);
    expect(card('Rise of the Dark Realms').raise).toEqual([99, 99, 99]);
    expect(card("Patriarch's Bidding").raise).toEqual([99, 99, 99]);
    expect(card('Enslaved Horror').raise).toBeUndefined();
  });
  it('liest Stärke-Grenzen, typisierte Tode und Abwerfen in jedem Upkeep', () => {
    expect(card("Garruk's Uprising").trig).toEqual([{ on: 'etb', of: '', strong: 4, cards: 1 }]);
    expect(card('Welcoming Vampire').trig![0]).toMatchObject({ on: 'etb', weak: 2, once: 1 });
    expect(card('Boggart Shenanigans').trig![0]).toMatchObject({ on: 'dies', hit: 1 });
    expect(card('Marionette Apprentice').trig![1]).toMatchObject({ on: 'dies', hit: 3 });
    expect(card('Necrogen Mists').trig![0]).toMatchObject({ on: 'turn', rivals: 3, strip: 1 / 3 });
    expect(card('Smallpox').strip).toBe(2.5);
  });
  it('gewinnt mit Triumph of the Hordes, Omniscience und Mirror Entity früher', () => {
    const turns = (key: Card) => run('Marwyn, the Nurturer', [['Forest', 40], ['Llanowar Elves', 30], [{ ...key, pips: '' }, 20], ['Hill Giant', 9]]).typical;
    const blank = (name: string) => ({ ...card('Divination'), mv: card(name).mv, draw: undefined });
    for (const name of ['Triumph of the Hordes', 'Mirror Entity']) expect(turns(card(name))).toBeLessThan(turns(blank(name)));
    const big = (key: Card) => run('Marwyn, the Nurturer', [['Forest', 40], ['Llanowar Elves', 10], [{ ...key, pips: '' }, 10], [without('Ancient Bronze Dragon', 'trig'), 39]]).typical;
    expect(big(card('Omniscience'))).toBeLessThan(big(blank('Omniscience')));
  });
  it('zieht mit Garruk\'s Uprising nur für starke Kreaturen', () => {
    const cards = (c: Card) => run({ ...card("Garruk's Uprising"), cmd: 1, mv: 1, pips: '' }, [['Forest', 50], [c, 49]]).cards;
    expect(cards({ ...card('Memnite'), power: 4 })).toBeGreaterThan(cards(card('Memnite')));
  });
});
