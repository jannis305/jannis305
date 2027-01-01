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

type Seat = Game['seats'][number];
function tally(games: Game[], own: (s: Seat) => boolean): DeckRecord {
  const played = games.filter((g) => g.seats.some(own));
  const won = played.filter((g) => g.seats.some((s) => s.deckId === g.winner && own(s)));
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

export const record = (games: Game[], deckId: string): DeckRecord => tally(games, (s) => s.deckId === deckId);

export interface PlayerRecord extends DeckRecord {
  player: string;
  /** Deck mit den meisten Siegen dieser Person. */
  best: { deck: string; wins: number } | null;
}
/** Bilanz je Spieler, die meisten Siege je Partie zuerst. Decks ohne Spieler fehlen. */
export function playerRecords(games: Game[]): PlayerRecord[] {
  return [...new Set(games.flatMap((g) => g.seats.map((s) => s.player)))].filter(Boolean).map((player) => {
    const wins = new Map<string, number>();
    for (const g of games) for (const s of g.seats) if (s.player === player && s.deckId === g.winner) wins.set(s.deck, (wins.get(s.deck) ?? 0) + 1);
    const top = [...wins].sort((a, b) => b[1] - a[1])[0];
    return { player, ...tally(games, (s) => s.player === player), best: top ? { deck: top[0], wins: top[1] } : null };
  }).sort((a, b) => b.wins / b.games - a.wins / a.games || b.games - a.games || a.player.localeCompare(b.player));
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

/** So viele Punkte Vorsprung machen die Siegchance e-mal so groß. Gemessen an 7.370 simulierten Partien mit 201 Decks. */
const SPREAD = 25;
/** So weit liegt die Berechnung üblicherweise daneben (Abweichung von den Angaben der Spieler). Wenige Partien verschieben deshalb wenig. */
const DOUBT = 7;
/**
 * Welche Korrektur passt am besten zu allen Partien? Starke Gegner zählen dabei mehr als schwache.
 * `raw`: berechnete Punkte ohne Korrektur. Decks ohne Punkte gelten als so stark wie ihre Gegner.
 */
export function fitAdjust(games: Game[], raw: Map<string, number>): Map<string, number> {
  const fit = new Map([...raw.keys()].map((id) => [id, 0]));
  const won = games.filter((g) => g.seats.some((s) => s.deckId === g.winner));
  for (let round = 0; round < 40; round++) {
    const pull = new Map([...fit].map(([id, x]) => [id, [-x / DOUBT ** 2, 1 / DOUBT ** 2]]));
    for (const g of won) {
      const known = g.seats.flatMap((s) => (raw.has(s.deckId) ? [raw.get(s.deckId)! + fit.get(s.deckId)!] : []));
      const middle = known.length ? known.reduce((a, b) => a + b, 0) / known.length : 0;
      const odds = g.seats.map((s) => Math.exp(((raw.has(s.deckId) ? raw.get(s.deckId)! + fit.get(s.deckId)! : middle) - middle) / SPREAD));
      const all = odds.reduce((a, b) => a + b, 0);
      g.seats.forEach((s, i) => {
        const p = pull.get(s.deckId), chance = odds[i] / all;
        if (p) { p[0] += (Number(s.deckId === g.winner) - chance) / SPREAD; p[1] += (chance * (1 - chance)) / SPREAD ** 2; }
      });
    }
    for (const [id, [slope, bend]] of pull) fit.set(id, fit.get(id)! + slope / bend);
  }
  return fit;
}

/** Ab so vielen Partien lohnt sich der Vergleich mit der Simulation. */
export const ENOUGH = 3;
export const podKey = (g: Game) => g.seats.map((s) => s.deckId).sort().join('+');
/** Die Pods, die für den Vergleich gespielt werden müssen: nur mit noch gespeicherten Decks und nur, wenn eines davon oft genug dabei war. */
export function podsToCompare(games: Game[], saved: Set<string>): string[][] {
  const whole = games.filter((g) => g.seats.every((s) => saved.has(s.deckId)));
  const count = new Map<string, number>();
  for (const g of whole) for (const s of g.seats) count.set(s.deckId, (count.get(s.deckId) ?? 0) + 1);
  return [...new Map(whole.filter((g) => g.seats.some((s) => count.get(s.deckId)! >= ENOUGH)).map((g) => [podKey(g), g.seats.map((s) => s.deckId).sort()])).values()];
}
/** Siegquote in echten Partien und in der Simulation derselben Pods. `shares`: simulierte Siegquote je Pod und Deck. */
export function realAndSimulated(games: Game[], deckId: string, shares: Map<string, Map<string, number>>): { games: number; real: number; simulated: number } | null {
  const fit = games.flatMap((g) => { const x = shares.get(podKey(g))?.get(deckId); return x === undefined ? [] : [{ won: g.winner === deckId, x }]; });
  if (fit.length < ENOUGH) return null;
  return { games: fit.length, real: fit.filter((f) => f.won).length / fit.length, simulated: fit.reduce((a, f) => a + f.x, 0) / fit.length };
}

/** Liest gespeicherte Partien und lässt Unvollständiges weg. */
export function cleanGames(x: unknown): Game[] {
  if (!Array.isArray(x)) return [];
  return x.filter((g): g is Game => typeof g?.id === 'string' && /^\d{4}-\d\d-\d\d$/.test(g.date) && typeof g.winner === 'string' &&
    Number.isInteger(g.turn) && Array.isArray(g.seats) && g.seats.length >= 2 && g.seats.every((s: Game['seats'][number]) => typeof s?.deckId === 'string' && typeof s.deck === 'string' && typeof s.player === 'string'));
}
