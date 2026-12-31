/** Eine echte Partie. Namen werden mitgespeichert, damit sie das Löschen eines Decks überstehen. */
export interface Game {
  id: string;
  /** Tag als JJJJ-MM-TT. */
  date: string;
  seats: { deckId: string; deck: string; player: string }[];
  /** Deck-ID des Siegers, leer = niemand. */
  winner: string;
  /** Turn des Sieges, 0 = unbekannt. */
  turn: number;
}

export interface DeckRecord {
  games: number; wins: number;
  /** So viele Siege wären bei gleich starken Decks zu erwarten. */
  expected: number;
  /** Mittlerer Turn der eigenen Siege, null ohne Angabe. */
  turn: number | null;
  /** Gewinnt auffällig 'often' oder 'rarely', null = zu wenig Partien oder im Rahmen. */
  trend: 'often' | 'rarely' | null;
}

/** So unwahrscheinlich muss ein Ergebnis bei gleich starken Decks sein, damit die App etwas sagt. */
const SURPRISE = 0.1;

/** Chance auf 0, 1, 2 … Siege, wenn jede Partie eine eigene Gewinnchance hat. */
function spread(chances: number[]): number[] {
  let p = [1];
  for (const c of chances) p = [...p, 0].map((x, k) => x * (1 - c) + (p[k - 1] ?? 0) * c);
  return p;
}

export function record(games: Game[], deckId: string): DeckRecord {
  const played = games.filter((g) => g.seats.some((s) => s.deckId === deckId));
  const won = played.filter((g) => g.winner === deckId);
  const chances = played.map((g) => 1 / g.seats.length);
  const p = spread(chances);
  const sum = (from: number, to: number) => p.slice(from, to).reduce((a, b) => a + b, 0);
  const turns = won.map((g) => g.turn).filter((t) => t > 0);
  const expected = chances.reduce((a, b) => a + b, 0);
  return {
    games: played.length, wins: won.length, expected,
    turn: turns.length ? turns.reduce((a, b) => a + b, 0) / turns.length : null,
    trend: played.length < 3 ? null : won.length > expected && sum(won.length, p.length) <= SURPRISE ? 'often'
      : won.length < expected && sum(0, won.length + 1) <= SURPRISE ? 'rarely' : null,
  };
}

/**
 * Passt die Bewertung nicht zu den Ergebnissen? Wer schon klar höher bewertet ist als seine Gegner, darf oft gewinnen.
 * `points`: heutige Punkte je Deck-ID, `gap`: Abstand, ab dem Decks nicht mehr als gleich stark gelten.
 */
export function misrated(games: Game[], deckId: string, points: Map<string, number>, gap: number): 'low' | 'high' | null {
  const { trend } = record(games, deckId);
  const own = points.get(deckId);
  if (!trend || own === undefined) return null;
  const rivals = games.filter((g) => g.seats.some((s) => s.deckId === deckId))
    .flatMap((g) => g.seats).filter((s) => s.deckId !== deckId).map((s) => points.get(s.deckId)).filter((x) => x !== undefined);
  const ahead = rivals.length ? own - rivals.reduce((a, b) => a + b, 0) / rivals.length : 0;
  return trend === 'often' ? (ahead < gap ? 'low' : null) : ahead > -gap ? 'high' : null;
}

/** Liest gespeicherte Partien und lässt Unvollständiges weg. */
export function cleanGames(x: unknown): Game[] {
  if (!Array.isArray(x)) return [];
  return x.filter((g): g is Game => typeof g?.id === 'string' && /^\d{4}-\d\d-\d\d$/.test(g.date) && typeof g.winner === 'string' &&
    Number.isInteger(g.turn) && Array.isArray(g.seats) && g.seats.length >= 2 && g.seats.every((s: Game['seats'][number]) => typeof s?.deckId === 'string' && typeof s.deck === 'string' && typeof s.player === 'string'));
}
