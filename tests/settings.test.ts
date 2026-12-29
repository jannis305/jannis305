import { parseAmount } from '../src/ui/parts';
import { countChanges } from '../src/analysis/weights';
import { describe, expect, it } from 'vitest';
import { adjusted, normalizeAxes } from '../src/analysis/score';
import { DEFAULTS } from '../src/analysis/weights';
import { cleanSettings } from '../src/settings/profiles';
import { readShared, shareDeck, shareProfile } from '../src/settings/share';
import { minBracket } from '../src/rules/brackets';
import type { Card, Combo } from '../src/types';

const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);

describe('Einstellungen', () => {
  it('ergeben immer 100 %', () => {
    expect(sum(normalizeAxes({ tempo: 100, consistency: 5, cards: 10, wins: 0, interaction: 70, power: 35 }))).toBeCloseTo(1);
    expect(sum(normalizeAxes({ tempo: 0, consistency: 0, cards: 0, wins: 0, interaction: 0, power: 0 }))).toBeCloseTo(1);
  });
  it('fangen kaputte Werte ab', () => {
    expect(cleanSettings(null)).toEqual(DEFAULTS);
    const c = cleanSettings({ stax: 99, ok: 40, far: 5, axes: { tempo: NaN } });
    expect([c.stax, c.axes.tempo]).toEqual([2, 30]);
    expect(c.far).toBeGreaterThan(c.ok);
  });
  it('begrenzen die Korrektur', () => {
    expect([adjusted(95, 15), adjusted(5, -15), adjusted(50, 99)]).toEqual([100, 0, 65]);
  });
  it('lassen sich per Link teilen', async () => {
    const deck = { name: 'Äther & Co', text: '1 Sol Ring\n1 Æther Vial', commanders: ['Krenko'], adjust: -5, note: 'ü' };
    expect(await readShared(await shareDeck(deck))).toEqual({ kind: 'deck', deck });
    const p = await readShared(await shareProfile({ name: 'Runde', settings: { ...DEFAULTS, stax: 1.5 } }));
    expect(p?.kind === 'profile' && p.profile.settings.stax).toBe(1.5);
    await expect(readShared('#deck=kaputt')).rejects.toThrow();
  });
});

describe('Mindest-Bracket', () => {
  const gc = (n: number, kind: Card['gc'] = 'tutor'): Card[] =>
    Array.from({ length: n }, (_, i) => ({ id: `${kind}${i}`, name: `${kind}${i}`, mv: 1, pips: '', type: '', ci: '', gc: kind }));
  const combo: Combo = { cards: ['A', 'B'], extra: 0, mana: 0, twoCard: true, wins: true, result: '' };
  it.each([
    [gc(0), [], 2], [gc(1), [], 3], [gc(3), [], 3], [gc(4), [], 4], [gc(6), [], 4], [gc(7), [], 5],
    [gc(1, 'fastmana'), [], 4], [gc(3, 'fastmana'), [], 4], [gc(4, 'fastmana'), [], 5],
    [[{ ...gc(1)[0], gc: undefined, extraTurn: 1 as const }], [], 2], [gc(2).map((c) => ({ ...c, gc: undefined, extraTurn: 1 as const })), [], 4],
    [gc(0), [combo], 4], [[{ ...gc(1)[0], gc: undefined, mld: 1 as const }], [], 5],
  ])('Fall %#', (cards, combos, want) => expect(minBracket(cards, combos).min).toBe(want));
});

describe('Beträge eintippen', () => {
  it.each([['1,5', 1.5], ['9', 2], ['-1', 0], ['0.04', 0], ['abc', null], ['', null]])('%s', (text, want) => {
    expect(parseAmount(text, 0, 2, 0.1)).toBe(want);
  });
  it('zählt geänderte Werte', () => {
    expect(countChanges(DEFAULTS, structuredClone(DEFAULTS))).toBe(0);
    expect(countChanges({ ...DEFAULTS, stax: 2, axes: { ...DEFAULTS.axes, tempo: 5 } }, DEFAULTS)).toBe(2);
  });
});

describe('Kartenvorteil als eigene Kategorie', () => {
  it('teilt alte Einstellungen auf, ohne die Summe zu ändern', () => {
    const old = { axes: { tempo: 30, consistency: 25, wins: 20, interaction: 15, power: 10 } };
    expect(cleanSettings(old).axes).toEqual(DEFAULTS.axes);
    expect(cleanSettings(DEFAULTS)).toEqual(DEFAULTS);
  });
});
