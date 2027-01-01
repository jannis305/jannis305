import { describe, expect, it } from 'vitest';
import { Results } from '../src/data/results';

function box(limit = Infinity) {
  const items = new Map<string, string>();
  return { items, getItem: (k: string) => items.get(k) ?? null, removeItem: (k: string) => void items.delete(k),
    setItem: (k: string, v: string) => { if (v.length > limit) throw new Error('voll'); items.set(k, v); } };
}
const open = (b: ReturnType<typeof box>, build = 'neu', most = 3) => new Results<number>('x', most, (v) => typeof v === 'number', build, () => b);

describe('gespeicherte Testpartien', () => {
  it('überstehen das Schließen der App', () => {
    const b = box(), a = open(b);
    a.set('deck', 7); a.flush();
    expect(open(b).get('deck')).toEqual({ value: 7, old: false });
  });
  it('bleiben nach einem Update stehen und gelten als alt, bis neu gerechnet ist', () => {
    const b = box(), a = open(b, 'alt');
    a.set('deck', 7); a.flush();
    const next = open(b);
    expect(next.get('deck')).toEqual({ value: 7, old: true });
    next.set('deck', 8);
    expect(next.get('deck')).toEqual({ value: 8, old: false });
  });
  it('behalten nur die neuesten', () => {
    const a = open(box());
    for (const [i, k] of ['a', 'b', 'c', 'a', 'd'].entries()) a.set(k, i);
    expect(['a', 'b', 'c', 'd'].map((k) => a.get(k)?.value)).toEqual([3, undefined, 2, 4]);
  });
  it('lassen Kaputtes weg', () => {
    const b = box();
    b.items.set('x', '[["gut","neu",1],["schlecht","neu","nein"],5,["kurz"]]');
    const a = open(b);
    expect([a.get('gut')?.value, a.get('schlecht'), a.get('kurz')]).toEqual([1, undefined, undefined]);
    b.items.set('x', '{kaputt');
    expect(open(b).get('gut')).toBeUndefined();
  });
  it('machen den Decks Platz, wenn der Speicher voll ist', () => {
    const b = box(20), a = open(b);
    a.set('a', 1); a.flush();
    expect(b.items.has('x')).toBe(true);
    a.set('bbbbbbbbbbbbbbbbbbbb', 2); a.flush();
    expect(b.items.has('x')).toBe(false);
    expect(a.get('a')?.value).toBe(1);
  });
  it('vergessen auf Wunsch einen Teil', () => {
    const a = open(box());
    a.set('pod:1', 1); a.set('2:x', 2); a.forget((k) => k.startsWith('pod:'));
    expect([a.get('pod:1'), a.get('2:x')?.value]).toEqual([undefined, 2]);
  });
});
