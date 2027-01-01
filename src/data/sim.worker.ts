import { cardImpact } from '../analysis/cardImpact';
import { GAMES, simulate } from '../analysis/simulate';
import { addGame, emptyStats, podTable, type PodEntry } from '../analysis/podGame';
import { suggestCards } from '../analysis/suggestCards';
import type { Card, Deck } from '../types';

/** Partien am Tisch, mit Zwischenständen für die Anzeige. */
function playTable(seats: PodEntry[], games: number) {
  const table = podTable(seats), stats = emptyStats(seats.length);
  for (let g = 0; g < games; g++) {
    addGame(stats, table.play(g));
    if (g % 20 === 19 && g + 1 < games) self.postMessage({ done: g + 1 });
  }
  self.postMessage({ done: games, stats });
}

interface DeckJob { id: number; deck: Deck; players: number; impact?: boolean; pool?: Card[] }
self.onmessage = (e: MessageEvent<DeckJob | { seats: PodEntry[]; games: number }>) => {
  if ('seats' in e.data) { playTable(e.data.seats, e.data.games); return; }
  const { id, deck, players, impact, pool } = e.data;
  self.postMessage({ id, result: pool ? suggestCards(deck, pool, players) : impact ? cardImpact(deck, players) : simulate(deck, GAMES, 7, players) });
};
