import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { playPod, podTable, simulatePod, stops, type Attack, type Seat, type Signs, type Table } from '../src/analysis/podGame';
import { prepare, type Prepared } from '../src/analysis/simulate';
import type { Card, Lock } from '../src/types';
import { clockwise } from '../src/ui/PodReplay';
import { botDecks, type BotFile } from '../src/data/bots';
import { card, data } from './play';
import { loadReference } from './reference';

const signs = (more: Partial<Signs> = {}): Signs => ({ force: 0, heat: 0, hand: 0, mana: 0, engines: 0, stax: 0, walkers: 0, creatures: 0, board: 0, shown: 9, ...more });
interface Actor extends Partial<Seat> { act?: (t: Table, me: { life: number; hand: Card[]; lost: string[]; spent: string[] }) => void; hold?: Card[]; mana?: () => number }
/** Ein Spieler, der nur tut, was der Test vorgibt. So lassen sich die Regeln des Tischs einzeln prüfen. */
function actor({ act, hold = [], ...more }: Actor = {}) {
  const me = { life: 40, hand: [...hold], lost: [] as string[], spent: [] as string[], turn: 0 };
  const start = (_g: number, _log: unknown, table: Table) => {
    table.join({
      life: () => me.life, hurt: (n) => { me.life -= n; }, kill: () => { me.life = 0; }, won: () => false, how: () => 'damage', turn: () => me.turn, again: () => false,
      hand: () => me.hand, open: () => 9, mana: () => 0, price: (c) => c.mv, spend: (c) => { me.spent.push(c.name); me.hand.splice(me.hand.indexOf(c), 1); },
      exposed: () => 1, creatures: () => 0, ready: () => 0, team: () => 0, force: () => 0, combos: () => false, chains: () => [], signs: () => signs(), prey: () => null, bait: () => null, stake: () => 0,
      lose: (c) => { me.lost.push(c.name); }, trade: () => {}, wiped: () => {}, library: () => 60, graves: () => 0, mill: () => {}, discard: () => {}, ...more,
    });
    return { step: () => { me.turn++; act?.(table, me); return me.turn < 20; }, end: () => {} };
  };
  return { me, seat: { start } as unknown as Prepared };
}
const hit = (force: number, more: Partial<Attack> = {}): Attack => ({ force, bodies: 1, slip: 1, boss: null, ...more });
const NAMES = ['Ann', 'Ben', 'Cem', 'Dia'];
const play = (...a: ReturnType<typeof actor>[]) => playPod(a.map((x) => x.seat), 1, NAMES);
const told = (r: ReturnType<typeof play>) => r.log.flatMap((t) => t.events).join('\n');

