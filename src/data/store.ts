import { cleanGames, type Game } from '../analysis/gameLog';
import { DEFAULTS, POD, type Settings } from '../analysis/weights';
import { cleanSettings, type Profile } from '../settings/profiles';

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
}
export interface State { players: Player[]; decks: SavedDeck[]; settings: Settings; profiles: Profile[]; pod: string[];
  /** Spieler am Tisch, für die Testpartien. */
  podSize: number;
  games: Game[] }

const KEY = 'deckvergleich-v1';

export function load(): State {
  try {
    const x = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return {
      players: Array.isArray(x.players) ? x.players : [],
      decks: Array.isArray(x.decks) ? x.decks : [],
      settings: cleanSettings(x.settings),
      profiles: Array.isArray(x.profiles) ? x.profiles : [],
      pod: Array.isArray(x.pod) ? x.pod : [],
      podSize: cleanPodSize(x.podSize),
      games: cleanGames(x.games),
    };
  } catch {
    return { players: [], decks: [], settings: DEFAULTS, profiles: [], pod: [], podSize: POD.normal, games: [] };
  }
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
  try { localStorage.setItem(KEY, JSON.stringify(state)); return true; } catch { return false; }
}
