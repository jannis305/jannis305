import { describe, expect, it } from 'vitest';
import { cleanGames, fitAdjust, misrated, playerRecords, podsToCompare, realAndSimulated, record, type Game } from '../src/analysis/gameLog';

const game = (winner: string, turn = 0, decks = ['a', 'b', 'c', 'd']): Game =>
  ({ id: `${winner}${turn}${Math.random()}`, date: '2026-12-31', winner, turn, seats: decks.map((d) => ({ deckId: d, deck: d, player: '' })) });

describe('Spielprotokoll', () => {
  it('zählt Partien, Siege und den mittleren Siegturn', () => {
    const r = record([game('a', 8), game('a', 10), game('b', 7), game('a'), game('b', 6, ['b', 'c'])], 'a');
    expect(r).toMatchObject({ games: 4, wins: 3, expected: 1, turn: 9 });
  });
  it('meldet nur auffällige Ergebnisse', () => {
    expect(record([game('a'), game('a')], 'a').trend).toBeNull(); // zu wenige Partien
    expect(record([game('a'), game('a'), game('a'), game('b')], 'a').trend).toBe('often'); // 5 % bei gleicher Stärke
    expect(record([game('a'), game('b'), game('c'), game('d')], 'a').trend).toBeNull();
    expect(record(Array.from({ length: 6 }, () => game('b')), 'a').trend).toBeNull(); // 18 %
    expect(record(Array.from({ length: 9 }, () => game('b')), 'a').trend).toBe('rarely'); // 7,5 %
  });
  it('nennt eine Bewertung nur dann falsch, wenn sie dem Ergebnis widerspricht', () => {
    const often = [game('a'), game('a'), game('a'), game('b')];
    const points = (a: number) => new Map([['a', a], ['b', 50], ['c', 50], ['d', 50]]);
    expect(misrated(often, 'a', points(50), 10)).toBe('low'); // gewinnt oft: Punkte zu niedrig
    expect(misrated(often, 'a', points(70), 10)).toBeNull(); // war schon als stärker bewertet
    const rarely = Array.from({ length: 9 }, () => game('b'));
    expect(misrated(rarely, 'a', points(50), 10)).toBe('high');
    expect(misrated(rarely, 'a', points(30), 10)).toBeNull();
    expect(misrated(often, 'a', new Map([['a', 50]]), 10)).toBe('low'); // Gegner inzwischen gelöscht
  });
  it('kommt ohne Partien aus', () => expect(record([], 'a')).toEqual({ games: 0, wins: 0, expected: 0, turn: null, trend: null }));
  it('führt die Bilanz je Spieler über alle Decks', () => {
    const play = (winner: string, seats: [string, string][]): Game => ({ id: winner, date: '2027-01-01', winner, turn: 7, seats: seats.map(([deckId, player]) => ({ deckId, deck: `Deck ${deckId}`, player })) });
    const games = [play('a', [['a', 'Anna'], ['b', 'Ben']]), play('c', [['c', 'Anna'], ['b', 'Ben']]), play('c', [['c', 'Anna'], ['b', 'Ben'], ['x', '']]), play('b', [['a', 'Anna'], ['b', 'Ben']])];
    expect(playerRecords(games).map((p) => [p.player, p.wins, p.games, p.best])).toEqual([['Anna', 3, 4, { deck: 'Deck c', wins: 2 }], ['Ben', 1, 4, { deck: 'Deck b', wins: 1 }]]);
    expect(playerRecords(games)[0].expected).toBeCloseTo(1.5 + 1 / 3);
  });
  it('verwirft kaputte Einträge', () => {
    const good = game('a', 8);
    expect(cleanGames([good, { id: 1 }, null, { ...good, date: 'gestern' }, { ...good, seats: [] }])).toEqual([good]);
    expect(cleanGames('x')).toEqual([]);
  });
});

describe('Korrektur aus echten Partien', () => {
  const raw = (a = 50, rest = 50) => new Map([['a', a], ['b', rest], ['c', rest], ['d', rest]]);
  const many = (n: number, list: Game[]) => Array.from({ length: n }, () => list).flat();
  it('hebt Sieger an und senkt Verlierer, mit mehr Partien stärker', () => {
    const few = fitAdjust([game('a'), game('a'), game('a'), game('b')], raw()), lots = fitAdjust(many(5, [game('a'), game('a'), game('a'), game('b')]), raw());
    expect(few.get('a')).toBeGreaterThan(2); expect(few.get('a')).toBeLessThan(7);
    expect(lots.get('a')!).toBeGreaterThan(few.get('a')! + 4);
    expect(lots.get('c')!).toBeLessThan(-4);
  });
  it('lässt ausgeglichene Ergebnisse in Ruhe', () => {
    for (const x of fitAdjust(many(5, ['a', 'b', 'c', 'd'].map((w) => game(w))), raw()).values()) expect(Math.abs(x)).toBeLessThan(0.1);
  });
  it('erwartet von höher bewerteten Decks mehr Siege', () => {
    const half = many(4, [game('a'), game('b'), game('a'), game('c')]);
    expect(fitAdjust(half, raw(50)).get('a')!).toBeGreaterThan(fitAdjust(half, raw(80)).get('a')! + 3);
  });
  it('kommt mit gelöschten Decks, Partien ohne Sieger und ohne Partien zurecht', () => {
    expect(fitAdjust([], raw()).get('a')).toBe(0);
    expect(fitAdjust([game(''), game('')], raw()).get('a')).toBe(0);
    expect(fitAdjust([game('a'), game('a'), game('a')], new Map([['a', 50]])).get('a')).toBeGreaterThan(2);
  });
});

describe('Vergleich mit der Simulation', () => {
  const abcd = 'a+b+c+d', saved = new Set(['a', 'b', 'c', 'd', 'e']);
  it('spielt nur Pods nach, in denen ein Deck oft genug dabei war', () => {
    expect(podsToCompare([game('a'), game('b')], saved)).toEqual([]);
    expect(podsToCompare([game('a'), game('b', 0, ['d', 'c', 'b', 'a']), game('a', 0, ['a', 'b', 'e'])], saved)).toEqual([['a', 'b', 'c', 'd'], ['a', 'b', 'e']]);
    // Gelöschte Decks lassen sich nicht nachspielen.
    expect(podsToCompare([game('a'), game('a'), game('a')], new Set(['a', 'b', 'c']))).toEqual([]);
  });
  it('mittelt über die gespielten Pods', () => {
    const shares = new Map([[abcd, new Map([['a', 0.4]])], ['a+b+e', new Map([['a', 0.1]])]]);
    const games = [game('a'), game('b'), game('a', 0, ['a', 'b', 'e'])];
    expect(realAndSimulated(games, 'a', shares)).toEqual({ games: 3, real: 2 / 3, simulated: expect.closeTo(0.3) });
    expect(realAndSimulated(games.slice(1), 'a', shares)).toBeNull();
    expect(realAndSimulated(games, 'b', shares)).toBeNull();
  });
});