describe('Regeln am Tisch', () => {
  it('scheidet bei 0 Leben aus, der Letzte gewinnt', () => {
    const r = play(actor({ act: (t) => t.attack(hit(20)) }), actor(), actor(), actor());
    expect(r.winner).toBe(0);
    expect(r.turn).toBe(6);
    expect(r.out.filter(Boolean)).toHaveLength(3);
    expect(told(r)).toContain('Ben is out of the game');
  });
  it('findet auch dann ein Ziel, wenn ein Gegner nur Karten mit negativem Wert hat', () => {
    // Zedruu mit Captive Audience oder Pyromancer's Swath: Der Angreifer wird selbst bedroht und sucht den Stärksten.
    const poor = actor({ signs: () => ({ ...signs(), board: -12 }) }), threat = actor({ force: () => 1, creatures: () => 1 });
    const r = play(actor({ act: (t) => t.attack(hit(5, { bodies: 3 })) }), poor, threat, actor());
    expect(told(r)).toMatch(/Attacks (Cem|Dia) for 5/);
  });
  it('endet ohne Sieger, wenn bis Turn 20 niemand ausscheidet', () => expect(play(actor(), actor(), actor()).winner).toBe(-1));
  it('zählt 21 Commander-Schaden je Commander', () => {
    const boss = (id: string) => ({ id, hit: 7, times: 1, slip: 1, infect: false });
    expect(play(actor({ act: (t) => t.attack(hit(7, { boss: boss('a') })) }), actor()).turn).toBe(3);
    // Zwei Partner zählen getrennt, dann entscheidet erst das Leben.
    expect(play(actor({ act: (t, me) => t.attack(hit(7, { boss: boss(me.life && t.marked() > 7 ? 'b' : 'a') })) }), actor()).turn).toBeGreaterThan(3);
  });
  it('tötet mit 10 Giftmarken', () => expect(play(actor({ act: (t) => t.poison(5) }), actor()).turn).toBe(2));
  it('fürchtet auch ein Deck, das nur mit Direktschaden gewinnt', () => {
    const burner = actor({ signs: () => signs({ heat: 30 }) }), calm = actor();
    play(actor({ act: (t, me) => { if (me.life === 40) t.attack(hit(10)); me.life = 39; } }), calm, burner);
    expect([calm.me.life, burner.me.life]).toEqual([40, 30]);
  });
  it('lässt Norin im Zug jedes Gegners zurückkommen', () => {
    const norin = { name: 'x', commanders: [card('Norin the Wary')], combos: [], main: [{ card: card('Mountain'), qty: 50 }, { card: card('Impact Tremors'), qty: 49 }] };
    const idle = () => actor().seat, r = playPod([prepare(norin, 4, 7, undefined, true), idle(), idle(), idle()], 3, NAMES);
    const own = r.log.filter((t) => t.seat === 0), others = r.log.filter((t) => t.seat !== 0);
    expect(others.some((t) => t.events.some((e) => /^Ann deals \d+ burn damage$/.test(e)))).toBe(true);
    // Vor der ersten Impact Tremors passiert nichts, auch nicht rückwirkend.
    const start = r.log.findIndex((t) => t.events.some((e) => e.includes('Cast Impact Tremors')));
    expect(r.log.slice(0, start).some((t) => t.events.some((e) => e.includes('burn damage')))).toBe(false);
    expect(own.some((t) => t.events.some((e) => e === 'Norin the Wary leaves and returns'))).toBe(true);
  });
  it('greift den Stärksten an, außer jemand lässt sich ausschalten', () => {
    const strong = actor({ signs: () => signs({ force: 30, board: 60 }) }), weak = actor();
    play(actor({ act: (t, me) => { if (me.life === 40) t.attack(hit(10)); me.life = 39; } }), weak, strong);
    expect([strong.me.life, weak.me.life]).toEqual([30, 40]);
    const big = actor({ signs: () => signs({ force: 30, board: 60 }) }), low = actor();
    low.me.life = 8;
    play(actor({ act: (t, me) => { if (me.life === 40) t.attack(hit(10)); me.life = 39; } }), low, big);
    expect(low.me.life).toBeLessThanOrEqual(0);
  });
  it('fürchtet offene Combos mehr als viele Lebenspunkte', () => {
    const once = (t: Table, me: { life: number }) => { if (me.life === 40) t.attack(hit(5)); me.life = 39; };
    const ready = actor({ signs: () => signs({ shown: 0 }) }), healthy = actor();
    ready.me.life = 15; healthy.me.life = 70;
    play(actor({ act: once }), healthy, ready);
    expect([healthy.me.life, ready.me.life]).toEqual([70, 10]);
  });
  it('blockt mit ungetappten Kreaturen, aber nicht gegen Evasion', () => {
    const wall = () => actor({ ready: () => 5 });
    const a = wall(), b = wall();
    const once = (slip: number) => actor({ act: (t, me) => { if (me.life === 40) t.attack(hit(10, { bodies: 2, slip })); me.life = 39; } });
    play(once(0), a); play(once(1), b);
    expect(a.me.life).toBe(40);
    expect(b.me.life).toBe(30);
  });
  it('bezahlt Propaganda und greift mit dem Rest den Nächsten an', () => {
    const raid = (mana: number, gates: NonNullable<Seat['gates']>) => {
      const paid: number[] = [], safe = actor({ gates, signs: () => signs({ force: 30 }) }), open = actor();
      play(actor({ act: (t, me) => { if (me.life === 40) t.attack(hit(10, { bodies: 5 })); me.life = 39; }, purse: () => mana, pay: (x) => paid.push(x) }), safe, open);
      return [40 - safe.me.life, 40 - open.me.life, ...paid];
    };
    expect(raid(0, () => [])).toEqual([10, 0]);
    expect(raid(0, () => [{ pay: 2 }])).toEqual([0, 10]);
    // Zwei der fünf kommen durch, die stärksten zuerst.
    const [hurt, rest, fee] = raid(4, () => [{ pay: 2 }]);
    expect(hurt).toBeGreaterThan(4); expect(hurt).toBeLessThan(6); expect(rest).toBeCloseTo(6); expect(fee).toBe(4);
    expect(raid(9, () => [{ few: 1, all: 1 }])[1]).toBe(0);
  });
  it('lässt Blocker zu Hause, wenn der Gegenangriff zu teuer wäre', () => {
    const left: number[] = [];
    const attack = (force: number) => { left.length = 0; play(actor({ act: (t, me) => { if (me.life === 40) { const a = hit(4, { bodies: 4 }); t.attack(a); left.push(a.used ?? 0); } me.life = 39; } }), actor({ creatures: () => 4, force: () => force })); return left[0]; };
    expect(attack(0)).toBe(4);
    expect(attack(30)).toBeLessThan(4);
  });
});

