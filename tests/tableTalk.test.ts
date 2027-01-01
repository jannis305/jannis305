import { describe, expect, it } from 'vitest';
import { tableTalk, talkText } from '../src/analysis/tableTalk';
import { card, data } from './play';

const talk = (...names: string[]) => { const cards = names.map(card); return tableTalk(cards, data.combos.find(cards, [])); };
const labels = (...names: string[]) => talk(...names).map((t) => t.label);

describe('Vor der Partie', () => {
  it('nennt Combos mit zwei Karten zuerst und dann den Rest nicht mehr einzeln', () => {
    const t = talk("Thassa's Oracle", 'Demonic Consultation', 'Sol Ring');
    expect(t[0]).toMatchObject({ label: 'Wins with two cards', more: 0 });
    expect(t[0].groups[0].cards.sort()).toEqual(['Demonic Consultation', "Thassa's Oracle"]);
  });
  it('meldet Landzerstörung, Extra-Turns und Game Changer', () => {
    expect(labels('Armageddon', 'Time Warp', 'Rhystic Study', 'Llanowar Elves')).toEqual(['Destroys or locks lands', 'Extra turns', 'Game Changers']);
  });
  it('nennt Stax erst, wenn es mehr als eine leichte Karte ist', () => {
    expect(labels('Rule of Law', 'Drannith Magistrate')).toContain('Slows everyone down');
    expect(labels('Winter Orb')).toEqual(['Destroys or locks lands']);
    expect(labels('Thorn of Amethyst', 'Llanowar Elves').length).toBeLessThanOrEqual(1);
  });
  it('kürzt lange Listen und schweigt bei harmlosen Decks', () => {
    const many = talk('Rhystic Study', 'Smothering Tithe', 'Cyclonic Rift', 'Demonic Tutor', 'Vampiric Tutor', 'The One Ring').find((t) => t.label === 'Game Changers')!;
    expect([many.groups.length, many.more]).toEqual([4, 2]);
    expect(talk('Llanowar Elves', 'Cultivate')).toEqual([]);
    expect(talkText('Elves', 'Bracket 2', [])).toContain('No combos');
  });
});
