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

export const MAX_ADJUST = 15;

/** Ab diesem Stax-Wert gilt ein Deck als Stax-Deck. */
export const STAX_PLAN = 50;

/** Untergrenzen der Punktebereiche, die sich wie Bracket 2, 3, 4 und 5 spielen. */
export const BANDS = [0, 46, 57, 69, 100];
