import { describe, expect, it } from 'vitest';
import { simulate } from '../src/analysis/simulate';
import { card, data, type Entry } from './play';

const play = (commanders: string[], list: Entry[], seed: number) => {
  const cmds = commanders.map((c) => card(c)), main = list.map(([c, qty]) => ({ card: typeof c === 'string' ? card(c) : c, qty }));
  return simulate({ name: 'x', commanders: cmds, main, combos: data.combos.find([...cmds, ...main.map((m) => m.card)], cmds) }, 1, seed, 4).example.map((t) => t.events);
};
const games = (commanders: string[], list: Entry[], n = 40) => Array.from({ length: n }, (_, seed) => play(commanders, list, seed));
const text = (commanders: string[], list: Entry[], n = 40) => games(commanders, list, n).flat(2).join('\n');

describe('Karten, die jeden Zug suchen', () => {
  it('liest Preis, Tappen, Futter, Ziel, Art und Grenze', () => {
    expect(card('Razaketh, the Foulblooded').probe).toEqual([0, 0, 1, 0, '', 99]);
    expect(card('Fauna Shaman').probe?.slice(0, 4)).toEqual([1, 1, 2, 0]);
    expect(card('Survival of the Fittest').probe?.slice(0, 4)).toEqual([1, 0, 2, 0]);
    expect(card('Captain Sisay').probe?.slice(0, 4)).toEqual([0, 1, 0, 0]);
    expect(card('Demonic Tutor').probe).toBeUndefined();
  });
  it('suchen mehrmals und nicht schon beim Ausspielen', () => {
    const all = games(['Ramirez DePietro'], [['Swamp', 40], ['Razaketh, the Foulblooded', 10], ['Walking Corpse', 29], ['Grave Titan', 10], ['Sheoldred, the Apocalypse', 10]]), log = all.flat(2).join('\n');
    expect(all.some((g) => g.filter((e) => e.some((x) => x.startsWith('Razaketh, the Foulblooded finds'))).length > 1)).toBe(true);
    expect(log).toContain('Cast Razaketh, the Foulblooded');
    expect(log).not.toContain('Tutor: Razaketh');
    expect(log).toMatch(/Razaketh, the Foulblooded finds .* \(3 times\)/);
  });
});

describe('Karten, die in den Graveyard suchen', () => {
  it('unterscheidet Entomb und Final Parting', () => {
    expect(card('Entomb').bury).toBe(1);
    expect(card('Buried Alive').bury).toBe(3);
    expect(card('Unmarked Grave').bury).toBe(1);
    expect(card('Vile Entomber').bury).toBe(1);
    expect(card('Final Parting').bury).toBe(-1);
    expect(card('Demonic Tutor').bury).toBeUndefined();
  });
  it('Entomb legt das Ziel in den Graveyard, Reanimate holt es zurück', () => {
    const log = text(['Ayara, First of Locthwain'], [['Swamp', 38], ['Entomb', 15], ['Reanimate', 15], ['Archon of Cruelty', 10], ['Reassembling Skeleton', 21]]);
    expect(log).toContain('Into the graveyard: Archon of Cruelty');
    expect(log).toMatch(/Reanimate brings back Archon of Cruelty|Back from the graveyard: Archon of Cruelty/);
  });
  it('ohne Reanimation bleibt Entomb auf der Hand', () => {
    expect(text(['Ayara, First of Locthwain'], [['Swamp', 38], ['Entomb', 20], ['Gray Merchant of Asphodel', 41]])).not.toContain('Entomb');
  });
});

describe('Zweite Hauptphase', () => {
  const turns = games(['Atarka, World Render'], [['Mountain', 20], ['Forest', 20], ['Ancient Copper Dragon', 15], ['Shivan Dragon', 44]]).flat();
  it('Treasures aus dem Angriff zahlen noch im selben Zug einen Zauber', () => {
    const late = turns.filter((e) => { const hit = e.findIndex((x) => x.startsWith('Double strike for')); return hit >= 0 && e.slice(hit).some((x) => x.startsWith('Cast ')); });
    expect(late.length).toBeGreaterThan(5);
  });
});

describe('Double Strike', () => {
  it('unterscheidet eigene Kreatur, Ziel, Team und Typ', () => {
    const dbl = (name: string) => card(name).trig?.find((t) => t.dbl)?.dbl;
    expect(dbl('Atarka, World Render')).toBe(8);
    expect(dbl('Thrakkus the Butcher')).toBe(8);
    expect(dbl("Duelist's Heritage")).toBe(2);
    expect(dbl('Favored of Iroas')).toBe(7);
    expect(dbl('Tifa Lockhart')).toBe(1);
  });
  it('Atarka gibt jedem Dragon einmal Double Strike und wächst nicht selbst mit', () => {
    const log = text(['Atarka, World Render'], [['Mountain', 20], ['Forest', 20], ['Shivan Dragon', 59]]);
    expect(log).toMatch(/Double strike for \d Dragons/);
    expect(log).not.toContain('grows to');
  });
});

describe('Opfern für Schaden und gratis Karten', () => {
  it('liest Jarad, Brion Stoutarm und Urza', () => {
    expect(card('Jarad, Golgari Lich Lord').fling).toEqual([3, 0, 1, '']);
    expect(card('Brion Stoutarm').fling).toEqual([1, 1, 0, '']);
    expect(card('Starlit Sanctum').fling).toEqual([1, 1, 0, 'Cleric']);
    expect(card('Altar of Dementia').fling).toBeUndefined();
    expect(card('Urza, Lord High Artificer').sinks).toContainEqual([5, 0, { lucky: 1 }]);
  });
  it('Jarad wirft große Kreaturen auf alle Gegner', () => {
    expect(text(['Jarad, Golgari Lich Lord'], [['Forest', 20], ['Swamp', 20], ['Ghalta, Primal Hunger', 29], ['Llanowar Elves', 30]])).toMatch(/Jarad, Golgari Lich Lord sacrifices Ghalta, Primal Hunger for 36 damage/);
  });
  it('Urza spielt mit übrigem Mana die oberste Karte gratis', () => {
    expect(text(['Urza, Lord High Artificer'], [['Island', 45], ['Ornithopter', 30], ['Stone Golem', 24]])).toContain('Free: Stone Golem');
  });
});
