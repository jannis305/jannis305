import { winTurns } from '../src/analysis/simulate';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { commanderWants, rateCommander, tribeWords, withCommander } from '../src/analysis/commander';
import { analyze } from '../src/analysis/score';
import { DEFAULTS } from '../src/analysis/weights';
import type { Card, Deck } from '../src/types';
import { loadData, loadReference } from './reference';

const data = loadData();
const ref = loadReference(JSON.parse(readFileSync('tests/reference.json', 'utf8')), data);
const deckOf = (c: string, l: string) => ref.find((r) => r.commander === c && r.level === l)!.deck;
const card = (n: string) => data.index.find(n)!;

/** Ersetzt Karten durch Kreaturen ohne Wirkung. */
function without(deck: Deck, drop: (c: Card) => unknown): Deck {
  const main = deck.main.map((d) => (drop(d.card) ? { card: card('Grizzly Bears'), qty: d.qty } : d));
  return { ...deck, main, combos: data.combos.find([...deck.commanders, ...main.map((d) => d.card)], deck.commanders) };
}

describe('Commander-Stärke', () => {
  it('wächst mit dem restlichen Deck und lässt sich abschalten', () => {
    const bonus = (p: number) => withCommander(p, 0.8, 1) - p;
    expect(bonus(80)).toBeGreaterThan(bonus(50));
    expect(withCommander(50, 1, 0)).toBe(50);
    expect(withCommander(99, 1, 2)).toBe(100);
  });
  it('lässt Vivi auch mit schwacher Liste nicht nach unten fallen', () => {
    const weak = without(deckOf('vivi-ornitier', 'core'), (c) => c.finisher || c.gc || c.tutor || (c.draw ?? 0) > 1 || c.counter);
    const a = analyze(weak, DEFAULTS);
    expect(a.playsLike).toBeGreaterThanOrEqual(3);
    expect(a.commander!.points).toBeGreaterThan(8);
  });
  it('gibt Kinnan ohne Manaquellen keinen Zuschlag mehr', () => {
    const full = deckOf('kinnan-bonder-prodigy', 'upgraded');
    const bare = without(full, (c) => !c.land && (c.ramp || c.burst) && !/Instant|Sorcery/.test(c.type));
    const [a, b] = [analyze(full, DEFAULTS), analyze(bare, DEFAULTS)];
    expect(a.commander!.points).toBeGreaterThan(5);
    expect(b.commander!.points).toBeLessThanOrEqual(1);
    expect(b.raw).toBeLessThan(a.raw - 25);
  });
  it('wertet Partner nur als passendes Paar', () => {
    const pair = rateCommander([card('Thrasios, Triton Hero'), card('Tymna the Weaver')], []);
    expect(pair?.strength).toBe(1);
    expect(rateCommander([card('Ardenn, Intrepid Archaeologist'), card('Rograkh, Son of Rohgahh')], [])!.strength).toBeLessThan(0.4);
  });
  it('ändert nie das Mindest-Bracket', () => {
    const d = deckOf('vivi-ornitier', 'core');
    const [off, on] = [0, 2].map((commander) => analyze(d, { ...DEFAULTS, commander }));
    expect(on.raw).toBeGreaterThan(off.raw);
    expect(on.bracket).toEqual(off.bracket);
  });
});

describe('Bedarf aus dem Regeltext', () => {
  const tribes = tribeWords(['Elf', 'Goblin', 'Human', 'Vampire', 'Dwarf']);
  it.each([
    ['Whenever you tap a nonland permanent for mana, add one mana. Put a non-Human creature card', ['rocks']],
    ['Whenever you cast a noncreature spell, draw.', ['noncreature']],
    ['Tap ten untapped Elves you control: win.', ['tribe:Elf']],
    ['Other Dwarves you control get +1/+0.', ['tribe:Dwarf']],
    ['When this enters, create two 1/1 red Goblin creature tokens.', []],
  ])('%s', (text, want) => expect(commanderWants(text, tribes)).toEqual(want));
});

describe('Zusatzbedingungen von Combos', () => {
  it('zählt eine Combo nur, wenn das Deck die nötige Karte enthält', () => {
    const base = [card('Kinnan, Bonder Prodigy'), card('Freed from the Real')];
    const found = (extra: Card[]) => data.combos.find([...base, ...extra], [base[0]]).some((c) => c.cards.includes('Freed from the Real'));
    expect(found([])).toBe(false);
    expect(found([card('Bloom Tender')])).toBe(true);
  });
});

