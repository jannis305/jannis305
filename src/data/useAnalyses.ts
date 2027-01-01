import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Card, Deck } from '../types';
import type { SimResult } from '../analysis/simulate';
import type { Impact, Impacts } from '../analysis/cardImpact';
import { candidates } from '../analysis/suggestCards';
import { analyze, type Analysis } from '../analysis/score';
import { guessBracket, type Guess } from '../analysis/guess';
import type { Settings } from '../analysis/weights';
import { parseDecklist } from '../import/parseDecklist';
import { resolveDeck, type CardIndex, type Resolved } from '../import/resolve';
import { minBracket, type Pace } from '../rules/brackets';
import { knownPace, listKey, paceOf } from './background';
import type { ComboIndex } from './combos';
import type { SavedDeck } from './store';
import { cardTests, paces as savedPaces, sims as saved, type Known } from './results';
import { compute } from './worker';

export interface DeckView { saved: SavedDeck; resolved: Resolved; deck: Deck; analysis: Analysis | null;
  /** Schlüssel der Liste, siehe `listKey`. */
  list: string;
  /** Die Testpartien stammen aus einer älteren Version der App. */
  old: boolean;
  /** Bewertet mit anderen Einstellungen, für die Vorschau. */
  rate?: (s: Settings) => Analysis }

/** Worauf jemand wartet, kommt vor den übrigen Decks. */
const ask = <T>(message: { deck: Deck; players: number; impact?: true; pool?: Card[]; hand?: string[] }, urgent = true) => compute<T>(() => ({ id: 0, ...message }), urgent);
const runSim = (deck: Deck, players: number, urgent = true) => ask<SimResult>({ deck, players }, urgent);

export function resolveSaved(d: Pick<SavedDeck, 'text' | 'commanders'>, index: CardIndex): Resolved {
  const r = resolveDeck(parseDecklist(d.text), index);
  const chosen = d.commanders.map((n) => index.find(n)).filter((c) => c !== undefined);
  return chosen.length ? { ...r, commanders: chosen, guessed: false } : r;
}

/** Stehen in beiden dieselben Karten? */
export function sameList(a: Pick<SavedDeck, 'text' | 'commanders'>, b: Pick<SavedDeck, 'text' | 'commanders'>, index: CardIndex): boolean {
  const [x, y] = [a, b].map((d) => { const r = resolveSaved(d, index); return listKey({ name: '', commanders: r.commanders, main: r.cards, combos: [] }); });
  return x === y;
}

export const deckOf = (name: string, r: Resolved, combos: ComboIndex): Deck => ({
  name, commanders: r.commanders, main: r.cards, combos: combos.find(r.cards.map((c) => c.card), r.commanders),
});

/** Bei geschätzten Decks gilt das angegebene Bracket statt dem aus der typischen Liste. */
const entered = (a: Analysis, deck: Deck, guess?: Pick<Guess, 'bracket' | 'seen'>): Analysis => { const bracket = guess && guessBracket(guess, deck); return bracket ? { ...a, bracket } : a; };

/** Testet eine geänderte Liste, ohne sie zu speichern. */
export async function tryList(saved: Omit<SavedDeck, 'guess'> & { guess?: Pick<Guess, 'bracket' | 'seen'> }, text: string, index: CardIndex, combos: ComboIndex, settings: Settings, players: number): Promise<Analysis> {
  const deck = deckOf(saved.name, resolveSaved({ ...saved, text }, index), combos);
  return entered(analyze(deck, settings, await runSim(deck, players)), deck, saved.guess);
}

const impactKey = (view: DeckView, players: number) => `impact:${players}|${view.list}`, tryKey = (view: DeckView, players: number) => `try:${players}|${view.list}`;
/** Was die App über die Karten dieses Decks schon herausgefunden hat. */
export const knownTests = (view: DeckView, players: number) => ({
  impact: cardTests.get(impactKey(view, players)) as Known<Impacts> | undefined, toTry: cardTests.get(tryKey(view, players)) as Known<Impact[]> | undefined,
});

/** Misst, welche Karten das Deck schneller machen. */
export async function impactOf(view: DeckView, combos: ComboIndex, players: number): Promise<Impacts> {
  const x = await ask<Impacts>({ deck: deckOf(view.saved.name, view.resolved, combos), players, impact: true });
  cardTests.set(impactKey(view, players), x);
  return x;
}

/** Üblicher Siegturn mit dieser Starthand, ohne Angabe mit einer neuen. */
export const testHand = (view: DeckView, players: number, hand: string[] = []) => ask<number>({ deck: view.deck, players, hand });

