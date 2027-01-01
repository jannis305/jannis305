import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { simulate, tidy } from '../src/analysis/simulate';
import { cardImpact } from '../src/analysis/cardImpact';
import { readable } from '../src/analysis/score';
import type { Card } from '../src/types';
import { anyColor, loadData } from './reference';

const data = loadData();
const { index } = data;
const card = anyColor(data);
type Entry = [string | Card, number];
const run = (cmd: string | Card, cards: Entry[], n = 400) => simulate({
  name: 'x', combos: [], commanders: [typeof cmd === 'string' ? card(cmd) : cmd],
  main: cards.map(([c, qty]) => ({ card: typeof c === 'string' ? card(c) : c, qty })),
}, n);
const events = (r: ReturnType<typeof run>) => r.example.flatMap((t) => t.events).join('\n');
/** Mit diesen Merkmalen des Commanders gewinnt das Deck früher. */
const faster = (cmd: string, keys: (keyof Card)[], list: Entry[]) => expect(run(cmd, list).typical).toBeLessThan(run(without(cmd, ...keys), list).typical);
/** Dieselbe Karte ohne bestimmte Merkmale, zum Vergleich. */
const without = (n: string, ...keys: (keyof Card)[]): Card => { const c = { ...card(n) }; for (const k of keys) delete c[k]; return c; };

describe('Länder und Schätze', () => {
  it('liest zusätzliche Länder, Fetchlands und Schätze', () => {
    expect(card('Azusa, Lost but Seeking')).toMatchObject({ acres: 2, flow: 1 });
    expect(card('Crucible of Worlds').regrow).toBe(1);
    expect(card('Oracle of Mul Daya')).toMatchObject({ acres: 1, tops: 1 });
    expect(card('Verdant Catacombs').fetch).toBe(1);
    expect(card('Evolving Wilds')).toMatchObject({ fetch: 1, tapped: 1 });
    expect(card('Goldspan Dragon').trig?.[0]).toMatchObject({ war: 1, coins: 1 });
    expect(card('Tireless Provisioner').trig?.[0]).toMatchObject({ on: 'land', coins: 1 });
    expect(card('Big Score').stash).toBe(2);
    expect(card('Sol Ring').flow).toBeUndefined();
  });
  const deck = (lands: string): Entry[] => [['Forest', 24], [lands, 20], ['Rampaging Baloths', 10], ['Llanowar Elves', 15], ['Colossal Dreadmaw', 30]];
  it('zählt bei Fetchlands zwei Länder', () => {
    expect(run('Jedit Ojanen', deck('Windswept Heath')).typical).toBeLessThan(run('Jedit Ojanen', deck('Forest')).typical);
  });
  it('spielt mit Azusa mehrere Länder pro Zug', () => {
    expect(Math.max(...run('Azusa, Lost but Seeking', [['Forest', 60], ['Rampaging Baloths', 39]]).example.map((t) => t.events.filter((e) => /^Land/.test(e)).length))).toBeGreaterThan(1);
  });
  it('trifft mit Omnath nur beim dritten Land im Zug', () => {
    const omnath = card('Omnath, Locus of Creation');
    expect(omnath.trig?.[0].steps?.map((s) => [s.heal, s.coins, s.hit])).toEqual([[4, undefined, undefined], [undefined, 4, undefined], [undefined, undefined, 12]]);
    expect(run(omnath, [['Forest', 99]], 50).burnShare).toBe(0); // höchstens ein Land pro Zug
  });
});

describe('Auslöser verdoppeln', () => {
  it.each([
    ['Isshin, Two Heavens as One', ['war', '']], ['Teysa Karlov', ['dies', '']], ['Veyran, Voice of Duality', ['cast', '']],
    ['Harmonic Prodigy', ['any', 'Shaman|Wizard']], ['Annie Joins Up', ['any', 'Legendary']], ['Ancient Greenwarden', ['land', '']],
  ])('%s', (n, want) => expect(card(n).echo).toEqual(want));
  it('hält Eintritte getrennt', () => {
    expect(card('Panharmonicon')).toMatchObject({ doubles: 1 });
    expect(card('Ancient Greenwarden').doubles).toBeUndefined();
  });
  it('macht Isshin mit Angriffsauslösern schneller', () => {
    const list: Entry[] = [['Plains', 37], ['Hero of Bladehold', 30], ['Gray Ogre', 32]];
    expect(run('Isshin, Two Heavens as One', list).typical).toBeLessThan(run(without('Isshin, Two Heavens as One', 'echo'), list).typical);
  });
});

