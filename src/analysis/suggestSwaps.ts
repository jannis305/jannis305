import { comparePod, type PodDeck, type PodResult } from './comparePod';
import { adjusted } from './score';
import type { Settings } from './weights';

/** Ein Deck, das am Tisch sitzen kann. Decks ohne Spieler werden nie ausgetauscht. */
export interface Option extends PodDeck { id: string; playerId?: string; owner: string }
export interface Swap { from: Option; to: Option }
export interface Lineup { ids: string[]; swaps: Swap[]; result: PodResult; average: number }

const points = (o: Option) => adjusted(o.analysis.raw, o.adjust);
/** Eine Warnung (Tempo, Stax, Brackets) wiegt so viel wie fünf Punkte Abstand. */
const cost = (r: PodResult) => r.spread + 5 * r.notes.filter((n) => n.level === 'warn').length;

function lineup(current: Option[], seats: Option[], s: Settings): Lineup {
  return {
    ids: seats.map((o) => o.id),
    swaps: seats.flatMap((to, i) => (to.id === current[i].id ? [] : [{ from: current[i], to }])),
    result: comparePod(seats, s),
    average: Math.round(seats.reduce((sum, o) => sum + points(o), 0) / seats.length),
  };
}

const alternatives = (current: Option[], all: Option[]) =>
  current.map((c) => (c.playerId ? all.filter((o) => o.playerId === c.playerId && !current.some((x) => x.id === o.id)) : []));

/**
 * Sucht Deckwechsel, die die Runde ausgeglichener machen. Wenige Wechsel gehen vor:
 * Zwei werden nur vorgeschlagen, wenn einer allein die Runde nicht passend macht.
 */
export function suggestSwaps(current: Option[], all: Option[], s: Settings, limit = 3): Lineup[] {
  if (current.length < 2) return [];
  const now = comparePod(current, s);
  const alt = alternatives(current, all);
  const good = (l: Lineup) => l.result.verdict === 'ok' && cost(l.result) < cost(now);
  const byCost = (a: Lineup, b: Lineup) => a.swaps.length - b.swaps.length || cost(a.result) - cost(b.result);
  const replace = (i: number, o: Option, seats = current) => seats.map((c, k) => (k === i ? o : c));

  const singles = alt.flatMap((os, i) => os.map((o) => lineup(current, replace(i, o), s)));
  const found = singles.filter(good);
  if (!found.length) {
    for (let i = 0; i < alt.length; i++) for (let j = i + 1; j < alt.length; j++)
      for (const a of alt[i]) for (const b of alt[j]) {
        if (a.id === b.id) continue;
        const l = lineup(current, replace(j, b, replace(i, a)), s);
        if (good(l)) found.push(l);
      }
  }
  if (found.length) return found.sort(byCost).slice(0, limit);
  // Nichts macht die Runde passend: wenigstens den besten einzelnen Wechsel zeigen, wenn er spürbar hilft.
  return singles.filter((l) => cost(l.result) <= cost(now) - 5).sort(byCost).slice(0, 1);
}

/** Bis zu so vielen Zusammenstellungen prüft die App jede einzeln. */
const MAX_TRIES = 3000;

/**
 * Stellt aus den Decks der anwesenden Spieler ausgeglichene Runden zusammen, je Spieler ein Deck.
 * Die beste zuerst, danach nur Runden auf einem spürbar anderen Niveau.
 */
export function fairPods(playerIds: string[], all: Option[], s: Settings, limit = 3): Lineup[] {
  const pools = playerIds.map((id) => all.filter((o) => o.playerId === id));
  if (pools.length < 2 || pools.some((p) => !p.length)) return [];
  let seatings: Option[][];
  if (pools.reduce((n, p) => n * p.length, 1) <= MAX_TRIES) {
    seatings = pools.reduce<Option[][]>((rows, pool) => rows.flatMap((r) => pool.map((o) => [...r, o])), [[]]);
  } else {
    // Zu viele Möglichkeiten: Jedes Deck gibt einmal die Zielstärke vor, alle nehmen ihr nächstgelegenes.
    seatings = [...new Set(pools.flat().map(points))].map((t) =>
      pools.map((pool) => pool.reduce((a, b) => (Math.abs(points(b) - t) < Math.abs(points(a) - t) ? b : a))));
  }
  const ranked = seatings.map((seats) => lineup(seats, seats, s)).sort((a, b) => cost(a.result) - cost(b.result));
  const picked: Lineup[] = [];
  for (const l of ranked) {
    if (picked.length === limit) break;
    if (picked.length && l.result.verdict !== 'ok') continue;
    if (picked.every((p) => Math.abs(p.average - l.average) >= 8)) picked.push(l);
  }
  return picked;
}

/** Ausgeglichene Runden mit denselben Spielern, die insgesamt klar schwächer oder stärker sind. */
export function otherLevels(current: Option[], all: Option[], s: Settings): { weaker?: Lineup; stronger?: Lineup } {
  if (current.length < 2) return {};
  const alt = alternatives(current, all);
  if (!alt.some((a) => a.length)) return {};
  const pools = current.map((c, i) => [c, ...alt[i]]);
  const average = lineup(current, current, s).average;
  // Jedes Deck gibt einmal die Zielstärke vor, alle setzen sich mit ihrem nächstgelegenen Deck dazu.
  const targets = [...new Set(pools.flat().map(points))];
  const options = targets
    .map((t) => {
      // Stellt ein Spieler mehrere Decks, darf keines doppelt sitzen.
      const used = new Set<string>();
      const seats = pools.map((pool) => {
        const best = pool.filter((o) => !used.has(o.id)).reduce((a, b) => (Math.abs(points(b) - t) < Math.abs(points(a) - t) ? b : a));
        used.add(best.id);
        return best;
      });
      return lineup(current, seats, s);
    })
    .filter((l) => l.result.verdict === 'ok' && l.swaps.length)
    .sort((a, b) => a.average - b.average);
  const weaker = options.find((l) => l.average <= average - 8);
  const stronger = [...options].reverse().find((l) => l.average >= average + 8);
  return { weaker, stronger };
}
