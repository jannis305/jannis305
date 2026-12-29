import { adjusted, graded } from '../analysis/score';
import type { DeckView } from '../data/useAnalyses';
import { MiniProfile } from './parts';

export function DeckList({ views, ready, hasDecks, onOpen, onAdd }: {
  views: DeckView[]; ready: boolean; hasDecks: boolean; onOpen: (id: string) => void; onAdd: () => void;
}) {
  return (
    <>
      <header className="top">
        <h1>Decks</h1>
        <button className="primary" disabled={!ready} onClick={onAdd}>Deck hinzufügen</button>
      </header>
      {!ready && <p className="quiet">Kartendaten werden geladen …</p>}
      {ready && !hasDecks && (
        <div className="empty">
          <h2>Noch keine Decks</h2>
          <p>Füge deine Liste und die deiner Freunde ein. Ab zwei Decks siehst du unter „Runde“, ob sie zusammenpassen.</p>
        </div>
      )}
      <ul className="decks">
        {views.map(({ saved, resolved, analysis: a }) => (
          <li key={saved.id}>
            <button className="deckrow" onClick={() => onOpen(saved.id)}>
              <span className="points">{a ? adjusted(a.raw, saved.adjust) : '…'}</span>
              <span className="who">
                <strong>{saved.name}</strong>
                <small>{resolved.commanders.map((c) => c.name).join(' / ') || 'Commander fehlt'}</small>
                {a && <small>Bracket {graded(a, saved.adjust).fine}{a.stax.plan ? ' · Stax' : ''}</small>}
              </span>
              {a && <MiniProfile a={a} />}
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
