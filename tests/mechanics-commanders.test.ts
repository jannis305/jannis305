import { describe, expect, it } from 'vitest';
import { simulate } from '../src/analysis/simulate';
import type { Card } from '../src/types';
import { card, data, events, faster, run, without, type Entry } from './play';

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

describe('Bedingungen und Einschränkungen', () => {
  it('zählt zusätzliche Combats nur mit ihrer Bedingung', () => {
    expect(card('Najeela, the Blade-Blossom').trig).toContainEqual({ on: 'turn', of: '', war: 1, fee: 5, phase: 1 });
    expect(card('Moraug, Fury of Akoum').trig).toEqual([{ on: 'land', of: '', phase: 1 }]);
    expect(card('Aurelia, the Warleader').trig).toMatchObject([{ phase: 1 }]);
    expect(card('Anzrag, the Quake-Mole').trig).toMatchObject([{ fee: 7, phase: 1 }]);
    expect(card('Bumi, Unleashed').trig).toMatchObject([{ hulk: 4 }]);
    expect(card('Éomer, Marshal of Rohan').trig).toBeUndefined();
    const list: Entry[] = [['Command Tower', 45], ['Grizzly Bears', 54]];
    faster('Moraug, Fury of Akoum', ['trig'], list);
    expect(events(run('Moraug, Fury of Akoum', list))).toContain('Extra combat phase');
    // Ohne freies Mana gibt es keinen zweiten Angriff.
    expect(events(run('Najeela, the Blade-Blossom', [['Command Tower', 20], ['Memnite', 79]]))).not.toContain('Extra combat phase');
  });
  it('verstärkt nur, wer genannt ist', () => {
    expect(card('Avenger of Zendikar').trig).toMatchObject([{ each: 1, whose: 'Plant' }]);
    expect(card('Edgar Markov').trig).toContainEqual({ on: 'turn', of: '', war: 1, each: 1, whose: 'Vampire' });
    expect(card('Katsumasa, the Animator').trig).toMatchObject([{ power: 3 }]);
    expect(card('Finneas, Ace Archer').trig).toMatchObject([{ whose: 'Token|Rabbit' }, { cards: 1, min: [10, 'force'] }]);
    expect(card('Lyra Dawnbringer')).toMatchObject({ anthem: 1, lord: 'Angel' });
    // Was der Lord bringt: viel bei Merfolk, bei Goblins nur für die Lords selbst.
    const gain = (c: string) => { const turns = (l: Card) => run('Norin the Wary', [['Command Tower', 45], [l, 15], [c, 39]]).typical; return turns(without('Lord of Atlantis', 'anthem')) - turns(card('Lord of Atlantis')); };
    expect(gain('Merfolk of the Pearl Trident')).toBeGreaterThan(gain('Raging Goblin') + 0.5);
  });
  it('lässt Götter erst mit genug Devotion angreifen', () => {
    expect(card('Purphoros, God of the Forge')).toMatchObject({ power: 0, star: ['pips:R', 1], sleeps: [5, 6] });
    const list = (c: string): Entry[] => [['Command Tower', 45], [c, 54]];
    const awake = (c: string) => run('Erebos, God of the Dead', list(c)).typical - run({ ...card('Erebos, God of the Dead'), star: undefined, sleeps: undefined }, list(c)).typical;
    expect(awake('Vampire of the Dire Moon')).toBeLessThan(awake('Raging Goblin'));
  });
  it('gibt den Bonus für einzelne Angreifer nicht dem ganzen Team', () => {
    expect(card('Rafiq of the Many')).toMatchObject({ alone: [1, 1] });
    for (const n of ['Rafiq of the Many', 'Yuriko, Blade of the Mighty']) expect(card(n).trig).toBeUndefined();
  });
  it('zählt Token nur, wenn sie von selbst kommen', () => {
    expect(card('Ghired, Conclave Exile')).toMatchObject({ bodies: 1, power: 6 });
    for (const n of ['Ghoulcaller Gisa', 'Sliver Queen', 'Doomed Dissenter']) expect(card(n).bodies).toBeUndefined();
    expect(card('The Mycotyrant').star).toEqual(['Fungus|Saproling', 1]);
    expect(card('Lyra, Tolarian Archangel').trig).toMatchObject([{ min: [3, 'draws'] }]);
    expect(card('Minthara, Merciless Soul').trig?.[0]).toEqual({ on: 'dies', of: '', xp: 1, once: 1 });
  });
  it('nutzt, was Kreaturen beim Sterben hinterlassen', () => {
    expect(card('Solemn Simulacrum').last).toEqual({ cards: 1 });
    expect(card('Kokusho, the Evening Star').last).toMatchObject({ hit: 12, per: 4 });
    expect(card('Omnath, Locus of Rage').last).toBeUndefined();
    const list = (c: Card): Entry[] => [['Command Tower', 45], ['Viscera Seer', 10], [c, 44]];
    const turns = (c: Card) => run('Korvold, Fae-Cursed King', list(c)).typical;
    expect(turns(card('Kokusho, the Evening Star'))).toBeLessThan(turns(without('Kokusho, the Evening Star', 'last')));
  });
});

