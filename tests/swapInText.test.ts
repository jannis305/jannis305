import { describe, expect, it, vi } from 'vitest';
import { cardChanges, compareLists } from '../src/analysis/compareLists';
import { DEFAULTS } from '../src/analysis/weights';
import { parseDecklist } from '../src/import/parseDecklist';
import { resolveDeck } from '../src/import/resolve';
import { toEnglish } from '../src/data/printed';
import { findNames, fits, leads } from '../src/import/findNames';
import { renameInText, swapInText } from '../src/import/swapInText';
import type { Card } from '../src/types';
import { loadData, rate } from './reference';

const { index, combos } = loadData();
const card = (n: string): Card => index.find(n)!;
const swap = (text: string, o: string, i: string) => swapInText(text, { out: card(o), in: card(i) }, index);

describe('Karten im Listentext tauschen', () => {
  const text = 'Commander\n1 Krenko, Mob Boss (RVR) 114 *F*\n\nDeck\n1x Sol Ring (C21) 263 #ramp\n30 Mountain (UNF) 238\nGoblin Chieftain\n\nSideboard\n1 Goblin King';
  it('ersetzt nur die eine Zeile', () => {
    expect(swap(text, 'Sol Ring', 'Mind Stone')).toBe(text.replace('1x Sol Ring (C21) 263 #ramp', '1 Mind Stone'));
    expect(swap(text, 'Goblin Chieftain', 'Goblin King')).toContain('\n1 Goblin King\n\nSideboard');
  });
  it('nimmt von mehreren gleichen Karten eine heraus', () => {
    expect(swap(text, 'Mountain', 'Fervor')).toContain('29 Mountain (UNF) 238\n1 Fervor\nGoblin Chieftain');
  });
  it('lässt Commander, Sideboard und fehlende Karten in Ruhe', () => {
    expect(swap(text, 'Krenko, Mob Boss', 'Fervor')).toBeNull();
    expect(swap(text, 'Goblin King', 'Fervor')).toBeNull();
  });
  it('behält die Kartenzahl', () => {
    const count = (t: string) => resolveDeck(parseDecklist(t), index).cards.reduce((s, c) => s + c.qty, 0);
    expect(count(swap(text, 'Mountain', 'Fervor')!)).toBe(count(text));
  });
});

describe('Kartensuche', () => {
  const names = (q: string, colors: string, skip: string[] = []) => findNames(q, index, fits(colors, new Set(skip.map((n) => card(n).id)))).map((c) => c.name);
  it('findet nur Karten in den Farben des Decks', () => {
    expect(names('swords to plow', 'WG')[0]).toBe('Swords to Plowshares');
    expect(names('swords to plow', 'BG')).toEqual([]);
    expect(names('sol ring', '')[0]).toBe('Sol Ring');
  });
  it('lässt gebannte und schon gespielte Karten weg', () => {
    expect(names('black lotus', 'WUBRG')).not.toContain('Black Lotus');
    expect(names('sol ring', 'R', ['Sol Ring'])).not.toContain('Sol Ring');
  });
  it('zeigt beliebte Karten zuerst', () => {
    expect(names('ring', 'WUBRG')[0]).toBe('Sol Ring');
    expect(names('elvish m', 'G')[0]).toBe('Elvish Mystic');
  });
  it('wartet auf zwei Buchstaben', () => expect(names('s', 'WUBRG')).toEqual([]));
  it('verzeiht Tippfehler, wenn sonst nichts passt', () => {
    const lead = (q: string) => findNames(q, index, leads()).map((c) => c.name);
    expect(lead('krenco')).toContain('Krenko, Mob Boss');
    expect(lead('nethroy')).toEqual(['Nethroi, Apex of Death']);
    expect(lead('urdragon')[0]).toBe('The Ur-Dragon');
    expect(names('swords to plowshears', 'W')).toContain('Swords to Plowshares');
    expect(names('xyz', 'WUBRG').length + names('blitzschlag', 'R').length).toBe(0);
  });
  it('zeigt als zweiten Commander nur mögliche Partner', () => {
    const tymna = card('Tymna the Weaver');
    expect(findNames('kraum', index, leads(tymna)).map((c) => c.name)).toContain("Kraum, Ludevic's Opus");
    expect(findNames('krenko', index, leads(tymna))).toEqual([]);
  });
});

