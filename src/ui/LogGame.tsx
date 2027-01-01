import { useState, type ReactNode } from 'react';
import type { Game } from '../analysis/gameLog';
import { Stepper } from './parts';

const pad = (n: number) => String(n).padStart(2, '0');
/** Heutiger Tag in der Zeitzone des Handys. */
const today = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Wer hat gewonnen, und wann? Der Lebenspunkte-Zähler füllt beides vor. */
export function LogForm({ seats, won = null, on = 8, onSave, onCancel }: {
  seats: Game['seats']; won?: string | null; on?: number; onSave: (g: Game) => void; onCancel: () => void;
}) {
  const [winner, setWinner] = useState<string | null>(won);
  const [turn, setTurn] = useState(on);
  const [known, setKnown] = useState(true);
  const picked = winner !== null && (winner === '' || seats.some((s) => s.deckId === winner));
  return (
    <form className="log" onSubmit={(e) => {
      e.preventDefault();
      if (!picked) return;
      onSave({ id: crypto.randomUUID(), date: today(), seats, winner: winner!, turn: winner && known ? turn : 0 });
    }}>
      <fieldset className="chips">
        <legend>Who won?</legend>
        {[...seats, { deckId: '', deck: 'Nobody', player: '' }].map((s) => (
          <label key={s.deckId} className={winner === s.deckId ? 'on' : ''}>
            <input type="radio" name="winner" checked={winner === s.deckId} onChange={() => setWinner(s.deckId)} />{s.deck}{s.player && ` (${s.player})`}
          </label>
        ))}
      </fieldset>
      {winner && (
        <>
          <Stepper label="Winning turn" value={turn} min={1} max={40} step={1} onChange={(x) => { setTurn(x); setKnown(true); }} />
          <label className="check"><input type="checkbox" checked={!known} onChange={(e) => setKnown(!e.target.checked)} />I don't remember the turn</label>
        </>
      )}
      <div className="row"><button className="primary" disabled={!picked}>Save game</button><button type="button" onClick={onCancel}>Cancel</button></div>
    </form>
  );
}

/** Trägt eine echte Partie mit den gewählten Decks ein. */
export function LogGame({ seats, extra, onSave }: { seats: Game['seats']; extra?: ReactNode; onSave: (g: Game) => void }) {
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  if (open) return <LogForm seats={seats} onCancel={() => setOpen(false)} onSave={(g) => { onSave(g); setOpen(false); setSaved(true); }} />;
  return (
    <p className="row">
      <button onClick={() => { setOpen(true); setSaved(false); }}>Log a real game</button>
      {extra}
      {saved && <small role="status">Saved under Games</small>}
    </p>
  );
}
