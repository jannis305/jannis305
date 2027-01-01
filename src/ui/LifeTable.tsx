import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { Game } from '../analysis/gameLog';
import { again, changeCasts, changeCounter, changeLife, changeOthers, changePoison, claim, clockText, COUNTERS, decide, hit, LIMITS, lost, nameOf, pass, ROUNDS, shortName, source, sourceName, spots, standing, startClock, timeLeft, TITLES, toggleClock, toSeats, undo, type Clock, type Counter, type LifeGame, type LifeSeat, type Spot, type Title } from '../life/lifeGame';
import { credit, Picture, useArt } from './art';
import { LogForm } from './LogGame';
import { frame } from './magic';
import { signed } from './parts';

/** Einmal tippen zählt eins, gedrückt halten zählt in Zehnern weiter. */
function Count({ label, sign, disabled, onStep }: { label: string; sign: 1 | -1; disabled?: boolean; onStep: (by: number) => void }) {
  const timer = useRef<number | undefined>(undefined);
  const held = useRef(false);
  const step = useRef(onStep);
  useEffect(() => { step.current = onStep; });
  const stop = () => window.clearInterval(timer.current);
  useEffect(() => stop, []);
  return (
    <button type="button" className={sign > 0 ? 'plus' : 'minus'} aria-label={label} disabled={disabled}
      onPointerDown={(e) => { if (e.button) return; held.current = false; stop(); timer.current = window.setInterval(() => { held.current = true; step.current(10 * sign); }, 550); }}
      onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop} onContextMenu={(e) => e.preventDefault()}
      onClick={() => { if (!held.current) onStep(sign); held.current = false; }}>
      <span aria-hidden="true">{sign > 0 ? '+' : '−'}</span>
    </button>
  );
}

const titles = Object.keys(TITLES) as Title[];
const counters = Object.keys(COUNTERS) as Counter[];

/** Dreht den Inhalt zum Spieler. Das Feld darum gibt die Größe vor. */
const Turned = ({ angle, className, children }: { angle: number; className: string; children: ReactNode }) => (
  <div className={`turned ${angle % 180 ? 'side' : ''} ${className}`} style={{ '--angle': `${angle}deg` } as CSSProperties}>{children}</div>
);

/** Zeigt kurz, wie viel sich gerade geändert hat. */
function useRecent(value: number): number {
  const before = useRef(value);
  const [sum, setSum] = useState(0);
  useEffect(() => {
    if (value === before.current) return;
    const by = value - before.current;
    before.current = value;
    setSum((x) => x + by);
  }, [value]);
  useEffect(() => { if (!sum) return; const t = setTimeout(() => setSum(0), 2000); return () => clearTimeout(t); }, [sum]);
  return sum;
}

function Tile({ seat, game, spot, art, onGame, onOpen }: {
  seat: LifeSeat; game: LifeGame; spot: Spot; art: ReturnType<typeof useArt>; onGame: (g: LifeGame) => void; onOpen: () => void;
}) {
  const why = lost(seat, game.seats);
  const turn = !why && game.seats[game.active].id === seat.id;
  const recent = useRecent(seat.life);
  const works = seat.commanders.flatMap((c) => art.get(c.id) ?? []);
  const name = nameOf(seat);
  const marks = [
    ...titles.filter((t) => game[t] === seat.id).map((t) => TITLES[t]),
    ...game.seats.flatMap((s) => s.commanders.map((_, i) => ({ n: seat.damage[source(s.id, i)] ?? 0, from: sourceName(s, i) }))).filter((x) => x.n).map((x) => `${x.from}: ${x.n}`),
    ...(seat.poison ? [`Poison: ${seat.poison}`] : []),
    ...counters.filter((k) => seat.more[k]).map((k) => `${COUNTERS[k]}: ${seat.more[k]}`),
    ...(seat.casts.some(Boolean) ? [`Tax: ${seat.casts.map((n) => `+${2 * n}`).join(' / ')}`] : []),
  ];
  return (
    <li className={`tile ${turn ? 'active' : ''} ${why ? 'out' : ''}`} style={{ ...frame(seat.colors), gridRow: spot.row, gridColumn: spot.column }} aria-label={name}>
      <Turned angle={game.flat ? 0 : spot.angle} className="face">
        <Picture works={works} />
        <Count label={`${name} loses life`} sign={-1} onStep={(by) => onGame(changeLife(game, seat.id, by, Date.now()))} />
        <Count label={`${name} gains life`} sign={1} onStep={(by) => onGame(changeLife(game, seat.id, by, Date.now()))} />
        <p className="whose"><strong>{name}</strong>{turn && <span>{game.turn === 1 && game.seats[game.first].id === seat.id ? 'Goes first' : `Turn ${game.turn}`}</span>}</p>
        <p className="life"><span className="total">{seat.life}</span>{recent !== 0 && <span className="recent">{signed(recent)}</span>}</p>
        {why && <p className="why">Out: {why}</p>}
        <button type="button" className="marks" aria-label={`Damage and counters for ${name}`} onClick={onOpen}>
          {marks.length ? marks.map((m) => <span key={m}>{m}</span>) : <span>Commander damage</span>}
        </button>
      </Turned>
    </li>
  );
}

