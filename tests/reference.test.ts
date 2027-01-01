import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { analyze, type Analysis } from '../src/analysis/score';
import { comparePod } from '../src/analysis/comparePod';
import { DEFAULTS, TYPICAL, type Settings } from '../src/analysis/weights';
import type { Deck } from '../src/types';
import { loadData, loadReference } from './reference';

const data = loadData();
const ref = loadReference(JSON.parse(readFileSync('tests/reference.json', 'utf8')), data);
const LEVELS = ['core', 'upgraded', 'optimized', 'cedh'];
/** Diese vier wurden beim Festlegen der Punktebereiche nicht angesehen. */
const HOLDOUT = ['giada-font-of-hope', 'chulane-teller-of-tales', 'pantlaza-sun-favored', 'isshin-two-heavens-as-one'];
const card = (n: string) => { const c = data.index.find(n); if (!c) throw new Error(n); return c; };
const find = (c: string, l: string) => ref.find((r) => r.commander === c && r.level === l)!;
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

const scored = new Map<string, Analysis>();
const get = (c: string, l: string) => scored.get(`${c}/${l}`)!;
beforeAll(() => { for (const r of ref) scored.set(`${r.commander}/${r.level}`, analyze(r.deck, DEFAULTS)); }, 180_000);

/** Tauscht Karten gegen wirkungslose aus, damit die Deckgröße gleich bleibt. */
function swapIn(deck: Deck, names: string[]): Deck {
  const main = deck.main.map((d) => ({ ...d }));
  const adds = names.filter((n) => !main.some((d) => d.card.name === n));
  const dull = main.filter((d) => !d.card.land && !d.card.ramp && !d.card.burst && !d.card.tutor && !d.card.draw && !d.card.removal &&
    !d.card.counter && !d.card.wipe && !d.card.finisher && !d.card.gc && !deck.commanders.includes(d.card) && !deck.combos.some((c) => c.cards.includes(d.card.name)));
  const out = new Set(dull.sort((a, b) => b.card.mv - a.card.mv).slice(0, adds.length));
  expect(out.size).toBe(adds.length);
  const next = [...main.filter((d) => !out.has(d)), ...adds.map((n) => ({ card: card(n), qty: 1 }))];
  return { ...deck, main: next, combos: data.combos.find([...deck.commanders, ...next.map((d) => d.card)], deck.commanders) };
}

describe('Referenzdecks', () => {
  it('erkennt alle Karten', () => expect(ref.flatMap((r) => r.missing)).toEqual([]));

  it('ordnet die Stufen im Mittel richtig, Precons ganz unten', () => {
    const m = ['precon', ...LEVELS].map((l) => mean(ref.filter((r) => r.level === l).map((r) => get(r.commander, l).raw)));
    for (let i = 1; i < m.length; i++) expect(m[i]).toBeGreaterThan(m[i - 1]);
  });

  it.each([['Eichung', false], ['zurückgehalten', true]])('ordnet Stufen je Commander richtig (%s)', (_, held) => {
    const names = [...new Set(ref.filter((r) => r.level === 'core' && HOLDOUT.includes(r.commander) === held).map((r) => r.commander))];
    const pairs = names.flatMap((c) => [1, 2, 3].map((i) => get(c, LEVELS[i]).raw - get(c, LEVELS[i - 1]).raw));
    expect(pairs.filter((d) => d > 0).length / pairs.length).toBeGreaterThanOrEqual(0.9);
  });

  it('nennt auf der Deckseite Punktebereiche, die noch stimmen', () => {
    for (const [i, level] of ['precon', 'core', 'upgraded', 'optimized'].entries()) {
      const xs = ref.filter((r) => r.level === level).map((r) => get(r.commander, level).raw).sort((a, b) => a - b);
      expect(Math.abs(xs[Math.floor(xs.length / 4)] - TYPICAL[i][1]), level).toBeLessThanOrEqual(3);
      expect(Math.abs(xs[Math.floor(xs.length * 0.75)] - TYPICAL[i][2]), level).toBeLessThanOrEqual(3);
    }
  });

  it('stellt Stax-Decks klar über Precons und warnt vor ihnen', () => {
    const precons = ref.filter((r) => r.level === 'precon').map((r) => get(r.commander, 'precon'));
    for (const r of ref.filter((x) => x.level === 'stax' && get(x.commander, 'stax').stax.plan)) {
      const a = get(r.commander, 'stax');
      expect(a.raw).toBeGreaterThan(mean(precons.map((p) => p.raw)) + 15);
      const pod = comparePod([{ name: 'S', analysis: a, adjust: 0 }, { name: 'P', analysis: precons[0], adjust: 0 }], DEFAULTS);
      expect(pod.notes.some((n) => n.level === 'warn' && n.text.includes('stax deck'))).toBe(true);
    }
    expect(ref.filter((r) => r.level === 'stax' && get(r.commander, 'stax').stax.plan).length).toBeGreaterThanOrEqual(6);
    expect(precons.some((p) => p.stax.plan)).toBe(false);
  });

  it('macht aus zwei Stax-Karten keinen Stax-Plan', () => {
    expect(analyze(swapIn(find('pantlaza-sun-favored', 'core').deck, ['Winter Orb', 'Thalia, Guardian of Thraben']), DEFAULTS).stax.plan).toBe(false);
  });

  it.each([
    ['Tutoren', 'meren-of-clan-nel-toth', ['Demonic Tutor', 'Vampiric Tutor', 'Diabolic Intent']],
    ['schnelles Mana', 'krenko-mob-boss', ['Mana Vault', 'Chrome Mox', 'Ruby Medallion']],
    ['schnelles Mana', 'atraxa-praetors-voice', ['Mana Vault', 'Chrome Mox', 'Mana Crypt']],
  ])('wird durch %s nie schwächer (%s)', (_, c, cards) => {
    const deck = find(c, 'core').deck;
    const add = cards.filter((n) => data.index.find(n) && !data.index.find(n)!.banned);
    expect(analyze(swapIn(deck, add), DEFAULTS).raw).toBeGreaterThanOrEqual(get(c, 'core').raw);
  });
});