/** Sucht Karten, die das Deck schneller machen. */
export async function suggestFor(view: DeckView, index: CardIndex, combos: ComboIndex, players: number): Promise<Impact[]> {
  const deck = deckOf(view.saved.name, view.resolved, combos);
  const x = await ask<Impact[]>({ deck, players, pool: candidates(deck, index.cards) });
  cardTests.set(tryKey(view, players), x);
  return x;
}

/** Was gerade neu gerechnet wird, für die Anzeige. */
export interface Refresh { done: number; total: number }

/**
 * Wertet alle Decks aus. Gerechnet wird nur, wenn sich eine Liste oder die Pod-Größe ändert, sonst kommen die gespeicherten Ergebnisse.
 * `refresh` spielt alle Testpartien noch einmal.
 */
export function useAnalyses(decks: SavedDeck[], index: CardIndex | null, combos: ComboIndex | null, settings: Settings, players: number): { views: DeckView[]; refreshing: Refresh | null; refresh: () => Promise<void> } {
  const [sims, setSims] = useState<Record<string, Known<SimResult>>>({});
  const started = useRef(new Set<string>());
  const [paces, setPaces] = useState<Record<string, Known<Pace>>>({});
  const [refreshing, setRefreshing] = useState<Refresh | null>(null);

  const prepared = useMemo(() => !index || !combos ? [] : decks.map((d) => {
    const resolved = resolveSaved(d, index);
    const deck = deckOf(d.name, resolved, combos);
    // Ein angegebenes Bracket prüft niemand am Sieg-Turn nach.
    const from = d.guess?.bracket ? 5 : minBracket([...resolved.commanders, ...resolved.cards.map((c) => c.card)], deck.combos).cards;
    const list = listKey(deck);
    return { saved: d, resolved, key: `${players}|${list}`, deck, from, list, players, empty: !resolved.cards.length };
  }), [decks, index, combos, players]);
  type Prepared = (typeof prepared)[number];

  const simOf = (p: Prepared) => sims[p.key] ?? saved.get(p.key);
  const playSim = useCallback(async (p: Prepared) => {
    const value = await runSim(p.deck, p.players, false);
    saved.set(p.key, value);
    setSims((x) => ({ ...x, [p.key]: { value, old: false } }));
  }, []);
  const playPace = useCallback(async (p: Prepared, again = false) => {
    const value = await paceOf(p.list, p.deck, p.from, index!, combos!, again);
    setPaces((x) => (x[p.list] && !again ? x : { ...x, [p.list]: { value, old: false } }));
  }, [index, combos]);

  useEffect(() => {
    for (const p of prepared) {
      if (p.empty || started.current.has(p.key) || saved.get(p.key)) continue;
      started.current.add(p.key);
      playSim(p).catch(() => started.current.delete(p.key));
    }
  }, [prepared, playSim]);

  // Der Sieg-Turn fürs Bracket kommt danach. So stehen zuerst alle Punkte da.
  const waiting = prepared.some((p) => !p.empty && !simOf(p));
  useEffect(() => {
    if (waiting) return;
    // Ohne Bots bleibt es beim Bracket nach Karten.
    for (const p of prepared) if (!p.empty && p.from < 5 && !paces[p.list] && !knownPace(p.list, p.from)) playPace(p).catch(() => {});
  }, [prepared, waiting, paces, playPace]);

  const refresh = useCallback(async () => {
    const list = [...new Map(prepared.filter((p) => !p.empty).map((p) => [p.key, p])).values()];
    let done = 0;
    // Auch die Partien fürs Vergleichen mit echten Ergebnissen entstehen neu, sobald jemand sie ansieht.
    savedPaces.forget((k) => k.startsWith('pod:'));
    const show = () => setRefreshing({ done, total: list.length });
    show();
    const step = (job: Promise<void>, last: boolean) => job.catch(() => {}).then(() => { if (last) { done++; show(); } });
    await Promise.all(list.map((p) => step(playSim(p), p.from >= 5)));
    await Promise.all(list.filter((p) => p.from < 5).map((p) => step(playPace(p, true), true)));
    setRefreshing(null);
  }, [prepared, playSim, playPace]);

  const views = useMemo(() => prepared.map((p): DeckView => {
    const sim = sims[p.key] ?? saved.get(p.key);
    const pace = p.from >= 5 ? undefined : paces[p.list] ?? knownPace(p.list, p.from);
    return { saved: p.saved, resolved: p.resolved, deck: p.deck, list: p.list, old: Boolean(sim?.old || pace?.old), analysis: sim ? entered(analyze(p.deck, settings, sim.value, pace?.value), p.deck, p.saved.guess) : null,
      rate: sim && ((s: Settings) => entered(analyze(p.deck, s, sim.value, pace?.value), p.deck, p.saved.guess)) };
  }), [prepared, sims, settings, paces]);
  return { views, refreshing, refresh };
}
