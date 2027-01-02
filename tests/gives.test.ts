import { describe, expect, it } from 'vitest';
import { card, events, run, type Entry } from './play';

describe('Karten aus der Bibliothek direkt ins Spiel', () => {
  it('liest, was gefunden wird und wohin der Rest geht', () => {
    const now = (n: string) => card(n).now?.peek;
    expect(now('Collected Company')).toEqual([6, 'Creature', 3, 2]);
    expect(now('Cavalier of Thorns')).toEqual([5, 'Land', 99, 1, 2]);
    // So viele Karten, wie Gishath Schaden macht.
    expect(card("Gishath, Sun's Avatar").trig![0]).toMatchObject({ on: 'turn', peek: [0, 'Dinosaur+Creature', 99, 9] });
    expect(card('Lurking Predators').trig![0]).toMatchObject({ rivals: 3, peek: [1, 'Creature', 99, 1] });
    // Land ins Spiel, sonst auf die Hand.
    expect(card('Coiling Oracle').now!.peek).toMatchObject([1, 'Land', 99, 1, 1]);
  });
  it('gibt Aang keine zusätzliche Handkarte', () => {
    const aang = card('Aang, at the Crossroads');
    expect(aang.earns).toBe(1);
    expect(aang.dig).toBeDefined();
    // Die Rückseite gilt erst, wenn eine andere Kreatur das Spielfeld verlassen hat.
    expect(aang.shift).toBe(0);
    expect(aang.trig!.every((t) => t.back)).toBe(true);
    const list: Entry[] = [['Forest', 40], ['Grizzly Bears', 59]];
    const log = events(run(aang, list, 60));
    expect(log).toContain('puts Grizzly Bears onto the battlefield');
    expect(log).not.toContain('turns into');
  });
  it('wartet bei Atla Palani auf ein Ei, das stirbt', () => {
    expect(card('Atla Palani, Nest Tender').trig![0]).toMatchObject({ min: [1, 'Egg'], peek: [-1, 'Creature', 99, 1] });
  });
  it('spielt Esika als The Prismatic Bridge', () => {
    const bridge = card('Esika, God of the Tree');
    expect(bridge).toMatchObject({ mv: 5, pips: 'WUBRG', cmd: 1 });
    expect(bridge.trig![0]).toMatchObject({ on: 'turn', peek: [-1, 'Creature|Planeswalker', 99, 1] });
    expect(bridge.power).toBeUndefined();
  });
});

describe('Wann eine Karte wirklich auf die Hand kommt', () => {
  it('erst beim Sterben oder gegen ein Opfer', () => {
    expect(card('Solemn Simulacrum')).toMatchObject({ earns: 1, last: { cards: 1 } });
    expect(card('Mind Stone')).toMatchObject({ earns: 1, cash: [1, 1, 0] });
    expect(card("Commander's Sphere").cash).toEqual([0, 1, 0]);
  });
  it('beim Ausspielen und jede Runde wie bisher', () => {
    for (const n of ['Wall of Omens', 'Howling Mine', 'Snake Umbra', 'Underworld Connections', 'Rocco, Street Chef', 'Cut a Deal']) expect(card(n).earns, n).toBeUndefined();
    expect(card('Horn of Greed').trig![0]).toMatchObject({ on: 'land', cards: 1 });
  });
  it('nicht, wenn der Gegner zieht', () => {
    expect(card('Kefka, Court Mage').trig![0]).toMatchObject({ strip: 1, cards: 2, toss: 1 });
    expect(card('Kefka, Court Mage').trig![1]).toMatchObject({ on: 'ping', back: 1 });
    expect(card('Barbed Shocker').trig![0].cards).toBeUndefined();
  });
  it('bei Cycling für seine Kosten', () => {
    expect(card('Migration Path')).toMatchObject({ cycle: [2, ''], earns: 1 });
    expect(card('Timeless Dragon').cycle).toEqual([2, 'Land']);
  });
  it('bei Räumen erst mit der zweiten Tür', () => {
    expect(card('Meat Locker // Drowned Diner').cash).toEqual([5, 2, 1]);
    expect(card('Roaring Furnace // Steaming Sauna')).toMatchObject({ shift: 5, trig: [{ cards: 1, back: 1 }] });
  });
});

describe('Was eine Karte außer Mana kostet', () => {
  it('liest Zusatzkosten, Bedingungen und Upkeep', () => {
    expect(card('Village Rites').offer).toBe('Creature');
    expect(card('Deadly Dispute').offer).toBe('Artifact|Creature');
    expect(card('Chrome Mox').stake).toBe('Spell');
    expect(card('Mox Diamond').stake).toBe('Land');
    expect(card('Mox Opal').ready).toEqual([3, 'Artifact']);
    expect(card('Mox Amber').ready).toEqual([1, 'Legend']);
    expect(card('Mystic Remora').ages).toBe(1);
    expect(card('Mana Drain').ramp).toBeUndefined();
    expect(card('Idol of Oblivion').trig![0].min).toEqual([1, 'made']);
  });
  it('legt Karten zurück auf die Bibliothek', () => {
    expect(card('Brainstorm').stow).toBe(2);
    expect(card('Vampiric Tutor').atop).toBe(1);
    expect(card('Demonic Tutor').atop).toBeUndefined();
  });
  it('holt Karten aus dem Graveyard statt aus der Bibliothek', () => {
    expect(card('Eternal Witness').now).toMatchObject({ recall: '', cards: 1 });
    expect(card('Archaeomancer').now).toMatchObject({ recall: 'Instant|Sorcery' });
    expect(card('Cultivate').now).toMatchObject({ plow: 1 });
    expect(card("Rishkar's Expertise").now).toMatchObject({ cards: 1, by: 'best', gift: 5 });
    expect(card('Natural Order').hunt).toEqual(['~G+Creature', 99, 0, 1, 1]);
  });
  it('spielt Village Rites nur mit einer Kreatur', () => {
    const early = run('Yargle, Glutton of Urborg', [['Swamp', 40], ['Village Rites', 59]], 20).example.filter((t) => t.turn < 4).flatMap((t) => t.events).join('\n');
    expect(early).not.toContain('Village Rites');
  });
});
