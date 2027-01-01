import { describe, expect, it } from 'vitest';
import { prepare, tidy } from '../src/analysis/simulate';
import { card, events, faster, index, run, type Entry } from './play';

describe('Geteilte Karten und Kopien', () => {
  it('rechnet mit der günstigeren Hälfte', () => {
    expect(card('Dusk // Dawn').mv).toBe(4);
    expect(card('Walk-In Closet // Forgotten Cellar')).toMatchObject({ mv: 3, pips: 'G' });
    expect(card('Wear // Tear')).toMatchObject({ mv: 1, pips: 'W' });
    // Die teure Hälfte darf nicht zum Preis der billigen gelten.
    expect(card('Funeral Room // Awakening Hall').raise).toBeUndefined();
    // Doppelseitige Karten bleiben, wie sie sind.
    expect(card('Malakir Rebirth // Malakir Mire').mv).toBe(1);
  });
  it('liest Token-Kopien', () => {
    expect(card('Heat Shimmer').now).toEqual({ dupe: ['Creature', 1, 1, 0] });
    expect(card('Extravagant Replication').trig![0]).toMatchObject({ on: 'turn', dupe: ['Creature', 0, 1, 0] });
    expect(card('Kiki-Jiki, Mirror Breaker').trig![0]).toMatchObject({ tap: 1, dupe: ['Creature', 1, 1, 0] });
    expect(card('Helm of the Host').trig![0]).toMatchObject({ dupe: ['Creature', 2, 1, 1] });
    expect(card('Growing Ranks').trig![0]).toMatchObject({ dupe: ['Token', 0, 1, 1] });
    expect(card('Scute Swarm').trig!.some((t) => t.dupe)).toBe(false);
    expect(card('Ratadrabik of Urborg').trig?.some((t) => t.dupe) ?? false).toBe(false);
    expect(card('Renewed Solidarity').doubleTokens).toBe(1);
    expect(card('Fervent Charge').trig![0]).toMatchObject({ war: 1, flare: 2 });
  });
  it('gewinnt mit Kopien früher', () => {
    const list = (key: Entry): Entry[] => [['Forest', 45], ['Ancient Bronze Dragon', 25], key];
    const turns = (dupe: boolean) => run('Marwyn, the Nurturer', list([{ ...card('Extravagant Replication'), pips: '', mv: 3, ...(!dupe && { trig: undefined }) }, 29])).typical;
    expect(turns(true)).toBeLessThan(turns(false));
  });
});

describe('Fähigkeiten für Mana', () => {
  it('liest Kosten und Wirkung', () => {
    expect(card('Maskwood Nexus').sinks![0]).toMatchObject([3, 1, { bodies: 1, power: 2 }]);
    expect(card('Kinnan, Bonder Prodigy').sinks![0]).toMatchObject([7, 0, { peek: [5, '!Human+Creature', 99, 1] }]);
    expect(card('Sisay, Weatherlight Captain').sinks![0]).toMatchObject([5, 0, { seek: ['Legendary', 4] }]);
    expect(card('Sneak Attack').sinks![0]).toMatchObject([1, 0, { brief: 1, put: [] }]);
    expect(card('Magda, Brazen Outlaw').spend).toEqual([5, 'Artifact|Dragon']);
    // Nur unter einer Bedingung oder mit Nachteil: nicht verlässlich.
    expect(card('Endless Atlas').sinks).toBeUndefined();
    expect(card('Stiltzkin, Moogle Merchant').sinks).toBeUndefined();
  });
  it('liest Eminence, Erkunden und den ersten Zauber im Zug', () => {
    expect(card('Edgar Markov')).toMatchObject({ zone: 1 });
    expect(card('Edgar Markov').trig!.map((t) => t.zone)).toEqual([1, undefined]);
    expect(card('The Ur-Dragon')).toMatchObject({ zone: 1, cheaper: [1, ['dragon']] });
    expect(card('Hakbal of the Surging Soul').trig![0]).toMatchObject({ explore: -1 });
    expect(card('Winota, Joiner of Forces').trig![0]).toMatchObject({ on: 'attacker', of: '!Human', peek: [6, 'Human+Creature', 99, 1] });
    expect(card('Aminatou, Veil Piercer').sale?.slice(0, 2)).toEqual(['Enchantment', 4]);
  });
  it('gewinnt damit früher', () => {
    const list: Entry[] = [['Mountain', 40], ['Plains', 10], ['Grizzly Bears', 20], ['Gigantosaurus', 29]];
    faster('Kinnan, Bonder Prodigy', ['sinks'], list);
    faster('Edgar Markov', ['zone', 'trig'], [['Swamp', 40], ['Vampire Nighthawk', 59]]);
  });
  it('fasst nur gleiche Sätze hintereinander zusammen', () => {
    expect(tidy(['Land: Forest', 'Land: Forest', 'Takes about 1 permanents from opponents', 'Cast A', 'Cast A', 'Cast B', 'Takes about 2 permanents from opponents', 'Cast A']))
      .toEqual(['Land: Forest', 'Land: Forest', 'Takes about 3 permanents from opponents', 'Cast A (2 times)', 'Cast B', 'Cast A']);
    expect(tidy(['Takes about 1 permanents from opponents'])).toEqual(['Takes about 1 permanent from opponents']);
  });
});

