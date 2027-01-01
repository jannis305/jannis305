import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cedhCheck, cedhCounts, drawn, opening, tableAnswers, top16Url } from '../src/analysis/cedh';
import { compareField, ENOUGH, leaderOf, tally, type Event, type TournamentFile } from '../src/data/tournaments';
import { loadData } from './reference';

const { index } = loadData();
const deck = (...names: string[]) => names.map((n) => ({ card: index.find(n)!, qty: 1 }));
const find = (n: string) => index.find(n);
const row = (names: string[], commander: string, key: string) => cedhCheck([find(commander)!], deck(...names), [], 2).rows.find((r) => r.label === key);

describe('cEDH-Vergleich', () => {
  it('erkennt schnelles Mana, aber keine gewöhnlichen Mana-Steine', () => {
    expect(cedhCounts(deck('Mana Crypt', 'Chrome Mox', 'Lotus Petal', 'Dark Ritual', 'Arcane Signet', 'Cultivate'))[0]).toBe(4);
  });
  it('zählt Antworten, die nichts kosten müssen', () => {
    expect(cedhCounts(deck('Force of Will', 'Fierce Guardianship', 'Pact of Negation', 'Deflecting Swat', 'Counterspell', 'Swords to Plowshares'))[1]).toBe(4);
  });
  it('erwartet ohne Blau weniger kostenlose Antworten und keine Counterspells', () => {
    expect(row(['Deflecting Swat'], 'Magda, Brazen Outlaw', 'Free interaction')!.fit).toBe('fits');
    expect(row(['Force of Will'], 'Kinnan, Bonder Prodigy', 'Free interaction')!.fit).toBe('low');
    expect(row([], 'Magda, Brazen Outlaw', 'Counterspells')).toBeUndefined();
    expect(row([], 'Kinnan, Bonder Prodigy', 'Counterspells')!.fit).toBe('low');
  });
  it('rechnet die Chance auf eine passende Karte', () => {
    expect(drawn(1, 99, 7)).toBeCloseTo(7 / 99, 10);
    expect([drawn(0, 99, 7), drawn(99, 99, 1), drawn(3, 7, 7)]).toEqual([0, 1, 1]);
    expect(opening([...deck('Chrome Mox'), { card: find('Island')!, qty: 98 }]).map((x) => x.chance.toFixed(3))).toEqual(['0.071', '0.000', '0.000']);
  });
  it('zählt beim Aufhalten nur die Karten der anderen, und reinen Schutz gar nicht', () => {
    const seat = (name: string, qty: number, win: number) => ({ list: [{ card: find(name)!, qty }, { card: find('Island')!, qty: 99 - qty }], win });
    const [a, b] = tableAnswers([seat('Force of Will', 10, 5), seat('Island', 0, 5)]);
    expect(a).toBe(0);
    expect(b).toBeCloseTo(drawn(10, 99, 11), 10);
    expect(tableAnswers([seat('Island', 0, 5), seat("Teferi's Protection", 10, 5)])[0]).toBe(0);
    // Wer später gewinnt, gibt den anderen mehr Zeit.
    expect(tableAnswers([seat('Island', 0, 8), seat('Force of Will', 5, 5)])[0]).toBeGreaterThan(tableAnswers([seat('Island', 0, 4), seat('Force of Will', 5, 5)])[0]);
  });
  it('verlinkt Partner in alphabetischer Reihenfolge', () => {
    const pair = ['Tymna the Weaver', 'Kraum, Ludevic\'s Opus'].map((n) => find(n)!);
    expect(top16Url(pair)).toBe("https://edhtop16.com/commander/Kraum%2C%20Ludevic's%20Opus%20%2F%20Tymna%20the%20Weaver");
    expect(top16Url([])).toBe('https://edhtop16.com/');
  });
});