describe('Seltene Regeln auf Commandern', () => {
  it('gibt dem gewählten Kreaturentyp seinen Bonus', () => {
    for (const n of ["Vanquisher's Banner", 'Patchwork Banner', 'Adaptive Automaton', 'Morophon, the Boundless']) expect(card(n)).toMatchObject({ anthem: 1, lord: 'tribe' });
    expect(card('Obelisk of Urd').anthem).toBe(2);
    expect(card('Door of Destinies')).toMatchObject({ trig: [{ on: 'cast', each: 1 }] });
    expect(card('Favorable Winds').anthem).toBe(0.5);
    expect(card('Intangible Virtue')).toMatchObject({ anthem: 1, lord: 'Token' });
    faster('Morophon, the Boundless', ['anthem'], [['Command Tower', 45], ['Llanowar Elves', 54]]);
  });
  it('liest Backgrounds wie Text auf dem Commander', () => {
    expect(card('Agent of the Iron Throne').trig).toContainEqual({ on: 'dies', of: '', drain: 1, per: 1, hit: 3 });
    expect(card('Flaming Fist').gear).toEqual({ up: 0, twice: 1, auto: 1 });
    expect(card('Cultist of the Absolute').gear).toEqual({ up: 3, auto: 1 });
    expect(card('Inspiring Leader')).toMatchObject({ anthem: 2, lord: 'Token' });
    const game = (bg: Card) => run('Wilson, Refined Grizzly', [['Command Tower', 45], [bg, 20], ['Divination', 34]]).typical;
    expect(game(card('Raised by Giants'))).toBeLessThan(game(without('Raised by Giants', 'gear')));
  });
  it('holt Kreaturen mit Commandern aus dem Graveyard', () => {
    const list: Entry[] = [['Command Tower', 45], ["Stitcher's Supplier", 20], ['Gigantosaurus', 34]];
    for (const n of ['Feldon of the Third Path', 'Xu-Ifit, Osteoharmonist', 'Drana, the Last Bloodchief']) faster(n, ['trig'], list);
    expect(events(run('Feldon of the Third Path', [['Command Tower', 45], ["Stitcher's Supplier", 20], ['Void Winnower', 34]]))).toContain('Attacks from the graveyard: Void Winnower');
    expect(card('Alesha, Who Smiles at Death').trig).toMatchObject([{ fee: 2, raise: [1, 2, 99] }]);
    expect(card('Chainer, Dementia Master').sinks).toEqual([[3, 0, { raise: [1, 99, 99] }]]);
  });
  it('sucht mit Opfern nur die nächstgrößere Kreatur', () => {
    expect(card('Prime Speaker Vannifar').trig).toMatchObject([{ tap: 1, sac: 1, seek: ['Creature', 5] }]);
    expect(card('Birthing Pod').sinks).toMatchObject([[2, 1, { sac: 1, seek: ['Creature', 5] }]]);
  });
  it('spielt den Commander vor Ramp, die ihn verzögern würde', () => {
    const r = run('Kaalia of the Vast', [['Command Tower', 45], ['Smothering Tithe', 54]]);
    expect(r.example.find((t) => t.turn === 4)?.events.join()).toContain('Commander: Kaalia of the Vast');
  });
  it('trifft mit Kediss alle Gegner mit dem Commander', () => {
    expect(card('Kediss, Emberclaw Familiar').gear).toEqual({ up: 0, myriad: 1, auto: 1 });
    const list: Entry[] = [['Command Tower', 45], ['Divination', 53]];
    const duo = (a: Card) => simulate({ name: 'x', combos: [], commanders: [a, card('Bruse Tarl, Boorish Herder')], main: list.map(([c, qty]) => ({ card: card(c as string), qty })) }, 400).typical;
    expect(duo(card('Kediss, Emberclaw Familiar'))).toBeLessThan(duo(without('Kediss, Emberclaw Familiar', 'gear')));
  });
  it('tappt frische Kreaturen für eine Wirkung, wenn es sich lohnt', () => {
    expect(card('Kumena, Tyrant of Orazca').taps).toEqual([3, 'Merfolk', { cards: 1 }, 0]);
    expect(card('High Perfect Morcant').taps).toEqual([3, 'Elf', { proliferate: 1 }, 0]);
    expect(card('Skirsdag High Priest').taps).toBeUndefined();
    faster('Azami, Lady of Scrolls', ['taps'], [['Command Tower', 45], ['Fugitive Wizard', 30], ['Void Winnower', 24]]);
    expect(card('Urza, Lord High Artificer').lends).toEqual(['Artifact', 1, 1, 1]);
    faster('Urza, Lord High Artificer', ['lends'], [['Command Tower', 45], ['Ornithopter', 24], ['Void Winnower', 30]]);
  });
});
