import { useEffect, useMemo, useRef, useState } from 'react';
import type { Card, Deck } from '../types';
import type { SimResult } from '../analysis/simulate';
import type { Impact, Impacts } from '../analysis/cardImpact';
import { candidates } from '../analysis/suggestCards';
import { analyze, type Analysis } from '../analysis/score';
import type { Settings } from '../analysis/weights';
import { parseDecklist } from '../import/parseDecklist';
import { resolveDeck, type CardIndex, type Resolved } from '../import/resolve';
import { minBracket, type Pace } from '../rules/brackets';
import { knownPace, listKey, paceOf } from './background';
import type { ComboIndex } from './combos';
import type { SavedDeck } from './store';
import { makeWorker } from './worker';

export interface DeckView { saved: SavedDeck; resolved: Resolved; deck: Deck; analysis: Analysis | null;
  /** Bewertet mit anderen Einstellungen, für die Vorschau. */
  rate?: (s: Settings) => Analysis }

const worker = makeWorker();
let nextId = 0;
const pending = new Map<number, (s: never) => void>();
worker.onmessage = (e: MessageEvent<{ id: number; result: unknown }>) => {
  pending.get(e.data.id)?.(e.data.result as never);
  pending.delete(e.data.id);
};
const ask = <T>(message: { deck: Deck; players: number; impact?: true; pool?: Card[]; hand?: string[] }) => new Promise<T>((done) => {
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

/** Üblicher Siegturn mit dieser Starthand, ohne Angabe mit einer neuen. */
export const testHand = (view: DeckView, players: number, hand: string[] = []) => ask<number>({ deck: view.deck, players, hand });

/** Sucht Karten, die das Deck schneller machen. */
export function suggestFor(view: DeckView, index: CardIndex, combos: ComboIndex, players: number): Promise<Impact[]> {
  const deck = deckOf(view.saved.name, view.resolved, combos);
  return ask<Impact[]>({ deck, players, pool: candidates(deck, index.cards) });
}

/** Wertet alle Decks aus. Simuliert wird nur, wenn sich eine Liste oder die Pod-Größe ändert. */
export function useAnalyses(decks: SavedDeck[], index: CardIndex | null, combos: ComboIndex | null, settings: Settings, players: number): DeckView[] {
  const [sims, setSims] = useState<Record<string, SimResult>>({});
  const started = useRef(new Set<string>());
  const [paces, setPaces] = useState<Record<string, Pace>>({});

  const prepared = useMemo(() => !index || !combos ? [] : decks.map((saved) => {
    const resolved = resolveSaved(saved, index);
    const key = `${players}|` + resolved.commanders.map((c) => c.id).join('+') + '|' +
      resolved.cards.map((c) => `${c.card.id}:${c.qty}`).sort().join(',');
    const deck = deckOf(saved.name, resolved, combos);
    const from = minBracket([...resolved.commanders, ...resolved.cards.map((c) => c.card)], deck.combos).cards;
    return { saved, resolved, key, deck, from, list: listKey(deck) };
  }), [decks, index, combos, players]);

  useEffect(() => {
    for (const p of prepared) {
      if (!p.resolved.cards.length || started.current.has(p.key)) continue;
      started.current.add(p.key);
      void runSim(p.deck, players).then((s) => setSims((x) => ({ ...x, [p.key]: s })));
    }
  }, [prepared]);

  // Der Sieg-Turn fürs Bracket kommt danach, in einem eigenen Worker. So stehen zuerst alle Punkte da.
  const waiting = prepared.some((p) => p.resolved.cards.length && !sims[p.key]);
  useEffect(() => {
    if (waiting || !index || !combos) return;
    for (const p of prepared) {
      if (!p.resolved.cards.length || p.from >= 5 || paces[p.list]) continue;
      // Ohne Bots bleibt es beim Bracket nach Karten.
      paceOf(p.list, p.deck, p.from, index, combos).then((x) => setPaces((all) => (all[p.list] ? all : { ...all, [p.list]: x })), () => {});
    }
  }, [prepared, waiting, paces, index, combos]);

  return useMemo(() => prepared.map((p) => {
    const sim = sims[p.key];
    const pace = p.from >= 5 ? undefined : paces[p.list] ?? knownPace(p.list, p.from);
    return { saved: p.saved, resolved: p.resolved, deck: p.deck, analysis: sim ? analyze(p.deck, settings, sim, pace) : null,
      rate: sim && ((s: Settings) => analyze(p.deck, s, sim, pace)) };
  }), [prepared, sims, settings, paces]);
}
