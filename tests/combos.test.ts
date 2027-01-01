import { describe, expect, it } from 'vitest';
import { ComboIndex, packCombos, type ApiVariant } from '../src/data/combos';
import { card, data } from './play';

const variant = (uses: string[], produces: string[], more: Partial<ApiVariant> = {}): ApiVariant =>
  ({ uses: uses.map((name) => ({ card: { name } })), requires: [], produces: produces.map((name) => ({ feature: { name } })), manaValueNeeded: 0, ...more });
const find = (names: string[], commanders: string[] = [], index = data.combos) => index.find([...commanders, ...names].map(card), commanders.map(card));
const only = (v: ApiVariant[], templates?: Map<string, string[]>) => new ComboIndex(packCombos(v, templates));

describe('Combos', () => {
  const loop = ['Pitiless Plunderer', 'Phyrexian Altar', 'Reassembling Skeleton'];
  it('macht aus einer Schleife einen Sieg, wenn das Deck die passende Karte hat', () => {
    const index = only([variant(loop, ['Infinite death triggers', 'Infinite creature ETB'])]);
    expect(find(loop, [], index)[0].wins).toBe(false);
    expect(find([...loop, 'Blood Artist'], [], index)[0]).toMatchObject({ wins: true, twoCard: false, extra: 1, closers: ['Blood Artist'], needs: [['Blood Artist']] });
  });
  it('braucht keine zusätzliche Karte, wenn der Commander davon lebt', () => {
    const index = only([variant(loop, ['Infinite death triggers'])]);
    const [c] = find(loop, ['Syr Konrad, the Grim'], index);
    expect(c).toMatchObject({ wins: true, extra: 0 });
    expect(c.cards).toContain('Syr Konrad, the Grim');
  });
  it('gewinnt mit unendlich vielen Karten, sobald Thassa\'s Oracle im Deck ist', () => {
    const index = only([variant(['Peregrin Took', 'Nuka-Cola Vending Machine'], ['Infinite card draw'])]);
    expect(find(['Peregrin Took', 'Nuka-Cola Vending Machine', 'Grizzly Bears'], [], index)[0].wins).toBe(false);
    // Die Schleife zieht das Oracle selbst, es muss nur noch bezahlt werden.
    const [c] = find(['Peregrin Took', 'Nuka-Cola Vending Machine', "Thassa's Oracle"], [], index);
    expect(c).toMatchObject({ wins: true, mana: 2, extra: 1 });
    expect(c.needs).toBeUndefined();
  });
  it('kennt Stella Lee mit jedem Zauber, der enttappt und eine Karte zieht', () => {
    const [c] = find(['Twitch', 'Dramatic Reversal', 'Grapeshot', 'Island'], ['Stella Lee, Wild Card']);
    expect(c).toMatchObject({ wins: true, needs: [['Twitch']] });
  });
  it('zählt aufwendige Voraussetzungen wie ein Zusatzteil, harmlose nicht', () => {
    const extra = (notablePrerequisites: string) => packCombos([variant(['Sol Ring', 'Island'], ['Infinite damage'], { notablePrerequisites })]).list[0][1];
    for (const t of ['You control four or more Squirrels.', 'You have a number of cards in hand that is above your maximum hand size.', 'You have cast at least two spells this turn.', 'Dawnsire has ten or more charge counters on it.']) expect(extra(t), t).toBe(1);
    for (const t of ['', 'Your life total is at least 5.', 'You are able to play a land this turn.', 'You have at least three opponents.']) expect(extra(t), t).toBe(0);
  });
  it('enthält verbreitete Combos mit vier Karten', () => {
    expect(find(['Scrap Trawler', 'Myr Retriever', 'Foundry Inspector', 'Krark-Clan Ironworks']).some((c) => c.cards.length === 4)).toBe(true);
  });
});
