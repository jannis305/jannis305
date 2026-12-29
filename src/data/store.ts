import { DEFAULTS, type Settings } from '../analysis/weights';
import { cleanSettings, type Profile } from '../settings/profiles';

export interface SavedDeck {
  id: string;
  name: string;
  text: string;
  /** Von Hand gewählte Commander (Namen). Leer = automatisch. */
  commanders: string[];
  adjust: number;
  note: string;
}
export interface State { decks: SavedDeck[]; settings: Settings; profiles: Profile[]; pod: string[] }

const KEY = 'deckvergleich-v1';

export function load(): State {
  try {
    const x = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return {
      decks: Array.isArray(x.decks) ? x.decks : [],
      settings: cleanSettings(x.settings),
      profiles: Array.isArray(x.profiles) ? x.profiles : [],
      pod: Array.isArray(x.pod) ? x.pod : [],
    };
  } catch {
    return { decks: [], settings: DEFAULTS, profiles: [], pod: [] };
  }
}
/** false, wenn der Browser das Speichern verweigert. */
export function save(state: State): boolean {
  try { localStorage.setItem(KEY, JSON.stringify(state)); return true; } catch { return false; }
}
