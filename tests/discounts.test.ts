import { describe, expect, it } from 'vitest';
import { card, events, run, without, type Entry } from './play';

describe('Karten mit Rabatt', () => {
  it('liest, wonach sich der Rabatt richtet', () => {
    expect(card('Embercleave').lighter).toBe('swing');
    expect(card('Excalibur, Sword of Eden').lighter).toBe('sum:historic');
    expect(card('Metalwork Colossus').lighter).toBe('sum:rocks');
    expect(card('Earthquake Dragon').lighter).toBe('sum:Dragon');
    expect(card('Scion of Draco').lighter).toBe('domain');
    expect(card('Thrumming Hivepool').lighter).toBe('Sliver');
    expect(card('Thought Monitor').lighter).toBe('Artifact');
  });
  it('liest feste Rabatte mit ihrer Bedingung', () => {
    expect(card('Bolt Bend').cut).toEqual([3, [4, 'best']]);
    expect(card('Octavia, Living Thesis').cut).toEqual([8, [8, 'spells']]);
    expect(card('Price of Fame').cut).toEqual([2]);
    // Hängt an etwas, das die App nicht verfolgt.
    expect(card("Grim Reaper's Sprint").cut).toBeUndefined();
  });
  it('spielt sie dadurch früher aus', () => {
    const list: Entry[] = [['Metalwork Colossus', 20], ['Mind Stone', 20], ['Thran Dynamo', 19], ['Wastes', 40]];
    const full: Entry[] = [[without('Metalwork Colossus', 'lighter'), 20], ...list.slice(1)];
    expect(run('Karn, Silver Golem', list).typical).toBeLessThan(run('Karn, Silver Golem', full).typical);
  });
});

describe('Kopierzauber von der Hand', () => {
  it('kopiert einen lohnenden eigenen Zauber und verpufft nie allein', () => {
    expect(card('Reverberate').forks).toBe(1);
    expect(card('Dualcaster Mage').forks).toBe(1);
    expect(card('Mirrorpool').forks).toBeUndefined();
    const played = events(run('Talrand, Sky Summoner', [['Reverberate', 20], ['Divination', 30], ['Mountain', 25], ['Island', 24]]));
    expect(played).toContain('Copies Divination');
    expect(events(run('Talrand, Sky Summoner', [['Reverberate', 59], ['Mountain', 20], ['Island', 20]]))).not.toContain('Cast Reverberate');
  });
});

describe('Void Winnower und Commandeer', () => {
  it('sperrt gerade Manakosten und zählt das Stehlen als Counterspell', () => {
    expect(card('Void Winnower').lock).toMatchObject({ even: 1 });
    expect(card('Commandeer')).toMatchObject({ counter: 1.5, bars: 'Noncreature' });
  });
});
