import { describe, expect, it } from 'vitest';
import { blend, cleanGuess, fitSeen, guessBracket, guessText, pathOf, readTypical, shiftOf, slugOf } from '../src/analysis/guess';
import { parseDecklist } from '../src/import/parseDecklist';
import { paired, resolveDeck } from '../src/import/resolve';
import { cleanState, putDeck, takeShared } from '../src/data/store';
import { resolveSaved } from '../src/data/useAnalyses';
import { readShared, shareDecks } from '../src/settings/share';
import type { DeckCard } from '../src/types';
import { card, data } from './play';

const page = (cards: Record<string, [string, number][]>, more = {}) => ({ deck: { cards }, bracket_counts: { 2: 40, 3: 7 }, tag_counts: [{ slug: 'goblins', value: 'Goblins', count: 50 }, { slug: 'rare', value: 'Rare', count: 2 }, { slug: '../x', value: 'Böse', count: 99 }], ...more });
const list = (...l: [string, number][]): DeckCard[] => l.map(([n, qty]) => ({ card: card(n), qty }));
const size = (l: DeckCard[]) => l.reduce((s, x) => s + x.qty, 0);

describe('Typische Liste von EDHREC', () => {
  it('bildet die Adresse aus dem Namen', () => {
    expect(slugOf(["Atraxa, Praetors' Voice"])).toBe('atraxa-praetors-voice');
    expect(slugOf(['Éowyn, Shieldmaiden'])).toBe('eowyn-shieldmaiden');
    expect(slugOf(['Etali, Primal Conqueror // Etali, Primal Sickness'])).toBe('etali-primal-conqueror');
    expect(slugOf(['Tymna the Weaver', 'Thrasios, Triton Hero'])).toBe('thrasios-triton-hero-tymna-the-weaver');
    expect(pathOf('krenko-mob-boss', 3, 'goblins')).toBe('krenko-mob-boss/upgraded/goblins');
    expect(pathOf('krenko-mob-boss', 0)).toBe('krenko-mob-boss');
  });
  it('liest Karten, Zahl der Decks und Spielweisen, den Commander nicht mit', () => {
    const t = readTypical(page({ Creature: [['Krenko, Mob Boss', 1], ['Goblin Warchief', 1]], Land: [['Mountain', 70]] }), ['Krenko, Mob Boss'])!;
    expect(t.cards).toEqual([['Goblin Warchief', 1], ['Mountain', 70]]);
    expect([t.decks[0], t.decks[3], t.decks[5]]).toEqual([47, 7, 0]);
    expect(t.themes).toEqual([{ slug: 'goblins', name: 'Goblins', decks: 50 }]);
  });
  it('lehnt Seiten ohne brauchbare Liste ab', () => {
    for (const x of [null, {}, { redirect: '/x' }, page({ Land: [['Mountain', 5]] }), page({ Land: 'x' as never })]) expect(readTypical(x, [])).toBeNull();
  });
});

describe('Gesehene Karten', () => {
  const base = list(['Llanowar Elves', 1], ['Lightning Bolt', 1], ['Divination', 1], ['Craterhoof Behemoth', 1], ['Command Tower', 1], ['Forest', 20], ['Mountain', 5]);
  it('ersetzen die ähnlichste Karte, und die Größe stimmt', () => {
    const out = fitSeen(base, [card('Elvish Mystic'), card('Chain Lightning')], 30), names = out.map((x) => x.card.name);
    expect(names).toEqual(expect.arrayContaining(['Elvish Mystic', 'Chain Lightning', 'Divination', 'Craterhoof Behemoth']));
    expect(names).not.toContain('Llanowar Elves');
    expect(names).not.toContain('Lightning Bolt');
    expect(size(out)).toBe(30);
  });
  it('Länder ersetzen Basics, vorhandene Karten ändern nichts', () => {
    const out = fitSeen(base, [card("Gaea's Cradle"), card('Divination')], 30);
    expect(out.find((x) => x.card.name === 'Forest')!.qty).toBe(19);
    expect(out.map((x) => x.card.name)).toContain('Command Tower');
    expect(size(out)).toBe(30);
    expect(size(base)).toBe(30);
  });
  it('füllt auf 100 auf und kürzt Überzähliges bei den Basics', () => {
    expect(fitSeen(base, [], 32).find((x) => x.card.name === 'Forest')!.qty).toBe(22);
    expect(fitSeen(base, [], 29).find((x) => x.card.name === 'Forest')!.qty).toBe(19);
  });
});

describe('Ausgleich', () => {
  it('zieht starken typischen Listen Punkte ab, schwachen nicht', () => {
    expect(shiftOf(40, 9, { bracket: 2 })).toBe(0);
    expect(shiftOf(64, 8, { bracket: 4 })).toBe(-7);
    expect(shiftOf(84, 6, { bracket: 5 })).toBe(-8);
    expect(shiftOf(64, 8, { bracket: 0 })).toBe(0);
  });
  it('rechnet den üblichen Sieg-Turn ein, aber begrenzt', () => {
    expect(shiftOf(40, 9, { bracket: 2, turn: 7 })).toBe(4);
    expect(shiftOf(40, 9, { bracket: 2, turn: 11 })).toBe(-4);
    expect(shiftOf(95, 4, { bracket: 3, turn: 12 })).toBe(-15);
  });
});