describe('Namen in anderen Sprachen', () => {
  it('tauscht nur ganze Namen und lässt den Rest der Zeile stehen', () => {
    const text = '10 Wald (M21) 275\n1 Waldläufer\n1x Blitzschlag *F*\r\n// Wald';
    expect(renameInText(text, new Map([['Wald', 'Forest'], ['Blitzschlag', 'Lightning Bolt']]))).toBe('10 Forest (M21) 275\n1 Waldläufer\n1x Lightning Bolt *F*\n// Wald');
  });
  it('fragt Scryfall in Paketen und ordnet die Namen wieder zu', async () => {
    const asked: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      asked.push(decodeURIComponent(url.split('q=')[1]));
      return { ok: true, status: 200, json: async () => ({ data: [{ name: 'Lightning Bolt', printed_name: 'Blitzschlag' }, { name: 'Delver of Secrets // Insectile Aberration', card_faces: [{ printed_name: 'Geheimnissucher' }, { printed_name: 'Insektenhafte Abscheulichkeit' }] }] }) };
    });
    const found = await toEnglish(['blitzschlag', 'Geheimnissucher', 'Gibt es "nicht"', ...Array.from({ length: 14 }, (_, i) => `Karte ${i}`)]);
    vi.unstubAllGlobals();
    expect([...found]).toEqual([['blitzschlag', 'Lightning Bolt'], ['Geheimnissucher', 'Delver of Secrets // Insectile Aberration']]);
    expect(asked).toHaveLength(2);
    expect(asked[0]).toContain('!"Gibt es nicht"');
  });
});

describe('Listen vergleichen', () => {
  const list = (extra: string) => `Commander\n1 Krenko, Mob Boss\n\nDeck\n35 Mountain\n${['Goblin Chieftain', 'Goblin Warchief', 'Raging Goblin', 'Goblin Matron', 'Sol Ring', extra].map((n) => `1 ${n}`).join('\n')}\n58 Goblin Piker`;
  const rated = (text: string) => {
    const r = resolveDeck(parseDecklist(text), index);
    return rate({ name: 'x', commanders: r.commanders, main: r.cards, combos: combos.find(r.cards.map((c) => c.card), r.commanders) }, DEFAULTS);
  };
  it('meldet bei gleicher Liste keinen Unterschied', () => {
    const a = rated(list('Kiki-Jiki, Mirror Breaker'));
    const d = compareLists(a, a);
    expect(d).toMatchObject({ clear: false, gained: [], lost: [] });
    expect(d.changes.map((c) => c.better)).toEqual([null, null]);
  });
  it('nennt neue Combos und ein höheres Bracket', () => {
    const one = list('Kiki-Jiki, Mirror Breaker');
    const d = compareLists(rated(one), rated(swapInText(one, { out: card('Raging Goblin'), in: card('Zealous Conscripts') }, index)!));
    expect(d.gained.join()).toMatch(/Kiki-Jiki.*Conscripts|Conscripts.*Kiki-Jiki/);
    expect(d.clear).toBe(true);
    expect(d.changes.find((c) => c.label === 'Lowest legal bracket')).toMatchObject({ from: expect.any(String), to: '4' });
  });
});

describe('Karten zweier Listen vergleichen', () => {
  const read = (t: string) => resolveDeck(parseDecklist(t), index);
  it('zählt gleiche Karten und achtet auf den Commander', () => {
    const a = read('Commander\n1 Krenko, Mob Boss\n\nDeck\n1 Sol Ring\n30 Mountain'), b = read('Commander\n1 Goblin Warchief\n\nDeck\n1 Sol Ring\n28 Mountain\n1 Fervor');
    expect(cardChanges(a, b).removed.sort()).toEqual(['2 Mountain', 'Krenko, Mob Boss']);
    expect(cardChanges(a, b).added.sort()).toEqual(['Fervor', 'Goblin Warchief']);
    expect(cardChanges(a, a)).toEqual({ added: [], removed: [] });
  });
});
