import type { Card, Deck } from '../types';
import { LAST_POD_TURN, prepare, rng, tidy, worth, type Prepared } from './simulate';

/** Womit eine Partie endet: Combo, Karte wie Thassa's Oracle, Abfluss durch Auslöser, endlose Züge oder Schaden. */
export type Win = 'combo' | 'card' | 'drain' | 'turns' | 'damage';
export interface Prey { card: Card; value: number }

/** Ein Angriff: ganzer Schaden, Zahl der Angreifer, Anteil, der an Blockern vorbeikommt, und der Commander, wenn er zuschlägt. */
export interface Attack { force: number; bodies: number; slip: number; boss: { id: string; hit: number; times: number; slip: number; infect: boolean } | null }

/** Was die anderen von einem Deck sehen und mit ihm tun können. */
export interface Seat {
  life(): number; hurt(n: number): void; kill(): void;
  won(): boolean; how(): Win; turn(): number; again(): boolean;
  hand(): Card[];
  /** Offenes Mana in fremden Zügen, Mana im eigenen Zug. */
  open(): number; mana(): number;
  price(c: Card): number; spend(c: Card, price: number, own: boolean): void;
  /** Alle Kreaturen, frische (können blocken, weil sie nicht angegriffen haben), alte. */
  /** So viel von einem Angriff auf diesen Spieler kommt durch. */
  exposed(): number;
  creatures(): number; ready(): number; team(): number; force(): number;
  /** Combo-Teile, die noch fehlen. */
  closest(): number;
  stax(): number; threat(): number;
  /** Lohnendstes Ziel für dieses Removal. */
  prey(by: Card): Prey | null;
  /** Was ein Boardwipe kosten würde. */
  stake(kinds: string, limit?: number): number;
  lose(c: Card): void; trade(n: number): void; wiped(kinds: string, limit?: number): void;
  library(): number; graves(): number; mill(n: number): void; discard(n: number): void;
}

/** Die Mitspieler aus Sicht eines Decks. */
export interface Table {
  join(seat: Seat): void; say(x: string): void;
  rivals(): number; left(): number;
  /** Diese Angriffe auf das Leben geben den angerichteten Schaden zurück. */
  burn(each: number, all: boolean): number; poison(n: number): number; spread(n: number): number; attack(a: Attack): number; knock(): number; finish(): void;
  mill(n: number, all: boolean, times: number): number; discard(n: number): void; graves(): number;
  /** Commander-Schaden auf dem Gegner, der gerade angegriffen wird. */
  marked(): number;
  /** Kommt der Zauber durch? Und der Siegversuch? */
  allows(c: Card): boolean; claim(by: Win, cast: Card[], lying: Card[]): boolean;
  /** Anteil des Manas, den fremde Stax-Karten kosten. */
  drag(): number;
  prey(c: Card): number; removal(c: Card): void; sweeps(c: Card): number; sweep(c: Card): void;
  /** Steht ein Gegner kurz vor dem Sieg? */
  danger(): boolean;
}

export interface SeatState { life: number; creatures: number; hand: number; out: boolean }
export interface PodTurn { seat: number; turn: number; events: string[]; after: SeatState[] }
export interface PodGame {
  /** Platz des Siegers, −1 = niemand bis Turn 20. */
  winner: number; turn: number; how: Win;
  /** Siegversuche je Platz und wie viele davon die anderen verhindert haben. */
  tries: number[]; stopped: number[];
  /** Turn, in dem ein Platz ausgeschieden ist, 0 = nie. */
  out: number[];
  log: PodTurn[];
}

const front = (c: Card) => c.name.split(' // ')[0];
/** Trifft dieser Counterspell den Zauber, und kann der andere den Aufpreis nicht bezahlen? */
export const stops = (by: Card, c: Card, mana: number) => (!by.bars || by.bars.split('|').some((k) => (k === 'Noncreature' ? !/Creature/.test(c.type) : k.startsWith('hue:') ? c.pips.includes(k[4]) : c.type.includes(k)))) &&
  (by.upTo === undefined || c.mv <= by.upTo) && (by.toll === undefined || mana < by.toll);

