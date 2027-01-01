import { cleanGames, type Game } from '../analysis/gameLog';
import { cleanGuess, type Guess } from '../analysis/guess';
import { MAX_ADJUST, POD, type Settings } from '../analysis/weights';
import { dropResults } from './results';
import { cleanSettings, type Profile } from '../settings/profiles';
import type { SharedDeck } from '../settings/share';

export interface Player { id: string; name: string }
export interface SavedDeck {
  id: string;
  playerId?: string;
  name: string;
  text: string;
  /** Von Hand gewählte Commander (Namen). Leer = automatisch. */
  commanders: string[];
  adjust: number;
  note: string;
  /** Die Liste vor der letzten Änderung, zum Vergleichen und Zurückholen. */
  before?: { text: string; commanders: string[] };
  /** Gesetzt, solange niemand die echte Liste kennt. `text` ist dann eine typische Liste. */
  guess?: Guess;
}
export interface State { players: Player[]; decks: SavedDeck[]; settings: Settings; profiles: Profile[]; pod: string[];
  /** Spieler am Tisch, für die Testpartien. */
  podSize: number;
  /** Artwork der Commander laden und zeigen. */
  art: boolean;
  games: Game[] }

const KEY = 'deckvergleich-v1';

type Raw = Record<string, unknown>;
const list = (x: unknown): Raw[] => (Array.isArray(x) ? x.filter((y): y is Raw => typeof y === 'object' && y !== null) : []);
const words = (x: unknown, max: number) => (typeof x === 'string' ? x.slice(0, max) : '');

const leaders = (x: unknown): string[] => (Array.isArray(x) ? x.filter((c) => typeof c === 'string').slice(0, 2) : []);

/** Prüft gespeicherte oder fremde Daten. Fehlendes wird ergänzt, Unbrauchbares weggelassen. */
export function cleanState(input: unknown): State {
  const x = (typeof input === 'object' && input !== null ? input : {}) as Raw;
  const players = list(x.players).filter((p) => p.id && p.name).map((p) => ({ id: String(p.id), name: words(p.name, 40) }));
  const known = new Set(players.map((p) => p.id));
  const decks = list(x.decks).filter((d) => d.id && typeof d.text === 'string').map((d): SavedDeck => ({
    id: String(d.id), name: words(d.name, 60) || 'Deck', text: d.text as string,
    ...(typeof d.playerId === 'string' && known.has(d.playerId) ? { playerId: d.playerId } : {}),
    commanders: leaders(d.commanders),
    adjust: Math.max(-MAX_ADJUST, Math.min(MAX_ADJUST, Math.round(Number(d.adjust)) || 0)), note: words(d.note, 140),
    ...(d.guess ? { guess: cleanGuess(d.guess) } : {}),
    ...list([d.before]).filter((b) => typeof b.text === 'string').map((b) => ({ before: { text: b.text as string, commanders: leaders(b.commanders) } }))[0],
  }));
  return {
    players, decks, settings: cleanSettings(x.settings),
    profiles: list(x.profiles).filter((p) => p.name).map((p) => ({ name: words(p.name, 40), settings: cleanSettings(p.settings) })),
    pod: Array.isArray(x.pod) ? cleanPod(x.pod.map(String), decks) : [],
    podSize: cleanPodSize(x.podSize), games: cleanGames(x.games), art: x.art === true,
  };
}

export function load(): State {
  try { return cleanState(JSON.parse(localStorage.getItem(KEY) ?? '{}')); } catch { return cleanState({}); }
}
export const cleanPodSize = (x: unknown) =>
  typeof x === 'number' && Number.isInteger(x) && x >= POD.min && x <= POD.max ? x : POD.normal;

/** Höchstens sechs vorhandene Decks, jedes nur einmal. Ein Spieler darf mehrere stellen. */
export function cleanPod(pod: string[], decks: SavedDeck[]): string[] {
  const known = new Set(decks.map((d) => d.id));
  return [...new Set(pod)].filter((id) => known.has(id)).slice(0, POD.max);
}

/** Findet einen Spieler nach Namen oder legt ihn an. */
export function withPlayer(players: Player[], name: string): { players: Player[]; id?: string } {
  const n = name.trim().slice(0, 40);
  if (!n) return { players };
  const have = players.find((p) => p.name.toLowerCase() === n.toLowerCase());
  if (have) return { players, id: have.id };
  const p = { id: crypto.randomUUID(), name: n };
  return { players: [...players, p], id: p.id };
}

/** false, wenn der Browser das Speichern verweigert. */
export function save(state: State): boolean {
  const text = JSON.stringify(state);
  try { localStorage.setItem(KEY, text); return true; } catch { dropResults(); }
  // Ohne die gespeicherten Testpartien reicht der Platz vielleicht.
  try { localStorage.setItem(KEY, text); return true; } catch { return false; }
}

/** Ändert ein Deck und merkt sich die alte Liste, wenn sich die Liste ändert. */
export function change(d: SavedDeck, patch: Partial<SavedDeck>): SavedDeck {
  const next = { ...d, ...patch };
  const same = next.text.trim() === d.text.trim() && next.commanders.join('|') === d.commanders.join('|');
  return same ? next : { ...next, before: { text: d.text, commanders: d.commanders } };
}

/** Speichert ein Deck beim genannten Spieler. Neue Spieler werden angelegt. */
export function putDeck(s: State, d: SavedDeck, player: string): State {
  const { players, id: playerId } = withPlayer(s.players, player);
  const deck = { ...d, playerId };
  const decks = s.decks.some((x) => x.id === d.id) ? s.decks.map((x) => (x.id === d.id ? change(x, deck) : x)) : [...s.decks, deck];
  // Neue Decks setzen sich nur dazu, wenn der Spieler noch keines gewählt hat.
  const seated = playerId && s.pod.some((id) => id !== d.id && s.decks.find((x) => x.id === id)?.playerId === playerId);
  const pod = s.pod.includes(d.id) || seated || s.pod.length >= POD.max ? s.pod : [...s.pod, d.id];
  return { ...s, players, decks, pod: cleanPod(pod, decks) };
}

/** Was mit einem geteilten Deck passiert: neu anlegen, die Liste eines vorhandenen erneuern oder nichts. */
export interface Arrival { deck: SharedDeck; have?: SavedDeck; kind: 'new' | 'changed' | 'same' }
/** Dasselbe Deck erkennt die App an Spieler und Namen, ein umbenanntes an der Liste. */
export function sortShared(s: State, decks: SharedDeck[], same: (a: SavedDeck, b: SharedDeck) => boolean): Arrival[] {
  const low = (x = '') => x.trim().toLowerCase();
  return decks.map((deck) => {
    const own = s.decks.filter((d) => low(s.players.find((p) => p.id === d.playerId)?.name) === low(deck.player));
    const have = own.find((d) => low(d.name) === low(deck.name)) ?? own.find((d) => same(d, deck));
    return { deck, have, kind: !have ? 'new' : same(have, deck) ? 'same' : 'changed' };
  });
}
/** Übernimmt geteilte Decks. Korrektur und Notiz an vorhandenen Decks bleiben die eigenen. */
export const takeShared = (s: State, arrivals: (Arrival & { id: string })[]): State => arrivals.reduce((now, { deck: { player = '', ...deck }, have, kind, id }) =>
  (kind === 'same' ? now : putDeck(now, have ? { ...have, text: deck.text, commanders: deck.commanders, guess: deck.guess } : { id, ...deck }, player)), s);
