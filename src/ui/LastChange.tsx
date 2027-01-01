import { useEffect, useState } from 'react';
import type { Analysis } from '../analysis/score';
import { cardChanges } from '../analysis/compareLists';
import type { Resolved } from '../import/resolve';
import { Outcome } from './Outcome';
import { CardNames, Playing, signed } from './parts';

const SHOWN = 12;

function Names({ title, list }: { title: string; list: string[] }) {
  return list.length === 0 ? null : <p>{title}: <CardNames names={list.slice(0, SHOWN)} />{list.length > SHOWN && `and ${list.length - SHOWN} more`}</p>;
}

/** Was die letzte Änderung der Liste gebracht hat. */
export function LastChange({ old, now, analysis, onTry, onRestore }: {
  old: Resolved; now: Resolved; analysis: Analysis; onTry: () => Promise<Analysis>; onRestore: () => void;
}) {
  const [before, setBefore] = useState<Analysis | null>(null);
  useEffect(() => {
    let live = true;
    void onTry().then((a) => { if (live) setBefore(a); });
    return () => { live = false; };
    // Die Seite vergibt je Liste, Pod-Größe und Gewichten einen eigenen Schlüssel.
  }, []);
  const { added, removed } = cardChanges(old, now);
  if (!added.length && !removed.length) return null;
  const gap = before && analysis.raw - before.raw;
  return (
    <section>
      <details>
        <summary><h2>Last change{gap !== null && <small>{gap === 0 ? 'same score' : `${signed(gap)} ${Math.abs(gap) === 1 ? 'point' : 'points'}`}</small>}</h2></summary>
        <Names title="In" list={added} />
        <Names title="Out" list={removed} />
        <div className="outcome" aria-live="polite">
          {before ? <Outcome from={before} to={analysis} titles={['Before', 'Now']} /> : <p className="quiet"><Playing>Playtesting the old list…</Playing></p>}
          <div className="row"><button onClick={onRestore}>Restore old list</button></div>
        </div>
      </details>
    </section>
  );
}
