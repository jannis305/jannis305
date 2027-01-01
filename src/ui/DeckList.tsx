import { useEffect, useRef, useState } from 'react';
import { adjusted, graded } from '../analysis/score';
import type { Player } from '../data/store';
import type { DeckView, Refresh } from '../data/useAnalyses';
import { frame, identity, winRange } from './magic';
import { credit, Picture, useArt, type Artwork } from './art';
import { Pips, Playing, ShareButton } from './parts';
import { QrButton } from './QrCode';
import { shareDecks } from '../settings/share';
import type { CardIndex } from '../import/resolve';

function Rows({ views, art, onOpen }: { views: DeckView[]; art: Map<string, Artwork>; onOpen: (id: string) => void }) {
  return (
    <ul className="decks">
      {views.map(({ saved, resolved, analysis: a }) => {
        const colors = identity(resolved.commanders);
        const works = resolved.commanders.flatMap((c) => art.get(c.id) ?? []);
        return (
          <li key={saved.id}>
            <button className="mtg small" style={frame(colors)} onClick={() => onOpen(saved.id)}>
              <span className="frame">
                <span className="plate"><strong>{saved.name}</strong><Pips colors={colors} /></span>
                {works.length > 0 && <span className="art"><Picture works={works} /></span>}
                <span className="strip">{resolved.commanders.map((c) => c.name).join(' / ') || 'No commander'}</span>
                <span className="plate type">{a ? <span><b>Bracket {graded(a, saved.adjust).fine}</b> — wins {winRange(a)}{a.cedh.level === 'yes' ? ' · cEDH' : ''}{a.stax.plan ? ' · Stax' : ''}{saved.guess ? ' · estimated' : ''}</span> : <Playing>Playtesting…</Playing>}</span>
              </span>
              <span className="pt">{a ? `${saved.guess ? '≈' : ''}${adjusted(a.raw, saved.adjust)}` : '…'}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** Alle Decks nach Stärke, mit einer Lücke, wo zwei Nachbarn nicht mehr zusammenpassen. */
function Ranking({ views, players, art, gap, onOpen }: { views: DeckView[]; players: Player[]; art: Map<string, Artwork>; gap: number; onOpen: (id: string) => void }) {
  const rated = views.flatMap(({ saved, resolved, analysis: a }) => (a ? [{ saved, resolved, a, points: adjusted(a.raw, saved.adjust) }] : []))
    .sort((x, y) => y.points - x.points || x.saved.name.localeCompare(y.saved.name));
  const waiting = views.length - rated.length;
  return (
    <section>
      <p className="quiet">Strongest first. A line marks where two neighbors are more than {gap} points apart.</p>
      <ol className="records ranking">
        {rated.map(({ saved, resolved, a, points }, i) => {
          const works = resolved.commanders.flatMap((c) => art.get(c.id) ?? []);
          const colors = frame(identity(resolved.commanders), 180);
          const apart = i > 0 ? rated[i - 1].points - points : 0;
          const owner = players.find((p) => p.id === saved.playerId)?.name;
          return (
            <li key={saved.id}>
              {apart > gap && <p className="apart">{apart} {apart === 1 ? 'point' : 'points'} apart</p>}
              <button className={works.length ? 'pictured' : undefined} onClick={() => onOpen(saved.id)}>
                {works.length ? <span className="thumb" style={colors}><Picture works={works} /></span> : <i className="swatch" style={colors} />}
                <span>
                  <strong>{i + 1}. {saved.name}</strong>
                  <small>{owner && `${owner} · `}Bracket {graded(a, saved.adjust).fine} · wins {winRange(a)}{saved.guess && ' · estimated'}</small>
                  <span className="meter" aria-hidden="true"><span style={{ width: `${points}%` }} /></span>
                </span>
                <b>{saved.guess && '≈'}{points}</b>
              </button>
            </li>
          );
        })}
      </ol>
      {waiting > 0 && <p className="quiet">Playtesting {waiting} more {waiting === 1 ? 'deck' : 'decks'}…</p>}
    </section>
  );
}

function PlayerGroup({ player, views, art, taken, onOpen, onAdd, onRename, onRemove, index }: {
  player: Player; views: DeckView[]; art: Map<string, Artwork>; taken: (name: string) => boolean; onOpen: (id: string) => void;
  onAdd: () => void; onRename: (name: string) => void; onRemove: () => void; index: CardIndex | null;
}) {
  const [edit, setEdit] = useState(false);
  const [name, setName] = useState(player.name);
  const clean = name.trim();
  const outgoing = () => views.map((v) => ({ ...v.saved, player: player.name, resolved: v.resolved }));
  return (
    <section className="player">
      <div className="top">
        <h2>{player.name}</h2>
        <span className="row">
          <button aria-expanded={edit} onClick={() => { setEdit(!edit); setName(player.name); }}>{edit ? 'Close' : 'More'}</button>
          <button aria-label={`Add deck for ${player.name}`} onClick={onAdd}>Add deck</button>
        </span>
      </div>
      {edit && (
        <form className="row" onSubmit={(e) => { e.preventDefault(); if (clean && !taken(clean)) { onRename(clean); setEdit(false); } }}>
          <input aria-label="Name" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
          <button disabled={!clean || taken(clean)}>Rename</button>
          <button type="button" className="danger" onClick={onRemove}>Remove player</button>
          <small>{taken(clean) ? 'This name already exists.' : 'Removing a player keeps their decks.'}</small>
        </form>
      )}
      {edit && index && views.length > 0 && (
        <div className="row sharing">
          <ShareButton label={views.length > 1 ? `Share all ${views.length} decks` : 'Share deck'} title={`Decks by ${player.name}`} link={() => shareDecks(outgoing(), index)} />
          <QrButton decks={outgoing} index={index} />
        </div>
      )}
      {views.length ? <Rows views={views} art={art} onOpen={onOpen} /> : <p className="quiet">No decks yet.</p>}
    </section>
  );
}

/** Spielt alle Testpartien noch einmal und sagt danach, was sich geändert hat. */
function useRefresh(views: DeckView[], refreshing: Refresh | null, onRefresh: () => Promise<void>) {
  const [before, setBefore] = useState<Map<string, number> | null>(null);
  const [done, setDone] = useState(false);
  const live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  const points = (v: DeckView) => (v.analysis ? adjusted(v.analysis.raw, v.saved.adjust) : undefined);
  const old = views.filter((v) => v.old).length;
  const go = async () => {
    setBefore(new Map(views.flatMap((v) => { const p = points(v); return p === undefined ? [] : [[v.saved.id, p]]; })));
    setDone(false);
    await onRefresh();
    if (live.current) setDone(true);
  };
  const moved = done && before ? views.flatMap((v) => { const p = points(v), was = before.get(v.saved.id); return p === undefined || was === undefined || p === was ? [] : [`${v.saved.name} ${was} → ${p}`]; }) : [];
  const says = refreshing ? `Playtesting again: ${refreshing.done} of ${refreshing.total} ${refreshing.total === 1 ? 'deck' : 'decks'} done.`
    : done ? (moved.length ? `Refreshed. Changed: ${moved.slice(0, 4).join(', ')}${moved.length > 4 ? ` and ${moved.length - 4} more` : ''}.` : 'Refreshed. All ratings stay the same.')
    : old ? `The app rates more precisely since its last update. Refresh to playtest ${old === views.length ? (old === 1 ? 'your deck' : 'your decks') : `${old} ${old === 1 ? 'deck' : 'decks'}`} again.` : '';
  return { says, button: <button disabled={Boolean(refreshing) || !views.some((v) => v.analysis)} onClick={() => void go()}>{refreshing ? 'Refreshing…' : 'Refresh'}</button> };
}

export function DeckList({ filter, onFilter, gap, views, refreshing, onRefresh, players, ready, hasDecks, art: showArt, onOpen, onAdd, onRename, onRemovePlayer, index }: {
  /** Spieler-ID, 'none' für Decks ohne Spieler, 'rank' für die Rangliste oder '' für alle. */
  filter: string; onFilter: (f: string) => void;
  /** Ab diesem Abstand passen zwei Decks nicht mehr gut zusammen. */
  gap: number;
  views: DeckView[]; refreshing: Refresh | null; onRefresh: () => Promise<void>; players: Player[]; ready: boolean; hasDecks: boolean; art: boolean; onOpen: (id: string) => void;
  onAdd: (playerId?: string) => void; onRename: (id: string, name: string) => void; onRemovePlayer: (id: string) => void; index: CardIndex | null;
}) {
  const art = useArt(showArt, views.flatMap((v) => v.resolved.commanders));
  const refresh = useRefresh(views, refreshing, onRefresh);
  const loose = views.filter((v) => !v.saved.playerId);
  const groups = [...players.map((p) => ({ id: p.id, name: p.name })), ...(loose.length ? [{ id: 'none', name: 'No player' }] : [])];
  // Ein Filter auf einen entfernten Spieler zeigt wieder alles.
  const ranks = views.length > 2;
  const active = ranks && filter === 'rank' ? filter : groups.length > 1 && groups.some((g) => g.id === filter) ? filter : '';
  return (
    <>
      <header className="top">
        <h1>Decks</h1>
        <span className="row">
          {hasDecks && refresh.button}
          <button className="primary" disabled={!ready} onClick={() => onAdd(active && active !== 'none' && active !== 'rank' ? active : undefined)}>Add deck</button>
        </span>
      </header>
      <p className="quiet refreshed" role="status">{refresh.says}</p>
      {ready && (groups.length > 1 || ranks) && (
        <div className="row filter" role="group" aria-label="Show decks">
          {[{ id: '', name: 'All' }, ...(ranks ? [{ id: 'rank', name: 'Ranking' }] : []), ...(groups.length > 1 ? groups : [])].map((g) => <button key={g.id} aria-pressed={active === g.id} onClick={() => onFilter(g.id)}>{g.name}</button>)}
        </div>
      )}
      {!ready && <p className="quiet">Loading card data…</p>}
      {ready && !hasDecks && (
        <article className="mtg first" style={frame('WUBRG')}>
          <div className="frame">
            <div className="plate"><h2>No decks yet</h2><Pips colors="WUBRG" /></div>
            <div className="art" aria-hidden="true"><div className="marks">{[...'wubrg'].map((c) => <i key={c} className={`sym sym-${c}`} />)}</div></div>
            <div className="plate type"><b>How it works</b></div>
            <ol className="text">
              <li>Copy a deck list, for example from Moxfield.</li>
              <li>Tap “Add deck” and paste it. The app playtests the deck and rates it from 0 to 100.</li>
              <li>Add your friends' decks. “Pod” shows how well they match.</li>
            </ol>
          </div>
          <p className="foot">Your decks stay on this device.</p>
        </article>
      )}
      {ready && active === 'rank' && <Ranking views={views} players={players} art={art} gap={gap} onOpen={onOpen} />}
      {ready && active !== 'rank' && players.filter((p) => !active || p.id === active).map((p) => (
        <PlayerGroup key={p.id} player={p} views={views.filter((v) => v.saved.playerId === p.id)} art={art}
          taken={(n) => players.some((x) => x.id !== p.id && x.name.toLowerCase() === n.toLowerCase())}
          onOpen={onOpen} onAdd={() => onAdd(p.id)} onRename={(n) => onRename(p.id, n)} onRemove={() => onRemovePlayer(p.id)} index={index} />
      ))}
      {loose.length > 0 && (!active || active === 'none') && (
        <section className="player">
          {players.length > 0 && <div className="top"><h2>No player</h2></div>}
          <Rows views={loose} art={art} onOpen={onOpen} />
        </section>
      )}
      {art.size > 0 && <p className="quiet credit">{credit([...art.values()])}</p>}
    </>
  );
}
