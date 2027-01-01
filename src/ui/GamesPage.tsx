import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { fitAdjust, misrated, playerRecords, podsToCompare, realAndSimulated, record, type Game } from '../analysis/gameLog';
import { adjusted } from '../analysis/score';
import { sharesOf } from '../data/background';
import { MAX_ADJUST } from '../analysis/weights';
import type { DeckView } from '../data/useAnalyses';
import { credit, Picture, useArt } from './art';
import { frame, identity, winRange } from './magic';
import { Meter } from './parts';
import { SeenCards } from './SeenCards';
import { CedhMeta } from './Tournaments';

const day = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('en-US', { dateStyle: 'medium' });

/** Spielt die eingetragenen Pods im Hintergrund nach. */
function useLoggedPods(games: Game[], views: DeckView[]) {
  const [shares, setShares] = useState(new Map<string, Map<string, number>>());
  const decks = useMemo(() => new Map(views.flatMap((v) => (v.resolved.cards.length ? [[v.saved.id, v.deck] as const] : []))), [views]);
  useEffect(() => {
    let gone = false;
    for (const ids of podsToCompare(games, new Set(decks.keys()))) {
      sharesOf(ids.map((id) => decks.get(id)!)).then((x) => {
        if (!gone) setShares((all) => new Map(all).set(ids.join('+'), new Map(ids.map((id, i) => [id, x[i]]))));
      }, () => {});
    }
    return () => { gone = true; };
  }, [games, decks]);
  return shares;
}

/** Echte Partien: Bilanz je Deck und alle Einträge. */
export function GamesPage({ counter, games, views, art: showArt, gap, onRemove, onOpen, onPod, onAdjust, onRefine, onSkip }: {
  counter: ReactNode; games: Game[]; views: DeckView[]; art: boolean;
  /** Bis zu diesem Punkteabstand gelten Decks als gleich stark. */
  gap: number;
  onRemove: (id: string) => void; onOpen: (id: string) => void; onPod: () => void; onAdjust: (id: string, adjust: number) => void; onRefine: (id: string) => void; onSkip: (id: string, games: number) => void;
}) {
  const [asking, setAsking] = useState('');
  const rows = views.map((v) => ({ v, r: record(games, v.saved.id) })).filter((x) => x.r.games)
    .sort((a, b) => b.r.wins / b.r.games - a.r.wins / a.r.games || b.r.games - a.r.games);
  const people = playerRecords(games);
  const shares = useLoggedPods(games, views);
  const percent = (x: number) => `${Math.round(x * 100)}%`;
  const art = useArt(showArt, rows.flatMap((x) => x.v.resolved.commanders));
  const points = new Map(views.flatMap((v) => (v.analysis ? [[v.saved.id, adjusted(v.analysis.raw, v.saved.adjust)] as const] : [])));
  const fit = useMemo(() => fitAdjust(games, new Map(views.flatMap((v) => (v.analysis ? [[v.saved.id, v.analysis.raw] as const] : [])))), [games, views]);
  const odd = rows.flatMap((x) => {
    const off = misrated(games, x.v.saved.id, points, gap), { adjust } = x.v.saved, raw = x.v.analysis?.raw ?? 0;
    const to = Math.max(-MAX_ADJUST, Math.min(MAX_ADJUST, Math.round(fit.get(x.v.saved.id) ?? 0)));
    // Hat jemand schon weiter korrigiert, als die Partien hergeben, gibt es nichts vorzuschlagen.
    return off && (off === 'low' ? to > adjust + 1 : to < adjust - 1) && adjusted(raw, to) !== adjusted(raw, adjust) ? [{ ...x, to, now: adjusted(raw, adjust), then: adjusted(raw, to) }] : [];
  });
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
          <SeenCards views={views} games={games} onRefine={onRefine} onSkip={onSkip} />
          {odd.length > 0 && (
            <section>
              <h2>Ratings to check</h2>
              <ul className="notes">{odd.map(({ v, r, to, now, then }) => (
                <li key={v.saved.id} className="warn">
                  <p><strong>{v.saved.name}</strong> won {r.wins} of {r.games} games. Equally strong decks would win about {Math.round(r.expected)}. Your games fit {then} points better than {now}.</p>
                  <div className="row"><button onClick={() => onAdjust(v.saved.id, to)}>Use {then} points</button><button onClick={() => onOpen(v.saved.id)}>Open deck</button></div>
                </li>
              ))}</ul>
              <p className="quiet">This also counts how well a deck is played. The more games you log, the further a rating can move.</p>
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
              const sim = realAndSimulated(games, v.saved.id, shares);
              return (
              <li key={v.saved.id}>
                <button className={works.length ? 'pictured' : undefined} onClick={() => onOpen(v.saved.id)}>
                  {works.length ? <span className="thumb" style={colors}><Picture works={works} /></span> : <i className="swatch" style={colors} />}
                  <span><strong>{v.saved.name}</strong>{v.saved.guess && <small>Estimated</small>}
                    <small>{r.turn !== null && `Wins on T${r.turn.toFixed(1).replace('.0', '')} on average`}{r.turn !== null && v.analysis && `, ${winRange(v.analysis)} in tests`}{r.turn === null && (r.wins ? 'Winning turns unknown' : 'No wins yet')}</small>
                    {sim && <small>Real {percent(sim.real)}, simulated {percent(sim.simulated)}{sim.games < r.games && ` (${sim.games} games)`}</small>}</span>
                  <b>{r.wins} of {r.games}</b>
                </button>
              </li>
              );
            })}</ul>
            {art.size > 0 && <p className="quiet credit">{credit([...art.values()])}</p>}
            <p className="quiet">“In tests” means games without opponents, so real wins usually come a few turns later. “Simulated” is how often the deck wins when the app plays the same pods. It appears after three games with saved decks.</p>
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
      {views.some((v) => v.analysis && v.analysis.cedh.level !== 'no') && <CedhMeta views={views} />}
    </>
  );
}
