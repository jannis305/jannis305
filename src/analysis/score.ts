import { isCedh, type Cedh } from './isCedh';
import type { Card, Combo, Deck } from '../types';
import { minBracket, withPace, type BracketResult, type Pace } from '../rules/brackets';
import { rateCommander, withCommander, type CommanderResult } from './commander';
import type { SimResult } from './simulate';
import { discount, favorites } from './turns';
import { scales } from './triggers';
import { STAX_POINTS } from './stax';
import { asFourPlayers, AXES, BANDS, MAX_ADJUST, STAX_PLAN, type AxisKey, type Settings } from './weights';

export interface Driver { name: string; value: number }
export interface AxisResult { score: number; drivers: Driver[]; note: string }
/** Manakurve und Farbquellen. `have` zählt andere Quellen halb, `need` ist der Bedarf nach Farbsymbolen. */
export interface Mana { curve: number[]; colors: { color: string; share: number; lands: number; others: number; have: number; need: number }[] }
export interface Analysis {
  mana: Mana;
  axes: Record<AxisKey, AxisResult>;
  sim: SimResult;
  stax: { score: number; plan: boolean; drivers: Driver[] };
  /** Bester Commander und die Punkte, die er bringt. */
  commander: (CommanderResult & { points: number }) | null;
  /** Berechnet samt Commander, ohne Handkorrektur. */
  raw: number;
  bracket: BracketResult;
  /** z. B. "3+". */
  fine: string;
  playsLike: number;
  counts: { lands: number; ramp: number; draw: number; tutors: number; removal: number; counters: number; wipes: number; protection: number; gameChangers: number; avgMv: number; staxAnswers: number };
  combos: Combo[];
  /** Karten, deren Wirkung die Bewertung nicht kennt. Kreaturen zählen dann nur als Angreifer. */
  unread: string[];
  /** Karten, die mit mehr Gegnern stärker werden, Commander zuerst. */
  scaling: string[];
  cardCount: number;
  /** cEDH oder nicht, und was dafür fehlt. */
  cedh: Cedh;
}

const clamp = (x: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, x));
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
/** Abnehmender Nutzen: bei `half` ist die Hälfte erreicht. */
const sat = (x: number, half: number) => (x <= 0 ? 0 : 100 * (1 - 0.5 ** (x / half)));
/** Unabhängige Anteile, die sich ergänzen, ohne 100 zu überschreiten. */
const either = (...xs: number[]) => 100 * (1 - xs.reduce((p, x) => p * (1 - clamp(x) / 100), 1));

const EFFECTS = ['fortune', 'brims', 'clamp', 'relight', 'onslaught', 'divine', 'ascends', 'last', 'eases', 'staff', 'mimic', 'prolific', 'keeps', 'idle', 'piles', 'rainbow', 'wheel', 'double', 'link', 'swift', 'shifter', 'mutate', 'flips', 'ripens', 'saga', 'chatter', 'stirs', 'forges', 'offspring', 'broods', 'unbury', 'recast', 'blitz', 'affin', 'storms', 'casualty', 'feast', 'evokes', 'rises', 'undying', 'raze', 'wins', 'revive', 'sinks', 'taps', 'spend', 'sale', 'gratis', 'plague', 'even', 'banner', 'walk', 'relands', 'nuke', 'rewind', 'cascade', 'grants', 'storm', 'myriad', 'ramp', 'burst', 'draw', 'tutor', 'removal', 'counter', 'wipe', 'protect', 'stax', 'mld', 'extraTurn', 'finisher', 'grow', 'dig', 'clone', 'flicker', 'doubles', 'etbPayoff', 'freebie', 'swell', 'trig', 'anthem', 'haste', 'quick', 'twice', 'overrun', 'doubleTokens', 'cheaper', 'cheat', 'burn', 'x', 'doubleX', 'maker', 'hoard', 'baker', 'pantry', 'quest', 'awaken', 'amp', 'plus', 'least', 'blink', 'loot', 'mill', 'dredge', 'bury', 'raise', 'mutRaise', 'outlet', 'again', 'marks', 'legacy', 'swells', 'rally', 'probe', 'orLand', 'bloom', 'lends', 'wake', 'untaps', 'twin', 'crew', 'pump', 'surge', 'flock', 'gear', 'armed', 'arms', 'weaves', 'bolster', 'fire', 'alone', 'bodies', 'echo', 'acres', 'regrow', 'tops', 'stash', 'sprout', 'strip', 'toxic', 'venom', 'proliferate', 'infect', 'aims', 'fan', 'refund', 'rout', 'routs', 'stiff', 'march', 'mirror', 'haunts', 'horde', 'harvest', 'lighter', 'cut', 'forks', 'encore', 'ninja', 'ninjas', 'wakes', 'star', 'now', 'prism', 'flat', 'lush'] as const;

