import { useEffect, useRef, useState } from 'react';
import { HAND_GAMES, shuffled, thirdLand, verdict, type Verdict } from '../analysis/opening';
import type { Card, Deck } from '../types';
import { CardNames, Cost, Playing } from './parts';

const SAYS: Record<Verdict, string> = { keep: 'Keep', close: 'Close call', mulligan: 'Mulligan' };
/** Länder zuerst, dann nach Kosten, wie man eine Hand sortiert. */
const sorted = (hand: Card[]) => [...hand].sort((a, b) => Number(b.land) - Number(a.land) || a.mv - b.mv || a.name.localeCompare(b.name));
const Row = ({ card, turn }: { card: Card; turn?: number }) => (
  <li><span><CardNames names={[card.name]} label={card.name.split(' // ')[0]} />{turn && <small>Turn {turn}</small>}</span><Cost card={card} /></li>
);

/** Zieht Starthände und vergleicht sie in Testpartien mit einer neuen Hand. */
export function OpeningHand({ deck, onTest }: { deck: Deck; onTest: (hand?: string[]) => Promise<number> }) {
  const [cards, setCards] = useState<Card[]>([]);
  const [drawn, setDrawn] = useState(0);
  const [turns, setTurns] = useState<[hand: number, fresh: number] | null>(null);
  const fresh = useRef<Promise<number> | null>(null), latest = useRef(0);
  useEffect(() => () => { latest.current = -1; }, []);

  const deal = async () => {
    const all = shuffled(deck), now = ++latest.current;
    setCards(all); setDrawn(0); setTurns(null);
    const both = await Promise.all([onTest(all.slice(0, 7).map((c) => c.id)), (fresh.current ??= onTest())]);
    if (latest.current === now) setTurns(both);
  };
  const says = turns && verdict(...turns), gap = turns ? Math.abs(turns[0] - turns[1]).toFixed(1) : '';
  const third = cards.length ? thirdLand(cards) : 1;
  return (
    <section>
      <details>
        <summary><h2>Opening hands</h2></summary>
        <p className="quiet">Draw seven cards and decide: keep or mulligan? The app plays {HAND_GAMES} test games with that hand and {HAND_GAMES} with a new one.</p>
        {cards.length > 0 && (
          <>
            <ul className="hand">{sorted(cards.slice(0, 7)).map((c, i) => <Row key={i} card={c} />)}</ul>
            {third < 1 && <p>Third land by Turn 3: <strong>{Math.round(third * 100)}%</strong></p>}
            <div aria-live="polite">
              {says ? (
                <p><strong className={`says ${says}`}>{SAYS[says]}.</strong> {says === 'close' ? 'On average, this hand wins about as fast as a new one.' : `On average, this hand wins ${gap} turns ${says === 'keep' ? 'sooner' : 'later'} than a new one.`}</p>
              ) : <p className="quiet"><Playing>Playing test games…</Playing></p>}
            </div>
            {drawn > 0 && <><h3>Your next draws</h3><ul className="hand">{cards.slice(7, 7 + drawn).map((c, i) => <Row key={i} card={c} turn={i + 1} />)}</ul></>}
          </>
        )}
        <div className="row">
          <button onClick={() => void deal()}>{cards.length ? 'New hand' : 'Draw seven cards'}</button>
          {cards.length > 7 + drawn && <button onClick={() => setDrawn(drawn + 1)}>Draw a card</button>}
        </div>
        {cards.length > 0 && <p className="quiet">The test games have no opposition, so removal, counterspells and protection in your hand count for little. The new hand stands for your free mulligan.</p>}
      </details>
    </section>
  );
}
