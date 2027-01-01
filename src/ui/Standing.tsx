import { BEST, TYPICAL } from '../analysis/weights';

/** Die Skala beginnt bei 20, darunter liegt kein Deck. */
const at = (x: number) => `${Math.max(0, Math.min(100, (x - 20) / 0.8))}%`;

/** Ordnet die Punktzahl ein: Wo liegen Precons, gewöhnliche Decks und cEDH? */
export function Standing({ points, tuned }: { points: number; tuned: boolean }) {
  return (
    <details className="standing">
      <summary>Where {points} points stand</summary>
      <ul>
        {TYPICAL.map(([name, from, to]) => (
          <li key={name}>
            <span>{name}</span>
            <span className="span" aria-hidden="true"><i style={{ left: at(from), right: `calc(100% - ${at(to)})` }} /><b style={{ left: at(points) }} /></span>
            <span>{from}–{to}</span>
          </li>
        ))}
      </ul>
      <p className="quiet">Each bar is the middle half of the decks tested for that group, the line is this deck. The best cEDH deck so far has {BEST}. No deck reaches 100, because it would have to be at the top in every category.{tuned && ' These groups were measured with the default settings, yours are different.'}</p>
    </details>
  );
}
