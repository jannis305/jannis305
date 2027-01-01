import { DEFAULTS } from '../analysis/weights';
import { cleanPod, cleanState, type State } from './store';

const APP = 'pod-check';

export const makeBackup = (state: State) => JSON.stringify({ app: APP, ...state });

/** Liest eine Sicherung. Wirft, wenn es keine ist. */
export function readBackup(text: string): State {
  const x = JSON.parse(text) as { app?: unknown };
  if (x?.app !== APP) throw new Error('Not a backup');
  return cleanState(x);
}

/** Ergänzt, was fehlt. Vorhandenes bleibt, wie es ist. Die Gewichte kommen nur mit, wenn hier noch die Standardwerte gelten. */
export function mergeBackup(now: State, from: State): { state: State; decks: number; games: number } {
  const missing = <T,>(have: T[], more: T[], key: (x: T) => string) => { const known = new Set(have.map(key)); return more.filter((x) => !known.has(key(x))); };
  // Gleicher Name, andere ID: Die Decks gehören dann zum vorhandenen Spieler.
  const same = new Map(from.players.map((p) => [p.id, now.players.find((q) => q.id === p.id || q.name.toLowerCase() === p.name.toLowerCase())?.id ?? p.id]));
  const players = [...now.players, ...from.players.filter((p) => same.get(p.id) === p.id && !now.players.some((q) => q.id === p.id))];
  const newDecks = missing(now.decks, from.decks, (d) => d.id).map((d) => (d.playerId ? { ...d, playerId: same.get(d.playerId) } : d));
  const newGames = missing(now.games, from.games, (g) => g.id);
  const decks = [...now.decks, ...newDecks];
  const untouched = JSON.stringify(now.settings) === JSON.stringify(DEFAULTS);
  return {
    state: {
      players, decks, games: [...now.games, ...newGames].sort((a, b) => a.date.localeCompare(b.date)),
      settings: untouched ? from.settings : now.settings, profiles: [...now.profiles, ...missing(now.profiles, from.profiles, (p) => p.name)],
      pod: now.pod.length ? now.pod : cleanPod(from.pod, decks), podSize: now.decks.length ? now.podSize : from.podSize, art: now.art,
    },
    decks: newDecks.length, games: newGames.length,
  };
}
