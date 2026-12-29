import { DEFAULTS, type Settings } from '../analysis/weights';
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
export interface State { players: Player[]; decks: SavedDeck[]; settings: Settings; profiles: Profile[]; pod: string[] }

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
    };
  } catch {
    return { players: [], decks: [], settings: DEFAULTS, profiles: [], pod: [] };
  }
}
/** Höchstens sechs Decks und pro Spieler nur eines. Bei Doppelungen gewinnt das zuletzt gewählte. */
export function cleanPod(pod: string[], decks: SavedDeck[]): string[] {
  const byId = new Map(decks.map((d) => [d.id, d]));
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of [...pod].reverse()) {
    const d = byId.get(id);
    if (!d || out.includes(id) || (d.playerId && seen.has(d.playerId))) continue;
    if (d.playerId) seen.add(d.playerId);
    out.unshift(id);
  }
  return out.slice(0, 6);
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
