import type { Card, Deck, Lock } from '../types';
import { binding, STAX_POINTS } from './stax';
import { LAST_POD_TURN } from './turns';
import { prepare, rng, fear, tidy, type Prepared } from './simulate';

/** Womit eine Partie endet: Combo, Karte wie Thassa's Oracle, Abfluss durch Auslöser, endlose Züge oder Schaden. */
export type Win = 'combo' | 'card' | 'drain' | 'turns' | 'damage';
export interface Prey { card: Card; value: number }

/** Ein Angriff: ganzer Schaden, Zahl der Angreifer, Anteil, der an Blockern vorbeikommt, und der Commander, wenn er zuschlägt. `used`: So viele haben am Ende angegriffen. */
export interface Attack { force: number; bodies: number; slip: number; used?: number; boss: { id: string; hit: number; times: number; slip: number; infect: boolean } | null }

/** Was alle am Tisch von einem Spieler sehen: Schaden pro Zug, Handkarten, Manaquellen, Kartenmotoren, Stax, Planeswalker, Kreaturen, Wert des Boards und Combo-Teile, die neben Board und Commander noch fehlen. */
/** `heat`: Direktschaden aus der letzten Runde, z. B. Impact Tremors mit Norin. */
export interface Signs { force: number; heat: number; hand: number; mana: number; engines: number; stax: number; walkers: number; creatures: number; board: number; shown: number }

/** Was die anderen von einem Deck sehen und mit ihm tun können. */
export interface Seat {
  /** Anteil des letzten eigenen Zugs, den Stax genommen hat. */
  grip?(): number;
  /** Was im Zug eines Gegners von selbst passiert. Ergebnis ist der Direktschaden. */
  passing?(): number;
  life(): number; hurt(n: number): void; kill(): void;
  won(): boolean; how(): Win; turn(): number; again(): boolean;
  hand(): Card[];
  /** Offenes Mana in fremden Zügen, Mana im eigenen Zug. */
  open(): number; mana(): number;
  price(c: Card): number; spend(c: Card, price: number, own: boolean): void;
  /** Alle Kreaturen, frische (können blocken, weil sie nicht angegriffen haben), alte. */
  /** So viel von einem Angriff auf diesen Spieler kommt durch. */
  exposed(): number;
  /** Karten wie Propaganda und Silent Arbiter, Mana, das dafür da ist, und die Zahlung. */
  gates?(): NonNullable<Card['gate']>[]; purse?(): number; pay?(n: number): void;
  creatures(): number; ready(): number; team(): number; force(): number;
  /** Spielt das Deck Combos? Das sagt man vor der Partie. */
  combos(): boolean;
  /** Eigene Stax-Karten und Karten wie Grand Abolisher im Spiel. */
  chains(): Card[]; signs(): Signs;
  /** Lohnendstes Ziel für dieses Removal. */
  prey(by: Card): Prey | null;
  /** Was ein Boardwipe kosten würde. */
  stake(kinds: string, limit?: number): number;
  /** Was dieser Spieler opfert, wenn er selbst wählt: das Schwächste (`nontoken`: kein Token) oder das Stärkste. */
  bait(most: boolean, nontoken: boolean): { card?: Card; value: number } | null;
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
  /** Was Stax-Karten in diesem Zug verbieten: fremde und die eigenen, die auch den Besitzer treffen. */
  locks(own?: Card[]): Lock;
  prey(c: Card): number; removal(c: Card): void; sweeps(c: Card): number; sweep(c: Card): void;
  /** Steht ein Gegner kurz vor dem Sieg? */
  danger(): boolean;
}

/** `feared`: Ihn hält der Tisch gerade für den Stärksten. `locked`: Stax lässt ihm kaum noch etwas. `stax`: seine Stax-Karten im Spiel. */
export interface SeatState { life: number; creatures: number; hand: number; out: boolean; feared?: boolean; locked?: boolean; stax?: string[] }
export interface PodTurn { seat: number; turn: number; events: string[]; after: SeatState[] }
export interface PodGame {
  /** Platz des Siegers, −1 = niemand bis Turn 20. */
  winner: number; turn: number; how: Win;
  /** Siegversuche je Platz und wie viele davon die anderen verhindert haben. */
  tries: number[]; stopped: number[];
  /** Turn, in dem ein Platz ausgeschieden ist, 0 = nie. */
  out: number[];
  /** Turn, ab dem Stax einen Platz zum ersten Mal ausgesperrt hat, und ab dem ein Platz andere aussperrt, 0 = nie. `sealed`: alle verbliebenen Gegner zugleich. */
  locked: number[]; jails: number[]; sealed: boolean[];
  log: PodTurn[];
}

