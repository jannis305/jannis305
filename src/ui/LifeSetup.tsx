import { useEffect, useState } from 'react';
import type { Player } from '../data/store';
import type { DeckView } from '../data/useAnalyses';
import { GUEST, LIMITS, nameOf, newLife, ROUNDS, startClock, type LifeGame, type NewSeat } from '../life/lifeGame';
import { identity } from './magic';
import { Stepper } from './parts';

const guest = (n: number): NewSeat => ({ id: GUEST + crypto.randomUUID(), deck: `Guest ${n}`, player: '', colors: 'C', commanders: [{ id: '', name: 'Commander' }] });
const PAIR = [{ id: '', name: 'First commander' }, { id: '', name: 'Second commander' }];

/** Wer sitzt wo? Die Decks aus dem Pod sitzen schon, Gäste brauchen kein gespeichertes Deck. */
export function LifeSetup({ views, pod, players, size, joined, onGuess, onStart, onCancel }: {
  views: DeckView[]; pod: string[]; players: Player[];
  /** So viele Plätze gibt es am Anfang, wenn noch kein Pod gewählt ist. */
  size: number;
  /** Ein gerade geschätztes Deck und der Platz des Gastes, den es ersetzt. */
  joined?: { id: string; seat: string } | null; onGuess: (seat: string, person: string) => void;
  onStart: (g: LifeGame) => void; onCancel: () => void;
}) {
  const owner = (v: DeckView) => players.find((p) => p.id === v.saved.playerId)?.name ?? '';
  const seatOf = (v: DeckView): NewSeat => ({
    id: v.saved.id, deck: v.saved.name, player: owner(v), colors: identity(v.resolved.commanders),
    commanders: v.resolved.commanders.length ? v.resolved.commanders.slice(0, 2).map((c) => ({ id: c.id, name: c.name })) : [{ id: '', name: 'Commander' }],
  });
  const [seats, setSeats] = useState<NewSeat[]>(() => {
    const own = views.filter((v) => pod.includes(v.saved.id)).map(seatOf);
    return own.length >= 2 ? own : [...own, ...Array.from({ length: size - own.length }, (_, i) => guest(i + 1))];
  });
  useEffect(() => {
    const v = joined && views.find((x) => x.saved.id === joined.id);
    if (v) setSeats((all) => all.map((s) => (s.id === joined.seat ? seatOf(v) : s)));
  }, [joined, views]);
  const [life, setLife] = useState(40);
  const [first, setFirst] = useState('');
  const [round, setRound] = useState(0);
  const free = views.filter((v) => !seats.some((s) => s.id === v.saved.id));
  const change = (id: string, patch: Partial<NewSeat>) => setSeats((all) => all.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  const move = (i: number) => setSeats((all) => all.map((s, k) => (k === i - 1 ? all[i] : k === i ? all[i - 1] : s)));
  const add = (id: string) => {
    const v = free.find((x) => x.saved.id === id);
    const names = new Set(seats.map((s) => s.deck));
    let n = 1;
    while (names.has(`Guest ${n}`)) n++;
    setSeats((all) => [...all, v ? seatOf(v) : guest(n)]);
  };
  const start = () => {
    const named = seats.map((s, i) => ({ ...s, deck: s.deck.trim() || `Guest ${i + 1}` }));
    const chosen = named.findIndex((s) => s.id === first);
    onStart(startClock(newLife(named, life, chosen >= 0 ? chosen : Math.floor(Math.random() * named.length)), round, Date.now()));
  };
  return (
    <>
      <button className="back" onClick={onCancel}>‹ Back</button>
      <header className="top"><h1>Life counter</h1></header>
      <section>
        <h2>Who sits where?</h2>
        <p className="quiet">List everyone clockwise. Put the phone in the middle of the table.</p>
        <ol className="sitting">{seats.map((s, i) => {
          const visitor = s.id.startsWith(GUEST);
          const label = nameOf(s);
          return (
            <li key={s.id}>
              {visitor ? (
                <span className="who">
                  <input aria-label={`Name of seat ${i + 1}`} value={s.deck} maxLength={30} onFocus={(e) => e.target.select()} onChange={(e) => change(s.id, { deck: e.target.value })} />
                  <label className="check"><input type="checkbox" checked={s.commanders.length > 1} onChange={(e) => change(s.id, { commanders: e.target.checked ? PAIR : PAIR.slice(0, 1).map((c) => ({ ...c, name: 'Commander' })) })} />Two commanders</label>
                  <button className="link" onClick={() => onGuess(s.id, /^Guest \d+$/.test(s.deck) ? '' : s.deck.trim())}>Estimate their deck</button>
                </span>
              ) : (
                <span className="who"><strong>{label}</strong><small>{[s.player && s.deck, s.commanders.length > 1 && 'two commanders'].filter(Boolean).join(', ')}</small></span>
              )}
              <button aria-label={`Move ${label} up`} disabled={!i} onClick={() => move(i)}>↑</button>
              <button aria-label={`Remove ${label}`} disabled={seats.length <= 2} onClick={() => setSeats((all) => all.filter((x) => x.id !== s.id))}>×</button>
            </li>
          );
        })}</ol>
        {seats.length < LIMITS.seats && (
          <label className="field"><span>Add a seat</span>
            <select value="" onChange={(e) => { if (e.target.value) add(e.target.value); }}>
              <option value="">Choose a deck or guest</option>
              <option value={GUEST}>Guest without a saved deck</option>
              {free.map((v) => <option key={v.saved.id} value={v.saved.id}>{[owner(v), v.saved.name].filter(Boolean).join(': ')}</option>)}
            </select>
          </label>
        )}
      </section>
      <section>
        <Stepper label="Starting life" value={life} min={1} max={200} step={5} onChange={setLife} />
        <label className="field"><span>Who goes first?</span>
          <select value={first} onChange={(e) => setFirst(e.target.value)}>
            <option value="">Random player</option>
            {seats.map((s) => <option key={s.id} value={s.id}>{nameOf(s)}</option>)}
          </select>
        </label>
        <label className="field"><span>Round timer</span>
          <select value={round} onChange={(e) => setRound(Number(e.target.value))}>
            <option value={0}>Off</option>
            {ROUNDS.map((n) => <option key={n} value={n}>{n} minutes</option>)}
          </select>
          <small>For tournament-style games. You can pause it in the menu.</small>
        </label>
      </section>
      <button className="primary" onClick={start}>Start game</button>
    </>
  );
}
