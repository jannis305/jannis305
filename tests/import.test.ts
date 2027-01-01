import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { deckText } from '../src/import/deckText';
import { deckLink, parseDecklist } from '../src/import/parseDecklist';
import { CardIndex, deckName, normalize, resolveDeck } from '../src/import/resolve';
import type { Card } from '../src/types';

const names = (t: string) => parseDecklist(t).map((l) => `${l.qty} ${l.name}${l.commander ? ' *' : ''}`);
const card = (name: string, x: Partial<Card> = {}): Card => ({ id: name, name, mv: 2, pips: '', type: 'Artifact', ci: '', ...x });

describe('parseDecklist', () => {
  it('liest das Moxfield-Format', () => {
    expect(names('1 Sol Ring (C21) 263 *F* #ramp #fast mana\n1x Arcane Signet\n4x Forest (ELD) 266\n1 Swords to Plowshares (PLST) ICE-54'))
      .toEqual(['1 Sol Ring', '1 Arcane Signet', '4 Forest', '1 Swords to Plowshares']);
  });
  it('liest reine Namen, Windows-Zeilenenden und Leerzeichen', () => {
    expect(names('Sol Ring\r\n  Fire // Ice \r\n\r\nBorrowing 100,000 Arrows')).toEqual(['1 Sol Ring', '1 Fire // Ice', '1 Borrowing 100,000 Arrows']);
  });
  it('hält Jahreszahlen und Pluszeichen im Namen', () => {
    expect(names('1996 World Champion\n+2 Mace')).toEqual(['1 1996 World Champion', '1 +2 Mace']);
  });
  it('überspringt Sideboard, Maybeboard und Tokens', () => {
    expect(names('Deck\n1 Sol Ring\n\nSIDEBOARD:\n1 Duress\n\n1 Negate\n\nMaybeboard (2)\n1 Opt')).toEqual(['1 Sol Ring']);
  });
  it('erkennt den Commander-Block, auch ohne Überschrift danach', () => {
    expect(names('Commander\n1 Krenko, Mob Boss\n\n1 Sol Ring')).toEqual(['1 Krenko, Mob Boss *', '1 Sol Ring']);
    expect(names('// Commander (1)\n1 Krenko, Mob Boss\n// Creatures (30)\n1 Goblin Guide')).toEqual(['1 Krenko, Mob Boss *', '1 Goblin Guide']);
  });
  it('liest Archidekt-Kategorien', () => {
    expect(names('1x Krenko, Mob Boss (ddt) 52 [Commander{top}]\n1x Sol Ring (c21) 263 [Ramp] ^Have,#37d67a^\n1x Opt (xln) 65 [Maybeboard{noDeck}{noPrice}]'))
      .toEqual(['1 Krenko, Mob Boss *', '1 Sol Ring']);
  });
});