function Row({ label, note, value, min, hot, down, up, onStep }: {
  label: string; note?: string; value: number | string; min?: boolean; hot?: boolean; down: string; up: string; onStep: (by: number) => void;
}) {
  return (
    <li className={hot ? 'hot' : undefined}>
      <span className="what">{label}{note && <small>{note}</small>}</span>
      <Count label={down} sign={-1} disabled={min} onStep={onStep} />
      <output>{value}</output>
      <Count label={up} sign={1} onStep={onStep} />
    </li>
  );
}

/** Schaden, Gift und Commander Tax eines Spielers, groß und zu ihm gedreht. */
function SeatSheet({ seat, game, angle, onGame, onClose }: { seat: LifeSeat; game: LifeGame; angle: number; onGame: (g: LifeGame) => void; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  const [drained, setDrained] = useState(0);
  useEffect(() => { box.current?.showModal(); }, []);
  const name = nameOf(seat);
  const why = lost(seat, game.seats);
  // Der eigene Commander steht am Ende: Auch ein gestohlener kann 21 Schaden machen.
  const from = [...game.seats.filter((s) => s.id !== seat.id), seat];
  return (
    <dialog ref={box} className="sheet" aria-label={`Damage and counters for ${name}`} onClose={onClose}>
      <Turned angle={angle} className="page">
        <header><h2>{name}</h2><span className="left">{seat.life} life</span><button autoFocus className="primary" onClick={() => box.current?.close()}>Done</button></header>
        <h3>Commander damage</h3>
        <ul>{from.flatMap((s) => s.commanders.map((_, i) => {
          const key = source(s.id, i);
          const n = seat.damage[key] ?? 0;
          const title = sourceName(s, i);
          return <Row key={key} label={title} note={s.id === seat.id ? 'Own commander, if stolen' : title.startsWith(nameOf(s)) ? undefined : nameOf(s)} value={n} min={!n} hot={n >= LIMITS.commander}
            down={`Less damage from ${title}`} up={`Damage from ${title}`} onStep={(by) => onGame(hit(game, seat.id, key, by, Date.now()))} />;
        }))}</ul>
        <h3>Counters</h3>
        <ul>
          <Row label="Poison" note={`Out at ${LIMITS.poison}`} value={seat.poison} min={!seat.poison} hot={seat.poison >= LIMITS.poison} down="Less poison" up="More poison"
            onStep={(by) => onGame(changePoison(game, seat.id, Math.sign(by), Date.now()))} />
          {seat.commanders.map((c, i) => {
            const title = shortName(c.name);
            return <Row key={i} label={`${title} tax`} note={`Cast ${seat.casts[i]}× from the command zone`} value={`+${2 * seat.casts[i]}`} min={!seat.casts[i]} down={`One cast of ${title} less`} up={`${title} was cast`}
              onStep={(by) => onGame(changeCasts(game, seat.id, i, Math.sign(by), Date.now()))} />;
          })}
          <Row label="Each opponent" note="Life, for drain effects" value={signed(drained)} down="Each opponent loses life" up="Each opponent gains life"
            onStep={(by) => { setDrained((x) => x + by); onGame(changeOthers(game, seat.id, by, Date.now())); }} />
        </ul>
        <p className="row">{titles.map((t) => <button key={t} aria-pressed={game[t] === seat.id} onClick={() => onGame(claim(game, seat.id, t, Date.now()))}>{TITLES[t]}</button>)}</p>
        <details open={counters.some((k) => seat.more[k]) || undefined}>
          <summary>More counters</summary>
          <ul>{counters.map((k) => <Row key={k} label={COUNTERS[k]} value={seat.more[k] ?? 0} min={!seat.more[k]} down={`Less ${k}`} up={`More ${k}`} onStep={(by) => onGame(changeCounter(game, seat.id, k, by, Date.now()))} />)}</ul>
        </details>
        <p className="row">
          {why ? <><span>Out: {why}</span><button onClick={() => onGame(decide(game, seat.id, 'in', Date.now()))}>Still in the game</button></>
            : <button className="danger" onClick={() => { onGame(decide(game, seat.id, 'out', Date.now())); box.current?.close(); }}>Lost the game</button>}
        </p>
      </Turned>
    </dialog>
  );
}

/** Lässt den Bildschirm an, solange der Zähler offen ist. */
function useAwake() {
  useEffect(() => {
    let lock: WakeLockSentinel | undefined;
    let live = true;
    const ask = () => {
      if (document.visibilityState !== 'visible') return;
      navigator.wakeLock?.request('screen').then((l) => { if (live) lock = l; else void l.release(); }, () => undefined);
    };
    ask();
    document.addEventListener('visibilitychange', ask);
    return () => { live = false; document.removeEventListener('visibilitychange', ask); void lock?.release().catch(() => undefined); };
  }, []);
}
function useWide() {
  const [wide, setWide] = useState(() => matchMedia('(orientation: landscape)').matches);
  useEffect(() => {
    const q = matchMedia('(orientation: landscape)');
    const on = () => setWide(q.matches);
    q.addEventListener('change', on);
    return () => q.removeEventListener('change', on);
  }, []);
  return wide;
}

/** Restzeit der Runde, jede Sekunde neu. Am Ende vibriert das Handy einmal. */
function RoundTime({ clock }: { clock: Clock }) {
  const [now, setNow] = useState(() => Date.now());
  const left = Math.min(clock.minutes * 60_000, timeLeft(clock, now));
  const over = left <= 0;
  const before = useRef(over);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  useEffect(() => { if (over && !before.current) navigator.vibrate?.([300, 150, 300]); before.current = over; }, [over]);
  return <span className={over ? 'time over' : 'time'}>{clock.ends === undefined ? 'Paused ' : ''}{clockText(left)}</span>;
}

const roll = (n: number) => 1 + Math.floor(Math.random() * n);

/** Der Tisch bildschirmfüllend: je Spieler ein Feld, unten Zug, Zurücknehmen und Menü. */
export function LifeTable({ game, art: showArt, onGame, onSave, onDiscard }: {
  game: LifeGame; art: boolean; onGame: (g: LifeGame) => void; onSave: (g: Game) => void; onDiscard: () => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [menu, setMenu] = useState<'menu' | 'finish' | null>(null);
  const [asking, setAsking] = useState<'restart' | 'discard' | null>(null);
  const [luck, setLuck] = useState('');
  const box = useRef<HTMLDialogElement>(null);
  useAwake();
  const wide = useWide();
  const places = spots(game.seats.length, wide);
  const art = useArt(showArt, game.seats.flatMap((s) => s.commanders));
  const alive = standing(game);
  const at = game.seats.findIndex((s) => s.id === open);
  const show = (what: 'menu' | 'finish') => { setMenu(what); setAsking(null); setLuck(''); box.current?.showModal(); };
  const close = () => box.current?.close();
  const won = alive.length === 1 ? alive[0] : null;
  return (
    <div className="counter">
      <h1 className="unseen">Life counter</h1>
      <ul className="tiles">{game.seats.map((s, i) => <Tile key={s.id} seat={s} game={game} spot={places[i]} art={art} onGame={onGame} onOpen={() => setOpen(s.id)} />)}</ul>
      <div className="bar">
        <button onClick={() => onGame(undo(game))} disabled={!game.past.length}>Undo</button>
        {alive.length <= 1 ? <button className="primary" onClick={() => show('finish')}>{won ? `${nameOf(won)} wins` : 'Nobody is left'}<small>Save the game</small></button>
          : <button className="primary" onClick={() => onGame(pass(game, Date.now()))}>End turn<small>{game.monarch === game.seats[game.active].id ? `${nameOf(game.seats[game.active])}, monarch draws` : `Turn ${game.turn}, ${nameOf(game.seats[game.active])}`}</small></button>}
        <button onClick={() => show('menu')}>Menu{game.clock && <small><RoundTime clock={game.clock} /></small>}</button>
      </div>
      {art.size > 0 && <p className="by">{credit([...art.values()])}</p>}
      {at >= 0 && <SeatSheet seat={game.seats[at]} game={game} angle={game.flat ? 0 : places[at].angle} onGame={onGame} onClose={() => setOpen(null)} />}
      <dialog ref={box} className="menu" aria-label="Game menu" onClose={() => setMenu(null)}>
        {menu === 'finish' && <><h2>Save this game</h2><LogForm seats={toSeats(game)} won={won?.id ?? null} on={game.turn} onSave={onSave} onCancel={close} /></>}
        {menu === 'menu' && (
          <>
            <h2>Turn {game.turn}</h2>
            <label className="check"><input type="checkbox" checked={game.flat} onChange={(e) => onGame({ ...game, flat: e.target.checked })} />All seats face me</label>
            <div className="row">
              <button onClick={() => setLuck(`d20: ${roll(20)}`)}>Roll a d20</button>
              <button onClick={() => setLuck(roll(2) === 1 ? 'Heads' : 'Tails')}>Flip a coin</button>
              <strong role="status">{luck}</strong>
            </div>
            <div className="row">
              <label className="field"><span>Round timer</span>
                <select value={game.clock?.minutes ?? 0} onChange={(e) => onGame(startClock(game, Number(e.target.value), Date.now()))}>
                  <option value={0}>Off</option>
                  {ROUNDS.map((n) => <option key={n} value={n}>{n} minutes</option>)}
                </select>
              </label>
              {game.clock && <><button onClick={() => onGame(toggleClock(game, Date.now()))}>{game.clock.ends === undefined ? 'Resume' : 'Pause'}</button><strong><RoundTime clock={game.clock} /></strong></>}
            </div>
            <div className="choices">
              <button className="primary" onClick={() => setMenu('finish')}>Finish and save</button>
              <button onClick={() => onGame({ ...game, open: false })}>Pause, back to decks</button>
              {asking ? (
                <div className="banner">
                  <p>{asking === 'restart' ? 'Start over with the same players? This game is not saved.' : 'Delete this game without saving it?'}</p>
                  <div className="row">
                    <button className="danger" onClick={() => { if (asking === 'discard') onDiscard(); else { onGame(again(game, roll(game.seats.length) - 1, Date.now())); close(); } }}>{asking === 'restart' ? 'Start over' : 'Delete game'}</button>
                    <button onClick={() => setAsking(null)}>Keep playing</button>
                  </div>
                </div>
              ) : (
                <>
                  <button onClick={() => setAsking('restart')}>Start over</button>
                  <button className="danger" onClick={() => setAsking('discard')}>Delete game</button>
                </>
              )}
            </div>
            <button onClick={close}>Close menu</button>
          </>
        )}
      </dialog>
    </div>
  );
}
