import { describe, expect, it } from 'vitest';
import { makeBackup, mergeBackup, readBackup } from '../src/data/backup';
import { change, cleanState, type SavedDeck, type State } from '../src/data/store';
import { DEFAULTS } from '../src/analysis/weights';

const deck = (id: string, playerId?: string): SavedDeck => ({ id, name: id, text: '1 Sol Ring', commanders: [], adjust: 0, note: '', ...(playerId ? { playerId } : {}) });
const game = (id: string, date = '2026-12-31') => ({ id, date, winner: 'a', turn: 8, seats: [{ deckId: 'a', deck: 'a', player: '' }, { deckId: 'b', deck: 'b', player: '' }] });
const full: State = {
  players: [{ id: 'p1', name: 'Player 1' }], decks: [deck('a', 'p1'), deck('b')], pod: ['a', 'b'], podSize: 5, art: false, games: [game('g1')],
  settings: { ...DEFAULTS, stax: 0.5 }, profiles: [{ name: 'Our pod', settings: DEFAULTS }],
};
const empty = cleanState({});

describe('Sicherung', () => {
  it('stellt auf einem neuen Handy alles wieder her', () => {
    expect(mergeBackup(empty, readBackup(makeBackup(full)))).toEqual({ state: full, decks: 2, games: 1 });
  });
  it('überschreibt nichts und verdoppelt nichts', () => {
    const now: State = { ...full, decks: [{ ...deck('a', 'p1'), name: 'Neuer Name' }], pod: ['a'], podSize: 4, settings: { ...DEFAULTS, stax: 2 }, games: [game('g0', '2027-01-02')] };
    const r = mergeBackup(now, full);
    expect(r).toMatchObject({ decks: 1, games: 1 });
    expect(r.state.decks.map((d) => d.name)).toEqual(['Neuer Name', 'b']);
    expect(r.state.games.map((g) => g.id)).toEqual(['g1', 'g0']);
    expect(r.state).toMatchObject({ pod: ['a'], podSize: 4, settings: { stax: 2 } });
    expect(mergeBackup(r.state, full)).toMatchObject({ decks: 0, games: 0 });
  });
  it('ordnet Decks dem gleichnamigen Spieler zu', () => {
    const now: State = { ...empty, players: [{ id: 'x', name: 'player 1' }] };
    const r = mergeBackup(now, full).state;
    expect(r.players).toEqual([{ id: 'x', name: 'player 1' }]);
    expect(r.decks[0].playerId).toBe('x');
  });
  it('lehnt fremde Dateien ab', () => {
    for (const t of ['', '[]', '{}', 'null', '{"decks":[]}']) expect(() => readBackup(t)).toThrow();
  });
});

describe('Gespeicherte Daten prüfen', () => {
  it('lässt gültige Daten unverändert', () => expect(cleanState(JSON.parse(JSON.stringify(full)))).toEqual(full));
  it('ergänzt alte Decks und wirft Kaputtes weg', () => {
    const x = cleanState({ decks: [{ id: 'a', name: 'A', text: 'x' }, { id: 'b' }, null, { id: 'c', name: 'C', text: 'y', playerId: 'weg', adjust: 99 }], pod: ['a', 'b'] });
    expect(x.decks).toEqual([{ id: 'a', name: 'A', text: 'x', commanders: [], adjust: 0, note: '' }, { id: 'c', name: 'C', text: 'y', commanders: [], adjust: 15, note: '' }]);
    expect(x.pod).toEqual(['a']);
  });
});

describe('Letzte Änderung', () => {
  const old = { ...deck('a'), commanders: ['Nethroi, Apex of Death'] };
  it('merkt sich nur die Liste vor der letzten Änderung', () => {
    const one = change(old, { text: '1 Mind Stone' });
    expect(one.before).toEqual({ text: '1 Sol Ring', commanders: ['Nethroi, Apex of Death'] });
    expect(change(one, { name: 'Neu', adjust: 3 }).before).toEqual(one.before);
    expect(change(one, { text: '1 Mind Stone\n' }).before).toEqual(one.before);
    expect(change(one, { text: '1 Arcane Signet' }).before?.text).toBe('1 Mind Stone');
    expect(change(one, one.before!)).toMatchObject({ text: '1 Sol Ring', before: { text: '1 Mind Stone' } });
  });
  it('bleibt beim Speichern erhalten und wirft Kaputtes weg', () => {
    const d = change(old, { text: '1 Mind Stone' });
    expect(cleanState({ decks: [d] }).decks).toEqual([d]);
    expect(cleanState({ decks: [{ ...d, before: { text: 5 } }] }).decks[0].before).toBeUndefined();
  });
});