describe('Einstellungen am echten Deck', () => {
  const run = (s: Partial<Settings>, c = 'grand-arbiter-augustin-iv', l = 'stax') => analyze(find(c, l).deck, { ...DEFAULTS, ...s }, get(c, l).sim);
  it('liefern mit Standardwerten exakt die Standardpunkte', () => expect(run({}).raw).toBe(get('grand-arbiter-augustin-iv', 'stax').raw));
  it('lassen den Stax-Einfluss wirken, aber nie das Mindest-Bracket', () => {
    const [off, normal, high] = [run({ stax: 0 }), run({}), run({ stax: 2 })];
    expect(off.raw).toBeLessThan(normal.raw);
    expect(high.raw).toBeGreaterThanOrEqual(normal.raw);
    expect(new Set([off, normal, high].map((a) => a.bracket.min)).size).toBe(1);
  });
  it('schalten Removal ab', () => {
    const fine = { ...DEFAULTS.fine, removal: 0 };
    expect(run({ fine }).axes.interaction.score).toBeLessThan(run({}).axes.interaction.score);
  });
});

describe('Rundenvergleich', () => {
  const pod = (list: [string, string, number?][], s = DEFAULTS) => comparePod(list.map(([c, l, adjust = 0]) => ({ name: c, analysis: get(c, l), adjust })), s);
  it('erkennt gleiche und ungleiche Runden', () => {
    expect(pod([['krenko-mob-boss', 'core'], ['edgar-markov', 'core'], ['the-ur-dragon', 'core']]).verdict).toBe('ok');
    const bad = pod([['krenko-mob-boss', 'cedh'], ['atraxa-praetors-voice', 'core'], ['meren-of-clan-nel-toth', 'core']]);
    expect(bad.verdict).toBe('far');
    expect(bad.ranking[0].index).toBe(0);
    expect(bad.suggestions.length).toBeGreaterThan(0);
  });
  it('meldet, wenn erst die Handkorrektur die Ampel ändert', () => {
    const same: [string, string, number?][] = [['edgar-markov', 'core'], ['edgar-markov', 'core', 15]];
    expect(pod(same)).toMatchObject({ verdict: 'near', flippedByAdjust: true });
  });
  it('lässt die Stax-Warnung abschalten', () => {
    const list: [string, string][] = [['grand-arbiter-augustin-iv', 'stax'], ['krenko-mob-boss', 'core']];
    expect(pod(list, { ...DEFAULTS, staxWarning: false }).notes.some((n) => n.text.includes('stax deck'))).toBe(false);
  });
});