describe('Lebensgewinn, Gift und Abwerfen', () => {
  it('belohnt Lebensgewinn nur mit passenden Karten', () => {
    expect(card('Soul Warden').trig?.[0]).toMatchObject({ on: 'etb', heal: 1 });
    const list = (x: string): Entry[] => [['Plains', 37], ['Soul Warden', 20], [x, 15], ['Raise the Alarm', 27]];
    expect(run('Heliod, Sun-Crowned', list('Marauding Blight-Priest')).burnShare).toBeGreaterThan(0.1);
    expect(run('Isamaru, Hound of Konda', list('Gray Ogre')).burnShare).toBe(0);
  });
  it('liest und zählt Gift', () => {
    expect(card('Skrelv, Defector Mite').toxic).toBe(1);
    expect(card('Infectious Inquiry').venom).toBe(3);
    const list = (x: string): Entry[] => [['Forest', 38], [x, 40], ['Llanowar Elves', 21]];
    expect(run('Isamaru, Hound of Konda', list('Glistener Elf')).typical).toBeLessThan(run('Isamaru, Hound of Konda', list('Elvish Mystic')).typical);
    expect(events(run('Isamaru, Hound of Konda', list('Glistener Elf')))).toMatch(/poison counters so far/);
  });
  it('holt mit Tergrid, was Gegner abwerfen', () => {
    expect(card('Tergrid, God of Fright').trig?.[0]).toMatchObject({ on: 'strip', spoils: 1 });
    const list: Entry[] = [['Swamp', 38], ['Mind Rot', 20], ['Fleshbag Marauder', 20], ['Gray Ogre', 21]];
    expect(events(run('Tergrid, God of Fright', list))).toMatch(/Takes about \d+ permanents from opponents/);
  });
  it('rechnet Boni bis zum Zugende nicht dauerhaft', () => {
    expect(card('Syr Alin, the Lion\'s Claw').trig?.[0]).toMatchObject({ flare: 1 });
    expect(card('Syr Alin, the Lion\'s Claw').trig?.[0].each).toBeUndefined();
  });
});

describe('Zauber auf eigene Kreaturen', () => {
  it('liest Ziel, Kopieren, Rückkehr und Heroic', () => {
    expect(card('Expedite').aims).toBe(2);
    expect(card('Lightning Bolt').aims).toBeUndefined();
    expect(card('Swords to Plowshares').aims).toBeUndefined();
    expect(card('Zada, Hedron Grinder').fan).toBe(1);
    expect(card('Feather, the Redeemed').refund).toBe(1);
    expect(card('Phalanx Leader').trig).toEqual([{ on: 'aim', of: 'self', each: 1 }]);
    expect(card('Season of Growth').trig?.[0]).toMatchObject({ on: 'aim', of: '', cards: 1 });
    expect(card('Storm-Kiln Artist').trig?.[0].copies).toBe(1);
  });
  const list: Entry[] = [['Mountain', 37], ['Dragon Fodder', 22], ['Expedite', 20], ['Brute Strength', 20]];
  it('kopiert mit Zada auf das ganze Team', () => {
    const zada = run('Zada, Hedron Grinder', list);
    expect(events(zada)).toMatch(/Copied \d+ times/);
    const plain = run(without('Zada, Hedron Grinder', 'fan'), list);
    expect(zada.typical).toBeLessThan(plain.typical);
    expect(zada.cards).toBeGreaterThan(plain.cards);
  });
  it('holt mit Feather Zauber zurück und wartet auf sie', () => {
    const r = run('Feather, the Redeemed', [['Mountain', 20], ['Plains', 20], ['Expedite', 40], ['Gray Ogre', 19]]);
    expect(events(r)).toMatch(/Back to hand: /);
    const turn = r.example.findIndex((t) => t.events.some((e) => /Commander: Feather/.test(e)));
    expect(r.example.slice(0, turn).flatMap((t) => t.events).join()).not.toMatch(/Expedite/);
  });
});