describe('Antworten', () => {
  const counter = card('Counterspell'), swan = card('Swan Song'), bomb = card('Craterhoof Behemoth'), oracle = card("Thassa's Oracle"), push = card('Fatal Push');
  const won: boolean[] = [];
  const goes = (cast: Card[], lying: Card[]) => (t: Table, me: { life: number }) => { if (me.life === 40) won.push(t.claim('combo', cast, lying)); me.life = 39; };
  const last = () => won[won.length - 1];
  it('hebt den letzten Counter für Siegversuche auf', () => {
    const passes = (c: Card, hold: Card[]) => { const ok: boolean[] = []; play(actor({ act: (t) => ok.push(t.allows(c)) }), actor({ hold }), actor()); return ok[0]; };
    const rhystic = card('Rhystic Study'), necro = card('Necropotence'), sol = card('Sol Ring');
    expect([passes(rhystic, [counter]), passes(rhystic, [counter, swan])]).toEqual([true, false]);
    expect(passes(necro, [counter])).toBe(false);
    expect(passes(sol, [counter, swan])).toBe(true);
  });
  it('kontert einen Siegversuch', () => {
    const r = play(actor({ act: goes([oracle], []) }), actor({ hold: [counter] }), actor());
    expect(last()).toBe(false);
    expect([r.tries[0], r.stopped[0]]).toEqual([1, 1]);
    expect(told(r)).toContain('Ben answers with Counterspell');
  });
  it('kommt mit eigenem Schutz durch', () => {
    const r = play(actor({ act: goes([oracle], []), hold: [card('Force of Will')], mana: () => 9 }), actor({ hold: [counter] }), actor());
    expect(last()).toBe(true);
    expect(told(r)).toContain('Ann protects it with Force of Will');
  });
  it('kontert nicht ohne Mana', () => { play(actor({ act: goes([oracle], []) }), actor({ hold: [counter], open: () => 1 })); expect(last()).toBe(true); });
  it('trifft nur passende Zauber', () => {
    expect(stops(counter, bomb, 0)).toBe(true);
    expect(stops(swan, bomb, 0)).toBe(false);
    expect(stops(card('Mana Leak'), bomb, 3)).toBe(false);
    expect(stops(card('Mana Leak'), bomb, 2)).toBe(true);
    expect(stops(card('Red Elemental Blast'), bomb, 0)).toBe(false);
    expect(stops(card('Red Elemental Blast'), oracle, 0)).toBe(true);
  });
  it('zerstört ein Combo-Teil, das schon liegt', () => {
    const a = actor({ act: goes([], [oracle]) });
    play(a, actor({ hold: [push] }));
    expect(last()).toBe(false);
    expect(a.me.lost).toEqual([oracle.name]);
  });
  it('nimmt für Removal das lohnendste Ziel', () => {
    const a = actor({ prey: () => ({ card: oracle, value: 5 }) }), b = actor({ prey: () => ({ card: bomb, value: 20 }) });
    play(actor({ act: (t, me) => { if (me.life === 40) t.removal(push); me.life = 39; } }), a, b);
    expect([a.me.lost, b.me.lost]).toEqual([[], [bomb.name]]);
  });
  it('„Each opponent sacrifices“: Jeder gibt sein Schwächstes, mit „target player“ nur einer', () => {
    const run = (by: string) => {
      let traded = 0;
      const a = actor({ bait: () => ({ card: oracle, value: 5 }) }), b = actor({ bait: () => ({ value: 1 }), trade: (n) => { traded += n; } }), c = actor();
      const r = play(actor({ act: (t, me) => { if (me.life === 40) t.removal(card(by)); me.life = 39; } }), a, b, c);
      return [a.me.lost, traded, told(r)] as const;
    };
    const [all, tokens, log] = run('Fleshbag Marauder');
    expect([all, tokens]).toEqual([[oracle.name], 1]);
    expect(log).toContain("Fleshbag Marauder: Cem sacrifices a token");
    expect(run('Diabolic Edict').slice(0, 2)).toEqual([[oracle.name], 0]);
  });
  it('Stax trifft die anderen mit seiner Wirkung', () => {
    const seen: Lock[][] = [[], []], chains = ['Winter Orb', 'Rule of Law', 'Thalia, Guardian of Thraben', 'Thorn of Amethyst', 'Drannith Magistrate', 'Ghostly Prison'].map(card);
    play(actor({ chains: () => chains, act: (t) => seen[0].push(t.locks()) }), actor({ act: (t) => seen[1].push(t.locks()) }));
    expect(seen[0][0]).toEqual({});
    expect(seen[1][0]).toEqual({ lands: 1, once: 1, toll: 2, zone: 1 });
  });
  it('sperrt aus, wem Stax zwei Züge lang fast alles nimmt', () => {
    const orb = { chains: () => [card('Winter Orb')] }, of = (...grips: number[]) => { let k = 0; return actor({ grip: () => grips[k++] ?? 0 }); };
    const r = play(actor(orb), of(0.9, 0.2, 0.9, 0.9), of(0.5, 0.5, 0.5, 0.5), of());
    expect([r.locked, r.jails, r.sealed]).toEqual([[0, 4, 0, 0], [4, 0, 0, 0], [false, false, false, false]]);
    expect(told(r)).toContain('Stax stops about 90% of the spells this turn');
    const now = r.log.filter((t) => t.seat === 1);
    expect(now.slice(0, 5).map((t) => t.after[1].locked ?? false)).toEqual([false, false, false, true, false]);
    expect(now[0].after[0].stax).toEqual(['Winter Orb']);
    // Ohne fremden Stax zählt es nicht, und alle zugleich heißt: der ganze Tisch.
    expect(play(actor(), of(1, 1, 1), actor()).locked).toEqual([0, 0, 0]);
    expect(play(actor(orb), of(1, 1, 1), of(1, 1, 1)).sealed[0]).toBe(true);
  });
  it('Winter Orb trifft auch den Besitzer, außer er tappt es vor seinem Zug', () => {
    const owns = (cmd: string, lock: string) => {
      // Je Zug: trifft die eigene Karte ihn, und hat er sie vorher getappt?
      const turns = new Set<string>();
      let taps = false;
      const p = prepare({ name: 'x', combos: [], commanders: [card(cmd)], main: [[card('Island'), 50], [card('Mox Amber'), 8], [card('Sol Ring'), 8], [card(lock), 33]].map(([c, qty]) => ({ card: c as Card, qty: qty as number })) }, 2, 7, undefined, true);
      const watcher = { start: (g: number, l: never, t: Table) => p.start(g, l, { ...t, say: (x) => { if (x.startsWith(`Taps ${lock} in the end step`)) taps = true; t.say(x); }, locks: (own) => { const hurt = own?.some((c) => c.name === lock); if (taps || hurt) turns.add(`${taps ? 'tapped' : 'untapped'}, ${hurt ? 'hurt' : 'free'}`); taps = false; return t.locks(own); } }) } as unknown as Prepared;
      for (let g = 0; g < 6; g++) playPod([watcher, actor().seat], g, NAMES);
      return turns;
    };
    expect([...owns('Talrand, Sky Summoner', 'Winter Orb')]).toEqual(['untapped, hurt']);
    const urza = owns('Urza, Lord High Artificer', 'Winter Orb');
    expect(urza).toContain('tapped, free');
    expect(urza).not.toContain('tapped, hurt');
    expect([...owns('Urza, Lord High Artificer', 'Rising Waters')]).toEqual(['untapped, hurt']);
    expect([...owns('Talrand, Sky Summoner', 'Drannith Magistrate')]).toEqual([]);
  });
  it('mit Grand Abolisher kann niemand antworten', () => {
    const tries = (on: string[]) => { const ok: boolean[] = []; play(actor({ chains: () => on.map(card), act: (t) => ok.push(t.allows(bomb)) }), actor({ hold: [counter, counter, counter], open: () => 9 })); return ok[0]; };
    expect(tries([])).toBe(false);
    expect(tries(['Grand Abolisher'])).toBe(true);
  });
});