/** Liest die App irgendeine Wirkung dieser Karte? */
export const readable = (c: Card) => EFFECTS.some((k) => c[k] !== undefined);

/** Ein Lock ist noch kein Sieg: So viele Turns braucht er, um das Spiel zu entscheiden. */
const LOCK_TO_WIN = 2;

export function analyze(deck: Deck, settings: Settings, sim: SimResult, pace?: Pace): Analysis {
  const ids = new Set(deck.commanders.map((c) => c.id));
  const all: { card: Card; qty: number; cmd: boolean }[] = [
    ...deck.commanders.map((card) => ({ card, qty: 1, cmd: true })),
    ...deck.main.filter((d) => !ids.has(d.card.id)).map((d) => ({ ...d, cmd: false })),
  ];
  const f = settings.fine;
  const sum = (fn: (c: Card, cmd: boolean) => number | undefined) =>
    all.reduce((s, { card, qty, cmd }) => s + (fn(card, cmd) ?? 0) * qty, 0);
  const count = (fn: (c: Card) => unknown) => all.reduce((s, { card, qty }) => s + (fn(card) ? qty : 0), 0);
  const drivers = (fn: (c: Card, cmd: boolean) => number | undefined, n = 6): Driver[] =>
    all.map(({ card, cmd }) => ({ name: card.name, value: fn(card, cmd) ?? 0 }))
      .filter((d) => d.value > 0).sort((a, b) => b.value - a.value).slice(0, n);

  const lands = count((c) => c.land);
  const spells = all.filter((d) => !d.card.land);
  const spellCount = spells.reduce((s, d) => s + d.qty, 0) || 1;
  const avgMv = spells.reduce((s, d) => s + d.card.mv * d.qty, 0) / spellCount;

  // Stax
  const staxOf = (c: Card, cmd: boolean) => (c.stax ? STAX_POINTS[c.stax] * (cmd ? 3 : 1) : 0);
  const staxRaw = sum(staxOf);
  const staxTutors = Math.min(1.25, 1 + sum((c) => c.tutor) * 0.03);
  const parity = Math.min(1.15, 0.9 + count((c) => !c.land && c.ramp && c.mv <= 2) * 0.03);
  // Einzelne Stax-Karten sind noch kein Plan, deshalb zählen erst Punkte über 2.
  const staxScore = Math.round(clamp(sat(Math.max(0, staxRaw - 2) * staxTutors * parity, 6)));
  const staxPlan = staxScore >= STAX_PLAN;

  // Tempo
  const typical = asFourPlayers(sim.typical, sim.players);
  const lead = sim.lock === null || !staxPlan ? 0 : Math.max(0, typical - sim.lock - LOCK_TO_WIN);
  const effective = Math.max(3, typical - lead * Math.min(1, sim.lockShare * 1.4) * settings.stax);
  const speed = clamp(((12.3 - effective) / 8.8) * 100);
  // Kostensenker zählen so weit als Ramp, wie sie zu den Zaubern im Deck passen.
  const casts = all.filter((d) => !d.card.land);
  const taste = favorites(casts.map((d) => d.card));
  const saves = (c: Card) => (c.cheaper ? casts.reduce((x, d) => x + d.qty * discount(c, d.card, taste), 0) / Math.max(1, casts.reduce((x, d) => x + d.qty, 0)) : 0);
  const rampOf = (c: Card) => {
    const v = (c.land ? (c.ramp ?? 0) : (c.ramp ?? 0) + (c.burst ?? 0) * 0.8 + saves(c) + (c.lends ? 2 : 0));
    return v ? (v * 2.2) / (1 + c.mv) : 0;
  };
  const tempo = clamp(speed * 0.7 + sat(sum(rampOf) * f.ramp, 10) * 0.3);

  // Konstanz
  const tutorOf = (c: Card) => (c.tutor ? c.tutor * Math.max(0.5, 1.4 - c.mv * 0.13) * f.tutor : 0);
  const draws = (c: Card) => (c.draw ?? 0) * Math.min(1.5, c.drip ?? 1);
  const drawOf = (c: Card, cmd: boolean) => draws(c) * Math.max(0.5, 1.3 - c.mv * 0.1) * (cmd ? 2.5 : 1);
  // Karten mit Land auf der Rückseite zählen als Dreiviertelland.
  const mana = manaBase(deck, all, lands + count((c) => c.orLand) * 0.75, avgMv, lands);
  const consistency = sat(sum(tutorOf), 4.5) * 0.57 + mana.score * 0.43;
  // Halb nach Karten in der Liste, halb danach, was in den Testpartien wirklich ankommt.
  const cardFlow = sat(sum(drawOf), 8) * 0.5 + sat(sim.cards, 5) * 0.5;

  // Siegwege
  const cmdNames = new Set(deck.commanders.map((c) => c.name));
  const comboOf = (c: Combo) =>
    (c.twoCard ? 55 : c.cards.length + c.extra <= 3 ? 38 : 20) * clamp(1.25 - c.mana * 0.05, 0.5, 1.2) *
    (c.cards.some((n) => cmdNames.has(n)) ? 1.35 : 1);
  const winCombos = deck.combos.filter((c) => c.wins).sort((a, b) => comboOf(b) - comboOf(a));
  const comboScore = clamp(
    ((winCombos[0] ? comboOf(winCombos[0]) : 0) + (winCombos.length > 1 ? sat(winCombos.length - 1, 5) * 0.3 : 0)) * f.combo);
  // Massen-Reanimation entscheidet Spiele, als Commander ist sie immer verfügbar.
  const massRaise = (c: Card) => (c.mutRaise ?? c.raise ?? [0])[0] >= 3;
  const finishOf = (c: Card, cmd = false) => (c.finisher ?? (massRaise(c) || c.legacy || c.swells ? 0.7 : 0)) * (cmd && massRaise(c) ? 3 : 1) + (c.extraTurn ? 0.4 : 0);
  const finish = sat(sum(finishOf), 5) * 0.6;
  const lockScore = staxPlan ? clamp(staxScore * 0.75 * settings.stax) : 0;
  // Wer den Tisch vor allem mit Burn leert, hat einen Siegweg, den Blocker nicht aufhalten.
  const burnScore = clamp((sim.burnShare - 0.25) * 70);
  // Wer im Kampf gewinnt, bekommt das schon beim Tempo. Hier noch einmal gezählt passte es schlechter zu den Angaben der Spieler.
  const wins = either(comboScore, finish, lockScore, burnScore);

  // Interaktion
  const interOf = (c: Card) =>
    (c.removal ?? 0) * f.removal + (c.counter ?? 0) * 1.15 * f.counter + (c.wipe ?? 0) * 1.2 * f.wipe + (c.protect ?? 0) * 0.6;
  const interaction = sat(sum(interOf), 9);

  // Kartenstärke. Tutoren und Kartenvorteil zählen schon bei Konstanz, daher weniger.
  const gcValue = { fastmana: 1.2, tutor: 0.7, advantage: 0.8, disruption: 1, combo: 1, other: 0.8 };
  const powerOf = (c: Card) => (c.gc ? gcValue[c.gc] * f.gameChanger : 0) + (c.extraTurn ? 0.5 : 0) + (c.mld ? 0.8 : 0);
  const power = sat(sum(powerOf), 4);

  const comboDrivers = winCombos.slice(0, 4).map((c) => ({ name: c.cards.join(' + '), value: comboOf(c) / 20 }));
  const t = (x: number) => (x >= 16 ? '15+' : String(x));
  const [removal, counters, wipes] = [count((c) => c.removal), count((c) => c.counter), count((c) => c.wipe)];
  const answers = [removal && `${removal} removal`, counters && plural(counters, 'counterspell'), wipes && plural(wipes, 'board wipe')].filter(Boolean).join(', ');
  const axes: Record<AxisKey, AxisResult> = {
    tempo: {
      score: tempo, drivers: drivers(rampOf),
      note: lead > 0 ? `Locks from about T${sim.lock}, wins around T${t(sim.win[1])}` : `Usually wins T${t(sim.win[0])}${sim.win[0] === sim.win[2] ? '' : `–${t(sim.win[2])}`}${sim.early < sim.win[0] ? `, fast games T${sim.early}` : ''}`,
    },
    consistency: { score: consistency, drivers: drivers(tutorOf), note: mana.note },
    cards: { score: cardFlow, drivers: drivers(drawOf), note: `${sim.cards.toFixed(1)} extra cards by T7` },
    wins: {
      score: wins,
      drivers: [...comboDrivers, ...drivers(finishOf, 4)].slice(0, 6),
      note: winCombos.length ? `${winCombos.length} combo${winCombos.length > 1 ? 's' : ''} found` : burnScore >= 15 ? 'Wins mostly with burn' : deck.commanders.some(massRaise) ? 'Wins with mass reanimation' : sim.win[1] < 10 ? 'Wins in combat, no combo' : 'No winning combo found',
    },
    interaction: { score: interaction, drivers: drivers(interOf), note: answers || 'No answers found' },
    power: { score: power, drivers: drivers(powerOf), note: `${plural(count((c) => c.gc), 'Game Changer')}` },
  };
  for (const k of AXES) axes[k].score = Math.round(clamp(axes[k].score));

  const share = normalizeAxes(settings.axes);
  const base = Math.round(AXES.reduce((s, k) => s + axes[k].score * share[k], 0));
  const cmd = rateCommander(deck.commanders, all);
  const raw = cmd ? withCommander(base, cmd.effect, settings.commander) : base;
  const bracket = withPace(minBracket(all.map((d) => d.card), deck.combos), pace);

  return {
    axes, sim, raw, bracket, mana: mana.shape, commander: cmd && { ...cmd, points: raw - base }, ...grade(raw, bracket.min),
    stax: { score: staxScore, plan: staxPlan, drivers: drivers(staxOf, 8) },
    counts: {
      lands, avgMv,
      ramp: count((c) => !c.land && (c.ramp || c.burst || c.lends || saves(c) >= 0.25)), draw: count((c) => draws(c) >= 0.8), tutors: count((c) => c.tutor),
      removal, counters, wipes,
      protection: count((c) => c.protect), gameChangers: count((c) => c.gc), staxAnswers: count((c) => c.hitsStax || c.counter),
    },
    combos: deck.combos,
    unread: spells.map((d) => d.card).filter((c) => !readable(c) && !deck.combos.some((x) => x.wins && x.cards.includes(c.name))).map((c) => c.name),
    scaling: all.filter((d) => scales(d.card)).map((d) => d.card.name.split(' // ')[0]),
    cardCount: all.reduce((s, d) => s + d.qty, 0),
    cedh: isCedh(deck.commanders, deck.main, raw),
  };
}

