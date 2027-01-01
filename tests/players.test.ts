import { describe, expect, it } from 'vitest';
import type { Analysis } from '../src/analysis/score';
import { fairPods, otherLevels, suggestSwaps, type Option } from '../src/analysis/suggestSwaps';
import { DEFAULTS } from '../src/analysis/weights';
import { cleanPod, withPlayer, type SavedDeck } from '../src/data/store';
import { readShared, shareDeck } from '../src/settings/share';

const fake = (raw: number, stax = false): Analysis => {
  const axis = { score: raw, drivers: [], note: '' };
  return {
    raw, commander: null, mana: { curve: [], colors: [] }, axes: { tempo: axis, consistency: axis, cards: axis, wins: axis, interaction: axis, power: axis },
    sim: { players: 4, typical: 9, win: [8, 9, 10], early: 7, wonBy: [], lock: stax ? 5 : null, lockShare: 0, comboShare: 0, stuck: {}, mulligans: 0, cards: 3, burnShare: 0, example: [] }, stax: { score: stax ? 90 : 0, plan: stax, drivers: [] },
    bracket: { min: 3, cards: 3, reasons: [] }, fine: '3', playsLike: 3, combos: [], unread: [], scaling: [], cardCount: 100, cedh: { level: 'no', have: 0, total: 50, fast: 0, fastTotal: 7, missing: [], short: 35, slow: false },
    counts: { lands: 36, ramp: 9, draw: 9, tutors: 0, removal: 9, counters: 0, wipes: 2, protection: 0, gameChangers: 0, avgMv: 3, staxAnswers: 3 },
  };
};
const deck = (id: string, player: string, raw: number, stax = false): Option =>
  ({ id, name: id, owner: player, playerId: player || undefined, analysis: fake(raw, stax), adjust: 0 });

describe('Ausgewogene Runde finden', () => {
  const all = [deck('L-stark', 'Lena', 85), deck('L-mittel', 'Lena', 50), deck('T1', 'Tom', 48), deck('T-stark', 'Tom', 82), deck('J1', 'Jan', 52), deck('J-stark', 'Jan', 80), deck('frei', '', 50)];
  it('nimmt je Spieler ein Deck und zeigt verschiedene Niveaus', () => {
    const pods = fairPods(['Lena', 'Tom', 'Jan'], all, DEFAULTS);
    expect(pods.map((p) => p.ids)).toEqual([['L-mittel', 'T1', 'J1'], ['L-stark', 'T-stark', 'J-stark']]);
    expect(pods.every((p) => p.result.verdict === 'ok')).toBe(true);
  });
  it('zeigt notfalls die beste unausgewogene Runde und nichts ohne Decks', () => {
    const two = [deck('A', 'Lena', 90), deck('B', 'Tom', 40), deck('C', 'Tom', 55)];
    expect(fairPods(['Lena', 'Tom'], two, DEFAULTS).map((p) => p.ids)).toEqual([['A', 'C']]);
    expect(fairPods(['Lena', 'Jan'], two, DEFAULTS)).toEqual([]);
    expect(fairPods(['Lena'], two, DEFAULTS)).toEqual([]);
  });
  it('bleibt bei sehr vielen Decks schnell und findet trotzdem eine passende Runde', () => {
    const many = ['a', 'b', 'c', 'd', 'e', 'f'].flatMap((p, i) => Array.from({ length: 12 }, (_, k) => deck(p + k, p, 20 + 6 * k + i)));
    const t = performance.now();
    expect(fairPods(['a', 'b', 'c', 'd', 'e', 'f'], many, DEFAULTS)[0].result.verdict).toBe('ok');
    expect(performance.now() - t).toBeLessThan(1000);
  });
});

