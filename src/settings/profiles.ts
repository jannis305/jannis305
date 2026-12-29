import { AXES, DEFAULTS, FINES, type Settings } from '../analysis/weights';

export interface Profile { name: string; settings: Settings }

const within = (x: unknown, lo: number, hi: number, fallback: number) =>
  typeof x === 'number' && Number.isFinite(x) ? Math.max(lo, Math.min(hi, x)) : fallback;

/** Prüft fremde oder alte Daten und ergänzt fehlende Werte mit dem Standard. */
export function cleanSettings(input: unknown): Settings {
  let x = (input ?? {}) as Partial<Settings>;
  // Kartenvorteil steckte früher in der Konstanz und bekommt seinen Anteil daraus.
  const old = x.axes?.cards === undefined ? x.axes?.consistency : undefined;
  if (typeof old === 'number') x = { ...x, axes: { ...x.axes!, consistency: Math.round(old * 0.6), cards: Math.round(old * 0.4) } };
  const ok = within(x.ok, 1, 50, DEFAULTS.ok);
  return {
    axes: Object.fromEntries(AXES.map((k) => [k, within(x.axes?.[k], 0, 100, DEFAULTS.axes[k])])) as Settings['axes'],
    fine: Object.fromEntries(FINES.map((k) => [k, within(x.fine?.[k], 0, 2, DEFAULTS.fine[k])])) as Settings['fine'],
    stax: within(x.stax, 0, 2, DEFAULTS.stax),
    staxWarning: typeof x.staxWarning === 'boolean' ? x.staxWarning : DEFAULTS.staxWarning,
    commander: within(x.commander, 0, 2, DEFAULTS.commander),
    ok,
    far: Math.max(ok + 1, within(x.far, 2, 80, DEFAULTS.far)),
  };
}
