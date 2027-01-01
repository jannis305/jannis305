import type { DeckCard } from '../types';
import type { Resolved } from '../import/resolve';
import { byType, typeLabel } from '../data/manaCost';
import { deckText } from '../import/deckText';
import { CardNames, CopyButton, Cost } from './parts';

/** Die ganze Liste nach Kartentypen, mit Manakosten. */
export function CardList({ resolved, title = 'Decklist' }: { resolved: Resolved; title?: string }) {
  const { commanders, cards } = resolved;
  const rest = cards.filter((x) => !commanders.includes(x.card));
  const row = ({ card, qty }: DeckCard) => (
    <li key={card.id}><span className="qty">{qty}</span><span><CardNames names={[card.name]} label={card.name.split(' // ')[0]} /></span><Cost card={card} /></li>
  );
  return (
    <section>
      <details>
        <summary><h2>{title}</h2></summary>
        <CopyButton label="Copy decklist" text={deckText(resolved)} />
        <div className="decklist">
          {commanders.length > 0 && <div><h3><i className="sym sym-bracket" aria-hidden="true" />{commanders.length > 1 ? 'Commanders' : 'Commander'}</h3><ul>{commanders.map((card) => row({ card, qty: 1 }))}</ul></div>}
          {byType(rest).map((g) => (
            <div key={g.type}><h3><i className={`sym sym-t-${g.type.toLowerCase()}`} aria-hidden="true" />{typeLabel(g.type, g.n)}</h3><ul>{g.cards.map(row)}</ul></div>
          ))}
        </div>
      </details>
    </section>
  );
}