describe('Regeln für das ganze Team', () => {
  it('liest Kopien, Widerstandskraft, Mill, Rabatte und Ziehen', () => {
    expect(card('Miirym, Sentinel Wyrm').mirror).toEqual(['Dragon', 0, 0]);
    expect(card('Flameshadow Conjuring').mirror).toEqual(['', 1, 1]);
    expect(card('Wall of Omens')).toMatchObject({ wall: 1, power: 0, butt: 4 });
    expect(card('Arcades, the Strategist')).toMatchObject({ stiff: 2, march: 1 });
    expect(card('Ruin Crab').trig?.[0]).toMatchObject({ on: 'land', rout: [3, 1] });
    expect(card('Traumatize').rout).toEqual([-1, 0]);
    expect(card('Ghalta, Primal Hunger').lighter).toBe('power');
    expect(card('Thought Monitor').lighter).toBe('Artifact');
    expect(card('Niv-Mizzet, Parun').trig?.[0]).toMatchObject({ on: 'draw', hit: 1 });
    expect(card('Minn, Wily Illusionist').trig?.[0]).toMatchObject({ on: 'draw', nth: 2 });
    expect(card('Altar of Dementia').rout).toBeUndefined();
  });
  it('kopiert mit Miirym eintretende Drachen', () => faster('Miirym, Sentinel Wyrm', ['mirror'], [['Forest', 40], ['Shivan Dragon', 40], ['Rampant Growth', 19]]));
  it('lässt mit Arcades Mauern angreifen, sonst nicht', () => {
    const walls: Entry[] = [['Forest', 40], ['Wall of Omens', 59]];
    faster('Arcades, the Strategist', ['stiff', 'march'], walls);
    expect(run('Isamaru, Hound of Konda', walls).typical).toBeGreaterThan(14);
  });
  it('macht Tifa mit jedem Land stärker', () => faster('Tifa Lockhart', ['trig'], [['Forest', 40], ['Evolving Wilds', 20], ['Bonesplitter', 20], ['Rampant Growth', 19]]));
  it('gewinnt mit leeren Bibliotheken', () => {
    expect(events(run('Bruvac the Grandiloquent', [['Island', 45], ['Ruin Crab', 30], ['Maddening Cacophony', 24]]))).toMatch(/Opponents have no library left/);
  });
  it('zählt Schaden beim Ziehen', () => {
    const list: Entry[] = [['Island', 45], ['Divination', 54]];
    expect(run('Niv-Mizzet, Parun', list).burnShare).toBeGreaterThan(run(without('Niv-Mizzet, Parun', 'trig'), list).burnShare);
  });
  it('gibt mit Anger im Graveyard Haste', () => {
    expect(events(run('Meren of Clan Nel Toth', [['Forest', 40], ['Anger', 5], ['Stitcher\'s Supplier', 30], ['Gray Ogre', 24]]))).toMatch(/Haste from the graveyard/);
  });
});

describe('Extrazüge, Ninjutsu, Amass und Enttappen', () => {
  it('liest die Karten', () => {
    expect(card('Time Stretch').encore).toBe(2);
    for (const n of ['Final Fortune', 'Perch Protection', 'Plea for Power', 'Seedtime', 'Time Sieve']) expect(card(n).encore).toBeUndefined();
    expect(card('Yuriko, the Tiger\'s Shadow').ninja).toBe(2);
    expect(card('Satoru Umezawa').ninjas).toBe(4);
    expect(card('Seedborn Muse').wakes).toBe('all');
    expect(card('Unwinding Clock').wakes).toBe('Artifact');
    expect(card('Wilderness Reclamation').wakes).toBe('Land');
    expect(card('Vedalken Orrery').flash).toBe(2);
    expect(card('Faithless Looting').flash).toBeUndefined();
    expect(card('Dreadhorde Invasion').trig?.[0]).toMatchObject({ on: 'turn', power: 1 });
    expect(card('Lazotep Plating')).toMatchObject({ bodies: 1, power: 1, kin: 'Army' });
  });
  const beats = (cmd: string, list: Entry[], other: Entry[]) => expect(run(cmd, list).typical).toBeLessThan(run(cmd, other).typical);
  it('spielt einen weiteren Zug, ohne dass die Runde weitergeht', () => {
    const base: Entry[] = [['Island', 45], ['Mind Stone', 10], ['Wind Drake', 24]];
    beats('Isamaru, Hound of Konda', [...base, ['Time Warp', 20]], [...base, ['Final Fortune', 20]]);
    const { example } = run('Isamaru, Hound of Konda', [...base, ['Time Warp', 20]]);
    expect(events({ example } as never)).toMatch(/Extra turn/);
  });
  it('bringt Ninjas billiger und angreifend ins Spiel', () => {
    const list: Entry[] = [['Swamp', 40], ['Ornithopter', 20], ['Fallen Shinobi', 39]];
    expect(events(run('Isamaru, Hound of Konda', list))).toMatch(/Ninjutsu: Fallen Shinobi/);
  });
  it('tappt mit Seedborn Muse auch in fremden Zügen', () => {
    beats('Krenko, Mob Boss', [['Mountain', 60], ['Seedborn Muse', 39]], [['Mountain', 60], ['Colossal Dreadmaw', 39]]);
  });
});

