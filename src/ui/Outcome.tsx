import type { Analysis } from '../analysis/score';
import { compareLists } from '../analysis/compareLists';

const some = (x: string[]) => `${x.slice(0, 3).join(', ')}${x.length > 3 ? ` and ${x.length - 3} more` : ''}`;

/** Zwei Bewertungen desselben Decks nebeneinander. */
export function Outcome({ from, to, titles }: { from: Analysis; to: Analysis; titles: [string, string] }) {
  const diff = compareLists(from, to);
  return (
    <>
      <table>
        <thead><tr><td />{titles.map((t) => <th key={t} scope="col">{t}</th>)}</tr></thead>
        <tbody>{diff.changes.map((c) => (
          <tr key={c.label}><th scope="row">{c.label}</th><td>{c.from}</td><td className={c.better === null ? '' : c.better ? 'up' : 'down'}>{c.to}</td></tr>
        ))}</tbody>
      </table>
      {!diff.clear && <p>No clear difference. Changes this small can be chance.</p>}
      {diff.gained.length > 0 && <p>New {diff.gained.length === 1 ? 'combo' : 'combos'}: {some(diff.gained)}</p>}
      {diff.lost.length > 0 && <p>No longer possible: {some(diff.lost)}</p>}
    </>
  );
}
