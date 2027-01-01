import type { Card, Deck } from '../types';
import { effects, plain, special, watching, type Impact, type Play } from './cardImpact';
import { readable } from './score';
import { rng, simulate } from './simulate';

/** So viele beliebte Karten kommen überhaupt in Frage. */
const POPULAR = 6000;
const POOL = 60, FINAL = 20, SWAPPED = 12, BATCH = 100, ROUNDS = 50, SHOWN = 8;
export const SUGGEST_GAMES = 2 * ROUNDS * BATCH;

const PLAIN = new Set(['id', 'name', 'mv', 'cost', 'pips', 'type', 'ci', 'power', 'butt', 'cmd', 'alt', 'strength', 'label', 'wants', 'impulse', 'partner', 'pairs', 'makes', 'kin', 'trig', 'phy', 'flash']);
/** Woran man erkennt, ob eine Karte zum Deck passt: Kartentypen, Kreaturentypen, Wirkungen und Auslöser. */
const traits = (c: Card): string[] => [...new Set([
  ...(c.type.match(/[A-Z][\w'-]+/g) ?? []), ...(c.kin?.split(/[ |]/) ?? []),
  ...Object.keys(c).filter((k) => !PLAIN.has(k)), ...(c.trig?.map((t) => `${t.on}:${t.of}`) ?? []),
])];

/**
 * Karten, die zum Deck passen könnten: die beliebtesten und die, deren Merkmale im Deck viel häufiger sind als sonst.
 * Game Changer bleiben draußen, damit das Bracket gleich bleibt. Karten gegen andere Spieler und solche, die allein gewinnen,
 * lassen sich ohne Gegenwehr nicht ehrlich messen.
 */
export function candidates(deck: Deck, cards: Card[], size = POOL): Card[] {
  const colors = deck.commanders.map((c) => c.ci).join('');
  const have = new Set([...deck.commanders, ...deck.main.map((c) => c.card)].map((c) => c.id));
  const open = cards.filter((c) => !c.land && !c.banned && [...c.ci].every((x) => colors.includes(x))).slice(0, POPULAR);
  const own = deck.main.map((c) => c.card).filter((c) => !c.land);
  const count = (list: Card[]) => { const n = new Map<string, number>(); for (const c of list) for (const t of traits(c)) n.set(t, (n.get(t) ?? 0) + 1); return n; };
  const here = count(own), usual = count(open);
  const weight = new Map([...here].filter(([, n]) => n >= 3).map(([t, n]) =>
    [t, Math.max(0, Math.log((n / own.length) / (((usual.get(t) ?? 0) + 5) / open.length))) * Math.min(1, n / 8)]));
  const usable = open.map((card, rank) => ({ card, rank })).filter(({ card: c }) => !have.has(c.id) && !c.gc && !c.mld && !c.extraTurn && !c.wins && !special(c) && readable(c));
  const fit = ({ card, rank }: { card: Card; rank: number }) => traits(card).reduce((s, t) => s + (weight.get(t) ?? 0), 0) - rank / 1500;
  const popular = usable.slice(0, Math.round(size / 3));
  const close = usable.slice(popular.length).map((x) => ({ card: x.card, fit: fit(x) })).sort((a, b) => b.fit - a.fit).slice(0, size - popular.length);
  return [...popular, ...close].map((x) => x.card);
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
