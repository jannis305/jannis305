import { describe, expect, it } from 'vitest';
import { simulate } from '../src/analysis/simulate';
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
  it('merkt sich, welche Karten von der Hand kommen', () => {
    const v = variant(["Thassa's Oracle", 'Isochron Scepter', 'Sol Ring'], ['Win the game', 'Infinite death triggers']);
    v.uses.forEach((u, i) => { u.zoneLocations = [['H'], ['B'], ['H', 'B']][i]; });
    const [c] = find(["Thassa's Oracle", 'Isochron Scepter', 'Sol Ring'], [], only([v]));
    expect(c).toMatchObject({ wins: true, hand: ["Thassa's Oracle"] });
    expect(c.loop).toBeUndefined();
    expect(data.combos.find(["Thassa's Oracle", 'Demonic Consultation'].map(card), [])[0]).toMatchObject({ mana: 3, hand: ['Demonic Consultation', "Thassa's Oracle"] });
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
  it('wertet es als Sieg, wenn die Schleife das halbe Deck aufs Battlefield holt', () => {
    const [magda] = find(['Clock of Omens', 'Universal Automaton', 'Mountain'], ['Magda, Brazen Outlaw']);
    expect(magda).toMatchObject({ wins: true, extra: 0, twoCard: false });
    expect(magda.result).toMatch(/^Put all artifact cards/);
    // Nur Länder zu holen gewinnt nicht, und nach den offiziellen Regeln ist das keine Zwei-Karten-Combo.
    const flags = (result: string) => packCombos([variant(['Sol Ring', 'Island'], [result])]).list[0][3];
    expect(flags('Put all lands from your library onto the battlefield tapped') & 2).toBe(0);
    expect(flags('Put all creature cards from your library onto the battlefield') & 3).toBe(2);
    expect(flags("Exile each opponent's library") & 2).toBe(2);
    // Viele Tokens ohne Haste gewinnen nicht sofort.
    expect(flags('Near-infinite creature tokens') & 2).toBe(0);
  });
  it('kennt auch Combos, die nur mit ihrem Commander gehen und selten gezählt werden', () => {
    const parts = ['Relic of Legends', 'Goblin Bombardment', 'Mountain'];
    expect(find(parts, ['Dargo, the Shipwrecker', 'Tymna the Weaver']).some((c) => c.wins && c.cards.includes('Dargo, the Shipwrecker'))).toBe(true);
    expect(find([...parts, 'Dargo, the Shipwrecker'], ['Krenko, Mob Boss']).some((c) => c.wins)).toBe(false);
  });
  it('sucht mit Tutoren zuerst die günstigere von zwei Combos', () => {
    const combo = (...cards: string[]) => ({ cards, extra: 0, mana: 0, twoCard: true, wins: true, result: 'Infinite damage' });
    const cheap = combo('Grizzly Bears', 'Shock'), dear = combo('Grizzly Bears', 'Colossal Dreadmaw');
    const main = [['Swamp', 40], ['Grizzly Bears', 20], ['Demonic Tutor', 7], ['Shock', 1], ['Colossal Dreadmaw', 1], ['Wastes', 30]].map(([n, qty]) => ({ card: card(n as string), qty: qty as number }));
    const wins = (combos: (typeof cheap)[]) => simulate({ name: 'x', commanders: [card('Jedit Ojanen')], main, combos }, 400).typical;
    expect(Math.abs(wins([dear, cheap]) - wins([cheap, dear]))).toBeLessThan(0.3);
    expect(wins([dear, cheap])).toBeLessThan(wins([dear]) - 1);
  });
});
