import type { Card, Deck } from '../types';
import { STAX_POINTS } from './stax';

export interface SimResult {
  /** Turn, bis zu dem 25 / 50 / 75 % der Partien gewonnen sind. */
  win: [number, number, number];
  /** Mittlerer Turn, ab dem ein Lock steht, oder null. */
  lock: number | null;
  /** Anteil der Partien mit Lock bis Turn 8. */
  lockShare: number;
  comboShare: number;
}

export const LAST_TURN = 16;
const LOCK_AT = 3;

function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const quantile = (a: number[], q: number) => a[Math.min(a.length - 1, Math.floor(a.length * q))];

/**
 * Vereinfachte Solo-Partien: Länder, Ramp, Commander, Kartenvorteil, Angriff und Combos.
 * Farben und Gegenwehr fehlen, deshalb ist das Ergebnis eine Schätzung, kein Messwert.
 */
export function simulate(deck: Deck, games = 1500, seed = 7): SimResult {
  const lib: Card[] = [];
  const cmdIds = new Set(deck.commanders.map((c) => c.id));
  for (const { card, qty } of deck.main) if (!cmdIds.has(card.id)) for (let i = 0; i < qty; i++) lib.push(card);

  const byName = new Map([...lib, ...deck.commanders].map((c) => [c.name, c]));
  const combos = deck.combos
    .filter((c) => c.wins)
    .map((c) => ({ ids: c.cards.map((n) => byName.get(n)?.id ?? ''), mana: c.mana, extra: c.extra }))
    .filter((c) => c.ids.every(Boolean))
    .sort((a, b) => a.ids.length + a.extra - b.ids.length - b.extra || a.mana - b.mana)
    .slice(0, 25);
  const cardById = new Map([...lib, ...deck.commanders].map((c) => [c.id, c]));

  const wins: number[] = [];
  const locks: number[] = [];
  let comboWins = 0;

  for (let g = 0; g < games; g++) {
    const rand = rng(seed * 100003 + g);
    let order: Card[] = [];
    let hand: Card[] = [];
    for (let mull = 0; mull < 3; mull++) {
      order = lib.slice();
      const n = Math.min(order.length, 40);
      for (let i = 0; i < n; i++) {
        const j = i + Math.floor(rand() * (order.length - i));
        [order[i], order[j]] = [order[j], order[i]];
      }
      hand = order.slice(0, 7);
      const lands = hand.filter((c) => c.land).length;
      const cheap = hand.some((c) => !c.land && (c.ramp || c.burst) && c.mv <= 2);
      if ((lands >= 3 && lands <= 5) || (lands === 2 && cheap)) break;
    }
    let next = 7;
    const drawCard = () => { if (next < order.length && next < 40) hand.push(order[next++]); };
    const take = (c: Card) => { hand.splice(hand.indexOf(c), 1); };

    const board = new Set<string>();
    const waiting = [...deck.commanders];
    let sources = 0, engines = 0, power = 0, fresh = 0, grow = 0, damage = 0, stax = 0;
    let boost = false, won = 0, locked = 0;

    for (let turn = 1; turn <= LAST_TURN && !won; turn++) {
      power += fresh + grow;
      fresh = 0;
      drawCard();
      for (let i = 0; i < Math.min(3, Math.floor(engines)); i++) drawCard();

      let mana = sources;
      const lands = hand.filter((c) => c.land).sort((a, b) => (b.ramp ?? 0) - (a.ramp ?? 0) || (a.tapped ?? 0) - (b.tapped ?? 0));
      if (lands.length) {
        const l = lands[0];
        take(l);
        board.add(l.id);
        const made = 1 + (l.ramp ?? 0);
        sources += made;
        if (rand() >= (l.tapped ?? 0)) mana += made;
        if (l.stax) stax += STAX_POINTS[l.stax];
      }

      const enter = (c: Card, commander = false) => {
        if (!/Instant|Sorcery/.test(c.type)) board.add(c.id);
        if (c.ramp) { sources += c.ramp; if (!/Creature|Sorcery/.test(c.type)) mana += c.ramp; }
        if (c.power) fresh += c.power;
        if (c.grow) grow += c.grow;
        if (c.stax) stax += STAX_POINTS[c.stax] * (commander ? 1.5 : 1);
        if (c.draw) {
          if (c.draw >= 1.5 && !/Instant|Sorcery/.test(c.type)) engines += 1;
          else for (let i = 0; i < Math.round(c.draw * 2); i++) drawCard();
        }
        if ((c.finisher ?? 0) >= 0.7) boost = true;
      };

      for (let step = 0; step < 14; step++) {
        const reach = (id: string) => board.has(id) || hand.some((c) => c.id === id) || waiting.some((c) => c.id === id);
        const burst = hand.reduce((s, c) => s + (c.burst && c.mv <= mana ? c.burst : 0), 0);

        let best: (typeof combos)[number] | undefined;
        let bestMissing = 99;
        for (const co of combos) {
          const missing = co.ids.filter((id) => !reach(id)).length;
          if (missing < bestMissing) { bestMissing = missing; best = co; }
          if (missing) continue;
          const pay = co.ids.reduce((s, id) => s + (board.has(id) ? 0 : cardById.get(id)!.mv), co.mana);
          if (pay <= mana + burst && rand() < 0.65 ** co.extra) { won = turn; comboWins++; break; }
        }
        if (won) break;

        const cast = hand.filter((c) => !c.land && c.mv <= mana);
        const pick =
          cast.filter((c) => c.ramp && c.mv <= 4).sort((a, b) => a.mv - b.mv)[0] ??
          cast.filter((c) => c.stax).sort((a, b) => STAX_POINTS[b.stax!] - STAX_POINTS[a.stax!])[0];
        if (pick) { take(pick); mana -= pick.mv; enter(pick); continue; }

        const cmd = waiting.find((c) => c.mv <= mana + burst);
        if (cmd) {
          if (cmd.mv > mana) for (const b of hand.filter((c) => c.burst && c.mv <= mana)) { take(b); mana += b.burst!; }
          waiting.splice(waiting.indexOf(cmd), 1);
          mana -= cmd.mv;
          enter(cmd, true);
          continue;
        }
        const tutor = cast.find((c) => c.tutor);
        if (tutor) {
          take(tutor); mana -= tutor.mv; enter(tutor);
          const want = best && bestMissing <= 2 ? best.ids.find((id) => !reach(id)) : undefined;
          if (want && rand() < tutor.tutor!) hand.push(cardById.get(want)!);
          else drawCard();
          continue;
        }
        const pieces = new Set(best && bestMissing <= 1 ? best.ids : []);
        const other = cast
          .filter((c) => c.draw || c.power || c.grow || (c.finisher ?? 0) >= 0.7 || (pieces.has(c.id) && !/Instant|Sorcery/.test(c.type)))
          .sort((a, b) => worth(b, turn) - worth(a, turn))[0];
        if (!other) break;
        take(other); mana -= other.mv; enter(other);
      }

      damage += power * (boost && power >= 8 ? 1.4 : 0.8);
      if (!won && damage >= 120) won = turn;
      if (!locked && stax >= LOCK_AT) locked = turn;
    }
    wins.push(won || LAST_TURN);
    if (locked && locked <= 8 && locked < (won || LAST_TURN)) locks.push(locked);
  }

  wins.sort((a, b) => a - b);
  locks.sort((a, b) => a - b);
  return {
    win: [quantile(wins, 0.25), quantile(wins, 0.5), quantile(wins, 0.75)],
    lock: locks.length >= games * 0.15 ? quantile(locks, 0.5) : null,
    lockShare: locks.length / games,
    comboShare: comboWins / games,
  };
}

const worth = (c: Card, turn: number) =>
  (c.draw ?? 0) * (turn < 7 ? 3 : 1) + (c.power ?? 0) + (c.grow ?? 0) * 3 + (c.finisher ?? 0) * 3;
