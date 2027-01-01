import type { SimResult } from '../analysis/simulate';

/** Ein Zug je Zeile, mit dem bisherigen Schaden als Balken. */
export function TestGame({ turns }: { turns: SimResult['example'] }) {
  return (
    <ol className="turns">
      {turns.map((t) => {
        const sum = t.events.map((e) => /^(\d+) of (\d+) damage so far$/.exec(e)).find(Boolean);
        const done = t.events.filter((e) => !/ damage so far$/.test(e));
        const how = t !== turns.at(-1) ? '' : t.events.some((e) => e.startsWith('Combo:')) ? 'Wins with the combo' : sum && sum[1] === sum[2] ? 'Wins with damage' : '';
        return (
          <li key={t.turn}>
            <span className={`turnmark ${how && 'won'}`} role="img" aria-label={`Turn ${t.turn}`}>{t.turn}</span>
            <div>
              {done.length ? <ul>{done.map((e, i) => <li key={i}>{e}</li>)}</ul> : <p className="quiet">Nothing</p>}
              {sum && <p className="dealt"><span className="meter" aria-hidden="true"><span style={{ width: `${(Number(sum[1]) / Number(sum[2])) * 100}%` }} /></span>{sum[1]} of {sum[2]} damage</p>}
              {how && <p><strong>{how}</strong></p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
