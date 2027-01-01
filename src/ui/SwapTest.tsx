import { useEffect, useMemo, useRef, useState } from 'react';
import type { Card } from '../types';
import type { Analysis } from '../analysis/score';
import { compareLists } from '../analysis/compareLists';
import type { DeckView } from '../data/useAnalyses';
import type { CardIndex } from '../import/resolve';
import { findCards, swapInText, type CardSwap } from '../import/swapInText';
import { identity } from './magic';
import { Playing } from './parts';

const MAX_SWAPS = 15;

/** Probiert Karten aus, ohne das Deck zu ändern. */
export function SwapTest({ view, index, wish, onTry, onSave }: {
  /** Karte, die von außen zum Tauschen vorgeschlagen wird. */
  wish: { id: string } | null;
  view: DeckView; index: CardIndex; onTry: (text: string) => Promise<Analysis>; onSave: (text: string) => void;
}) {
  const { saved, resolved, analysis } = view;
  const [swaps, setSwaps] = useState<CardSwap[]>([]);
  const [out, setOut] = useState('');
  const [query, setQuery] = useState('');
  const box = useRef<HTMLDetailsElement>(null), search = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!wish || !box.current) return;
    setOut(wish.id); setQuery('');
    box.current.open = true;
    box.current.scrollIntoView({ block: 'start' });
    requestAnimationFrame(() => search.current?.focus({ preventScroll: true }));
  }, [wish]);
  const [result, setResult] = useState<{ text: string; analysis: Analysis } | null>(null);

  const text = useMemo(() => swaps.reduce((t, s) => swapInText(t, s, index) ?? t, saved.text), [saved.text, swaps, index]);
  useEffect(() => {
    if (!swaps.length) return;
    let live = true;
    void onTry(text).then((a) => { if (live) setResult({ text, analysis: a }); });
    return () => { live = false; };
    // onTry ist bei jedem Rendern neu, neu gerechnet wird nur bei anderer Liste.
  }, [text, analysis]);

  const mine = resolved.cards.filter((c) => !resolved.commanders.includes(c.card));
  const left = mine.filter((c) => c.qty > swaps.filter((s) => s.out === c.card).length)
    .map((c) => c.card).sort((a, b) => a.name.localeCompare(b.name));
  const colors = resolved.commanders.length ? identity(resolved.commanders) : 'WUBRG';
  const isBasic = (c: Card) => /^Basic /.test(c.type);
  const taken = new Set([...resolved.cards.map((c) => c.card), ...resolved.commanders, ...swaps.map((s) => s.in)].filter((c) => !isBasic(c)).map((c) => c.id));
  const found = useMemo(() => findCards(query, colors, index, taken), [query, colors, index, swaps, resolved]);
  const outCard = left.find((c) => c.id === out);
  const add = (card: Card) => { if (!outCard) return; setSwaps([...swaps, { out: outCard, in: card }]); setOut(''); setQuery(''); };

  const fresh = result?.text === text ? result.analysis : null;
  const diff = analysis && fresh ? compareLists(analysis, fresh) : null;
  const unread = fresh ? swaps.map((s) => s.in.name).filter((n) => fresh.unread.includes(n)) : [];
  return (
    <section>
      <details className="swaptest" ref={box}>
        <summary><h2>Try card swaps</h2></summary>
        <p className="quiet">See what a change does before you make it. Your saved list stays the same until you tap “Save to deck”.</p>
        {swaps.length > 0 && (
          <ul className="plain swaps">{swaps.map((s, i) => (
            <li key={`${s.out.id}${i}`}><span><strong>{s.in.name}</strong> <small>instead of {s.out.name}</small></span>
              <button className="link" aria-label={`Undo ${s.in.name}`} onClick={() => setSwaps(swaps.filter((_, k) => k !== i))}>Undo</button></li>
          ))}</ul>
        )}
        {swaps.length > 0 && (diff ? (
          <div className="outcome" aria-live="polite">
            <table>
              <thead><tr><td /><th scope="col">Now</th><th scope="col">With swap</th></tr></thead>
              <tbody>{diff.changes.map((c) => (
                <tr key={c.label}><th scope="row">{c.label}</th><td>{c.from}</td><td className={c.better === null ? '' : c.better ? 'up' : 'down'}>{c.to}</td></tr>
              ))}</tbody>
            </table>
            {!diff.clear && <p>No clear difference. Changes this small can be chance.</p>}
            {diff.gained.length > 0 && <p>New {diff.gained.length === 1 ? 'combo' : 'combos'}: {diff.gained.slice(0, 3).join(', ')}{diff.gained.length > 3 && ` and ${diff.gained.length - 3} more`}</p>}
            {diff.lost.length > 0 && <p>No longer possible: {diff.lost.slice(0, 3).join(', ')}{diff.lost.length > 3 && ` and ${diff.lost.length - 3} more`}</p>}
            {unread.length > 0 && <p>The app can't read {unread.join(', ')}, so {unread.length === 1 ? 'it is' : 'they are'} probably better than shown here.</p>}
            <div className="row">
              <button className="primary" onClick={() => { onSave(text); setSwaps([]); setResult(null); }}>Save to deck</button>
              <button onClick={() => setSwaps([])}>Discard</button>
            </div>
          </div>
        ) : <p className="quiet"><Playing>Playtesting the new list…</Playing></p>)}
        {swaps.length < MAX_SWAPS && (
          <>
            <label className="field"><span>Take out</span>
              <select value={outCard ? out : ''} onChange={(e) => setOut(e.target.value)}>
                <option value="">Choose a card</option>
                {left.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
            <label className="field"><span>Put in</span>
              <input ref={search} value={query} disabled={!outCard} autoComplete="off" spellCheck={false} placeholder={outCard ? 'Card name' : 'First choose a card to take out'} onChange={(e) => setQuery(e.target.value)} />
            </label>
            {outCard && query.trim().length > 1 && (
              <div className="row picks" role="group" aria-label="Matching cards">
                {found.map((c) => <button key={c.id} onClick={() => add(c)}>{c.name}</button>)}
                {!found.length && <small>No other card in your deck's colors matches.</small>}
              </div>
            )}
          </>
        )}
      </details>
    </section>
  );
}