describe('Ganze Partien mit Referenzdecks', () => {
  const ref = loadReference(JSON.parse(readFileSync('tests/reference.json', 'utf8')), data);
  const at = (level: string) => ref.filter((r) => r.level === level).map((r) => r.deck);
  const krenko = ref.find((r) => r.commander === 'krenko-mob-boss' && r.level === 'upgraded')!.deck;
  it('ist mit gleichem Startwert gleich und fair', () => {
    const run = () => simulatePod([[krenko], [krenko], [krenko], [krenko]], 800);
    const a = run();
    expect(run()).toEqual(a);
    for (const s of a.seats) expect(s.wins / a.games).toBeGreaterThan(0.2), expect(s.wins / a.games).toBeLessThan(0.3);
  });
  it('spielt beim Ansehen dieselbe Partie wie beim Zählen', () => {
    const entries = [[krenko], at('upgraded'), at('optimized')];
    for (const g of [0, 5, 9]) {
      const { log, ...seen } = podTable(entries).play(g, NAMES), { log: none, ...counted } = podTable(entries).play(g);
      expect(none).toHaveLength(0);
      expect(log.length).toBeGreaterThan(5);
      expect(seen).toEqual(counted);
    }
  });
  it('stärkere Decks gewinnen öfter', () => {
    const { seats, ends } = simulatePod(['precon', 'core', 'optimized', 'cedh'].map(at), 800);
    const wins = seats.map((s) => s.wins);
    expect(wins[0]).toBeLessThan(wins[1]);
    expect(Math.max(wins[1], wins[2])).toBeLessThan(wins[3]);
    expect(ends.reduce((a, b) => a + b, 0)).toBe(800);
    // Wer rausfliegt, gewinnt nicht. Precons fliegen oft raus.
    const out = seats.map((s) => s.out.reduce((a, b) => a + b, 0));
    seats.forEach((s, i) => expect(s.wins + out[i]).toBeLessThanOrEqual(800));
    expect(out[0]).toBeGreaterThan(200);
  });
  it('dauert in höheren Brackets kürzer', () => {
    const typical = (level: string) => { const s = simulatePod([at(level), at(level), at(level), at(level)], 200); let n = 0; return s.ends.findIndex((x) => (n += x) >= 100); };
    const turns = ['precon', 'core', 'optimized', 'cedh'].map(typical);
    expect(turns).toEqual([...turns].sort((a, b) => b - a));
    expect(turns[0]).toBeGreaterThan(turns[3] + 2);
  });
});

