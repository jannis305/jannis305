import type { Card, Combo } from '../types';

/** Stand der Regeln. Bei einem neuen Update nur diese Datei anpassen. */
export const RULES_DATE = '2026-12-14';
export const RULES_URL =
  'https://magic.wizards.com/en/news/announcements/commander-brackets-beta-update-december-14-2026';

export const BRACKET_NAMES = ['', 'Exhibition', 'Battlecruiser', 'Clash', 'High-Power', 'Unlimited'] as const;

interface Rule { bracket: number; gameChangers: number; fastMana: number; twoCardCombos: boolean; extraTurns: number; mld: boolean }

/** Bracket 1 fehlt absichtlich: Es hängt von der Absicht ab, nicht von der Liste. */
export const RULES: Rule[] = [
  { bracket: 2, gameChangers: 0, fastMana: 0, twoCardCombos: false, extraTurns: 1, mld: false },
  { bracket: 3, gameChangers: 3, fastMana: 0, twoCardCombos: false, extraTurns: 1, mld: false },
  { bracket: 4, gameChangers: 6, fastMana: 3, twoCardCombos: true, extraTurns: Infinity, mld: false },
  { bracket: 5, gameChangers: Infinity, fastMana: Infinity, twoCardCombos: true, extraTurns: Infinity, mld: true },
];

export interface BracketResult { min: number; reasons: string[] }

export function minBracket(cards: Card[], combos: Combo[]): BracketResult {
  const gc = cards.filter((c) => c.gc);
  const fast = gc.filter((c) => c.gc === 'fastmana');
  const mld = cards.filter((c) => c.mld);
  const two = combos.filter((c) => c.twoCard);
  const turns = cards.filter((c) => c.extraTurn);
  const fits = (r: Rule) =>
    gc.length <= r.gameChangers && fast.length <= r.fastMana &&
    (r.twoCardCombos || !two.length) && turns.length <= r.extraTurns && (r.mld || !mld.length);
  const min = RULES.find(fits)!.bracket;

  const reasons: string[] = [];
  const names = (cs: Card[]) => cs.map((c) => c.name).join(', ');
  if (gc.length) reasons.push(`${gc.length} Game Changer${gc.length > 1 ? 's' : ''}: ${names(gc)}`);
  if (fast.length) reasons.push(`${fast.length} of them fast mana: ${names(fast)}`);
  if (two.length) reasons.push(`${two.length} two-card combo${two.length > 1 ? 's' : ''}, e.g. ${two[0].cards.join(' + ')}`);
  if (turns.length > 1) reasons.push(`${turns.length} extra-turn cards: ${names(turns)}`);
  if (mld.length) reasons.push(`Mass land denial: ${names(mld)}`);
  if (!reasons.length) reasons.push('No Game Changers, no two-card combos, no mass land denial');
  return { min, reasons };
}