/** Rechnet die Regler auf zusammen 1 um. Stehen alle auf 0, zählt alles gleich. */
export function normalizeAxes(axes: Settings['axes']): Record<AxisKey, number> {
  const total = AXES.reduce((s, k) => s + Math.max(0, axes[k]), 0);
  return Object.fromEntries(AXES.map((k) => [k, total ? Math.max(0, axes[k]) / total : 1 / AXES.length])) as Record<AxisKey, number>;
}

export const adjusted = (raw: number, adjust: number) => clamp(raw + clamp(adjust, -MAX_ADJUST, MAX_ADJUST));

/** Feinstufe und gefühltes Bracket samt Handkorrektur. */
export const graded = (a: Analysis, adjust: number) => grade(adjusted(a.raw, adjust), a.bracket.min);

/** Feinstufe innerhalb des offiziellen Brackets und gefühltes Bracket nach Punkten. */
export function grade(points: number, min: number): { fine: string; playsLike: number } {
  let band = BANDS.length - 2;
  while (band > 0 && points < BANDS[band]) band--;
  const playsLike = band + 2;
  const pos = (points - BANDS[band]) / (BANDS[band + 1] - BANDS[band]);
  const sign = playsLike < min ? '−' : playsLike > min ? '+' : pos < 1 / 3 ? '−' : pos > 2 / 3 ? '+' : '';
  return { fine: `${min}${sign}`, playsLike };
}