describe('Manafarben', () => {
  const real = (n: string) => index.find(n)!;
  it('liest Signets, Hierarchen und Dreifarben-Länder mit der richtigen Menge', () => {
    for (const n of ['Dimir Signet', 'Noble Hierarch', 'Harrow', 'Rattleclaw Mystic', 'Arcane Signet']) expect(card(n).ramp, n).toBe(1);
    for (const n of ['Arcane Sanctum', 'Skycloud Expanse', 'Mystic Gate', 'Prophetic Prism']) expect(card(n).ramp, n).toBeUndefined();
    expect(card('Azorius Chancery').ramp).toBe(1);
    expect(card('Sol Ring').ramp).toBe(2);
    expect(card('Timeless Lotus').ramp).toBe(5);
    expect(card('Chromatic Lantern').rainbow).toBe(1);
  });
  it('spielt Karten erst, wenn die Farben da sind', () => {
    const turns = (lands: Entry[], more: Entry[] = []) => run('Norin the Wary', [...lands, [{ ...card('Gigantosaurus'), pips: 'GG' }, 40], ...more]).typical;
    const green = turns([[real('Forest'), 59]]), mixed = turns([[real('Forest'), 25], [real('Swamp'), 34]]), none = turns([[real('Swamp'), 59]]);
    expect(green).toBeLessThan(mixed);
    expect(mixed).toBeLessThan(none);
    // Duals, Fetchlands und Chromatic Lantern helfen.
    expect(turns([[real('Forest'), 20], [real('Overgrown Tomb'), 39]])).toBeCloseTo(green, 0);
    expect(turns([[real('Swamp'), 59]], [['Chromatic Lantern', 15]])).toBeLessThan(none);
  });
});

