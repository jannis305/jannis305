import { useMemo, useRef, useState, type ReactNode } from 'react';
import type { podTable, PodEntry, PodStats, Win } from '../analysis/podGame';
import { graded } from '../analysis/score';
import { LAST_POD_TURN } from '../analysis/turns';
import { POD } from '../analysis/weights';
import { BOT_LEVELS, botDecks, loadBots, tableLevel, type BotLevel } from '../data/bots';
import type { ComboIndex } from '../data/combos';
import type { Player } from '../data/store';
import { deckOf, type DeckView } from '../data/useAnalyses';
import { knownTable, POD_GAMES, type PodRun } from '../data/usePodSim';
import type { CardIndex } from '../import/resolve';
import type { Card } from '../types';
import { identity } from './magic';
import { Playing, Stepper } from './parts';
import { useLayer } from './back';
import { PodReplay, type Watched } from './PodReplay';
import { TurnColumns } from './WinChart';

/** Wer sitzt am Tisch? Ein leerer Platz ist ein Bot. */
export interface SimTable { seats: string[]; /** 0 = passend zu den Decks am Tisch. */ level: BotLevel | 0 }
export const simTable = (ids: string[], size: number): SimTable => ({ seats: Array.from({ length: Math.max(size, ids.length, POD.min) }, (_, i) => ids[i] ?? ''), level: 0 });

const LEVEL_NAME: Record<BotLevel, string> = { 2: 'Bracket 2', 3: 'Bracket 3', 4: 'Bracket 4', 5: 'cEDH' };
const HOW: Record<Win, string> = { combo: 'combo', card: 'a card that wins the game', drain: 'drain', turns: 'extra turns', damage: 'damage' };
const percent = (x: number) => (x > 0 && x < 0.005 ? 'under 1%' : `${Math.round(x * 100)}%`);
/** Turn, bis zu dem die Hälfte erreicht ist. */
const middle = (turns: number[]) => { const all = turns.reduce((a, b) => a + b, 0); let n = 0; return all ? turns.findIndex((x) => (n += x) >= all / 2) : 0; };
const most = (how: Record<Win, number>) => (Object.keys(how) as Win[]).reduce((a, b) => (how[b] > how[a] ? b : a));

interface Row { key: string; name: string; note: string; share: number; stats: PodStats['seats'][number] }

/** Was eine fremde Combo noch aufhalten kann, und Boardwipes. */
const canStop = (c: Card) => !c.land && Boolean(c.counter || (c.removal && /Instant/.test(c.type)));
/** So viele davon haben die Decks der Bots im Mittel (Median), je Stufe. */
const TYPICAL: Record<BotLevel, { stop: number; wipe: number }> = { 2: { stop: 5, wipe: 3 }, 3: { stop: 6, wipe: 3 }, 4: { stop: 4, wipe: 3 }, 5: { stop: 11, wipe: 1 } };
const some = (n: number, one: string, many: string) => `${n || 'no'} ${n === 1 ? one : many}`;

function Losses({ games, rows, level }: { games: number; rows: (Row & { cards: { card: Card; qty: number }[] })[]; level: BotLevel }) {
  return (
    <section><details>
      <summary><h2>How your decks lose</h2></summary>
      <ul className="losses">{rows.map(({ key, name, stats: s, cards }) => {
        const out = s.out.reduce((a, b) => a + b, 0), beaten = games - s.wins - out;
        const count = (test: (c: Card) => unknown) => cards.reduce((n, d) => n + (test(d.card) ? d.qty : 0), 0);
        const typical = TYPICAL[level];
        return (
          <li key={key}>
            <strong>{name}</strong>
            <dl className="counts">
              <div><dt>Knocked out</dt><dd>{percent(out / games)}</dd></div>
              <div><dt>Outraced</dt><dd>{percent(beaten / games)}</dd></div>
            </dl>
            <small>
              {out > 0 && `Usually knocked out on Turn ${middle(s.out)}. `}
              {beaten > out
                ? `It runs ${some(count(canStop), 'counterspell or instant removal spell', 'counterspells and instant removal spells')}, around ${typical.stop} is common in ${LEVEL_NAME[level]}.`
                : `It runs ${some(count((c) => c.sweep), 'board wipe', 'board wipes')}, around ${typical.wipe} is common in ${LEVEL_NAME[level]}.`}
            </small>
          </li>
        );
      })}</ul>
      <p className="quiet">Outraced means that someone else wins while the deck is still in, mostly with a combo. Counterspells and instant removal can stop that.</p>
    </details></section>
  );
}