describe('Turnierzahlen', () => {
  const main = ['Sol Ring', 'Force of Will', 'Island'];
  // Füllkarten, damit eine Liste als vollständig gilt.
  const filler = index.cards.filter((c) => !c.land && !['Mana Crypt', 'Rhystic Study', 'Force of Will', 'Sol Ring'].includes(c.name) && !c.name.includes('//')).slice(0, 45).map((c) => c.name);
  const list = (extra: string[]) => `~~Commanders~~\n1 Kinnan, Bonder Prodigy\n\n~~Mainboard~~\n${[...main, ...filler, ...extra].map((n) => `1 ${n}`).join('\n')}\n\n~~Sideboard~~\n1 Mana Crypt`;
  const event = (n: number, patch: Partial<Event> = {}): Event => ({ topCut: 4, standings: Array.from({ length: n }, (_, i) => ({
    leader: i % 2 ? 'Kinnan, Bonder Prodigy' : 'Tymna the Weaver / Kraum, Ludevic\'s Opus', wins: 2, draws: 1, losses: 1, decklist: i % 2 ? list(i % 4 === 1 ? ['Rhystic Study'] : []) : 'https://example.com/deck' })), ...patch });
  const about = { date: '2027-01-01', days: 180, min: 50 };
  const file = tally([event(80), event(80, { isTeamEvent: true }), event(80, { topCut: 0 })], find, about);
  const kinnan = [find('Kinnan, Bonder Prodigy')!];

  it('zählt Decks und Top Cuts je Commander, ohne Team-Turniere und Turniere ohne Top Cut', () => {
    expect([file.events, file.decks, file.cut]).toEqual([1, 80, 0.05]);
    expect(Object.keys(file.commanders).sort()).toEqual(['Kinnan, Bonder Prodigy', "Kraum, Ludevic's Opus / Tymna the Weaver"]);
    expect(file.commanders['Kinnan, Bonder Prodigy']).toMatchObject({ n: 40, cut: 2, w: 80, d: 40, l: 40 });
  });
  it('zeigt Karten nur mit genug lesbaren Listen und ohne Commander, Sideboard und Standardländer', () => {
    expect(file.commanders["Kraum, Ludevic's Opus / Tymna the Weaver"].cards).toBeUndefined();
    const shares = new Map(file.commanders['Kinnan, Bonder Prodigy'].cards!.map(([i, s]) => [file.names[i], s]));
    expect([shares.get('Sol Ring'), shares.get('Rhystic Study')]).toEqual([100, 50]);
    for (const n of ['Mana Crypt', 'Island', 'Kinnan, Bonder Prodigy']) expect(shares.has(n)).toBe(false);
  });
  it('nennt fehlende und seltene Karten', () => {
    const x = compareField(file, kinnan, deck('Sol Ring', 'Mana Crypt', 'Island', ...filler))!;
    expect(x.missing.map(([n]) => n)).toEqual(['Force of Will', 'Rhystic Study']);
    expect(x.unusual).toEqual(['Mana Crypt']);
    expect([x.n, x.share, x.cutRate, x.winRate]).toEqual([40, 0.5, 0.05, 0.5]);
    expect(compareField(file, [find('Krenko, Mob Boss')!], [])).toBeNull();
  });
  it('verschweigt seltene Commander und speichert keine Spieler', () => {
    const few = tally([event(ENOUGH.decks)], find, about);
    expect(few.commanders).toEqual({});
    expect(Object.keys(file.commanders['Kinnan, Bonder Prodigy']).sort()).toEqual(['cards', 'cut', 'd', 'l', 'n', 'w']);
  });
  it('nennt doppelseitige Commander nach der Vorderseite', () => {
    expect(leaderOf([find('Ral, Monsoon Mage')!])).toBe('Ral, Monsoon Mage');
  });
  it('liefert eine lesbare Datei aus', () => {
    const shipped = JSON.parse(readFileSync('public/tournaments.json', 'utf8')) as TournamentFile;
    if (shipped.date) expect(shipped.decks).toBeGreaterThan(500); else expect(shipped.commanders).toEqual({});
  });
});
