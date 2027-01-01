import type { Card } from '../types';

/** Farblose Menge und farbige Symbole, wie die meisten Karten sie drucken. */
export const usualCost = (mv: number, pips: string) => `${mv > pips.length || !pips ? `{${mv - pips.length}}` : ''}${[...pips].map((p) => `{${p}}`).join('')}`;

/** Manakosten als einzelne Symbole, z. B. ['2', 'W/U', 'B']. Länder und Karten ohne Kosten sind leer. */
export const costSymbols = (c: Pick<Card, 'mv' | 'pips' | 'cost' | 'land'>): string[] =>
  c.land ? [] : ((c.cost ?? usualCost(c.mv, c.pips)).match(/\{[^}]+\}/g) ?? []).map((x) => x.slice(1, -1));

const TYPES = ['Creature', 'Planeswalker', 'Battle', 'Sorcery', 'Instant', 'Artifact', 'Enchantment', 'Land'] as const;
export type TypeGroup = (typeof TYPES)[number];
const PLURAL: Record<TypeGroup, string> = { Creature: 'Creatures', Planeswalker: 'Planeswalkers', Battle: 'Battles', Sorcery: 'Sorceries', Instant: 'Instants', Artifact: 'Artifacts', Enchantment: 'Enchantments', Land: 'Lands' };
export const typeLabel = (t: TypeGroup, n: number) => `${n === 1 ? t : PLURAL[t]} (${n})`;

/** Sortiert eine Liste wie auf Deckseiten üblich: nach Kartentyp, darin nach Manawert und Namen. Länder stehen am Ende. */
export function byType<T extends { card: Card; qty: number }>(list: T[]): { type: TypeGroup; n: number; cards: T[] }[] {
  const group = (c: Card): TypeGroup => (c.land ? 'Land' : TYPES.find((t) => c.type.includes(t)) ?? 'Artifact');
  return TYPES.map((type) => {
    const cards = list.filter((x) => group(x.card) === type).sort((a, b) => a.card.mv - b.card.mv || a.card.name.localeCompare(b.card.name));
    return { type, n: cards.reduce((s, x) => s + x.qty, 0), cards };
  }).filter((g) => g.n > 0);
}