describe('Mengen nach dem Board', () => {
  it('liest, wonach sich Stärke und Auslöser richten', () => {
    expect(card('Adeline, Resplendent Cathar').star).toEqual(['Creature', 1]);
    expect(card('Consuming Aberration').star).toEqual(['foes', 1]);
    expect(card('Haughty Djinn').star).toEqual(['spells', 1]);
    expect(card('Grizzly Bears').star).toBeUndefined();
    expect(card('The Scarab God').trig?.[0]).toMatchObject({ by: 'Zombie', hit: 3, per: 1 });
    expect(card('Endless Ranks of the Dead').trig?.[0]).toMatchObject({ by: 'Zombie', share: 0.5, power: 2 });
    expect(card('Digsite Engineer').trig?.[0]).toMatchObject({ by: 'Artifact', tall: 1, fee: 2 });
    expect(card('Gray Merchant of Asphodel').now).toMatchObject({ by: 'pips:B', hit: 3, per: 1 });
    expect(card('Shamanic Revelation').now).toMatchObject({ by: 'Creature', cards: 1 });
    expect(card('Hope Estheim').trig?.[0]).toMatchObject({ by: 'life', rout: [1, 1] });
    expect(card('The Necrobloom').trig?.[0].late).toEqual([8, 2]);
    expect(card('Yurlok of Scorch Thrash').trig?.[0]).toMatchObject({ per: 2, hit: 6, tap: 1 });
  });
  it('liest Ersatz für Farbkosten, Changelings und Lebensgewinn', () => {
    expect(card('Morophon, the Boundless')).toMatchObject({ prism: ['WUBRG', 1], shifter: 1 });
    expect(card("K'rrik, Son of Yawgmoth")).toMatchObject({ prism: ['B', 0], phy: 3 });
    expect(card('Fist of Suns').flat).toBe(5);
    expect(card('Rhox Faithmender').lush).toBe(2);
    expect(card('Beacon of Immortality').now?.heal).toBe(30);
  });
  it('macht Kreaturen und Auslöser mit dem Board stärker', () => {
    faster('Adeline, Resplendent Cathar', ['star'], [['Plains', 40], ['Savannah Lions', 59]]);
    const shrines: Entry[] = [['Swamp', 40], ['Sanctum of Stone Fangs', 1], ['Honden of Infinite Rage', 1], ['Go-Shintai of Ancient Wars', 1], ['Honden of Life\'s Web', 1]];
    const flat = shrines.map(([c, n]): Entry => { const x = card(c as string); return [{ ...x, type: x.type.replace('Shrine', 'Saga') }, n]; });
    expect(run('Isamaru, Hound of Konda', shrines).typical).toBeLessThan(run('Isamaru, Hound of Konda', flat).typical + 0.01);
  });
  it('macht mit Morophon Zauber des gewählten Typs billiger', () => {
    faster('Morophon, the Boundless', ['prism'], [['Forest', 50], ['Worn Powerstone', 20], ['Siege Dragon', 29]]);
  });
});