describe('Abwerfen, Friedhof und Marken', () => {
  const trig = (n: string, on: string) => card(n).trig?.find((t) => t.on === on);
  it('liest eigenes Abwerfen, auch als Zusatzkosten', () => {
    expect(card('Faithless Looting').toss).toBe(2);
    expect(card('Big Score').toss).toBe(1);
    expect(card('Gamble').toss).toBe(1);
    expect(card('Wheel of Fortune').wheel).toBe(7);
    // Das trifft andere oder ist freiwillig zu umgehen.
    for (const n of ['Bitter Triumph', 'Painful Quandary', 'Torment of Hailfire', 'Plaguecrafter']) expect(card(n).toss, n).toBeUndefined();
    expect(trig('Smuggler\'s Copter', 'turn')).toMatchObject({ cards: 1, toss: 1 });
  });
  it('liest Auslöser beim Abwerfen und beim Verlassen des Friedhofs', () => {
    expect(trig('Monument to Endurance', 'toss')?.steps).toHaveLength(3);
    expect(trig('Glint-Horn Buccaneer', 'toss')).toMatchObject({ of: '', hit: 3 });
    expect(trig('Hashaton, Scarab\'s Fist', 'toss')).toMatchObject({ of: 'Creature', fee: 3, ghost: ['Creature', 4] });
    expect(trig('Teval, the Balanced Scale', 'leave')).toMatchObject({ bodies: 1, power: 2, batch: 1 });
    expect(trig('Teval, the Balanced Scale', 'turn')).toMatchObject({ mill: 3, soil: 1 });
  });
  it('unterscheidet mehr Marken und mehr Token', () => {
    expect(card('Hardened Scales')).toMatchObject({ piles: [1, 1] });
    expect(card('Hardened Scales').doubleTokens).toBeUndefined();
    expect(card('Parallel Lives').piles).toBeUndefined();
    expect(card('Doubling Season')).toMatchObject({ piles: [2, 0], doubleTokens: 1 });
  });
  it('zählt Wachstum gegen Mana nicht als gratis', () => {
    for (const n of ['Maskwood Nexus', 'Castle Ardenvale', 'Idol of Oblivion', 'Cemetery Reaper']) expect(card(n).grow, n).toBeUndefined();
    expect(card('Steel Overseer').grow).toBe(1);
  });
  it('Looten bringt keine Karten, Abwerfen mit Glint-Horn Buccaneer aber Schaden', () => {
    const base: Entry[] = [['Mountain', 40]];
    const loot = run('Norin the Wary', [...base, ['Faithless Looting', 20], ['Gigantosaurus', 39]]);
    const draw = run('Norin the Wary', [...base, ['Night\'s Whisper', 20], ['Gigantosaurus', 39]]);
    expect(loot.cards).toBeLessThan(draw.cards - 1);
    const burns = run('Norin the Wary', [...base, ['Faithless Looting', 20], ['Glint-Horn Buccaneer', 20], ['Gigantosaurus', 19]]);
    expect(burns.burnShare).toBeGreaterThan(0.1);
  });
  it('verdoppelt Marken dauerhaft', () => {
    const hydra = run('Norin the Wary', [['Forest', 50], ['Mossborn Hydra', 20], ['Gigantosaurus', 29]]);
    const plain = run('Norin the Wary', [['Forest', 50], ['Grizzly Bears', 20], ['Gigantosaurus', 29]]);
    expect(hydra.typical).toBeLessThan(plain.typical);
  });
  it('spielt Kopien aus dem Friedhof', () => {
    const copies = run('Hashaton, Scarab\'s Fist', [['Command Tower', 40], ['Faithless Looting', 15], ['Archon of Cruelty', 20], ['Arcane Signet', 24]]);
    expect(copies.example.flatMap((e) => e.events).join()).toMatch(/Copies Archon of Cruelty as a 4\/4/);
  });
});

