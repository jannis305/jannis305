import type { Card, Deck } from '../types';
import { readable } from './score';
import { simulate, WATCHED } from './simulate';

/** Wie viele Turns früher (negativ) oder später das Deck gewinnt, wenn die Karte früh gezogen wird. */
export interface Impact { id: string; name: string; turns: number; sure: boolean }
export interface Impacts { best: Impact[]; weakest: Impact[] }

export const IMPACT_GAMES = 8000;
const SHOWN = 8;

/** Karten gegen andere Spieler sähen ohne Gegenwehr immer schwach aus. Karten mit Dredge wollen in den Graveyard, nicht auf die Hand. */
export const special = (c: Card) => Boolean(c.removal || c.counter || c.wipe || c.protect || c.stax || c.hitsStax || c.gear?.guard || c.dredge);

export interface Play { start: Card[]; won: number; lands: number }

/** Beobachtet Testpartien: die ersten Karten und den Turn des Sieges. */
export const watching = (plays: Play[]) => (start: Card[], won: number) => { plays.push({ start, won, lands: start.filter((c) => c.land).length }); };

/**
 * Vergleicht Partien, in denen eine Karte unter den ersten 14 lag, mit allen anderen. Das Mischen entscheidet, wer wo liegt,
 * deshalb ist der Unterschied die Wirkung der Karte. Der Einfluss der gezogenen Länder wird vorher herausgerechnet.
 */
export function effects(plays: Play[]): (Impact & { card: Card })[] {
  const byLands = Array.from({ length: WATCHED + 1 }, () => ({ n: 0, sum: 0 }));
  for (const p of plays) { byLands[p.lands].n++; byLands[p.lands].sum += p.won; }
  const seen = new Map<string, { card: Card; n: number; sum: number }>();
  let total = 0, squares = 0;
  for (const p of plays) {
    const rest = p.won - byLands[p.lands].sum / byLands[p.lands].n;
    total += rest; squares += rest * rest;
    for (const card of new Set(p.start)) if (!card.land) {
      const s = seen.get(card.id) ?? { card, n: 0, sum: 0 };
      s.n++; s.sum += rest;
      seen.set(card.id, s);
    }
  }
  const spread = Math.sqrt(squares / Math.max(1, plays.length));
  return [...seen.values()].filter((s) => s.n >= 30 && s.n < plays.length).map(({ card, n, sum }) => {
    const turns = sum / n - (total - sum) / (plays.length - n);
    return { card, id: card.id, name: card.name, turns, sure: Math.abs(turns) > 2.5 * spread * Math.sqrt(1 / n + 1 / (plays.length - n)) };
  }).sort((a, b) => a.turns - b.turns);
}

export const plain = ({ id, name, turns, sure }: Impact): Impact => ({ id, name, turns, sure });

/** Die besten und schwächsten Karten eines Decks. */
export function cardImpact(deck: Deck, players: number, games = IMPACT_GAMES): Impacts {
  const plays: Play[] = [];
  simulate(deck, games, 11, players, watching(plays));
  const all = effects(plays);
  return {
    best: all.filter((x) => x.sure && x.turns < 0).slice(0, SHOWN).map(plain),
    weakest: all.filter((x) => x.sure && x.turns > 0 && readable(x.card) && !special(x.card)).reverse().slice(0, SHOWN).map(plain),
  };
}
