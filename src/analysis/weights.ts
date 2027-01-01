export type AxisKey = 'tempo' | 'consistency' | 'cards' | 'wins' | 'interaction' | 'power';
export type FineKey = 'removal' | 'counter' | 'wipe' | 'tutor' | 'ramp' | 'combo' | 'gameChanger';

export interface Settings {
  axes: Record<AxisKey, number>;
  /** 0 bis 2, 1 = Standard. */
  fine: Record<FineKey, number>;
  /** 0 bis 2: wie stark ein Lock in Tempo und Siegwege eingeht. */
  stax: number;
  staxWarning: boolean;
  /** 0 bis 2: wie stark der Commander selbst zählt. */
  commander: number;
  /** Punkteabstand: bis `ok` passt es, über `far` ist es unausgewogen. */
  ok: number;
  far: number;
}

export const AXIS_LABELS: Record<AxisKey, string> = {
  tempo: 'Speed', consistency: 'Consistency', cards: 'Card advantage', wins: 'Win paths', interaction: 'Interaction', power: 'Card power',
};
export const AXES = Object.keys(AXIS_LABELS) as AxisKey[];
export const FINE_LABELS: Record<FineKey, string> = {
  removal: 'Removal', counter: 'Counterspells', wipe: 'Board wipes', tutor: 'Tutors', ramp: 'Ramp',
  combo: 'Combos', gameChanger: 'Game Changers',
};
export const FINES = Object.keys(FINE_LABELS) as FineKey[];

export const DEFAULTS: Settings = {
  axes: { tempo: 30, consistency: 15, cards: 10, wins: 20, interaction: 15, power: 10 },
  fine: { removal: 1, counter: 1, wipe: 1, tutor: 1, ramp: 1, combo: 1, gameChanger: 1 },
  stax: 1,
  staxWarning: true,
  commander: 1,
  ok: 10,
  far: 20,
};

/** Zahl der Werte, in denen sich zwei Einstellungen unterscheiden. */
export function countChanges(a: Settings, b: Settings): number {
  return AXES.filter((k) => a.axes[k] !== b.axes[k]).length + FINES.filter((k) => a.fine[k] !== b.fine[k]).length +
    (['stax', 'staxWarning', 'commander', 'ok', 'far'] as const).filter((k) => a[k] !== b[k]).length;
}

/** Pod-Größe: Spieler am Tisch, dich eingeschlossen. */
export const POD = { min: 2, max: 6, normal: 4 };

/**
 * Wie sich der Siegturn typischer Decks mit der Pod-Größe verschiebt: [Turn schneller Decks, Umrechnung darüber].
 * Gemessen an 139 Decks. So vergleicht die Punktzahl immer mit dem, was bei dieser Pod-Größe üblich ist.
 */
const PACE: Record<number, [number, number]> = { 2: [6.09, 1.91], 3: [6.69, 1.25], 4: [6.96, 1], 5: [7.13, 0.87], 6: [7.26, 0.78] };

/** Rechnet einen Siegturn auf einen Pod mit vier Spielern um. */
export function asFourPlayers(turn: number, players: number): number {
  const [fast, slope] = PACE[players] ?? PACE[POD.normal];
  const normal = PACE[POD.normal][0];
  return turn <= fast ? (turn * normal) / fast : normal + (turn - fast) * slope;
}

export const MAX_ADJUST = 15;

/**
 * Zum Einordnen der Punktzahl: die mittlere Hälfte der bewerteten Listen [von, bis].
 * Precons und die Listen für Bracket 2 bis 4 stehen in tests/reference.json, dazu kommen 37 Listen bekannter cEDH-Commander.
 */
export const TYPICAL: [string, number, number][] = [['Precons', 34, 39], ['Bracket 2 decks', 41, 60], ['Bracket 3 decks', 46, 64], ['Bracket 4 decks', 60, 73], ['cEDH decks', 77, 90]];
/** Das beste Deck aus diesen Listen. */
export const BEST = 97;

/** Ab diesem Stax-Wert gilt ein Deck als Stax-Deck. */
export const STAX_PLAN = 50;

/** Untergrenzen der Punktebereiche, die sich wie Bracket 2, 3, 4 und 5 spielen. */
export const BANDS = [0, 46, 57, 69, 100];
