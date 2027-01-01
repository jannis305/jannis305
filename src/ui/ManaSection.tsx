import { useState } from 'react';
import type { Mana } from '../analysis/score';
import type { DeckCard } from '../types';
import { CardNames, Pips } from './parts';

const NAMES: Record<string, string> = { W: 'White', U: 'Blue', B: 'Black', R: 'Red', G: 'Green' };
const cards = (n: number) => `${n} ${n === 1 ? 'card' : 'cards'}`;

/** Manakurve zum Antippen und, ob die Farbquellen zum Bedarf passen. */
export function ManaSection({ mana, avgMv, list, stuck }: { mana: Mana; avgMv: number; list: DeckCard[]; stuck: Record<string, number> }) {
  const [picked, setPicked] = useState<number | null>(null);
  const top = Math.max(1, ...mana.curve);
  const label = (mv: number) => (mv === mana.curve.length - 1 ? `${mv}+` : String(mv));
  const names = picked === null ? [] : list.filter(({ card }) => !card.land && Math.min(card.mv, mana.curve.length - 1) === picked).map((d) => d.card.name);
  return (
    <section>
      <h2>Mana</h2>
      <p className="readout" aria-live="polite">{picked === null ? `Average mana value ${avgMv.toFixed(2)}` : `Mana value ${label(picked)}: ${cards(mana.curve[picked])}`}</p>
      <div className="columns curve" role="group" aria-label="Mana curve without lands">
        {mana.curve.map((n, mv) => (
          <button key={mv} aria-label={`Mana value ${label(mv)}: ${cards(n)}`} aria-pressed={picked === mv} onClick={() => setPicked(picked === mv ? null : mv)}>
            <span className="plot">{n > 0 && <small>{n}</small>}<span style={{ height: `${(n / top) * 84}%` }} /></span>
            <span className="cost">{label(mv)}</span>
          </button>
        ))}
      </div>
      <p className="quiet">{names.length ? <CardNames names={names} /> : 'Mana curve without lands. Tap a column for its cards.'}</p>

      {mana.colors.length > 0 && (
        <ul className="sources">
          {mana.colors.map((c) => {
            const short = Math.ceil(c.need - c.have);
            return (
              <li key={c.color}>
                <Pips colors={c.color} />
                <span><strong>{NAMES[c.color]}</strong> {Math.round(c.share * 100)}% of the color symbols, {c.lands} lands{c.others > 0 && ` and ${c.others} other ${c.others === 1 ? 'source' : 'sources'}`}</span>
                <small className={short >= 3 ? 'hint' : ''}>{short >= 1 ? `About ${short} more ${short === 1 ? 'land' : 'lands'} for this color would be ideal` : 'Enough sources'}{mana.colors.length > 1 && `. Missing on Turn 4 in ${Math.round((stuck[c.color] ?? 0) * 100)}% of test games`}</small>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