describe('Opfern und andere Siege', () => {
  it('liest, was geopfert wird', () => {
    const on = (n: string) => card(n).trig!.map((t) => `${t.on}:${t.of}`);
    expect(on('Mirkwood Bats')).toEqual(['sac:Token', 'token:']);
    expect(on('Korvold, Fae-Cursed King')).toEqual(['sac:', 'dies:']);
    expect(on('Mayhem Devil')).toEqual(['sac:', 'dies:', 'strip:']);
    expect(on('Titania, Protector of Argoth')).toEqual(['sac:Land']);
    expect(on('The Gitrog Monster')).toEqual(['sac:Soil']);
    expect(on('Camellia, the Seedmiser')).toContain('sac:Food');
    expect(card('Hearthhull, the Worldseed')).toMatchObject({ raze: [1, 1, { cards: 2 }], trig: [{ on: 'sac', of: 'Land', min: [7, 'turn'], hit: 6 }] });
  });
  it('liest Siegbedingungen, aber nicht „you don’t lose the game“', () => {
    const wins = (n: string) => card(n).wins;
    expect(wins('Felidar Sovereign')).toEqual(['life', 40]);
    expect(wins('Revel in Riches')).toEqual(['Treasure', 10]);
    expect(wins('Halo Fountain')).toEqual(['Creature', 15, 5]);
    expect(wins('Mechanized Production')).toEqual(['copy', 8]);
    expect(wins('Near-Death Experience')).toBeUndefined();
    expect(card('Phyrexian Unlife').finisher).toBeUndefined();
    expect(card('Approach of the Second Sun')).toMatchObject({ finisher: 1, wins: ['again', 2] });
  });
  const win = (key: string, rest: Entry[], text = key) => {
    const r = run('Norin the Wary', [...rest, [{ ...card(key), pips: '' }, 20]]);
    const dull = run('Norin the Wary', [...rest, [{ ...card(key), pips: '', wins: undefined }, 20]]);
    expect(r.typical).toBeLessThan(dull.typical);
    expect(events(r)).toContain(`${text} wins the game`);
  };
  it('gewinnt ohne Schaden', () => {
    win('Approach of the Second Sun', [['Plains', 50], ['Divination', 29]]);
    win('Felidar Sovereign', [['Plains', 45], ['Soul Warden', 10], ['Angel of Mercy', 24]]);
    win('Mechanized Production', [['Island', 45], ['Divination', 34]]);
  });
  it('holt alle Verzauberungen zurück', () => {
    const list: Entry[] = [['Forest', 35], ['Stitcher\'s Supplier', 14], ['Overwhelming Splendor', 30], ['Replenish', 20]];
    expect(card('Replenish').revive).toBe('Enchantment');
    expect(events(run('Norin the Wary', list))).toMatch(/Cast Replenish\nReturns /);
  });
});

