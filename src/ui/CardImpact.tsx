import { useState } from 'react';
import { IMPACT_GAMES, type Impact, type Impacts } from '../analysis/cardImpact';
import { WATCHED } from '../analysis/simulate';
import { CardNames } from './parts';

/** Zeigt, welche Karten früh gezogen am meisten und am wenigsten helfen. */
export function CardImpact({ onTest, onSwap }: { onTest: () => Promise<Impacts>; onSwap: (id: string) => void }) {
  const [state, setState] = useState<Impacts | 'idle' | 'busy'>('idle');
  const test = async () => { setState('busy'); setState(await onTest()); };
  const done = typeof state === 'object' ? state : null;
  const widest = done ? Math.max(...[...done.best, ...done.weakest].map((x) => Math.abs(x.turns)), 0.1) : 1;
  const list = (items: Impact[], swap: boolean) => (
    <ul className={`impact ${swap ? 'weak' : ''}`}>{items.map((x) => (
      <li key={x.id}>
        <span className="what"><CardNames names={[x.name]} /><small>{Math.abs(x.turns).toFixed(1)} turns {x.turns < 0 ? 'sooner' : 'later'}</small></span>
        <span className="meter" aria-hidden="true"><span style={{ width: `${(100 * Math.abs(x.turns)) / widest}%` }} /></span>
        {swap && <button aria-label={`Swap ${x.name}`} onClick={() => onSwap(x.id)}>Swap</button>}
      </li>
    ))}</ul>
  );
  return (
    <section>
      <details>
        <summary><h2>Best and weakest cards</h2></summary>
        <p className="quiet">Plays {IMPACT_GAMES.toLocaleString('en-US')} more test games and checks how each card changes the win turn when it is among your first {WATCHED} cards.</p>
        {!done && <button disabled={state === 'busy'} onClick={() => void test()}>{state === 'busy' ? 'Playing test games…' : 'Test every card'}</button>}
        <div aria-live="polite">
          {done && (
            <>
              <h3>Speed up your deck the most</h3>
              {done.best.length ? list(done.best, false) : <p>No single card makes a clear difference.</p>}
              <h3>Help the least</h3>
              {done.weakest.length ? list(done.weakest, true) : <p>No card is clearly weaker than the rest.</p>}
              <p className="quiet">Compared with an average card from this deck. “Help the least” leaves out removal, counterspells, board wipes, protection and stax, because the test games have no opposition. It also skips dredge cards and cards the app can't read.</p>
            </>
          )}
        </div>
      </details>
    </section>
  );
}