/** Spielt eine Partie am Tisch. `g` legt das Mischen fest, `names` braucht nur, wer mitliest. */
export function playPod(decks: Prepared[], g: number, names?: string[]): PodGame {
  const rand = rng(g * 7919 + 11), n = decks.length;
  const seats: Seat[] = [], out: number[] = Array(n).fill(0), venom: number[] = Array(n).fill(0), kept: number[] = Array(n).fill(0);
  const tries: number[] = Array(n).fill(0), stopped: number[] = Array(n).fill(0);
  /** Commander-Schaden: Angreifer → Commander und Ziel. */
  const scars = new Map<string, number>();
  const log: PodTurn[] = [];
  let events: string[] = [], active = 0;
  const name = (i: number) => names?.[i] ?? '';
  const say = (x: string) => { if (names) events.push(x); };
  const foes = (me: number) => { const all: number[] = []; for (let k = 1; k < n; k++) { const i = (me + k) % n; if (!out[i]) all.push(i); } return all; };
  /** Der Stärkste unter den Gegnern. */
  const top = (me: number) => foes(me).reduce((a, b) => (a < 0 || seats[b].threat() > seats[a].threat() ? b : a), -1);
  const check = (i: number) => {
    if (out[i] || (seats[i].life() > 0 && venom[i] < 10)) return;
    out[i] = Math.max(1, seats[active].turn());
    say(`${name(i)} is out of the game`);
  };
  const hit = (i: number, x: number) => { const before = Math.max(0, seats[i].life()); seats[i].hurt(x); check(i); return Math.min(before, x); };
  /** Billigste Karte aus der Hand, die passt und bezahlbar ist. */
  const cheapest = (i: number, mana: number, fits: (c: Card) => boolean) => {
    let best: Card | undefined, low = 99;
    for (const c of seats[i].hand()) if (fits(c)) { const p = seats[i].price(c); if (p <= mana && p < low) { best = c; low = p; } }
    return best && { card: best, price: low };
  };
  /** Der aktive Spieler schützt seinen Zauber mit eigenem Counter oder Schutz. */
  const shielded = (me: number, against: Card) => {
    const own = cheapest(me, seats[me].mana(), (c) => (c.counter ? stops(c, against, 0) : Boolean(c.protect) && /Instant/.test(c.type)));
    if (!own) return false;
    seats[me].spend(own.card, own.price, true);
    say(`${name(me)} protects it with ${front(own.card)}`);
    return true;
  };
  const guarded = (i: number, worthIt: number) => {
    if (worthIt < 12) return false;
    const own = cheapest(i, seats[i].open(), (c) => Boolean(c.protect) && /Instant/.test(c.type));
    if (!own) return false;
    seats[i].spend(own.card, own.price, false);
    say(`${name(i)} saves it with ${front(own.card)}`);
    return true;
  };
  const pick = (me: number, c: Card) => {
    let at = -1, prey: Prey | null = null, most = 0;
    for (const i of foes(me)) {
      const p = seats[i].prey(c);
      if (!p) continue;
      const x = p.value * (0.8 + Math.min(0.6, seats[i].threat() / 60));
      if (x > most) { most = x; at = i; prey = p; }
    }
    return { at, prey, most };
  };

  const tableOf = (me: number): Table => ({
    say, join: (s) => { seats[me] = s; },
    rivals: () => foes(me).length,
    left: () => foes(me).reduce((x, i) => x + Math.max(0, seats[i].life()), 0),
    burn(each, all) {
      if (each <= 0) return 0;
      if (all) return foes(me).reduce((x, i) => x + hit(i, each), 0);
      const dying = foes(me).filter((i) => seats[i].life() <= each);
      const at = dying.length ? dying[0] : top(me);
      return at < 0 ? 0 : hit(at, each);
    },
    poison(k) {
      const at = foes(me).reduce((a, b) => (a < 0 || venom[b] > venom[a] ? b : a), -1);
      if (at < 0) return 0;
      venom[at] += k;
      if (names) say(`${name(at)} has ${Math.round(venom[at])} poison counters`);
      check(at);
      return 4 * k;
    },
    spread(k) { let x = 0; for (const i of foes(me)) if (venom[i] > 0) { venom[i] += k; x += 4 * k; check(i); } return x; },
    knock() { const at = top(me); if (at < 0) return 0; const x = Math.max(0, seats[at].life()); seats[at].kill(); check(at); return x; },
    finish() { for (const i of foes(me)) { seats[i].kill(); check(i); } },
    marked: () => { const at = top(me); let x = 0; for (const [k, v] of scars) if (k.startsWith(`${me}>`) && k.endsWith(`>${at}`)) x = Math.max(x, v); return x; },
    attack({ force, bodies, slip, boss }) {
      const list = foes(me);
      if (!list.length || force <= 0) return 0;
      const blockers = (i: number) => seats[i].ready() + kept[i];
      const through = (i: number, share: number) => {
        const b = Math.min(blockers(i), bodies * share * (1 - slip));
        return { hurt: force * share * seats[i].exposed() * Math.max(0, 1 - (1.25 * b) / Math.max(1, bodies * share)), blocked: b };
      };
      // Wer selbst bedroht ist, lässt einen Teil der Kreaturen zu Hause, außer der Angriff schaltet jemanden aus.
      const danger = Math.max(...list.map((i) => seats[i].force())), life = seats[me].life();
      const kills = list.some((i) => through(i, 1).hurt >= seats[i].life());
      let share = kills || danger * 1.2 < life ? 1 : danger * 0.7 < life ? 0.7 : 0.4;
      kept[me] = bodies * (1 - share);
      let dealt = 0, main = -1;
      const order = list.map((i) => ({ i, threat: seats[i].threat() * (0.6 + 0.4 * (through(i, share).hurt / (force * share))) + rand() * 4 })).sort((a, b) => b.threat - a.threat);
      const fight = (i: number, part: number, x: number, blocked: number) => {
        if (main < 0) main = i;
        say(`Attacks ${name(i)} for ${Math.round(x)}`);
        dealt += hit(i, x);
        const lost = Math.floor(blocked * 0.35 + rand()), own = Math.floor(blocked * 0.3 + rand());
        if (lost && !out[i]) seats[i].trade(lost);
        if (own) seats[me].trade(own);
        share -= part;
      };
      // Erst alle, die sich ausschalten lassen, dann der Stärkste.
      for (const { i } of order) {
        const { hurt, blocked } = through(i, share), need = seats[i].life();
        if (share > 0.01 && hurt >= need) { const part = share * (need / hurt); fight(i, part, need, blocked * (need / hurt)); }
      }
      const rest = order.find(({ i }) => !out[i]);
      if (rest && share > 0.05) {
        const { hurt, blocked } = through(rest.i, share);
        if (hurt >= 1) fight(rest.i, share, hurt, blocked); else kept[me] += bodies * share;
      }
      if (boss && main >= 0 && !out[main]) {
        const open = Math.max(0, 1 - blockers(main) / Math.max(1, bodies));
        if (rand() < boss.slip + (1 - boss.slip) * open) {
          const x = boss.hit * boss.times;
          if (boss.infect) { venom[main] += x; if (names) say(`${name(main)} has ${Math.round(venom[main])} poison counters`); }
          else {
            const key = `${me}>${boss.id}>${main}`, sum = (scars.get(key) ?? 0) + x;
            scars.set(key, sum);
            if (sum >= 21) { say(`${Math.round(sum)} commander damage`); seats[main].kill(); }
          }
          check(main);
        }
      }
      return dealt;
    },
    mill(k, all, times) {
      const list = foes(me), at = all ? list : list.length ? [list.reduce((a, b) => (seats[b].library() < seats[a].library() ? b : a))] : [];
      let sum = 0;
      for (const i of at) { const x = Math.min(seats[i].library(), Math.round((k < 0 ? seats[i].library() / 2 : k) * times)); if (x > 0) { seats[i].mill(x); sum += x; } }
      return sum;
    },
    discard(k) { const list = foes(me); for (let j = 0; j < k && list.length; j++) seats[list[j % list.length]].discard(1); },
    graves: () => foes(me).reduce((x, i) => x + seats[i].graves(), 0),
    drag: () => Math.min(0.65, foes(me).reduce((x, i) => x + seats[i].stax(), 0) * 0.13),
    danger: () => foes(me).some((i) => seats[i].closest() === 0 || (seats[i].closest() === 1 && seats[i].turn() >= 4) || seats[i].force() >= seats[me].life()),
    allows(c) {
      const s = seats[me];
      for (const i of foes(me)) {
        const held = seats[i].hand().filter((x) => x.counter);
        if (!held.length) continue;
        const score = worth(c, s.turn()) + (c.tutor && s.closest() <= 1 ? 7 : 0) + (c.stax ? 6 : 0) + (c.sweep ? seats[i].stake(c.sweep[2], c.limit) * 0.6 : 0);
        if (score < (held.length > 1 ? 11 : 16)) continue;
        const by = cheapest(i, seats[i].open(), (x) => Boolean(x.counter) && stops(x, c, s.mana()));
        if (!by) continue;
        seats[i].spend(by.card, by.price, false);
        say(`${name(i)} counters ${front(c)} with ${front(by.card)}`);
        if (!shielded(me, by.card)) return false;
      }
      return true;
    },
    claim(_by, cast, lying) {
      tries[me]++;
      const s = seats[me], still = lying.filter((c) => !c.land);
      say(cast.length || lying.length ? `Goes for the win with ${[...cast, ...lying].slice(0, 4).map(front).join(' + ')}` : 'Goes for the win');
      for (const i of foes(me)) for (let k = 0; k < 4; k++) {
        const counter = cheapest(i, seats[i].open(), (x) => Boolean(x.counter) && cast.some((c) => stops(x, c, s.mana())));
        // Removal hilft nur gegen Karten, die schon liegen, und nur als Instant.
        const hits = (x: Card) => still.find((c) => (/Creature/.test(c.type) ? !x.spares && (!x.limit || (c.power ?? 0) + (c.butt ?? 0) <= x.limit) : Boolean(x.hitsStax)));
        const removal = counter ? undefined : cheapest(i, seats[i].open(), (x) => Boolean(x.removal) && /Instant/.test(x.type) && Boolean(hits(x)));
        const answer = counter ?? removal;
        if (!answer) break;
        seats[i].spend(answer.card, answer.price, false);
        say(`${name(i)} answers with ${front(answer.card)}`);
        if (shielded(me, answer.card)) continue;
        if (removal) s.lose(hits(removal.card)!);
        stopped[me]++;
        return false;
      }
      return true;
    },
    prey: (c) => pick(me, c).most,
    removal(c) {
      const { at, prey, most } = pick(me, c);
      if (!prey || most < 3) return;
      say(`${front(c)} hits ${name(at)}'s ${front(prey.card)}`);
      if (!guarded(at, prey.value)) seats[at].lose(prey.card);
    },
    sweeps(c) {
      const [, sided, kinds] = c.sweep!;
      return foes(me).reduce((x, i) => x + seats[i].stake(kinds, c.limit), 0) * 0.6 - (sided ? 0 : seats[me].stake(kinds, c.limit) * 1.2);
    },
    sweep(c) {
      const [, sided, kinds] = c.sweep!;
      for (const i of [...foes(me), ...(sided ? [] : [me])]) {
        const stake = seats[i].stake(kinds, c.limit);
        if (stake > 0 && (i === me || !guarded(i, stake))) { say(`${name(i)} loses ${kinds.includes('c') ? 'creatures' : 'artifacts and enchantments'}`); seats[i].wiped(kinds, c.limit); }
      }
    },
  });

  const games = decks.map((d, i) => d.start(g * 8 + i, undefined, tableOf(i)));
  const state = (): SeatState[] => seats.map((s, i) => ({ life: Math.max(0, Math.round(s.life())), creatures: Math.round(s.creatures()), hand: s.hand().length, out: out[i] > 0 }));
  const over = (winner: number): PodGame => ({ winner, turn: winner < 0 ? LAST_POD_TURN : seats[winner].turn(), how: winner < 0 ? 'damage' : seats[winner].how(), tries, stopped, out, log });
  const done = new Set<number>();
  for (active = Math.floor(rand() * n); ; active = (active + 1) % n) {
    if (out[active] || done.has(active)) { if (out.every((x, i) => x > 0 || done.has(i))) return over(-1); continue; }
    const s = seats[active];
    for (let more = true; more;) {
      events = []; kept[active] = -1;
      if (!games[active].step()) done.add(active);
      if (kept[active] < 0) kept[active] = s.team();
      if (!s.won()) check(active);
      if (names) log.push({ seat: active, turn: s.turn(), events: tidy(events), after: state() });
      if (s.won()) return over(active);
      const left = out.flatMap((x, i) => (x ? [] : [i]));
      if (left.length === 1) return over(left[0]);
      if (!left.length) return over(-1);
      more = s.again() && !out[active] && !done.has(active);
    }
  }
}

