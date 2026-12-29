import { useState } from 'react';
import { adjusted, graded } from '../analysis/score';
import type { Player } from '../data/store';
import type { DeckView } from '../data/useAnalyses';
import { MiniProfile } from './parts';

function Rows({ views, onOpen }: { views: DeckView[]; onOpen: (id: string) => void }) {
  return (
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
  );
}

function PlayerGroup({ player, views, taken, onOpen, onAdd, onRename, onRemove }: {
  player: Player; views: DeckView[]; taken: (name: string) => boolean; onOpen: (id: string) => void;
  onAdd: () => void; onRename: (name: string) => void; onRemove: () => void;
}) {
  const [edit, setEdit] = useState(false);
  const [name, setName] = useState(player.name);
  const clean = name.trim();
  return (
    <section className="player">
      <div className="top">
        <h2>{player.name}</h2>
        <span className="row">
          <button aria-expanded={edit} onClick={() => { setEdit(!edit); setName(player.name); }}>{edit ? 'Schließen' : 'Bearbeiten'}</button>
          <button aria-label={`Deck für ${player.name} hinzufügen`} onClick={onAdd}>Deck dazu</button>
        </span>
      </div>
      {edit && (
        <form className="row" onSubmit={(e) => { e.preventDefault(); if (clean && !taken(clean)) { onRename(clean); setEdit(false); } }}>
          <input aria-label="Name" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
          <button disabled={!clean || taken(clean)}>Umbenennen</button>
          <button type="button" className="danger" onClick={onRemove}>Spieler entfernen</button>
          <small>{taken(clean) ? 'Diesen Namen gibt es schon.' : 'Beim Entfernen bleiben die Decks erhalten.'}</small>
        </form>
      )}
      {views.length ? <Rows views={views} onOpen={onOpen} /> : <p className="quiet">Noch kein Deck.</p>}
    </section>
  );
}

export function DeckList({ views, players, ready, hasDecks, onOpen, onAdd, onRename, onRemovePlayer }: {
  views: DeckView[]; players: Player[]; ready: boolean; hasDecks: boolean; onOpen: (id: string) => void;
  onAdd: (playerId?: string) => void; onRename: (id: string, name: string) => void; onRemovePlayer: (id: string) => void;
}) {
  const loose = views.filter((v) => !v.saved.playerId);
  return (
    <>
      <header className="top">
        <h1>Decks</h1>
        <button className="primary" disabled={!ready} onClick={() => onAdd()}>Deck hinzufügen</button>
      </header>
      {!ready && <p className="quiet">Kartendaten werden geladen …</p>}
      {ready && !hasDecks && (
        <div className="empty">
          <h2>Noch keine Decks</h2>
          <p>Füge deine Liste und die deiner Freunde ein. Hat jemand mehrere Decks, schlägt dir „Runde“ vor, welches am besten passt.</p>
        </div>
      )}
      {ready && players.map((p) => (
        <PlayerGroup key={p.id} player={p} views={views.filter((v) => v.saved.playerId === p.id)}
          taken={(n) => players.some((x) => x.id !== p.id && x.name.toLowerCase() === n.toLowerCase())}
          onOpen={onOpen} onAdd={() => onAdd(p.id)} onRename={(n) => onRename(p.id, n)} onRemove={() => onRemovePlayer(p.id)} />
      ))}
      {loose.length > 0 && (
        <section className="player">
          {players.length > 0 && <div className="top"><h2>Ohne Spieler</h2></div>}
          <Rows views={loose} onOpen={onOpen} />
        </section>
      )}
    </>
  );
}
