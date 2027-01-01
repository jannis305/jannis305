import { useEffect, useMemo, useRef, useState } from 'react';
import type { Card, Deck } from '../types';
import type { SimResult } from '../analysis/simulate';
import type { Impact, Impacts } from '../analysis/cardImpact';
import { candidates } from '../analysis/suggestCards';
import { analyze, type Analysis } from '../analysis/score';
import type { Settings } from '../analysis/weights';
import { parseDecklist } from '../import/parseDecklist';
import { resolveDeck, type CardIndex, type Resolved } from '../import/resolve';
import type { ComboIndex } from './combos';
import type { SavedDeck } from './store';

export interface DeckView { saved: SavedDeck; resolved: Resolved; analysis: Analysis | null;
  /** Bewertet mit anderen Einstellungen, für die Vorschau. */
  rate?: (s: Settings) => Analysis }

export const makeWorker = () => new Worker(new URL('./sim.worker.ts', import.meta.url), { type: 'module' });
const worker = makeWorker();
let nextId = 0;
const pending = new Map<number, (s: never) => void>();
worker.onmessage = (e: MessageEvent<{ id: number; result: unknown }>) => {
  pending.get(e.data.id)?.(e.data.result as never);
  pending.delete(e.data.id);
};
const ask = <T>(message: { deck: Deck; players: number; impact?: true; pool?: Card[] }) => new Promise<T>((done) => {
  pending.set(++nextId, done);
  worker.postMessage({ id: nextId, ...message });
});
const runSim = (deck: Deck, players: number) => ask<SimResult>({ deck, players });

export function resolveSaved(d: Pick<SavedDeck, 'text' | 'commanders'>, index: CardIndex): Resolved {
  const r = resolveDeck(parseDecklist(d.text), index);
  const chosen = d.commanders.map((n) => index.find(n)).filter((c) => c !== undefined);
  return chosen.length ? { ...r, commanders: chosen, guessed: false } : r;
}

export const deckOf = (name: string, r: Resolved, combos: ComboIndex): Deck => ({
  name, commanders: r.commanders, main: r.cards, combos: combos.find(r.cards.map((c) => c.card), r.commanders),
});

/** Testet eine geänderte Liste, ohne sie zu speichern. */
export async function tryList(saved: SavedDeck, text: string, index: CardIndex, combos: ComboIndex, settings: Settings, players: number): Promise<Analysis> {
  const deck = deckOf(saved.name, resolveSaved({ ...saved, text }, index), combos);
  return analyze(deck, settings, await runSim(deck, players));
}

/** Misst, welche Karten das Deck schneller machen. */
export const impactOf = (view: DeckView, combos: ComboIndex, players: number) =>
  ask<Impacts>({ deck: deckOf(view.saved.name, view.resolved, combos), players, impact: true });

/** Sucht Karten, die das Deck schneller machen. */
export function suggestFor(view: DeckView, index: CardIndex, combos: ComboIndex, players: number): Promise<Impact[]> {
  const deck = deckOf(view.saved.name, view.resolved, combos);
  return ask<Impact[]>({ deck, players, pool: candidates(deck, index.cards) });
}

/** Wertet alle Decks aus. Simuliert wird nur, wenn sich eine Liste oder die Pod-Größe ändert. */
export function useAnalyses(decks: SavedDeck[], index: CardIndex | null, combos: ComboIndex | null, settings: Settings, players: number): DeckView[] {
  const [sims, setSims] = useState<Record<string, SimResult>>({});
  const started = useRef(new Set<string>());

  const prepared = useMemo(() => !index || !combos ? [] : decks.map((saved) => {
    const resolved = resolveSaved(saved, index);
    const key = `${players}|` + resolved.commanders.map((c) => c.id).join('+') + '|' +
      resolved.cards.map((c) => `${c.card.id}:${c.qty}`).sort().join(',');
    return { saved, resolved, key, deck: deckOf(saved.name, resolved, combos) };
  }), [decks, index, combos, players]);

  useEffect(() => {
    for (const p of prepared) {
      if (!p.resolved.cards.length || started.current.has(p.key)) continue;
      started.current.add(p.key);
      void runSim(p.deck, players).then((s) => setSims((x) => ({ ...x, [p.key]: s })));
    }
  }, [prepared]);

  return useMemo(() => prepared.map((p) => {
    const sim = sims[p.key];
    return { saved: p.saved, resolved: p.resolved, analysis: sim ? analyze(p.deck, settings, sim) : null,
      rate: sim && ((s: Settings) => analyze(p.deck, s, sim)) };
  }), [prepared, sims, settings]);
}