/** Wen Stax so bremst, dass kaum noch etwas geht, und wer das schafft. Erst ab drei von hundert Partien. */
function Locked({ games, rows }: { games: number; rows: Row[] }) {
  const often = (turns: number[]) => turns.reduce((a, b) => a + b, 0) / games;
  const jailers = rows.filter((r) => often(r.stats.jails) >= 0.03), stuck = rows.filter((r) => often(r.stats.locked) >= 0.03);
  if (!jailers.length && !stuck.length) return null;
  return (
    <section>
      <h2>Locked out by stax</h2>
      <ul className="losses">
        {jailers.map(({ key, name, stats: s }) => (
          <li key={key}>
            <strong>{name}</strong>
            <dl className="counts">
              <div><dt>Locks out a player</dt><dd>{percent(often(s.jails))}</dd></div>
              <div><dt>Locks the whole table</dt><dd>{percent(s.sealed / games)}</dd></div>
            </dl>
            <small>The first player is usually locked out from Turn {middle(s.jails)}.</small>
          </li>
        ))}
        {stuck.map(({ key, name, stats: s }) => (
          <li key={`${key}-stuck`}>
            <strong>{name}</strong>
            <dl className="counts"><div><dt>Gets locked out</dt><dd>{percent(often(s.locked))}</dd></div></dl>
            <small>Usually from Turn {middle(s.locked)}.</small>
          </li>
        ))}
      </ul>
      <p className="quiet">Locked out means that stax stops at least 80% of the spells a player could cast, two turns in a row. The game goes on, so they can come back once someone removes the stax cards.</p>
    </section>
  );
}

function Result({ stats, rows }: { stats: PodStats; rows: Row[] }) {
  const even = 1 / stats.seats.length, full = Math.max(0.5, ...rows.map((r) => r.share));
  const won = stats.games - stats.none;
  const sum = (ways: Win[]) => stats.seats.reduce((n, s) => n + ways.reduce((m, w) => m + s.how[w], 0), 0) / Math.max(1, won);
  const tries = stats.seats.reduce((n, s) => n + s.tries, 0), stopped = stats.seats.reduce((n, s) => n + s.stopped, 0);
  const first = stats.ends.findIndex((x) => x > 0);
  let sofar = 0;
  const bars = stats.ends.slice(first, stats.ends.findLastIndex((x) => x > 0) + 1).map((n, i) => {
    sofar += n;
    const turn = first + i, share = n / stats.games;
    return { turn, share, text: `Turn ${turn}: ${percent(share)} of games end here, ${percent(sofar / stats.games)} by then` };
  });
  return (
    <>
      <section aria-live="polite">
        <h2>Who wins</h2>
        <ul className="tally shares">{rows.map((r) => (
          <li key={r.key}>
            <span><strong>{r.name}</strong>{r.note && <small>{r.note}</small>}</span><b>{percent(r.share)}</b>
            <span className="share" aria-hidden="true"><span style={{ width: `${(r.share / full) * 100}%` }} /><i style={{ left: `${(even / full) * 100}%` }} /></span>
            <small className="detail">{r.stats.wins ? `Usually wins on Turn ${middle(r.stats.turns)}, mostly by ${HOW[most(r.stats.how)]}` : 'No wins'}</small>
          </li>
        ))}</ul>
        <p className="quiet">The line marks an even share, {percent(even)}. After {stats.games} games, a result can be off by about 4 points.</p>
      </section>
      <section>
        <h2>When games end</h2>
        <TurnColumns label="Share of games that end in each turn" bars={bars} last={LAST_POD_TURN + 1} />
        <p className="quiet">Half of the games are over by Turn {middle(stats.ends)}. Tap a column for its numbers.{stats.none > 0 && ` In ${percent(stats.none / stats.games)} nobody had won by Turn ${LAST_POD_TURN}.`}</p>
      </section>
      <section>
        <h2>How games are won</h2>
        <dl className="counts">
          <div><dt>Combo</dt><dd>{percent(sum(['combo']))}</dd></div>
          <div><dt>Damage</dt><dd>{percent(sum(['damage']))}</dd></div>
          <div><dt>Other</dt><dd>{percent(sum(['card', 'drain', 'turns']))}</dd></div>
          <div><dt>Win attempts stopped</dt><dd>{tries ? percent(stopped / tries) : '–'}</dd></div>
        </dl>
        <p className="quiet">A win attempt is a combo or a single card that wins at once. Others can stop it with counterspells and instant removal.</p>
      </section>
    </>
  );
}

