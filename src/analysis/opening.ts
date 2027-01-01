import type { Card, Deck } from '../types';

/** So viele Testpartien je Starthand. */
export const HAND_GAMES = 500;

/** Ab diesem Abstand in Turns ist die Entscheidung klar. Darunter liegen Zufall und Geschmack. */
export const CLEAR = 0.3;
export type Verdict = 'keep' | 'close' | 'mulligan';
export const verdict = (hand: number, fresh: number): Verdict => (hand <= fresh - CLEAR ? 'keep' : hand >= fresh + CLEAR ? 'mulligan' : 'close');

/** Die Bibliothek, neu gemischt. Die ersten sieben sind die Starthand. */
export function shuffled(deck: Deck, random: () => number = Math.random): Card[] {
  const ids = new Set(deck.commanders.map((c) => c.id));
  const cards = deck.main.filter((m) => !ids.has(m.card.id)).flatMap((m) => Array<Card>(m.qty).fill(m.card));
  for (let i = cards.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [cards[i], cards[j]] = [cards[j], cards[i]]; }
  return cards;
}

const isLand = (c: Card) => Boolean(c.land || c.orLand);
/** Chance auf das dritte Land bis Turn 3, genau gerechnet: drei Karten aus dem Rest der Bibliothek. */
export function thirdLand(cards: Card[]): number {
  const need = 3 - cards.slice(0, 7).filter(isLand).length, rest = cards.slice(7), lands = rest.filter(isLand).length;
  if (need <= 0) return 1;
  /** Genau k Länder unter drei Karten. */
  const exactly = (k: number) => {
    let p = [1, 3, 3, 1][k];
    for (let i = 0; i < 3; i++) p *= Math.max(0, i < k ? lands - i : rest.length - lands - (i - k)) / Math.max(1, rest.length - i);
    return p;
  };
  let sum = 0;
  for (let k = need; k <= 3; k++) sum += exactly(k);
  return sum;
}
