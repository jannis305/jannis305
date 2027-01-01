import { useEffect, useRef, useState } from 'react';
import type { PodGame, SeatState, Win } from '../analysis/podGame';
import { frame } from './magic';
import { Pips } from './parts';

export interface Watched { number: number; game: PodGame; seats: { name: string; bot: boolean; colors: string }[] }
const START: SeatState = { life: 40, creatures: 0, hand: 7, out: false };
const WAY: Record<Win, string> = { combo: 'with a combo', card: 'with a card that ends the game', drain: 'by draining the table', turns: 'with endless extra turns', damage: 'with damage' };
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Plätze im Uhrzeigersinn auf zwei Spalten: rechts hinunter, links wieder hinauf. */
export function clockwise(n: number): number[] {
  const order: number[] = [];
  for (let row = 0; order.length < n; row++) { const left = row ? n - row : 0, right = row + 1; order.push(left); if (right !== left && order.length < n) order.push(right); }
  return order;
}

/** Eine einzelne Partie, Zug für Zug. */
export function PodReplay({ watched: { number, game, seats }, onAnother, onClose }: { watched: Watched; onAnother: () => void; onClose: () => void }) {
  const [step, setStep] = useState(0);
  const last = game.log.length;
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => { setStep(0); top.current?.scrollIntoView(); }, [game]);
  const at = Math.min(step, last);
  const now = at ? game.log[at - 1] : null;
  const after = now?.after ?? seats.map(() => START), before = at > 1 ? game.log[at - 2].after : seats.map(() => START);
  const first = seats[game.log[0].seat].name;
  const stax = after.flatMap((s, i) => (s.stax ? [`${s.stax.join(', ')} (${seats[i].name})`] : []));
  const over = at === last, feared = after.findIndex((s) => s.feared);
  return (
    <div ref={top}>
      <button className="back" onClick={onClose}>‹ Simulate</button>
      <header className="top"><h1>Game {number}</h1><button onClick={onAnother}>Another game</button></header>
      <ol className="arena">{clockwise(seats.length).map((i) => {
        const s = after[i], change = s.life - before[i].life;
        const state = s.out ? 'out' : [now?.seat === i && 'active', s.locked && 'locked'].filter(Boolean).join(' ');
        return (
          <li key={i} className={state} style={frame(seats[i].colors)} aria-current={now?.seat === i && !s.out ? 'true' : undefined}>
            <span className="kind">{s.locked ? <small>Locked out</small> : <><Pips colors={seats[i].colors} />{seats[i].bot && <small>Bot</small>}</>}</span>
            <strong>{seats[i].name}</strong>
            {s.out ? <span className="gone">Out on Turn {game.out[i]}</span> : (
              <>
                <span className="lifenow" role="img" aria-label={`${s.life} life${change ? `, ${change > 0 ? 'gained' : 'lost'} ${Math.abs(change)}` : ''}`}>{s.life}{change !== 0 && <small>{change > 0 ? `+${change}` : `−${-change}`}</small>}</span>
                <small>{count(s.creatures, 'creature', 'creatures')}, {count(s.hand, 'card', 'cards')}</small>
              </>
            )}
          </li>
        );
      })}</ol>
      <p className="feared">{feared < 0 || over ? <>&nbsp;</> : <>Top threat: <strong>{seats[feared].name}</strong></>}</p>
      <div className="steps">
        <button disabled={!at} onClick={() => setStep(at - 1)}>Back</button>
        <button className="primary" disabled={over} onClick={() => setStep(at + 1)}>Next turn</button>
      </div>
      <input className="scrub" type="range" min={0} max={last} value={at} aria-label="Jump to a turn" aria-valuetext={now ? `Turn ${now.turn}, ${seats[now.seat].name}` : 'Start'} onChange={(e) => setStep(Number(e.target.value))} />
      <section className="happens" aria-live="polite">
        <h2>{now ? `Turn ${now.turn}: ${seats[now.seat].name}` : 'Start'}</h2>
        {over && <p className="banner"><strong>{game.winner < 0 ? `Nobody has won by Turn ${game.turn}` : `${seats[game.winner].name} wins on Turn ${game.turn} ${WAY[game.how]}`}</strong></p>}
        {!now ? <p>{first} goes first. Everyone starts with 40 life and 7 cards.</p>
          : now.events.length ? <ul className="plain">{now.events.map((e, i) => <li key={i}>{e}</li>)}</ul> : <p className="quiet">Nothing</p>}
        {stax.length > 0 && !over && <p className="quiet">Stax in play: {stax.join('. ')}</p>}
      </section>
    </div>
  );
}