export function SimulatePage({ counter, views, players, table, onTable, index, combos, run, onStart, onCancel, onAdd, onGuess }: {
  counter: ReactNode; views: DeckView[]; players: Player[]; table: SimTable; onTable: (t: SimTable) => void; /** Ein Deck ohne Liste soll auf den ersten freien Platz. */ onGuess: () => void;
  index: CardIndex | null; combos: ComboIndex | null;
  run: PodRun | null; onStart: (key: string, seats: () => Promise<PodEntry[]>) => void; onCancel: () => void; onAdd: () => void;
}) {
  const known = useMemo(() => new Map(views.map((v) => [v.saved.id, v])), [views]);
  // Gelöschte Decks werden zu Bots.
  const seats = table.seats.map((id) => known.get(id));
  const own = seats.flatMap((v) => (v ? [v] : [])), bots = seats.length - own.length;
  const ready = own.every((v) => v.analysis), empty = own.filter((v) => !v.resolved.cards.length);
  // Bracket 5 heißt „alles erlaubt“, etwa schon wegen Winter Orb. cEDH-Bots bekommt trotzdem nur, wer wirklich cEDH spielt.
  const fitting = tableLevel(own.flatMap((v) => (v.analysis ? [v.analysis.cedh.level === 'yes' ? 5 : Math.min(4, Math.max(graded(v.analysis, v.saved.adjust).playsLike, v.analysis.bracket.min))] : [])));
  const level = table.level || fitting;
  const key = [bots ? level : '', ...seats.map((v) => v?.list ?? '')].join('|');
  const current = run?.key === key ? run : own.length ? knownTable(key) : null;
  const owner = (v: DeckView) => players.find((p) => p.id === v.saved.playerId)?.name ?? '';
  const change = (i: number, id: string) => onTable({ ...table, seats: table.seats.map((x, k) => (k === i ? id : x)) });
  const resize = (n: number) => onTable({ ...table, seats: Array.from({ length: n }, (_, i) => table.seats[i] ?? '') });

  const [watched, setWatched] = useState<Watched | null>(null);
  const [failed, setFailed] = useState(false);
  const entries = async () => {
    const pool = bots ? botDecks(await loadBots(), level, index!, combos!) : [];
    return seats.map((v) => (v ? [deckOf(v.saved.name, v.resolved, combos!)] : pool));
  };
  // Zum Ansehen reicht eine Partie, die rechnet das Gerät sofort. Es ist eine der Partien aus dem Ergebnis.
  const shown = useRef<{ key: string; table: ReturnType<typeof podTable> } | null>(null);
  useLayer(watched !== null, () => setWatched(null));
  const watch = async () => {
    setFailed(false);
    try {
      if (shown.current?.key !== key) shown.current = { key, table: (await import('../analysis/podGame')).podTable(await entries()) };
      const { table: t } = shown.current!;
      let g = Math.floor(Math.random() * POD_GAMES);
      if (g + 1 === watched?.number) g = (g + 1) % POD_GAMES;
      const decks = t.seated(g);
      const names = decks.map((d, i) => (decks.findIndex((x) => x.name === d.name) < i ? `${d.name} ${i + 1}` : d.name));
      setWatched({ number: g + 1, game: t.play(g, names), seats: decks.map((d, i) => ({ name: names[i], bot: !seats[i], colors: identity(d.commanders) })) });
    } catch { setFailed(true); }
  };
  const rows = (stats: PodStats): Row[] => {
    const mine = seats.flatMap((v, i) => (v ? [{ key: String(i), name: v.saved.name, note: owner(v), share: stats.seats[i].wins / stats.games, stats: stats.seats[i] }] : []));
    mine.sort((a, b) => b.share - a.share);
    if (!bots) return mine;
    // Die Bots spielen alle aus demselben Vorrat. Eine gemeinsame Zeile sagt mehr als drei, die nur zufällig auseinanderliegen.
    const all = stats.seats.filter((_, i) => !seats[i]);
    const how = { ...all[0].how };
    for (const s of all.slice(1)) for (const w of Object.keys(how) as Win[]) how[w] += s.how[w];
    const wins = all.reduce((n, s) => n + s.wins, 0);
    return [...mine, { key: 'bots', name: bots > 1 ? `${bots} bots, each` : 'Bot', note: LEVEL_NAME[level], share: wins / bots / stats.games,
      stats: { wins, tries: 0, stopped: 0, how, out: [], locked: [], jails: [], sealed: 0, turns: all[0].turns.map((_, t) => all.reduce((n, s) => n + s.turns[t], 0)) } }];
  };
  const stax = own.filter((v) => v.analysis?.stax.plan).map((v) => v.saved.name);
  const groups = [...players.map((p) => ({ name: p.name, decks: views.filter((v) => v.saved.playerId === p.id) })), { name: 'No player', decks: views.filter((v) => !v.saved.playerId) }].filter((g) => g.decks.length);

  if (watched) return <PodReplay watched={watched} onAnother={() => void watch()} onClose={() => setWatched(null)} />;
  const playable = own.length > 0 && index && combos && !empty.length;
  return (
    <>
      <header className="top"><h1>Simulate</h1>{counter}</header>
      {!views.length ? (
        <div className="empty"><h2>No decks yet</h2><p>Add a deck and let it play against bots.</p>
          <button className="primary" onClick={onAdd}>Add deck</button></div>
      ) : (
        <>
          <p>Let your decks play {POD_GAMES} full games against each other. Bots fill the empty seats.</p>
          <ol className="places">{seats.map((v, i) => (
            <li key={i}><label className="field"><span>Seat {i + 1}</span>
              <select value={v?.saved.id ?? ''} onChange={(e) => change(i, e.target.value)}>
                <option value="">Bot</option>
                {groups.map((g) => <optgroup key={g.name} label={g.name}>{g.decks.map((d) => <option key={d.saved.id} value={d.saved.id}>{d.saved.name}</option>)}</optgroup>)}
              </select>
            </label></li>
          ))}</ol>
          {bots > 0 && <p className="row nolist"><span>Someone without a deck list?</span><button onClick={onGuess}>Estimate their deck</button></p>}
          <Stepper label="Players" value={seats.length} min={POD.min} max={POD.max} step={1} onChange={resize} />
          {bots > 0 && (
            <label className="field"><span>{bots > 1 ? 'The bots play' : 'The bot plays'}</span>
              <select value={table.level} onChange={(e) => onTable({ ...table, level: Number(e.target.value) as BotLevel | 0 })}>
                <option value={0}>{own.length ? `As strong as the table (${LEVEL_NAME[fitting]})` : LEVEL_NAME[fitting]}</option>
                {BOT_LEVELS.map((b) => <option key={b} value={b}>{LEVEL_NAME[b]}</option>)}
              </select>
              <small>Average decks from EDHREC, a different one each game.</small>
            </label>
          )}
          {!own.length && <p className="quiet">Choose at least one of your decks.</p>}
          {empty.length > 0 && <p className="banner bad">{empty.map((v) => v.saved.name).join(', ')}: no cards recognized, so this deck can't play.</p>}
          {current && !current.stats && !current.failed ? (
            <div className="row running">
              <Playing>Playing game {Math.min(POD_GAMES, current.done + 1)} of {POD_GAMES}…</Playing><button onClick={onCancel}>Cancel</button>
            </div>
          ) : (!current?.stats || current.old) && (
            <button className="primary wide" disabled={!playable || !ready} onClick={() => onStart(key, entries)}>
              {own.length && !ready && !empty.length ? 'Playtesting decks…' : current?.old ? 'Simulate again' : 'Start simulation'}
            </button>
          )}
          {current?.old && <p className="quiet">This result is from before the last app update.</p>}
          <button className="wide" disabled={!playable} onClick={() => void watch()}>Watch one game</button>
          {(current?.failed || failed) && <p className="banner bad" role="alert">{bots ? "The bots' decks could not be loaded. Check your connection and try again." : 'The simulation stopped. Please try again.'}</p>}
          {current?.stats && <Result stats={current.stats} rows={rows(current.stats)} />}
          {current?.stats && <Locked games={current.stats.games} rows={rows(current.stats)} />}
          {current?.stats && <Losses games={current.stats.games} level={level} rows={rows(current.stats).flatMap((r) => { const v = seats[Number(r.key)]; return v ? [{ ...r, cards: v.resolved.cards }] : []; })} />}
          {current?.stats && stax.length > 0 && (
            <p className="banner">{stax.join(', ')}: stax decks are the hardest to play for the simulation. Trust this win share less.</p>
          )}
          <details>
            <summary>How the games work</summary>
            <p>Everyone draws, plays and attacks with their own list. Attacks and removal mostly go at the top threat. The table judges that by what it can see: the board, mana, cards in hand, life and combo pieces in play. Players block, save counterspells for win attempts, protect their own combos and sweep the board when they fall behind.</p>
            <p>Stax cards do what they say: Rule of Law allows one spell a turn, Drannith Magistrate keeps commanders away, Null Rod turns off mana rocks. Cards like Winter Orb slow down their owner too, unless the deck gets around them: Urza taps Winter Orb right before his own turn.</p>
            <p>Left out: deals, bluffs, stolen cards and many special rules. Fast combo decks probably do better at a real table, because the simulation misses some of their lines. Take the win shares as a rough guide, not as a forecast.</p>
          </details>
        </>
      )}
    </>
  );
}
