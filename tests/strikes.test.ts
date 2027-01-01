import { describe, expect, it } from 'vitest';
import { hitsCreatures, readKill, readTheft } from '../src/analysis/strikes';
import { card } from './play';

describe('Wann Removal von Permanents wirkt', () => {
  const read = (text: string, name = 'Test Card', type = 'Creature — Human') => readKill(text, name, type);
  it('beim Eintreten sofort, auch mit Kurzname', () => {
    expect(read('When this creature enters, destroy target creature an opponent controls.')).toBeUndefined();
    expect(read('Vigilance\nWhen Loran enters, destroy up to one target artifact or enchantment.\n{T}: You and target opponent each draw a card.', 'Loran of the Third Path', 'Legendary Creature — Human')).toBeUndefined();
  });
  it('beim Angriff, zu Beginn eines Zuges und getappt jeden Zug, mit Manakosten', () => {
    expect(read('Flying\nWhenever this creature attacks, it deals 4 damage to any target.')).toEqual([1, 0, 0]);
    expect(read('Whenever this creature enters or attacks, it deals 3 damage to target creature.')).toEqual([4, 0, 0]);
    expect(read('{2}{R}, {T}: This creature fights another target creature.')).toEqual([1, 0, 3]);
  });
  it('gegen das eigene Opfer oder nur mit Auslöser', () => {
    expect(read('{1}, Sacrifice this creature: Destroy target artifact or enchantment.')).toEqual([3, 0, 1]);
    expect(read('Whenever another creature you control enters, this creature deals damage equal to that creature\'s power to any target.')).toEqual([2, 0, 0]);
    expect(read('When this creature dies, it deals 3 damage to any target.')).toEqual([5, 0, 0]);
    expect(read('Whenever one or more -1/-1 counters are put on a creature, draw a card.')).toEqual([5, 0, 0]);
  });
  it('erkennt, wenn die Gegner selbst wählen', () => {
    expect(read('When this creature enters, each player sacrifices a nontoken creature of their choice.')).toEqual([0, 4, 0]);
    expect(read('Annihilator 2 (Whenever this creature attacks, defending player sacrifices two permanents.)')).toEqual([1, 2, 0]);
    expect(read('Each opponent sacrifices a creature or planeswalker with the greatest mana value among creatures they control.', 'Soul Shatter', 'Instant')).toEqual([0, 3, 0]);
    // Wer auch etwas anderes wählen darf, opfert nicht.
    expect(read('Each opponent loses 3 life unless that player sacrifices a nonland permanent or discards a card.', 'Torment', 'Sorcery')).toEqual([5, 0, 0]);
    expect(read('At the beginning of your end step, you may sacrifice a creature. If you do, each opponent may sacrifice a permanent of their choice.')).toEqual([5, 0, 0]);
  });
  it('nimmt bei Planeswalkern die günstigste Fähigkeit, die etwas trifft', () => {
    expect(read('+1: Draw a card.\n\u22123: Destroy target creature.\n\u22128: You get an emblem with "Destroy target permanent."', 'Walker', 'Legendary Planeswalker')).toEqual([6, 0, -3]);
    expect(readTheft('+1: Each player discards a card.\n\u22122: Target player sacrifices a creature.', 'Walker', 'Legendary Planeswalker')).toEqual([6, 2, -2]);
  });
  it('liest dauerhaften Diebstahl, geliehene Kreaturen nicht', () => {
    expect(readTheft('When this creature enters, gain control of target permanent.', 'Agent', 'Creature')).toEqual([0, 0, 0]);
    expect(readTheft('Gain control of target creature until end of turn. Untap that creature.', 'Threaten', 'Sorcery')).toBeUndefined();
  });
  it('trifft mit Artefakt-Removal keine Kreaturen', () => {
    expect(hitsCreatures('{1}, Sacrifice this creature: Destroy target artifact or enchantment.')).toBe(false);
    expect(hitsCreatures('Whenever a creature you control enters, you may destroy target artifact or enchantment.')).toBe(false);
    expect(hitsCreatures('Destroy target nonland permanent.')).toBe(true);
    expect([card('Haywire Mite').spares, card('Teferi, Time Raveler').spares, card('Brazen Borrower').spares]).toEqual([1, undefined, undefined]);
  });
  it('steht so in den Kartendaten', () => {
    expect(card('Aetherflux Reservoir').removal).toBeUndefined();
    expect(card('Goblin Bombardment').kill).toEqual([2, 0, 0]);
    expect(card('Ravenous Chupacabra').kill).toBeUndefined();
    expect(card('Brazen Borrower').kill).toBeUndefined();
  });
});
