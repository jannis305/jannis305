import { GAMES, simulate } from '../analysis/simulate';
import type { Deck } from '../types';

self.onmessage = (e: MessageEvent<{ id: number; deck: Deck; players: number }>) => {
  self.postMessage({ id: e.data.id, sim: simulate(e.data.deck, GAMES, 7, e.data.players) });
};
