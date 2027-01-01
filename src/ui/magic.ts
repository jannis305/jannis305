import type { Analysis } from '../analysis/score';
import type { Card } from '../types';

const WHEEL = 'WUBRG';
/** Rahmen, Leiste und Textfeld je Farbe, angelehnt an Kartenrahmen. */
const FRAMES: Record<string, [string, string, string]> = {
  W: ['#d9cfae', '#f3eedb', '#f6f2e4'], U: ['#1d6596', '#c5dbea', '#e0ebf2'], B: ['#3d3835', '#cbc4bf', '#ddd8d4'],
  R: ['#b0402a', '#f0c7b4', '#f6e2d8'], G: ['#2c6642', '#c2d7c3', '#e1eae0'], C: ['#858c92', '#d8dcdf', '#eceeef'],
};
const GOLD = '#eee1b0';

/** Farben in der Reihenfolge, wie Magic sie druckt: Nachbarn am Farbrad zuerst, Wedges mit der gemeinsamen Gegenfarbe. */
export function manaOrder(colors: string): string {
  const have = [...WHEEL].filter((c) => colors.includes(c));
  const gaps = (start: number, step: number) => have.map((_, i) => WHEEL[(start + i * step) % 5]);
  for (const step of have.length === 2 || have.length === 3 ? [1, 2] : [1]) {
    for (let s = 0; s < 5; s++) {
      const run = gaps(s, step);
      if (run.length && run.every((c) => have.includes(c))) return run.join('');
    }
  }
  return have.join('');
}

export const identity = (commanders: Card[]) => manaOrder(commanders.map((c) => c.ci).join('')) || 'C';

/** Alle Farben nebeneinander, mit weichen Übergängen wie bei zweifarbigen Karten: [Farbe, Anfang, Ende] in Prozent. */
export function bands(colors: string, layer: number): [string, number, number][] {
  const n = colors.length;
  const soft = 36 / n / 2;
  return [...colors].map((c, i) => [FRAMES[c][layer], 100 * i / n + (i ? soft : 0), 100 * (i + 1) / n - (i < n - 1 ? soft : 0)]);
}
function blend(colors: string, layer: number, angle: number): string {
  if (colors.length === 1) return FRAMES[colors][layer];
  return `linear-gradient(${angle}deg, ${bands(colors, layer).map(([c, a, b]) => `${c} ${a.toFixed(1)}% ${b.toFixed(1)}%`).join(', ')})`;
}
export const plateColor = (colors: string) => (colors.length === 1 ? FRAMES[colors][1] : GOLD);

export interface FrameStyle extends React.CSSProperties { '--frame': string; '--plate': string; '--box': string }
/** Rahmen für das Urteil im Pod: grün, gold oder rot. */
export const TONES: Record<'ok' | 'near' | 'far', FrameStyle> = {
  ok: { '--frame': FRAMES.G[0], '--plate': FRAMES.G[1], '--box': FRAMES.G[2] },
  near: { '--frame': '#c29a3c', '--plate': GOLD, '--box': '#f7f0d9' },
  far: { '--frame': FRAMES.R[0], '--plate': FRAMES.R[1], '--box': FRAMES.R[2] },
};
export const frame = (colors: string, angle = 100): FrameStyle => ({
  '--frame': blend(colors, 0, angle), '--plate': plateColor(colors), '--box': blend(colors, 2, angle),
});

/** Dieselben Farben für das Bild: Rahmen, Leiste, Textfeld. */
export const toneColors = (v: keyof typeof TONES): [string, string, string] => [TONES[v]['--frame'], TONES[v]['--plate'], TONES[v]['--box']];

const turn = (t: number) => (t >= 16 ? '15+' : String(t));
/** Übliche Siegturns, z. B. „T6–8“. */
export const winRange = ({ sim }: Analysis) => {
  const [from, , to] = sim.win;
  return `T${turn(from)}${turn(from) === turn(to) ? '' : `–${turn(to)}`}`;
};