describe('Deckwechsel vorschlagen', () => {
  const all = [deck('L-stark', 'Lena', 85), deck('L-mittel', 'Lena', 50), deck('T1', 'Tom', 48), deck('T-stark', 'Tom', 82), deck('J1', 'Jan', 52), deck('J-stark', 'Jan', 80)];
  const seat = (...ids: string[]) => ids.map((id) => all.find((o) => o.id === id)!);

  it('tauscht das zu starke Deck gegen ein passendes desselben Spielers', () => {
    const [best] = suggestSwaps(seat('L-stark', 'T1', 'J1'), all, DEFAULTS);
    expect(best.swaps.map((s) => [s.from.id, s.to.id])).toEqual([['L-stark', 'L-mittel']]);
    expect(best.result.verdict).toBe('ok');
  });
  it('tauscht das zu schwache Deck nach oben', () => {
    const [best] = suggestSwaps(seat('L-stark', 'T1', 'J-stark'), all, DEFAULTS);
    expect(best.swaps.map((s) => s.to.id)).toEqual(['T-stark']);
  });
  it('schlägt zwei Wechsel nur vor, wenn einer nicht reicht', () => {
    const more = [...all, deck('F', '', 81)];
    const out = suggestSwaps([more[6], ...seat('T1', 'J1')], more, DEFAULTS);
    expect(out[0].swaps.map((s) => s.to.id).sort()).toEqual(['J-stark', 'T-stark']);
  });
  it('lässt passende Runden und Decks ohne Spieler in Ruhe', () => {
    expect(suggestSwaps(seat('L-mittel', 'T1', 'J1'), all, DEFAULTS)).toEqual([]);
    const loose = [deck('A', '', 80), deck('B', '', 40), deck('C', '', 78)];
    expect(suggestSwaps(loose.slice(0, 2), loose, DEFAULTS)).toEqual([]);
  });
  it('tauscht ein Stax-Deck aus, obwohl die Punkte passen', () => {
    const list = [deck('Stax', 'Lena', 50, true), deck('Normal', 'Lena', 51), deck('T', 'Tom', 50)];
    expect(suggestSwaps([list[0], list[2]], list, DEFAULTS)[0].swaps[0].to.id).toBe('Normal');
  });
  it('setzt nie dasselbe Deck zweimal, wenn ein Spieler mehrere stellt', () => {
    const own = [...all, deck('L3', 'Lena', 49), deck('L4', 'Lena', 83)];
    const now = [own[0], own[1], own[2]];
    const plans = [...suggestSwaps(now, own, DEFAULTS), ...Object.values(otherLevels(now, own, DEFAULTS))];
    expect(plans.length).toBeGreaterThan(0);
    for (const l of plans) expect(new Set(l.ids).size).toBe(l.ids.length);
  });
  it('findet stärkere und schwächere Runden', () => {
    const up = otherLevels(seat('L-mittel', 'T1', 'J1'), all, DEFAULTS);
    expect(up.stronger?.ids).toEqual(['L-stark', 'T-stark', 'J-stark']);
    expect(up.weaker).toBeUndefined();
    expect(otherLevels(seat('L-stark', 'T-stark', 'J-stark'), all, DEFAULTS).weaker?.ids).toEqual(['L-mittel', 'T1', 'J1']);
  });
});

describe('Spieler', () => {
  const d = (id: string, playerId?: string): SavedDeck => ({ id, playerId, name: id, text: '', commanders: [], adjust: 0, note: '' });
  it('dürfen mehrere Decks stellen, höchstens sechs insgesamt', () => {
    expect(cleanPod(['a', 'x', 'b', 'a', 'weg'], [d('a', '1'), d('b', '1'), d('x')])).toEqual(['a', 'x', 'b']);
    expect(cleanPod([...'abcdefg'], [...'abcdefg'].map((x) => d(x, '1')))).toHaveLength(6);
  });
  it('werden am Namen wiedererkannt', () => {
    const { players, id } = withPlayer([], ' Lena ');
    expect(withPlayer(players, 'lena')).toEqual({ players, id });
    expect(withPlayer(players, ' ').id).toBeUndefined();
  });
  it('reisen im geteilten Link mit', async () => {
    const x = await readShared(await shareDeck({ name: 'A', text: 'Sol Ring', commanders: [], adjust: 0, note: '', player: 'Lena' }));
    expect(x?.kind === 'deck' && x.deck.player).toBe('Lena');
  });
});