describe('Klon-Ketten', () => {
  const aang = card('Aang, at the Crossroads');
  const fill = (names: string[]): Deck => {
    const main = [...names.map((n) => ({ card: card(n), qty: 1 })), { card: card('Forest'), qty: 38 }, { card: card('Grizzly Bears'), qty: 61 - names.length }];
    return { name: 'x', commanders: [aang], main, combos: data.combos.find([aang, ...main.map((d) => d.card)], [aang]) };
  };
  const clones = ['Clone', 'Spark Double', 'Stunt Double', 'Mirror Image', 'Phyrexian Metamorph', 'Altered Ego', 'Glasspool Mimic', 'Jwari Shapeshifter', 'Flesh Duplicate', 'Vizier of Many Faces'];
  it('erkennt Klon + Felidar Guardian mit Aang als Siegweg', () => {
    const deck = fill([...clones, 'Felidar Guardian']);
    expect(deck.combos.some((c) => c.wins && c.cards.includes('Felidar Guardian') && c.cards.includes(aang.name))).toBe(true);
    const without = analyze(fill(clones), DEFAULTS), withCombo = analyze(deck, DEFAULTS);
    expect(without.sim.comboShare).toBe(0);
    expect(withCombo.sim.comboShare).toBeGreaterThan(0.2);
    expect(withCombo.sim.win[0]).toBeLessThanOrEqual(without.sim.win[0]);
    expect(withCombo.raw).toBeGreaterThan(without.raw);
    expect(withCombo.sim.example.length).toBe(withCombo.sim.win[1] - (withCombo.sim.example.at(-1)!.events.some((e) => e.includes('next turn')) ? 1 : 0));
  });
  it('zählt dieselbe Combo ohne passende Karte nicht als Sieg', () => {
    const cards = [card('Clone'), card('Felidar Guardian'), card('Grizzly Bears')];
    expect(data.combos.find(cards, []).some((c) => c.wins)).toBe(false);
  });
  it('hält Path to Exile nicht für Ramp', () => expect(card('Path to Exile').ramp).toBeUndefined());
});

describe('Jodah', () => {
  it('bekommt Gratis-Zauber und +X/+X nur mit legendären Karten', () => {
    const jodah = card('Jodah, the Unifier');
    expect([jodah.freebie, jodah.swell]).toEqual(['Legendary', 'Legendary']);
    const run = (names: string[]) => {
      const main = [...names.map((n) => ({ card: card(n), qty: 5 })), { card: card('Forest'), qty: 39 }];
      return analyze({ name: 'x', commanders: [jodah], main, combos: [] }, DEFAULTS).sim;
    };
    const legends = run(['Isamaru, Hound of Konda', 'Kethis, the Hidden Hand', 'Surrak Dragonclaw', 'Shalai, Voice of Plenty', 'Odric, Lunarch Marshal', 'Arvad the Cursed', 'Thalia, Guardian of Thraben', 'Raff Capashen, Ship\'s Mage', 'Reki, the History of Kamigawa', 'Ruric Thar, the Unbowed', 'Sram, Senior Edificer', 'Kwende, Pride of Femeref']);
    const bears = run(['Grizzly Bears', 'Hill Giant', 'Air Elemental', 'Serra Angel', 'Craw Wurm', 'Runeclaw Bear', 'Centaur Courser', 'Trained Armodon', 'Giant Spider', 'Wind Drake', 'Gray Ogre', 'Earth Elemental']);
    expect(legends.win[1]).toBeLessThan(bears.win[1]);
    expect(legends.example.some((t) => t.events.some((e) => e.startsWith('Free from')))).toBe(true);
  });
  it('gibt die Chance je Turn steigend an', () => {
    const { wonBy, early, win } = analyze(deckOf('krenko-mob-boss', 'cedh'), DEFAULTS).sim;
    expect(wonBy).toEqual([...wonBy].sort((a, b) => a - b));
    expect(wonBy[early - 1]).toBeGreaterThan(0.05 - 0.001);
    expect(early).toBeLessThanOrEqual(win[0]);
  });
});

describe('Verteilung der Siege', () => {
  it('beginnt beim frühesten Sieg und ergibt zusammen 100 %', () => {
    const bars = winTurns([0, 0, 0.1, 0.1, 0.6, ...Array(10).fill(0.9)]);
    expect(bars[0]).toMatchObject({ turn: 3, share: 0.1 });
    expect(bars.at(-1)!.turn).toBe(16);
    expect(bars.reduce((s, b) => s + b.share, 0)).toBeCloseTo(1);
    expect(winTurns(Array(15).fill(0))).toEqual([{ turn: 16, by: 1, share: 1 }]);
  });
});
