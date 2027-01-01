import { useState } from 'react';
import { IMPACT_GAMES, type Impact, type Impacts } from '../analysis/cardImpact';
import { WATCHED } from '../analysis/simulate';
import { SUGGEST_GAMES } from '../analysis/suggestCards';
import type { Known } from '../data/results';
import { CardNames, Playing } from './parts';

const OLD = 'This result is from before the last app update.';
/** Ein langer Test auf Knopfdruck. Ein gespeichertes Ergebnis steht sofort da. */
function useTest<T extends object>(known: Known<T> | undefined, run: () => Promise<T>) {
  const [state, setState] = useState<T | 'idle' | 'busy'>(known?.value ?? 'idle');
  const done = typeof state === 'object' ? state : null;
  const start = () => { setState('busy'); run().then(setState, () => setState('idle')); };
  return { state, done, old: Boolean(known?.old && done === known.value), start };
}

const spread = (items: Impact[]) => Math.max(...items.map((x) => Math.abs(x.turns)), 0.1);

/** Karten mit ihrer Wirkung in Turns, auf Wunsch mit einem Knopf dahinter. */
function ImpactList({ items, widest, weak, action, onAction }: { items: Impact[]; widest: number; weak?: boolean; action?: string; onAction?: (id: string) => void }) {
  return (
    <ul className={`impact ${weak ? 'weak' : ''}`}>{items.map((x) => (
      <li key={x.id} className={action ? 'acts' : undefined}>
        <span className="what"><CardNames names={[x.name]} /><small>{Math.abs(x.turns).toFixed(1)} turns {x.turns < 0 ? 'sooner' : 'later'}</small></span>
        <span className="meter" aria-hidden="true"><span style={{ width: `${(100 * Math.abs(x.turns)) / widest}%` }} /></span>
        {action && <button aria-label={`${action} ${x.name}`} onClick={() => onAction?.(x.id)}>{action}</button>}
      </li>
    ))}</ul>
  );
}

/** Zeigt, welche Karten früh gezogen am meisten und am wenigsten helfen. */
export function CardImpact({ known, onTest, onSwap }: { known?: Known<Impacts>; onTest: () => Promise<Impacts>; onSwap: (id: string) => void }) {
  const { state, done, old, start } = useTest(known, onTest);
  const widest = done ? spread([...done.best, ...done.weakest]) : 1;
  return (
    <section>
      <details>
        <summary><h2>Best and weakest cards</h2></summary>
        <p className="quiet">Plays {IMPACT_GAMES.toLocaleString('en-US')} more test games and checks how each card changes the win turn when it is among your first {WATCHED} cards.</p>
        {(!done || old) && <button disabled={state === 'busy'} onClick={start}>{state === 'busy' ? 'Playing test games…' : old ? 'Test again' : 'Test every card'}</button>}
        {old && <p className="quiet">{OLD}</p>}
        <div aria-live="polite">
          {done && (
            <>
              <h3>Speed up your deck the most</h3>
              {done.best.length ? <ImpactList items={done.best} widest={widest} /> : <p>No single card makes a clear difference.</p>}
              <h3>Help the least</h3>
              {done.weakest.length ? <ImpactList items={done.weakest} widest={widest} weak action="Swap" onAction={onSwap} /> : <p>No card is clearly weaker than the rest.</p>}
              <p className="quiet">Compared with an average card from this deck. “Help the least” leaves out removal, counterspells, board wipes, protection and stax, because the test games have no opposition. It also skips dredge cards and cards the app can't read.</p>
            </>
          )}
        </div>
      </details>
    </section>
  );
}

/** Sucht Karten, die das Deck schneller machen. */
export function CardsToTry({ known, onFind, onAdd }: { known?: Known<Impact[]>; onFind: () => Promise<Impact[]>; onAdd: (id: string) => void }) {
  const { state, done, old, start } = useTest(known, onFind);
  return (
    <section>
      <details>
        <summary><h2>Cards to try</h2></summary>
        <p className="quiet">Picks popular cards that fit your deck and plays {SUGGEST_GAMES.toLocaleString('en-US')} test games with them in place of random cards from your list. This can take half a minute.</p>
        {(state === 'idle' || old) && <button onClick={start}>{old ? 'Search again' : 'Find cards'}</button>}
        {old && <p className="quiet">{OLD}</p>}
        {state === 'busy' && <p className="quiet"><Playing>Playing test games…</Playing></p>}
        <div aria-live="polite">
          {done && (
            <>
              {done.length ? <ImpactList items={done} widest={spread(done)} action="Try" onAction={onAdd} /> : <p>No card clearly beats what is already in your deck.</p>}
              <p className="quiet">Shows how much sooner your deck wins when the card is among your first {WATCHED} cards. Game Changers are left out, so the bracket stays the same. Also left out are cards that win on their own, removal, counterspells and protection, because the test games have no opposition.</p>
            </>
          )}
        </div>
      </details>
    </section>
  );
}
