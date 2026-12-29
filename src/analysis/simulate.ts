import type { Card, Deck } from '../types';
import { STAX_POINTS } from './stax';

export interface SimResult {
  /** Turn, bis zu dem 25 / 50 / 75 % der Partien gewonnen sind. */
  win: [number, number, number];
  /** Anteil der Partien, die bis Turn 1, 2, 3 … gewonnen sind. */
  wonBy: number[];
  /** Turn, bis zu dem die schnellsten 5 % der Partien gewonnen sind. */
  early: number;
  /** Mittlerer Turn, ab dem ein Lock steht, oder null. */
  lock: number | null;
  /** Anteil der Partien mit Lock bis Turn 8. */
  lockShare: number;
  comboShare: number;
  /** Ablauf einer mittelschnellen Testpartie, ein Eintrag je Zug. */
  example: { turn: number; events: string[] }[];
}

export const LAST_TURN = 16;
export const GAMES = 1500;

/** Siege je Turn. Der letzte Eintrag (LAST_TURN) sammelt alles, was bis Turn 15 nicht gewonnen ist. */
export function winTurns(wonBy: number[]): { turn: number; share: number; by: number }[] {
  const all = [...wonBy, 1].map((by, i) => ({ turn: i + 1, by, share: by - (wonBy[i - 1] ?? 0) }));
  const used = all.filter((x) => x.share > 1e-9);
  return used.length ? all.slice(used[0].turn - 1, used.at(-1)!.turn) : [];
}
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
export function simulate(deck: Deck, games = GAMES, seed = 7): SimResult {
  const lib: Card[] = [];
  const cmdIds = new Set(deck.commanders.map((c) => c.id));
  for (const { card, qty } of deck.main) if (!cmdIds.has(card.id)) for (let i = 0; i < qty; i++) lib.push(card);

  const byName = new Map([...lib, ...deck.commanders].map((c) => [c.name, c]));
  const combos = deck.combos
    .filter((c) => c.wins)
    .map((c) => ({ names: c.cards.map((n) => n.split(' // ')[0]), ids: c.cards.map((n) => byName.get(n)?.id ?? ''), mana: c.mana, extra: c.extra, slow: c.slow }))
    .filter((c) => c.ids.every(Boolean))
    .sort((a, b) => a.ids.length + a.extra - b.ids.length - b.extra || a.mana - b.mana)
    .slice(0, 25);
  const cardById = new Map([...lib, ...deck.commanders].map((c) => [c.id, c]));

  const wins: number[] = [];
  const locks: number[] = [];
  let comboWins = 0;

  // Wer die Bibliothek durchwühlt, braucht sie ganz gemischt.
  const digs = [...lib, ...deck.commanders].some((c) => c.dig || c.freebie !== undefined);
  const depth = digs ? lib.length : 40;

  const play = (g: number, log?: SimResult['example']) => {
    const rand = rng(seed * 100003 + g);
    let order: Card[] = [];
    let hand: Card[] = [];
    for (let mull = 0; mull < 3; mull++) {
      order = lib.slice();
      const n = Math.min(order.length, depth);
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
    const drawCard = () => { if (next < Math.min(order.length, depth)) hand.push(order[next++]); };
    const take = (c: Card) => { hand.splice(hand.indexOf(c), 1); };

    const board = new Set<string>();
    const waiting = [...deck.commanders];
    let sources = 0, engines = 0, power = 0, fresh = 0, grow = 0, damage = 0, stax = 0;
    let boost = false, won = 0, locked = 0, byCombo = false;
    let digger: Card | null = null, flickers = 0, doublers = 0, strongest = 0, events: string[] = [];
    const say = (x: string) => { if (log) events.push(x); };
    let freebie: string | undefined, swell: string | undefined, freshBodies: Card[] = [], bodies: Card[] = [];
    let need = new Set<string>();

    for (let turn = 1; turn <= LAST_TURN && !won; turn++) {
      power += fresh + grow;
      fresh = 0;
      bodies.push(...freshBodies);
      freshBodies = [];
      events = [];
      log?.push({ turn, events });
      drawCard();
      for (let i = 0; i < Math.min(3, Math.floor(engines)); i++) drawCard();

      let mana = sources;
      const lands = hand.filter((c) => c.land).sort((a, b) => (b.ramp ?? 0) - (a.ramp ?? 0) || (a.tapped ?? 0) - (b.tapped ?? 0));
      if (lands.length) {
        const l = lands[0];
        take(l);
        board.add(l.id);
        say(`Land: ${front(l)}`);
        const made = 1 + (l.ramp ?? 0);
        sources += made;
        if (rand() >= (l.tapped ?? 0)) mana += made;
        if (l.stax) stax += STAX_POINTS[l.stax];
      }

      const enter = (c: Card, commander = false) => {
        if (!/Instant|Sorcery/.test(c.type)) board.add(c.id);
        if (c.ramp) { sources += c.ramp; if (!/Creature|Sorcery/.test(c.type)) mana += c.ramp; }
        if (c.clone) fresh += digger ? 0 : strongest;
        else if (c.power) { fresh += c.power; strongest = Math.max(strongest, c.power); }
        if (c.grow) grow += c.grow;
        if (c.stax) stax += STAX_POINTS[c.stax] * (commander ? 1.5 : 1);
        if (c.draw) {
          if (c.draw >= 1.5 && !/Instant|Sorcery/.test(c.type)) engines += 1;
          else for (let i = 0; i < Math.round(c.draw * 2); i++) drawCard();
        }
        if (/Creature/.test(c.type)) freshBodies.push(c);
        if (c.swell !== undefined) swell = c.swell;
        else if ((c.finisher ?? 0) >= 0.7) boost = true;
        if (c.freebie !== undefined) freebie = c.freebie;
        if (c.doubles) doublers++;
        if (c.flicker === 2) flickers++;
        if (c.dig) digger = c;
        // Klone kopieren die grabende Kreatur, Blinken lässt sie neu eintreten.
        if (digger && (c.dig || c.clone || c.flicker)) chain(digger);
      };
      /** Legt eine Kreatur aus den obersten Karten ins Spiel. Klone setzen die Kette fort. */
      const dig = (source: Card) => {
        for (let i = 0; i <= doublers; i++) {
          const [n, max, tribe] = source.dig!;
          const top = order.slice(next, Math.min(next + n, order.length));
          next += top.length;
          const value = (c: Card) => (need.has(c.id) && !board.has(c.id) ? 100 : 0) + (c.clone || c.dig || c.flicker ? 20 : 0) + (c.doubles ? 15 : 0) + worth(c, turn);
          const hit = top.filter((c) => /Creature/.test(c.type) && c.mv <= max && c.type.includes(tribe)).sort((a, b) => value(b) - value(a))[0];
          if (hit) { found.push(front(hit)); enter(hit); }
        }
      };
      /** Gratis-Zauber: deckt auf, bis ein billigerer passender Zauber kommt. */
      const bonus = (c: Card) => {
        if (freebie === undefined || !c.type.includes(freebie)) return;
        while (next < order.length) {
          const x = order[next++];
          if (x.land || x.mv >= c.mv || !x.type.includes(freebie)) continue;
          say(`Free from ${front(c)}: ${front(x)}`);
          enter(x);
          return;
        }
      };
      let found: string[] = [], chaining = false;
      const chain = (source: Card) => {
        if (chaining) return dig(source);
        chaining = true;
        found = [];
        dig(source);
        chaining = false;
        say(`${front(source)} finds ${found.length ? found.join(', ') : 'nothing'}`);
      };
      if (digger) for (let i = 0; i < flickers; i++) chain(digger);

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
          if (pay <= mana + burst && rand() < 0.65 ** co.extra) { won = turn + (co.slow ? 1 : 0); byCombo = true; say(`Combo: ${co.names.join(' + ')}${co.slow ? ', wins next turn' : ''}`); break; }
        }
        if (won) break;
        need = new Set(best && bestMissing <= 2 ? best.ids : []);

        const cast = hand.filter((c) => !c.land && c.mv <= mana);
        const pick =
          cast.filter((c) => c.ramp && c.mv <= 4).sort((a, b) => a.mv - b.mv)[0] ??
          cast.filter((c) => c.stax).sort((a, b) => STAX_POINTS[b.stax!] - STAX_POINTS[a.stax!])[0];
        if (pick) { take(pick); mana -= pick.mv; say(`Cast ${front(pick)}`); bonus(pick); enter(pick); continue; }

        const cmd = waiting.find((c) => c.mv <= mana + burst);
        if (cmd) {
          if (cmd.mv > mana) for (const b of hand.filter((c) => c.burst && c.mv <= mana)) { take(b); mana += b.burst!; }
          waiting.splice(waiting.indexOf(cmd), 1);
          mana -= cmd.mv;
          say(`Commander: ${front(cmd)}`);
          enter(cmd, true);
          continue;
        }
        const tutor = cast.find((c) => c.tutor);
        if (tutor) {
          take(tutor); mana -= tutor.mv; enter(tutor);
          say(`Tutor: ${front(tutor)}`);
          const want = best && bestMissing <= 2 ? best.ids.find((id) => !reach(id)) : undefined;
          if (want && rand() < tutor.tutor!) hand.push(cardById.get(want)!);
          else drawCard();
          continue;
        }
        const pieces = new Set(best && bestMissing <= 1 ? best.ids : []);
        const rank = (c: Card) => worth(c, turn) + ((c.clone || c.flicker || c.doubles) && digger ? 10 : c.clone ? strongest : 0);
        const other = cast
          .filter((c) => (c.clone && (digger || strongest)) || (c.flicker && digger) || (c.doubles && digs) || c.draw || c.power || c.grow || (freebie !== undefined && c.type.includes(freebie)) || (c.finisher ?? 0) >= 0.7 || (pieces.has(c.id) && !/Instant|Sorcery/.test(c.type)))
          .sort((a, b) => rank(b) - rank(a))[0];
        if (!other) break;
        take(other); mana -= other.mv; say(`Cast ${front(other)}`); bonus(other); enter(other);
      }

      if (swell !== undefined) {
        const match = (c: Card) => c.type.includes(swell!);
        const x = bodies.filter(match).length + freshBodies.filter(match).length;
        damage += bodies.filter(match).length * x * 0.8;
      }
      damage += power * (boost && power >= 8 ? 1.4 : 0.8);
      if (power) say(`Attack: ${Math.round(Math.min(damage, 120))} of 120 damage so far`);
      if (!won && damage >= 120) won = turn;
      if (!locked && stax >= LOCK_AT) locked = turn;
    }
    return { won: Math.min(won || LAST_TURN, LAST_TURN), locked, byCombo };
  };

  const all = Array.from({ length: games }, (_, g) => play(g));
  for (const { won, locked, byCombo } of all) {
    wins.push(won);
    if (byCombo) comboWins++;
    if (locked && locked <= 8 && locked < won) locks.push(locked);
  }

  wins.sort((a, b) => a - b);
  locks.sort((a, b) => a - b);
  const median = quantile(wins, 0.5);
  const example: SimResult['example'] = [];
  play(all.findIndex((x) => x.won === median), example);
  const wonBy = Array.from({ length: LAST_TURN - 1 }, (_, i) => wins.filter((x) => x <= i + 1).length / games);
  return {
    example, wonBy, early: quantile(wins, 0.05),
    win: [quantile(wins, 0.25), quantile(wins, 0.5), quantile(wins, 0.75)],
    lock: locks.length >= games * 0.15 ? quantile(locks, 0.5) : null,
    lockShare: locks.length / games,
    comboShare: comboWins / games,
  };
}

const front = (c: Card) => c.name.split(' // ')[0];
const worth = (c: Card, turn: number) =>
  (c.draw ?? 0) * (turn < 7 ? 3 : 1) + (c.power ?? 0) + (c.grow ?? 0) * 3 + (c.finisher ?? 0) * 3;
