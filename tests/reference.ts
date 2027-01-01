import { analyze } from '../src/analysis/score';
import { simulate } from '../src/analysis/simulate';
import type { Settings } from '../src/analysis/weights';
import { readFileSync } from 'node:fs';
import { CardIndex } from '../src/import/resolve';
import { ComboIndex, type ComboFile } from '../src/data/combos';
import type { Card, Deck } from '../src/types';

interface Raw { commander: string; level: string; stax: boolean; commanders: string[]; cards: [string, number][] }

/** Testpartien und Bewertung in einem, wie in der App. */
export const rate = (deck: Deck, settings: Settings) => analyze(deck, settings, simulate(deck));

export function loadData() {
  const read = (f: string) => JSON.parse(readFileSync(`public/${f}.json`, 'utf8'));
  return { index: new CardIndex((read('cards') as { cards: Card[] }).cards), combos: new ComboIndex(read('combos') as ComboFile) };
}

/** Für künstliche Testdecks: Jedes Land gibt alle Farben, damit der Test nur die Mechanik prüft. */
export function anyColor({ index }: ReturnType<typeof loadData>) {
  const known = new Map<Card, Card>();
  return (name: string): Card => {
    const c = index.find(name)!;
    if (!c?.land) return c;
    if (!known.has(c)) known.set(c, { ...c, makes: 'WUBRG' });
    return known.get(c)!;
  };
}

export function loadReference(raw: Raw[], data = loadData()) {
  return raw.map((r) => {
    const missing: string[] = [];
    const get = (n: string) => { const c = data.index.find(n); if (!c) missing.push(n); return c ? [c] : []; };
    const commanders = r.commanders.flatMap(get);
    const main = r.cards.flatMap(([n, qty]) => get(n).map((card) => ({ card, qty })));
    const deck: Deck = { name: r.commander, commanders, main, combos: data.combos.find([...commanders, ...main.map((m) => m.card)], commanders) };
    return { ...r, deck, missing };
  });
}
