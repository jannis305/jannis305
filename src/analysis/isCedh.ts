import type { Card, DeckCard } from '../types';
import type { StapleFile } from './cedh';
import file from './staples.json';

/** Karten, die cEDH-Decks gemeinsam haben, gemessen mit `npm run staples`. */
const STAPLES = (file as unknown as StapleFile).cards;
/**
 * Grenzen, gemessen an 37 cEDH-Listen und 17 Durchschnittsdecks für Bracket 4: Alle cEDH-Listen haben mindestens 70 % der
 * gemeinsamen Karten ihrer Farben und fünf der sieben, die fast überall stecken. Kein Bracket-4-Deck schafft das.
 */
const LIMIT = { common: 75, everywhere: 90, yes: 0.7, close: 0.5, yesFast: 5, closeFast: 3, points: 60 };
const GROUPS: [string, string][] = [['free', 'Free interaction'], ['tutor', 'Tutors'], ['fast', 'More fast mana'], ['answer', 'Other interaction and protection'], ['value', 'Card advantage and win conditions'], ['land', 'Lands']];

export interface Cedh {
  level: 'yes' | 'close' | 'no';
  /** Karten, die mindestens drei von vier cEDH-Listen in diesen Farben spielen. */
  have: number; total: number;
  /** Davon das schnelle Mana, das in fast jeder Liste steckt: Chrome Mox, Ancient Tomb und Co. */
  fast: number; fastTotal: number;
  /** Fehlende Karten, häufigste zuerst, das schnelle Mana als erste Gruppe. */
  missing: { label: string; names: string[] }[];
  /** So viele davon fehlen mindestens noch bis cEDH. */
  short: number;
  /** Die Karten sind da, aber das Deck gewinnt zu langsam. */
  slow: boolean;
}

/** Erkennt an den Karten, ob ein Deck cEDH ist, und nennt, was dafür fehlt. */
export function isCedh(commanders: Card[], list: DeckCard[], points: number): Cedh {
  const ci = new Set(commanders.flatMap((c) => [...c.ci])), own = new Set([...commanders, ...list.map((x) => x.card)].map((c) => c.name));
  const mono = ci.size < 2;
  const core = STAPLES.map(([name, colors, group, many, one]) => ({ name, colors, group, share: mono ? one : many }))
    .filter((s) => s.share >= LIMIT.common && [...s.colors].every((x) => ci.has(x)) && !commanders.some((c) => c.name === s.name))
    .sort((a, b) => b.share - a.share);
  const everywhere = (s: { name: string }) => STAPLES.some(([name, colors, group, many]) => name === s.name && !colors && group === 'fast' && many >= LIMIT.everywhere);
  const always = STAPLES.filter(([name]) => everywhere({ name })).map(([name]) => name);
  const gone = core.filter((s) => !own.has(s.name) && !everywhere(s));
  const fast = always.filter((n) => own.has(n)).length, have = core.filter((s) => own.has(s.name)).length, total = core.length;
  const share = total ? have / total : 0;
  const full = share >= LIMIT.yes && fast >= LIMIT.yesFast, slow = full && points < LIMIT.points;
  return {
    level: full && !slow ? 'yes' : slow || (share >= LIMIT.close && fast >= LIMIT.closeFast) ? 'close' : 'no',
    have, total, fast, fastTotal: always.length, slow,
    short: full ? 0 : Math.max(Math.ceil(LIMIT.yes * total) - have, LIMIT.yesFast - fast),
    missing: [{ label: 'Fast mana in almost every cEDH deck', names: always.filter((n) => !own.has(n)) },
      ...GROUPS.map(([key, label]) => ({ label, names: gone.filter((s) => s.group === key).map((s) => s.name) }))].filter((g) => g.names.length),
  };
}
