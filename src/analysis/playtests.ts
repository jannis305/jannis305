import type { Card, Deck } from '../types';
import { effects, IMPACT_GAMES, plain, SHOWN, special, watching, type Impact, type Impacts, type Play } from './cardImpact';
import { HAND_GAMES } from './opening';
import { readable } from './score';
import { prepare, rng, simulate } from './simulate';
import { BATCH, ROUNDS } from './suggestCards';
import { LAST_TURN } from './turns';

// Aufträge, die viele Testpartien spielen. Sie laufen nur im Worker, damit die Oberfläche die Simulation nicht mitlädt.

const FINAL = 20, SWAPPED = 12;

/**
 * Siegturn mit genau dieser Starthand, im Durchschnitt. Ohne Hand: nach einem Gratis-Mulligan.
 * Der Durchschnitt zählt auch Partien, in denen die Hand stecken bleibt. Der Median würde sie bei Händen mit einem Land verdecken.
 */
export function openingTurn(deck: Deck, players: number, hand?: string[], games = HAND_GAMES): number {
  const { start } = prepare(deck, players, 11, undefined, false, hand ? { hand } : { mulligans: 1 });
  let sum = 0;
  for (let g = 0; g < games; g++) { const game = start(g); while (game.step()); sum += Math.min(LAST_TURN, game.end().won); }
  return sum / games;
}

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

/** Lässt Kandidaten in Testpartien mitspielen, jeweils statt zufälliger Karten des Decks. Wer hilft, kommt in die zweite Runde. */
export function suggestCards(deck: Deck, pool: Card[], players: number, rounds = ROUNDS): Impact[] {
  const random = rng(77);
  const draw = <T,>(list: T[], n: number): T[] => {
    const a = [...list];
    for (let i = 0; i < Math.min(n, a.length); i++) { const k = i + Math.floor(random() * (a.length - i)); [a[i], a[k]] = [a[k], a[i]]; }
    return a.slice(0, n);
  };
  // Jede Kopie einzeln, sonst fliegen bei Hare Apparent und Co. alle auf einmal heraus.
  const single = deck.main.flatMap(({ card, qty }) => Array.from({ length: qty }, () => ({ card, qty: 1 })));
  const spells = single.filter((c) => !c.card.land && !deck.commanders.includes(c.card));
  const test = (list: Card[]) => {
    const plays: Play[] = [], n = Math.min(SWAPPED, Math.floor(list.length / 2), spells.length), ids = new Set(list.map((c) => c.id));
    for (let i = 0; i < rounds; i++) {
      const out = new Set(draw(spells, n));
      const main = [...single.filter((c) => !out.has(c)), ...draw(list, n).map((card) => ({ card, qty: 1 }))];
      simulate({ ...deck, main }, BATCH, 1000 + i, players, watching(plays));
    }
    return effects(plays).filter((x) => ids.has(x.id));
  };
  // Die Simulation arbeitet mit eigenen Kopien, in die zweite Runde gehen wieder die Originale.
  const final = test(pool).slice(0, FINAL).map((x) => pool.find((c) => c.id === x.id)!);
  return final.length < 2 ? [] : test(final).filter((x) => x.sure && x.turns < 0).slice(0, SHOWN).map(plain);
}
