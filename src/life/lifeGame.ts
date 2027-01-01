/** Der Lebenspunkte-Zähler: reine Regeln, ohne Oberfläche. Änderungen geben immer eine neue Partie zurück. */
import type { Game } from '../analysis/gameLog';

export const LIMITS = { commander: 21, poison: 10, life: 999, seats: 6 } as const;

/** Seltenere Marken, im Zähler eingeklappt. */
export const COUNTERS = { energy: 'Energy', experience: 'Experience', rad: 'Rad' } as const;
export type Counter = keyof typeof COUNTERS;
/** Hat immer höchstens eine Person. */
export const TITLES = { monarch: 'Monarch', initiative: 'Initiative' } as const;
export type Title = keyof typeof TITLES;

export interface LifeSeat {
  /** Deck-ID, bei Gästen `guest:…`. */
  id: string;
  deck: string; player: string;
  /** Farbidentität in Druckreihenfolge, für den Rahmen. */
  colors: string;
  /** Partner stehen einzeln, weil jeder für sich 21 Schaden braucht. Bei Gästen ohne Karten-ID. */
  commanders: { id: string; name: string }[];
  life: number;
  /** Commander-Schaden je Quelle, siehe `source`. */
  damage: Record<string, number>;
  poison: number;
  more: Partial<Record<Counter, number>>;
  /** Wie oft jeder eigene Commander aus der Command Zone gespielt wurde. */
  casts: number[];
  /** Von Hand entschieden: aufgegeben, oder trotz 0 Leben noch dabei (Platinum Angel). */
  fate?: 'out' | 'in';
}
type Board = { seats: LifeSeat[]; active: number; turn: number; /** Platz-ID, solange jemand den Titel hat. */ monarch?: string; initiative?: string };
export interface Clock { minutes: number; ends?: number; left?: number }
export interface LifeGame extends Board {
  start: number;
  /** Wer angefangen hat. Kommt dieser Platz wieder dran, beginnt der nächste Turn. */
  first: number;
  /** Alle Felder gleich herum statt zum jeweiligen Spieler gedreht. */
  flat: boolean;
  /** Der Zähler ist gerade im Vordergrund. */
  open: boolean;
  past: Board[];
  /** Rundentimer wie auf Turnieren: läuft bis `ends` oder steht mit `left` Millisekunden. */
  clock?: Clock;
  /** Schnelles Tippen auf dasselbe Feld lässt sich auf einmal zurücknehmen. */
  last: { key: string; at: number };
}