/** Ein Platz: ein festes Deck oder, bei Bots, mehrere, aus denen jede Partie ein anderes nimmt. */
export type PodEntry = Deck[];
export interface PodStats {
  games: number;
  seats: { wins: number; tries: number; stopped: number; how: Record<Win, number>; /** Siege je Turn. */ turns: number[] }[];
  /** Partien je Turn, in dem sie enden. Der letzte Eintrag sammelt Partien ohne Sieger. */
  ends: number[]; none: number;
}
export const emptyStats = (seats: number): PodStats => ({
  games: 0, none: 0, ends: Array(LAST_POD_TURN + 1).fill(0),
  seats: Array.from({ length: seats }, () => ({ wins: 0, tries: 0, stopped: 0, how: { combo: 0, card: 0, drain: 0, turns: 0, damage: 0 }, turns: Array(LAST_POD_TURN + 1).fill(0) })),
});

/** Schon vorbereitete Decks, für mehrere Tische mit gleich vielen Plätzen. */
export type ReadyDecks = WeakMap<Deck, Prepared>;

/** Bereitet die Plätze vor. Gespielt wird Partie für Partie, damit der Worker Zwischenstände melden und abbrechen kann. */
export function podTable(entries: PodEntry[], seed = 7, ready: ReadyDecks = new WeakMap()) {
  const get = (d: Deck) => { let x = ready.get(d); if (!x) ready.set(d, (x = prepare(d, entries.length, seed, undefined, true))); return x; };
  const seated = (g: number) => entries.map((list, i) => list[(g * 7 + i * 3) % list.length]);
  return {
    seated,
    play: (g: number, names?: string[]) => playPod(seated(g).map(get), g, names),
  };
}

export function addGame(stats: PodStats, r: PodGame): void {
  stats.games++;
  r.tries.forEach((x, i) => { stats.seats[i].tries += x; stats.seats[i].stopped += r.stopped[i]; });
  if (r.winner < 0) { stats.none++; stats.ends[LAST_POD_TURN]++; return; }
  const s = stats.seats[r.winner];
  s.wins++; s.how[r.how]++; s.turns[Math.min(LAST_POD_TURN, r.turn)]++;
  stats.ends[Math.min(LAST_POD_TURN, r.turn)]++;
}

export function simulatePod(entries: PodEntry[], games = 400, seed = 7): PodStats {
  const table = podTable(entries, seed), stats = emptyStats(entries.length);
  for (let g = 0; g < games; g++) addGame(stats, table.play(g));
  return stats;
}