function manaBase(deck: Deck, all: { card: Card; qty: number }[], lands: number, avgMv: number, shown = lands) {
  const cheapRamp = all.reduce((s, d) => s + (!d.card.land && (d.card.ramp || d.card.burst) && d.card.mv <= 2 ? d.qty : 0), 0);
  const want = clamp(31 + avgMv * 2.2 - cheapRamp * 0.45, 26, 40);
  const missing = Math.max(0, want - lands);
  const landScore = clamp(100 - missing * 9 - Math.max(0, lands - want - 4) * 5);

  const colors = [...new Set(deck.commanders.flatMap((c) => [...c.ci]))];
  const pips: Record<string, number> = {};
  for (const { card, qty } of all) for (const p of card.pips) pips[p] = (pips[p] ?? 0) + qty;
  const total = Object.values(pips).reduce((a, b) => a + b, 0) || 1;
  let colorScore = 100;
  let worst = '';
  const sources = colors.map((color) => {
    const from = (land: boolean) => all.reduce((s, d) => s + (d.card.makes?.includes(color) && Boolean(d.card.land) === land ? d.qty : 0), 0);
    const share = (pips[color] ?? 0) / total;
    const s = { color, share, lands: from(true), others: from(false), have: from(true) + from(false) * 0.5, need: 12 + 14 * share };
    const fit = clamp((s.have / s.need) * 100);
    if (fit < colorScore) { colorScore = fit; worst = color; }
    return s;
  });
  const curve = Array<number>(8).fill(0);
  for (const { card, qty } of all) if (!card.land) curve[Math.min(card.mv, 7)] += qty;
  const tapped = all.reduce((s, d) => s + (d.card.tapped ?? 0) * d.qty, 0);
  const tappedScore = clamp(100 - (tapped / Math.max(1, lands)) * 130);
  const name: Record<string, string> = { W: 'white', U: 'blue', B: 'black', R: 'red', G: 'green' };
  const note = missing > 3 || lands - want > 8 ? `${shown} lands, about ${Math.round(want)} would fit better`
    : colorScore < 75 ? `Few sources for ${name[worst]}` : `${shown} lands, solid mana base`;
  return { score: landScore * 0.4 + colorScore * 0.35 + tappedScore * 0.25, note, shape: { curve, colors: sources } };
}
