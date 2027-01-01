import { cardImpact } from '../analysis/cardImpact';
import { GAMES, simulate } from '../analysis/simulate';
import { suggestCards } from '../analysis/suggestCards';
import type { Card, Deck } from '../types';

self.onmessage = (e: MessageEvent<{ id: number; deck: Deck; players: number; impact?: boolean; pool?: Card[] }>) => {
  const { id, deck, players, impact, pool } = e.data;
  self.postMessage({ id, result: pool ? suggestCards(deck, pool, players) : impact ? cardImpact(deck, players) : simulate(deck, GAMES, 7, players) });
};