describe('Beste und schwächste Karten', () => {
  it('findet die Karte, die das Deck trägt, und lässt Antworten weg', () => {
    const { cards } = JSON.parse(readFileSync('public/cards.json', 'utf8')) as { cards: Card[] };
    // 56 verschiedene Kreaturen ohne lesbare Fähigkeiten, dazu die Karten, um die es geht.
    const plain = cards.filter((c) => /^Creature/.test(c.type) && c.mv === 2 && c.power === 3 && !readable({ ...c, power: undefined })).slice(0, 56);
    const main: [Card, number][] = [[card('Forest'), 38], ...plain.map((c): [Card, number] => [c, 1]), ...['Sol Ring', 'Craterhoof Behemoth', 'Worldspine Wurm', 'Beast Within', 'Swiftfoot Boots'].map((n): [Card, number] => [card(n), 1])];
    const deck = { name: 'x', combos: [], commanders: [card('Jedit Ojanen')], main: main.map(([c, qty]) => ({ card: c, qty })) };
    const { best, weakest } = cardImpact(deck, 4, 6000);
    expect(best[0].name).toBe('Sol Ring');
    expect(best[0].turns).toBeLessThan(-0.3);
    expect(weakest.map((x) => x.name)).toContain('Worldspine Wurm');
    expect(weakest.map((x) => x.name)).not.toContain('Beast Within');
    expect(weakest.map((x) => x.name)).not.toContain('Swiftfoot Boots');
  });
});

describe('Hinweis auf nicht gelesene Karten', () => {
  it('nennt keine Karten, deren Wirkung zählt', () => {
    for (const n of ['Dragon Fodder', 'Rhythm of the Wild', 'Soul Warden', 'Isshin, Two Heavens as One', 'Crucible of Worlds']) expect(readable(card(n))).toBe(true);
    // Ohne Gegner wirkungslos ist etwas anderes als nicht gelesen.
    for (const n of ['Gray Ogre', 'Whispersilk Cloak', 'Vedalken Orrery', 'Hardened Scales']) expect(readable(card(n))).toBe(true);
    expect(readable({ ...card('Gray Ogre'), power: undefined, idle: undefined })).toBe(false);
  });
});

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
    const big = (key: Card) => run('Marwyn, the Nurturer', [['Forest', 40], ['Llanowar Elves', 10], [{ ...key, pips: '' }, 10], ['Ancient Bronze Dragon', 39]]).typical;
    expect(big(card('Omniscience'))).toBeLessThan(big(blank('Omniscience')));
  });
  it('zieht mit Garruk\'s Uprising nur für starke Kreaturen', () => {
    const cards = (c: Card) => run({ ...card("Garruk's Uprising"), cmd: 1, mv: 1, pips: '' }, [['Forest', 50], [c, 49]]).cards;
    expect(cards({ ...card('Memnite'), power: 4 })).toBeGreaterThan(cards(card('Memnite')));
  });
});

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

