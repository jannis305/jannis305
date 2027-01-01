import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cleanState, putDeck, sortShared, takeShared, type SavedDeck } from '../src/data/store';
import { resolveSaved, sameList } from '../src/data/useAnalyses';
import { CardIndex } from '../src/import/resolve';
import { readShared, sharedPart, shareDecks, type Outgoing, type SharedDeck } from '../src/settings/share';

const index = new CardIndex(readFileSync('public/cards.json', 'utf8'));
const out = (d: SharedDeck): Outgoing => ({ ...d, resolved: resolveSaved(d, index) });
const deck = (name: string, text: string, more: Partial<SharedDeck> = {}): SharedDeck => ({ name, text, commanders: [], adjust: 0, note: '', ...more });
const read = async (list: SharedDeck[], at = index) => {
  const s = await readShared(await shareDecks(list.map(out), index), at);
  if (s?.kind !== 'decks') throw new Error('keine Decks');
  return s.decks;
};
const krenko = deck('Goblins', '1 Krenko, Mob Boss\n1 Sol Ring\n1 Goblin Warchief\n30 Mountain', { commanders: ['Krenko, Mob Boss'], adjust: -5, note: 'ü', player: 'Lena' });

describe('Decks per Link teilen', () => {
  it('bringt Karten, Anzahlen, Reihenfolge, Korrektur, Notiz und Spieler mit', async () => {
    const [d] = await read([krenko]);
    expect(d).toMatchObject({ name: 'Goblins', commanders: ['Krenko, Mob Boss'], adjust: -5, note: 'ü', player: 'Lena' });
    expect(sameList(d, krenko, index)).toBe(true);
    expect(d.text).toBe('Commander\n1 Krenko, Mob Boss\n\nDeck\n1 Sol Ring\n1 Goblin Warchief\n30 Mountain');
  });
  it('nimmt mehrere Decks, Partner und unbekannte Zeilen mit', async () => {
    const two = deck('Zwei', '1 Tymna the Weaver\n1 Kraum, Ludevic\'s Opus\n2 Gibt es nicht\n1 Lim-Dûl\'s Vault', { commanders: ['Tymna the Weaver', "Kraum, Ludevic's Opus"] });
    const got = await read([krenko, two]);
    expect(got.map((d) => d.name)).toEqual(['Goblins', 'Zwei']);
    expect(got[1].commanders).toEqual(two.commanders);
    expect(got[1].text).toContain('2 Gibt es nicht');
    expect(got[1].text).toContain("1 Lim-Dûl's Vault");
  });
  it('liest jeden Kartennamen richtig zurück, auch bei gleicher Kennung', async () => {
    const all = [...index.names()].filter((n) => !/^(Plains|Island|Swamp|Mountain|Forest|Wastes)$/.test(n));
    for (let i = 0; i < all.length; i += 1900) {
      const part = all.slice(i, i + 1900), cards = part.map((n) => ({ card: index.find(n)!, qty: 1 }));
      const s = await readShared(await shareDecks([{ name: 'x', adjust: 0, note: '', resolved: { commanders: [], cards, unknown: [] } }], index), index);
      expect(s?.kind === 'decks' && s.decks[0].text.split('\n')).toEqual(part.map((n) => `1 ${n}`));
    }
  });
  it('bleibt kurz genug für einen QR-Code', async () => {
    const names = [...index.names()].slice(20, 119);
    const link = await shareDecks([out(deck('Ein Deck mit 99 Karten', names.map((n) => `1 ${n}`).join('\n'), { player: 'Lena' }))], index);
    expect(link.length).toBeLessThan(560);
  });
  it('sagt, wenn eine Karte hier noch fehlt, und behält die übrigen', async () => {
    const less = new CardIndex(readFileSync('public/cards.json', 'utf8').split('\n').filter((l) => !l.includes('Goblin Warchief')).join('\n'));
    const [d] = await read([krenko], less);
    expect(d.text).toMatch(/1 Sol Ring\n1 Unknown card \d+\n30 Mountain/);
  });
  it('liest Links aus früheren Versionen', async () => {
    const s = await readShared('#deck=i1Y63FKSkVqkoKbgnK-ko2SoEJyfoxCUmZcek2eocLgNLBeWmZijpBOt5F2Umpedr6Pgm5-k4JRfXKwUq6NrqqN0eI-SjpJPal6iUiwA', index);
    expect(s).toEqual({ kind: 'decks', decks: [{ name: 'Äther & Co', text: '1 Sol Ring\n1 Æther Vial', commanders: ['Krenko, Mob Boss'], adjust: -5, note: 'ü', player: 'Lena' }] });
  });
  it('lehnt beschädigte Links ab', async () => {
    const link = await shareDecks([out(krenko)], index);
    for (const bad of ['#deck=kaputt', '#decks=kaputt', '#decks=AA', link.slice(0, -8), link.slice(0, 40)]) await expect(readShared(bad, index)).rejects.toThrow();
    expect(await readShared('#andere', index)).toBeNull();
  });
  it('findet den Link in einer Nachricht', () => {
    expect(sharedPart('Schau mal: https://example.org/app/#decks=AbC-_1 Gruß')).toBe('#decks=AbC-_1');
    expect(sharedPart('https://moxfield.com/decks/abc')).toBeUndefined();
  });
});

describe('Geteilte Decks übernehmen', () => {
  const same = (a: SavedDeck, b: SharedDeck) => sameList(a, b, index);
  const mine: SavedDeck = { id: 'a', name: 'Goblins', text: krenko.text, commanders: krenko.commanders, adjust: 3, note: 'meine' };
  const start = putDeck(cleanState({}), mine, 'Lena');
  it('erkennt gleiche, geänderte und neue Decks', () => {
    const changed = { ...krenko, text: krenko.text.replace('Sol Ring', 'Arcane Signet') };
    expect(sortShared(start, [krenko, changed, { ...krenko, player: 'Tom' }, { ...krenko, name: 'Umbenannt' }], same).map((a) => a.kind)).toEqual(['same', 'changed', 'new', 'same']);
  });
  it('erneuert die Liste, lässt Korrektur und Notiz stehen und merkt sich die alte Liste', () => {
    const changed = { ...krenko, text: krenko.text.replace('Sol Ring', 'Arcane Signet') };
    const s = takeShared(start, sortShared(start, [changed], same).map((a) => ({ ...a, id: a.have?.id ?? 'neu' })));
    expect(s.decks).toHaveLength(1);
    expect(s.decks[0]).toMatchObject({ id: 'a', adjust: 3, note: 'meine', text: changed.text, before: { text: krenko.text } });
  });
  it('legt neue Decks beim Spieler an, ohne ihn zu verdoppeln', () => {
    const s = takeShared(start, sortShared(start, [{ ...krenko, name: 'Zweites', text: '1 Sol Ring' }], same).map((a) => ({ ...a, id: 'neu' })));
    expect([s.players.length, s.decks.length, s.decks[1].playerId]).toEqual([1, 2, s.players[0].id]);
  });
});
