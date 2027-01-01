import { useEffect, useMemo, useState } from 'react';
import { printedLike } from '../data/printed';
import { findNames } from '../import/findNames';
import type { CardIndex } from '../import/resolve';
import type { Card } from '../types';

/** Ab so vielen Buchstaben sucht die App auch nach Namen in anderen Sprachen. */
const ENOUGH = 4;
const NONE: never[] = [];

/** Karten zum getippten Namen. Kennt die App ihn nicht, sucht sie bei Scryfall nach Karten, auf denen er in einer anderen Sprache steht. */
export function NamePicks({ query, index, allow, none = 'No match. Check the spelling.', more = NONE, onPick }: {
  query: string; index: CardIndex; allow: (c: Card) => boolean; none?: string;
  /** Weitere Treffer, die keine Karten sind. */
  more?: { key: string; label: string; note: string; pick: () => void }[]; onPick: (c: Card) => void;
}) {
  const q = query.trim();
  const found = useMemo(() => findNames(q, index, allow), [q, index, allow]);
  const [other, setOther] = useState<{ q: string; hits: { card: Card; printed: string }[] | null } | null>(null);
  const ask = !found.length && !more.length && q.length >= ENOUGH;
  useEffect(() => {
    if (!ask) return;
    let live = true;
    const timer = setTimeout(() => {
      printedLike(q).then((list) => list.flatMap(({ name, printed }) => { const card = index.find(name); return card && allow(card) ? [{ card, printed }] : []; }).slice(0, 6), () => null)
        .then((hits) => { if (live) setOther({ q, hits }); });
    }, 500);
    return () => { live = false; clearTimeout(timer); };
  }, [ask, q, index, allow]);
  if (q.length < 2) return null;
  const now = ask && other?.q === q ? other : null;
  return (
    <div className="row picks" role="group" aria-label="Matching cards">
      {found.map((c) => <button key={c.id} onClick={() => onPick(c)}>{c.name}</button>)}
      {now?.hits?.map(({ card, printed }) => <button key={card.id} className="two" onClick={() => onPick(card)}>{card.name}<small>{printed}</small></button>)}
      {more.map((m) => <button key={m.key} className="two" onClick={m.pick}>{m.label}<small>{m.note}</small></button>)}
      {!found.length && !more.length && !now?.hits?.length && <small role="status">{ask && !now ? 'Looking in other languages…' : now && !now.hits ? 'No match. Names in other languages need a connection.' : none}</small>}
    </div>
  );
}