describe('Sagas und Commander-Mechaniken', () => {
  it('liest Kapitel einzeln', () => {
    expect(card('In the Darkness Bind Them').saga).toMatchObject([{ bodies: 1, power: 3 }, { bodies: 1, power: 3 }, { bodies: 1, power: 3 }, { tempt: 1 }]);
    expect(card('The Eldest Reborn').saga?.[2]).toEqual({ raise: [1, 99, 99] });
    expect(card('Urza\'s Saga').saga).toMatchObject([null, { bodies: 1, by: 'Artifact', fee: 3 }, { seek: ['Artifact', 1] }]);
    expect(card('Fable of the Mirror-Breaker // Reflection of Kiki-Jiki').flips).toBe(2);
    // Die Schätze gibt es erst, wenn Smaug stirbt. Joshua ist selbst keine Saga.
    expect(card('There and Back Again').saga?.[2]).toMatchObject({ bodies: 1, power: 6 });
    expect(card('There and Back Again').saga?.[2]?.coins).toBeUndefined();
    expect(card('Joshua, Phoenix\'s Dominant // Phoenix, Warden of Fire').saga).toBeUndefined();
  });
  it('spielt jeden Zug ein Kapitel, Tom Bombadil holt die nächste Saga', () => {
    const r = run('Tom Bombadil', [['Command Tower', 45], ['In the Darkness Bind Them', 54]]);
    const turns = r.example.map((t) => t.events.filter((e) => /^In the Darkness/.test(e)).join());
    const at = turns.findIndex((x) => /chapter I$|chapter I,/.test(x));
    expect(turns[at + 1]).toContain('chapter II');
    expect(turns[at + 2]).toContain('chapter III');
  });
  it('sammelt Erfahrungsmarken', () => {
    expect(card('Meren of Clan Nel Toth').trig).toMatchObject([{ on: 'dies', xp: 1 }, { on: 'turn', raise: [1, 99, -1] }]);
    expect(card('Kalemne, Disciple of Iroas').star).toEqual(['xp', 1]);
    expect(card('Minthara, Merciless Soul')).toMatchObject({ trig: [{ xp: 1 }, { flare: 1, by: 'xp' }] });
    expect(card('Minthara, Merciless Soul').anthem).toBeUndefined();
    faster('Ezuri, Claw of Progress', ['trig'], [['Forest', 45], ['Llanowar Elves', 54]]);
  });
  it('spielt Karten aus dem Graveyard', () => {
    expect(card('Muldrotha, the Gravetide').unbury).toHaveLength(4);
    expect(card('Karador, Ghost Chieftain')).toMatchObject({ unbury: [['Creature', 99]], lighter: 'grave' });
    expect(card('Lurrus of the Dream-Den').unbury?.[0][1]).toBe(2);
    expect(card('Treasure Cruise').lighter).toBe('mine');
    const r = run('Muldrotha, the Gravetide', [['Command Tower', 45], ['Stitcher\'s Supplier', 20], ['Gigantosaurus', 34]]);
    expect(events(r)).toMatch(/Cast \w[^\n]* from the graveyard/);
  });
  it('bekommt zusätzliche Upkeeps', () => {
    expect(card('Phyrexian Arena').trig?.[0].early).toBe(1);
    const list: Entry[] = [['Command Tower', 45], ['Descent into Avernus', 54]];
    faster('Obeka, Splitter of Seconds', ['trig'], list);
    expect(events(run('Obeka, Splitter of Seconds', list))).toContain('2 additional upkeeps');
  });
  it('spielt Chatterfang, Bello, Zinnia und Marrow-Gnawer', () => {
    faster('Chatterfang, Squirrel General', ['chatter'], [['Command Tower', 45], ['Raise the Alarm', 54]]);
    faster('Bello, Bard of the Brambles', ['stirs'], [['Command Tower', 45], ...['Hedron Archive', 'Thran Dynamo', 'Gilded Lotus', 'Doubling Season', 'Greater Good', 'Unnatural Growth'].map((n): Entry => [n, 9])]);
    faster('Zinnia, Valley\'s Voice', ['broods'], [['Command Tower', 45], ['Siege-Gang Commander', 54]]);
    faster('Marrow-Gnawer', ['trig'], [['Swamp', 45], ['Rat Colony', 54]]);
  });
  it('löst bei Artefakten und Verzauberungen aus, auch bei Schätzen', () => {
    const list = (n: string): Entry[] => [['Command Tower', 40], [n, 20], ['Strike It Rich', 20], ['Arcane Signet', 19]];
    expect(run('Norin the Wary', list('Reckless Fireweaver')).burnShare).toBeGreaterThan(0.2);
    expect(run('Norin the Wary', [['Command Tower', 40], ['Eidolon of Blossoms', 20], ['Oath of Nissa', 39]]).cards).toBeGreaterThan(run('Norin the Wary', [['Command Tower', 40], ['Grizzly Bears', 20], ['Oath of Nissa', 39]]).cards);
  });
  it('legendäre Token entstehen nur einmal', () => {
    expect(card('Kiora, the Rising Tide').trig?.[0]).toMatchObject({ none: 'Legendary Octopus', min: [7, 'mine'] });
    expect(card('Marit Lage\'s Slumber').trig).toBeUndefined();
  });
});

describe('Skullclamp und Ausrüstung', () => {
  it('liest Preis und Karten, ohne jeden Zug gratis zu ziehen', () => {
    expect(card('Skullclamp').clamp).toEqual([1, 2]);
    expect(card('Skullclamp').trig).toBeUndefined();
    expect(card('Mask of Memory').clamp).toBeUndefined();
  });
  /** Zusätzliche Karten nach sechs Zügen, im Schnitt über 40 Partien. Progenitus kommt so früh nie ins Spiel. */
  const early = (list: Entry[]) => {
    const { start } = prepare({ name: 'x', combos: [], commanders: [card('Progenitus')], main: list.map(([c, qty]) => ({ card: card(c as string), qty })) }, 4, 7);
    let sum = 0;
    for (let g = 0; g < 40; g++) { const game = start(g); for (let t = 0; t < 6; t++) game.step(); sum += game.end().cards; }
    return sum / 40;
  };
  it('zieht nur, wenn eine kleine Kreatur stirbt', () => {
    expect(early([['Swamp', 40], ['Skullclamp', 20], ['Colossal Dreadmaw', 39]])).toBe(0);
    expect(early([['Swamp', 40], ['Skullclamp', 20], ['Ornithopter', 39]])).toBe(0);
    expect(early([['Swamp', 40], ['Skullclamp', 20], ['Memnite', 39]])).toBeGreaterThan(2);
  });
  it('Ausrüstung zieht ohne Kreaturen keine Karten', () => {
    expect(early([['Swamp', 40], ['Mask of Memory', 59]])).toBe(0);
    expect(early([['Swamp', 40], ['Mask of Memory', 20], ['Memnite', 39]])).toBeGreaterThan(2);
  });
});

