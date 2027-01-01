import { cardImpact } from '../analysis/cardImpact';
import { openingTurn } from '../analysis/opening';
import { GAMES, simulate } from '../analysis/simulate';
import { addGame, emptyStats, podTable, type PodEntry, type ReadyDecks } from '../analysis/podGame';
import { measurePace, podShares } from '../analysis/pace';
import { suggestCards } from '../analysis/suggestCards';
import type { Card, Deck } from '../types';
import type { Job } from './background';

/** Partien am Tisch, mit Zwischenständen für die Anzeige. */
function playTable(seats: PodEntry[], games: number) {
  const table = podTable(seats), stats = emptyStats(seats.length);
  for (let g = 0; g < games; g++) {
    addGame(stats, table.play(g));
    if (g % 20 === 19 && g + 1 < games) self.postMessage({ done: g + 1 });
  }
  self.postMessage({ done: games, stats });
}

const pools = new Map<number, Deck[]>(), ready: ReadyDecks = new WeakMap();
function work(job: Job) {
  if ('pod' in job) return podShares(job.pod);
  for (const b of job.bots ?? []) pools.set(b.level, b.decks);
  return measurePace(job.pace, job.from, (b) => pools.get(b)!, ready);
}

interface DeckJob { id: number; deck: Deck; players: number; impact?: boolean; pool?: Card[];
  /** Eine Starthand. Leer: eine neue nach dem Gratis-Mulligan. */
  hand?: string[] }
self.onmessage = (e: MessageEvent<DeckJob | { id: number; job: Job } | { seats: PodEntry[]; games: number }>) => {
  if ('seats' in e.data) { playTable(e.data.seats, e.data.games); return; }
  if ('job' in e.data) { self.postMessage({ id: e.data.id, result: work(e.data.job) }); return; }
  const { id, deck, players, impact, pool, hand } = e.data;
  self.postMessage({ id, result: hand ? openingTurn(deck, players, hand.length ? hand : undefined) : pool ? suggestCards(deck, pool, players) : impact ? cardImpact(deck, players) : simulate(deck, GAMES, 7, players) });
};