describe('resolveDeck', () => {
  const index = new CardIndex([
    card('Krenko, Mob Boss', { cmd: 1, ci: 'R', type: 'Legendary Creature' }), card('Sol Ring'),
    card('Lim-Dûl\'s Vault', { ci: 'UB' }), card('Delver of Secrets // Insectile Aberration', { alt: ['Delver of Secrets', 'Insectile Aberration'] }),
    card('Goblin Guide', { ci: 'R' }), card('Etali, Primal Storm', { cmd: 1, ci: 'R' }),
  ]);
  const run = (t: string) => resolveDeck(parseDecklist(t), index);

  it('findet Karten trotz Akzenten, Vorderseiten und Großschreibung', () => {
    expect(run("lim-dul's vault\nDelver of Secrets\nSOL RING").unknown).toEqual([]);
  });
  it('liest die Kartendatei Zeile für Zeile und findet dasselbe wie in der ganzen Liste', () => {
    const text = readFileSync('public/cards.json', 'utf8'), all = (JSON.parse(text) as { cards: Card[] }).cards;
    const lazy = new CardIndex(text), names = all.flatMap((c) => [c.name, ...(c.alt ?? [])]);
    // Die App liest Namen am Zeilenanfang, und jeder gehört nur einer Karte.
    expect(text.split('\n').slice(1, -1).every((l) => l.startsWith('{"name":"'))).toBe(true);
    expect(new Set(names).size).toBe(names.length);
    // Erst eine seltene Karte, dann beliebte, Zweitnamen und falsch geschriebene.
    for (const n of [all[all.length - 1].name, 'Forest', 'Sol Ring', 'Boggart Trawler', 'Boggart Trawler / Boggart Bog', "lim-dul's vault", '"Ach! Hans, Run!"', 'Jötun Grunt'])
      expect(lazy.find(n)?.name, n).toBe((all.find((c) => c.name === n) ?? all.find((c) => c.name.startsWith(n.split(' / ')[0])) ?? all.find((c) => normalize(c.name) === normalize(n)))?.name);
    expect(lazy.find('Gibt Es Nicht')).toBeUndefined();
    expect(lazy.find('魔')).toBeUndefined();
    expect(lazy.cards).toEqual(all.map((c) => ({ ...c, id: c.name })));
    expect(lazy.date).toMatch(/^\d{4}-/);
  });
  it('schlägt bei Tippfehlern vor', () => {
    expect(run('Sol Rnig').unknown[0].suggestions[0].name).toBe('Sol Ring');
  });
  it('fasst doppelte Zeilen zusammen und zählt den Commander einmal', () => {
    const r = run('Commander\n1 Krenko, Mob Boss\nDeck\n1 Krenko, Mob Boss\n1 Sol Ring\n1 Sol Ring');
    expect(r.cards.map((c) => c.qty)).toEqual([1 + 1, 2]);
    expect(r.commanders).toHaveLength(1);
  });
  it('rät den Commander aus einem Block am Ende', () => {
    const r = run('1 Etali, Primal Storm\n1 Goblin Guide\n\n1 Krenko, Mob Boss');
    expect(r.commanders[0].name).toBe('Krenko, Mob Boss');
    expect(r.guessed).toBe(true);
  });
  it('kopiert die Liste so, dass sie sich unverändert wieder einlesen lässt', () => {
    const r = run('Commander\n1 Krenko, Mob Boss\n\nDeck\n1 Sol Ring (C21) 263 *F*\n4 Goblin Guide\n1 Delver of Secrets\n2 Gibt Es Nicht');
    const text = deckText(r);
    expect(text).toMatch(/^Commander\n1 Krenko, Mob Boss\n\nDeck\n1 Sol Ring\n4 Goblin Guide\n1 Delver of Secrets \/\/ [^\n]+\n2 Gibt Es Nicht$/);
    const again = run(text);
    expect(again.commanders).toEqual(r.commanders);
    expect(again.guessed).toBe(false);
    expect(again.cards.map((c) => [c.card.name, c.qty]).sort()).toEqual(r.cards.map((c) => [c.card.name, c.qty]).sort());
    expect(again.unknown.map((u) => [u.name, u.qty])).toEqual([['Gibt Es Nicht', 2]]);
    expect(deckText(run('1 Sol Ring'))).toBe('1 Sol Ring');
  });
  it('schlägt einen Decknamen mit beiden Partnern vor', () => {
    const name = (...names: string[]) => deckName(names.map((n) => ({ name: n })));
    expect(name()).toBe('');
    expect(name('Lathril, Blade of the Elves')).toBe('Lathril');
    expect(name('Norin the Wary')).toBe('Norin the Wary');
    expect(name("Kraum, Ludevic's Opus", 'Tymna the Weaver')).toBe('Kraum / Tymna');
    expect(name('Wilson, Refined Grizzly', 'Agent of the Iron Throne')).toBe('Wilson / Agent of the Iron Throne');
  });
});

describe('Links zu Deckseiten', () => {
  it('findet den Link in geteiltem Text, aber nur von bekannten Seiten', () => {
    expect(deckLink('Check out my deck! https://www.moxfield.com/decks/AbC_1-2 via app')).toEqual({ url: 'https://www.moxfield.com/decks/AbC_1-2', site: 'moxfield.com' });
    expect(deckLink('https://archidekt.com/decks/123/elves')?.site).toBe('archidekt.com');
    for (const text of ['https://example.com/moxfield.com/decks/1', 'https://moxfield.com.example.com/decks/1', '1 Sol Ring']) expect(deckLink(text)).toBeNull();
  });
  it('hält einen Link über der Liste nicht für eine Karte', () => {
    expect(parseDecklist('https://moxfield.com/decks/1\n1 Sol Ring').map((l) => l.name)).toEqual(['Sol Ring']);
  });
});
