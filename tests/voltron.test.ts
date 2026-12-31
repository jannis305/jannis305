import { describe, expect, it } from 'vitest';
import { simulate } from '../src/analysis/simulate';
import type { Card } from '../src/types';
import { loadData } from './reference';

const { index } = loadData();
const card = (n: string): Card => index.find(n)!;
const run = (cmd: string | Card, cards: [string | Card, number][], n = 500) => simulate({
  name: 'x', combos: [], commanders: [typeof cmd === 'string' ? card(cmd) : cmd],
  main: cards.map(([c, qty]) => ({ card: typeof c === 'string' ? card(c) : c, qty })),
}, n);
const events = (r: ReturnType<typeof run>) => r.example.flatMap((t) => t.events).join('\n');

describe('Ausrüstung und Auren lesen', () => {
  it.each([
    ['Colossus Hammer', { up: 10, equip: 8 }],
    ['Embercleave', { up: 1, twice: 1, auto: 1 }],
    ['Lightning Greaves', { up: 0, haste: 1, equip: 0 }],
    ['All That Glitters', { up: 1, per: 'Artifact|Enchantment' }],
    ['Blackblade Reforged', { up: 1, per: 'Land', equip: 3 }],
    ['Fallen Ideal', { feeds: 2 }],
  ])('%s', (name, want) => expect(card(name).gear).toMatchObject(want));
  it('lässt Auren gegen fremde Kreaturen aus', () => {
    for (const n of ['Pacifism', 'Darksteel Mutation', "Kenrith's Transformation"]) expect(card(n).gear).toBeUndefined();
  });
  it('liest Commander, die davon leben', () => {
    expect(card('Uril, the Miststalker').armed).toEqual([2, 'Aura']);
    expect(card("Light-Paws, Emperor's Voice").weaves).toBe(1);
    expect(card('Sram, Senior Edificer').trig?.[0]).toMatchObject({ on: 'cast', of: 'Aura|Equipment|Vehicle', cards: 1 });
    expect(card("Sigarda's Aid").arms).toBe(1);
    expect(card('Rafiq of the Many').alone).toEqual([1, 1]);
    expect(card('Zur the Enchanter').trig?.[0].seek).toEqual(['Enchantment', 3]);
  });
  it('liest Pump-Zauber mit Bonus, Doppelschlag und Kosten', () => {
    expect(card('Invigorate').bolster).toEqual([4, 0, 0]);
    expect(card('Temur Battle Rage').bolster).toEqual([0, 1, 2]);
    expect(card('Berserk').bolster).toEqual([-1, 0, 1]);
  });
});

describe('Voltron in den Testpartien', () => {
  const uril: [string | Card, number][] = [['Forest', 20], ['Plains', 9], ['Mountain', 9], ['Elvish Warrior', 41]];
  it('macht Uril mit Auren deutlich schneller', () => {
    const plain = run('Uril, the Miststalker', [...uril, ['Gray Ogre', 20]]);
    const auras = run('Uril, the Miststalker', [...uril, ['Rancor', 7], ['Ethereal Armor', 7], ['Unflinching Courage', 6]]);
    expect(auras.typical).toBeLessThan(plain.typical - 1);
    expect(events(auras)).toMatch(/Enchant Uril.* with Rancor|Enchant Uril.* with Ethereal Armor/);
  });
  it('schaltet Gegner mit 21 Commander-Schaden aus, ohne Commander mit 40', () => {
    const deck: [string | Card, number][] = [['Mountain', 38], ['Colossus Hammer', 15], ["Sigarda's Aid", 15], ['Mountain', 31]];
    const r = run('Isamaru, Hound of Konda', deck);
    expect(events(r)).toMatch(/Isamaru, Hound of Konda knocks out an opponent/);
  });
  it('wartet mit Auren auf den Commander', () => {
    const r = run('Uril, the Miststalker', [...uril, ['Rancor', 20]]);
    const text = events(r);
    expect(text).not.toMatch(/Enchant Elvish Warrior/);
  });
  it('gibt Lathril mehr Token, wenn sie härter trifft', () => {
    const deck = (extra: string): [string, number][] => [['Forest', 36], ['Elvish Warrior', 33], [extra, 30]];
    expect(run('Lathril, Blade of the Elves', deck('Rancor')).typical).toBeLessThan(run('Lathril, Blade of the Elves', deck('Forest')).typical);
  });
  it('findet mit Zur jeden Angriff eine Verzauberung', () => {
    expect(events(run('Zur the Enchanter', [['Plains', 40], ['Glorious Anthem', 2], ['Intangible Virtue', 2], ['Honor of the Pure', 2], ['Gray Ogre', 53]]))).toMatch(/Finds (Glorious Anthem|Intangible Virtue|Honor of the Pure)/);
  });
});
