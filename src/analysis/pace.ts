import { EARLY_LIMIT, EXPECTED_TURN, type Pace } from '../rules/brackets';
import type { Deck } from '../types';
import { addGame, emptyStats, podTable, type ReadyDecks } from './podGame';

export const PACE_GAMES = 240;
/** Partien je echtem Pod, für den Vergleich mit eingetragenen Partien. */
export const LOGGED_GAMES = 200;

/**
 * Passt der Sieg-Turn zum Bracket? Das Deck spielt gegen drei Bots seines Brackets.
 * Gewinnt es zu oft vor dem erwarteten Turn, steigt es um eine Stufe und spielt dort noch einmal.
 */
export function measurePace(deck: Deck, from: number, bots: (bracket: number) => Deck[], ready?: ReadyDecks): Pace {
  const steps: Pace['steps'] = [];
  let bracket = from;
  for (; bracket in EXPECTED_TURN; bracket++) {
    const pool = bots(bracket), turn = EXPECTED_TURN[bracket];
    const table = podTable([[deck], pool, pool, pool], 7, ready), stats = emptyStats(4);
    for (let g = 0; g < PACE_GAMES; g++) addGame(stats, table.play(g));
    const share = stats.seats[0].turns.slice(0, turn).reduce((a, b) => a + b, 0) / PACE_GAMES;
    steps.push({ bracket, share });
    if (share < EARLY_LIMIT[bracket]) break;
  }
  return { bracket, steps };
}

/** Siegquote je Platz für einen Pod, der wirklich gespielt hat. */
export function podShares(decks: Deck[], ready?: ReadyDecks): number[] {
  const table = podTable(decks.map((d) => [d]), 7, ready), stats = emptyStats(decks.length);
  for (let g = 0; g < LOGGED_GAMES; g++) addGame(stats, table.play(g));
  return stats.seats.map((s) => s.wins / LOGGED_GAMES);
}
