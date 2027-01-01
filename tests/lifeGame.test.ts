import { describe, expect, it } from 'vitest';
import { again, changeCasts, changeLife, changeOthers, changePoison, cleanLife, decide, hit, lost, newLife, pass, source, sourceName, spots, standing, toSeats, undo, type LifeGame, type NewSeat } from '../src/life/lifeGame';

const seat = (id: string, ...commanders: string[]): NewSeat => ({ id, deck: `Deck ${id}`, player: id.toUpperCase(), colors: 'UB', commanders: commanders.map((name) => ({ id: name, name })) });
const game = (first = 0) => newLife([seat('a', "Kraum, Ludevic's Opus", 'Tymna the Weaver'), seat('b', 'Breya, Etherium Shaper'), seat('c', 'Lathril, Blade of the Elves'), seat('d', 'Krenko, Mob Boss')], 40, first);
const by = (g: LifeGame, id: string) => g.seats.find((s) => s.id === id)!;
const out = (g: LifeGame, id: string) => lost(by(g, id), g.seats);

describe('Lebenspunkte-Zähler', () => {
  it('beginnt mit 40 Leben und zählt Leben', () => {
    const g = changeLife(changeLife(game(), 'b', -10, 0), 'b', 3, 1);
    expect(by(g, 'b').life).toBe(33);
    expect(by(g, 'a').life).toBe(40);
  });
  it('zählt Commander-Schaden je Partner und zieht Leben ab', () => {
    let g = hit(game(), 'b', source('a', 0), 20, 0);
    g = hit(g, 'b', source('a', 1), 15, 1);
    expect(by(g, 'b')).toMatchObject({ life: 5, damage: { 'a/0': 20, 'a/1': 15 } });
    // 35 Schaden von zwei Partnern reichen nicht, 21 von einem schon.
    expect(out(g, 'b')).toBeNull();
    expect(out(hit(g, 'b', source('a', 0), 1, 2), 'b')).toBe('21 damage from Kraum');
  });
  it('nennt bei Gästen den Platz statt des Commanders', () => {
    const mia = (...names: string[]) => newLife([{ ...seat('guest:1', ...names), deck: 'Mia', player: '' }, seat('b', 'Breya, Etherium Shaper')], 40, 0).seats[0];
    expect(sourceName(mia('Commander'), 0)).toBe('Mia');
    expect(sourceName(mia('First commander', 'Second commander'), 1)).toBe('Mia #2');
  });
  it('gibt beim Zurücknehmen von Commander-Schaden nur das Abgezogene zurück', () => {
    const g = hit(hit(game(), 'b', 'a/0', 3, 0), 'b', 'a/0', -10, 1);
    expect(by(g, 'b')).toMatchObject({ life: 40, damage: { 'a/0': 0 } });
  });
  it('kennt Gift, Aufgeben und trotzdem im Spiel bleiben', () => {
    expect(out(changePoison(game(), 'c', 9, 0), 'c')).toBeNull();
    expect(out(changePoison(game(), 'c', 10, 0), 'c')).toBe('10 poison');
    expect(out(decide(game(), 'c', 'out', 0), 'c')).toBe('Conceded');
    const dead = changeLife(game(), 'c', -40, 0);
    expect(out(dead, 'c')).toBe('No life left');
    expect(out(decide(dead, 'c', 'in', 1), 'c')).toBeNull();
  });
  it('zieht allen Gegnern Leben ab, aber niemandem, der schon ausgeschieden ist', () => {
    const g = changeOthers(changeLife(game(), 'd', -40, 0), 'a', -2, 1);
    expect(g.seats.map((s) => s.life)).toEqual([40, 38, 38, 0]);
  });
  it('zählt Commander-Zauber je Partner', () => {
    const g = changeCasts(changeCasts(game(), 'a', 1, 1, 0), 'a', 1, 1, 1);
    expect(by(g, 'a').casts).toEqual([0, 2]);
  });
  it('gibt den Zug weiter und überspringt Ausgeschiedene', () => {
    let g = pass(game(2), 0);
    expect([g.active, g.turn]).toEqual([3, 1]);
    g = pass(pass(g, 1), 2);
    expect([g.active, g.turn]).toEqual([1, 1]);
    g = pass(g, 3);
    expect([g.active, g.turn]).toEqual([2, 2]);
    // Scheidet der Startspieler aus, zählen die Turns trotzdem weiter.
    g = decide(g, 'c', 'out', 4);
    for (let i = 0; i < 3; i++) g = pass(g, 5 + i);
    expect([g.active, g.turn]).toEqual([1, 2]);
    g = pass(g, 9);
    expect([g.active, g.turn]).toEqual([3, 3]);
  });
  it('nimmt schnelles Tippen auf einmal zurück, Getrenntes einzeln', () => {
    let g = changeLife(changeLife(changeLife(game(), 'a', -1, 0), 'a', -1, 300), 'a', -1, 600);
    g = changeLife(g, 'a', -5, 9000);
    expect(by(undo(g), 'a').life).toBe(37);
    expect(by(undo(undo(g)), 'a').life).toBe(40);
    expect(undo(undo(undo(g))).past).toEqual([]);
  });
  it('erkennt den letzten Spieler und übergibt die Plätze an die Partienliste', () => {
    const g = ['b', 'c', 'd'].reduce((x, id, i) => decide(x, id, 'out', i), game());
    expect(standing(g).map((s) => s.id)).toEqual(['a']);
    expect(toSeats(g)[1]).toEqual({ deckId: 'b', deck: 'Deck b', player: 'B' });
  });
  it('startet mit denselben Plätzen neu', () => {
    const g = again(hit(changeCasts(game(), 'a', 0, 1, 0), 'a', 'b/0', 7, 1), 3);
    expect(g.seats[0]).toEqual(game().seats[0]);
    expect([g.active, g.first, g.turn, g.past.length]).toEqual([3, 3, 1, 0]);
  });
  it('setzt alle im Uhrzeigersinn um das Handy', () => {
    for (const wide of [false, true]) for (let n = 2; n <= 6; n++) {
      const s = spots(n, wide);
      expect(s).toHaveLength(n);
      expect(new Set(s.map((x) => `${x.row} ${x.column}`)).size).toBe(n);
    }
    expect(spots(4, false).map((x) => [x.row, x.column, x.angle])).toEqual([['2', '1', 90], ['1', '1', 90], ['1', '2', -90], ['2', '2', -90]]);
    expect(spots(4, true).map((x) => [x.row, x.column, x.angle])).toEqual([['1', '1', 180], ['1', '2', 180], ['2', '2', 0], ['2', '1', 0]]);
  });
  it('liest eine gespeicherte Partie und weist Kaputtes ab', () => {
    const g = hit(game(), 'b', 'a/1', 4, 0);
    const back = cleanLife(JSON.parse(JSON.stringify({ ...g, past: undefined, last: undefined })))!;
    expect(back.seats).toEqual(g.seats);
    expect(cleanLife(null)).toBeNull();
    expect(cleanLife({ seats: [g.seats[0]] })).toBeNull();
    expect(cleanLife({ seats: [g.seats[0], g.seats[0]] })).toBeNull();
    expect(cleanLife({ seats: [g.seats[0], { id: 'x' }] })).toBeNull();
    expect(cleanLife({ ...g, active: 99, turn: 'x' })).toMatchObject({ active: 3, turn: 1 });
  });
});