describe('Karten nicht umsonst ziehen', () => {
  it('liest bezahlte, geopferte und einmalige Karten', () => {
    const sinks = (n: string) => card(n).sinks;
    expect(sinks('Staff of Domination')).toEqual([[5, 1, { cards: 1 }]]);
    expect(sinks('Yawgmoth, Thran Physician')).toEqual([[0, 0, { cards: 1, sac: 1 }]]);
    expect(sinks('Ayara, First of Locthwain')).toEqual([[0, 1, { cards: 1, sac: 1 }]]);
    expect(sinks('Insight Engine')?.[0][2]).toMatchObject({ climb: 1 });
    expect(card('Kozilek, Butcher of Truth').now).toMatchObject({ cards: 4 });
    for (const n of ['Thrasios, Triton Hero', 'Spectral Sailor', 'Kozilek, Butcher of Truth', 'Scroll Rack']) expect(card(n).earns, n).toBe(1);
    // Auslöser und Dauerwirkungen ziehen weiter von selbst.
    for (const n of ['Rhystic Study', 'Phyrexian Arena', 'Howling Mine', "Herald's Horn", 'Tocasia\'s Welcome', 'Up the Beanstalk', 'Gathering Stone']) expect(card(n).earns, n).toBeUndefined();
  });
  it('Staff of Domination zieht ohne freies Mana keine Karten', () => {
    const cards = (qty: number) => {
      const { start } = prepare({ name: 'x', combos: [], commanders: [card('Progenitus')], main: [{ card: card('Swamp'), qty }, { card: card('Staff of Domination'), qty: 99 - qty }] }, 4, 7);
      let sum = 0;
      for (let g = 0; g < 40; g++) { const game = start(g); for (let t = 0; t < 4; t++) game.step(); sum += game.end().cards; }
      return sum;
    };
    expect(cards(50)).toBe(0);
  });
  it('liest Karten, die zusätzliche Karten verdoppeln, und Auslöser mit vielen Karten', () => {
    for (const n of ["Teferi's Ageless Insight", "Alhammarret's Archive", 'Thought Reflection']) expect(card(n).brims, n).toBe(1);
    // Erst bei Max speed.
    expect(card('Vnwxt, Verbose Host').brims).toBeUndefined();
    expect(card('Jin-Gitaxias, Core Augur').trig).toEqual([{ on: 'turn', of: '', cards: 7 }]);
    expect(card('Coveted Jewel').now).toMatchObject({ cards: 3 });
    // Kinnan schaut nur gegen Mana nach, der Gegner von Kuroki zieht selbst.
    for (const n of ['Kinnan, Bonder Prodigy', 'Loot, Exuberant Explorer', 'Coveted Jewel']) expect(card(n).earns, n).toBe(1);
    expect(card('Kuroki, Thief of Talents').trig?.some((t) => t.cards)).toBe(false);
  });
  it('Alhammarret verdoppelt nur, was andere Karten ziehen', () => {
    const cards = (...names: string[]) => {
      const { start } = prepare({ name: 'x', combos: [], commanders: [card('Progenitus')], main: [{ card: card('Swamp'), qty: 50 }, { card: card('Dark Ritual'), qty: 10 }, ...names.map((n) => ({ card: card(n), qty: 20 }))] }, 4, 7);
      let sum = 0;
      for (let g = 0; g < 60; g++) { const game = start(g); for (let t = 0; t < 8; t++) game.step(); sum += game.end().cards; }
      return sum;
    };
    expect(cards("Alhammarret's Archive", 'Darksteel Relic')).toBe(0);
    expect(cards("Alhammarret's Archive", 'Phyrexian Arena')).toBeGreaterThan(cards('Darksteel Relic', 'Phyrexian Arena') * 1.3);
  });
});