it('Plätze liegen im Uhrzeigersinn', () => {
  expect([2, 3, 4, 5, 6].map(clockwise)).toEqual([[0, 1], [0, 1, 2], [0, 1, 3, 2], [0, 1, 4, 2, 3], [0, 1, 5, 2, 4, 3]]);
});

it('zählt Kartenmotoren beim Kommen und Gehen gleich', () => {
  const deck = loadReference(JSON.parse(readFileSync('tests/reference.json', 'utf8')), data).find((r) => r.commander === 'meren-of-clan-nel-toth' && r.level === 'optimized')!.deck;
  const p = prepare(deck, 4, 7, undefined, true);
  let low = 0;
  const spy = { ...p, start: (...[g, log, table]: Parameters<typeof p.start>) => p.start(g, log, { ...table!, join: (s) => table!.join({ ...s, signs: () => { const x = s.signs(); low = Math.min(low, x.engines); return x; } }) }) };
  for (let g = 0; g < 30; g++) playPod([spy, spy, spy, spy], g);
  expect(low).toBe(0);
});

it('ist am Tisch ohne Gegenwehr fast so schnell wie allein', () => {
  // Am Handlimit warf Blue Farm früher Tutoren und Ad Nauseam ab.
  const file = JSON.parse(readFileSync('public/bots.json', 'utf8')) as BotFile;
  const deck = botDecks(file, 5, data.index, data.combos).find((d) => d.name.startsWith('Kraum'))!;
  const p = prepare(deck, 4, 7, undefined, true), idle = () => actor().seat;
  let table = 0, alone = 0;
  for (let g = 0; g < 200; g++) {
    const r = playPod([p, idle(), idle(), idle()], g), x = p.start(g * 8);
    if (r.winner === 0 && r.turn <= 8) table++;
    while (x.step());
    if (x.end().won <= 8) alone++;
  }
  expect(alone - table).toBeLessThan(30);
});
