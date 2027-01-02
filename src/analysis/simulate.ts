import type { Card, Lock, Deck, Raise, Trigger } from '../types';
import { STAX_POINTS } from './stax';
import { COLORS, discount, favorites, GAMES, LAST_POD_TURN, LAST_TURN, WATCHED } from './turns';
import { free as gratis } from './cedh';
import type { Attack, Prey, Table, Win } from './podGame';

export interface SimResult {
  /** Spieler am Tisch, dich eingeschlossen. */
  players: number;
  /** Turn, bis zu dem 25 / 50 / 75 % der Partien gewonnen sind. */
  win: [number, number, number];
  /** Mittlerer Siegturn mit Nachkommastellen, für die Punkte. */
  typical: number;
  /** Anteil der Partien, die bis Turn 1, 2, 3 … gewonnen sind. */
  wonBy: number[];
  /** Turn, bis zu dem die schnellsten 5 % der Partien gewonnen sind. */
  early: number;
  /** Mittlerer Turn, ab dem ein Lock steht, oder null. */
  lock: number | null;
  /** Anteil der Partien mit Lock bis Turn 8. */
  lockShare: number;
  comboShare: number;
  /** Zusätzliche Karten bis Turn 7, über den normalen Zug hinaus. */
  cards: number;
  /** Anteil des Schadens, der nicht aus dem Kampf kommt. */
  burnShare: number;
  /** Mittlere Zahl der Mulligans je Partie. */
  mulligans: number;
  /** Anteil der Partien, in denen in Turn 4 eine Farbe für eine sonst bezahlbare Karte fehlt. */
  stuck: Record<string, number>;
  /** Ablauf einer mittelschnellen Testpartie, ein Eintrag je Zug. */
  example: { turn: number; events: string[] }[];
}

/** Kartendaten rechnen Schaden an jedem Gegner für drei Gegner. */
const DATA_RIVALS = 3;
const LOCK_AT = 3;

export function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Drei neue Hände: eine gratis, dann sechs, dann fünf Karten. */
const MAX_MULLIGANS = 3;
/** So viel muss die Starthand eines Combo-Decks versprechen, beim ersten Blick und nach dem Gratis-Mulligan. */
const EAGER = [0.16, 0.1];

/** Behalten wird eine Hand mit passender Länderzahl, die in den ersten drei Zügen etwas tut. */
export function keeps(hand: Card[]): boolean {
  const real = hand.filter((c) => c.land).length;
  const lands = real + (real < 3 ? hand.filter((c) => c.orLand).length : 0);
  const spells = hand.filter((c) => !c.land);
  const ramp = spells.some((c) => (c.ramp || c.burst) && c.mv <= 2 && !c.suspend);
  // Ein Land reicht mit zwei schnellen Manaquellen.
  if (lands === 1 && spells.filter((c) => (c.ramp || c.burst) && c.mv <= 1 && !c.suspend).length >= 2) return true;
  if (lands < 2 || lands > 5 || (lands === 2 && !ramp && hand.length > 5)) return false;
  return hand.length <= 5 || spells.some((c) => c.mv <= 3);
}

/** Welche Karte unter die Bibliothek geht: ab fünf Ländern ein Land, sonst die teuerste. */
export function worstCard(hand: Card[]): number {
  const land = hand.filter((c) => c.land).length > 4;
  let at = 0;
  hand.forEach((c, i) => {
    const cost = (x: Card) => (x.land ? (land ? 99 : -1) : x.mv);
    if (cost(c) > cost(hand[at])) at = i;
  });
  return at;
}

/** Median mit Nachkommastellen: wo innerhalb des Turns die Hälfte der Siege erreicht ist. */
export function fineMedian(wonBy: number[]): number {
  const at = wonBy.findIndex((x) => x >= 0.5);
  if (at < 0) return LAST_TURN;
  const before = wonBy[at - 1] ?? 0;
  return at + 0.5 + (0.5 - before) / (wonBy[at] - before);
}

const quantile = (a: number[], q: number) => a[Math.min(a.length - 1, Math.floor(a.length * q))];

/** Gibt allen Karten dieselben Felder in derselben Reihenfolge. Damit liest der Browser sie deutlich schneller. */
function alike(deck: Deck): Deck {
  const all = [...new Set([...deck.commanders, ...deck.main.map((d) => d.card)])];
  const blank = JSON.parse(JSON.stringify(Object.assign({}, ...all)), (k, v) => (k ? 0 : v)) as Record<string, unknown>;
  const same = new Map(all.map((c) => {
    const x = { ...blank };
    for (const k in blank) x[k] = c[k as keyof Card];
    return [c, x as unknown as Card];
  }));
  // Changelings haben jeden Kreaturentyp, der im Deck vorkommt.
  if (all.some((c) => c.shifter)) {
    const types = [...new Set(all.flatMap((c) => (/Creature/.test(c.type) ? (c.type.split(' // ')[0].split('—')[1] ?? '').trim().split(/\s+/) : [])))].join(' ');
    for (const x of same.values()) if (x.shifter && /Creature/.test(x.type)) x.type = `${x.type.split('—')[0]}— ${types}`;
  }
  return { ...deck, commanders: deck.commanders.map((c) => same.get(c)!), main: deck.main.map((d) => ({ ...d, card: same.get(d.card)! })) };
}

/**
 * Vereinfachte Solo-Partien: Länder, Ramp, Commander, Kartenvorteil, Angriff und Combos.
 * Farben und Gegenwehr fehlen, deshalb ist das Ergebnis eine Schätzung, kein Messwert.
 * `watch` bekommt je Partie die ersten Karten der gemischten Bibliothek samt Starthand und den Siegturn.
 * Mehr Gegner heißt mehr Leben am Tisch, aber auch mehr Schaden durch „jeder Gegner“ und mehr fremde Züge.
 */
export function simulate(given: Deck, games = GAMES, seed = 7, players = 4, watch?: (start: Card[], won: number) => void): SimResult {
  const { start, hues } = prepare(given, players, seed, watch);
  const play = (g: number, log?: SimResult['example']) => { const game = start(g, log); while (game.step()); return game.end(); };
  const wins: number[] = [], locks: number[] = [];
  let comboWins = 0;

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
  for (const e of example) e.events = tidy(e.events);
  const wonBy = Array.from({ length: LAST_TURN - 1 }, (_, i) => wins.filter((x) => x <= i + 1).length / games);
  return {
    players, example, wonBy, typical: fineMedian(wonBy), early: quantile(wins, 0.05),
    win: [quantile(wins, 0.25), quantile(wins, 0.5), quantile(wins, 0.75)],
    lock: locks.length >= games * 0.15 ? quantile(locks, 0.5) : null,
    lockShare: locks.length / games,
    comboShare: comboWins / games,
    cards: all.reduce((x, r) => x + r.cards, 0) / games,
    burnShare: all.reduce((x, r) => x + r.burned, 0) / Math.max(1, all.reduce((x, r) => x + r.damage, 0)),
    mulligans: all.reduce((x, r) => x + r.mulligans, 0) / games,
    stuck: Object.fromEntries(hues.map((i) => [HUES[i], all.filter((r) => r.stuck.has(HUES[i])).length / games])),
  };
}

interface Ending { won: number; locked: number; byCombo: boolean; mulligans: number; cards: number; burned: number; damage: number; stuck: Set<string> }
export type Prepared = ReturnType<typeof prepare>;

/**
 * Bereitet ein Deck vor. `start` mischt und mulligant, jeder `step` spielt einen Zug und sagt, ob es weitergeht.
 * `given7`: eine feste Starthand, oder wie viele Mulligans schon genommen sind.
 * Mit `table` antworten die Mitspieler. `pod`: Die ganze Bibliothek wird gemischt und Lebensgewinn zählt immer.
 */