/** Ausgesperrt ist, wem Stax zwei eigene Züge hintereinander mindestens diesen Anteil nimmt. In 7.200 Partien gewann so jemand nur noch drei Viertel so oft wie ein freier Spieler. */
export const LOCKED = 0.8;
/** So viel zählt ein Lebenspunkt für die Siegchance. */
const LIFE = 0.045;
const front = (c: Card) => c.name.split(' // ')[0];
/** Trifft dieser Counterspell den Zauber, und kann der andere den Aufpreis nicht bezahlen? */
export const stops = (by: Card, c: Card, mana: number) => (!by.bars || by.bars.split('|').some((k) => (k === 'Noncreature' ? !/Creature/.test(c.type) : k.startsWith('hue:') ? c.pips.includes(k[4]) : c.type.includes(k)))) &&
  (by.upTo === undefined || c.mv <= by.upTo) && (by.toll === undefined || mana < by.toll);

/** Spielt eine Partie am Tisch. `g` legt das Mischen fest, `names` braucht nur, wer mitliest. */
export function playPod(decks: Prepared[], g: number, names?: string[]): PodGame {
  const rand = rng(g * 7919 + 11), n = decks.length;
  const seats: Seat[] = [], out: number[] = Array(n).fill(0), venom: number[] = Array(n).fill(0), kept: number[] = Array(n).fill(0);
  const tries: number[] = Array(n).fill(0), stopped: number[] = Array(n).fill(0);
  const locked: number[] = Array(n).fill(0), jails: number[] = Array(n).fill(0), sealed: boolean[] = Array(n).fill(false), stuck: number[] = Array(n).fill(0);
  /** Stax-Karten eines Platzes, die andere bremsen. */
  const binds = (i: number) => seats[i].chains().filter(binding);
  const jailed = (i: number) => !out[i] && stuck[i] > 1 && foes(i).some((k) => binds(k).length > 0);
  /** Nach jedem eigenen Zug: Wie viel hat Stax übrig gelassen? */
  const restrain = (i: number) => {
    const grip = seats[i].grip?.() ?? 0, by = grip > 0 ? foes(i).filter((k) => binds(k).length) : [];
    if (!by.length) { stuck[i] = 0; return; }
    if (grip >= 0.25) say(grip >= 0.95 ? 'Stax stops every spell this turn' : `Stax stops about ${Math.round(grip * 10) * 10}% of the spells this turn`);
    stuck[i] = grip >= LOCKED ? stuck[i] + 1 : 0;
    if (stuck[i] < 2) return;
    locked[i] ||= seats[i].turn();
    for (const k of by) { jails[k] ||= seats[i].turn(); if (foes(k).every(jailed)) sealed[k] = true; }
  };
  /** Commander-Schaden: Angreifer → Commander und Ziel. */
  const scars = new Map<string, number>();
  const log: PodTurn[] = [];
  let events: string[] = [], active = 0;
  const name = (i: number) => names?.[i] ?? '';
  const say = (x: string) => { if (names) events.push(x); };
  const foes = (me: number) => { const all: number[] = []; for (let k = 1; k < n; k++) { const i = (me + k) % n; if (!out[i]) all.push(i); } return all; };
  /** Was von einem Spieler zu sehen ist. Gemerkt, bis sich bei ihm etwas ändert. */
  const sights: (Signs | null)[] = Array(n).fill(null);
  const look = (i: number) => (sights[i] ??= seats[i].signs());
  /** So stark wirkt die sichtbare Lage, ohne die eigenen Lebenspunkte. Karten wie Captive Audience haben einen negativen Wert. Die Gewichte stammen aus 10.000 Partien mit ausgelosten Zielen und sagen den Sieger voraus. */
  const might = (i: number) => {
    const x = look(i);
    let left = 0;
    for (let k = 0; k < n; k++) if (k !== i && !out[k]) left += Math.max(0, seats[k].life());
    return Math.exp(Math.min(300, 1.5 * Math.min(1, (x.force + x.heat) / Math.max(1, left)) + 0.14 * x.hand + 0.05 * x.mana + 0.22 * x.stax + 0.16 * Math.sqrt(Math.max(0, x.board)) + 0.28 * Math.sqrt(x.creatures) + (x.shown === 0 ? 1.7 : x.shown === 1 ? 0.45 : 0)));
  };
  const chance = (i: number) => might(i) * Math.exp(LIFE * Math.min(200, seats[i].life()));
  const scaled = (w: [number, number][]) => { const most = Math.max(...w.map(([, x]) => x)); return new Map(w.map(([i, x]) => [i, x / most])); };
  /** Siegchancen der Gegner im Verhältnis zum Stärksten, der hat 1. */
  const rank = (me: number) => scaled(foes(me).map((i) => [i, chance(i)]));
  /** Der Stärkste unter den Gegnern. */
  const top = (me: number) => { for (const [i, x] of rank(me)) if (x === 1) return i; return -1; };
  const check = (i: number) => {
    if (out[i] || (seats[i].life() > 0 && venom[i] < 10)) return;
    out[i] = Math.max(1, seats[active].turn());
    say(`${name(i)} is out of the game`);
  };
  const hit = (i: number, x: number) => { const before = Math.max(0, seats[i].life()); seats[i].hurt(x); check(i); return Math.min(before, x); };
  /** Billigste Karte aus der Hand, die passt und bezahlbar ist. */
  const cheapest = (i: number, mana: number, fits: (c: Card) => boolean) => {
    let best: Card | undefined, low = 99;
    // Grand Abolisher und Teferi: Im eigenen Zug stört niemand.
    if (i !== active && seats[active].chains().some((c) => c.lock?.hush)) return undefined;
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
  /** Wer bei „sacrifices a creature“ etwas verliert. Zielt die Karte auf einen Spieler, trifft es den, der am meisten verliert. */
  const victims = (me: number, edict: number) => {
    const list = foes(me).flatMap((at) => { const x = seats[at].bait(edict === 3, edict === 4); return x ? [{ at, ...x }] : []; });
    return edict === 2 ? list.sort((a, b) => b.value - a.value).slice(0, 1) : list;
  };
  const pick = (me: number, c: Card) => {
    let at = -1, prey: Prey | null = null, most = 0;
    const r = rank(me);
    for (const i of foes(me)) {
      const p = seats[i].prey(c);
      if (!p) continue;
      const x = p.value * (0.6 + 0.7 * r.get(i)!);
      if (x > most) { most = x; at = i; prey = p; }
    }
    return { at, prey, most };
  };

  /** Silent Arbiter: So viele Kreaturen dürfen in einem Kampf überhaupt angreifen. */
  const arbiter = () => { let few = 99; for (let k = 0; k < n; k++) if (!out[k]) for (const g of seats[k].gates?.() ?? []) if (g.all) few = Math.min(few, g.few!); return few; };
  /** Was ein Angriff auf diesen Spieler kostet und wie viele Kreaturen ihn angreifen dürfen. */
  const toll = (i: number) => {
    let pay = 0, few = 99;
    for (const g of seats[i].gates?.() ?? []) { pay += g.pay ?? 0; few = Math.min(few, g.few ?? 99); }
    return { pay, few: Math.min(few, arbiter()) };
  };
  /** So viele von k Angreifern kommen an Propaganda und Silent Arbiter vorbei. */
  const passes = (from: number, to: number, k: number) => { const { pay, few } = toll(to); return Math.min(k, few, pay ? Math.floor((seats[from].purse?.() ?? 0) / pay) : k); };
  /** Die Stärksten greifen zuerst an. */
  const elite = (go: number, all: number) => (go >= all ? 1 : (go / all) ** 0.7);
  /** So viel Schaden droht diesem Spieler von jenem. */
  const menace = (from: number, to: number) => { const k = Math.max(1, seats[from].creatures()); return seats[from].force() * elite(passes(from, to, k), k); };

  const tableOf = (me: number): Table => ({
    say, join: (s) => { seats[me] = s; },
    rivals: () => foes(me).length,
    left: () => foes(me).reduce((x, i) => x + Math.max(0, seats[i].life()), 0),
    burn(each, all) {
      if (each <= 0) return 0;
      if (all) return foes(me).reduce((x, i) => x + hit(i, each), 0);
      // Dorthin, wo der Schaden die Siegchance am meisten senkt. Wer daran stirbt, zählt ganz.
      let at = -1, most = 0;
      for (const [i, w] of rank(me)) { const x = w * (each >= seats[i].life() ? 1 : 1 - Math.exp(-LIFE * each)); if (x > most) { most = x; at = i; } }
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
    attack(a) {
      const { force, bodies, slip, boss } = a, list = foes(me);
      if (!list.length || force <= 0) return 0;
      sights[me] = null;
      let slots = arbiter();
      const blockers = (i: number) => seats[i].ready() + kept[i];
      const through = (i: number, share: number) => {
        const all = bodies * share, go = Math.min(slots, passes(me, i, all)), b = Math.min(blockers(i), go * (1 - slip));
        return { hurt: force * share * elite(go, all) * seats[i].exposed() * Math.max(0, 1 - (1.25 * b) / Math.max(1, go)), blocked: b, go };
      };
      // Ein Angriff lohnt sich, wenn er mehr bringt, als die fehlenden Blocker kosten. Ein Schaden gegen den Stärksten wiegt so viel wie einer gegen dich: In 7.200 Partien war kein anderes Verhältnis besser. Wer jemanden ausschalten kann, greift mit allem an.
      let share = 1;
      if (!list.some((i) => through(i, 1).hurt >= seats[i].life())) {
        const aim = top(me), mine = seats[me].exposed(), ready = seats[me].ready();
        // Wer selbst der Stärkste ist, wird von allen angegriffen.
        const raids = list.map((i) => ({ k: Math.max(1, passes(i, me, seats[i].creatures())), x: menace(i, me) * mine * (top(i) === me ? 1 : 0.25) })).filter(({ x }) => x > 0);
        let best = -Infinity;
        for (const s of raids.length ? [1, 0.75, 0.5, 0.25, 0] : [1]) {
          const stay = bodies * (1 - s) + ready;
          const gain = through(aim, s).hurt - raids.reduce((sum, { k, x }) => sum + x * Math.max(0, 1 - 1.25 * Math.min(0.75, stay / k)), 0);
          if (gain > best + 1e-9) { best = gain; share = s; }
        }
      }
      kept[me] = bodies * (1 - share);
      if (!share) return 0;
      let dealt = 0, main = -1;
      // Das stärkste Board zuerst, wenig Leben schützt nicht. Offene Spieler sind etwas beliebter.
      const mights = scaled(list.map((i) => [i, might(i)]));
      const order = list.map((i) => ({ i, pull: 30 * mights.get(i)! * (0.6 + 0.4 * (through(i, share).hurt / (force * share))) + rand() * 4 })).sort((a, b) => b.pull - a.pull);
      const fight = (i: number, part: number, x: number, blocked: number) => {
        if (main < 0) main = i;
        const fee = toll(i).pay * part * bodies;
        if (fee >= 1) { seats[me].pay?.(Math.round(fee)); say(`Pays ${Math.round(fee)} mana to attack`); }
        say(`Attacks ${name(i)} for ${Math.round(x)}`);
        dealt += hit(i, x);
        const lost = Math.floor(blocked * 0.35 + rand()), own = Math.floor(blocked * 0.3 + rand());
        if (lost && !out[i]) { seats[i].trade(lost); sights[i] = null; }
        if (own) seats[me].trade(own);
        share -= part; slots -= part * bodies;
      };
      // Erst alle, die sich ausschalten lassen, dann der Stärkste.
      for (const { i } of order) {
        const { hurt, blocked, go } = through(i, share), need = seats[i].life();
        if (share > 0.01 && hurt >= need) { const part = (go / bodies) * (need / hurt); fight(i, part, need, blocked * (need / hurt)); }
      }
      // Wer wegen Propaganda nicht durchkommt, greift den Nächsten an.
      for (const { i } of order) {
        if (out[i] || share <= 0.05) continue;
        const { hurt, blocked, go } = through(i, share), held = go < bodies * share - 0.01;
        if (hurt >= 1) fight(i, go / bodies, hurt, blocked);
        if (!held) break;
      }
      if (share > 0.05) kept[me] += bodies * share;
      a.used = bodies - kept[me];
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
    discard(k) { const r = rank(me), list = foes(me).sort((a, b) => r.get(b)! - r.get(a)!); for (let j = 0; j < k && list.length; j++) { seats[list[j % list.length]].discard(1); sights[list[j % list.length]] = null; } },
    graves: () => foes(me).reduce((x, i) => x + seats[i].graves(), 0),
    locks(own = []) {
      const all: Lock = {};
      let free = 1;
      const cards = foes(me).flatMap((i) => seats[i].chains());
      for (const { lock, stax, moat } of own.length ? [...cards, ...own] : cards) {
        // Nicht gelesene Stax-Karten kosten pauschal etwas Mana, Angriffssteuern nur Angriffe.
        free *= 1 - (lock ? lock.mana ?? 0 : stax && !moat ? 0.1 * STAX_POINTS[stax] : 0);
        for (const k of ['tax', 'toll', 'creep'] as const) if (lock?.[k]) all[k] = (all[k] ?? 0) + lock[k]!;
        for (const k of ['lands', 'rest', 'wake'] as const) if (lock?.[k] !== undefined) all[k] = Math.min(all[k] ?? 99, lock[k]!);
        if (lock?.floor) all.floor = Math.max(all.floor ?? 0, lock.floor);
        if (lock?.once) all.once = all.once === 1 ? 1 : lock.once;
        if (lock?.hollow) all.hollow = all.hollow === 2 ? 2 : lock.hollow;
        for (const k of ['dazed', 'moon', 'rocks', 'dorks', 'seek', 'draw', 'zone', 'tomb', 'even'] as const) if (lock?.[k]) all[k] = 1;
      }
      if (free < 1) all.mana = Math.min(0.85, 1 - free);
      return all;
    },
    danger: () => foes(me).some((i) => {
      const x = look(i), late = seats[i].turn() >= 4;
      return x.shown === 0 || (late && (x.shown === 1 || (seats[i].combos() && x.hand >= 4))) || x.force >= seats[me].life();
    }),
    allows(c) {
      const s = seats[me];
      for (const i of foes(me)) {
        const held = seats[i].hand().filter((x) => x.counter);
        if (!held.length) continue;
        const score = (0.65 + 0.5 * rank(i).get(me)!) * (fear(c, s.turn()) + (c.x?.burn ? 2 * look(me).mana : 0)) + (c.tutor && s.combos() ? 7 : 0) + (c.stax ? 6 : 0) + (c.sweep ? seats[i].stake(c.sweep[2], c.limit) * 0.6 : 0);
        // Der letzte Counter bleibt für Siegversuche, außer der Zauber kippt die Partie.
        if (score < (held.length > 1 ? 15 : 25)) continue;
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
    prey: (c) => (c.kill?.[1] ? victims(me, c.kill[1]).reduce((x, v) => x + v.value, 0) : pick(me, c).most),
    removal(c) {
      const edict = c.kill?.[1];
      if (edict) {
        for (const v of victims(me, edict)) {
          say(`${front(c)}: ${name(v.at)} sacrifices ${v.card ? front(v.card) : 'a token'}`);
          if (v.card) seats[v.at].lose(v.card); else seats[v.at].trade(1);
          sights[v.at] = null;
        }
        return;
      }
      const { at, prey, most } = pick(me, c);
      if (!prey || most < 3) return;
      say(`${front(c)} hits ${name(at)}'s ${front(prey.card)}`);
      if (!guarded(at, prey.value)) { seats[at].lose(prey.card); sights[at] = null; }
    },
    sweeps(c) {
      const [, sided, kinds] = c.sweep!;
      const r = rank(me), all = [...r.values()].reduce((a, b) => a + b, 0) / r.size;
      return foes(me).reduce((x, i) => x + seats[i].stake(kinds, c.limit) * (0.5 + (0.5 * r.get(i)!) / all), 0) * 0.6 - (sided ? 0 : seats[me].stake(kinds, c.limit) * 1.2);
    },
    sweep(c) {
      const [, sided, kinds] = c.sweep!;
      for (const i of [...foes(me), ...(sided ? [] : [me])]) {
        const stake = seats[i].stake(kinds, c.limit);
        if (stake > 0 && (i === me || !guarded(i, stake))) { say(`${name(i)} loses ${kinds.includes('c') ? 'creatures' : 'artifacts and enchantments'}`); seats[i].wiped(kinds, c.limit); sights[i] = null; }
      }
    },
  });

  const games = decks.map((d, i) => d.start(g * 8 + i, undefined, tableOf(i)));
  const state = (): SeatState[] => {
    const odds = seats.map((_, i) => (out[i] ? 0 : chance(i))), most = Math.max(...odds);
    return seats.map((s, i) => ({ life: Math.max(0, Math.round(s.life())), creatures: Math.round(s.creatures()), hand: s.hand().length, out: out[i] > 0, feared: odds[i] === most, ...(jailed(i) ? { locked: true } : {}), ...(!out[i] && binds(i).length ? { stax: binds(i).map(front) } : {}) }));
  };
  const over = (winner: number): PodGame => ({ winner, turn: winner < 0 ? LAST_POD_TURN : seats[winner].turn(), how: winner < 0 ? 'damage' : seats[winner].how(), tries, stopped, out, locked, jails, sealed, log });
  const done = new Set<number>();
  for (active = Math.floor(rand() * n); ; active = (active + 1) % n) {
    if (out[active] || done.has(active)) { if (out.every((x, i) => x > 0 || done.has(i))) return over(-1); continue; }
    const s = seats[active];
    for (let more = true; more;) {
      events = []; kept[active] = -1;
      sights[active] = null;
      if (!games[active].step()) done.add(active);
      sights[active] = null;
      if (kept[active] < 0) kept[active] = s.team();
      if (!s.won()) { check(active); restrain(active); }
      if (!s.won()) for (const i of foes(active)) {
        const x = seats[i].passing?.() ?? 0;
        sights[i] = null;
        if (x >= 1) say(`${name(i)} deals ${Math.round(x)} burn damage`);
      }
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
  seats: { wins: number; tries: number; stopped: number; how: Record<Win, number>; /** Siege je Turn. */ turns: number[]; /** Wie oft es in welchem Turn rausfliegt. */ out: number[]; /** Wie oft es ab welchem Turn ausgesperrt ist, und ab wann es andere aussperrt. */ locked: number[]; jails: number[]; sealed: number }[];
  /** Partien je Turn, in dem sie enden. Der letzte Eintrag sammelt Partien ohne Sieger. */
  ends: number[]; none: number;
}
export const emptyStats = (seats: number): PodStats => ({
  games: 0, none: 0, ends: Array(LAST_POD_TURN + 1).fill(0),
  seats: Array.from({ length: seats }, () => ({ wins: 0, tries: 0, stopped: 0, how: { combo: 0, card: 0, drain: 0, turns: 0, damage: 0 }, turns: Array(LAST_POD_TURN + 1).fill(0), out: Array(LAST_POD_TURN + 1).fill(0), locked: Array(LAST_POD_TURN + 1).fill(0), jails: Array(LAST_POD_TURN + 1).fill(0), sealed: 0 })),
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
  r.tries.forEach((x, i) => { stats.seats[i].tries += x; stats.seats[i].stopped += r.stopped[i]; if (r.out[i] && i !== r.winner) stats.seats[i].out[Math.min(LAST_POD_TURN, r.out[i])]++; });
  r.locked.forEach((t, i) => { const s = stats.seats[i]; if (t) s.locked[Math.min(LAST_POD_TURN, t)]++; if (r.jails[i]) s.jails[Math.min(LAST_POD_TURN, r.jails[i])]++; if (r.sealed[i]) s.sealed++; });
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
