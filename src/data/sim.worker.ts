import { cardImpact } from '../analysis/cardImpact';
import { GAMES, simulate } from '../analysis/simulate';
import type { Deck } from '../types';

self.onmessage = (e: MessageEvent<{ id: number; deck: Deck; players: number; impact?: boolean }>) => {
  const { id, deck, players, impact } = e.data;
  self.postMessage({ id, result: impact ? cardImpact(deck, players) : simulate(deck, GAMES, 7, players) });
};