describe('Bracket eines geschätzten Decks', () => {
  const deck = (...names: string[]) => { const main = [...names.map((n) => ({ card: card(n), qty: 1 }))]; const commanders = [card('Krenko, Mob Boss')]; return { name: 'x', commanders, main, combos: data.combos.find([...commanders, ...main.map((m) => m.card)], commanders) }; };
  it('folgt der Angabe, nicht der typischen Liste', () => {
    expect(guessBracket({ bracket: 3, seen: [] }, deck('Blood Moon', 'Mana Vault', "Thassa's Oracle", 'Demonic Consultation'))).toMatchObject({ min: 3, reasons: ['You entered Bracket 3'] });
    expect(guessBracket({ bracket: 1, seen: [] }, deck())!.min).toBe(2);
    expect(guessBracket({ bracket: 0, seen: [] }, deck('Blood Moon'))).toBeNull();
  });
  it('steigt, wenn jemand passende Karten gesehen hat', () => {
    const b = guessBracket({ bracket: 3, seen: ['Blood Moon'] }, deck('Blood Moon'))!;
    expect(b.min).toBe(5);
    expect(b.reasons.join()).toContain('Blood Moon');
    expect(guessBracket({ bracket: 2, seen: ["Thassa's Oracle", 'Demonic Consultation'] }, deck("Thassa's Oracle", 'Demonic Consultation'))!.min).toBe(4);
  });
});

describe('Geschätztes Deck speichern und teilen', () => {
  const guess = { bracket: 3, turn: 8, seen: ['Skullclamp'], base: 3, decks: 120, auto: -2, theme: { slug: 'goblins', name: 'Goblins' } };
  const text = guessText([card('Krenko, Mob Boss')], list(['Skullclamp', 1], ['Mountain', 98]));
  const deck = { id: 'a', name: 'Krenko', text, commanders: ['Krenko, Mob Boss'], adjust: -2, note: '', guess };
  it('bleibt beim Laden erhalten, fremde Werte werden geprüft', () => {
    const s = cleanState({ decks: [deck, { ...deck, id: 'b', guess: { bracket: 9, turn: 'x', seen: [1, 'Sol Ring'], theme: { slug: '../', name: 'x' } } }] });
    expect(s.decks[0].guess).toEqual(guess);
    expect(s.decks[1].guess).toEqual({ bracket: 0, base: 0, decks: 0, auto: 0, seen: ['Sol Ring'] });
    expect(cleanGuess('x')).toBeUndefined();
    expect(cleanGuess({ ...guess, games: 3 })).toEqual({ ...guess, games: 3 });
  });
  it('wandert im Link mit und verschwindet mit der echten Liste', async () => {
    const r = resolveSaved(deck, data.index);
    const back = await readShared(await shareDecks([{ ...deck, guess: { ...guess, games: 4 }, player: 'Ben', resolved: r }], data.index), data.index);
    if (back?.kind !== 'decks') throw new Error('kein Deck');
    expect(back.decks[0].guess).toEqual(guess);
    const s = putDeck(cleanState({}), { ...deck }, 'Ben');
    const real = { name: 'Krenko', text: '1 Krenko, Mob Boss\n99 Mountain', commanders: [], adjust: 0, note: '', player: 'Ben' };
    expect(takeShared(s, [{ deck: real, have: s.decks[0], kind: 'changed', id: 'a' }]).decks[0].guess).toBeUndefined();
  });
});

describe('Zwei Commander', () => {
  it('erlaubt nur Paare, die zusammenpassen', () => {
    const ok = (a: string, b: string) => paired(card(a), card(b)) && paired(card(b), card(a));
    expect(ok('Tymna the Weaver', 'Thrasios, Triton Hero')).toBe(true);
    expect(ok('Wilson, Refined Grizzly', 'Raised by Giants')).toBe(true);
    expect(ok('The Tenth Doctor', 'Rose Tyler')).toBe(true);
    expect(ok('Pir, Imaginative Rascal', 'Toothy, Imaginary Friend')).toBe(true);
    expect(ok('Pir, Imaginative Rascal', 'Tymna the Weaver')).toBe(false);
    expect(ok('Wilson, Refined Grizzly', 'Halsin, Emerald Archdruid')).toBe(false);
    expect(ok('Rose Tyler', 'Tymna the Weaver')).toBe(false);
    expect(ok('Krenko, Mob Boss', 'Tymna the Weaver')).toBe(false);
  });
  it('erkennt Partner in einer Liste ohne Commander-Angabe an den Farben', () => {
    const r = resolveDeck(parseDecklist('1 Llanowar Elves\n1 Tymna the Weaver\n1 Sol Ring\n1 Thrasios, Triton Hero\n1 Swords to Plowshares\n1 Counterspell\n1 Vampiric Tutor'), data.index);
    expect(r.commanders.map((c) => c.name).sort()).toEqual(['Thrasios, Triton Hero', 'Tymna the Weaver']);
  });
  it('mischt für seltene Paare beide typischen Listen', () => {
    const a = list(['Sol Ring', 1], ['Llanowar Elves', 1], ['Elvish Mystic', 1], ['Cultivate', 1], ['Command Tower', 1], ['Forest', 5]);
    const b = list(['Sol Ring', 1], ['Counterspell', 1], ['Ponder', 1], ['Opt', 1], ['Command Tower', 1], ['Island', 5]);
    const out = blend(a, b, 10), names = out.map((x) => x.card.name);
    expect(size(fitSeen(out, [], 10))).toBe(10);
    expect(names).toEqual(expect.arrayContaining(['Sol Ring', 'Command Tower', 'Forest', 'Island', 'Llanowar Elves', 'Counterspell']));
    expect(cleanGuess({ bracket: 3, seen: [], base: 3, decks: 0, auto: 0, mixed: 1 })?.mixed).toBe(1);
  });
});
