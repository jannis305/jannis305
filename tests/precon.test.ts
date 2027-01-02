import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { cleanGuess } from '../src/analysis/guess';
import { preconsFor, readPrecon, upgrade, withoutCombos, type Precon } from '../src/analysis/precon';
import type { Card, DeckCard } from '../src/types';
import { card, index } from './play';

const all = JSON.parse(readFileSync('public/precons.json', 'utf8')) as Precon[];
const list = (...l: [string, number][]): DeckCard[] => l.map(([n, qty]) => ({ card: card(n), qty }));

describe('Precons', () => {
  it('stehen mit bekannten Karten im Verzeichnis', () => {
    expect(all.length).toBeGreaterThan(150);
    for (const p of all) for (const n of [...p.commanders, ...p.others.flatMap((o) => o.split(' + '))]) expect(index.find(n), `${p.name}: ${n}`).toBeTruthy();
  });
  it('werden zum Commander gefunden, das eigene zuerst', () => {
    expect(preconsFor(all, ['Pantlaza, Sun-Favored'])[0].name).toBe('Veloci-Ramp-Tor');
    expect(preconsFor(all, ['Krenko, Mob Boss']).map((p) => p.name)).toContain('Goblin Storm');
    expect(preconsFor(all, ['The Tenth Doctor'])[0].name).toBe('Timey-Wimey');
    expect(preconsFor(all, ['Nethroi, Apex of Death']).every((p) => p.others.some((o) => o.includes('Nethroi')))).toBe(true);
  });
  it('lesen Liste und übliche Änderungen, das Häufigste zuerst', () => {
    const cardlists = [{ tag: 'cardstoadd', cardviews: [{ name: 'Moggcatcher', num_decks: 9 }, { name: 'Skirk Prospector', num_decks: 2 }] }, { tag: 'landstoadd', cardviews: [{ name: 'Three Tree City', num_decks: 5 }] }, { tag: 'cardstocut', cardviews: [{ name: 'Divination' }, { name: 7 }] }];
    const page = { deck: { commander: ['Zada, Hedron Grinder'], cards: { Land: [['Mountain', 60]], Creature: [['Goblin Warchief', 39], ['x']] } }, container: { json_dict: { cardlists } } };
    expect(readPrecon(page)).toEqual({ commanders: ['Zada, Hedron Grinder'], cards: [['Mountain', 60], ['Goblin Warchief', 39]], add: ['Moggcatcher', 'Three Tree City', 'Skirk Prospector'], cut: ['Divination'] });
    for (const x of [null, {}, { deck: {} }, { deck: { commander: ['A'], cards: { Land: [['Mountain', 5]] } } }]) expect(readPrecon(x)).toBeNull();
  });
  it('tauschen so viele Karten wie angegeben', () => {
    const box = list(['Divination', 1], ['Lightning Bolt', 1], ['Goblin Warchief', 1], ['Smoldering Crater', 1], ['Mountain', 10]);
    const add = ['Moggcatcher', 'Three Tree City', 'Goblin Warchief', 'Skirk Prospector'].map(card), cut = ['Divination', 'Smoldering Crater'].map(card);
    const names = (n: number) => upgrade(box, add, cut, n).map((x) => x.card.name);
    expect(names(0)).toEqual(box.map((x) => x.card.name));
    expect(names(2)).toEqual(['Lightning Bolt', 'Goblin Warchief', 'Mountain', 'Moggcatcher', 'Three Tree City']);
    // Mehr Ergänzungen als Streichungen: Dann geht die ähnlichste Karte, aber keine frische.
    expect(names(3)).toEqual(expect.arrayContaining(['Moggcatcher', 'Skirk Prospector']));
    for (const n of [0, 1, 2, 3, 9]) expect(upgrade(box, add, cut, n).reduce((s, x) => s + x.qty, 0)).toBe(14);
    expect(box).toHaveLength(5);
  });
  it('bekommen mit wenigen Änderungen keine neue Gewinn-Combo', () => {
    const add = ['Lightning Bolt', 'Kiki-Jiki, Mirror Breaker', 'Zealous Conscripts', 'Divination'].map(card), both = [card('Kiki-Jiki, Mirror Breaker'), card('Zealous Conscripts')];
    const wins = (l: Card[]) => Number(both.every((c) => l.includes(c)));
    expect(withoutCombos([card('Mountain')], add, wins).map((c) => c.name)).toEqual(['Lightning Bolt', 'Kiki-Jiki, Mirror Breaker', 'Divination']);
    expect(withoutCombos([card('Mountain')], add, wins, 1)).toHaveLength(1);
    // Steckt die Combo schon im Karton, ändert sich nichts.
    expect(withoutCombos(both, [card('Lightning Bolt')], wins)).toHaveLength(1);
  });
  it('bleiben in der Schätzung erhalten', () => {
    const guess = { bracket: 0, base: 0, decks: 0, auto: 0, seen: [], precon: { slug: 'goblin-storm', name: 'Goblin Storm', swaps: 10 } };
    expect(cleanGuess(guess)).toEqual(guess);
    expect(cleanGuess({ ...guess, precon: { slug: '../x', name: 'x', swaps: 1 } })?.precon).toBeUndefined();
  });
});
