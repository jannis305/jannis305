import type { Pace } from '../rules/brackets';
import type { Deck } from '../types';
import { botDecks, loadBots, type BotLevel } from './bots';
import type { ComboIndex } from './combos';
import type { CardIndex } from '../import/resolve';
import { makeWorker } from './worker';

declare const __BUILD__: string;
const KEY = 'deckvergleich-pace-v1', MOST = 300;
type Results = Record<string, Pace | number[]>;

/** Ergebnisse überstehen das Neuladen. Nach einem Update der App rechnet sie neu, weil sich die Partien geändert haben können. */
function load(): Results {
  try {
    const x = JSON.parse(localStorage.getItem(KEY) ?? '{}') as { build?: string; items?: Results };
    return x.build === __BUILD__ && x.items ? x.items : {};
  } catch { return {}; }
}
let results: Results | undefined;
const all = () => (results ??= load());
function keep(key: string, value: Pace | number[]) {
  results = Object.fromEntries([...Object.entries(all()), [key, value]].slice(-MOST));
  try { localStorage.setItem(KEY, JSON.stringify({ build: __BUILD__, items: results })); } catch { /* Ohne Speicher rechnet die App beim nächsten Mal neu. */ }
}

/** Kurzer Schlüssel für eine Liste, unabhängig von der Reihenfolge der Karten. */
export function listKey(deck: Deck): string {
  const text = `${deck.commanders.map((c) => c.name).sort().join('+')}|${deck.main.map((m) => `${m.qty}${m.card.name}`).sort().join('|')}`;
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}

export type Job = { pace: Deck; from: number; bots?: { level: number; decks: Deck[] }[] } | { pod: Deck[] };
let worker: Worker | undefined;
let nextId = 0;
const waiting = new Map<number, (x: Pace | number[]) => void>(), running = new Map<string, Promise<unknown>>();
const sent = new Set<number>();

/** Rechnet im Hintergrund, eines nach dem anderen. Was schon bekannt ist, kommt sofort. */
function run<T extends Pace | number[]>(key: string, job: () => Promise<Job>): Promise<T> {
  const known = all()[key];
  if (known) return Promise.resolve(known as T);
  let p = running.get(key) as Promise<T> | undefined;
  if (!p) {
    running.set(key, (p = (async () => {
      const data = await job();
      worker ??= makeWorker();
      worker.onmessage ??= (e: MessageEvent<{ id: number; result: Pace | number[] }>) => { waiting.get(e.data.id)?.(e.data.result); waiting.delete(e.data.id); };
      const id = ++nextId;
      const result = await new Promise<T>((done) => { waiting.set(id, done as (x: Pace | number[]) => void); worker!.postMessage({ id, job: data }); });
      keep(key, result);
      return result;
    })()));
    p.catch(() => running.delete(key));
  }
  return p;
}

export const knownPace = (key: string, from: number) => all()[`${from}:${key}`] as Pace | undefined;
export const paceOf = (key: string, deck: Deck, from: number, index: CardIndex, combos: ComboIndex) => run<Pace>(`${from}:${key}`, async () => {
  const file = await loadBots();
  // Die Bots gehen nur einmal an den Worker, jedes Deck braucht dieselben.
  const bots = ([2, 3, 4] as BotLevel[]).filter((b) => b >= from && !sent.has(b)).map((level) => { sent.add(level); return { level, decks: botDecks(file, level, index, combos) }; });
  return { pace: deck, from, bots };
});
export const sharesOf = (decks: Deck[]) => run<number[]>(`pod:${decks.map(listKey).join('-')}`, async () => ({ pod: decks }));
