import { useState } from 'react';
import { cedhCheck, opening } from '../analysis/cedh';
import type { Analysis } from '../analysis/score';
import type { Resolved } from '../import/resolve';
import { CardNames } from './parts';
import { TournamentNotes } from './Tournaments';

const percent = (x: number) => (x > 0 && x < 0.01 ? '<1%' : `${Math.round(x * 100)}%`);
const FIT = { low: 'Less than the typical', fits: 'Typical:', high: 'More than the typical' };
const VERDICT = { yes: 'This is a cEDH deck', close: 'Almost a cEDH deck', no: 'Not a cEDH deck' };

/** Ist das cEDH? Sonst: was fehlt dafür? Darunter der Vergleich mit bekannten cEDH-Listen. */
export function Cedh({ analysis: a, resolved }: { analysis: Analysis; resolved: Resolved }) {
  const [open, setOpen] = useState(false);
  const c = a.cedh, { rows, turns } = cedhCheck(resolved.commanders, resolved.cards, a.sim.wonBy, a.counts.avgMv);
  const missing = c.missing.reduce((s, g) => s + g.names.length, 0);
  return (
    <section className="cedh">
      <h2>{VERDICT[c.level]}</h2>
      <p>It plays {c.have} of the {c.total} cards that most cEDH decks in its colors share, and {c.fast === c.fastTotal ? 'all' : `${c.fast} of the`} {c.fastTotal} fast mana cards found in almost every one of them.</p>
      {c.slow && <p>It has the cards, but it wins test games too slowly for cEDH.</p>}
      {c.short > 0 && <p><strong>It would take at least {c.short} more of the cards below.</strong></p>}
      {missing > 0 && (
        <details open={c.level === 'close' || undefined}>
          <summary>{c.level === 'yes' ? 'Common cards it skips' : 'What it still needs'} ({missing})</summary>
          {c.missing.map((g) => <div key={g.label} className="needs"><h3>{g.label}</h3><p><CardNames names={g.names} /></p></div>)}
          <p className="quiet">Most common cards first. Test them with “Try card swaps”.</p>
        </details>
      )}
      <details onToggle={(e) => { if (e.target === e.currentTarget) setOpen(e.currentTarget.open); }}>
        <summary>Compare with cEDH lists</summary>
        <p className="quiet">37 lists of well-known cEDH commanders. “Typical” is the middle half of them. This doesn't change the points. Tap a line for the cards.</p>
        <ul className="rows">
          {rows.map((r) => {
            const line = <><span><strong>{r.label}</strong><small>{FIT[r.fit]} {r.from}–{r.to}</small></span><b className={r.fit === 'fits' ? undefined : 'off'}>{r.value}</b></>;
            return <li key={r.key}>{r.cards.length > 0 ? <details><summary>{line}</summary><p><CardNames names={r.cards} /></p></details> : <p>{line}</p>}</li>;
          })}
        </ul>
        <h3>In your first seven cards</h3>
        <dl className="counts">{opening(resolved.cards).map((x) => <div key={x.label}><dt>{x.label}</dt><dd>{percent(x.chance)}</dd></div>)}</dl>
        <h3>Test games won by</h3>
        <table>
          <thead><tr><td />{turns.map((t) => <th key={t.turn} scope="col">Turn {t.turn}</th>)}</tr></thead>
          <tbody>
            <tr><th scope="row">This deck</th>{turns.map((t) => <td key={t.turn}><strong>{percent(t.share)}</strong></td>)}</tr>
            <tr><th scope="row">Typical cEDH</th>{turns.map((t) => <td key={t.turn}>{percent(t.typical)}</td>)}</tr>
          </tbody>
        </table>
        <TournamentNotes resolved={resolved} open={open} />
      </details>
    </section>
  );
}
