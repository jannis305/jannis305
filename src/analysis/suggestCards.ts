import type { Card, Deck } from '../types';
import { special } from './cardImpact';
import { readable } from './score';

/** So viele beliebte Karten kommen überhaupt in Frage. */
const POPULAR = 6000;
const POOL = 60;
export const BATCH = 100, ROUNDS = 50, SUGGEST_GAMES = 2 * ROUNDS * BATCH;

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