describe('Kopien, Wiederkehrer und geopferte Artefakte', () => {
  it('liest, wer Zauber kopiert', () => {
    expect(card('Swarm Intelligence').trig).toEqual([{ on: 'cast', of: 'spell', copy: 1 }]);
    expect(card('Double Vision').trig).toMatchObject([{ copy: 1, once: 1 }]);
    expect(card('Fire Lord Azula').trig).toMatchObject([{ of: 'Instant', copy: 1 }]);
    expect(card('Archmage of Echoes').trig).toMatchObject([{ of: 'Faerie|Wizard', copy: 1 }]);
    expect(card('Krark, the Thumbless').trig).toMatchObject([{ copy: 0.5 }]);
    expect(card('Thousand-Year Storm').storms).toBe(1);
    expect(card('Ashling, the Limitless').evokes).toEqual(['Elemental', 4]);
  });
  it('kopiert Zauber und Kreaturen', () => {
    expect(events(run('Fire Lord Azula', [['Command Tower', 45], ['Raise the Alarm', 54]]))).toContain('Copies Raise the Alarm');
    faster('Ulalek, Fused Atrocity', ['trig'], [['Command Tower', 45], ['Matter Reshaper', 54]]);
    faster('Ashling, the Limitless', ['evokes'], [['Command Tower', 45], ['Avenger of Zendikar', 54]]);
    faster('Silverquill, the Disputant', ['casualty'], [['Command Tower', 45], ['Raise the Alarm', 54]]);
  });
  it('lässt Kreaturen aus dem Graveyard zurückkehren', () => {
    expect(card('Gravecrawler').rises).toEqual([1, 'Zombie']);
    expect(card('Reassembling Skeleton').rises).toEqual([2, '']);
    expect(card('Bloodghast').rises).toEqual([0, 'land']);
    expect(card('Drownyard Temple').rises).toBeUndefined();
    expect(card('Kitchen Finks').undying).toBe(1);
    expect(card('Mikaeus, the Unhallowed')).toMatchObject({ again: 1, anthem: 1 });
    const r = run('Norin the Wary', [['Command Tower', 40], ['Reassembling Skeleton', 20], ['Viscera Seer', 19], ['Blood Artist', 20]]);
    expect(events(r)).toContain('Reassembling Skeleton returns from the graveyard');
  });
  it('opfert Artefakte, mit Ragost auch als Food', () => {
    expect(card('Ragost, Deft Gastronaut')).toMatchObject({ feast: 1, sinks: [[1, 1, { hit: 9, eats: ['Food', 1] }], [3, 0, { eats: ['Food', 2] }]] });
    expect(card('Sai, Master Thopterist').sinks).toEqual([[2, 0, { cards: 1, eats: ['Artifact', 2] }]]);
    faster('Ragost, Deft Gastronaut', ['sinks'], [['Command Tower', 45], ['Strike It Rich', 30], ['Grizzly Bears', 24]]);
  });
  it('liest weitere Rabatte und seltene Boni', () => {
    expect(card('Goblin Anarchomancer').cheaper).toEqual([1, ['red', 'green']]);
    expect(card('Goreclaw, Terror of Qal Sisma').cheaper).toEqual([2, ['power4']]);
    expect(card('Jetmir, Nexus of Revels').trig).toMatchObject([{ min: [3, 'Creature'] }, { min: [6, 'Creature'] }, { dbl: 3, min: [9, 'Creature'] }]);
    expect(card('Death Baron').anthem).toBe(1);
  });
  it('wartet bei Combos auf das fehlende Zusatzteil', () => {
    const celes = card('Celes, Rune Knight');
    const go = (persist: number) => {
      const list: [string, number][] = [['Command Tower', 45], ['Goblin Bombardment', 30], ['Kitchen Finks', persist], ['Grizzly Bears', 24 - persist]];
      const main = list.filter(([, n]) => n).map(([n, qty]) => ({ card: card(n), qty }));
      const combos = data.combos.find([celes, ...main.map((d) => d.card)], [celes]);
      return { combos, sim: simulate({ name: 'x', commanders: [celes], combos, main }, 200) };
    };
    expect(go(0).combos.some((c) => c.cards.includes('Goblin Bombardment') && c.wins)).toBe(false);
    expect(go(1).combos.find((c) => c.cards.includes('Goblin Bombardment'))?.needs).toEqual([['Kitchen Finks']]);
    expect(go(24).sim.win[1]).toBeLessThan(go(1).sim.win[1]);
  });
});

