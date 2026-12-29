import { simulate } from '../analysis/simulate';
import type { Deck } from '../types';

self.onmessage = (e: MessageEvent<{ id: number; deck: Deck }>) => {
  self.postMessage({ id: e.data.id, sim: simulate(e.data.deck) });
};
