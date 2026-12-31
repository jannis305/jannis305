import { describe, expect, it } from 'vitest';
import { cleanGames, misrated, record, type Game } from '../src/analysis/gameLog';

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
  it('verwirft kaputte Einträge', () => {
    const good = game('a', 8);
    expect(cleanGames([good, { id: 1 }, null, { ...good, date: 'gestern' }, { ...good, seats: [] }])).toEqual([good]);
    expect(cleanGames('x')).toEqual([]);
  });
});