describe('Ring, Dungeons, Rad-Marken und Zauber aus dem Graveyard', () => {
  it('liest sie', () => {
    expect(card('Call of the Ring').trig).toContainEqual({ on: 'turn', of: '', early: 1, tempt: 1 });
    expect(card('Claim the Precious').now).toEqual({ tempt: 1 });
    expect(card('White Plume Adventurer').now).toEqual({ venture: 1, lead: 1 });
    expect(card('Sefris of the Hidden Ways').trig).toMatchObject([{ on: 'dungeon', raise: [1, 99, 99] }, { churn: 1, venture: 1 }]);
    expect(card('The Wise Mothman').trig).toMatchObject([{ war: 1, rads: 3 }, { on: 'milled', each: 1 }]);
    expect(card('Blind Obedience').trig).toMatchObject([{ on: 'cast', fee: 1, hit: 3, drain: 1 }]);
    expect(card('Mizzix\'s Mastery').now).toEqual({ recite: [99, 1, 0, 4] });
    expect(card('Kess, Dissident Mage').trig).toMatchObject([{ recite: [99, 1, 1] }]);
    expect(card('Training Grounds').eases).toEqual(['Creature', 2]);
  });
  it('spielt Ring und Dungeon aus', () => {
    const ring = run('Norin the Wary', [['Command Tower', 45], ['Claim the Precious', 30], ['Grizzly Bears', 24]]);
    expect(events(ring)).toContain('The Ring tempts you (2 times so far)');
    expect(ring.typical).toBeLessThan(run('Norin the Wary', [['Command Tower', 45], ['Murder', 30], ['Grizzly Bears', 24]]).typical);
    expect(events(run('Nadaar, Selfless Paladin', [['Command Tower', 45], ['Grizzly Bears', 54]]))).toContain('Completes a dungeon');
  });
  it('zieht mit Rad-Marken Leben ab', () => {
    const r = run('The Wise Mothman', [['Command Tower', 45], ['Grizzly Bears', 54]]);
    expect(events(r)).toMatch(/Radiation costs opponents \d+ life/);
    faster('The Wise Mothman', ['trig'], [['Command Tower', 45], ['Grizzly Bears', 54]]);
  });
  it('zaubert mit Kess aus dem Graveyard, aber jeden Zauber nur einmal', () => {
    const r = run('Kess, Dissident Mage', [['Command Tower', 45], ['Raise the Alarm', 54]]);
    expect(events(r)).toContain('Cast Raise the Alarm from the graveyard');
    faster('Kess, Dissident Mage', ['trig'], [['Command Tower', 45], ['Raise the Alarm', 54]]);
  });
  it('macht Fähigkeiten mit Training Grounds billiger', () => {
    const list = (n: string): Entry[] => [['Command Tower', 45], [n, 20], ['Gigantosaurus', 34]];
    expect(run('Kinnan, Bonder Prodigy', list('Training Grounds')).typical).toBeLessThan(run('Kinnan, Bonder Prodigy', list('Opt')).typical);
  });
});

describe('Prowess, Ländersuche und Kopien von Artefakten', () => {
  it('liest sie', () => {
    expect(card('Monastery Swiftspear').trig).toEqual([{ on: 'cast', of: 'noncreature', hulk: 1 }]);
    expect(card('Goblin Piledriver').trig).toMatchObject([{ war: 1, hulk: 2, by: 'Goblin' }]);
    expect(card('Land Tax').trig).toEqual([{ on: 'turn', of: '', early: 1, plow: 1 }]);
    expect(card('Sylvan Scrying').now).toEqual({ plow: 1 });
    expect(card('Shaman of the Pack').now).toMatchObject({ hit: 1, by: 'Elf' });
    expect(card('Mirrormade').mimic).toBe('Artifact|Enchantment');
    expect(card('Ogre Battledriver')).toMatchObject({ haste: 1, trig: [{ on: 'etb', hulk: 2 }] });
    expect(card('Hare Apparent').now).toMatchObject({ by: 'named:hare apparent' });
  });
  it('spielt Prowess nur in dem Zug, in dem gezaubert wird', () => {
    const list: Entry[] = [['Command Tower', 45], ['Opt', 40], ['Grizzly Bears', 14]];
    faster('Elsha of the Infinite', ['trig'], list);
  });
  it('findet fehlende Länder', () => {
    const list = (c: Card): Entry[] => [['Forest', 24], [c, 30], ['Gigantosaurus', 45]];
    expect(run('Norin the Wary', list(card('Sylvan Scrying'))).typical).toBeLessThan(run('Norin the Wary', list(without('Sylvan Scrying', 'now'))).typical);
  });
  it('kopiert die beste Verzauberung', () => {
    const list = (c: Card): Entry[] => [['Command Tower', 45], [c, 25], ['Impact Tremors', 29]];
    expect(events(run('Norin the Wary', list(card('Mirrormade'))))).toMatch(/Mirrormade copies Impact Tremors/);
    expect(run('Norin the Wary', list(card('Mirrormade'))).typical).toBeLessThan(run('Norin the Wary', list(without('Mirrormade', 'mimic'))).typical);
  });
  it('lässt Kaninchen mit jedem weiteren mehr Token machen', () => {
    const list = (c: Card): Entry[] => [['Command Tower', 45], [c, 54]];
    expect(run('Norin the Wary', list(card('Hare Apparent'))).typical).toBeLessThan(run('Norin the Wary', list(without('Hare Apparent', 'now'))).typical);
  });
});