export function prepare(given: Deck, players: number, seed: number, watch?: (start: Card[], won: number) => void, pod = false, given7: { hand?: string[]; mulligans?: number } = {}) {
  const deck = alike(given);
  const lib: Card[] = [];
  const cmdIds = new Set(deck.commanders.map((c) => c.id));
  // Lebt der Commander von Ausrüstung und Auren, warten sie auf ihn.
  const geared = deck.commanders.some((c) => c.armed || c.weaves || c.wants?.includes('gear'));
  for (const { card, qty } of deck.main) if (!cmdIds.has(card.id)) for (let i = 0; i < qty; i++) lib.push(card);

  const byName = new Map([...lib, ...deck.commanders].map((c) => [c.name, c]));
  const combos = deck.combos
    .filter((c) => c.wins)
    .map((c) => ({ names: c.cards.map((n) => n.split(' // ')[0]), ids: c.cards.map((n) => byName.get(n)?.id ?? ''), mana: Math.max(0, c.mana - (c.hand ?? []).reduce((s, n) => s + (byName.get(n)?.mv ?? 0), 0)), extra: c.extra, slow: c.slow,
      // Dualcaster Mage und Thassa's Oracle wirken mit ihrem Zauber nur beim Eintreten. Liegen sie schon, fehlen sie der Combo. Reine Kreaturen-Schleifen gehen in beiden Reihenfolgen.
      enters: new Set((c.cards.some((n) => /Instant|Sorcery/.test(byName.get(n)?.type ?? '')) ? c.hand ?? [] : []).flatMap((n) => { const x = byName.get(n); return x && /Creature/.test(x.type) && !cmdIds.has(x.id) ? [x.id] : []; })), breach: c.cards.some((n) => byName.has(n) && fades(byName.get(n)!)),
      needs: (c.needs ?? []).map((n) => n.map((x) => byName.get(x)).filter((x): x is Card => Boolean(x))) }))
    .filter((c) => c.ids.every(Boolean))
    .sort((a, b) => a.ids.length + a.extra - b.ids.length - b.extra || a.mana - b.mana)
    .slice(0, 25);
  const cardById = new Map([...lib, ...deck.commanders].map((c) => [c.id, c]));

  /** Combo-Teile, die nach dem Ausspielen nichts mehr nützen. */
  const oneShot = new Set(combos.flatMap((c) => [...c.ids, ...c.needs.flatMap((n) => n.map((x) => x.id))]).filter((id) => { const c = cardById.get(id)!; return /Instant|Sorcery/.test(c.type) || fades(c) || combos.some((co) => co.enters.has(id)) || (c.finisher === 1 && !c.wins && !c.overrun && /Creature/.test(c.type) && (c.power ?? 0) <= 2); }));

  // Wer die Bibliothek durchwühlt, braucht sie ganz gemischt.
  const digs = [...lib, ...deck.commanders].some((c) => c.dig || c.freebie !== undefined);
  const ninjas = [...lib, ...deck.commanders].some((c) => c.ninja);
  const buries = [...lib, ...deck.commanders].some((c) => c.raise || c.mutRaise || c.unbury || c.trig?.some((t) => t.raise));
  /** Lohnt es sich, Zauber im Graveyard zu merken? */
  const scribes = [...lib, ...deck.commanders].some((c) => c.now?.recite || c.trig?.some((t) => t.recite) || c.sinks?.some(([, , e]) => e.recite)) || lib.some((c) => c.now?.recall !== undefined || c.trig?.some((t) => t.recall !== undefined) || c.sinks?.some(([, , e]) => e.recall !== undefined));
  const scribbled = (c: Card) => /Instant|Sorcery/.test(c.type) && !c.counter && !c.x && !c.now?.recite && c.flashback === undefined;
  const risers = lib.filter((c) => c.rises), fading = lib.filter(fades), chained = [...deck.commanders, ...lib].filter((c, i, all) => (c.stax || c.lock) && all.indexOf(c) === i);
  /** Liegt Stax im Deck, der auch den Besitzer trifft? */
  const selfish = chained.some((c) => c.lock?.both);
  const stillers = [...deck.commanders, ...lib].filter((c) => c.stills).map((c) => c.id);
  /** Anteil der Länder, die Blood Moon trifft. */
  const fancy = lib.filter((c) => c.land && !/Basic/.test(c.type)).length / Math.max(1, lib.filter((c) => c.land).length);
  const recasts = [...lib, ...deck.commanders].some((c) => c.recast);
  const stirring = deck.commanders.find((c) => c.stirs)?.stirs;
  const depth = pod || digs || buries || [...lib, ...deck.commanders].some((c) => c.bleed || c.topcast?.[1]) ? lib.length : 40;

  const taste = favorites(lib);
  const moats = pod ? [...new Set([...lib, ...deck.commanders])].filter((c) => c.moat) : [];
  /** Welcher Teil der Kreaturen und Token zu einem Lord passt. */
  const followers = new Map<string, number>();
  const lordly = (c: Card): number => {
    if (c.level) {
      const all = [...lib, ...deck.commanders].filter((o) => o !== c && /Creature/.test(o.type));
      return Math.max(0, c.level - all.reduce((s, o) => s + (o.power ?? 0), 0) / Math.max(1, all.length));
    }
    if (!c.anthem || !c.lord) return c.anthem ?? 0;
    let x = followers.get(c.lord);
    if (x === undefined) {
      let fit = 0, all = 0;
      const kinds = c.lord.split('|').map((k) => (k === 'tribe' ? taste.tribe : k));
      for (const o of [...lib, ...deck.commanders]) {
        if (/Creature/.test(o.type)) { all++; if (o.shifter || kinds.some((k) => (k === 'Commander' ? deck.commanders.includes(o) : k === 'Dork' ? dork(o) > 0 : isOf(o, k)))) fit++; }
        // Wer Token macht, macht meist mehrere.
        if (o.kin) { all += 2; if (kinds.some((k) => k === 'Token' || o.kin!.includes(k))) fit += 2; }
      }
      followers.set(c.lord, x = all ? fit / all : 0);
    }
    return c.anthem * x;
  };
  /** Farben, die das Deck für seine Kosten braucht, und der höchste Bedarf je Farbgruppe. */
  const peak: number[] = Array(32).fill(0);
  for (const c of [...lib, ...deck.commanders]) for (const [group, n] of groupsOf(c)) peak[group] = Math.max(peak[group], n);
  const hues = [0, 1, 2, 3, 4].filter((i) => peak[1 << i]);
  // Lebensgewinn zählt nur, wenn ihn etwas belohnt.
  const spells = lib.filter((c) => !c.land);
  /** Anteil der Zauber, die vermutlich aus dem Exil kommen. */
  const exiled = Math.min(0.7, lib.filter((c) => c.impulse).length / Math.max(1, spells.length));
  const healing = pod || [...lib, ...deck.commanders].some((c) => c.nuke || c.wins?.[0] === 'life' || c.cut?.[1]?.[1] === 'life' || c.trig?.some((t) => t.on === 'gain' || t.by === 'life' || t.min?.[1] === 'life'));
  const givers = [...lib, ...deck.commanders].some((c) => c.trig?.some((t) => t.put && t.on === 'turn'));
  const growing = [...lib, ...deck.commanders].some((c) => c.star);
  // Zauber auf eigene Kreaturen warten auf den Commander, der sie belohnt.
  const saves = deck.commanders.some((c) => c.fan || c.refund || c.trig?.some((t) => t.on === 'aim'));
  const idles = (t: Trigger) => !healing && t.heal !== undefined && !(t.hit || t.power || t.bodies || t.each || t.cards || t.put || t.seek || t.might || t.mill || t.raise || t.loot || t.coins || t.flare || t.steps || t.strip || t.venom || t.proliferate || t.dbl || t.rout || t.lay || t.xp || t.upkeep || t.copy || t.regain || t.tempt || t.venture || t.rads || t.recite || t.hulk || t.plow || t.phase);
  /** Ninjas brauchen billige Kreaturen, die vorher angreifen. */
  const sneaky = [...lib, ...deck.commanders].some((c) => c.ninja || c.ninjas);
  /** Karten, die sich immer lohnen, sobald sie bezahlbar sind. */
  const worthy = new Set([...lib, ...deck.commanders].filter((c) => (c.finisher ?? 0) >= 0.7 || c.wake !== undefined || (sneaky && c.mv <= 2 && /Creature/.test(c.type)) || (stirring && stirred(c, stirring[0])) || STEADY.some((k) => c[k]) || c.trig?.some((t) => !idles(t))));

  const fragile = lib.some((c) => c.brittle);
  // Combo-Decks mit vielen Tutoren suchen beim Mulligan schnelles Mana, Tutoren und Kartenmotoren.
  const sharp = combos.length > 0 && lib.filter((c) => c.tutor && !c.land).length >= 5;
  const parts = new Set(combos.flatMap((c) => c.ids));
  /** Was die Hand für einen frühen Sieg bringt. Gewichte aus 18.500 Starthänden. */
  const promise = (hand: Card[]) => hand.reduce((x, c) => x + (c.land ? 0 : ((c.ramp || c.burst) && c.mv <= 2 ? 0.09 : 0) + (c.tutor ? 0.11 : 0) + ((c.draw ?? 0) >= 1.5 || c.bleed ? 0.055 : 0) + (parts.has(c.id) ? 0.05 : 0)), 0);
  // Ab so viel Mana gehen Bedrohungen vor weiterem Ramp.
  const enough = Math.max(6, ...deck.commanders.map((c) => c.mv + 1));

  const start = (g: number, log?: SimResult['example'], table?: Table) => {
    const rand = rng(seed * 100003 + g);
    /** Gegner im Spiel und der Schaden, mit dem alle ausgeschaltet sind. Am Tisch ändert sich beides. */
    let rivals = players - 1, goal = 40 * rivals;
    let order: Card[] = [];
    let hand: Card[] = [];
    let mulligans = given7.mulligans ?? 0;
    const fixed = (given7.hand ?? []).map((id) => cardById.get(id)!);
    for (; ; mulligans++) {
      order = lib.slice();
      for (const c of fixed) order.splice(order.indexOf(c), 1);
      const n = Math.min(order.length, depth);
      for (let i = 0; i < n; i++) {
        const j = i + Math.floor(rand() * (order.length - i));
        [order[i], order[j]] = [order[j], order[i]];
      }
      if (fixed.length) { order.unshift(...fixed); hand = fixed.slice(); break; }
      hand = order.slice(0, 7);
      // Der erste Mulligan ist gratis, danach geht je eine Karte unter die Bibliothek.
      for (let i = 1; i < mulligans; i++) order.push(...hand.splice(worstCard(hand), 1));
      if (mulligans === MAX_MULLIGANS || (keeps(hand) && (!sharp || promise(hand) >= (EAGER[mulligans] ?? 0)))) break;
    }
    const opening = watch ? order.slice(0, WATCHED) : [];
    let next = fixed.length || 7;
    let watched = false, seen: () => void = () => undefined;
    const drawCard = () => { if (next < Math.min(order.length, depth)) {
      hand.push(order[next++]);
      if (watched) seen();
    } };
    let gained = 0, brims = 0;
    /** Zusätzliche Karte über den normalen Zug hinaus. */
    /** Was fremde Stax-Karten in diesem Zug verbieten. */
    let lock: Lock = {}, taxed = false, tied = false;
    /** Kreaturen, die nach einem Angriff getappt geblieben sind, und das Mana dieses Zugs. */
    let weary = 0, funds = 0;
    /** So viel vom eigenen Zug nimmt Stax: 0 = nichts, 1 = alles, was ohne ihn gegangen wäre. */
    let grip = 0;
    const extraCard = () => { if (!lock.draw) for (let i = 0; i < 1 << Math.min(3, brims); i++) pickUp(); };
    /** Karten, die nicht gezogen, sondern auf die Hand genommen werden: Necropotence, Ad Nauseam. */
    const pickUp = () => { gained++; drawCard(); };
    /** Nimmt eine Karte aus der Hand oder, mit Muldrotha und Co., aus dem Graveyard. */
    const take = (c: Card) => {
      const at = hand.indexOf(c);
      if (at >= 0) hand.splice(at, 1);
      else if (toppers.length && c === order[next]) { next++; gained++; if (c === onTop) life -= c.mv; }
      else exhume(c);
    };

    const board = new Set<string>();
    const waiting = [...deck.commanders];
    let sources = 0, engines = 0, dripped = 0, power = 0, fresh = 0, grow = 0, damage = 0, stax = 0;
    let cards = 0;
    let boost = false, won = 0, locked = 0, byCombo = false;
    let digger: Card | null = null, flickers = 0, doublers = 0, strongest = 0, events: string[] = [];
    const say = (x: string) => { if (table) table.say(x); else if (log) events.push(x); };
    // Nur am Tisch: Kampfschaden dieses Zuges, offenes Mana für fremde Züge, fehlende Combo-Teile, Ausweichen von Team und Token.
    let swing = 0, open = 0, hold = 0, lifted = 0, lifting = 0, airy = 0, how: Win = 'damage';
    /** Aufpreis für zurückgekehrte Commander, Combos, die erst nächsten Zug gewinnen, und solche, die diesen Zug verhindert wurden. */
    const levy = new Map<Card, number>(), armed = new Set<unknown>(), foiled = new Set<unknown>();
    /** Gleicht die Zahl der Gegner und ihr restliches Leben ab. */
    const sync = () => { rivals = Math.max(1, table!.rivals()); goal = damage + table!.left(); };
    const hitFor = (x: number) => { if (table) swing += x; else damage += x; };
    let legion = false;
    let freebie: string | undefined, swell: string | undefined, freshBodies: Card[] = [], bodies: Card[] = [];
    let pileTimes = 1, morePiles = 0, marked = 0;
    let haste = false, hasty = false, quick = false, times = 1, strikes = 1, tokenTimes = 1, anthem = 0, overrun = 0, tokens = 0, freshTokens = 0, drawn = 0, busy = 0;
    const trigs: Trigger[] = [];
    const source = new Map<Trigger, Card>(), echoes: Card[] = [], split = new Map<Trigger, number>(), climbs = new Map<Trigger, number>();
    /** So oft löst eine Fähigkeit zusätzlich aus, z. B. mit Isshin oder Harmonic Prodigy. */
    const again2 = (t: Trigger) => echoes.reduce((x, { echo }) => {
      const [on, who] = echo!, by = source.get(t);
      const event = on === 'any' || on === t.on || (on === 'war' && t.war) || (on === 'hit' && !t.war && (t.fight || t.on === 'attacker'));
      const from = !who || (by && (who === 'tribe' ? by.type.includes(taste.tribe) : who === 'small' ? /Creature/.test(by.type) && (by.power ?? 0) <= 2 : who.split('|').some((k) => by.type.includes(k))));
      return x + (event && from ? 1 : 0);
    }, 0);
    /** Länder: Zahl im Spiel, erlaubte pro Zug, im Graveyard, davon Fetchlands. Schätze: aus diesem Zug und gespart. */
    let lands = 0, acres = 0, drops = 0, scrap = 0, fetches = 0, tops = 0, regrow = 0, treasure = 0, purse = 0;
    let stiff = 0, walls = 0, march = 0, hordes = 0, routers = 0, surplus = 0;
    const swole = new Map<Card, number>(), struck = new Set<Card>(), mirrors: Card[] = [];
    /** Ausstehende Extrazüge, ob dieser Zug einer ist, Ninjutsu für alle, was in fremden Zügen enttappt, Mana aus Artefakten, Flash für alles. */
    let encores = 0, doomed = '', streak = 0, replay = false, stealth = 99, rocks = 0, flashy = false;
    const wakers: Card[] = [];
    /** Karten im Spiel, die jeden Zug suchen, und wie oft sie es in diesem Zug schon getan haben. */
    const relighters: Card[] = [], ascenders: Card[] = [], marks1 = new Map<Card, number>();
    let divine = 0, lastLife = 40;
    const clamps: Card[] = [], flingers: Card[] = [], probers: Card[] = [], probed = new Map<Card, number>();
    const wakeful = (type: string) => wakers.some((c) => c.wakes === 'all' || (c.wakes !== 'Land' && type.includes(c.wakes!)));
    /** Karten in allen gegnerischen Bibliotheken nach der Starthand. */
    let shelf = 90 * rivals;
    const rout = ([n, all]: [number, 0 | 1], k: number) => {
      const lost = table ? table.mill(n, Boolean(all), (routers ? 2 : 1) * k) : (n < 0 ? shelf / 2 / rivals : n) * (all ? rivals : 1) * (routers ? 2 : 1) * k;
      shelf = Math.max(0, shelf - lost);
      say(`Mills ${Math.round(lost)} cards from opponents`);
      milled(Math.round(lost * 0.63));
    };
    /** Verdoppelt Stärke bis zum Zugende. */
    const swell2 = (t: Trigger) => {
      if (t.dbl === 3) { twin = true; return; }
      const self = source.get(t);
      if (t.dbl! > 3 && t.dbl! < 7) {
        // Verdoppelte Marken bleiben liegen.
        const on = (c: Card) => Math.max(0, c.marks ?? 0) + (counters.get(c) ?? 0);
        const best = t.dbl === 4 ? self : [...bodies].sort((a, b) => on(b) - on(a))[0];
        const pile = Math.min(200, t.dbl === 5 ? Math.min(marked, power) : Math.max(best ? on(best) : 0, t.dbl === 6 ? Math.min(marked, power) / 2 : 0));
        if (pile < 1) return;
        const plus = Math.round(piled(pile));
        if (t.dbl !== 5 && best) counters.set(best, (counters.get(best) ?? 0) + plus);
        if (t.dbl === 4 && self && freshBodies.includes(self)) fresh += plus; else power += plus;
        marked += plus;
        say(`Doubles ${plus} +1/+1 counters${t.dbl === 4 && self ? ` on ${front(self)}` : ''}`);
        return;
      }
      if (t.dbl === 8) {
        // Atarka: Jeder angreifende Dragon schlägt doppelt zu, aber nur einmal.
        const pack = (haste ? [...bodies, ...freshBodies] : bodies).filter((c) => c !== pile && (!t.of || (t.of[0] === '!' ? !c.type.includes(t.of.slice(1)) : t.of.split('|').some((g) => c.type.includes(g)))) && !struck.has(c));
        if (!pack.length) return;
        for (const c of pack) { struck.add(c); const now = size(c) + (counters.get(c) ?? 0) + anthem + (swole.get(c) ?? 0); swole.set(c, (swole.get(c) ?? 0) + now); power += now; surplus += now; }
        say(`Double strike for ${pack.length === 1 ? front(pack[0]) : `${pack.length} ${t.of ? `${t.of}s` : 'creatures'}`}`);
        return;
      }
      const who = t.dbl === 1 || t.dbl === 7 ? self : [...bodies, ...freshBodies].filter((c) => c !== self).sort((a, b) => size(b) * (bodies.includes(b) ? 1 : 2) - size(a) * (bodies.includes(a) ? 1 : 2))[0];
      if (!who || (t.dbl !== 2 && !bodies.includes(who) && !haste)) return;
      if (t.dbl === 7) { if (struck.has(who)) return; struck.add(who); }
      const now = size(who) + (counters.get(who) ?? 0) + anthem + (swole.get(who) ?? 0) + (who === carrier() ? worn(who) : 0);
      const plus = now + (bodies.includes(who) || haste ? 0 : now);
      swole.set(who, (swole.get(who) ?? 0) + now);
      power += plus; surplus += plus;
      say(`${front(who)} grows to ${now * 2} power`);
    };
    let flares = 0, venom = 0, dash = false, plague = false, twin = false, fans = 0, refunds = 0;
    let returning: Card[] = [];
    const counted = new Map<Trigger, number>();
    /** Gift: 10 Marken töten wie 40 Schaden, jede zählt deshalb 4. */
    const poison = (n: number) => { venom += n; if (table) { damage += table.poison(n); sync(); } else damage += 4 * n; };
    /** Jeder Gegner mit Gift bekommt eine weitere Marke, Kreaturen mit Marken wachsen. */
    const spread = (n: number) => { n *= 1 + prolific; if (glow >= 1) glow += n * rivals;
      for (const k of crowns) if (k.card.wins![0] === 'tick') k.n += n;
      if (venom >= 1) { if (table) { damage += table.spread(n); sync(); } else poison(n * Math.min(rivals, Math.ceil(venom / 2))); }
      for (const w of walkers) w.loyal += n;
      if (xp) xp += n;
      const plus = piled(n) * bodies.filter((c) => c.marks || counters.has(c) || c.trig?.some((t) => t.power && !t.bodies)).length;
      power += plus; marked += plus;
    };
    /** Zauber in diesem Zug, für Storm. Karten, die Cascade verleihen. */
    let storming = 0;
    /** Token dieses Zuges, für Idol of Oblivion. */
    let made = 0;
    const granters: Card[] = [];
    const walkers: { card: Card; loyal: number }[] = [];
    /** Am Tisch: Permanents, deren Removal noch kommt. */
    let killers: Card[] = [];
    /** Kartendaten rechnen mit drei Gegnern: ab 1 gilt es je Gegner, darunter für einen allein. */
    const taken = (x: number) => (x >= 1 ? x * rivals : x * DATA_RIVALS);
    const doses = (x: number) => (x >= DATA_RIVALS ? (x * rivals) / DATA_RIVALS : x);
    /** Gegner verlieren zusammen n Karten. Später ist oft nichts mehr da. */
    const strip = (n: number) => {
      const lost = Math.min(3 * rivals, n * (now > 8 ? 0.6 : 1));
      table?.discard(Math.round(lost));
      for (const t of [...trigs]) if (t.on === 'strip') {
        if (t.spoils) { fresh += 1.5 * lost; freshTokens += 0.5 * lost; sources += 0.35 * lost; say(`Takes about ${Math.max(1, Math.round(lost * 0.85))} permanents from opponents`); }
        else resolve(t, lost);
      }
    };
    const earn = (n: number) => { mana += n; treasure += n; };
    /** Lebensgewinn in diesem Zug, verdoppelt oder je einer mehr. */
    let healed = 0, healTwice = 1, healMore = 0;
    const heal = (n: number) => { if (!healing) return; n = n * healTwice + healMore; healed += n; life += n; for (const t of [...trigs]) if (t.on === 'gain') resolve(t, 1, n); };
    let life = 40, nuke = 0;
    /** X des letzten X-Zaubers und was X verdoppelt. */
    let lastX = 0, spirals = 0, doubleX = false, spun = false;
    /** Erzeugte Token, auch Schätze. */
    let foods = 0, clues = 0, makers = 0, hoards = 0, bakers = 0, pantry = false;
    const quests: { left: number; up: number }[] = [];
    /** Erfahrungsmarken, Chatterfang, Artefakte als Länder, offspring für alle, Henzie, Witherbloom. */
    /** Ring, Dungeon, Rad-Marken aller Gegner, eigene Spontanzauber und Hexereien im Graveyard. */
    let prolific = 0, keepers = 0, ring = 0, room = 0, deep = false, chief = 0, glow = 0, reciting = false, staffs = 0;
    const sleepers: [Card, number][] = [];
    const scrolls: Card[] = [], eased: [string, number][] = [];
    let clones = 0, echoing = 0, chants = 0, stormed = false, storms = 0, casualties = 0, feasts = 0;
    let evoking: [string, number] | undefined;
    let xp = 0, chatters = 0, chatting = false, forges = 0, brood = 0, blitzers = 0, affinity = 0, recasting = false;
    const sagas: { card: Card; at: number }[] = [], stirrers: Card[] = [], diggers: Card[] = [], used: Card[] = [];
    let blitzed: Card[] = [];
    /** Was diesen Zug noch aus dem Graveyard gespielt werden darf. */
    let slots: [string, number][] = [];
    const slot = (c: Card) => slots.findIndex(([k, most]) => c.mv <= most && k.split('|').some((x) => c.type.includes(x)));
    const exhume = (c: Card) => {
      const at = slot(c), pool = relics.includes(c) ? relics : grave;
      if (at >= 0) slots.splice(at, 1);
      pool.splice(pool.indexOf(c), 1);
      if (pool === grave) churn();
      origin = 'grave';
      event('leave', [c]);
    };
    const minted = (n: number) => { made += n; foods += bakers; n += bakers; for (const t of [...trigs]) if (t.on === 'token') resolve(t, t.of === 'event' ? 1 : n);
      if (chatters && !chatting) { chatting = true; const k = Math.min(40, n * chatters); freshTokens += k; fresh += k; born('Squirrel', k); entered('Squirrel', k, 1, true); chatting = false; }
    };
    /** Erzeugt Treasure, Food oder Clue. Mit Academy Manufactor kommt von jeder Art eines. */
    const craft = (kind: 'gold' | 'food' | 'clue', n: number) => {
      made += n;
      const all = makers > 0, each = n * (makers > 1 ? 3 ** (makers - 1) : 1);
      const gold = all || kind === 'gold' ? each + hoards : 0, food = all || kind === 'food' ? each : 0, clue = all || kind === 'clue' ? each : 0;
      if (gold) earn(gold);
      foods += food; clues += clue;
      if (pantry) mana += food;
      minted(gold + food + clue);
      arrive('Treasure Food Clue Artifact Token', gold + food + clue, true);
    };
    const team = () => bodies.length + tokens;
    let burned = 0, burnNow = 0;
    const stuck = new Set<string>();
    let amp = 1, ampFight = 1, plus = 0, plusFight = 0, least = 0;
    const blinkers: Card[] = [];
    let away = false, back = 0;
    /** Direktschaden, n-mal einzeln, damit jede Auslösung zählt. */
    const burnt = (c: Card, k: number) => { const all = c.x!.burn! >= 3; return (Math.max(all ? (c.x!.burn! / 3) * k : k, least) + plus) * amp * (all ? rivals : 1); };
    const burn = (hit: number, per: number, n = 1, drain = false) => {
      const each = drain ? per : (Math.max(per, least) + plus) * amp;
      const total = table ? table.burn(each * n, hit > per) : each * (hit > per ? rivals : 1) * n;
      damage += total; burned += total; burnNow += total;
      if (table) sync();
      for (const t of trigs) if (t.on === 'ping' && (t.of !== 'exact' || each === 1)) for (let i = 0; i < Math.min(n, 10); i++) resolve(t);
    };
    const grave: Card[] = [], relics: Card[] = [];
    /** Karten mit Rückseite, wann sie kamen und welche schon umgedreht sind. `gone`: 0.3 = eine eigene Kreatur ging kurz, 1 = eine starb. */
    const aging = new Map<Card, number>(), stacked = new Set<Card>();
    /** Die Karte aus dem Draw Step dieses Zugs. */
    let dealt: Card | undefined;
    const shifty = new Map<Card, number>(), shifted = new Set<Card | Trigger>(), cashed = new Set<Card>();
    let gone = 0;
    /** Karten, mit denen das Spiel anders gewonnen wird, und wie lange sie liegen. */
    const crowns: { card: Card; n: number }[] = [];
    const razers: Card[] = [];
    const handy = (id: string) => board.has(id) || hand.some((c) => c.id === id) || waiting.some((c) => c.id === id);
    /** Liegt eine ganze Combo bereit? */
    const complete = () => combos.some((co) => co.ids.every(handy) && co.needs.every((l) => l.some((c) => handy(c.id))));
    const answers = (c: Card) => c.counter || c.removal || c.protect || c.sweep;
    /** Was am Zugende auf der Hand bleibt: Combo-Teile, Tutoren und Motoren zuerst, dann zwei Antworten und ein Land. */
    const staying = (c: Card) => (need.has(c.id) ? 99 : c.land ? (sources > 6 || hand.filter((x) => x.land).length > 1 ? 0 : 9)
      : (c.tutor ? (combos.length ? 14 : 8) : answers(c) ? (hand.filter(answers).length > 2 || !table ? 4 : 11) : 0) + (c.burst ? 4 : 0) + fear(c, turn));
    /** Karten wie Necropotence und die Karten, die gerade für Leben kommen. */
    const bled: Card[] = [];
    let sated = false;
    const pay = (how: NonNullable<Card['bleed']>) => {
      const from = hand.length;
      if (how === 'half') { for (let i = Math.ceil((order.length - next) / 2); i > 0; i--) extraCard(); life = Math.floor(life / 2); }
      // Ein Rest an Leben bleibt, denn die Gegner greifen auch an.
      else if (how === 'seven') for (; life >= 17 && next < order.length; life -= 7) for (let i = 0; i < 7; i++) extraCard();
      else if (how === 'reveal') while (next < order.length && life - (order[next].land ? 0 : order[next].mv) >= 8 && hand.length < 40) { if (!order[next].land) life -= order[next].mv; pickUp(); }
      // Necropotence und Co.: Combo-Decks graben weiter, bis die Combo beisammen ist, und behalten die besten sieben Karten.
      else for (; life > 12 && next < order.length && (hand.length < 7 || (combos.length > 0 && hand.length < 30 && !complete())); life--) pickUp();
      if (hand.length > from) say(`Pays life for ${plural(hand.length - from, 'card')}`);
      sated = true;
    };
    /** Gerade geopferte Artefakte, Zauber von der Bibliothek, Mana je geopfertem Artefakt. */
    let fodders: Card[] = [], smelt = 0, skips = 0, onTop: Card | undefined;
    const toppers: Card[] = [];
    /** The Reality Chip: noch nicht angelegt und angelegt. */
    const loose: Card[] = [], hitched = new Set<Card>();
    /** Oberste Karte der Bibliothek, wenn sie von dort gespielt werden darf. Mit Bolas's Citadel kostet sie Leben. */
    const fromTop = (): Card | undefined => {
      onTop = undefined;
      if (!toppers.length || next >= Math.min(order.length, depth)) return undefined;
      const c = order[next], fits = (k: string) => !k || (k === 'tribe' ? /Creature/.test(c.type) && c.type.includes(taste.tribe) : k === 'Noncreature' ? !/Creature/.test(c.type) : isOf(c, k));
      if (c.land || c.counter || hand.includes(c)) return undefined;
      const by = toppers.filter((x) => board.has(x.id) && x.topcast![0].split('|').some(fits));
      if (by.some((x) => x.topcast![1]) && life - c.mv >= 12 && !c.x) onTop = c;
      return by.some((x) => !x.topcast![1]) || onTop ? c : undefined;
    };
    let cracked = 0, saved = 0, approached = false;
    const reducers: Card[] = [], bloomers: Card[] = [], landTypes: string[] = [];
    /** Kosten nach allen Ermäßigungen. Farbiges Mana bleibt fällig. */
    /** Rabatt je nach Board, z. B. Affinity, Convoke oder The Great Henge. */
    const off = (c: Card) => {
      const k = c.lighter!;
      const n = k === 'power' ? power + fresh : k === 'strong' ? strongest : k === 'convoke' ? Math.floor(freshBodies.length + freshTokens + (bodies.length + tokens) / 2) : k === 'Token' ? count('Token', true) : k === 'improvise' ? trinkets() + thopters() + freshBodies.filter((x) => /Artifact/.test(x.type)).length : k === 'Land' ? lands : /^(?:grave|mine|spells)$/.test(k) ? amount(k)
        : k === 'swing' ? team() + (haste ? freshBodies.length + freshTokens : 0) : k === 'rivals' ? rivals : k === 'domain' ? 2 * basics() : k === 'loot' ? Math.min(8, turn * 0.7) : k === 'hurt' ? Math.max(0, 40 - life)
        : k === 'types' ? new Set(grave.flatMap((x) => x.type.split(' — ')[0].split(' ').filter((w) => w !== 'Legendary'))).size : /^(?:sum|top):/.test(k) ? values(k.slice(4), k[0] === 's') : tally(k);
      return Math.max(0, Math.min(c.mv - c.pips.length, n));
    };
    /** Verschiedene Landtypen unter den eigenen Ländern. */
    const basics = () => ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest'].filter((t) => landTypes.some((x) => x.includes(t))).length;
    /** Manakosten der eigenen Permanents einer Art: Summe oder höchster Wert. */
    const values = (k: string, sum: boolean) => {
      const own = [...bodies, ...freshBodies, ...[...board].map((id) => cardById.get(id)!).filter((c) => c && !c.land && !/Creature/.test(c.type))]
        .filter((c) => (k === 'rocks' ? /Artifact/.test(c.type) && !/Creature/.test(c.type) : k === 'historic' ? /Artifact|Legendary|Saga/.test(c.type) : c.type.includes(k))).map((c) => c.mv);
      return sum ? own.reduce((x, y) => x + y, 0) : Math.max(0, ...own);
    };
    const cheap = (c: Card) => { const [n, when] = c.cut!; return !when || amount(when[1]) >= when[0] ? Math.min(c.mv - c.pips.length, n) : 0; };
    let flat = 99, spent = 0, saleAge = 0, sold = false;
    let sale: Card['sale'];
    const prisms: Card[] = [];
    const gifts: [string, number][] = [];
    const cost = (c: Card): number => {
      const x = dues(c);
      return !taxed || c.land || x >= 99 ? x : Math.max(lock.floor ?? 0, Math.round(x + (lock.tax ?? 0) + (lock.creep ?? 0) * storming + (/Creature/.test(c.type) ? 0 : lock.toll ?? 0)));
    };
    /** Rule of Law und Co.: Nach dem ersten Zauber ist Schluss. Außerdem: keine Suche, kein Commander, nichts aus dem Graveyard. */
    const banned = (c: Card) => Boolean((lock.even && c.mv % 2 === 0 && !c.x) || (lock.once && storming > 0 && (lock.once === 1 || !/Creature/.test(c.type))) || (lock.seek && c.tutor && !/Creature/.test(c.type)) || (lock.draw && c.wheel) ||
      (lock.zone && (cmdIds.has(c.id) || !hand.includes(c) || second.has(c))) || (lock.tomb && (second.has(c) || c.now?.recite || (c.raise && /Instant|Sorcery/.test(c.type)))) || (lock.rocks && c.ramp && /Artifact/.test(c.type) && !/Creature/.test(c.type)));
    /** Mana, das mit den Karten auf der Hand höchstens verbaut wird, mit oder ohne Rücksicht auf Stax. */
    const usable = (m: number, free: boolean) => {
      let x = 0, n = 0;
      const plans = [...hand, ...waiting].filter((c) => !c.land && (free || !banned(c))).map((c) => [dues(c), free ? dues(c) : cost(c), c] as const).sort((a, b) => b[0] - a[0]);
      for (const [worth, price, c] of plans) if (price <= m && (free || !n || !lock.once || (lock.once === 2 && /Creature/.test(c.type)))) { m -= price; x += worth; n++; }
      return x;
    };
    const dues = (c: Card): number => {
      if (c === onTop) return 0;
      const due = levy.size ? levy.get(c) ?? 0 : 0;
      if (gifts.length && !c.x && gifts.some(([t, mv]) => c.mv <= mv && (t ? c.type.includes(t) : !cmdIds.has(c.id)))) return 0;
      if (c.suspend) return 99;
      const off1 = sale && !sold && sale[0].split('|').some((k) => c.type.includes(k)) ? sale[1] + sale[2] * saleAge : 0;
      const x = Math.max(0, plainCost(c) - (c.phy ?? 0) - off1);
      if (!prisms.length && flat > 90) return x + due;
      const less = prisms.reduce((s, { prism: [colors, own] = ['', 0] }) => s + (own && !c.type.includes(taste.tribe) ? 0 : own ? [...colors].filter((p) => c.pips.includes(p)).length : [...c.pips].filter((p) => colors.includes(p)).length - (c.phy ?? 0)), 0);
      return due + Math.max(0, Math.min(x - Math.max(0, less), flat - (prisms.some((p) => p.prism![1]) && c.type.includes(taste.tribe) ? 5 : 0)));
    };
    const plainCost = (c: Card): number => evoking && c.mv > evoking[1] && c.type.includes(evoking[0]) && !cmdIds.has(c.id) ? evoking[1] : (c.lighter ? off(c) : c.cut ? cheap(c) : 0) * -1 - (affinity && /Instant|Sorcery/.test(c.type) ? Math.min(c.mv - c.pips.length, count('Creature', true)) : 0) + (reducers.length ? Math.max(Math.min(c.mv, c.pips.length), c.mv - reducers.reduce((x, b) => x + discount(b, c, taste), 0)) : c.mv);
    /** Je Farbgruppe (Bits WUBRG): wie viele Quellen im Spiel mindestens eine dieser Farben geben. */
    const cover: number[] = Array(32).fill(0);
    /** Solange Farben für irgendeine Karte des Decks fehlen können. */
    let short = hues.length > 0;
    const tint = (makes = '', n = 1) => {
      const mask = short ? maskOf(makes) : 0;
      if (!mask) return;
      for (let g = 1; g < 32; g++) if (g & mask) cover[g] += n;
      short = peak.some((x, g) => cover[g] < x);
    };
    /** Wie viel je Farbe für Hand und Commander noch fehlt, größte Lücke zuerst. */
    const missing = () => hues.map((i) => {
      let most = 1;
      for (const l of [hand, waiting]) for (const c of l) for (const [g, n] of groupsOf(c)) if (g === 1 << i && n > most) most = n;
      return [HUES[i], most - cover[1 << i]] as const;
    }).sort((a, b) => b[1] - a[1]);
    /** Gesuchte Länder liefern die Farben, die am meisten fehlen. `both`: ein Land mit zwei Farben. */
    const mend = (n: number, both = false) => { for (let k = 0; k < n && short; k++) tint(missing().slice(0, both ? 2 : 1).map(([h]) => h).join('')); };
    /** Fehlende Farbgruppe, oder 0, wenn die Farben reichen. */
    const lacks = (c: Card): number => {
      if (!short) return 0;
      for (const [g, n] of groupsOf(c)) if (n - cover[g] > treasure && !prisms.some((p) => g & maskOf(p.prism![0])) && cost(c) > 0) return g;
      return 0;
    };
    /** Zusatzkosten: etwas zum Opfern, eine Handkarte für Chrome Mox oder das Gegenstück für Mox Amber und Mox Opal. */
    const payable = (c: Card) => !lacks(c) && (!c.offer || offers(c.offer)) && (!c.stake || staked(c) !== undefined) &&
      (!c.ready || (c.ready[1] === 'Legend' ? [...board].some((id) => /Legendary.*Creature|Planeswalker/.test(cardById.get(id)?.type ?? '')) : tally(c.ready[1]) >= c.ready[0] - 1));
    /** Die Karte, die Chrome Mox ins Exil schickt oder Mox Diamond abwirft. */
    const staked = (c: Card): Card | undefined => {
      if (c.stake === 'Land') return hand.find((x) => x.land);
      if (now > 4 && hand.length < 5) return undefined;
      const pool = hand.filter((x) => x !== c && !x.land && x.pips && !/Artifact/.test(x.type) && !need.has(x.id) && !second.has(x));
      return pool.length ? pool.reduce((a, b) => (wanted(b) < wanted(a) ? b : a)) : undefined;
    };
    const offers = (kinds: string) => (kinds.includes('Artifact') && edible('Artifact', true) >= 1) || (kinds.includes('Creature') && fodder(undefined, 6) !== undefined);
    /** Bezahlt Zusatzkosten beim Zaubern. */
    const pays2 = (c: Card) => {
      if (c.offer) {
        const c2 = c.offer.includes('Creature') ? fodder(undefined, 6) : undefined;
        if (c.offer.includes('Artifact') && (!c2 || clues + foods >= 1)) eat('Artifact', 1, true); else if (c2) gobble(c2);
      }
      const x = c.stake && staked(c);
      if (x) { take(x); gained--; if (x.land) shed([x]); else say(`Exiles ${front(x)}`); }
    };
    const lions: Card[] = [];
    let outlets = 0, sacMana = 0, sacMill = false, sacDraw = false, again = 0, tax = 0, mana = 0;
    let pile: Card | null = null;
    /** Token nach Typ, getrennt nach alten und frischen, und Marken auf einzelnen Manakreaturen. */
    let kinOld: Record<string, number> = {}, kinFresh: Record<string, number> = {}, lent = 0;
    const counters = new Map<Card, number>(), helpers: Card[] = [];
    const fired = new Set<Trigger>();
    /** Token ab Stärke 2 und ihre Stärke zusammen. Skullclamp braucht die kleinen. */
    let bulky = 0, bulk = 0;
    const hefty = (n: number, sum: number) => { if (n >= 1 && sum / n > 1.5) { bulky += n; bulk += sum; } };
    const born = (kin: string | undefined, n: number) => { if (kin) kinFresh[kin] = (kinFresh[kin] ?? 0) + n; };
    const settle = () => { bodies.push(...freshBodies); freshBodies = []; tokens += freshTokens; freshTokens = 0; for (const k in kinFresh) kinOld[k] = (kinOld[k] ?? 0) + kinFresh[k]; kinFresh = {}; };
    const kinCount = (m: Record<string, number>, t: string) => { let n = 0; for (const k in m) if (k.includes(t)) n += m[k]; return n; };
    /** Eigene Kreaturen eines Typs, mit oder ohne die frischen. */
    const count = (t: string, all: boolean, only: (c: Card) => boolean = () => true) => {
      const is = (c: Card) => (t === 'Creature' || c.type.includes(t)) && only(c);
      const some = t === 'Creature' || t === 'Token';
      return (t === 'Token' ? 0 : bodies.filter(is).length + (all ? freshBodies.filter(is).length : 0)) + (some ? tokens + (all ? freshTokens : 0) : kinCount(kinOld, t) + (all ? kinCount(kinFresh, t) : 0));
    };
    /** Artefakte ohne eigene Mana-Fähigkeit, die keine Kreaturen sind. */
    const trinkets = () => foods + clues + [...board].filter((id) => { const c = cardById.get(id); return c && /Artifact/.test(c.type) && !/Creature/.test(c.type) && !c.land && !c.ramp; }).length;
    /** Mana aus Kreaturen, die selbst keines machen. Es zählt die beste Quelle. */
    const lending = () => helpers.reduce((best, { lends: l }) => {
      if (!l) return best;
      const n = count(l[0], Boolean(l[3]) || haste || quick, (c) => !dork(c)) + (l[0] === 'Artifact' ? trinkets() : 0);
      return Math.max(best, Math.floor(n / l[2]) * l[2] * l[1]);
    }, 0);
    const relend = () => { const x = lending(); if (x > lent) { mana += x - lent; lent = x; } };
    const gears: Card[] = [], idle: Card[] = [];
    let arms = false, cd = 0, exalt = 0, soloTwice = false, tapped: Card | undefined;
    const tally = (kinds: string) => kinds.split('|').reduce((x, k) => x + count(k, true) + (k === 'Creature' ? 0 : landTypes.filter((t) => t.includes(k)).length) + (k === 'Artifact' ? treasure + foods + clues : k === 'Food' ? foods : k === 'Clue' ? clues : k === 'Treasure' ? treasure : 0), 0) +
      [...board].filter((id) => { const c = cardById.get(id); return c && !c.land && !/Creature/.test(c.type) && kinds.split('|').some((k) => c.type.includes(k)); }).length;
    /** Karten in den Graveyards der Gegner. */
    const foes = () => (table ? table.graves() : 90 * rivals - shelf);
    /** So viel gibt es von einer Art, nach der sich eine Menge richtet. */
    const amount = (k: string): number => k === 'made' ? made : k === 'Land' ? lands : k === 'force' ? power : k === 'best' ? strongest : k === 'draws' ? drawn + 1 : k === 'hand' ? hand.length : k === 'xp' ? xp : k === 'grave' ? grave.length : k === 'spells' ? spent : k === 'storm' ? storming : k === 'x' ? lastX : k === 'all' ? lands + team() + freshBodies.length + freshTokens + rocks : k === 'boss' ? (waiting.length < cmdIds.size ? 1 : 0) : k === 'poison' ? venom / rivals : k === 'turn' ? now : k === 'life' ? healed
      : k === 'mine' ? grave.length + spent + scrap : k === 'foes' ? foes() : k === 'graves' ? grave.length + spent + scrap + foes()
      : k === 'tribe' ? count(taste.tribe, true)
      : k.startsWith('named:') ? [...bodies, ...freshBodies].filter((c) => c.name.toLowerCase() === k.slice(6)).length - 1
      : k.startsWith('pips:') ? [...bodies, ...freshBodies, ...[...board].map((id) => cardById.get(id)!).filter((c) => c && !/Creature/.test(c.type))].reduce((x, c) => x + [...c.pips].filter((p) => k.includes(p, 5)).length, 0)
      : tally(k);
    const starred = new Map<Card, number>();
    /** Passt die Stärke mitwachsender Kreaturen an. */
    const restar = () => { if (growing) for (const list of [bodies, freshBodies]) for (const c of list) if (c.star) {
      const x = Math.min(60, c.sleeps ? (amount(c.star[0]) >= c.sleeps[0] ? c.sleeps[1] : 0) : Math.floor(amount(c.star[0]) * c.star[1])), d = (x - (starred.get(c) ?? 0)) * (c.double ? 2 : 1);
      starred.set(c, x);
      if (list === bodies) power += d; else fresh += d;
      strongest = Math.max(strongest, size(c));
    } };
    /** Trägt Ausrüstung und Auren: der Commander, sonst die stärkste Kreatur. */
    const carrier = (): Card | undefined => {
      let best: Card | undefined, boss: Card | undefined;
      for (const list of [bodies, freshBodies]) for (const c of list) {
        if (cmdIds.has(c.id)) { if (!boss || (c.power ?? 0) > (boss.power ?? 0)) boss = c; } else if (!best || (c.power ?? 0) > (best.power ?? 0)) best = c;
      }
      return boss ?? best;
    };
    /** Stärke durch angelegte Ausrüstung und Auren. */
    const worn = (card: Card) => gears.reduce((x, { gear: g }) => x + g!.up * (g!.per ? amount(g!.per) : 1), 0) +
      (card.armed ? card.armed[0] * gears.filter((c) => card.armed![1].split('|').some((k) => c.type.includes(k))).length : 0);
    /** Kampfschaden des Trägers: was Ausrüstung, Auren und Pump-Zauber zusätzlich bringen und der ganze Treffer. */
    const lead = (m = 0, up = 0, twice = false, twofold = 0): { extra: number; hit: number; card: Card } | null => {
      const card = carrier();
      if (!card || card === tapped || (freshBodies.includes(card) && !haste && !gears.some((c) => c.gear!.haste))) return null;
      const base = size(card) + (counters.get(card) ?? 0) + anthem + (swole.get(card) ?? 0);
      let total = base + up + worn(card);
      if (card.fire) total += Math.min(20, Math.floor(m / Math.max(1, card.fire[0])) * card.fire[1]);
      total *= 2 ** twofold;
      const two = twice || gears.some((c) => c.gear!.twice);
      const hit = total * (gears.some((c) => c.gear!.twice === 2) ? 4 : two || card.double ? 2 : 1) * ampFight;
      // Der Grundschaden steckt schon im Team, bei frischen Kreaturen noch nicht.
      return { extra: hit - (bodies.includes(card) || haste ? base * (card.double ? 2 : 1) * ampFight : 0), hit, card };
    };
    /** Drei Treffer oder weniger reichen: So viel Schaden ist dem Commander oder Infect gleichgestellt. */
    const deadly = (l: { hit: number; card: Card } | null) => {
      if (!l) return 0;
      const goal = l.card.infect || gears.some((c) => c.gear!.infect) ? 10 : cmdIds.has(l.card.id) ? 21 : 0;
      return goal && l.hit * 3 >= goal ? goal : 0;
    };
    const wear = (c: Card) => { gears.push(c); say(`${/Aura/.test(c.type) ? 'Enchant' : 'Equip'} ${front(carrier()!)} with ${front(c)}`); };
    /** Trägt Lightning Greaves oder Ähnliches: darf sofort angreifen und tappen. */
    const booted = (c: Card) => gears.some((g) => g.gear!.haste) && c === carrier();
    const awake = (c: Card) => !/Creature/.test(c.type) || haste || quick || !freshBodies.includes(c) || booted(c);
    /** So viel Mana macht die beste Manakreatur. */
    const bestDork = () => [...bodies, ...freshBodies].reduce((x, c) => (dork(c) && awake(c) ? Math.max(x, dork(c) + (c.bloom ? blooms(c) : 0)) : x), 0);
    const dorkMana = (t = 'Creature') => [...bodies, ...freshBodies].reduce((x, c) => (dork(c) && awake(c) && c.type.includes(t) ? x + dork(c) + (c.bloom ? blooms(c) : 0) : x), 0);
    const rockMana = () => { let x = 0; for (const id of board) { const c = cardById.get(id); if (c && !c.land && /Artifact/.test(c.type) && !/Creature/.test(c.type)) x += dork(c); } return x; };
    /** Würde dieser Stax einen selbst mehr bremsen als die anderen? Dann bleibt er auf der Hand, bis es passt. */
    const backfires = (c: Card) => {
      const l = c.lock;
      if (!l?.both) return false;
      if (l.rocks && rockMana() > 1) return true;
      if (l.dorks && dorkMana() > 1) return true;
      if (l.moon && fancy > 0.5) return true;
      if (!chokes(c) || (l.idle && stillers.some((id) => board.has(id))) || wakers.some((w) => w.wakes === 'all' || w.wakes === 'Land')) return false;
      return sources - lands < 2;
    };
    /** Kampfschaden, wenn noch m Mana in Pump-Fähigkeiten fließt. */
    const strike = (m: number): number => assault(m) + (gears.length || carrier()?.fire ? (lead(m)?.extra ?? 0) * times : 0);
    const assault = (m: number) => {
      const n = team() + (haste ? freshBodies.length + freshTokens : 0);
      const p = power + (haste ? fresh : 0);
      const surge = n ? helpers.reduce((x, c) => x + (c.surge && awake(c) ? count(c.surge, true) : 0), 0) : 0;
      // Für Mana getappte Kreaturen greifen nicht an, frische tappen zuerst.
      const l = helpers.reduce<Card['lends']>((b, c) => (c.lends && (!b || c.lends[1] > b[1]) ? c.lends : b), undefined);
      const spare = (l && l[3] && !haste ? count(l[0], true) - count(l[0], false) : 0) + (l?.[0] === 'Artifact' ? trinkets() : 0);
      const free = (left: number) => (l && n ? 1 - Math.min(1, Math.max(0, Math.max(0, lent - left) / l[1] - spare) / n) : 1);
      const hit = (up: number, left: number) => (n * (anthem + flares + plusFight + (overrun < 0 ? n : overrun) + up) + p * (boost && p >= 8 ? 1.5 : 1)) * free(left);
      let best = hit(0, m);
      for (const { pump } of helpers) if (pump) for (let k = 1; k <= (pump[2] ? 1 : 10) && k * pump[0] <= m; k++) best = Math.max(best, hit(k * (pump[1] < 0 ? strongest + anthem : pump[1]), m - k * pump[0]));
      if (helpers.some((c) => c.even && awake(c))) best = Math.max(best, n * (anthem + flares + plusFight + m) * free(0));
      const kin = hordes ? count(taste.tribe, haste) : 0;
      return (best + surge + hordes * kin * Math.max(0, kin - 1)) * times * ampFight;
    };
    let drew = 0;
    /** „Whenever you draw a card“ */
    seen = () => { drew++; for (const t of [...trigs]) if (t.on === 'draw' && (!t.nth || t.nth === drew)) resolve(t); };
    /** Passt die Karte zu „discard a land card“ oder „creature cards leave your graveyard“? */
    const isKind = (c: Card, of: string) => !of || of.split('|').some((k) => (k === 'nonland' ? !c.land : k === 'noncreature' ? !c.land && !/Creature/.test(c.type) : k === 'spell' ? /Instant|Sorcery/.test(c.type) : c.type.includes(k)));
    /** Zuletzt abgeworfene Karten, für Hashaton. Token-Kopien gehen nicht in den Graveyard. */
    let dropped: Card[] = [];
    const ghosts = new WeakSet<Card>();
    /** Legt die beste passende Karte aus dem Graveyard als Token-Kopie mit fester Stärke ins Spiel. */
    const haunt = ([of, force]: [string, number], fresh: boolean) => {
      const c = (fresh ? dropped : [...grave, ...relics]).filter((x) => x.type.includes(of) && !/Aura/.test(x.type)).sort((a, b) => worth(b, now) - worth(a, now))[0];
      if (!c) return false;
      if (fresh) dropped = dropped.filter((x) => x !== c);
      else { const pool = grave.includes(c) ? grave : relics; pool.splice(pool.indexOf(c), 1); event('leave', [c]); }
      const copy: Card = { ...c, type: c.type.includes('Creature') ? c.type : `Creature ${c.type}`, power: force, marks: undefined, star: undefined, wall: undefined, butt: undefined };
      ghosts.add(copy);
      say(`Copies ${front(c)} as a ${force}/${force}`);
      via('put', () => place(copy));
      return true;
    };
    const event = (on: 'toss' | 'leave', cards: Card[]) => {
      if (on === 'toss') dropped = cards;
      for (const t of [...trigs]) if (t.on === on) { const n = cards.filter((c) => isKind(c, t.of)).length; if (n) resolve(t, t.batch ? 1 : n); }
    };
    const soiled = { type: 'Land', land: 1 } as Card;
    /** Wirft n eigene Karten ab: überzählige Länder und noch lange Unbezahlbares zuerst, Kreaturen gern, wenn das Deck sie zurückholt. */
    /** Zieht oder sucht mit Cycling, die Karte selbst geht in den Graveyard. */
    const cycled = (c: Card) => {
      const [price, kind] = c.cycle!;
      take(c); mana -= price;
      if (!kind) { say(`Cycle ${front(c)}`); extraCard(); }
      else {
        let at = -1;
        for (let i = next; i < order.length; i++) { const x = order[i]; if ((kind === 'Land' ? x.land && /Basic|Plains|Island|Swamp|Mountain|Forest/.test(x.type) : x.type.includes(kind)) && (at < 0 || (x.land ? (x.makes?.length ?? 1) > (order[at].makes?.length ?? 1) : worth(x, now) > worth(order[at], now)))) at = i; }
        if (at >= 0) { const [x] = order.splice(at, 1); hand.push(x); say(`Cycle ${front(c)} for ${front(x)}`); }
      }
      shed([c]);
    };
    /** Die Handkarte, die man am ehesten hergibt. */
    const least2 = (): Card | undefined => {
        const soil = hand.filter((c) => c.land).length;
        const keep = (c: Card) => c.land ? (soil > 1 || sources > 6 ? 0 : 6) : need.has(c.id) ? 99 : c.rises ? -5 : buries && /Creature/.test(c.type) ? -c.mv : c.flashback !== undefined ? 1 : worth(c, now) / (1 + Math.max(0, cost(c) - sources - 1) * 0.5);
        const all = hand.filter((c) => !second.has(c));
        return all.length ? all.reduce((a, b) => (keep(b) < keep(a) ? b : a)) : undefined;
    };
    const toss = (n: number) => {
      const out: Card[] = [];
      for (; n > 0; n--) {
        const c = least2();
        if (!c) break;
        take(c); out.push(c); gained--;
      }
      if (!out.length) return;
      say(`Discards ${out.map(front).join(', ')}`);
      shed(out);
    };
    const shed = (out: Card[]) => {
      for (const c of out) {
        if (c.flashback !== undefined) { const x = fromGrave(c); second.add(x); hand.push(x); }
        else if (/Creature/.test(c.type) || c.dredge) { grave.push(c); churn(); }
        else if (c.land) { scrap++; if (c.fetch) fetches++; }
        else if (!/Instant|Sorcery/.test(c.type)) relics.push(c);
        else if (scribes && scribbled(c)) scrolls.push(c);
      }
      if (out.some((c) => c.land)) offered('Soil');
      event('toss', out);
    };
    /** Ein Land aus dem Graveyard. Eine Fetchland bricht sofort wieder. */
    const unearth = () => {
      sources++; mend(1); landed();
      if (fetches) { landed(); offered('Land Soil'); } else scrap--;
      event('leave', [soiled]);
    };
    /** +1/+1-Marken mit Hardened Scales, Branching Evolution und Co. */
    const piled = (n: number) => (n > 0 ? (n + morePiles) * pileTimes : n);
    const churn = () => { for (const t of trigs) if (t.churn) resolve(t); };
    /** Eigene Karten in den Graveyard. Nur Kreaturen spielen dort eine Rolle. */
    const mill = (n: number) => {
      if (n === -2) n = Math.min(12, sources);
      if (n === -1) {
        const at = order.findIndex((c, i) => i >= next && /Basic/.test(c.type));
        if (at < 0) return;
        n = at - next; // das Land selbst zieht der Auslöser
      }
      const top = order.slice(next, Math.min(next + n, depth, order.length));
      next += top.length;
      compost(top);
    };
    const compost = (top: Card[]) => {
      const soil = scrap;
      for (const c of top) if (/Creature/.test(c.type) || c.dredge) { grave.push(c); churn(); } else if (c.land) { scrap++; if (c.fetch) fetches++; } else if (!/Instant|Sorcery/.test(c.type)) relics.push(c);
      if (scribes) scrolls.push(...top.filter(scribbled));
      if (scrap > soil) offered('Soil');
      milled(top.filter((c) => !c.land).length);
    };
    /** Etwas anderes als eine Kreatur wird geopfert. Kreaturen-Token zählen hier nur für „sacrifice a token“. */
    const offered = (kinds: string, n = 1) => { if (n > 0) for (const t of [...trigs]) if (t.on === 'sac' && sheds(t, kinds)) resolve(t, n); };
    /** Wer auch beim Sterben von Kreaturen auslöst, zählt ein Artefakt-Wesen nur einmal. */
    const once2 = (t: Trigger) => !source.get(t)?.trig?.some((x) => x.on === 'dies' && !x.of);
    const sheds = (t: Trigger, kinds: string) => (kinds.startsWith('Creature') ? (t.of === 'Token' && kinds.includes('Token')) || (kinds.includes('Artifact') && t.of.includes('Artifact') && once2(t)) : kinds === 'Soil' ? t.of === 'Soil' : !t.of || t.of.split('|').some((k) => kinds.includes(k)));
    const GOLD = 'Treasure Artifact Token';
    const died = (n = 1, self?: Card) => { for (const t of [...trigs]) if (t.on === 'dies' && (!t.of || (self ? isOf(self, t.of) : count(t.of, true) >= 1)) && !(t.other && self && source.get(t) === self)) resolve(t, n); };
    /** Macht rückgängig, was eine Kreatur dauerhaft gebracht hat. */
    const size = (c: Card) => (starred.get(c) ?? 0) + (c.wall && !march && !walls ? 0 : (c.power ?? 0) + (c.butt && (stiff || (c.wall && walls)) ? c.butt : 0)) + Math.max(0, c.marks ?? 0);
    /** Regeln wie bei Doran ändern den Schaden aller Kreaturen im Spiel. */
    const rules = (change: () => void) => {
      const sum = (l: Card[]) => l.reduce((x, c) => x + size(c) * (c.double ? 2 : 1), 0);
      const a = sum(bodies), b = sum(freshBodies);
      change();
      power += sum(bodies) - a; fresh += sum(freshBodies) - b;
    };
    const lawful = (c: Card, by: 1 | -1) => { if (c.stiff || c.march) rules(() => { if (c.stiff === 1) stiff += by; if (c.stiff === 2) walls += by; if (c.march) march += by; }); };
    const leave = (c: Card) => {
      if (/Creature/.test(c.type)) gone = 1;
      const now = freshBodies.includes(c);
      const from = now ? freshBodies : bodies;
      const at = from.indexOf(c);
      if (at >= 0) {
        from.splice(at, 1);
        const gone = size(c) * (c.double ? 2 : 1);
        if (now) fresh = Math.max(0, fresh - gone); else power = Math.max(0, power - gone);
      }
      if (keepers) power += Math.max(0, c.marks ?? 0);
      for (const t of c.trig ?? []) { const i = trigs.indexOf(t); if (i >= 0) trigs.splice(i, 1); }
      sources -= dork(c);
      if (c.acres) acres -= c.acres;
      if (c.tops && (!c.hitch || hitched.delete(c))) tops--;
      if (c.brims) brims--;
      lawful(c, -1);
      if (c.mirror) mirrors.splice(mirrors.indexOf(c), 1);
      if (c.horde) hordes--;
      if (c.fan) fans--;
      if (c.refund) refunds--;
      if (c.regrow) regrow--;
      if (c.chatter) chatters--;
      if (c.forges) forges--;
      if (c.broods) brood = 0;
      if (c.blitz) blitzers--;
      if (c.affin) affinity--;
      if (c.recast) recasting = false;
      if (c.storms) storms = 0;
      if (c.casualty) casualties--;
      if (c.feast) feasts--;
      if (c.staff) staffs--;
      if (c.prolific) prolific--;
      if (c.keeps) keepers--;
      if (c.eases) { eased.splice(eased.indexOf(c.eases), 1); ease(); }
      if (c.evokes) evoking = undefined;
      for (const list of [stirrers, diggers, toppers, bled]) if (list.includes(c)) list.splice(list.indexOf(c), 1);
      const story = sagas.findIndex((s) => s.card === c);
      if (story >= 0) sagas.splice(story, 1);
      counters.delete(c); starred.delete(c);
      if (c.prism) prisms.splice(prisms.indexOf(c), 1);
      if (c.grants) granters.splice(granters.indexOf(c), 1);
      for (const list of [echoes, reducers, bloomers, helpers]) if (list.includes(c)) list.splice(list.indexOf(c), 1);
      if (c.grow) grow -= c.grow;
      anthem -= lordly(c);
      if (c.doubles) doublers--;
      if (c.flicker === 2) flickers--;
      if (c.doubleTokens) tokenTimes = Math.max(1, tokenTimes / 2);
      if (c.piles) { pileTimes = Math.max(1, pileTimes / c.piles[0]); morePiles = Math.max(0, morePiles - c.piles[1]); }
      if (c.amp) { amp = Math.max(1, amp / c.amp[0]); if (c.amp[1]) ampFight = Math.max(1, ampFight / c.amp[0]); }
      if (c.plus) { plus -= c.plus[0]; if (c.plus[1]) plusFight -= c.plus[0]; }
      if (drawsAlone(c)) engines -= c.drip ?? 1;
      if (c.again) again--;
      if (c.outlet) outlets--;
      if (c.outlet === 'draw') sacDraw = false;
      if (c.outlet === 'mill') sacMill = false;
      if (c.lion) lions.splice(lions.indexOf(c), 1);
    };
    /** Opfert eine Kreatur. Mit Luminous Broodmoth stirbt sie zweimal. */
    const sacrifice = (c: Card) => {
      const twice = (again > 0 && !c.again) || Boolean(c.undying);
      died(twice ? 2 : 1, c);
      if (/Artifact/.test(c.type)) offered('Creature Artifact', twice ? 2 : 1);
      leave(c);
      if (twice) entered(c.type, 1, c.power, false, c);
      mana += sacMana * (twice ? 2 : 1);
      if (sacMill) mill(c.power ?? 0);
      if (sacDraw && (c.power ?? 0) > 2) {
        for (let i = 0; i < c.power!; i++) extraCard();
        for (const x of hand.filter((y) => !y.land).sort((a, b) => b.mv - a.mv).slice(0, 3)) { take(x); if (/Creature/.test(x.type)) grave.push(x); }
      }
      if (c === pile) { pile = null; waiting.push(c); tax += 2; } else if (!ghosts.has(c)) grave.push(c);
      if (c.last) for (let i = 0; i < (twice ? 2 : 1); i++) resolve({ on: 'now', of: '', ...c.last });
      if (c.legacy) for (let i = 0; i < (twice ? 2 : 1); i++) {
        let left = c.legacy;
        const got: Card[] = [];
        for (const x of order.slice(next).filter((y) => /Creature/.test(y.type) && !y.land).sort((a, b) => worth(b, now) / (b.mv + 1) - worth(a, now) / (a.mv + 1))) if (x.mv <= left) { left -= x.mv; got.push(x); }
        for (const x of got) order.splice(order.indexOf(x, next), 1);
        say(`${front(c)} fetches ${got.map(front).join(', ')}`);
        via('put', () => got.forEach((x) => place(x)));
      }
    };
    /** Beste Auswahl aus dem Graveyard im Rahmen von Anzahl, Stärke und Manawert. */
    const picks = ([n, cap, mv]: Raise, turn: number) => {
      let left = cap;
      const value = (c: Card) => (worth(c, turn) + 1) / (cap < 99 ? (c.power ?? 0) + 1 : 1);
      return grave.filter((c) => /Creature/.test(c.type) && c.mv <= mv).sort((a, b) => value(b) - value(a))
        .filter((c) => (c.power ?? 0) <= left && n-- > 0 && ((left -= cap < 99 ? c.power ?? 0 : 0), true));
    };
    const raise = (r: Raise, turn: number) => {
      if (r[2] < 0) r = [r[0], r[1], xp];
      const back = picks(r, turn);
      // Meren: Was noch zu teuer ist, kommt auf die Hand.
      if (!back.length && r[2] === xp && xp && grave.length) {
        const c = grave.filter((x) => /Creature/.test(x.type)).sort((a, b) => worth(b, turn) - worth(a, turn))[0];
        if (c) { grave.splice(grave.indexOf(c), 1); churn(); hand.push(c); gained++; say(`Back to hand: ${front(c)}`); event('leave', [c]); }
        return;
      }
      for (const c of back) { grave.splice(grave.indexOf(c), 1); churn(); }
      if (back.length) { say(`Back from the graveyard: ${back.map(front).join(', ')}`); event('leave', back); }
      via('grave', () => back.forEach((c) => place(c)));
    };
    let now = 1, grown = 0;
    let raider: Card | null = null;
    /** Gratis-Zauber aus allen Bibliotheken. Fremde Karten sind unbekannt, deshalb ein typischer Mix. */
    const raid = ([share, own]: [number, 0 | 1]) => {
      let n = 0;
      for (let i = 0; i < rivals + own; i++) if (rand() < share) n++;
      for (let i = 0; i < n; i++) {
        const x = rand();
        if (x < 0.4) { fresh += 3; freshTokens++; entered('Creature', 1, 3); }
        else if (x < 0.55) sources++;
        else if (x < 0.75) extraCard();
      }
      say(`${n} free ${n === 1 ? 'spell' : 'spells'} from ${own ? 'all' : "opponents'"} libraries`);
    };
    /** Führt eine auslösende Fähigkeit n-mal aus. */
    const paid = new Set<Trigger>();
    /** Woher die Karte kommt, die gerade gespielt wird oder ins Spiel kommt. */
    let origin: 'hand' | 'command' | 'grave' | 'exile' | 'put' = 'hand';
    const via = (o: typeof origin, run: () => void) => { const was = origin; origin = o; run(); origin = was; };
    // Karten, die man aus dem Exil spielen darf, liegen hier auf der Hand. Ihr Anteil im Deck sagt, wie oft es zutrifft.
    const comes = (s: NonNullable<Trigger['src']>) => s === 'put' ? origin !== 'hand' && origin !== 'command' : origin === s || (s === 'away' && origin !== 'hand') || (s !== 'grave' && origin === 'hand' && rand() < exiled);
    /** Greift einmal an und stirbt am Ende des Zuges. */
    const lunge = (c: Card) => {
      if (!bodies.includes(c) && !freshBodies.includes(c)) return;
      const x = size(c) * (c.double ? 2 : 1);
      for (const own of c.trig ?? []) if (own.on === 'turn' && own.war && trigs.includes(own)) resolve(own);
      leave(c);
      power += x; surplus += x;
      board.delete(c.id); grave.push(c); died(1, c);
    };
    /** Direktschaden je Karte in diesem Zug. Am Tisch sieht jeder, woher er kommt. */
    const harm = new Map<Card, number>();
    const resolve = (t: Trigger, n = 1, might = 0): void => {
      const was = burned;
      settleTrigger(t, n, might);
      const c = table && burned > was ? source.get(t) : undefined;
      if (c) harm.set(c, (harm.get(c) ?? 0) + burned - was);
    };
    const settleTrigger = (t: Trigger, n: number, might: number): void => {
      if (t.back && !shifted.has(source.get(t) ?? t)) return;
      if (busy > 120 || (t.min && amount(t.min[1]) < t.min[0]) || (t.src && !comes(t.src)) || (t.none && tally(t.none) >= 1)) return;
      if (t.fee) {
        if (t.on === 'turn') { if (!paid.has(t)) return; }
        else { n = Math.min(n, Math.floor(mana / t.fee)); if (n < 1) return; mana -= n * t.fee; }
      }
      // So oft gilt die Wirkung, wenn sie sich nach dem Board richtet.
      const k = t.by ? Math.min(50, Math.floor(amount(t.by) * (t.share ?? 1))) : 1;
      if (k < 1) return;
      if (t.once) { if (fired.has(t)) return; fired.add(t); n = 1; }
      if (t.sac) { if (!feed(t)) return; n = 1; }
      if (t.eats) {
        const big = rich(t), [kind, many, solid] = t.eats;
        if (edible(kind, big, Boolean(solid)) < many) return;
        const old = new Set(relics);
        eat(kind, many, big, Boolean(solid)); n = 1;
        // Was gerade geopfert wurde, kommt nicht gleich selbst zurück.
        if (t.regain) fodders = relics.filter((c) => !old.has(c));
      }
      if (t.turns) { encores += t.turns; say('Takes an extra turn'); }
      if (t.steps) {
        for (let i = 0; i < n * (1 + again2(t)); i++) {
          const k = counted.get(t) ?? 0;
          counted.set(t, k + 1);
          if (t.steps[k]) resolve({ ...t.steps[k], on: t.on, of: t.of });
        }
        return;
      }
      const more = 1 + (echoes.length ? again2(t) : 0);
      n *= more;
      busy++;
      if (t.coins) { if (t.gold) craft('gold', t.coins * n * k); else earn(t.coins * n * k); }
      if (t.food) craft('food', t.food * n * k);
      if (t.xp) xp += t.xp * n;
      if (t.hulk) {
        const own = t.on === 'etb' ? undefined : source.get(t);
        if (own ? bodies.includes(own) || haste || own.swift : t.on === 'etb') { const x = (t.hulk < 0 && own ? size(own) + (counters.get(own) ?? 0) + anthem : t.hulk * (own?.double ? 2 : 1)) * n * k; power += x; surplus += x; }
      }
      if (t.plow) for (let i = 0; i < t.plow * n; i++) {
        let at = -1;
        for (let j = next; j < order.length; j++) if (order[j].land && (at < 0 || (order[j].ramp ?? 0) > (order[at].ramp ?? 0))) { at = j; if (t.on === 'turn') break; }
        if (at < 0) break;
        const [x] = order.splice(at, 1); hand.push(x); gained++;
      }
      if (t.tempt) {
        ring += t.tempt * n;
        say(`The Ring tempts you${ring > 1 ? ` (${ring} times so far)` : ''}`);
        for (const x of [...trigs]) if (x.on === 'ring') resolve(x, t.tempt * n);
      }
      if (t.lead && !chief) chief = now;
      if (t.venture) delve(t.venture * n);
      if (t.rads) glow += doses(t.rads) * n;
      if (t.recite && !reciting) recite(t.recite, n);
      if (t.copy) { if (t.on === 'now') echoing += t.copy; else clones += t.copy * n; }
      if (t.regain) {
        const back = [...relics, ...(t.eats || t.on === 'now' ? grave : [])].filter((c) => !fodders.includes(c) && c.mv <= (t.light ?? 99) && t.regain!.split('|').some((k) => c.type.includes(k))).sort((a, b) => wanted(b) + b.mv - wanted(a) - a.mv)[0];
        fodders = [];
        if (back) { const pool = relics.includes(back) ? relics : grave; pool.splice(pool.indexOf(back), 1); say(`Back from the graveyard: ${front(back)}`); event('leave', [back]); via('grave', () => place(back)); }
      }
      if (t.lay) for (let i = Math.min(6, t.lay * n * k); i > 0; i--) { sources++; mend(1); landed(); }
      if (t.upkeep) {
        const ups = Math.min(12, Math.round(t.upkeep * n));
        say(plural(ups, 'additional upkeep'));
        for (let i = 0; i < ups; i++) for (const x of [...trigs]) if (x.early && !x.rivals && !x.fee) resolve(x);
      }
      if (t.clue) craft('clue', t.clue * n * k);
      if (t.find) for (let i = 0; i < n; i++) free('the library', t.find + 1);
      if (t.loyal) { const w = walkers.find((x) => x.card === source.get(t)); if (w) w.loyal += t.loyal * n; }
      if (t.fetch && !lock.seek) {
        const [kinds, max] = t.fetch;
        let at = -1;
        for (let i = next; i < order.length; i++) { const x = order[i]; if (!x.land && x.mv <= max && x.type.includes(kinds) && (at < 0 || eager(x) > eager(order[at]))) at = i; }
        if (at >= 0) { const [x] = order.splice(at, 1); hand.push(x); gained++; say(`Finds ${front(x)}`); }
      }
      if (t.flare) flares += t.flare * n * k;
      if (t.strip) strip(taken(t.strip) * n);
      if (t.venom) poison(doses(t.venom) * n);
      if (t.proliferate) spread(t.proliferate * n);
      if (t.dupe) dupe(t, Math.min(4, n * k));
      if (t.rout) rout(t.rout, n * k);
      if (t.dbl) for (let i = Math.min(8, n); i > 0; i--) swell2(t);
      if (t.loot) for (let i = 0; i < n; i++) raid(t.loot);
      if (t.mill) { mill(t.mill < 0 ? t.mill : t.mill * n + (t.more ?? 0) * grown); if (t.more) grown++; }
      if (t.raise && t.brief) {
        const c = picks(t.raise, now)[0];
        if (c) { grave.splice(grave.indexOf(c), 1); say(`Attacks from the graveyard: ${front(c)}`); via('grave', () => place(c)); lunge(c); }
      } else if (t.raise) for (let i = 0; i < more; i++) raise(t.raise, now);
      if (t.seek) for (let k = 0; k < more; k++) {
        const [kinds, max] = t.seek;
        let at = -1;
        for (let i = next; i < order.length; i++) { const x = order[i]; if (!x.land && x.mv <= max && !/Instant|Sorcery/.test(x.type) && kinds.split('|').some((k) => x.type.includes(k)) && !board.has(x.id) && (at < 0 || wanted(x) > wanted(order[at]))) at = i; }
        if (at >= 0) { const [x] = order.splice(at, 1); gained++; say(`Finds ${front(x)}`); via('put', () => place(x)); }
      }
      if (t.peek) for (let i = t.many ? 1 : Math.min(t.by ? 15 : 6, n * k); i > 0; i--) peek(t.peek, Boolean(t.rush), source.get(t));
      if (t.lucky && next < order.length) {
        const c = order[next++];
        gained++;
        if (c.land) { if (drops > 0) hand.push(c); } else { say(`Free: ${front(c)}`); via('put', () => place(c)); }
      }
      if (t.explore) for (let i = t.explore < 0 ? Math.min(8, Math.round(team() + freshBodies.length)) : n; i > 0; i--) { if (rand() < 0.4) extraCard(); else power++; }
      if (t.perRival) n *= rivals;
      if (t.put) {
        const big = gift(t);
        if (big) {
          take(big); say(`Free: ${front(big)}`); via('put', () => place(big));
          if (t.brief && !/Instant|Sorcery/.test(big.type)) lunge(big);
          const at = freshBodies.indexOf(big);
          if (t.rush && at >= 0) { freshBodies.splice(at, 1); bodies.push(big); const x = size(big) * (big.double ? 2 : 1); power += x; fresh -= x; }
          if (t.all) resolve({ on: 'now', of: '', put: t.put, all: 1 });
        }
      }
      if (t.ghost) { while (n > 0 && haunt(t.ghost, t.on === 'toss')) n--; if (n < 1) return; }
      const many = (t.bodies ?? 0) * n * tokenTimes * (t.tall ? 1 : k);
      const might1 = (t.late && lands >= t.late[0] ? t.late[1] * (t.bodies ?? 1) : t.power ?? 0) * k, force = t.bodies && divine ? Math.max(might1, divine * t.bodies * (t.tall ? 1 : k)) : might1;
      // Scute Swarm: Ab sechs Ländern verdoppelt sich der Schwarm.
      if (t.splits && lands >= 6) {
        const born2 = Math.min(200, (split.get(t) ?? 1) * n * tokenTimes);
        split.set(t, (split.get(t) ?? 1) + born2);
        freshTokens += born2; fresh += born2; born(t.kin, born2); entered(t.kin ?? '', Math.min(20, born2), 1, true);
        return;
      }
      if (t.hit) burn(t.hit * k, (t.per ?? 1) * k, n, Boolean(t.drain));
      if (t.might && might) burn(might, might, n, Boolean(t.drain));
      if (t.bodies) {
        if (t.rush) { tokens += many; power += force * n * tokenTimes; if (t.kin) kinOld[t.kin] = (kinOld[t.kin] ?? 0) + many; }
        else { freshTokens += many; fresh += force * n * tokenTimes; born(t.kin, many); }
        hefty(many, force * n * tokenTimes);
        entered(t.kin ?? '', many, force / t.bodies, true); }
      else if (force) {
        const own = source.get(t), plus = piled(force) * n;
        power += plus; marked += plus;
        if (own && (own.bloom === 'self' || own.trig?.some((x) => x.dbl === 4 || (x.on === 'mark' && x.of === 'self')))) counters.set(own, (counters.get(own) ?? 0) + plus);
        pinned(n, own);
      }
      if (t.each) {
        const many = t.whose ? t.whose.split('|').reduce((x, w) => x + count(w, true), 0) : team(), plus = piled(t.each) * many * more;
        if (many) { power += plus; marked += plus; pinned(many, undefined); }
      }
      if (t.phase && (!source.get(t) || !t.fight || bodies.includes(source.get(t)!) || haste || source.get(t)!.swift)) {
        times = Math.min(4, times + strikes * t.phase * n);
        say('Extra combat phase');
      }
      if (t.heal && t.on !== 'gain') for (let i = 0; i < Math.min(n, 10); i++) heal(t.heal * k);
      if (t.reach) n *= Math.min(rivals, team());
      if (t.climb) { const up = (climbs.get(t) ?? 0) + 1; climbs.set(t, up); n *= up; }
      for (let i = 0; i < (t.cards ?? 0) * n * k && drawn < (t.climb || (t.cards ?? 0) > 3 || (t.by === 'best' && t.on === 'now') ? 9 : 5); i++) { if (t.recall !== undefined) { if (!recall(t.recall)) break; } else { drawn++; extraCard(); } }
      if (t.gift) {
        const [x] = hand.filter((c) => !c.land && !c.counter && !c.x && c.mv <= t.gift! && !second.has(c) && (!c.offer || offers(c.offer))).sort((a, b) => wanted(b) + b.mv - wanted(a) - a.mv);
        if (x) { take(x); say(`Free: ${front(x)}`); casted(x, true); place(x); }
      }
      if (t.toss) toss(Math.min(99, t.toss * n));
      for (let i = (t.soil ?? 0) * n; i > 0 && scrap > 0; i--) unearth();
    };
    /** Artefakt-Token, die Kreaturen sind, z. B. Thopter. */
    const thopters = () => Math.floor(Math.min(tokens + freshTokens, kinCount(kinOld, 'Artifact') + kinCount(kinFresh, 'Artifact')));
    /** Lohnt die Wirkung auch größere Opfer als Clues und Treasures? */
    const rich = (e: Omit<Trigger, 'on' | 'of'>) => Boolean(e.turns || (e.regain && [...relics, ...grave].some((c) => c.mv >= 3 && c.type.includes(e.regain!))) || ((e.cards ?? 0) >= 1 && e.eats![1] === 1));
    /** Artefakte zum Opfern: Clues, Food und Treasures, mit Ragost oder für große Wirkungen auch übrige Artefakte ohne eigene Wirkung. */
    const spare = (all = feasts > 0) => all ? [...board].filter((id) => { const c = cardById.get(id); return c && !c.land && /Artifact/.test(c.type) && !/Creature/.test(c.type) && !c.trig && !c.sinks && (!c.ramp || sources > 7) && !c.gear && !c.smelt && !c.outlet && !c.topcast && !c.cheaper && !c.lends && (c.draw ?? 0) < 1.5 && !need.has(id); }) : [];
    const edible = (kind: string, big = false, solid = false) => (kind === 'Food' && !feasts ? foods : kind === 'Clue' ? clues : kind === 'Treasure' ? Math.min(treasure, mana)
      : (solid ? 0 : clues + foods + Math.min(treasure, mana) + (big ? thopters() : 0)) + spare(big || solid || feasts > 0).length);
    const thopter = () => {
      const old = kinCount(kinOld, 'Artifact') >= 1 && tokens >= 1, kin = old ? kinOld : kinFresh, k = Object.keys(kin).find((x) => x.includes('Artifact') && kin[x] >= 1);
      if (!k) return;
      kin[k]--;
      if (old) { tokens--; power = Math.max(0, power - 1); } else { freshTokens--; fresh = Math.max(0, fresh - 1); }
      died(); offered(`Creature Token ${k}`);
    };
    const eat = (kind: string, n: number, big = false, solid = false) => {
      const any = kind === 'Artifact' || (kind === 'Food' && feasts > 0);
      for (; n > 0; n--) {
        const [junk] = any && (big || solid || clues + foods < 1) ? spare(big || solid || feasts > 0) : [];
        if (!solid && clues >= 1 && (any || kind === 'Clue')) { clues--; offered('Clue Artifact Token'); }
        else if (!solid && foods >= 1 && (any || kind === 'Food')) { foods--; offered('Food Artifact Token'); }
        else if (!solid && !junk && treasure >= 1 && mana >= 1 && (any || kind === 'Treasure')) { treasure--; mana--; offered(GOLD); }
        else if (junk) { const c = cardById.get(junk)!; board.delete(c.id); relics.push(c); sources -= dork(c); offered('Artifact'); }
        else if (big && thopters() >= 1) thopter();
        else return;
      }
    };
    /** Krark-Clan Ironworks und Altäre: So viel Mana steckt noch in Artefakten und Token. */
    const meltable = () => smelt ? smelt * (clues + foods + thopters() + spare(true).length) : sacMana ? sacMana * Math.floor(tokens + freshTokens) : 0;
    const melt = (need: number) => {
      const from = mana;
      for (let i = 0; i < 40 && mana < need; i++) {
        if (smelt) { const before = clues + foods + thopters() + spare(true).length; if (before < 1) break; eat('Artifact', 1, true); mana += smelt; }
        else if (tokens + freshTokens >= 1) { feed({ on: 'now', of: '' }); mana += sacMana; }
        else break;
      }
      if (mana > from) say(`Sacrifices for ${mana - from} mana`);
    };
    /** Dungeon-Räume, vereinfacht: Lost Mine of Phandelver, mit Initiative die Undercity. */
    const delve = (n: number) => {
      for (; n > 0; n--) {
        if (!room) deep = chief > 0;
        const path = deep ? UNDERCITY : MINE;
        resolve({ on: 'now', of: '', ...path[room++] });
        if (room < path.length) continue;
        room = 0;
        say('Completes a dungeon');
        for (const x of [...trigs]) if (x.on === 'dungeon') resolve(x);
      }
    };
    /** Zauber aus dem Graveyard, der stärkste zuerst. Danach sind sie im Exil. */
    const recite = ([max, many, pays, all]: NonNullable<Trigger['recite']>, n: number) => {
      let left = many * n;
      if (all && mana >= all && scrolls.length > 1) { mana -= all; left = 99; }
      reciting = true;
      for (; left > 0; left--) {
        const [best] = scrolls.filter((c) => c.mv <= max && worth(c, now) >= 1 && (!pays || (cost(c) <= mana && payable(c)))).sort((a, b) => worth(b, now) - worth(a, now));
        if (!best) break;
        scrolls.splice(scrolls.indexOf(best), 1);
        if (pays) mana -= cost(best);
        say(`Cast ${front(best)} from the graveyard`);
        event('leave', [best]);
        via('grave', () => { casted(best, !pays); place(best); });
      }
      reciting = false;
    };
    /** n Karten, die keine Länder sind, wurden gemillt. */
    const milled = (n: number) => { if (n >= 1) for (const t of [...trigs]) if (t.on === 'milled') {
      // „Bis zu X Kreaturen“ bekommen eine Marke, X ist die Zahl der Karten.
      if (t.each) resolve({ ...t, each: undefined, power: t.each }, Math.min(n, Math.round(team() + freshBodies.length + freshTokens)));
      else resolve(t, t.bodies && !t.once ? n : 1);
    } };
    /** Was beim Opfern verloren geht, abzüglich dessen, was die Kreatur hinterlässt. */
    const loss = (c: Card) => worth(c, now) - (c.last ? impact(c.last) : 0);
    /** Was für eine Fähigkeit geopfert wird: am liebsten ein Token, sonst eine Kreatur, die weniger wert ist als die Wirkung. */
    const fodder = (own?: Card, gain = 4, kind = ''): Card | 'token' | undefined => {
      if (kind ? thopters() >= 1 : tokens + freshTokens >= 1) return 'token';
      const small = [...bodies, ...freshBodies].filter((c) => c !== own && c.type.includes(kind) && c !== pile && !cmdIds.has(c.id) && !dork(c)).sort((a, b) => loss(a) - loss(b))[0];
      return small && (loss(small) < gain || small.trig?.some((x) => x.on === 'dies')) ? small : undefined;
    };
    const feed = (t: Trigger) => {
      // Marrow-Gnawer macht aus einer Kreatur mehrere.
      const c = fodder(source.get(t), t.bodies && t.by ? Math.max(4, amount(t.by) * 2) : 4);
      if (!c) return false;
      gobble(c);
      return true;
    };
    const gobble = (c: Card | 'token', kind = '') => {
      if (c !== 'token') { sacrifice(c); return; }
      const old = kind ? kinCount(kinOld, kind) >= 1 && tokens >= 1 : tokens >= 1, kin = old ? kinOld : kinFresh;
      if (old) { tokens--; power = Math.max(0, power - 1); } else { freshTokens--; fresh = Math.max(0, fresh - 1); }
      const k = Object.keys(kin).find((x) => kin[x] >= 1 && x.includes(kind));
      if (k) kin[k]--;
      died(); offered(`Creature Token ${k ?? ''}`);
    };
    /** Skullclamp: eine Kreatur mit Toughness 1 stirbt für zwei Karten, mit Sac Outlet auch eine größere. Erst wenn sonst nichts mehr auszuspielen ist. */
    const clip = (): boolean => {
      const c = clamps.find((x) => x.clamp![0] <= mana);
      if (!c) return false;
      const [price, cards] = c.clamp!;
      const own = [...bodies, ...freshBodies], all = tokens + freshTokens;
      const rest = power + fresh - own.reduce((x, b) => x + size(b) * (b.double ? 2 : 1), 0), few = all - bulky;
      const slim = rest / Math.max(1, all) + anthem < 1.5 || (few >= 1 && (rest - bulk) / few + anthem < 1.5);
      const prey = all >= 1 && (slim || outlets) ? 'token' as const
        : own.filter((b) => b !== pile && !cmdIds.has(b.id) && (!dork(b) || sources > 6) && (outlets || size(b) + (b.butt ?? 0) + (counters.get(b) ?? 0) + anthem <= 1) && loss(b) < 5).sort((a, b) => loss(a) - loss(b))[0];
      if (!prey) return false;
      mana -= price;
      say(`${front(c)} on ${prey === 'token' ? 'a token' : front(prey)}`);
      gobble(prey);
      for (let i = 0; i < cards; i++) extraCard();
      return true;
    };
    /** Artefakte und Verzauberungen kommen ins Spiel. */
    const arrive = (type: string, n: number, token = false, self?: Card) => {
      for (const t of [...trigs]) if (t.on === 'etb' && t.of && !t.strong && !t.weak && type.includes(t.of) && !(token && t.coins) && !(t.other && self && source.get(t) === self)) resolve(t, t.batch ? 1 : Math.min(20, n));
      if (forges && !token && type.includes('Artifact')) { landed(); lands--; }
    };
    /** Das nächste Kapitel einer Saga. Nach dem letzten wird sie geopfert oder kommt verwandelt zurück. */
    const chapter = (s: (typeof sagas)[number]) => {
      const c = s.card, all = c.saga!;
      const e = all[s.at++];
      say(`${front(c)}: chapter ${['I', 'II', 'III', 'IV', 'V', 'VI'][s.at - 1]}`);
      if (e) resolve({ on: 'now', of: '', ...e });
      // Urza's Saga baut auch im letzten Zug noch ein Construct.
      if (c.land && s.at === 3) resolve({ on: 'now', of: '', ...all[1] });
      if (s.at < all.length || !sagas.includes(s)) return;
      for (const t of [...trigs]) if (t.on === 'finale') resolve(t);
      if (!sagas.includes(s)) return;
      sagas.splice(sagas.indexOf(s), 1);
      if (c.land) { lands--; sources--; scrap++; offered('Land Soil'); return; }
      if (c.flips !== undefined) {
        if (c.flips) { freshTokens++; fresh += c.flips; }
        shifted.add(c);
        for (const t of c.trig ?? []) { trigs.push(t); source.set(t, c); }
        for (const [price, tap, x] of c.sinks ?? []) sinks.push({ card: c, price, tap, e: x });
        return;
      }
      board.delete(c.id);
      if (/Creature/.test(c.type)) { if (bodies.includes(c) || freshBodies.includes(c)) sacrifice(c); }
      else { relics.push(c); offered('Enchantment'); }
    };
    /** offspring: für etwas Mana kommt eine 1/1-Kopie dazu. */
    const litter = (c: Card) => {
      const price = c.offspring ?? brood;
      if (!price || mana < price || !/Creature/.test(c.type) || !freshBodies.concat(bodies).includes(c)) return;
      mana -= price;
      duplicate(c, 1, 0);
      fresh = Math.max(0, fresh - Math.max(0, size(c) * (c.double ? 2 : 1) - 1) * tokenTimes);
    };
    /** n-mal kamen Marken auf eigene Kreaturen. */
    const pinned = (n: number, own: Card | undefined) => { for (const t of [...trigs]) if (t.on === 'mark' && (!t.of || (own && source.get(t) === own))) resolve(t, Math.min(12, n)); };
    /** Token-Kopien einer Kreatur: 1 = nur für diesen Zug, 2 = bleiben und greifen sofort an. */
    const duplicate = (c: Card, n: number, mode: 0 | 1 | 2) => {
      n *= tokenTimes;
      const force = size(c) * (c.double ? 2 : 1) * n;
      say(`Copies ${front(c)}`);
      if (mode) { power += force; if (mode === 1) surplus += force; else { tokens += n; kinOld[c.type] = (kinOld[c.type] ?? 0) + n; } }
      else { freshTokens += n; fresh += force; born(c.type, n); }
      if (mode !== 1) hefty(n, force);
      if (mode !== 1) {
        sources += dork(c) * n; anthem += lordly(c) * n;
        for (const t of c.trig ?? []) if (!idles(t)) { const x = { ...t }; trigs.push(x); source.set(x, c); }
      }
      entered(c.type, n, c.power, true);
      for (let i = bounty(c) * n; i > 0; i--) extraCard();
      if (c.now && /Creature/.test(c.type)) { const t: Trigger = { on: 'now', of: '', ...c.now }; source.set(t, c); resolve(t, Math.min(4, n)); }
      if (c.burn) burn(c.burn[0], c.burn[1], n);
    };
    const wanted = (c: Card) => worth(c, now) + lure(c);
    /** Was Copy Artifact und Co. kopieren. */
    const imitated = (c: Card) => [...board].map((id) => cardById.get(id)!).filter((x) => x && x !== c && !x.mimic && !x.land && !x.burst && !/Legendary|Creature/.test(x.type) && c.mimic!.split('|').some((k) => x.type.includes(k))).sort((a, b) => worth(b, now) - worth(a, now))[0] as Card | undefined;
    /** Wie `wanted`, Combo-Teile und Mana, das gleich hilft, zuerst. */
    const eager = (c: Card) => wanted(c) + (need.has(c.id) ? 12 : 0) + ((c.ramp ?? 0) > c.mv ? 8 * (c.ramp ?? 0) : 0);
    /** Oberste Karten ansehen und passende ins Spiel legen, der Rest kommt nach unten. */
    const peek = ([n, kinds, mv, most, rest]: NonNullable<Trigger['peek']>, rush: boolean, by?: Card) => {
      const suits = (c: Card, g: string[]) => g.every((k) => (k[0] === '!' ? !c.type.includes(k.slice(1)) : c.type.includes(k === 'tribe' ? taste.tribe : k)));
      const groups = kinds.split('|').map((g) => g.split('+'));
      const fits = (c: Card) => (c.land ? groups.some((g) => g.includes('Land') && suits(c, g)) : c.mv <= mv && !/Instant|Sorcery/.test(c.type) && groups.some((g) => !g.includes('Land') && suits(c, g)));
      // So viele Karten, wie die Kreatur Schaden macht, oder so lange, bis etwas passt.
      if (!n) n = Math.max(1, Math.min(20, Math.round(by ? size(by) + (counters.get(by) ?? 0) + anthem + flares : 3)));
      if (n < 0) { let left = most; n = 0; while (left > 0 && next + n < order.length) if (fits(order[next + n++])) left--; }
      const seen = order.slice(next, next + n);
      const got = seen.filter(fits).sort((a, b) => wanted(b) + (b.land ? 3 : 0) - wanted(a) - (a.land ? 3 : 0)).slice(0, most);
      order.splice(next, seen.length);
      if (got.length) say(`Puts ${got.map(front).join(', ')} onto the battlefield`);
      const left = rest ? seen.filter((c) => !got.includes(c)) : [];
      if (rest === 1) { hand.push(...left); gained += left.length; } else if (left.length) compost(left);
      for (const c of got) {
        gained++;
        if (c.land) { sources++; mend(1); landed(c.type); continue; }
        via('put', () => place(c));
        const at = rush ? freshBodies.indexOf(c) : -1;
        if (at >= 0) { const x = size(c) * (c.double ? 2 : 1); freshBodies.splice(at, 1); bodies.push(c); power += x; fresh -= x; }
      }
    };
    /** Holt die beste Karte einer Art aus dem Graveyard auf die Hand. */
    const recall = (kinds: string): boolean => {
      const groups = kinds ? kinds.split('|').map((g) => g.split('+')) : [];
      const pool = [...grave, ...relics, ...scrolls].filter((c) => c.now?.recall === undefined && (!groups.length || groups.some((g) => g.every((k) => (k[0] === '!' ? !c.type.includes(k.slice(1)) : c.type.includes(k))))));
      if (!pool.length) return false;
      const best = pool.reduce((a, b) => (eager(b) > eager(a) ? b : a));
      for (const pile of [grave, relics, scrolls]) { const i = pile.indexOf(best); if (i >= 0) { pile.splice(i, 1); break; } }
      if (/Creature/.test(best.type)) churn();
      hand.push(best); gained++;
      say(`Back to hand: ${front(best)}`); event('leave', [best]);
      return true;
    };
    /** Übriges Mana: Karten, die sich für eine andere opfern (Mind Stone), Cycling und Umdrehen gegen Mana. */
    const cashIn = () => {
      for (const id of [...board]) {
        const c = cardById.get(id);
        if (!c || (!c.cash && !(c.shift! >= 1))) continue;
        if (c.shift! >= 1 && !shifted.has(c) && mana >= c.shift!) { mana -= c.shift!; shifted.add(c); say(/Room/.test(c.type) ? `Unlocks ${reverse(c)}` : `${front(c)} turns into ${reverse(c)}`); }
        if (!c.cash || mana < c.cash[0] || cashed.has(c) || (/Creature/.test(c.type) && !bodies.includes(c))) continue;
        const [price, n, stays] = c.cash;
        // Mana und laufende Wirkungen gibt man erst auf, wenn die Hand leer und genug Mana da ist.
        if (!stays && (need.has(id) || cmdIds.has(id) || (c.ramp && (sources < 7 || hand.length > 1)) || ((c.trig || c.sinks || c.stax || c.lock || c.anthem || c.cheaper || (c.power ?? 0) > 2) && hand.length))) continue;
        mana -= price;
        say(stays ? `${front(c)} levels up` : `Sacrifice ${front(c)} for a card`);
        if (stays) cashed.add(c);
        else if (/Creature/.test(c.type)) sacrifice(c);
        else { board.delete(id); relics.push(c); sources -= dork(c); offered(/Artifact/.test(c.type) ? 'Artifact' : 'Enchantment'); if (c.last) resolve({ on: 'now', of: '', ...c.last }); }
        for (let i = 0; i < n; i++) extraCard();
      }
      for (const c of hand.filter((x) => x.cycle)) {
        if (mana < c.cycle![0] || !hand.includes(c) || (c.land && c.cycle![1] === 'Land')) continue;
        const soil = hand.filter((x) => x.land).length;
        if (c.land ? sources >= 5 && (soil > 1 || sources >= 8) : !need.has(c.id) && (cost(c) > sources + 2 || (worth(c, now) < 2 && !c.removal && !c.wipe && !c.counter && !c.protect))) cycled(c);
      }
    };
    /** Aktivierte Fähigkeiten im Spiel. */
    const sinks: { card: Card; price: number; full?: number; tap: 0 | 1; e: Omit<Trigger, 'on' | 'of'> }[] = [];
    const sunk = new Set<(typeof sinks)[number]>(), climbed = new Map<(typeof sinks)[number], number>();
    const gain = (e: Omit<Trigger, 'on' | 'of'>) => (e.sac && !fodder()) || (e.eats && edible(e.eats[0], rich(e), Boolean(e.eats[2])) < e.eats[1]) || (e.regain && !rich(e) && ![...relics].some((c) => e.regain!.split('|').some((k) => c.type.includes(k)))) ||
      (e.put?.[0] === 'Artifact' && !hand.some((c) => !c.land && c.type.includes('Artifact') && c.mv >= 3)) || (e.copy && !hand.some((c) => /Instant|Sorcery/.test(c.type) && cost(c) <= mana - 2)) ? 0 : (impact(e) * (e.by ? Math.min(20, amount(e.by) * (e.share ?? 1)) : 1)) +
      ((e.each ?? 0) * 2.5 + (e.flare ?? 0)) * team() + (e.proliferate ? walkers.length * 1.5 + venom : 0) + (e.raise ? 3 * picks(e.raise, now).reduce((x, c) => x + worth(c, now) / 3, 0) : 0);
    /** Nutzt Fähigkeiten für Mana, `first` nur solche, die Karten direkt ins Spiel bringen. */
    /** Training Grounds und Co.: Fähigkeiten kosten weniger, aber mindestens {1}. */
    const ease = () => { for (const s of sinks) { s.full ??= s.price; s.price = Math.max(Math.min(1, s.full), s.full - eased.reduce((x, [kind, by]) => x + (s.card.type.includes(kind) ? by : 0), 0)); } };
    const sink = (first: boolean) => {
      // Vom Zufall abhängige Fähigkeiten erst, wenn die Hand das Mana nicht braucht.
      const held = [...hand, ...waiting].reduce((x, c) => x + (!c.land && !c.counter && cost(c) <= mana ? cost(c) : 0), 0);
      for (let i = 0; i < 6 && sinks.length; i++) {
        const able = sinks.filter((s) => s.price <= mana && !(s.e.back && !shifted.has(s.card)) && (!s.card.ascends || (marks1.get(s.card) ?? 0) >= s.card.ascends) && !(s.tap && sunk.has(s)) && (!first || s.e.seek || (s.e.peek && held < s.price)) && (!/Creature/.test(s.card.type) || (bodies.includes(s.card) || (freshBodies.includes(s.card) && (!s.tap || haste || quick || booted(s.card))))) && gain(s.e) > 0)
          .sort((a, b) => gain(b.e) / Math.max(1, b.price) - gain(a.e) / Math.max(1, a.price))[0];
        if (!able) return;
        sunk.add(able); mana -= able.price;
        say(`Uses ${front(able.card)} for ${able.price} mana`);
        const up = able.e.climb ? (climbed.get(able) ?? 0) + 1 : 0;
        if (up) climbed.set(able, up);
        resolve({ on: 'now', of: '', ...able.e, ...(up ? { cards: up } : {}) });
      }
    };
    const dupe = (t: Trigger, n: number) => {
      const [what, mode, times, legend] = t.dupe!, own = source.get(t);
      if (what === 'Token') {
        const all = tokens + freshTokens;
        if (all < 1) return;
        const each = Math.max(1, (power + fresh - [...bodies, ...freshBodies].reduce((x, c) => x + size(c), 0)) / all), x = times * n * tokenTimes;
        const kin = Object.entries({ ...kinFresh, ...kinOld }).sort((a, b) => b[1] - a[1])[0]?.[0];
        freshTokens += x; fresh += Math.min(12, each) * x; born(kin, x); entered(kin ?? '', x, each, true);
        return;
      }
      const best = what === 'self' ? own : [...bodies, ...freshBodies].filter((c) => c !== own && !c.blink && (legend || !c.type.includes('Legendary'))).sort((a, b) => worth(b, now) + size(b) * 2 - worth(a, now) - size(a) * 2)[0];
      if (best) duplicate(best, times * n, mode);
    };
    /** Planeswalker: eine Fähigkeit pro Zug, die beste gemessen an Wirkung und Loyalität. */
    const activate = (w: (typeof walkers)[number]) => {
      const kill = table && w.card.kill?.[0] === 6 ? w.card.kill : undefined;
      // Removal geht vor, wenn das Ziel die Loyalität wert ist. Er selbst soll dabei möglichst überleben.
      if (kill && w.loyal + kill[2] >= 0) {
        const least = 5 + (w.loyal + kill[2] <= 0 ? 8 : 0), all = !kill[1] && kill[2] < 0 && w.card.sweep ? table!.sweeps(w.card) : 0;
        if (all > least || table!.prey(w.card) > least) {
          w.loyal += kill[2];
          if (w.loyal <= 0) walkers.splice(walkers.indexOf(w), 1);
          if (all > least) table!.sweep(w.card); else table!.removal(w.card);
          return;
        }
      }
      if (!w.card.walk) { w.loyal++; return; }
      const plus = Math.max(0, ...w.card.walk![1].filter(([n]) => n >= 0).map(([, e]) => gain(e)));
      const value = ([n, e]: [number, Omit<Trigger, 'on' | 'of'>]) => gain(e) + n + (w.loyal + n <= 0 ? -2 * plus - 2 : 0);
      const best = w.card.walk![1].filter(([n]) => w.loyal + n >= 0).sort((a, b) => value(b) - value(a))[0];
      if (!best) return;
      w.loyal += best[0];
      if (w.loyal <= 0) walkers.splice(walkers.indexOf(w), 1);
      say(`${front(w.card)}: ${best[0] > 0 ? '+' : best[0] < 0 ? '\u2212' : ''}${Math.abs(best[0])}`);
      resolve({ on: 'now', of: '', ...best[1] });
    };
/** Kreaturen treten ein. Token erzeugen keine weiteren Token, sonst liefe es endlos. */
    const entered = (type: string, n = 1, might = 1, token = false, self?: Card) => {
      if (token) minted(n);
      // Torpor Orb: Was ins Spiel kommt, löst nichts aus.
      if (lock.hollow && (lock.hollow === 2 || /Creature/.test(type) || token)) return;
      for (const t of trigs) if (t.on === 'etb' && might >= (t.strong ?? 0) && might <= (t.weak ?? 99) && (!t.of || (self ? isOf(self, t.of) : type.includes(t.of))) && !(t.other && self && source.get(t) === self)) resolve(token && t.bodies ? { ...t, bodies: undefined, power: 0 } : t, n * (1 + doublers), might);
    };
    /** Eigene Angreifer einer Art, auch „equipped“, „enchanted“ und „modified“. */
    const seated = () => { let n = 0; for (const id of board) n += cardById.get(id)?.seats ?? 0; return n; };
    const among = (of: string) => {
      const held = gears.length ? carrier() : undefined;
      return bodies.filter((c) => of === 'Equipped' || of === 'Enchanted' ? c === held : of === 'Modified' ? c === held || Boolean(c.marks) || counters.has(c) : of === 'Commander' ? cmdIds.has(c.id) : isOf(c, of)).length;
    };
    const fits = (t: Trigger, c: Card) => (!t.heavy || c.mv + (c.cost?.includes('{X}') ? lastX : 0) >= t.heavy) && fitsType(t, c);
    const fitsType = (t: Trigger, c: Card) => !t.of || (t.of === '{X}' ? Boolean(c.cost?.includes(t.of)) : (t.of === 'spell' ? /Instant|Sorcery/.test(c.type) : t.of === 'noncreature' ? !/Creature/.test(c.type) : t.of.split('|').some((k) => isOf(c, k))));
    /** Heroic: Ein Zauber zielt auf eine Kreatur, am liebsten auf den Commander. */
    /** Was eine Karte wie Kaalia gratis aus der Hand ins Spiel bringt: das Teuerste, was passt. */
    const gift = (t: Trigger): Card | undefined => hand.filter((x) => (/Creature/.test(x.type) || (t.put!.includes('Artifact') && !x.land)) && (!t.put!.length || t.put!.some((k) => x.type.includes(k)))).sort((a, b) => b.mv - a.mv)[0];
    const aimed = () => {
      const own = trigs.filter((t) => t.on === 'aim' && t.of);
      const target = own.map((t) => source.get(t)!).sort((a, b) => Number(cmdIds.has(b.id)) - Number(cmdIds.has(a.id)))[0];
      for (const t of [...trigs]) if (t.on === 'aim' && (!t.of || source.get(t) === target)) resolve(t);
    };
    /** Gratis-Zauber aus der eigenen Bibliothek mit kleinerem Manawert. */
    const free = (by: string, under: number) => {
      while (next < order.length && busy < 120) {
        const x = order[next++];
        if (x.land || x.mv >= under) continue;
        gained++; busy++;
        say(`Free from ${by}: ${front(x)}`);
        via('exile', () => { casted(x, true); place(x); });
        return;
      }
    };
    const casted = (c: Card, gratis = false) => {
      if (c.offer || c.stake) pays2(c);
      storming++;
      if (sale && sale[0].split('|').some((k) => c.type.includes(k))) sold = true;
      let n = c.cascade ?? 0;
      for (const { grants: g } of granters) if (c.mv >= g![1] && (!g![0] || (g![0] === 'colorless' ? !c.pips : g![0] === 'Commander' ? cmdIds.has(c.id) : c.type.includes(g![0]))) && !(g![3] === 'hand' && gratis) && !(g![3] === 'first' && storming > 1)) n += g![2];
      for (let i = 0; i < n; i++) free(front(c), c.mv);
      clones = 0;
      if (/Instant|Sorcery/.test(c.type) && echoing) { clones = echoing; echoing = 0; }
      if (/Instant|Sorcery/.test(c.type)) spent++; if (blinkers.length) away = true; for (const t of [...trigs]) if (t.on === 'cast' && fits(t, c)) resolve(t); if (c.aims || (c.gear && /Aura/.test(c.type))) aimed();
      if (/Instant|Sorcery/.test(c.type)) {
        if (storms === 1) clones += chants;
        else if (storms === 2 && !stormed && storming > 2) { stormed = true; clones += storming - 1; }
        if (casualties && (tokens + freshTokens >= 1 || fodder())) { const t = { on: 'now', of: '' } as Trigger; if (feed(t)) clones++; }
        chants++;
      }
      if (clones >= 1) clones += staffs;
      const k = Math.min(12, clones % 1 ? Math.floor(clones + rand()) : clones);
      clones = 0;
      if (k && !cmdIds.has(c.id) && !c.x?.find && !c.counter) clone(c, k);
    };
    /** Kopien eines gezauberten Spruchs. Kopien von bleibenden Karten sind Token. */
    const clone = (c: Card, k: number) => {
      const spell = /Instant|Sorcery/.test(c.type);
      if (!spell && /Legendary/.test(c.type)) return;
      const x = stormCopy(c.x ? solid(c, lastX) : c);
      if (!spell && /Creature/.test(c.type)) { duplicate(x, k, 0); return; }
      say(`Copies ${front(c)}${k > 1 ? ` ${k} times` : ''}`);
      if (spell) for (const t of [...trigs]) if (t.copies && fits(t, c)) resolve(t, k);
      for (let i = 0; i < k; i++) place(x);
    };
    /** Zada und Co.: Der Zauber trifft das ganze Team. */
    const spreadOut = (c: Card) => {
      const n = Math.min(20, Math.floor(team() + freshBodies.length + freshTokens) - 1);
      if (n < 1) return;
      say(`Copied ${n} ${n === 1 ? 'time' : 'times'}`);
      for (const t of [...trigs]) if (t.copies && fits(t, c)) resolve(t, n);
      if (c.aims === 2) dash = true;
      if (c.bolster) { if (c.bolster[0] < 0 || c.bolster[1]) twin = true; flares += Math.max(0, c.bolster[0]); }
      if (c.stash) earn(c.stash * n);
      if (c.draw) for (let i = Math.min(15, n * Math.max(1, Math.round(c.draw * 2))); i > 0; i--) extraCard();
    };
    const landed = (type = '') => { lands++; for (const t of [...trigs]) if (t.on === 'land' && (!t.of || !type || type.includes(t.of))) resolve(t);
      if (risers.length && busy < 100) for (const c of grave.filter((x) => x.rises?.[1] === 'land')) { grave.splice(grave.indexOf(c), 1); churn(); say(`${front(c)} returns`); event('leave', [c]); via('grave', () => place(c)); }
    };
    /** Mana über das erste hinaus, z. B. ein weiteres je Elf. */
    const blooms = (c: Card) => {
      const t = c.bloom === 'tribe' ? taste.tribe : c.bloom!;
      const n = t === 'power' ? strongest + anthem : t === 'grave' ? grave.filter((x) => /Creature/.test(x.type)).length
        : t === 'self' ? (c.power ?? 0) + (counters.get(c) ?? 0) + anthem
        : count(t, true) || landTypes.filter((x) => x.includes(t)).length || (t === 'Creature' ? 0 : [...board].filter((id) => cardById.get(id)?.type.includes(t)).length);
      if (c.ripens) return n >= c.ripens ? Math.min(15, n) : 0;
      return Math.min(15, Math.max(0, Math.floor(n) - 1 - (c.bloomCost ?? 0)));
    };
    let place: (c: Card) => void = () => undefined;
    let need = new Set<string>(), later = new Set<string>();
    /** Wie dringend eine Karte für eine Combo gesucht wird. Findet die Suche das nächste Teil nicht, zählt die nächstbeste Combo. */
    const lure = (c: Card) => (need.has(c.id) ? 100 : later.has(c.id) ? 50 : 0);
    // Eminence: gilt schon aus der Command Zone.
    const zoned = new Set(waiting.filter((c) => c.zone));
    for (const c of zoned) {
      for (const t of c.trig ?? []) if (t.zone && !idles(t)) { trigs.push(t); source.set(t, c); }
      if (c.cheaper) reducers.push(c);
      if (c.mirror) mirrors.push(c);
    }

    /** Countert jemand die Karte, geht sie in den Graveyard. */
    const passes = (c: Card) => {
      if (!table || table.allows(c)) return true;
      if (/Creature/.test(c.type) && !cmdIds.has(c.id)) grave.push(c);
      return false;
    };
    /** Siegversuch mit Karten, die gerade gespielt werden, und solchen, die schon liegen. Am Tisch dürfen die anderen antworten. */
    const claims = (by: Win, cast: Card[], lying: Card[]) => { if (!table) return true; if (!table.claim(by, cast, lying)) return false; how = by; return true; };
    /** Direktschaden, der alle übrigen Gegner ausschaltet. */
    const finish = () => { const x = goal - damage; burned += x; burnNow += x; if (table) { table.finish(); damage += x; sync(); } else damage = goal; };
    let turn = 0;
    /** Spielt den nächsten Zug. */
    const step = () => {
      turn++;
      if (table) { sync(); cd = table.marked(); swing = lifting = hold = 0; foiled.clear(); if (next >= order.length) { life = 0; say('Has no cards left to draw'); return false; } }
      power += fresh + grow;
      fresh = 0;
      // Aang dreht sich erst um, wenn eine andere Kreatur gegangen ist.
      for (const [c, since] of shifty) if (!shifted.has(c) && board.has(c.id) && (c.shift! < 0 ? turn - since >= -c.shift! : c.shift! < 1 && gone > c.shift!)) { shifted.add(c); say(`${front(c)} turns into ${reverse(c)}`); }
      gone = 0;
      settle();
      restar();
      fired.clear(); paid.clear(); sunk.clear(); probed.clear();
      if (sale) { saleAge++; sold = rand() >= sale[3]; }
      spun = false;
      harm.clear();
      storming = made = drawn = burnNow = busy = overrun = back = flares = drew = 0; plague = false;
      power = Math.max(0, power - surplus); surplus = 0; swole.clear(); struck.clear(); times = strikes;
      dash = twin = stormed = false; chants = echoing = 0;
      // Luminarch Ascension: Wer angegriffen wurde, bekommt von diesem Gegner keine Marke.
      for (const c of ascenders) marks1.set(c, (marks1.get(c) ?? 0) + Math.max(0, life < lastLife ? rivals - 1 : rivals));
      counted.clear();
      tapped = undefined;
      // Seit einem früheren Zug im Spiel: Irgendwer zaubert oder greift an.
      away = blinkers.length > 0;
      events = [];
      if (replay) say('Extra turn');
      if (turn === 1 && mulligans && !replay) say(mulligans === 1 ? 'Free mulligan' : `${mulligans} mulligans, ${hand.length} cards`);
      log?.push({ turn, events });
      now = turn;
      const dredge = buries && turn > 1 && grave.length < 9 ? grave.find((c) => c.dredge) : undefined;
      if (dredge) { grave.splice(grave.indexOf(dredge), 1); mill(dredge.dredge!); hand.push(dredge); say(`Dredge: ${front(dredge)}`); event('leave', [dredge]); } else { const n = hand.length; drawCard(); dealt = turn > 1 && hand.length > n ? hand[hand.length - 1] : undefined; }
      // Bruchteile sammeln sich: Eine Rate von 0,5 bringt jeden zweiten Zug eine Karte.
      const due = dripped + Math.max(0, engines);
      dripped = due % 1;
      for (let i = 0; i < Math.min(3, Math.floor(due)); i++) extraCard();

      for (const c of bodies) if (c.tithe === 2 && lands > 0) { lands--; sources--; scrap++; offered('Land Soil'); }
      cracked = saved = 0;
      for (const k of [...crowns]) {
        const [kind, n, price] = k.card.wins!;
        k.n++;
        if (kind === 'Treasure' || kind === 'copy') saved = purse >= n / 2 ? purse : 0;
        // Ein Teil der Lebenspunkte geht unterwegs durch Angriffe der Gegner verloren.
        const has = kind === 'life' ? life - 8 : kind === 'hand' ? hand.length : kind === 'tick' ? k.n : kind === 'copy' ? Math.max(k.n, purse) : kind === 'Treasure' ? purse : kind === 'empty' ? 0 : tally(kind);
        if (!price && (kind === 'empty' ? next >= order.length : has >= n) && claims('card', [], [k.card])) { won = turn; say(`${front(k.card)} wins the game`); break; }
      }
      if (won) return false;
      mana = sources + purse - saved + bloomers.reduce((x, c) => x + blooms(c), 0);
      treasure = purse;
      if (pantry) mana += foods;
      purse = 0;
      // Mystic Remora: Der Upkeep wird jede Runde teurer, irgendwann lohnt er sich nicht mehr.
      for (const [c, n] of aging) {
        if (!board.has(c.id)) { aging.delete(c); continue; }
        const due = (n + 1) * c.ages!;
        if (due <= mana && due <= Math.max(1, sources / 3)) { mana -= due; aging.set(c, n + 1); continue; }
        aging.delete(c); board.delete(c.id); leave(c); relics.push(c); say(`Lets ${front(c)} go`);
      }
      lent = 0;
      relend();
      for (const c of helpers) {
        if (c.wake !== undefined) mana += Math.max(0, bestDork() - c.wake);
        if (c.twin) { mana += dorkMana(c.twin); power += count(c.twin, false); }
      }
      slots = diggers.flatMap((c) => c.unbury!);
      skips = toppers.filter((c) => board.has(c.id) && c.topcast![0] === 'Artifact|Colorless').length;
      for (const s of [...sagas]) chapter(s);
      for (const t of trigs) if (t.fee && t.on === 'turn' && (!t.raise || (picks(t.raise, turn).length && !(t.brief && hand.some((x) => /Creature/.test(x.type) && (x.power ?? 0) >= 4 && cost(x) <= mana)))) && (t.phase ? mana >= t.fee && power >= 8 : mana - t.fee >= 2)) { mana -= t.fee; paid.add(t); }
      // Was in den Zügen der Gegner enttappt, bezahlt dort Karten mit Flash.
      if (wakers.length && !replay) {
        const all = wakeful('Land');
        const pool = all ? sources * rivals : (wakeful('Artifact') ? rocks * rivals : 0) + (wakeful('Creature') ? dorkMana() * rivals : 0) + (wakers.some((c) => c.wakes === 'Land') ? lands : 0);
        const x = Math.min(pool, hand.reduce((s, c) => (!c.land && !c.counter && (flashy || c.flash || /Instant/.test(c.type)) && worthy.has(c) ? s + cost(c) : s), 0));
        if (x > 0) { mana += x; say(`Untaps on other turns: +${Math.round(x)} mana`); }
      }
      if (table) {
        // Eigenen Stax, der alle trifft, umgeht, wer ihn im Endstep vorher tappt (Urza) oder in fremden Zügen enttappt (Seedborn Muse).
        let mine = chained.length ? chained.filter((c) => c.lock?.both && board.has(c.id)) : chained;
        if (mine.length) {
          const idle = mine.filter((c) => c.lock!.idle);
          if (idle.length && stillers.some((id) => board.has(id))) { mine = mine.filter((c) => !c.lock!.idle); say(`Taps ${idle.map(front).join(' and ')} in the end step before this turn`); }
          if (wakers.some((c) => c.wakes === 'all' || c.wakes === 'Land')) mine = mine.filter((c) => !chokes(c));
        }
        lock = table.locks(mine); tied = Object.keys(lock).length > 0; taxed = Boolean(lock.tax || lock.toll || lock.creep || lock.floor);
        haste = hasty && !lock.dazed;
        const whole = mana;
        if (lock.rocks) mana -= rockMana();
        if (lock.dorks) mana -= dorkMana();
        if (lock.lands !== undefined) mana -= Math.max(0, lands - lock.lands);
        if (lock.rest !== undefined) mana = Math.min(mana, treasure + lock.rest);
        mana = Math.max(treasure, Math.round(mana * (1 - (lock.mana ?? 0)) * (lock.moon ? 1 - 0.5 * fancy : 1)));
        funds = mana;
        weary = lock.wake === undefined ? 0 : Math.max(0, Math.min(weary, team()) - lock.wake);
        if (!tied) grip = 0;
        else {
          const more = hand.some((c) => c.land) ? 1 : 0, wish = usable(whole + more, true);
          if (wish) grip = Math.max(0, 1 - usable(mana + more, false) / wish);
        }
      }
      drops = 1 + acres;
      /** Spielt ein Land: von der Bibliothek, aus der Hand oder aus dem Graveyard. */
      const playLand = (): boolean => {
        const held = hand.filter((c) => c.land), frail = fragile ? [...board].map((id) => cardById.get(id)!).filter((c) => c?.brittle) : [];
        // Neben City of Traitors lohnt sich ein einzelnes weiteres Land nur, wenn eine Farbe fehlt.
        if (frail.length && held.length < 2 && !short) return false;
        if (held.length > 1) {
          const gaps = short ? missing().filter(([, n]) => n > 0).map(([h]) => h) : [];
          const value = (l: Card) => (l.fetch ? Math.min(2, gaps.length) : gaps.filter((h) => l.makes?.includes(h)).length) + (l.ramp ?? 0) * 1.5 - (l.tapped ?? 0) * 0.4 - (l.brittle ? 3 : 0);
          held.sort((a, b) => value(b) - value(a));
        }
        const top = tops && next < Math.min(order.length, depth) && order[next].land ? order[next] : undefined;
        const l = top ?? held[0];
        if (!l) {
          if (!regrow || !scrap) return false;
          say('Land from the graveyard');
          mana++; unearth();
          return true;
        }
        if (top) { next++; gained++; } else take(l);
        board.add(l.id);
        landTypes.push(l.type);
        say(`Land: ${front(l)}`);
        // Ihr Mana ist für diesen Zug schon da.
        for (const c of frail) { board.delete(c.id); lands--; scrap++; sources -= 1 + (c.ramp ?? 0); say(`Sacrifices ${front(c)}`); }
        const made = 1 + (l.bloom ? 0 : l.ramp ?? 0);
        if (l.bloom) bloomers.push(l);
        if (l.wake !== undefined) helpers.push(l);
        sources += made;
        if (l.fetch) mend(1, l.tapped !== 1); else tint(l.makes);
        if (l.rainbow) short = false;
        if (rand() >= (l.tapped ?? 0)) mana += made;
        if (l.stax) stax += STAX_POINTS[l.stax];
        landed(l.type);
        if (l.saga) sagas.push({ card: l, at: 1 });
        for (const t of l.trig ?? []) if (t.on === 'land' || (t.on === 'turn' && t.min)) { trigs.push(t); source.set(t, l); }
        if (l.fetch) { landed(); lands--; scrap++; fetches++; offered('Land Soil'); }
        return true;
      };
      const playLands = () => { while (drops > 0 && busy < 100 && playLand()) drops--; };
      playLands();
      if (drops > acres && !hand.some((c) => c.land)) { const c = hand.find((x) => x.cycle?.[1] === 'Land' && x.cycle[0] <= mana); if (c) { cycled(c); playLands(); } }
      for (const c of bodies) if (c.spend) for (let i = 0; i < 4 && treasure >= c.spend[0] && mana >= c.spend[0]; i++) {
        treasure -= c.spend[0]; mana -= c.spend[0];
        say(`Sacrifice ${c.spend[0]} Treasures`);
        resolve({ on: 'now', of: '', seek: [c.spend[1], 99] });
      }
      // Ohne echtes Land dient eine Karte mit Land auf der Rückseite.
      if (drops > acres) { const back = hand.filter((c) => c.orLand).sort((a, b) => worth(a, turn) - worth(b, turn))[0]; if (back) { drops--; take(back); sources++; tint(back.ci[0]); if (/Instant|Sorcery/.test(back.type) === false && rand() < 0.5) mana++; say(`Land: back of ${front(back)}`); landed(); } }

      const enter = (c: Card, commander = false) => {
        if (table) {
          if (c.lift) { if (/Instant|Sorcery/.test(c.type)) lifting = Math.max(lifting, c.lift); else lifted = Math.max(lifted, c.lift); }
          if (c.airy) airy = Math.max(airy, c.airy);
          // Manches trifft sofort, anderes erst später und gegen Mana, siehe strikes.ts.
          if (c.removal || c.kill) { const when = c.kill?.[0] ?? 0; if (when === 0 || when === 4) table.removal(c); if (when && when < 5) killers.push(c); }
          if (c.sweep && !/Instant|Sorcery/.test(c.type) && c.kill?.[0] !== 6 && table.sweeps(c) > 0) table.sweep(c);
        }
        if (!/Instant|Sorcery/.test(c.type)) board.add(c.id);
        if (c.rainbow || c.lends) short = false;
        if (c.makes && !/Instant|Sorcery/.test(c.type)) { if (!c.flow) tint(c.makes, Math.max(1, c.ramp ?? 1)); } else if (c.ramp && !c.flow && !/Artifact/.test(c.type)) mend(c.lays ?? c.ramp);
        if (c.ramp && !c.ripens && !c.flow) { sources += c.ramp; if (!c.lays && !/Sorcery/.test(c.type) && (!/Creature/.test(c.type) || haste || quick || c.swift)) mana += c.ramp; }
        if (c.maker) makers++;
        if (c.hoard) hoards++;
        if (c.baker) bakers++;
        if (c.pantry) { pantry = true; mana += foods; }
        if (c.quest) quests.push({ left: c.quest[0], up: c.quest[1] });
        if (c.awaken) { const n = Math.max(0, tally('Artifact') - count('Artifact', true)) * c.awaken; power += n; surplus += n; }
        if (c.stash) craft('gold', c.stash);
        if (c.spare) earn(c.spare);
        if (c.nuke) nuke = c.nuke;
        if (c.doubleX === 1) doubleX = true; else if (c.doubleX) spirals++;
        if (c.rewind) mana += Math.min(c.rewind, lands);
        if (c.grants) granters.push(c);
        if (c.myriad === 2) legion = true;
        if (c.encore) encores += c.encore;
        if (c.ninjas) stealth = Math.min(stealth, c.ninjas);
        if (c.wakes) wakers.push(c);
        if (c.relight) relighters.push(c);
        if (c.ascends) { ascenders.push(c); marks1.set(c, 0); }
        if (c.divine) divine = Math.max(divine, c.divine);
        if (c.onslaught) twin = true;
        if (c.flash === 2) flashy = true;
        if (/Artifact/.test(c.type)) rocks += dork(c);
        if (c.strip) strip(taken(c.strip));
        if (c.venom) poison(doses(c.venom));
        if (c.proliferate) spread(c.proliferate);
        if (c.acres) { drops += c.acres; if (!/Instant|Sorcery/.test(c.type)) acres += c.acres; }
        if (c.tops && !c.hitch) tops++;
        if (c.hitch) loose.push(c);
        if (c.fan) fans++;
        if (c.refund) refunds++;
        if (c.regrow) regrow++;
        if (c.chatter) chatters++;
        if (c.forges) forges++;
        if (c.broods) brood = c.broods;
        if (c.blitz) blitzers++;
        if (c.affin) affinity++;
        if (c.stirs) stirrers.push(c);
        if (c.storms) storms = c.storms;
        if (c.casualty) casualties++;
        if (c.feast) feasts++;
        if (c.staff) staffs++;
        if (c.prolific) prolific++;
        if (c.keeps) keepers++;
        if (c.mimic) {
          const best = imitated(c);
          if (best) { say(`${front(c)} copies ${front(best)}`); place(stormCopy(best)); }
          // Ab Turn 3 liegt fast immer ein Manastein eines Gegners.
          else if (c.mimic.includes('Artifact')) { sources++; say(`${front(c)} copies an opponent's mana rock`); }
        }
        if (c.eases) eased.push(c.eases);
        if (eased.length) ease();
        if (c.evokes) evoking = c.evokes;
        if (c.unbury) { diggers.push(c); slots.push(...c.unbury); }
        if (c.recast) { recasting = true; for (const x of used.splice(0)) hand.push(echoed(x)); }
        if (c.echo) echoes.push(c);
        if (c.blink) blinkers.push(c); // greift nie wirklich an
        else if (c.clone) fresh += digger ? 0 : strongest;
        else if (/Creature/.test(c.type)) { fresh += size(c) - Math.max(0, c.marks ?? 0); strongest = Math.max(strongest, size(c)); }
        else if (c.power) { fresh += c.power; strongest = Math.max(strongest, c.power); }
        lawful(c, 1);
        if (c.horde) hordes++;
        if (c.routs) routers++;
        if (c.rout) rout(c.rout, 1);
        if (c.harvest) {
          const n = tokens + freshTokens, m = Math.max(0, power + fresh - [...bodies, ...freshBodies].reduce((x, b) => x + size(b), 0));
          for (const k of [kinOld, kinFresh].flatMap((x) => Object.entries(x))) born(k[0], k[1]);
          freshTokens += n; fresh += m; entered('', n, 1, true);
        }
        if (c.piles) { pileTimes = Math.min(8, pileTimes * c.piles[0]); morePiles += c.piles[1]; }
        if (c.marks) {
          const base = c.marks < 0 ? grave.length : c.marks, all = piled(base);
          fresh += all; marked += all;
          if (all > Math.max(0, c.marks)) counters.set(c, all - Math.max(0, c.marks));
          pinned(1, c);
        }
        if (c.wave) for (let i = 0; i < c.wave && next < order.length; i++) {
          const x = order[next++];
          if (x.land) { sources++; tint(x.makes); landed(x.type); } else if (!/Instant|Sorcery/.test(x.type) && x.mv <= c.wave) { gained++; say(`Reveals ${front(x)}`); enter(x); }
        }
        if (c.mill) mill(c.mill);
        if (c.tithe === 1) { scrap++; offered('Land Soil'); }
        if (c.raze) razers.push(c);
        if (c.wins?.[0] === 'again') {
          if (approached && !won) { if (claims('card', [c], [])) won = turn; else return; say(`${front(c)} wins the game`); }
          else { approached = true; order.splice(Math.min(next + 6, order.length), 0, c); }
        } else if (c.wins) crowns.push({ card: c, n: 0 });
        if (c.revive !== undefined) {
          const found = [...relics, ...grave].filter(revives(c));
          say(`Returns ${found.map(front).join(', ')}`);
          if (found.length) event('leave', found);
          for (const x of found) { const pool = relics.includes(x) ? relics : grave; pool.splice(pool.indexOf(x), 1); }
          via('grave', () => found.forEach((x) => place(x)));
        }
        if (c.relands === 1) {
          // Zurückgeholte Fetchlands gehen gleich wieder in den Graveyard.
          const n = scrap;
          say(`${n} lands return`);
          scrap = fetches; sources += n; lands -= fetches; mend(Math.min(5, n));
          for (let i = n + fetches; i > 0; i--) landed();
        }
        if (c.relands === 2) { const n = lands; lands = 0; scrap += n; say(`Swaps ${n} lands`); for (let i = 0; i < n; i++) landed(); }
        if (c.bleed === 'fill') bled.push(c); else if (c.bleed) pay(c.bleed);
        if (c.smelt) smelt = Math.max(smelt, c.smelt);
        if (c.probe && !probers.includes(c)) probers.push(c);
        if (c.clamp) clamps.push(c);
        if (c.brims) brims++;
        if (c.fling && !flingers.includes(c)) flingers.push(c);
        if (c.topcast && !c.hitch) toppers.push(c);
        if (c.lion) lions.push(c);
        if (c.outlet) { outlets++; if (typeof c.outlet === 'number') sacMana = Math.max(sacMana, c.outlet); if (c.outlet === 'mill') sacMill = true; if (c.outlet === 'draw') sacDraw = true; }
        if (c.rally) fresh += c.rally * freshBodies.length;
        if (c.again) again++;
        if (c.grow) grow += c.grow;
        if (c.flips === undefined) for (const t of c.trig ?? []) if (!idles(t) && !(t.zone && zoned.has(c))) { trigs.push(t); source.set(t, c); if (t.on === 'draw') watched = true; }
        if (c.flips === undefined) for (const [price, tap, e] of c.sinks ?? []) sinks.push({ card: c, price, tap, e });
        if (c.sale) { sale = c.sale; saleAge = 0; }
        if (c.prism) prisms.push(c);
        if (c.flat) flat = c.flat;
        if (c.gratis) gifts.push(c.gratis);
        if (c.plague) plague = true;
        if (c.banner) anthem += count(taste.tribe, true);
        if (c.lush === 2) healTwice *= 2; else if (c.lush) healMore++;
        if (c.star) restar();
        if (c.now) { const t: Trigger = { on: 'now', of: '', ...c.now }; source.set(t, c); resolve(t); }
        // Brainstorm: die zwei schwächsten Karten kommen zurück auf die Bibliothek.
        for (let i = 0; i < (c.stow ?? 0); i++) { const x = least2(); if (x) { take(x); order.splice(next, 0, x); gained--; } }
        if (c.ages) aging.set(c, 0);
        if (c.shift !== undefined) shifty.set(c, turn);
        if (c.burn && !c.now?.hit) burn(...c.burn);
        anthem += lordly(c);
        // Frische Manakreaturen dürfen ab jetzt sofort tappen.
        if ((c.haste || c.quick) && !haste && !quick) mana += freshBodies.reduce((x, b) => x + dork(b), 0);
        if (c.haste) { hasty = true; haste = !lock.dazed; }
        if (c.quick) quick = true;
        if (c.twice) { times *= 3 - strikes; strikes = 2; }
        if (c.amp) { amp = Math.min(9, amp * c.amp[0]); if (c.amp[1]) ampFight = Math.min(9, ampFight * c.amp[0]); }
        if (c.plus) { plus += c.plus[0]; if (c.plus[1]) plusFight += c.plus[0]; }
        if (c.loot) { raider = c; raid(c.loot); }
        else if (raider && (c.clone || c.flicker)) raid(raider.loot!);
        if (c.least) least = Math.max(least, c.least);
        if (c.doubles) doublers++;
        if (c.doubleTokens) tokenTimes = Math.min(4, tokenTimes * 2);
        if (c.cheaper && !zoned.has(c)) reducers.push(c);
        if (c.arms) arms = true;
        if (c.alone) { exalt += c.alone[0]; if (c.alone[1]) soloTwice = true; }
        if (c.gear) { if (c.gear.auto && c.gear.equip === undefined) gears.push(c); else if (carrier() && (c.gear.equip === undefined || c.gear.auto)) wear(c); else if (c.gear.equip !== undefined) idle.push(c); }
        if (c.lends || c.wake !== undefined || c.twin || c.pump || c.even || c.surge || c.crew || c.taps) helpers.push(c);
        if (c.untaps) mana += dorkMana() + lent;
        if (c.flock) { const n = count(c.flock, true) * tokenTimes; freshTokens += n; fresh += (n - 1) * (c.power ?? 1); born(c.kin, n); entered(c.kin ?? '', n, 1, true); }
        if (c.sprout) {
          const n = (c.sprout[0] === 'Land' ? lands : tally(c.sprout[0])) * tokenTimes;
          freshTokens += n; fresh += n * c.sprout[1]; born(c.kin, n); entered(c.kin ?? '', n, 1, true);
        }
        if (c.bloom && c.ramp) { bloomers.push(c); if (!c.ripens) if (haste || quick || !/Creature/.test(c.type)) mana += blooms(c); }
        if (c.overrun) overrun = c.overrun < 0 ? -1 : Math.max(overrun, c.overrun);
        if (c.bodies && !c.flock && !/Creature/.test(c.type)) hefty(c.bodies * tokenTimes, (c.power ?? 0) * tokenTimes);
        if (c.bodies && !c.flock) { born(c.kin, c.bodies * tokenTimes); freshTokens += c.bodies * tokenTimes; fresh += tokenTimes > 1 ? (c.power ?? 0) * (tokenTimes - 1) : 0; if (divine) fresh += Math.max(0, divine * c.bodies - (/Creature/.test(c.type) ? c.bodies : c.power ?? 0)) * tokenTimes; entered(c.kin ?? '', c.bodies * tokenTimes, divine || 1, true); }
        for (let i = 0; i < (c.lays ?? 0); i++) landed();
        if (/Creature/.test(c.type)) entered(c.type, 1, c.power, false, c);
        else if (!/Instant|Sorcery/.test(c.type)) arrive(c.type, 1, false, c);
        const from: Raise | undefined = c.raise ?? (c.cheat ? [1, 99, 99] : undefined);
        if (from && picks(from, turn).some((x) => !c.cheat || x.mv > c.mv)) raise(from, turn);
        else if (c.cheat) {
          const big = hand.filter((x) => /Creature/.test(x.type)).sort((a, b) => (b.power ?? 0) + b.mv - (a.power ?? 0) - a.mv)[0];
          if (big && big.mv > c.mv) { take(big); say(`${front(c)} brings back ${front(big)}`); enter(big); }
        }
        if (c.stax) stax += STAX_POINTS[c.stax] * (commander ? 1.5 : 1);
        if (c.draw && !drawsElsewhere(c)) {
          if (drawsAlone(c)) engines += c.drip ?? 1;
          else for (let i = 0; i < Math.round(c.draw * 2); i++) extraCard();
        }
        if (c.wheel) { toss(hand.length); for (let i = 0; i < c.wheel; i++) extraCard(); }
        if (c.toss) toss(c.toss);
        if (/Creature/.test(c.type) && !c.blink) {
          // Mit eigener Haste greift sie sofort an.
          const swift = c.swift && !lock.dazed;
          if (swift && !c.clone) { bodies.push(c); power += size(c); fresh -= size(c); } else freshBodies.push(c);
          if (c.double) { if (swift) power += size(c); else fresh += size(c); }
        }
        // Miirym und Co.: eine Token-Kopie jeder passenden Kreatur.
        if (/Creature/.test(c.type) && !c.clone) for (const by of mirrors) {
          const [type, price, brief] = by.mirror!;
          if (by === c || mana < price || !c.type.includes(type === 'tribe' ? taste.tribe : type)) continue;
          mana -= price;
          duplicate(c, 1, brief);
        }
        if (c.mirror && !zoned.has(c)) mirrors.push(c);
        if (c.saga) { const s = { card: c, at: 0 }; sagas.push(s); chapter(s); }
        if (c.walk || (table && c.kill?.[0] === 6)) { const w = { card: c, loyal: c.walk?.[0] ?? 4 }; walkers.push(w); activate(w); }
        relend();
        if (c.swell !== undefined) swell = c.swell;
        else if ((c.finisher ?? 0) >= 0.7 && !c.overrun && !c.onslaught && !c.twice && !c.trig?.some((t) => t.phase || t.hulk) && !c.anthem && !c.pump && !c.quest) boost = true;
        if (c.freebie !== undefined) freebie = c.freebie;
        if (c.flicker === 2) flickers++;
        if (c.dig) digger = c;
        // Klone kopieren die grabende Kreatur, Blinken lässt sie neu eintreten.
        if (c.clone || c.flicker) gone = Math.max(gone, 0.3);
        if (digger && (c.dig || c.clone || c.flicker)) chain(digger);
      };
      place = enter;
      /** Removal von Permanents. Was Mana kostet, kommt am Ende aus dem Rest. */
      const snipe = (paid: boolean) => {
        killers = killers.filter((c) => board.has(c.id));
        for (const c of [...killers]) {
          const [when, , price] = c.kill!;
          if (price > 0 !== paid || price > mana || sniped.has(c) || (/Creature/.test(c.type) && freshBodies.includes(c))) continue;
          // Was erst passieren muss, passiert nicht in jedem Zug.
          if (when === 2 && rand() < 0.5) continue;
          const x = table!.prey(c);
          if (x < (when === 3 ? 7 + price + worth(c, turn) * 0.5 : 3 + price)) continue;
          sniped.add(c); mana -= price;
          table!.removal(c);
          if (when === 3) { if (bodies.includes(c)) sacrifice(c); else { board.delete(c.id); leave(c); relics.push(c); } }
        }
      };
      const sniped = new Set<Card>();
      if (table) snipe(false);
      // Upkeep: Was in diesem Zug erst kommt, wartet bis zum nächsten.
      for (const t of [...trigs]) if (dawns(t) && trigs.includes(t)) resolve(t);
      for (const w of [...walkers]) activate(w);
      const bleeds = () => trigs.some((t) => t.on === 'dies' && t.hit);
      /** Vor einer Massen-Reanimation: Kreaturen opfern, die gleich zurückkommen. */
      const refill = (r: Raise) => {
        if (!outlets || r[0] < 3 || !(bleeds() || sacMill || sacDraw)) return;
        let left = r[1] - picks(r, turn).reduce((x, c) => x + (c.power ?? 0), 0);
        const fodder = [...freshBodies, ...bodies].filter((c) => c !== pile && !c.outlet && !c.again && c.mv <= r[2] && !c.trig?.some((t) => t.on === 'dies'))
          .sort((a, b) => (a.power ?? 0) - (b.power ?? 0)).slice(pile ? 0 : 1);
        const gone = fodder.filter((c) => (c.power ?? 0) <= left && ((left -= r[1] < 99 ? c.power ?? 0 : 0), true));
        if (gone.length) say(`Sacrifice: ${gone.map(front).join(', ')}`);
        gone.forEach(sacrifice);
      };
      const mutated = (r: Raise) => { refill(r); raise(r, turn); };
      /** Lohnt sich eine Massen-Reanimation jetzt? */
      const ripe = (r: Raise) => picks(r, turn).length + (outlets && bleeds() ? (bodies.length + freshBodies.length) / 2 : 0) +
        // Altar of Dementia füllt den Graveyard vorher mit den eigenen Kreaturen.
        (sacMill ? 0.3 * Math.min(r[1], [...bodies, ...freshBodies].reduce((x, c) => x + (c === pile ? 0 : c.power ?? 0), 0)) : 0) >= (r[0] < 3 ? 1 : 2) &&
        // Liegt eine viel stärkere Karte auf der Hand, kommt die zuerst.
        (r[0] < 3 || revival(r) + (outlets && bleeds() ? 2 * (bodies.length + freshBodies.length) : 0) >= 2 * Math.max(0, ...hand.filter((c) => !c.land && !c.counter && !(c.removal && !c.power) && cost(c) <= mana && payable(c)).map((c) => worth(c, turn))));
      /** Was eine Massen-Reanimation bringt, der Commander selbst zählt 6. */
      const revival = (r: Raise) => picks(r, turn).reduce((x, c) => x + Math.min(10, worth(c, turn)), 6);
      /** Legt eine Kreatur aus den obersten Karten ins Spiel. Klone setzen die Kette fort. */
      const dig = (source: Card) => {
        for (let i = 0; i <= doublers; i++) {
          const [n, max, tribe, most = 1] = source.dig!;
          const top = order.slice(next, Math.min(next + n, order.length));
          next += top.length;
          const value = (c: Card) => (need.has(c.id) && !board.has(c.id) ? 100 : 0) + (c.clone || c.dig || c.flicker ? 20 : 0) + (c.doubles ? 15 : 0) + worth(c, turn);
          const hit = top.filter((c) => /Creature/.test(c.type) && c.mv <= max && c.type.includes(tribe)).sort((a, b) => value(b) - value(a)).slice(0, most);
          for (const c of hit) { gained++; found.push(front(c)); enter(c); }
        }
      };
      /** Gratis-Zauber: deckt auf, bis ein billigerer passender Zauber kommt. */
      const bonus = (c: Card) => {
        if (freebie === undefined || !c.type.includes(freebie)) return;
        while (next < order.length) {
          const x = order[next++];
          if (x.land || x.mv >= c.mv || !x.type.includes(freebie)) continue;
          gained++;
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
        say(`${front(source)} ${found.length ? `puts ${found.join(', ')} onto the battlefield` : 'finds nothing'}`);
      };
      if (digger) for (let i = 0; i < flickers; i++) chain(digger);

      for (const [c] of sleepers.filter(([, at]) => at <= turn)) {
        sleepers.splice(sleepers.findIndex(([x]) => x === c), 1);
        say(`Suspend ends: ${front(c)}`);
        via('exile', () => { casted(c, true); enter(c); });
        if (c.burst) earn(c.burst);
      }

      /** Verhindert eine fremde Stax-Karte diese Combo gerade? */
      const sealed = (co: (typeof combos)[number]): boolean => {
        const cards = co.ids.map((id) => cardById.get(id)!), left = cards.filter((c) => !board.has(c.id));
        return Boolean((lock.once && (co.breach || left.length + co.needs.filter((n) => !n.some((c) => board.has(c.id))).length + storming > 1)) || (lock.even && left.some((c) => c.mv % 2 === 0)) || (lock.zone && left.some((c) => cmdIds.has(c.id))) || (lock.tomb && co.breach) ||
          (lock.rocks && cards.some((c) => /Artifact/.test(c.type) && !/Creature/.test(c.type))) || (lock.dorks && cards.some((c) => /Creature/.test(c.type) && (c.ramp || c.sinks || c.untaps))));
      };
      /** Combo am Tisch: Manche gewinnen erst nächsten Zug, und die anderen dürfen antworten. */
      const goesOff = (co: (typeof combos)[number]): boolean => {
        const cards = co.ids.map((id) => cardById.get(id)!), cast = cards.filter((c) => !board.has(c.id));
        const put = (c: Card) => { const boss = waiting.includes(c); if (boss) waiting.splice(waiting.indexOf(c), 1); else take(c); mana -= cost(c); return boss; };
        if (co.slow && !armed.has(co)) {
          armed.add(co); foiled.add(co);
          for (const c of cast) if (!/Instant|Sorcery/.test(c.type)) { const boss = put(c); say(`Cast ${front(c)}`); if (passes(c)) enter(c, boss); else if (boss) { waiting.push(c); levy.set(c, (levy.get(c) ?? 0) + 2); } }
          say(`Combo ready for next turn: ${co.names.join(' + ')}`);
          return false;
        }
        if (claims('combo', cast, cards.filter((c) => board.has(c.id)))) return true;
        // Der Versuch kostet die erste gespielte Karte, der Rest bleibt auf der Hand.
        foiled.add(co);
        const c = cast[0];
        if (c) { if (put(c)) { waiting.push(c); levy.set(c, (levy.get(c) ?? 0) + 2); } else if (/Creature/.test(c.type)) grave.push(c); }
        return false;
      };
      /** Antworten aus der Hand: Boardwipe, wenn die anderen viel mehr verlieren, und Removal auf die größte Bedrohung. Was es mindestens bringen muss, steht in `least`. */
      const answer = (least: number) => {
        for (let i = 0; i < 4; i++) {
          let best: Card | undefined, most = 0, price = 0;
          for (const c of hand) if ((c.sweep || aims(c)) && /Instant|Sorcery/.test(c.type) && !c.suspend) {
            const pay = c.sweep && c.sweep[0] !== c.mv ? c.sweep[0] : gratis(c) ? 0 : cost(c);
            if (pay > mana || !payable(c)) continue;
            const x = c.sweep ? table!.sweeps(c) - least - 6 : table!.prey(c) - least;
            if (x > pay && x - pay > most) { best = c; most = x - pay; price = pay; }
          }
          if (!best) return;
          take(best); mana -= price;
          say(`Cast ${front(best)}`); casted(best);
          if (!passes(best)) continue;
          if (best.sweep) table!.sweep(best);
          enter(best);
        }
      };
      /** Was die Combo jetzt noch kostet: fehlende Teile, Mana zum Starten und Anlegen. */
      const priced = (co: (typeof combos)[number]) => co.ids.reduce((s, id) => s + (board.has(id) ? 0 : cost(cardById.get(id)!)), co.mana) - [...hitched].reduce((s, c) => s + (co.ids.includes(c.id) ? c.hitch! : 0), 0);
      if (table) {
        // Liegt oder steckt die ganze Combo bereit, geht das Mana dorthin.
        const loaded = combos.some((co) => !co.needs.length && co.ids.every((id) => board.has(id) || waiting.some((c) => c.id === id) || hand.some((c) => c.id === id)) && priced(co) <= mana);
        if (!loaded) answer(9);
        // Mana für den billigsten Counter bleibt offen, wenn genug da ist oder jemand kurz vor dem Sieg steht.
        const price = Math.min(...hand.filter((c) => c.counter && payable(c)).map((c) => (gratis(c) ? 0 : cost(c))));
        if (!loaded && price <= mana && (mana - price >= 3 || (table.danger() && turn > 2))) { hold = price; mana -= price; }
      }
      const luck = combos.length ? rand() : 1;
      /** Hauptphase. `post`: die zweite, nach dem Angriff. */
      const main = (post: boolean) => { for (let step = 0; step < 14; step++) {
        origin = 'hand';
        if (drops > 0) playLands();
        if (!hasty && grave.some((c) => c.haunts)) { hasty = true; haste = !lock.dazed; say('Haste from the graveyard'); }
        // Reicht der Angriff schon, bleibt das Mana für Pump-Fähigkeiten und die Kreaturen ungetappt.
        if (helpers.length && damage + strike(mana) >= goal) break;
        const top = fromTop();
        const dug = slots.length ? [...relics, ...grave].filter((c) => slot(c) >= 0) : [];
        const reach = (id: string) => board.has(id) || hand.some((c) => c.id === id) || waiting.some((c) => c.id === id) || dug.some((c) => c.id === id);
        /** Underworld Breach spielt Combo-Teile aus dem Graveyard, jede Karte exiliert dafür drei andere. */
        const buried = scribes ? [...scrolls, ...relics, ...grave].filter((c) => !fades(c)) : [];
        const spade = (co: (typeof combos)[number], id: string) => co.breach && !reach(id) && buried.length + scrap > 3 && buried.some((c) => c.id === id);
        const reserve = meltable();
        /** Einmaliges Mana auf der Hand: Lotus Petal zahlt Dark Ritual. */
        const fuel = () => (lock.once ? [] : hand).filter((c) => c.burst && !c.suspend && !c.filth).sort((a, b) => (a.exile ? 0 : a.mv) - (b.exile ? 0 : b.mv));
        const burst = fuel().reduce((s, c) => s + ((c.exile ? 0 : c.mv) <= mana + s ? c.burst! : 0), 0);
        /** Rain of Filth: Alle Länder geben noch ein Mana und sind dann weg. Das lohnt sich nur, wenn es gleich gewinnt. */
        const sludge = lock.once ? undefined : hand.find((c) => c.filth && cost(c) <= mana + burst && payable(c));
        const dregs = sludge ? Math.max(0, lands - cost(sludge)) : 0;
        const drain = () => {
          take(sludge!); mana += dregs; say(`Cast ${front(sludge!)}, sacrificing ${lands} lands`);
          for (const id of [...board]) { const c = cardById.get(id); if (c?.land) { board.delete(id); sources -= c.bloom ? 0 : c.ramp ?? 0; } }
          sources -= lands; scrap += lands; lands = 0; casted(sludge!);
        };
        const ignite = (price: number) => {
          for (const b of fuel()) {
            if (mana >= price) return;
            if ((b.exile ? 0 : b.mv) > mana) continue;
            take(b); mana += b.burst!; say(`${b.exile ? 'Exiles' : 'Cast'} ${front(b)}`);
            if (!b.exile) { casted(b); if (scribes && scribbled(b)) scrolls.push(b); if ((b.draw ?? 0) >= 1) for (let i = Math.round(b.draw! * 2); i > 0; i--) extraCard(); }
          }
        };

        /** Combos, denen höchstens zwei Teile fehlen: alle Teile und die fehlenden. */
        const near: { missing: number; ids: string[]; lack: string[]; price: number; breach?: unknown }[] = [];
        let bestMissing = 99, stopped = false, owed = 99;
        for (const co of combos) {
          // Fehlt ein Zusatzteil, gilt jede passende Karte als gesucht.
          const lacking = co.needs.filter((n) => !n.some((c) => reach(c.id)));
          const away = co.ids.filter((id) => (co.enters.has(id) && board.has(id) ? !hand.some((c) => c.id === id) : !reach(id)) && !spade(co, id)), missing = away.length + lacking.length;
          // Ein passendes Zusatzteil auf der Hand wird mit aufgehoben, das billigste.
          const spare = co.needs.flatMap((n) => { const got = n.some((c) => board.has(c.id)) ? [] : n.filter((c) => reach(c.id)); return got.length ? [got.reduce((a, b) => (cost(b) < cost(a) ? b : a)).id] : []; });
          if (missing <= 2) { const extra = lacking.flatMap((n) => n.map((c) => c.id)); near.push({ missing, ids: [...co.ids, ...extra, ...spare], lack: [...away, ...extra], breach: co.breach, price: priced(co) }); }
          bestMissing = Math.min(bestMissing, missing);
          if (missing || (table && (foiled.has(co) || (tied && sealed(co))))) continue;
          // Zusatzteile wie „eine Persist-Kreatur“ müssen wirklich da sein. Was nicht prüfbar ist, klappt in zwei von drei Zügen.
          const parts = co.needs.map((n) => n.filter((c) => reach(c.id)).reduce((low, c) => Math.min(low, board.has(c.id) ? 0 : payable(c) ? cost(c) : 99), 99));
          const pay = priced(co) + parts.reduce((s, x) => s + x, 0);
          const paid = co.ids.every((id) => board.has(id) || payable(cardById.get(id)!));
          if (paid && co.extra <= co.needs.length && !co.slow) owed = Math.min(owed, pay);
          if (pay <= mana + burst + reserve + (co.slow ? 0 : dregs) && paid && luck < 0.65 ** (co.extra - co.needs.length)) {
            if (pay > mana + burst + reserve) drain();
            if (table && !goesOff(co)) { stopped = true; break; }
            won = turn + (co.slow ? 1 : 0); byCombo = true; say(table ? 'Nobody stops it' : `Combo: ${co.names.join(' + ')}${co.slow ? ', wins next turn' : ''}`); break; }
        }
        if (won) break;
        if (stopped) continue;
        // Alle Combos, die gleich nah sind, teilen sich die Suche.
        const close = near.filter((x) => x.missing === bestMissing);
        need = new Set(close.flatMap((x) => x.ids));
        later = new Set(near.filter((x) => x.missing === bestMissing + 1).flatMap((x) => x.lack));
        // Combo-Teile, die nur einmal wirken, warten auf die anderen: Demonic Consultation, Thassa's Oracle.
        const held = new Set(turn < 12 ? near.flatMap((x) => x.ids).filter((id) => oneShot.has(id)) : []);
        // Was gleich gratis angreift, wird nicht für volles Mana gespielt.
        if (givers) for (const t of trigs) if (t.put && t.on === 'turn') {
          const from = source.get(t), big = from && (haste || !freshBodies.includes(from) || booted(from)) ? gift(t) : undefined;
          if (big) held.add(big.id);
        }
        /** Sucht das fehlende Combo-Teil, sonst die beste Karte, die der Text erlaubt. */
        const search = (tutor: Card) => {
          if (lock.seek) return;
          const [kinds, max, min, sure, field] = tutor.hunt ?? ['', 99, 0, 0];
          const suits = (c: Card) => c.mv <= max && c.mv >= min && (!kinds || kinds.split('|').some((g) => g.split('+').every((k) => (k[0] === '~' ? c.pips.includes(k[1]) : c.type.includes(k)))));
          const get = (at: number) => { const [c] = order.splice(at, 1); if (tutor.atop && !(field && sure)) {
            // Vampiric Tutor wirkt man im eigenen Upkeep: Die gesuchte Karte kommt statt der gezogenen.
            if (dealt && /Instant/.test(tutor.type) && hand.includes(dealt) && !need.has(dealt.id) && !dealt.land) { take(dealt); order.splice(next + Math.floor(rand() * (order.length - next + 1)), 0, dealt); dealt = undefined; hand.push(c); return; }
            order.splice(next, 0, c); stacked.add(c); say(`${front(c)} on top of the library`); } else if (field && sure && !c.land && !/Instant|Sorcery/.test(c.type)) { say(`Finds ${front(c)}`); via('put', () => enter(c)); } else hand.push(c); };
          const at = [...new Set(near.sort((a, b) => a.missing - b.missing || a.price - b.price).flatMap((x) => x.lack))].map((id) => order.indexOf(cardById.get(id)!, next)).find((i) => i >= next && suits(order[i]) && !stacked.has(order[i]));
          const chance = sure ? 1 : tutor.tutor!;
          const entomb = (n: number) => {
            for (let k = 0; k < n; k++) {
              let at = -1;
              for (let i = next; i < order.length; i++) if (/Creature/.test(order[i].type) && (at < 0 || worth(order[i], turn) > worth(order[at], turn))) at = i;
              if (at >= 0) { const [x] = order.splice(at, 1); grave.push(x); churn(); say(`Into the graveyard: ${front(x)}`); }
            }
          };
          if (tutor.bury! > 0) {
            // Entomb holt ein Combo-Teil nur, wenn der Graveyard es spielen kann.
            const i = close.filter((x) => x.breach).flatMap((x) => x.lack).map((id) => order.indexOf(cardById.get(id)!, next)).find((i) => i >= next);
            if (i !== undefined) { const [x] = order.splice(i, 1); say(`Into the graveyard: ${front(x)}`); if (/Creature/.test(x.type)) grave.push(x); else if (scribes && scribbled(x)) scrolls.push(x); else relics.push(x); } else entomb(tutor.bury!);
            return;
          }
          if (at !== undefined && rand() < chance) get(at);
          else if (rand() < chance) {
            // Ohne Combo-Teil die beste Karte holen, die nächsten Zug bezahlbar ist.
            let at = -1;
            for (let i = next; i < order.length; i++) if (!order[i].land && !order[i].tutor && !stacked.has(order[i]) && suits(order[i]) && ((field && sure) || order[i].mv <= sources + 2) && (at < 0 || worth(order[i], turn) > worth(order[at], turn))) at = i;
            if (at >= 0) get(at);
          }
          // Final Parting: dazu eine Karte in den Graveyard.
          if (tutor.bury && buries) entomb(1);
        };
        const ask = (tutor: Card) => { take(tutor); mana -= cost(tutor); if (!passes(tutor)) return; enter(tutor); say(`${tutor.probe || tutor.walk ? 'Cast' : 'Tutor:'} ${front(tutor)}`); if (!tutor.probe && !tutor.walk) search(tutor); };
        /** Razaketh, Captain Sisay, Fiend Artisan: suchen, was der Combo fehlt, sonst die beste Karte. `rest`: Nur noch übriges Mana. */
        const probe = (rest: boolean): boolean => {
          if (lock.seek) return false;
          for (const c of probers) {
            const [price, tap, feeds, field, kinds, max] = c.probe!, n = probed.get(c) ?? 0;
            if (!board.has(c.id) || price > mana || n >= (tap ? 1 : 3) || (tap && !awake(c)) || (c.outlet && life < 9)) continue;
            const left = mana - price, reachable = max < 0 ? left : max;
            const fits = (x: Card) => !x.land && x.mv <= reachable && !board.has(x.id) && (!field || !/Instant|Sorcery/.test(x.type)) && (!kinds || kinds.split('|').some((g) => g.split('+').every((k) => (k === '$' ? makesMana(x) : k[0] === '!' ? !x.type.includes(k.slice(1)) : x.type.includes(k)))));
            let at = bestMissing <= 2 ? close.flatMap((x) => x.lack).map((id) => order.indexOf(cardById.get(id)!, next)).find((i) => i >= next && fits(order[i])) ?? -1 : -1;
            const piece = at >= 0;
            if (!piece) for (let i = next; i < order.length; i++) { const x = order[i]; if (fits(x) && (field || (!x.probe && cost(x) <= (rest ? sources + 1 : left) && payable(x))) && (at < 0 || wanted(x) > wanted(order[at]))) at = i; }
            if (at < 0) continue;
            const x = order[at], gain = wanted(x) + (piece ? 20 : 0);
            // Was Mana kostet, muss besser sein als die Karten auf der Hand. Auf die Hand sucht man sonst erst mit dem Rest.
            if (!rest && price && !piece && feeds !== 2 && (!field || cast.some((y) => worthy.has(y) && wanted(y) >= gain))) continue;
            const fed = feeds === 1 || feeds === 4 ? fodder(c, field ? gain : gain * 0.6, feeds === 4 ? 'Artifact' : '') : undefined;
            // Abgeworfen wird die Kreatur mit dem kleinsten Wert, mit Reanimation die teuerste.
            const shed = feeds === 2 ? hand.filter((y) => /Creature/.test(y.type) && !need.has(y.id)).sort((a, b) => (buries ? b.mv - a.mv : wanted(a) - wanted(b)))[0] : undefined;
            if (((feeds === 1 || feeds === 4) && !fed) || (feeds === 2 && (!shed || gain < (buries ? 0.6 * wanted(shed) : wanted(shed) + 2)))) continue;
            if (shed) { take(shed); grave.push(shed); churn(); }
            probed.set(c, n + 1); mana -= price + (max < 0 ? x.mv : 0); order.splice(at, 1); gained++;
            say(`${front(c)} finds ${front(x)}${shed ? ` for ${front(shed)}` : ''}`);
            if (feeds === 1 && !price) life -= 2;
            if (fed) gobble(fed, feeds === 4 ? 'Artifact' : '');
            if (feeds === 3) { board.delete(c.id); leave(c); relics.push(c); offered('Artifact'); }
            if (field) via('put', () => enter(x)); else hand.push(x);
            return true;
          }
          return false;
        };
        // Sisay und Kinnan bringen Karten direkt ins Spiel. Liegt eine Combo bereit, geht das Mana in sie.
        if (!step && !post && bestMissing) sink(true);

        /** So groß kann X gerade werden. X-Zauber kommen zuletzt, mit dem ganzen übrigen Mana. */
        const room = (c: Card) => Math.min(40, Math.floor((mana - cost(c)) / c.x!.n));
        const twofoldX = (k: number) => {
          let n = k;
          if (doubleX) n *= 2;
          if (spirals && !spun) { spun = true; n *= 1 + spirals; }
          return Math.min(40, n);
        };
        const kills = (c: Card, k: number) => Boolean(c.x!.burn && burnt(c, k) >= goal - damage);
        /** Bezahlt eine Handkarte und gibt sie so zurück, wie sie mit diesem X wirkt. */
        const play = (c: Card): Card | null => {
          const k = c.x ? room(c) : 0;
          const dug = !hand.includes(c);
          lastX = k; take(c); mana -= cost(c) + k * (c.x?.n ?? 0);
          say(`Cast ${front(c)}${c === top ? ' from the library' : dug || second.has(c) ? ' from the graveyard' : ''}${c.x ? `, X = ${k}` : ''}`); casted(c);
          if (!passes(c)) return null;
          return c.x ? solid(c, twofoldX(k)) : c;
        };
        // Liegt die Combo bereit und fehlt nur Mana, bringt Final Fortune den nächsten Zug sofort, mit dem nächsten Land und den Ritualen von der Hand.
        const fate = doomed || encores || owed > sources + burst + (hand.some((c) => c.land) ? 1 : 0) ? undefined : hand.find((c) => c.fortune && cost(c) <= mana && payable(c) && !(tied && banned(c)));
        if (fate) { if (play(fate)) { enter(fate); litter(fate); encores++; doomed = front(fate); } continue; }
        const cast = [...hand, ...dug, ...(top ? [top] : [])].filter((c) => !c.land && !c.filth && !c.fortune && !held.has(c.id) && !(tied && banned(c)) && !(table && selfish && backfires(c)) && cost(c) <= mana && payable(c) && (!c.x || room(c) >= c.x.min || kills(c, room(c))));
        // Fehlt nur noch ein Combo-Teil, bleiben die Rituale für die Combo.
        const thrifty = (c: Card) => bestMissing <= 1 && !close.some((x) => x.ids.includes(c.id));
        const castable = (c: Card) => !(tied && banned(c)) && !(table && selfish && backfires(c)) && cost(c) + (c.mutRaise ? tax : 0) <= mana + (thrifty(c) ? 0 : burst) && payable(c) && (!c.mutRaise || turn >= 9 || (turn >= 7 && !grave.some((x) => /Creature/.test(x.type)) && !cast.some((x) => worthy.has(x)))) && (!c.x || room(c) >= c.x.min || turn >= 8);
        const cmd = waiting.find(castable);
        // Ramp kommt zuerst, aber nicht, wenn dadurch der Commander einen Zug später kommt.
        const delays = (c: Card) => cmd !== undefined && mana - cost(c) + (/Artifact/.test(c.type) && !/Creature/.test(c.type) ? c.ramp ?? 0 : 0) < cost(cmd);
        const pick =
          cast.filter((c) => !delays(c) && (c.ramp || (c.lends && count(c.lends[0], true) >= 2)) && c.mv <= 4 && (turn <= 3 || sources < enough || c.mv === 0) && (!c.x || c.x.ramp)).sort((a, b) => a.mv - b.mv + (a.x ? 9 : 0) - (b.x ? 9 : 0))[0] ??
          cast.filter((c) => c.stax && !delays(c)).sort((a, b) => STAX_POINTS[b.stax!] - STAX_POINTS[a.stax!])[0];
        if (pick) { const c = play(pick); if (!c) continue; bonus(c); enter(c); litter(c); continue; }

        // Commander wie Nethroi: aufs Mutieren warten, bis sich der Graveyard lohnt, nach dem Opfern erneut.
        const boss = waiting.find((c) => c.mutRaise);
        // Diamond Lion: die Hand gegen drei Mana für den Commander. Bei Nethroi kommen die abgeworfenen Kreaturen gleich zurück.
        const lion = lions.find((c) => awake(c) && c !== pile && !combos.some((co) => co.ids.includes(c.id))), fee = (c: Card) => (c.mutRaise ? c.mutate! + tax : cost(c));
        const lord = lion && waiting.find((c) => (!c.mutRaise || bodies.length + freshBodies.length > 1) && payable(c) && fee(c) > mana && fee(c) <= mana + 3);
        if (lord) {
          const given = hand.filter((c) => !c.land), size0 = grave.length;
          if (lord.mutRaise) grave.push(...given.filter((c) => /Creature/.test(c.type)));
          const gain = lord.mutRaise ? revival(lord.mutRaise) : worth(lord, turn);
          grave.length = size0;
          if (gain > given.reduce((x, c) => x + Math.min(10, worth(c, turn)), 0)) {
            say(`${front(lion!)} turns the hand into 3 mana`);
            toss(hand.length);
            if (/Creature/.test(lion!.type)) sacrifice(lion!); else { leave(lion!); offered('Artifact'); }
            mana += 3;
            continue;
          }
        }
        // Einmaliges Mana (Dark Ritual) hilft beim Mutieren.
        if (boss && mana < boss.mutate! + tax && mana + burst >= boss.mutate! + tax && bodies.length + freshBodies.length > 0 && ripe(boss.mutRaise!)) {
          ignite(boss.mutate! + tax);
          continue;
        }
        const hulk = outlets ? [...freshBodies, ...bodies].find((c) => c.legacy || (c.last && c !== pile && !cmdIds.has(c.id) && loss(c) < 0)) : undefined;
        if (hulk) { say(`Sacrifice: ${front(hulk)}`); sacrifice(hulk); continue; }
        const target = bodies.length + freshBodies.length > 0;
        if (boss && target && mana >= boss.mutate! + tax && ripe(boss.mutRaise!)) {
          waiting.splice(waiting.indexOf(boss), 1);
          mana -= boss.mutate! + tax;
          say(`Mutate commander: ${front(boss)}`); casted(boss);
          mutated(boss.mutRaise!);
          enter(boss, true); pile = boss;
          continue;
        }
        const beast = pile as Card | null;
        if (beast) {
          const host = hand.filter((c) => c.mutate && c.mutate <= mana && payable(c)).sort((a, b) => a.mutate! - b.mutate!)[0];
          if (host && ripe(beast.mutRaise!)) {
            take(host); mana -= host.mutate!;
            say(`Mutate ${front(host)} onto ${front(beast)}`); casted(host);
            power += Math.max(0, (host.power ?? 0) - (beast.power ?? 0));
            mutated(beast.mutRaise!);
            if (host.mutRaise) raise(host.mutRaise, turn);
            continue;
          }
          if (outlets && !host && bodies.length + freshBodies.length > 1 && mana >= beast.mutate! + tax + 2 && ripe(beast.mutRaise!)) { say(`Sacrifice: ${front(beast)}`); sacrifice(beast); continue; }
        }
        // Ninjutsu: ein kleiner Angreifer geht auf die Hand zurück, der Ninja trifft sofort.
        const sneak = stealth > 9 && !ninjas ? undefined : [...hand, ...waiting].filter((c) => (c.ninja ?? (/Creature/.test(c.type) && !waiting.includes(c) ? stealth : 99)) <= mana && ((c.power ?? 0) >= 2 || c.trig || c.draw) && (c.ninja || c.mv > stealth))
          .sort((a, b) => worth(b, turn) - worth(a, turn))[0];
        if (sneak) {
          const back = bodies.filter((c) => c.mv <= 2 && c.mv < sneak.mv && !c.ramp && !cmdIds.has(c.id)).sort((a, b) => worth(a, turn) - worth(b, turn))[0];
          if (back || tokens >= 1) {
            if (back) { leave(back); hand.push(back); }
            else { tokens--; power = Math.max(0, power - 1); const k = Object.keys(kinOld).find((x) => kinOld[x] >= 1); if (k) kinOld[k]--; }
            const boss = waiting.includes(sneak);
            if (boss) waiting.splice(waiting.indexOf(sneak), 1); else take(sneak);
            mana -= sneak.ninja ?? stealth;
            say(`Ninjutsu: ${front(sneak)}`);
            via('put', () => enter(sneak, boss));
            const at = freshBodies.indexOf(sneak);
            if (at >= 0) { const x = size(sneak) * (sneak.double ? 2 : 1); freshBodies.splice(at, 1); bodies.push(sneak); fresh = Math.max(0, fresh - x); power += x; }
            continue;
          }
        }
        // Ein Ritual lohnt sich für Ad Nauseam, Necropotence und für den Tutor, der die Combo fertig macht, wenn sie danach bald bezahlbar ist.
        const plan = burst + dregs > 0 ? hand.filter((c) => !c.land && !held.has(c.id) && !c.burst && cost(c) > mana && cost(c) <= mana + burst + (c.bleed === 'reveal' ? dregs : 0) && payable(c) &&
          (c.bleed || (c.tutor && !lock.seek && c.hunt?.[3] && bestMissing === 1 && close.some((x) => x.price <= sources + 1 + mana + burst - cost(c))))).sort((a, b) => Number(Boolean(b.bleed)) - Number(Boolean(a.bleed)) || cost(a) - cost(b))[0] : undefined;
        if (plan) {
          ignite(cost(plan));
          if (mana < cost(plan) && dregs) drain();
          if (mana >= cost(plan)) { if (plan.bleed) { if (play(plan)) { bonus(plan); enter(plan); litter(plan); } } else ask(plan); continue; }
        }
        if (cmd) {
          ignite(cost(cmd));
          waiting.splice(waiting.indexOf(cmd), 1);
          mana -= cost(cmd) + (cmd.mutRaise ? tax : 0);
          if (cmd.mutRaise) pile = cmd;
          const k = cmd.x ? Math.max(0, Math.min(40, Math.floor(mana / cmd.x.n))) : 0;
          if (cmd.x) { mana -= k * cmd.x.n; lastX = k; }
          say(`Commander: ${front(cmd)}${cmd.x ? `, X = ${k}` : ''}`);
          if (!passes(cmd)) { if (pile === cmd) { pile = null; tax += 2; } waiting.push(cmd); levy.set(cmd, (levy.get(cmd) ?? 0) + 2); continue; }
          via('command', () => { casted(cmd); enter(cmd.x ? solid(cmd, k) : cmd, true); });
          // Godo sucht beim Eintreten, Sisay nicht.
          if (cmd.tutor && cmd.hunt?.[3]) search(cmd);
          continue;
        }
        // Green Sun's Zenith und Co. legen die gesuchte Karte gleich ins Spiel.
        const seek = cast.find((c) => c.x?.find);
        if (seek) {
          // Mit Improvise zahlen auch Artefakte, die selbst kein Mana machen.
          const aid = seek.lighter === 'improvise' ? trinkets() + thopters() : 0;
          const most = room(seek) + Math.floor(aid / seek.x!.n), fits = (c: Card) => c.type.includes(seek.x!.find!) && c.mv <= most && !board.has(c.id);
          const big = seek.x!.over && most >= seek.x!.over && team() >= 3;
          let at = -1;
          for (let i = next; i < order.length; i++) if (fits(order[i])) {
            if (need.has(order[i].id) && !reach(order[i].id)) { at = i; break; }
            if (at < 0 || lure(order[i]) + worth(order[i], turn) > lure(order[at]) + worth(order[at], turn)) at = i;
          }
          if (at >= 0) {
            const [hit] = order.splice(at, 1), k = big ? most : hit.mv;
            lastX = k; take(seek); mana -= cost(seek) + Math.max(0, k * seek.x!.n - aid); gained++;
            say(`Cast ${front(seek)}, X = ${k}: ${front(hit)}`); casted(seek);
            if (!passes(seek)) { order.push(hit); continue; }
            if (big) overrun = Math.max(overrun, k);
            enter(hit); continue;
          }
        }
        const tutor = cast.find((c) => (c.tutor || c.bury) && !c.legacy && !c.x?.find && (!(c.bury! > 0) || buries || close.some((x) => x.breach)));
        if (tutor) { ask(tutor); continue; }
        if (probers.length && probe(false)) continue;
        const holder = carrier();
        const ready = holder && (!geared || cmdIds.has(holder.id));
        const chip = post ? undefined : loose.find((c) => c.hitch! <= mana && board.has(c.id) && team() + freshBodies.length + freshTokens >= 2);
        if (chip) { loose.splice(loose.indexOf(chip), 1); hitched.add(chip); mana -= chip.hitch!; tops++; toppers.push(chip); say(`Attaches ${front(chip)}`); continue; }
        const arm = ready && !post ? idle.filter((c) => (arms ? 0 : c.gear!.equip!) <= mana).sort((a, b) => b.gear!.up + (b.gear!.twice ? 5 : 0) - a.gear!.up - (a.gear!.twice ? 5 : 0))[0] : undefined;
        if (arm) { idle.splice(idle.indexOf(arm), 1); if (!arms) mana -= arm.gear!.equip!; wear(arm); continue; }
        const pays = () => trigs.some((t) => t.on === 'etb');
        const pieces = new Set(bestMissing <= 1 ? close[0]?.ids : []);
        const rank = (c: Card) => worth(c, turn) - (c.storm ? 99 : 0) + (c.relands ? 20 : 0) + (c.aims && (fans || refunds) ? ((c.draw ?? 0) * 6 + (c.stash ?? 0) * 3) * (fans ? Math.min(10, team() + freshBodies.length + freshTokens) : 1) : 0) + (c.x ? (kills(c, room(c)) ? 999 : worth(solid(c, room(c)), turn) - worth(c, turn) - 60) : 0) + ((c.clone || c.flicker || c.doubles) && (digger || raider) ? 10 : c.clone ? strongest : 0) +
          (blinkers.length && c.trig?.some((t) => t.on === 'etb' && (t.hit || t.might || t.bodies)) ? 15 : 0) + (c.doubles && pays() ? 12 : 0) +
          (c.raise ? Math.min(6, picks(c.raise, turn).length) * 4 : 0) + (buries ? (c.mill ?? 0) * 1.5 : 0) + (c.outlet && (bleeds() || pile) ? 8 : 0);
        const heroic = trigs.some((t) => t.on === 'aim');
        let other: Card | undefined, most = -Infinity;
        for (const c of cast.filter((c) => {
          if (c.x?.find || (c.gear && c.gear.equip === undefined && !ready)) return false;
          if (c.storm && storming < 3 && turn < 12) return false;
          if (c.mimic && turn < 3 && !imitated(c)) return false;
          // Ohne lohnendes Ziel im Graveyard bleibt der Zauber auf der Hand.
          if (c.now?.regain && /Instant|Sorcery/.test(c.type)) return [...relics, ...grave].some((x) => x.mv <= (c.now!.light ?? 99) && (c.now!.light ? worth(x, turn) > 1 : x.mv > c.mv) && c.now!.regain!.split('|').some((k) => x.type.includes(k))) && (!c.now.eats || edible('Artifact', true, false) >= 1);
          if (c.forks && (/Instant|Sorcery/.test(c.type) || (turn < 8 && hand.some(copyable)))) return false;
          if (post && (c.overrun || c.aims)) return false;
          // Akroma's Will: nur für einen großen Angriff, sonst bleibt es als Schutz auf der Hand.
          if (c.onslaught) { if (post || twin) return false; const x = assault(mana - cost(c)); return x >= 14 || damage + 2 * x >= goal; }
          if (c.wheel) return hand.length <= 4 || trigs.some((t) => t.on === 'toss' || t.on === 'strip' || (t.on === 'draw' && !t.nth));
          if (c.toss && hand.length < 2) return false;
          if (c.burst && !c.trig && (c.draw ?? 0) < 1 && thrifty(c)) return false;
          if (c.now?.recite && /Instant|Sorcery/.test(c.type)) return scrolls.some((x) => x.mv >= Math.min(3, c.mv));
          // Breach lohnt sich ab zwei Zaubern, die danach noch bezahlbar sind.
          if (fades(c)) { let rest = mana - cost(c); return scrolls.filter((x) => worth(x, turn) >= 1 && payable(x)).map(cost).sort((a, b) => a - b).filter((x) => (rest -= x) >= 0).length >= 2; }
          if (c.relands === 2 || (c.relands && !/Creature/.test(c.type))) return c.relands === 2 ? lands >= 6 && trigs.some((t) => t.on === 'land') : scrap >= 2;
          if (c.aims && saves && !fans && !refunds && !heroic) return false;
          if (c.revive !== undefined && !/Creature/.test(c.type)) return [...relics, ...grave].filter(revives(c)).length >= 3;
          if (c.now?.plow && !c.trig) return lands + hand.filter((x) => x.land).length < 7;
          // Was von der Bibliothek gespielt wird, macht den Weg zur nächsten Karte frei.
          if (c === top || c.now?.tempt || c.now?.venture || c.now?.rads) return true;
          if (table && (c.sweep || aims(c)) && /Instant|Sorcery/.test(c.type)) return false;
          return worthy.has(c) || (c.strip && trigs.some((t) => t.on === 'strip')) || (c.proliferate && venom >= 1) || (c.harvest && tokens + freshTokens >= 3) || (c.mill && buries) || (c.raise && ripe(c.raise)) ||
            (c.untaps && dorkMana() + lent >= cost(c) + 2) || (c.overrun && !c.plague && team() >= 4) || (c.plague && damage + 4 * (assault(mana - cost(c)) + team() * times) >= goal) || c.x !== undefined ||
            (c.cheat && ((turn > 1 && picks([1, 99, 99], turn).some((x) => x.mv > c.mv)) || (turn > 2 && hand.some((x) => /Creature/.test(x.type) && x.mv > c.mv)))) ||
            (!c.counter && trigs.some((t) => t.on === 'cast' && fits(t, c))) || ((c.aims || (c.gear && /Aura/.test(c.type))) && (fans || refunds || heroic)) ||
            (c.now?.dupe && (c.now.dupe[0] === 'Token' ? tokens + freshTokens >= 2 : strongest >= 4)) || (c.clone && (digger || strongest)) || (c.flicker && (digger || raider)) || (c.doubles && (digs || pays())) || (freebie !== undefined && c.type.includes(freebie)) ||
            c.gear || (pieces.has(c.id) && !/Instant|Sorcery/.test(c.type)) ||
            // Urza und Co.: Jedes passende Permanent bringt Mana oder hilft beim Tappen.
            helpers.some((h) => c.type.includes(h.lends?.[0] ?? h.taps?.[1] ?? 'Token'));
        })) { const r = rank(c); if (r > most) { most = r; other = c; } }
        // Übriges Mana: Ein Wheel bringt zwei Karten mehr oder tauscht in Combo-Decks eine Hand ohne Combo-Teil.
        // Was sich auszuspielen lohnt und nächsten Turn bezahlbar ist, zählt als Karte, von den Ländern nur eines.
        const keepers = () => hand.filter((x) => !x.land && !x.wheel && (worthy.has(x) || worth(x, turn) >= 4) && cost(x) <= sources + 2).length + (hand.some((x) => x.land) ? 1 : 0) + (bestMissing <= 1 ? 2 * hand.filter((x) => need.has(x.id)).length : 0);
        if (!other) other = cast.find((c) => c.wheel && bestMissing > 0 && (c.wheel > hand.length || (combos.length && c.wheel >= hand.length - 1 && !hand.some((x) => need.has(x.id))) || (turn > 1 && c.wheel > keepers() + 2)));
        if (!other) {
          // Übriges Mana: Gravecrawler und Co. kommen zurück, mit Opferstelle und Blood Artist immer wieder.
          const back = risers.length ? grave.find((c) => c.rises && c.rises[1] !== 'land' && c.rises[0] <= mana && (!c.rises[1] || count(c.rises[1], true) > 0)) : undefined;
          if (back) {
            mana -= back.rises![0]; grave.splice(grave.indexOf(back), 1); churn();
            say(`${front(back)} returns from the graveyard`); event('leave', [back]);
            via('grave', () => { if (back.rises![0] === back.mv) casted(back); enter(back); });
            continue;
          }
          // Mystic Forge schickt einmal im Zug die oberste Karte ins Exil.
          if (skips > 0 && next < Math.min(order.length, depth)) { skips--; next++; continue; }
          // Artefakte und Token für das fehlende Mana opfern.
          const dear = reserve && [...waiting, ...hand].filter((c) => !c.land && !c.counter && !c.x && !c.mutRaise && (waiting.includes(c) || pieces.has(c.id) || (worthy.has(c) && c.mv >= 4)) && payable(c) && cost(c) > mana && cost(c) <= mana + Math.min(reserve, 3 * (smelt || sacMana)))
            .sort((a, b) => wanted(b) - wanted(a))[0];
          if (dear) { melt(cost(dear)); if (mana >= cost(dear)) continue; }
          const loop = risers.length && outlets && bleeds() ? [...bodies, ...freshBodies].find((c) => c.rises && c.rises[1] !== 'land' && c.rises[0] <= mana && (!c.rises[1] || count(c.rises[1], true) > 1)) : undefined;
          if (loop) { say(`Sacrifice: ${front(loop)}`); sacrifice(loop); continue; }
          if (probers.length && probe(true)) continue;
          if (clamps.length && clip()) continue;
          break;
        }
        if (second.has(other)) { origin = 'grave'; event('leave', [other]); }
        const done = play(other);
        if (!done) { origin = 'hand'; continue; }
        other = done;
        // Rituale geben ihr Mana auch, wenn sie wegen ihrer Karten gespielt werden.
        if (other.burst && /Instant|Sorcery/.test(other.type)) mana += other.mv + other.burst;
        // Reverberate, Dualcaster Mage: ein lohnender eigener Zauber wird gleich kopiert.
        const fork = /Instant|Sorcery/.test(other.type) && !other.forks && copyable(other) ? hand.filter((c) => c.forks && !(tied && banned(c)) && cost(c) <= mana && payable(c)).sort((a, b) => cost(a) - cost(b))[0] : undefined;
        const by = fork && play(fork);
        bonus(other); enter(other); origin = 'hand';
        if (by) { enter(by); clone(other, 1); if (other.burst) mana += other.mv + other.burst; }
        litter(other);
        // Ashling: Der Elemental wird geopfert und kommt als Token mit Haste wieder.
        if (evoking && other.mv > evoking[1] && other.type.includes(evoking[0]) && freshBodies.includes(other)) duplicate(other, 1, 1);
        if (blitzers && other.mv >= 4 && freshBodies.includes(other) && rushes(other)) {
          // Blitz kostet mit Henzie etwas weniger, greift sofort an und wird am Ende des Zuges geopfert.
          const x = size(other) * (other.double ? 2 : 1);
          freshBodies.splice(freshBodies.indexOf(other), 1); bodies.push(other); blitzed.push(other);
          fresh = Math.max(0, fresh - x); power += x; mana++;
          say(`Blitz: ${front(other)} attacks at once`);
        }
        if (scribes && scribbled(other) && !second.has(other)) scrolls.push(other);
        if (recasts && /Instant|Sorcery/.test(other.type) && !second.has(other)) { if (recasting) hand.push(echoed(other)); else used.push(other); }
        if (other.storm) { const n = Math.min(30, storming - 1); if (n) say(`Storm: ${n} ${n === 1 ? 'copy' : 'copies'}`); for (let i = 0; i < n; i++) enter(stormCopy(other)); }
        if (other.flashback !== undefined) { const x = fromGrave(other); second.add(x); if (worthy.has(other)) worthy.add(x); hand.push(x); }
        if (other.aims && fans) spreadOut(other);
        if (other.aims && refunds) returning.push(other);
        // Light-Paws holt zu jeder gezauberten Aura eine weitere.
        if (/Aura/.test(other.type) && [...bodies, ...freshBodies].some((c) => c.weaves)) {
          let at = -1;
          for (let i = next; i < order.length; i++) if (/Aura/.test(order[i].type) && order[i].mv <= other.mv && !board.has(order[i].id) && (at < 0 || worth(order[i], turn) > worth(order[at], turn))) at = i;
          if (at >= 0) { const [x] = order.splice(at, 1); gained++; say(`Finds ${front(x)}`); enter(x); }
        }
      } };
      main(false);

      for (const c of hand.filter((x) => x.suspend && x.suspend[1] <= mana && (!x.wipe || x.raise))) {
        if (c.suspend![1] > mana) continue;
        take(c); mana -= c.suspend![1]; sleepers.push([c, turn + c.suspend![0]]);
        say(`Suspends ${front(c)}`);
      }

      if (table && !won) { answer(4); snipe(true); }
      // Übriges Mana fließt in Fähigkeiten, außer ein ganzes Team wartet auf Pump.
      if (!won && !(team() >= 3 && helpers.some((c) => c.pump || c.even))) sink(false);
      const unspent = mana, held1 = hand.length, drops1 = drops;
      if (trigs.some((t) => t.on === 'sac')) {
        const used = Math.floor(treasure - saved - Math.max(0, mana)) - cracked;
        if (used > 0) { cracked += used; offered(GOLD, used); }
        for (const c of razers) {
          const [price, tap, e] = c.raze!;
          const gains = gain(e) + trigs.reduce((x, t) => x + (t.on === 'sac' && sheds(t, 'Land Soil') ? impact(t) : 0), 0);
          // Mit Crucible of Worlds kommen die Länder wieder, sonst bleiben genug zum Spielen liegen.
          const n = Math.floor(Math.min(tap ? 1 : 9, regrow ? Math.min(lands, 1 + acres) : tap ? Math.max(0, lands - 4) : lands - 7, price ? mana / price : 9));
          if (n < 1 || gains < (regrow ? 1 : 4)) continue;
          lands -= n; sources -= n; scrap += n; mana -= n * price;
          say(`Sacrifices ${n} ${n === 1 ? 'land' : 'lands'}: ${front(c)}`);
          offered('Land Soil', n); resolve({ on: 'now', of: '', ...e }, n);
        }
      }
      const sick = (c: Card) => !haste && !quick && freshBodies.includes(c) && !booted(c);
      if (swell !== undefined) {
        const match = (c: Card) => c.type.includes(swell!);
        const x = bodies.filter(match).length + freshBodies.filter(match).length;
        hitFor(bodies.filter(match).length * x);
      }
      // Norin und Co.: einmal im eigenen Zug und einmal im Zug jedes Gegners. Am Tisch kommt das in deren Zügen, siehe `passing`.
      for (const c of blinkers) { const n = (table ? 0 : rivals) + (away ? 1 : 0); back += n; for (let i = 0; i < n; i++) entered(c.type, 1, c.power); }
      if (back) say(`${front(blinkers[0])} leaves and returns${back > 1 ? ` ${back} times` : ''}`);
      if (trigs.some((t) => t.on === 'dies')) died();
      if (raider) for (let i = 0; i < flickers; i++) raid(raider.loot!);
      if (flickers && !digger && bodies.length) for (let i = 0; i < flickers; i++) entered(bodies[0].type, 1, strongest);
      let busyBoss: Card | undefined;
      // Lathril und Co.: Kreaturen tappen statt angreifen, wenn es mehr bringt. Dorks nur, soweit ihr Mana übrig ist.
      for (const c of helpers) if (c.crew && awake(c)) {
        const [n, type, loss] = c.crew;
        const able = count(type, true, (x) => x !== c && !dork(x)) + Math.min(mana, count(type, true, (x) => x !== c && dork(x) > 0) - count(type, true, () => false));
        if (able < n) continue;
        const idle = haste ? 0 : count(type, true) - count(type, false);
        const all = strike(mana);
        const miss = (all * Math.min(team(), Math.max(0, n - idle) + 1)) / Math.max(1, team());
        if (loss * rivals <= miss) continue;
        hitFor(-miss);
        burn(3 * loss, loss, 1, true);
        busyBoss = tapped = c;
        say(`${front(c)}: tap ${n} for ${loss} each`);
      }
      // Kumena und Co.: frische Kreaturen tappen zuerst, Angreifer nur, wenn die Wirkung mehr bringt als ihr Schaden.
      for (const c of helpers) if (c.taps) {
        const [n, type, e, once] = c.taps;
        if (once && !awake(c)) continue;
        const relic = type === 'Artifact' ? trinkets() : 0;
        let able = count(type, true, (x) => !dork(x)) + relic, idle = relic + (haste ? 0 : count(type, true, (x) => !dork(x)) - count(type, false, (x) => !dork(x))), uses = 0;
        const each = strike(mana) / Math.max(1, team());
        while (able >= n && uses < (once ? 1 : 6)) {
          const miss = each * Math.max(0, n - Math.max(0, idle));
          // Mit voller Hand oder dem Sieg vor Augen ist der Angriff besser.
          if (gain(e) * 2 <= miss || gain(e) <= 0 || (e.cards && drawn >= 5) || (miss > 0 && ((e.cards && hand.length >= 5) || damage + strike(mana) >= goal))) break;
          hitFor(-miss); able -= n; idle -= n; uses++;
          resolve({ on: 'now', of: '', ...e });
        }
        if (uses) say(`${front(c)}: taps ${uses * n} ${type === 'Creature' || type === 'Artifact' ? type.toLowerCase() : type}${uses * n === 1 ? '' : 's'}`);
      }
      // Pump-Zauber, wenn sie Token bringen, einen Gegner ausschalten oder das Spiel gewinnen.
      let up = 0, two = false, twofold = 0, spent = 0;
      const boosts = hand.filter((c) => c.bolster && c.bolster[2] <= mana && payable(c));
      const plain = lead(mana);
      const feeds = gears.reduce((x, c) => x + (c.gear!.feeds ?? 0), 0);
      const flock = feeds ? Math.floor(tokens + freshTokens) : 0;
      if ((boosts.length || flock) && plain) {
        const used: Card[] = [];
        const need = deadly(plain) || deadly({ ...plain, hit: 99 });
        const pays = Boolean(plain.card.trig?.some((t) => t.many));
        for (const c of boosts.sort((a, b) => a.bolster![2] - b.bolster![2])) {
          const [n, d, price] = c.bolster!;
          if (spent + price > mana) continue;
          spent += price; if (n < 0) twofold++; else up += n; if (d) two = true;
          used.push(c);
        }
        up += feeds * flock;
        const after = lead(mana - spent, up, two, twofold)!;
        const kills = (need && cd + plain.hit < need && cd + after.hit >= need) || damage + strike(mana) < goal && damage + assault(mana - spent) + after.extra * times >= goal;
        if (pays || kills) {
          mana -= spent;
          for (const c of used) { take(c); casted(c); }
          if (flock) { power = Math.max(0, power - tokens); fresh = Math.max(0, fresh - freshTokens); tokens = freshTokens = bulky = bulk = 0; kinOld = {}; kinFresh = {}; died(flock); offered('Creature Token', flock); }
          say(`Pump ${front(plain.card)}: ${[...used.map(front), ...(flock ? [`${flock} tokens sacrificed`] : [])].join(', ')}`);
        }
        else { up = twofold = 0; two = false; }
      }
      restar();
      let front1 = lead(mana, up, two, twofold);
      // Exalted und Rafiq: lieber allein angreifen, wenn das mehr bringt.
      const lone = exalt || soloTwice ? lead(mana, up + exalt, two || soloTwice, twofold) : null;
      const single = Boolean(!plague && lone && front1 && (lone.hit * times > assault(mana) + front1.extra * times || (deadly(lone) && cd + lone.hit * times >= deadly(lone) && lone.hit > front1.hit)));
      if (single) front1 = lone;
      /** Ausrüstung wirkt erst, wenn eine angriffsbereite Kreatur sie trägt. */
      const bare = (t: Trigger) => { const c = source.get(t); return Boolean(c && /Equipment/.test(c.type) && (c.gear?.equip !== undefined ? !gears.includes(c) : team() < 1)); };
      const reaped = (t: Trigger) => {
        const who = bodies.find((c) => c.trig?.includes(t));
        return (who && who === front1?.card ? front1.hit : who ? size(who) + (counters.get(who) ?? 0) + anthem : 0) / 2;
      };
      // Food essen, wenn eine Karte auf gewonnenes Leben wartet.
      while (foods >= 1 && mana >= 2 && trigs.some((t) => t.on === 'gain' || (t.min?.[1] === 'life' && healed < t.min[0]))) { foods--; mana -= 2; heal(3); offered('Food Artifact Token'); }
      for (const t of [...trigs]) if (t.on === 'turn') { if (dawns(t) || bare(t)) continue; if (busyBoss?.trig?.includes(t) && t.fight) continue; if (t.fight && !haste && freshBodies.some((c) => c.trig?.includes(t) && !booted(c))) continue; if (t.tap && freshBodies.some((c) => sick(c) && c.trig?.includes(t))) continue; if (t.many) { const n = reaped(t); if (n > 0) resolve(t, Math.min(20, n)); } else if (!t.rivals) { resolve(t); if (t.tap && wakers.length && wakeful(source.get(t)?.type ?? '')) for (let i = 0; i < rivals; i++) resolve(t); } else if (turn > 1 && !replay && !table) { const often = (t.rivals * rivals) / DATA_RIVALS; for (let n = Math.floor(often + rand() * (often % 1 ? 1 : 0)); n > 0; n--) resolve(t); } } else if (t.on === 'attacker') { const n = t.of[0] === '!' ? team() - count(t.of.slice(1), false) : t.of ? among(t.of) + (t.taps ? Math.min(seated(), freshBodies.filter((c) => isOf(c, t.of)).length) : 0) : t.strong || t.weak ? bodies.filter((c) => size(c) + anthem >= (t.strong ?? 0) && size(c) + anthem <= (t.weak ?? 99)).length + (t.weak && 1 + anthem <= t.weak ? tokens : 0) : team(); if (n) resolve(t, Math.min(t.weak ? 20 : 6, n)); }
      // Bello: große Artefakte und Verzauberungen greifen an und ziehen Karten.
      for (const { stirs } of stirrers) {
        const n = [...board].filter((id) => { const c = cardById.get(id); return c && stirred(c, stirs![0]); }).length, x = n * (stirs![1] + anthem + flares);
        if (!n) continue;
        power += x; surplus += x;
        say(`${plural(n, 'permanent')} ${n === 1 ? 'attacks' : 'attack'} as ${stirs![1]}/${stirs![1]}`);
        for (let i = 0; i < n && drawn < 5; i++) { drawn++; extraCard(); }
      }
      healed = 0;
      if (power > 0) for (const t of [...trigs]) if (t.on === 'ping' && !t.of) resolve(t);
      if (haste || dash) { power += fresh; fresh = 0; settle(); }
      // Der Ringträger greift an.
      if (ring >= 2 && team()) resolve({ on: 'now', of: '', cards: 1, toss: 1 });
      if (ring >= 4 && team()) resolve({ on: 'now', of: '', hit: 9, per: 3, drain: 1 });
      if (chief && turn > chief) delve(1);
      // Rad-Marken: Die Gegner millen so viele Karten und verlieren je Karte, die kein Land ist, ein Leben und eine Marke.
      if (glow >= 1) { const lost = Math.round(glow * 0.63) || 1; glow -= lost; shelf = Math.max(0, shelf - lost * 1.6); say(`Radiation costs opponents ${lost} life`); burn(lost, lost, 1, true); milled(lost); }
      for (const q of quests) if (q.left > 0) { q.left -= team(); if (q.left <= 0) { anthem += q.up; say(`Creatures get +${q.up}/+${q.up} from now on`); } }
      // Übriges Mana zieht mit Clues, Peregrin Took tauscht Food gegen Karten.
      while (clues >= 1 && mana >= 2) { clues--; mana -= 2; extraCard(); offered('Clue Artifact Token'); }
      cashIn();
      if (bakers) while (foods >= 3) { foods -= 3; extraCard(); }
      const pumped = helpers.filter((c) => c.pump && mana >= c.pump[0]);
      const pumps = pumped.length > 0 && team() > 0, pumping = mana;
      if (pumps) say(`Pump with ${mana} mana: ${pumped.map(front).join(' or ')}`);
      // Myriad: Kopien greifen die anderen Gegner mit an.
      if (rivals > 1) {
        if (legion && !single) { hitFor(assault(mana) * (rivals - 1)); entered('Creature', Math.min(30, Math.floor(team() * (rivals - 1))), 2, true); }
        else for (const c of [...bodies]) if (c !== tapped && (!single || c === front1?.card) && (c.myriad || (c === front1?.card && gears.some((g) => g.gear!.myriad)))) {
          hitFor((c === front1?.card ? front1.hit : (size(c) + (counters.get(c) ?? 0) + anthem + flares) * (c.double ? 2 : 1) * ampFight) * (rivals - 1));
          entered(c.type, rivals - 1, c.power, true);
          if (c.burn) burn(c.burn[0], c.burn[1], rivals - 1);
          for (let i = bounty(c) * (rivals - 1); i > 0; i--) extraCard();
          say(`Myriad: ${rivals - 1} more ${front(c)} attack`);
        }
      }
      hitFor(twin && !single ? assault(mana) : 0);
      if (plague) { poison(assault(mana)); if (!table) say('Infect: ' + Math.round(venom) + ' poison counters so far'); }
      else hitFor(single ? front1!.hit * times : assault(mana) + (front1 && (gears.length || up || two || twofold || front1.card.fire) ? front1.extra * times : 0));
      // 21 Commander-Schaden (10 mit Infect) schalten einen Gegner aus, mehr als dessen Leben verpufft.
      const lethal = deadly(front1);
      // Infect und Toxic: höchstens ein Gegner je Angreifer.
      let bite = 0;
      if (!single && !plague) for (const c of bodies) if (c !== tapped && !(lethal && c === front1?.card)) {
        const s = size(c) + (counters.get(c) ?? 0) + anthem + flares;
        if (c.infect) { bite += Math.min(10, s * times); hitFor(-(s * times)); } else if (c.toxic) bite += c.toxic * times;
      }
      if (bite) { poison(bite); if (!table) say(`${Math.round(venom)} poison counters so far`); }
      if (table) {
        const all = team(), n = single ? 1 : all - weary;
        // Static Orb, Stasis: Getappte Kreaturen greifen nicht an, die stärksten enttappen zuerst.
        if (weary && !single) swing *= n > 0 ? (n / all) ** 0.7 : 0;
        if (weary >= 1) say(`${plural(Math.round(weary), 'creature')} ${Math.round(weary) === 1 ? 'stays' : 'stay'} tapped`);
        if (swing > 0 && n > 0 && !won) {
          const boss = front1 && (lethal === 10 || cmdIds.has(front1.card.id)) ? front1 : null;
          const air = bodies.reduce((x, c) => x + Math.max(0.5, size(c)) * (c.evade ?? 0), 0) + Math.max(0, power - bodies.reduce((x, c) => x + size(c), 0)) * airy;
          const team = Math.max(lifted, lifting), slip = (x: number) => 1 - (1 - Math.min(1, x)) * (1 - team);
          const raid: Attack = { force: swing, bodies: n, slip: slip(single ? front1!.card.evade ?? 0 : air / Math.max(1, power)),
            boss: boss && { id: boss.card.id, hit: boss.hit, times, slip: slip(boss.card.evade ?? 0), infect: lethal === 10 } };
          damage += table.attack(raid);
          weary += raid.used ?? 0;
        }
        swing = 0;
        sync();
      } else if (lethal) for (let i = 0; i < times; i++) {
        cd += front1!.hit;
        if (cd >= lethal) { damage += 40 - cd; cd = 0; if (log) say(`${front(front1!.card)} knocks out an opponent`); }
      }
      if (healing) for (const c of [...bodies.filter((c) => c.link).slice(0, 4), ...(gears.some((c) => c.gear!.link) && front1 ? [front1.card] : [])]) { const x = (c === front1?.card ? front1.hit : size(c) + (counters.get(c) ?? 0) + anthem) * times; if (x > 0) heal(x); }
      for (const c of blitzed) if (bodies.includes(c)) { extraCard(); sacrifice(c); }
      blitzed = [];
      // Feather gibt die Zauber zurück.
      if (returning.length) { hand.push(...returning); say(`Back to hand: ${returning.map(front).join(', ')}`); returning = []; }
      // Zweite Hauptphase, wenn der Angriff Mana, Karten oder Länder gebracht hat, z. B. Ancient Copper Dragon.
      if (pumps) mana -= pumping;
      if (!won && relighters.some((c) => board.has(c.id) && (c.relight === 'team' ? team() > 0 : c.relight === 'gear' ? front1 && gears.includes(c) : bodies.includes(c) || (freshBodies.includes(c) && (haste || c.swift))))) {
        const x = Math.min(lands, Math.floor(Math.max(0, sources - mana)));
        if (x > 0) { mana += x; say(`Untaps ${x} land${x === 1 ? '' : 's'}`); }
      }
      if (!won && damage < goal && (life > 0 || !table) && (mana > (pumps ? 0 : unspent) + 0.5 || hand.length > held1 || drops > drops1)
        && ((drops > 0 && hand.some((c) => c.land)) || [...hand, ...waiting].some((c) => !c.land && !c.counter && cost(c) <= mana && payable(c)))) { main(true); if (table) sync(); }
      // Unbenutzte Schätze bleiben liegen.
      purse = saved + Math.max(0, Math.min(treasure - saved, mana));
      // Jarad und Brion Stoutarm werfen die stärksten Kreaturen, wenn es reicht oder die Kreatur weniger wert ist als ihr Schaden.
      for (const c of flingers) {
        const [price, tap, all, kind] = c.fling!, reach = all ? rivals : 1;
        if (won || !board.has(c.id) || (tap && !awake(c))) continue;
        const might = (x: Card) => size(x) + (counters.get(x) ?? 0) + anthem;
        const ammo = [...bodies, ...freshBodies].filter((x) => x !== c && x !== pile && x.type.includes(kind)).sort((a, b) => might(b) - might(a)).slice(0, tap ? 1 : price ? Math.floor(mana / price) : 20);
        const lethal = damage + ammo.reduce((s, x) => s + might(x) * reach, 0) >= goal;
        for (const x of ammo) {
          const hit = Math.round(might(x));
          if (won || damage >= goal || mana < price || hit < 1 || !(lethal || (!cmdIds.has(x.id) && hit * reach >= 12 && hit * reach > 1.5 * loss(x)))) break;
          mana -= price; say(`${front(c)} sacrifices ${front(x)} for ${hit * reach} damage`);
          sacrifice(x); burn(hit * reach, hit, 1, true);
        }
      }
      // Alles opfern, wenn die Auslöser den Tisch leeren.
      const payoff = (on: 'dies' | 'sac', kinds = '') => trigs.filter((t) => t.on === on && t.hit && (on === 'dies' || sheds(t, kinds))).reduce((x, t) => x + (t.drain ? t.per! : (Math.max(t.per!, least) + plus) * amp) * (t.hit! > t.per! ? rivals : 1), 0);
      if (!won && damage < goal) {
        /** Alles, was ein Artefakt ist, fürs Finale. */
        const scraps = () => clues + foods + Math.min(treasure, mana) + [...bodies, ...freshBodies].filter((c) => /Artifact/.test(c.type)).length + thopters() + landTypes.filter((x) => x.includes('Artifact')).length
          + [...board].filter((id) => { const c = cardById.get(id); return c && /Artifact/.test(c.type) && !/Creature/.test(c.type) && !c.land; }).length;
        const shed = smelt ? scraps() * payoff('sac', 'Artifact') : 0;
        for (const { card: c, price, tap, e } of sinks) if (e.hit && !tap && e.eats?.[0] === 'Artifact' && !e.eats[2] && damage < goal) {
          // Breya: je zwei Artefakte und {2} sind 3 Schaden.
          const all = scraps(), per = e.eats[1], n = Math.floor(Math.min(all / per, (mana + smelt * all) / Math.max(0.1, price + smelt * per)));
          if (n && damage + n * ((Math.max(e.per!, least) + plus) * amp * (e.hit > e.per! ? rivals : 1) + per * payoff('sac', 'Artifact')) >= goal && claims('drain', [], [c])) { say(`Uses ${front(c)} ${n} times`); finish(); }
        }
        if (shed && damage < goal && damage + shed >= goal && claims('drain', [], [])) { say('Sacrifices every artifact'); finish(); }
      }
      if (!won && damage < goal && (outlets || trigs.some((t) => t.on === 'sac' && t.hit))) {
        const deaths = outlets ? tokens + freshTokens + (bodies.length + freshBodies.length) * (again ? 2 : 1) : 0;
        const rest = purse * payoff('sac', GOLD) + (razers.some((c) => !c.raze![0]) ? lands * payoff('sac', 'Land Soil') : 0) + (outlets ? (tokens + freshTokens) * payoff('sac', 'Creature Token') : 0);
        // Kokusho und Co. treffen beim Sterben selbst.
        const wills = outlets ? [...bodies, ...freshBodies].reduce((x, c) => x + (c.last?.hit ?? 0) * (again && !c.again ? 2 : 1), 0) : 0;
        if (damage + deaths * payoff('dies') + wills + rest >= goal && claims('drain', [], [...bodies, ...freshBodies].filter((c) => c.trig?.some((t) => t.on === 'dies' && t.hit)))) {
          say(rest ? 'Sacrifice everything' : `Sacrifice everything: ${Math.round(deaths)} creatures die`);
          finish();
        }
      }
      for (const k of crowns) if (!won && k.card.wins![2] && mana >= k.card.wins![2]! && team() >= k.card.wins![1] && claims('card', [], [k.card])) { won = turn; say(`${front(k.card)} wins the game`); }
      for (let i = 0, n = rivals; nuke && life > nuke && i < n; i++) { life -= nuke; if (table) { damage += table.knock(); sync(); } else damage += 40; say(`Pays ${nuke} life to knock out an opponent`); }
      if (burnNow >= 1) say(`Burn: ${Math.round(burnNow)} damage`);
      if (!table && shelf <= 0 && damage < goal) { say('Opponents have no library left'); damage = goal; }
      if (damage && !table) say(`${Math.floor(Math.min(damage, goal))} of ${goal} damage so far`);
      if (!won && damage >= goal) won = turn;
      if (turn <= 7) cards = (Math.max(0, gained) / turn) * 7;
      if (turn === 4 && short && !won) for (const l of [hand, waiting]) for (const c of l) if (!c.land && cost(c) <= sources) { const g = lacks(c); for (const i of hues) if (g & (1 << i)) stuck.add(HUES[i]); }
      if (!locked && stax >= LOCK_AT) locked = turn;
      if (bled.length && !won) pay('fill');
      // Nach einem großen Nachschub bleiben am Zugende sieben Karten.
      for (const c of fading) if (board.delete(c.id)) { leave(c); relics.push(c); }
      if (sated && hand.length > 7) { hand.sort((a, b) => staying(b) - staying(a)); for (const c of hand.splice(7)) if (/Creature/.test(c.type)) grave.push(c); else if (!c.land && !/Instant|Sorcery/.test(c.type)) relics.push(c); }
      sated = false;
      lastLife = life;
      if (doomed && replay && !won) {
        say(`Loses to ${doomed}`);
        if (!table) return false;
        life = Math.min(life, 0); encores = 0;
      }
      replay = encores > 0 && !won;
      if (replay) {
        encores--; turn--;
        // Wer immer wieder einen Extrazug schafft, gibt ihn nicht mehr her.
        if (++streak >= 6 && claims('turns', [], [])) { won = turn + 1; say('Takes every turn from now on'); }
      } else streak = 0;
      if (table) {
        open = Math.max(0, mana) + hold;
        while (hand.length > 7) { const c = hand.reduce((a, b) => (staying(b) < staying(a) ? b : a)); hand.splice(hand.indexOf(c), 1); if (/Creature/.test(c.type)) grave.push(c); else if (scribes && scribbled(c)) scrolls.push(c); }
      }
      return !won && turn < (table ? LAST_POD_TURN : LAST_TURN);
    };
    const end = (): Ending => {
      if (!log) watch?.(opening, Math.min(won || LAST_TURN, LAST_TURN));
      return { won: Math.min(won || LAST_TURN, LAST_TURN), locked, byCombo, mulligans, cards, burned, damage, stuck };
    };
    if (table) {
      const toughness = (c: Card) => size(c) + (c.butt ?? 0) + (counters.get(c) ?? 0) + anthem;
      const still = () => [...board].map((id) => cardById.get(id)!).filter((c) => c && !c.land && !/Creature|Instant|Sorcery/.test(c.type));
      const tokenPower = () => Math.max(0, power + fresh - [...bodies, ...freshBodies].reduce((x, c) => x + size(c) * (c.double ? 2 : 1), 0));
      const clearTokens = (k = 99) => {
        const all = tokens + freshTokens, gone = Math.min(all, k);
        if (gone <= 0) return;
        const share = gone / all, each = tokenPower() * share, old = tokens / all;
        power = Math.max(0, power - each * old); fresh = Math.max(0, fresh - each * (1 - old));
        tokens *= 1 - share; freshTokens *= 1 - share;
        for (const m of [kinOld, kinFresh]) for (const t in m) m[t] *= 1 - share;
        died(gone);
      };
      const lose = (c: Card) => {
        board.delete(c.id);
        if (!bodies.includes(c) && !freshBodies.includes(c)) {
          leave(c);
          if (c.stax) stax = Math.max(0, stax - STAX_POINTS[c.stax]);
          for (let i = sinks.length - 1; i >= 0; i--) if (sinks[i].card === c) sinks.splice(i, 1);
          for (const l of [gears, idle, wakers, clamps]) if (l.includes(c)) l.splice(l.indexOf(c), 1);
          for (const l of [walkers, crowns] as { card: Card }[][]) { const i = l.findIndex((x) => x.card === c); if (i >= 0) l.splice(i, 1); }
          if (!cmdIds.has(c.id)) relics.push(c);
        } else {
          // Auren gehen mit dem Träger verloren, Ausrüstung bleibt liegen.
          if (c === carrier()) for (const g of gears.splice(0)) { if (/Aura/.test(g.type)) board.delete(g.id); else if (g.gear!.equip !== undefined) idle.push(g); else gears.push(g); }
          died(1, c); leave(c);
          if (c.stax) stax = Math.max(0, stax - STAX_POINTS[c.stax]);
          const i = crowns.findIndex((x) => x.card === c);
          if (i >= 0) crowns.splice(i, 1);
          if (c.last) resolve({ on: 'now', of: '', ...c.last });
          if (c === pile) { pile = null; tax += 2; waiting.push(c); return; }
          if (!cmdIds.has(c.id) && !ghosts.has(c)) grave.push(c);
        }
        if (cmdIds.has(c.id)) { waiting.push(deck.commanders.find((x) => x.id === c.id)!); const own = waiting.at(-1)!; levy.set(own, (levy.get(own) ?? 0) + 2); }
      };
      const force = () => (power + fresh + anthem * (team() + freshBodies.length + freshTokens)) * times * ampFight;
      /** So viel verliert der Spieler durch Removal auf diese Karte. */
      const seen = (id: string) => board.has(id) || waiting.some((c) => c.id === id);
      const gaps = (co: (typeof combos)[number]) => co.ids.filter((id) => !seen(id)).length + co.needs.filter((l) => !l.some((c) => board.has(c.id))).length;
      const value = (c: Card) => fear(c, now) + 0.8 * ((harm.get(c) ?? 0) + (c.amp ? burnNow * (1 - 1 / c.amp[0]) : 0)) + (bodies.includes(c) || freshBodies.includes(c) ? (counters.get(c) ?? 0) + (c === carrier() && gears.length ? 4 + worn(c) : 0) : 0) +
        (c.stax ? STAX_POINTS[c.stax] * 8 : 0) + (combos.some((co) => co.ids.includes(c.id) && gaps(co) <= 1) ? 15 : 0);
      table.join({
        // Der Zug eines Gegners geht zu Ende: Norin kommt zurück, Rhystic Study und Sheoldred lösen aus.
        passing: () => {
          if (won || life <= 0) return 0;
          const was = burned;
          sync(); fired.clear(); busy = 0;
          for (const t of [...trigs]) if (t.on === 'turn' && t.rivals) { const often = t.rivals / DATA_RIVALS; for (let n = Math.floor(often + rand()); n > 0; n--) resolve(t); }
          for (const c of blinkers) { entered(c.type, 1, c.power); if (burned > was) say(`${front(c)} returns`); }
          return burned - was;
        },
        life: () => life, hurt: (n) => { life -= n; }, kill: () => { life = Math.min(life, 0); },
        won: () => won > 0, how: () => how, turn: () => turn, again: () => replay,
        hand: () => hand, open: () => open, mana: () => mana,
        spend: (c, price, own) => {
          hand.splice(hand.indexOf(c), 1); spent++;
          if (own) mana -= price; else { open -= price; purse = Math.min(purse, Math.max(0, open)); }
        },
        price: (c) => (payable(c) ? (gratis(c) ? 0 : cost(c)) : 99),
        creatures: () => team() + freshBodies.length + freshTokens,
        exposed: () => { let x = 1; if (moats.length) for (const c of moats) if (!c.gate && board.has(c.id)) x *= 1 - c.moat!; return x; },
        gates: () => (moats.length ? moats.filter((c) => c.gate && board.has(c.id)).map((c) => c.gate!) : []),
        purse: () => Math.max(mana, Math.floor(funds / 3)), pay: (n) => { mana = Math.max(0, mana - n); },
        ready: () => (lock.dazed ? 0 : freshBodies.length + freshTokens), team: () => Math.max(0, team() - weary), grip: () => grip,
        force, combos: () => combos.length > 0, chains: () => (chained.length ? chained.filter((c) => board.has(c.id)) : chained),
        signs: () => ({
          force: Math.max(0, force()), heat: burnNow, hand: hand.length, mana: sources, engines, stax, walkers: walkers.length, creatures: Math.max(0, team() + freshBodies.length + freshTokens),
          board: [...bodies, ...freshBodies, ...still()].reduce((x, c) => x + fear(c, now), 0),
          shown: combos.reduce((low, co) => Math.min(low, gaps(co)), 9),
        }),
        prey: (by) => {
          let best: Prey | null = null;
          const look = (c: Card) => { const x = value(c); if (!best || x > best.value) best = { card: c, value: x }; };
          if (!by.spares) for (const l of [bodies, freshBodies]) for (const c of l) if (!by.limit || toughness(c) <= by.limit) look(c);
          if (by.hitsStax) for (const c of still()) if (!by.spares || !/Planeswalker/.test(c.type)) look(c);
          return best;
        },
        bait: (most, nontoken) => {
          const list = [...bodies, ...freshBodies];
          if (!most && !nontoken && tokens + freshTokens >= 1) return { value: 1 };
          let best: Prey | null = null;
          for (const c of list) { const x = value(c); if (!best || (most ? x > best.value : x < best.value)) best = { card: c, value: x }; }
          return best;
        },
        stake: (kinds, limit) => (kinds.includes('c') ? [...bodies, ...freshBodies].reduce((x, c) => x + (!limit || toughness(c) <= limit ? size(c) + 0.4 * worth(c, now) : 0), 0) + tokenPower() + tokens + freshTokens : 0) +
          (kinds.includes('a') ? still().reduce((x, c) => x + 0.5 * worth(c, now) + (c.stax ? 4 : 0), 0) : 0),
        lose, trade: (n) => {
          const few = Math.min(n, tokens + freshTokens);
          clearTokens(few);
          for (let i = Math.round(n - few); i > 0; i--) {
            const c = [...bodies, ...freshBodies].filter((x) => !cmdIds.has(x.id)).sort((a, b) => worth(a, now) - worth(b, now))[0];
            if (c) lose(c);
          }
        },
        wiped: (kinds, limit) => {
          if (kinds.includes('c')) { for (const c of [...bodies, ...freshBodies]) if (!limit || toughness(c) <= limit) lose(c); clearTokens(); if (!bodies.length && !freshBodies.length) power = fresh = 0; }
          if (kinds.includes('a')) for (const c of still()) lose(c);
        },
        library: () => order.length - next, graves: () => grave.length + spent + scrap,
        mill, discard: (n) => { for (; n > 0 && hand.length; n--) { const [c] = hand.splice(worstCard(hand), 1); if (/Creature/.test(c.type)) grave.push(c); } },
      });
    }
    return { step, end };
  };

  return { start, hues };
}

/** Gehört eine Karte zu dieser Art? Neben Kartentypen auch Farben, „historic“ und „outlaw“. */
const isOf = (c: Card, k: string): boolean => {
  const color = COLORS[k.toLowerCase()];
  return color ? c.pips.includes(color) : k === 'Historic' ? /Artifact|Legendary|Saga/.test(c.type) : k === 'Multicolored' ? new Set(c.pips).size > 1
    : k === 'Colorless' ? !c.pips && !c.land : k === 'Outlaw' ? /Assassin|Mercenary|Pirate|Rogue|Warlock/.test(c.type) : c.type.includes(k);
};

/** Vereinfachte Dungeons: je Raum eine Wirkung. */
const MINE: Omit<Trigger, 'on' | 'of'>[] = [{}, { coins: 1, gold: 1 }, { per: 1, hit: 3, drain: 1 }, { cards: 1 }];
const UNDERCITY: Omit<Trigger, 'on' | 'of'>[] = [{ cards: 1 }, { power: 2 }, { per: 5, hit: 5 }, { cards: 1 }, { bodies: 1, power: 6 }];

const front = (c: Card) => c.name.split(' // ')[0];
/** Trifft am Tisch etwas. Torment of Hailfire zählt als Removal, tut das aber nicht. */
const aims = (c: Card) => Boolean(c.removal) && c.kill?.[0] !== 5;
const STEADY = ['brims', 'clamp', 'relight', 'divine', 'ascends', 'venom', 'echo', 'regrow', 'tops', 'rout', 'routs', 'stiff', 'march', 'mirror', 'horde', 'acres', 'sprout', 'outlet', 'again', 'anthem', 'amp', 'plus', 'least', 'haste', 'quick', 'twice',
  'doubleTokens', 'cheaper', 'lends', 'twin', 'flock', 'burn', 'loot', 'draw', 'power', 'grow', 'ramp', 'arms', 'stash', 'encore', 'ninja', 'ninjas', 'star', 'prism', 'flat', 'walk', 'cascade', 'grants', 'myriad', 'doubleX', 'maker', 'hoard', 'baker', 'pantry', 'quest', 'awaken', 'gratis', 'even', 'banner', 'sinks', 'spend', 'sale', 'raze', 'tithe', 'wins', 'revive', 'piles', 'toss', 'wheel', 'saga', 'chatter', 'stirs', 'forges', 'broods', 'unbury', 'recast', 'blitz', 'affin', 'storms', 'casualty', 'feast', 'evokes', 'rises', 'undying', 'eases', 'staff', 'mimic', 'prolific', 'keeps', 'smelt', 'topcast'] as const satisfies readonly (keyof Card)[];
/** Mana, das eine Karte jeden Zug selbst macht. */
const dork = (c: Card) => (c.flow || c.lays ? 0 : c.ramp ?? 0);
/** Zählt Mengen eines Zuges zusammen und fasst gleiche Sätze hintereinander zusammen. */
export function tidy(events: string[]): string[] {
  const out: { text: string; n: number; times: number }[] = [];
  for (const x of events) {
    const m = /^(Takes about|Mills) (\d+) (permanent|card)s? from opponents/.exec(x);
    const text = m ? `${m[1]} # ${m[3]}` : x, last = m ? out.find((o) => o.text === text) : out.at(-1);
    if (last && m) last.n += Number(m[2]);
    else if (last?.text === text && !/^Land: /.test(x)) last.times++;
    else out.push({ text, n: m ? Number(m[2]) : 0, times: 1 });
  }
  return out.map(({ text, n, times }) => (n ? `${text.replace('#', String(n))}${n === 1 ? '' : 's'} from opponents` : times > 1 ? `${text} (${times} times)` : text));
}
const HUES = 'WUBRG';
const maskOf = (colors: string) => [...colors].reduce((m, h) => m | (1 << HUES.indexOf(h)), 0);
/** Farbbedarf einer Karte je Farbgruppe, kleine Gruppen zuerst: {W}{U} braucht je eine Quelle und zusammen zwei. Hybride zählen nicht, sie gehen fast immer. */
const groupCache = new WeakMap<Card, [number, number][]>();
const groupsOf = (c: Card): [number, number][] => {
  let x = groupCache.get(c);
  if (!x) {
    const need = [...HUES].map((h) => c.pips.split(h).length - 1), all = maskOf(c.pips);
    x = [];
    for (let g = 1; g < 32; g++) if ((g & all) === g) x.push([g, need.reduce((s, n, i) => s + (g & (1 << i) ? n : 0), 0)]);
    x.sort((a, b) => popcount(a[0]) - popcount(b[0]));
    groupCache.set(c, x);
  }
  return x;
};
const popcount = (n: number): number => (n ? (n & 1) + popcount(n >> 1) : 0);
/** Welche Karten eine Massenrückholung trifft. */
const revives = (by: Card) => (c: Card) => !c.land && !/Instant|Sorcery/.test(c.type) && (!by.revive || by.revive.split('|').some((k) => c.type.includes(k)));
/** Ungefährer Wert einer einzelnen Wirkung. */
const impact = (e: Omit<Trigger, 'on' | 'of'>) => (e.hit ?? 0) + (e.power ?? 0) * 2.5 + (e.bodies ?? 0) * 0.5 + (e.cards ?? 0) * 5 + (e.turns ?? 0) * 40 - (e.toss ?? 0) * 3 + (e.soil ?? 0) * 3 + (e.coins ?? 0) * 3 + (e.food ?? 0) + (e.clue ?? 0) * 3 + (e.lay ?? 0) * 4 + (e.xp ?? 0) * 1.5 + (e.upkeep ? 4 : 0) + (e.copy ?? 0) * 8 + (e.regain ? 8 : 0) + (e.tempt ?? 0) * 3 + (e.venture ?? 0) * 3 + (e.lead ? 12 : 0) + (e.rads ?? 0) + (e.recite ? 8 : 0) + Math.abs(e.hulk ?? 0) * 2 + (e.phase ? 10 : 0) + (e.plow ?? 0) * 3 - (e.sac ? 2 : 0) - (e.eats ? e.eats[1] * 1.5 : 0) + (e.seek ? 12 : 0) + (e.fetch ? 8 : 0) + (e.loyal ?? 0) + (e.put ? 10 : 0) + (e.find ? 6 : 0) + (e.peek ? 8 : 0) + (e.lucky ? 12 : 0) + (e.explore ? 3 : 0) + (e.raise ? 1 : 0) +
  (e.strip ?? 0) * 1.5 + (e.venom ?? 0) * 4 + (e.mill ?? 0) * 0.3 + (e.heal ? 0.5 : 0) + (e.dbl ? 4 : 0) + (e.dupe ? 4 * e.dupe[2] : 0) + (e.rout ? (e.rout[0] < 0 ? 8 : e.rout[0]) * (e.rout[1] ? 1 : 0.4) : 0);
/** Karten, die schon aus dem Graveyard gespielt werden. */
const second = new WeakSet<Card>();
/** Kopien durch Storm und das zweite Mal durch Flashback, je Karte nur einmal angelegt. */
const memo = (make: (c: Card) => Card) => { const known = new WeakMap<Card, Card>(); return (c: Card) => { let x = known.get(c); if (!x) known.set(c, (x = make(c))); return x; }; };
/** Artefakte, die Mana machen (Moonsilver Key). */
const makesMana = (c: Card) => Boolean(c.ramp || c.burst || c.lion);
/** Lohnt sich eine Kopie dieses Zaubers? */
const copyable = (c: Card) => /Instant|Sorcery/.test(c.type) && !c.counter && ((c.draw ?? 0) >= 1 || Boolean(c.tutor || c.burn || c.extraTurn || c.maker || (c.burst ?? 0) >= 2 || (c.raise && c.mv > 1) || (c.now && c.mv > 2) || (c.x && !c.x.find)));
const stormCopy = memo((c) => ({ ...c, storm: undefined }));
/** Ein X-Zauber mit festem X als gewöhnliche Karte. */
const solids = new WeakMap<Card, Card[]>();
const solid = (c: Card, k: number): Card => {
  const known = solids.get(c) ?? [];
  if (!known.length) solids.set(c, known);
  return (known[k] ??= fix(c, k));
};
const fix = (c: Card, k: number): Card => {
  const x = c.x!, v: Card = { ...c, x: undefined };
  if (x.power) v.marks = Math.floor(x.power * k);
  if (x.bodies) { v.bodies = Math.min(40, Math.floor(x.bodies * k)); if (!/Creature/.test(c.type)) v.power = v.bodies * (x.might! < 0 ? k : x.might!); }
  else if (x.tall) { v.bodies = 1; if (!/Creature/.test(c.type)) v.power = k; }
  if (x.cards) { v.draw = undefined; v.now = { cards: Math.floor(x.cards * k) }; }
  if (x.burn) v.burn = [x.burn * k, x.burn >= 3 ? (x.burn / 3) * k : k];
  if (x.ramp) v.ramp = Math.round(x.ramp * k);
  if (x.raise !== undefined) v.raise = [k, 99, x.raise];
  if (x.mill) v.rout = [k, x.mill === 2 ? 1 : 0];
  if (x.wave) v.wave = k;
  return v;
};
/** Dieselbe Karte noch einmal aus dem Graveyard, z. B. mit Iroh. */
const echoed = memo((c) => { const x: Card = { ...c, flashback: undefined, ...(/Lesson/.test(c.type) ? { mv: 1, pips: '' } : {}) }; second.add(x); return x; });
/** Große Artefakte und Verzauberungen, die Bello zu Kreaturen macht. */
const stirred = (c: Card, least: number) => !c.land && c.mv >= least && /Artifact|Enchantment/.test(c.type) && !/Creature|Equipment|Aura/.test(c.type);
/** Lohnt sich Blitz? Nur, wenn die Kreatur schon beim Eintreten oder Sterben etwas bringt. */
const rushes = (c: Card) => Boolean(c.now || c.burn || c.strip || c.legacy || c.mill || c.raise || (c.draw && c.draw < 1.5) || c.trig?.some((t) => t.on === 'dies' || (t.on === 'turn' && t.war)));
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const fromGrave = memo((c) => ({ ...c, mv: c.flashback!, pips: '', flashback: undefined }));
/** Stax, der das Enttappen verhindert: Winter Orb, Static Orb, Stasis. */
/** Wirkt zu Beginn des eigenen Zugs. */
const dawns = (t: Trigger) => t.on === 'turn' && Boolean(t.early) && !t.rivals && !t.fight && !t.tap && !t.many;
const chokes = (c: Card) => c.lock?.wake !== undefined || c.lock?.lands !== undefined || c.lock?.rest !== undefined || (c.lock?.mana ?? 0) >= 0.5;
/** Wert einer Karte ohne den Teil, der vom Zug abhängt. */
const steady = (c: Card) =>
  (c.power ?? 0) + Math.max(0, c.marks ?? 0) + (c.legacy ?? 0) + (c.swells ? 6 : 0) + (c.probe ? 4 : 0) + (c.clamp ? 7 : 0) + (c.brims ? 8 : 0) + (c.rally ?? 0) + (c.grow ?? 0) * 3 + (c.finisher ?? 0) * 3 + 
  (c.trig ?? []).reduce((s, t) => s + ((t.hit ?? 0) * (t.rivals ?? 1) + (t.power ?? 0) + (t.each ?? 0) * 3 + (t.put ? 4 : 0) + (t.by ? 4 : 0) + (t.might ? 3 : 0) + (t.loot ? 5 : 0) + (t.raise ? 4 : 0) + (t.coins ?? 0) * 2 + (t.food ?? 0) * 0.5 + (t.clue ?? 0) * 1.5 + (t.heal ? 0.5 : 0) + (t.splits ? 4 : 0) + (t.flare ?? 0) * 3 + (t.steps ? 6 : 0) + (t.strip ?? 0) * 1.5 + (t.spoils ? 6 : 0) + (t.venom ?? 0) * 4 + (t.dbl ? 3 : 0) + (t.rout ? (t.rout[0] < 0 ? 8 : t.rout[0]) * (t.rout[1] ? 1 : 0.4) : 0) + (t.proliferate ?? 0) + (t.soil ?? 0) * 2 + (t.find ? 5 : 0) + (t.lay ?? 0) * 3 + (t.xp ?? 0) * 1.5 + (t.upkeep ? 3 : 0) + (t.copy ?? 0) * 4 + (t.regain ? 4 : 0) + (t.tempt ?? 0) * 2 + (t.venture ?? 0) * 2 + (t.rads ?? 0) + (t.recite ? 4 : 0) + Math.abs(t.hulk ?? 0) + (t.phase ? 6 : 0) + (t.plow ?? 0) * 2) * 2 * (t.on === 'ping' ? 1.5 : 1) + (t.cards ?? 0) * 3 - Math.min(3, t.toss ?? 0) * 2, 0) +
  (c.saga ?? []).reduce((s, e) => s + (e ? Math.min(12, impact(e)) * 0.8 : 0), 0) + (c.chatter ? 6 : 0) + (c.stirs ? 10 : 0) + (c.forges ? 3 : 0) + (c.broods ? 6 : 0) + (c.offspring ? 2 : 0) + (c.unbury ? 4 + 3 * c.unbury.length : 0) + (c.recast ? 8 : 0) + (c.blitz ? 8 : 0) + (c.affin ? 6 : 0) + (c.storms ? 10 : 0) + (c.casualty ? 8 : 0) + (c.feast ? 3 : 0) + (c.eases ? 4 : 0) + (c.staff ? 4 : 0) + (c.mimic ? 4 : 0) + (c.prolific ? 4 : 0) + (c.keeps ? 2 : 0) + (c.evokes ? 8 : 0) + (c.rises ? 1 : 0) + (c.undying ? 1 : 0) +
  (c.cascade ?? 0) * 8 + (c.grants ? 10 : 0) + (c.doubleX ? 6 : 0) + (c.maker ? 5 : 0) + (c.hoard ? 3 : 0) + (c.baker ? 4 : 0) + (c.pantry ? 3 : 0) + (c.quest ? 6 : 0) + (c.awaken ? 4 : 0) + (c.gratis ? (c.gratis[0] ? 14 : 40) : 0) + (c.even ? 8 : 0) + (c.banner ? 8 : 0) + (c.sinks ? 3 : 0) + (c.raze ? 2 : 0) + (c.wins ? 8 : 0) + (c.piles ? 4 : 0) + (c.revive !== undefined ? 6 : 0) + (c.spend ? 8 : 0) + (c.sale ? 6 : 0) + (c.myriad ? 2 + (c.power ?? 2) * 1.5 : 0) + Math.min(5, c.rewind ?? 0) * 1.5 + (c.walk ? 2 + 1.5 * Math.max(...c.walk[1].map(([, e]) => Math.min(12, impact(e)))) : 0) + (c.encore ?? 0) * 7 + (c.star ? 5 * c.star[1] : 0) + (c.now ? 3 : 0) + (c.prism || c.flat ? 8 : 0) + (c.ninjas ? 4 : 0) + (c.burn?.[0] ?? 0) * 0.6 + (c.anthem ?? 0) * 4 + (c.haste ?? 0) * 2 + (c.quick ?? 0) * 2 + (c.twice ?? 0) * 6 + (c.amp ? c.amp[0] * 3 : 0) + (c.plus ? c.plus[0] * 3 : 0) + (c.least ? 5 : 0) + (c.loot ? 12 : 0) + (c.again ? 6 : 0) + (c.outlet ? 2 : 0) + (c.lends ? 7 : 0) + (c.crew || c.taps || c.pump ? 4 : 0) + (c.wake !== undefined ? 3 : 0) + (c.twin ? 6 : 0) + (c.surge ? 3 : 0) + (c.flock || c.untaps ? 6 : 0) + (c.gear ? c.gear.up * (c.gear.per ? 3 : 1) * 1.5 + (c.gear.twice ? 9 : 0) + (c.gear.haste ? 2 : 0) + 1 : 0) + (c.arms ? 6 : 0) + (c.echo ? 5 : 0) + (c.acres ?? 0) * 2 + (c.tops ? 3 : 0) + (c.regrow ? 2 : 0) + (c.stash ?? 0) * 2 + (c.sprout ? 4 + c.sprout[1] * 5 : 0) + (c.alone ? 2 : 0) + (c.venom ?? 0) * 2 + (c.toxic ?? 0) * 3 + (c.fan ? 8 : 0) + (c.mirror ? 8 : 0) + (c.stiff ? 6 : 0) + (c.horde ? 6 : 0) + (c.harvest ? 5 : 0) + (c.routs ? 5 : 0) + (c.rout ? (c.rout[0] < 0 ? 12 : c.rout[0]) * (c.rout[1] ? 0.8 : 0.3) : 0) + (c.refund ? 4 : 0) + (c.infect ? (c.power ?? 0) * 2 : 0) + (c.strip ?? 0) * 1.5 + (c.armed ? c.armed[0] * 3 : 0) + (c.double ? c.power ?? 0 : 0) + (c.swift ? 1 : 0) + (c.raise && /Creature/.test(c.type) ? 3 : 0) + (c.doubleTokens ?? 0) * 3 + (c.overrun ? 12 : 0) + (c.cheat ?? 0) * 8;
/** Underworld Breach wird am Ende des Zuges geopfert. */
const fades = (c: Card) => Boolean(c.now?.recite) && /Enchantment/.test(c.type);
/** Karten, deren Kartenvorteil schon an anderer Stelle gespielt wird: über Auslöser, Gratis-Zauber, Karten von oben, Wheels, Kampf, Kapitel oder wie bei Meren. */
const drawsElsewhere = (c: Card) => Boolean(c.clamp || c.earns || c.now?.cards || c.trig?.some((t) => t.cards || t.raise?.[2] === -1) || c.walk?.[1].some(([, e]) => e.cards) || c.cascade || c.grants || c.refund ||
  c.tops || c.topcast || c.bleed || c.wheel || c.stirs || c.blitz || c.sinks?.some(([, , e]) => e.eats && e.cards) || c.saga?.some((e) => e?.cards));
/** Karten sofort beim Eintreten, auch für Kopien. */
const bounty = (c: Card) => (c.draw && c.draw < 1.5 && !drawsElsewhere(c) ? Math.round(c.draw * 2) : 0);
const reverse = (c: Card) => c.name.split(' // ')[1] ?? c.name;
/** Bleibt liegen und zieht jeden Zug eine Karte. */
export const drawsAlone = (c: Card) => (c.draw ?? 0) >= 1.5 && !/Instant|Sorcery/.test(c.type) && !drawsElsewhere(c);
const worths = new WeakMap<Card, number>();
export const worth = (c: Card, turn: number) => {
  let x = worths.get(c);
  if (x === undefined) worths.set(c, (x = steady(c)));
  return x + (c.draw ?? 0) * (turn < 7 ? 3 : 1) + (turn < 6 ? (c.ramp ?? 0) * 2 + (c.cheaper?.[0] ?? 0) * 5 : 0);
};
const DREAD: Partial<Record<NonNullable<Card['gc']>, number>> = { advantage: 5, combo: 5, disruption: 4, tutor: 3 };
/** So sehr fürchten die anderen eine Karte: ihr Wert im Spiel, dazu alles, was eine Partie kippt, ohne selbst anzugreifen. */
export const fear = (c: Card, turn: number) => worth(c, turn) + (DREAD[c.gc!] ?? 0) + (c.bleed ? 12 : 0) + (c.wakes === 'all' ? 7 : 0) + (c.extraTurn ? 7 : 0) + ((c.finisher ?? 0) >= 0.7 ? 5 : 0) +
  ((c.draw ?? 0) >= 1.5 && !/Instant|Sorcery/.test(c.type) ? (turn < 8 ? 6 : 2) : 0);