export type NewSeat = Pick<LifeSeat, 'id' | 'deck' | 'player' | 'colors' | 'commanders'>;
export const source = (seatId: string, commander: number) => `${seatId}/${commander}`;
/** „Kraum, Ludevic's Opus“ → „Kraum“ */
export const shortName = (name: string) => name.split(/,| \/\/ /)[0];
export const nameOf = (s: Pick<LifeSeat, 'player' | 'deck'>) => s.player || s.deck;
export const GUEST = 'guest:';
/** Von wem der Schaden kommt. Bei Gästen kennt die App den Commander nicht und nennt den Namen am Platz. */
export const sourceName = (s: LifeSeat, commander: number) =>
  (s.id.startsWith(GUEST) ? `${nameOf(s)}${s.commanders.length > 1 ? ` #${commander + 1}` : ''}` : shortName(s.commanders[commander].name));

export function newLife(seats: NewSeat[], start: number, first: number, flat = false): LifeGame {
  return {
    seats: seats.map((s) => ({ id: s.id, deck: s.deck, player: s.player, colors: s.colors, commanders: s.commanders, life: start, damage: {}, poison: 0, more: {}, casts: s.commanders.map(() => 0) })),
    start, first, active: first, turn: 1, flat, open: true, past: [], last: { key: '', at: 0 },
  };
}

/** Warum jemand ausgeschieden ist, sonst null. */
export function lost(seat: LifeSeat, seats: LifeSeat[]): string | null {
  if (seat.fate) return seat.fate === 'out' ? 'Conceded' : null;
  for (const s of seats) for (const i of s.commanders.keys()) {
    const n = seat.damage[source(s.id, i)] ?? 0;
    if (n >= LIMITS.commander) return `${n} damage from ${sourceName(s, i)}`;
  }
  if (seat.poison >= LIMITS.poison) return `${seat.poison} poison`;
  return seat.life <= 0 ? 'No life left' : null;
}
export const standing = (g: Board) => g.seats.filter((s) => !lost(s, g.seats));

const SAME = 2500;
const DEEP = 60;
function edit(g: LifeGame, key: string, now: number, next: Partial<Board>): LifeGame {
  const again = key !== '' && key === g.last.key && now - g.last.at < SAME;
  return { ...g, ...next, last: { key, at: now }, past: again ? g.past : [...g.past, { seats: g.seats, active: g.active, turn: g.turn, monarch: g.monarch, initiative: g.initiative }].slice(-DEEP) };
}
const clamp = (x: number, min: number, max: number) => Math.min(max, Math.max(min, x));
const patch = (g: LifeGame, test: (s: LifeSeat) => boolean, fn: (s: LifeSeat) => Partial<LifeSeat>) => g.seats.map((s) => (test(s) ? { ...s, ...fn(s) } : s));
const lifeBy = (s: LifeSeat, by: number) => ({ life: clamp(s.life + by, -LIMITS.life, LIMITS.life) });

export const changeLife = (g: LifeGame, id: string, by: number, now: number) => edit(g, `life ${id}`, now, { seats: patch(g, (s) => s.id === id, (s) => lifeBy(s, by)) });
/** Drain: alle anderen, die noch dabei sind. */
export const changeOthers = (g: LifeGame, id: string, by: number, now: number) =>
  edit(g, `others ${id}`, now, { seats: patch(g, (s) => s.id !== id && !lost(s, g.seats), (s) => lifeBy(s, by)) });
/** Commander-Schaden kostet auch Leben. Zurücknehmen gibt es wieder. */
export const hit = (g: LifeGame, id: string, from: string, by: number, now: number) => edit(g, `hit ${id} ${from}`, now, {
  seats: patch(g, (s) => s.id === id, (s) => {
    const before = s.damage[from] ?? 0;
    const after = clamp(before + by, 0, LIMITS.life);
    return { ...lifeBy(s, before - after), damage: { ...s.damage, [from]: after } };
  }),
});
export const changePoison = (g: LifeGame, id: string, by: number, now: number) => edit(g, `poison ${id}`, now, { seats: patch(g, (s) => s.id === id, (s) => ({ poison: clamp(s.poison + by, 0, 99) })) });
export const changeCasts = (g: LifeGame, id: string, commander: number, by: number, now: number) => edit(g, `cast ${id} ${commander}`, now, {
  seats: patch(g, (s) => s.id === id, (s) => ({ casts: s.casts.map((n, i) => (i === commander ? clamp(n + by, 0, 99) : n)) })),
});
export const changeCounter = (g: LifeGame, id: string, kind: Counter, by: number, now: number) => edit(g, `${kind} ${id}`, now, {
  seats: patch(g, (s) => s.id === id, (s) => ({ more: { ...s.more, [kind]: clamp((s.more[kind] ?? 0) + by, 0, LIMITS.life) } })),
});
/** Nimmt den Titel an sich oder gibt ihn ab, wenn man ihn schon hat. */
export const claim = (g: LifeGame, id: string, title: Title, now: number) => edit(g, '', now, { [title]: g[title] === id ? undefined : id });
export const decide = (g: LifeGame, id: string, fate: LifeSeat['fate'], now: number) => edit(g, '', now, { seats: patch(g, (s) => s.id === id, () => ({ fate })) });

/** Der Nächste im Uhrzeigersinn, der noch dabei ist. */
export function pass(g: LifeGame, now: number): LifeGame {
  let { turn } = g;
  // Scheidet jemand mit einem Titel aus, bekommt ihn, wer gerade am Zug ist, sonst der Nächste. Erst hier, damit ein Vertipper nichts verschiebt.
  const out = (id?: string) => id !== undefined && g.seats.some((s) => s.id === id && lost(s, g.seats));
  const heir = g.seats.map((_, k) => g.seats[(g.active + k) % g.seats.length]).find((s) => !lost(s, g.seats))?.id;
  const titles = { monarch: out(g.monarch) ? heir : g.monarch, initiative: out(g.initiative) ? heir : g.initiative };
  for (let k = 1; k <= g.seats.length; k++) {
    const active = (g.active + k) % g.seats.length;
    if (active === g.first) turn++;
    if (!lost(g.seats[active], g.seats)) return edit(g, '', now, { active, turn, ...titles });
  }
  return g;
}
export const undo = (g: LifeGame): LifeGame => (g.past.length ? { ...g, ...g.past[g.past.length - 1], past: g.past.slice(0, -1), last: { key: '', at: 0 } } : g);

/** Dieselben Plätze, neue Partie. */
/** Neue Partie mit denselben Spielern. Der Rundentimer beginnt von vorn. */
export const again = (g: LifeGame, first: number, now = 0) => {
  const n = newLife(g.seats, g.start, first, g.flat);
  return g.clock && now ? startClock(n, g.clock.minutes, now) : n;
};

export const toSeats = (g: LifeGame): Game['seats'] => g.seats.map((s) => ({ deckId: s.id, deck: s.deck, player: s.player }));

export interface Spot { row: string; column: string; angle: number }
/**
 * Plätze im Uhrzeigersinn um das Handy. Hochkant sitzen die Spieler links und rechts, ein übriger unten.
 * Quer sitzen sie oben und unten, ein übriger links. Der Winkel dreht das Feld zum Spieler.
 */
export function spots(n: number, wide: boolean): Spot[] {
  const half = Math.floor(n / 2);
  const odd = n % 2;
  return Array.from({ length: n }, (_, i): Spot => {
    if (wide) {
      if (i < half) return { row: '1', column: String(odd + i + 1), angle: 180 };
      if (i < 2 * half) return { row: '2', column: String(odd + 2 * half - i), angle: 0 };
      return { row: '1 / span 2', column: '1', angle: 90 };
    }
    if (n === 2) return { row: String(i + 1), column: '1 / span 2', angle: i ? 0 : 180 };
    if (i < half) return { row: String(half - i), column: '1', angle: 90 };
    if (i < 2 * half) return { row: String(i - half + 1), column: '2', angle: -90 };
    return { row: String(half + 1), column: '1 / span 2', angle: 0 };
  });
}

type Raw = Record<string, unknown>;
const isRaw = (x: unknown): x is Raw => typeof x === 'object' && x !== null && !Array.isArray(x);
const int = (x: unknown, or: number) => (typeof x === 'number' && Number.isInteger(x) ? x : or);
const text = (x: unknown) => (typeof x === 'string' ? x.slice(0, 80) : '');
function cleanSeat(x: unknown): LifeSeat | null {
  if (!isRaw(x) || typeof x.id !== 'string' || !x.id || !Array.isArray(x.commanders)) return null;
  const commanders = x.commanders.filter(isRaw).slice(0, 2).map((c) => ({ id: text(c.id), name: text(c.name) }));
  if (!commanders.length) return null;
  const casts = Array.isArray(x.casts) ? x.casts : [];
  return {
    id: x.id, deck: text(x.deck), player: text(x.player), colors: /^[WUBRG]{1,5}$/.test(String(x.colors)) ? String(x.colors) : 'C', commanders,
    life: int(x.life, 40), poison: Math.max(0, int(x.poison, 0)), casts: commanders.map((_, i) => Math.max(0, int(casts[i], 0))),
    more: Object.fromEntries(Object.keys(COUNTERS).map((k) => [k, clamp(int(isRaw(x.more) ? x.more[k] : 0, 0), 0, LIMITS.life)]).filter(([, n]) => n)) as LifeSeat['more'],
    damage: Object.fromEntries(Object.entries(isRaw(x.damage) ? x.damage : {}).filter(([, n]) => int(n, 0) > 0)) as Record<string, number>,
    ...(x.fate === 'out' || x.fate === 'in' ? { fate: x.fate } : {}),
  };
}
/** Liest eine gespeicherte Partie. Was nicht stimmt, ergibt null. */
/** Auswahl für den Rundentimer in Minuten. */
export const ROUNDS = [50, 60, 75, 80, 90];
export const startClock = (g: LifeGame, minutes: number, now: number): LifeGame => ({ ...g, clock: minutes > 0 ? { minutes, ends: now + minutes * 60_000 } : undefined });
export const timeLeft = (c: Clock, now: number) => (c.ends === undefined ? c.left ?? 0 : c.ends - now);
/** Hält den Timer an oder lässt ihn weiterlaufen. */
export const toggleClock = (g: LifeGame, now: number): LifeGame => {
  if (!g.clock) return g;
  const { minutes, ends } = g.clock, left = timeLeft(g.clock, now);
  return { ...g, clock: ends === undefined ? { minutes, ends: now + left } : { minutes, left } };
};
/** „72:05“, nach Ablauf „+1:30“. */
export const clockText = (ms: number) => {
  const s = ms >= 0 ? Math.ceil(ms / 1000) : Math.floor(-ms / 1000);
  return `${ms < 0 ? '+' : ''}${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
function cleanClock(x: unknown): { clock?: Clock } {
  if (!isRaw(x)) return {};
  const minutes = int(x.minutes, 0), ends = int(x.ends, 0), left = int(x.left, 0);
  if (minutes < 1 || minutes > 600) return {};
  return { clock: ends > 0 ? { minutes, ends } : { minutes, left } };
}

export function cleanLife(x: unknown): LifeGame | null {
  if (!isRaw(x) || !Array.isArray(x.seats)) return null;
  const seats = x.seats.map(cleanSeat);
  if (seats.length < 2 || seats.length > LIMITS.seats || seats.some((s) => !s) || new Set(seats.map((s) => s!.id)).size < seats.length) return null;
  const holder = (id: unknown) => seats.find((s) => s!.id === id)?.id;
  const at = (n: unknown) => clamp(int(n, 0), 0, seats.length - 1);
  return {
    seats: seats as LifeSeat[], start: clamp(int(x.start, 40), 1, LIMITS.life), first: at(x.first), active: at(x.active), turn: Math.max(1, int(x.turn, 1)), monarch: holder(x.monarch), initiative: holder(x.initiative),
    flat: x.flat === true, open: x.open === true, past: [], last: { key: '', at: 0 }, ...cleanClock(x.clock),
  };
}

const KEY = 'deckvergleich-life-v1';
export function loadLife(): LifeGame | null {
  try { return cleanLife(JSON.parse(localStorage.getItem(KEY) ?? 'null')); } catch { return null; }
}
/** Das Zurücknehmen gilt nur, solange der Zähler offen ist, und wird nicht gespeichert. */
export function saveLife(g: LifeGame | null): void {
  try { if (g) localStorage.setItem(KEY, JSON.stringify({ ...g, past: undefined, last: undefined })); else localStorage.removeItem(KEY); } catch { /* Ohne Speicher zählt die App trotzdem weiter. */ }
}
