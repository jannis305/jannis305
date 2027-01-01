import { useState, type ReactNode } from 'react';
import { misrated, playerRecords, record, type Game } from '../analysis/gameLog';
import { CEDH_FROM } from '../analysis/cedh';
import { adjusted } from '../analysis/score';
import type { DeckView } from '../data/useAnalyses';
import { credit, Picture, useArt } from './art';
import { frame, identity, winRange } from './magic';
import { Meter } from './parts';
import { CedhMeta } from './Tournaments';

const day = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('en-US', { dateStyle: 'medium' });

/** Echte Partien: Bilanz je Deck und alle Einträge. */
export function GamesPage({ counter, games, views, art: showArt, gap, onRemove, onOpen, onPod }: {
  counter: ReactNode; games: Game[]; views: DeckView[]; art: boolean;
  /** Bis zu diesem Punkteabstand gelten Decks als gleich stark. */
  gap: number;
  onRemove: (id: string) => void; onOpen: (id: string) => void; onPod: () => void;
}) {
  const [asking, setAsking] = useState('');
  const rows = views.map((v) => ({ v, r: record(games, v.saved.id) })).filter((x) => x.r.games)
    .sort((a, b) => b.r.wins / b.r.games - a.r.wins / a.r.games || b.r.games - a.r.games);
  const people = playerRecords(games);
  const art = useArt(showArt, rows.flatMap((x) => x.v.resolved.commanders));
  const points = new Map(views.flatMap((v) => (v.analysis ? [[v.saved.id, adjusted(v.analysis.raw, v.saved.adjust)] as const] : [])));
  const odd = rows.map((x) => ({ ...x, off: misrated(games, x.v.saved.id, points, gap) })).filter((x) => x.off);
  return (
    <>
      <header className="top"><h1>Games</h1>{counter}</header>
      {!games.length ? (
        <div className="empty">
          <h2>No games yet</h2>
          <p>Play with the life counter and save the game at the end, or open Pod after you play and tap “Log a real game”. You'll see how often each deck really wins, and which ratings are off.</p>
          <button className="primary" onClick={onPod}>Go to Pod</button>
        </div>
      ) : (
        <>
          {odd.length > 0 && (
            <section>
              <h2>Ratings to check</h2>
              <ul className="notes">{odd.map(({ v, r, off }) => (
                <li key={v.saved.id} className="warn">
                  <p><strong>{v.saved.name}</strong> won {r.wins} of {r.games} games. Equally strong decks would win about {Math.round(r.expected)}. Its {points.get(v.saved.id)} points may be too {off}.</p>
                  <button onClick={() => onOpen(v.saved.id)}>Adjust {v.saved.name}</button>
                </li>
              ))}</ul>
            </section>
          )}
          {people.length > 1 && (
            <section>
              <h2>Players</h2>
              <ul className="tally">{people.map((p) => (
                <li key={p.player}>
                  <span><strong>{p.player}</strong><small>{p.best ? `Best deck: ${p.best.deck}` : 'No wins yet'}{p.games >= 3 && `. Even odds: ${p.expected.toFixed(1).replace('.0', '')}`}</small></span>
                  <b>{p.wins} of {p.games}</b>
                  <Meter value={(p.wins / p.games) * 100} />
                </li>
              ))}</ul>
            </section>
          )}
          <section>
            <h2>Decks</h2>
            <ul className="records">{rows.map(({ v, r }) => {
              const works = v.resolved.commanders.flatMap((c) => art.get(c.id) ?? []);
              const colors = frame(identity(v.resolved.commanders), 180);
              return (
              <li key={v.saved.id}>
                <button className={works.length ? 'pictured' : undefined} onClick={() => onOpen(v.saved.id)}>
                  {works.length ? <span className="thumb" style={colors}><Picture works={works} /></span> : <i className="swatch" style={colors} />}
                  <span><strong>{v.saved.name}</strong>
                    <small>{r.turn !== null && `Wins on T${r.turn.toFixed(1).replace('.0', '')} on average`}{r.turn !== null && v.analysis && `, ${winRange(v.analysis)} in tests`}{r.turn === null && (r.wins ? 'Winning turns unknown' : 'No wins yet')}</small></span>
                  <b>{r.wins} of {r.games}</b>
                </button>
              </li>
              );
            })}</ul>
            {art.size > 0 && <p className="quiet credit">{credit([...art.values()])}</p>}
            <p className="quiet">Test games have no opposition, so real wins usually come a few turns later.</p>
          </section>
          <section>
            <h2>All games ({games.length})</h2>
            <ul className="plain history">{[...games].reverse().map((g) => {
              const w = g.seats.find((s) => s.deckId === g.winner);
              return (
                <li key={g.id}>
                  <div><strong>{w ? `${w.deck}${w.player && w.player !== w.deck ? ` (${w.player})` : ''} won` : 'Nobody won'}{w && g.turn > 0 && ` on Turn ${g.turn}`}</strong>
                    <small>{day(g.date)}. {w ? 'Against' : 'Played by'} {g.seats.filter((s) => s !== w).map((s) => s.deck).join(', ')}</small></div>
                  {asking === g.id ? <span className="row"><button className="danger" onClick={() => onRemove(g.id)}>Remove</button><button onClick={() => setAsking('')}>Keep</button></span>
                    : <button className="link" aria-label={`Remove game from ${day(g.date)}`} onClick={() => setAsking(g.id)}>Remove</button>}
                </li>
              );
            })}</ul>
          </section>
        </>
      )}
      {[...points.values()].some((x) => x >= CEDH_FROM) && <CedhMeta views={views} />}
    </>
  );
}
