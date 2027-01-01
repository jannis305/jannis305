import type { Card } from '../types';

// Was Oberfläche und Simulation beide brauchen. Die Simulation selbst lädt nur der Worker.

export const LAST_TURN = 16;
export const GAMES = 1500;
/** Am Tisch dauern Partien länger, weil die anderen dagegenhalten. */
export const LAST_POD_TURN = 20;

/** Siege je Turn. Der letzte Eintrag (LAST_TURN) sammelt alles, was bis Turn 15 nicht gewonnen ist. */
export function winTurns(wonBy: number[]): { turn: number; share: number; by: number }[] {
  const all = [...wonBy, 1].map((by, i) => ({ turn: i + 1, by, share: by - (wonBy[i - 1] ?? 0) }));
  const used = all.filter((x) => x.share > 1e-9);
  return used.length ? all.slice(used[0].turn - 1, used.at(-1)!.turn) : [];
}

/** Starthand und die ersten sieben Züge. */
export const WATCHED = 14;

export const COLORS: Record<string, string> = { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' };
const KINDS = ['Artifact', 'Creature', 'Enchantment', 'Instant', 'Sorcery'];

/** Häufigster Kreaturentyp und häufigster Kartentyp, für „of the chosen type“. */
export function favorites(cards: Card[]) {
  const tribes = new Map<string, number>(), kinds = new Map<string, number>();
  for (const c of cards) if (!c.land) {
    for (const k of KINDS) if (c.type.includes(k)) kinds.set(k, (kinds.get(k) ?? 0) + 1);
    if (/Creature/.test(c.type)) for (const t of (c.type.split(' // ')[0].split('—')[1] ?? '').trim().split(/\s+/)) if (t) tribes.set(t, (tribes.get(t) ?? 0) + 1);
  }
  const top = (m: Map<string, number>) => [...m].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'Creature';
  return { tribe: top(tribes), kind: top(kinds) };
}

/** So viel weniger kostet c durch die Karte by. */
export function discount(by: Card, c: Card, taste: { tribe: string; kind: string }): number {
  const [n, what] = by.cheaper!;
  const is = (w: string) => w === 'tribe' ? /Creature/.test(c.type) && c.type.includes(taste.tribe) : w === 'kind' ? c.type.includes(taste.kind)
    : COLORS[w] ? c.pips.includes(COLORS[w]) : w === 'colorless' ? !c.pips : w === 'multicolored' ? new Set(c.pips).size > 1 : w === 'noncreature' ? !/Creature/.test(c.type)
    : w.startsWith('power') ? /Creature/.test(c.type) && (c.power ?? 0) >= Number(w.slice(5)) : w === 'butt' ? (c.butt ?? 0) > 0 : w === 'historic' ? /Artifact|Legendary|Saga/.test(c.type) : c.type.toLowerCase().includes(w);
  return !what.length || what.some((x) => x.split(' ').every(is)) ? n : 0;
}
