import { describe, expect, it } from 'vitest';
import { comparePod } from '../src/analysis/comparePod';
import { isCedh } from '../src/analysis/isCedh';
import type { Analysis } from '../src/analysis/score';
import staples from '../src/analysis/staples.json';
import { DEFAULTS } from '../src/analysis/weights';
import reference from './reference.json';
import { loadData } from './reference';

const { index } = loadData();
const cards = (names: string[]) => names.map((n) => ({ card: index.find(n)!, qty: 1 }));
const levelOf = (r: (typeof reference)[number], points = 80) =>
  isCedh(r.commanders.map((n) => index.find(n)!), (r.cards as [string, number][]).flatMap(([n, qty]) => { const card = index.find(n); return card ? [{ card, qty }] : []; }), points);
const kess = reference.find((r) => r.commander === 'kess-dissident-mage' && r.level === 'cedh')!;
const without = (...names: string[]) => ({ ...kess, cards: kess.cards.filter(([n]) => !names.includes(n as string)) }) as typeof kess;

describe('cEDH erkennen', () => {
  it('hält kein Deck von Precon bis Bracket 4 für cEDH', () => {
    for (const r of reference) if (['precon', 'core', 'upgraded', 'optimized'].includes(r.level)) expect(levelOf(r).level, `${r.commander} ${r.level}`).not.toBe('yes');
  });
  it('erkennt ausgereizte Listen bekannter cEDH-Commander', () => {
    for (const c of ['kess-dissident-mage', 'kinnan-bonder-prodigy', 'vivi-ornitier', 'korvold-fae-cursed-king', 'niv-mizzet-parun']) expect(levelOf(reference.find((r) => r.commander === c && r.level === 'cedh')!).level, c).toBe('yes');
  });
  it('verlangt das schnelle Mana, auch wenn sonst alles da ist', () => {
    const r = levelOf(without('Chrome Mox', 'Mox Diamond', 'Ancient Tomb'));
    expect(r).toMatchObject({ level: 'close', fast: 4, fastTotal: 7, short: 1 });
    expect(r.missing[0].names.slice().sort()).toEqual(['Ancient Tomb', 'Chrome Mox', 'Mox Diamond']);
    expect(levelOf(without('Chrome Mox')).level).toBe('yes');
  });
  it('nennt ein Deck mit allen Karten nicht cEDH, wenn es zu langsam gewinnt', () => {
    expect(levelOf(kess, 45)).toMatchObject({ level: 'close', slow: true, short: 0 });
  });
  it('nennt nur Karten in den Farben des Decks, nie den Commander und nichts, was schon drin ist', () => {
    const krenko = isCedh([index.find('Krenko, Mob Boss')!], cards(['Sol Ring', 'Gamble']), 70), names = krenko.missing.flatMap((g) => g.names);
    expect(krenko.level).toBe('no');
    for (const n of names) expect([...index.find(n)!.ci].every((x) => x === 'R'), n).toBe(true);
    expect(names).toContain('Chrome Mox');
    // Fetchländer und Command Tower lohnen sich mit einer Farbe nicht.
    for (const n of ['Sol Ring', 'Gamble', 'Command Tower', 'Mana Confluence', 'Polluted Delta']) expect(names).not.toContain(n);
    expect(krenko.have + names.length).toBe(krenko.total);
    const kinnan = isCedh([index.find('Kinnan, Bonder Prodigy')!], [], 70);
    expect(kinnan.missing.flatMap((g) => g.names)).not.toContain('Kinnan, Bonder Prodigy');
  });
  it('kennt jede Karte der Messung, und keine davon ist verboten', () => {
    expect(staples.lists).toBeGreaterThan(30);
    for (const [n] of staples.cards) { const c = index.find(n as string); expect(c?.name, String(n)).toBe(n); expect(c!.banned, String(n)).toBeFalsy(); }
  });
  it('warnt, wenn ein cEDH-Deck neben anderen sitzt', () => {
    const seat = (name: string, level: string) => ({ name, adjust: 0, analysis: { raw: 80, sim: { win: [5, 6, 7], lock: null }, bracket: { min: 4 }, stax: { plan: false }, cedh: { level }, axes: { interaction: { score: 70 } } } as unknown as Analysis });
    const text = (...levels: string[]) => comparePod(levels.map((l, i) => seat(`D${i}`, l)), DEFAULTS).notes.map((n) => n.text).join('\n');
    expect(text('yes', 'no', 'no')).toContain("D0 is a cEDH deck, D1 and D2 aren't.");
    expect(text('yes', 'close', 'yes')).not.toContain('cEDH');
    expect(text('no', 'no')).not.toContain('cEDH');
  });
});
