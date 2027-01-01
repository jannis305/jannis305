import type { Card, DeckCard } from '../types';

/** src/analysis/staples.json: [Karte, Farben, Gruppe, Anteil in mehrfarbigen Listen, Anteil in einfarbigen Listen] in Prozent. */
export interface StapleFile { date: string; lists: number; cards: [string, string, string, number, number][] }
/** Eine Zeile im Vergleich mit cEDH-Listen. `from` bis `to` ist die mittlere Hälfte dieser Listen. */
export interface CedhRow { key: string; label: string; value: number; from: number; to: number; fit: 'low' | 'fits' | 'high'; cards: string[] }
export interface CedhCheck { rows: CedhRow[]; turns: { turn: number; share: number; typical: number }[] }

/** Anteil der Testpartien, die eine mittlere cEDH-Liste bis Turn 3, 4, 5 und 6 gewinnt. */
const TYPICAL_WINS: [number, number][] = [[3, 0.03], [4, 0.17], [5, 0.4], [6, 0.63]];

/** Kostet kein Mana: Force of Will, Fierce Guardianship, Mental Misstep. `categorize` gibt solchen Karten die höchste Geschwindigkeit. */
export const free = (c: Card) => {
  const speed = Math.max(c.counter ?? 0, c.protect ?? 0, c.removal ?? 0);
  return !c.land && (speed >= 1.45 || (speed > 0 && c.mv > 0 && (c.phy ?? 0) >= c.mv));
};
/** Mana, das in den ersten Turns mehr bringt, als es kostet, oder für höchstens ein Mana liegen bleibt. */
export const fast = (c: Card) => !c.land && !c.suspend && c.mv <= 2 && (c.gc === 'fastmana' || Boolean(c.burst) || (c.mv <= 1 && Boolean(c.ramp)));

/**
 * Vergleicht ein Deck mit 37 Listen bekannter cEDH-Commander (Durchschnittslisten von EDHREC, Stand Dezember 2026).
 * Das ist eine Einordnung und ändert keine Punkte.
 */
export function cedhCheck(commanders: Card[], list: DeckCard[], wonBy: number[], avgMv: number): CedhCheck {
  const blue = commanders.some((c) => c.ci.includes('U'));
  const row = (key: string, label: string, from: number, to: number, test: (c: Card) => unknown): CedhRow => {
    const hits = list.filter((x) => test(x.card)), value = hits.reduce((s, x) => s + x.qty, 0);
    return { key, label, value, from, to, fit: value < from ? 'low' : value > to ? 'high' : 'fits', cards: hits.map((x) => x.card.name) };
  };
  const mv = Math.round(avgMv * 10) / 10;
  return {
    rows: [
      row('fast', 'Fast mana', 10, 15, fast),
      row('tutors', 'Tutors', 8, 14, (c) => c.tutor && !c.land),
      row('free', 'Free interaction', blue ? 6 : 1, blue ? 8 : 2, free),
      ...(blue ? [row('counters', 'Counterspells', 9, 13, (c) => c.counter)] : []),
      { ...row('lands', 'Lands', 26, 29, (c) => c.land), cards: [] },
      { key: 'mv', label: 'Average mana value', value: mv, from: 1.9, to: 2.2, fit: mv < 1.9 ? 'low' : mv > 2.2 ? 'high' : 'fits', cards: [] },
    ],
    turns: TYPICAL_WINS.map(([turn, typical]) => ({ turn, typical, share: wonBy[turn - 1] ?? 0 })),
  };
}

/** Seite des Commanders bei EDH Top 16. Partner stehen dort in alphabetischer Reihenfolge. */
export const top16Url = (commanders: Pick<Card, 'name'>[]) =>
  commanders.length ? `https://edhtop16.com/commander/${encodeURIComponent(commanders.map((c) => c.name).sort().join(' / '))}` : 'https://edhtop16.com/';

/** Ab dieser Punktzahl zeigt die Deckseite, was bis cEDH fehlt. */
export const CEDH_FROM = 60;

/** Für den Pod-Vergleich: [schnelles Mana, kostenlose Antworten]. */
export const cedhCounts = (list: DeckCard[]) => [fast, free].map((test) => list.reduce((s, x) => s + (test(x.card) ? x.qty : 0), 0));

/** Chance, unter `seen` Karten mindestens eine von `hits` zu finden. */
export function drawn(hits: number, size: number, seen: number): number {
  let none = 1;
  for (let i = 0; i < Math.min(seen, size); i++) none *= Math.max(0, size - hits - i) / (size - i);
  return 1 - none;
}
const among = (list: DeckCard[], test: (c: Card) => unknown, seen: number) =>
  drawn(list.reduce((s, x) => s + (test(x.card) ? x.qty : 0), 0), list.reduce((s, x) => s + x.qty, 0), seen);
/** Hält andere auf, ohne Mana zu kosten. Reiner Schutz für eigene Karten zählt nicht. */
const stops = (c: Card) => free(c) && Boolean(c.counter || c.removal);

/** Wie oft die ersten sieben Karten das Wichtigste enthalten, ohne Mulligan. */
export const opening = (list: DeckCard[]) => ([['Fast mana', fast], ['A tutor', (c: Card) => c.tutor && !c.land], ['A free answer', stops]] as [string, (c: Card) => unknown][])
  .map(([label, test]) => ({ label, chance: among(list, test, 7) }));

/** Für jedes Deck: Wie wahrscheinlich hat bis zu seinem üblichen Siegzug jemand anderes eine kostenlose Antwort gezogen? */
export const tableAnswers = (seats: { list: DeckCard[]; win: number }[]) => seats.map(({ win }, me) =>
  1 - seats.reduce((none, other, i) => (i === me ? none : none * (1 - among(other.list, stops, 7 + Math.max(0, Math.round(win) - 1)))), 1));
