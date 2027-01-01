import { useState } from 'react';
import { GAMES, LAST_TURN, winTurns } from '../analysis/simulate';

const percent = (x: number) => (x > 0 && x < 0.01 ? 'under 1%' : `${Math.round(x * 100)}%`);
const when = (turn: number) => (turn >= LAST_TURN ? 'Later than Turn 15' : `Turn ${turn}`);

/** Eine Säule je Turn. Antippen zeigt die Zahlen, am Anfang steht die höchste. */
export function TurnColumns({ label, bars, last }: { label: string; bars: { turn: number; share: number; text: string }[]; /** Ab hier heißt die Säule „später“. */ last: number }) {
  const [picked, setPicked] = useState<number | null>(null);
  const top = bars.reduce((a, b) => (b.share > a.share ? b : a));
  const shown = bars.find((b) => b.turn === picked) ?? top;
  return (
    <>
      <p className="readout" aria-live="polite">{shown.text}</p>
      <div className="columns" role="group" aria-label={label}>
        {bars.map((b) => (
          <button key={b.turn} aria-label={b.text} aria-pressed={b === shown} onClick={() => setPicked(b.turn)}
            onPointerEnter={(e) => { if (e.pointerType === 'mouse') setPicked(b.turn); }}>
            <span className="plot"><span style={{ minHeight: b.share > 1e-9 ? 2 : 0, height: `${(b.share / top.share) * 100}%` }} /></span>
            <span>{b.turn >= last ? `>${last - 1}` : b.turn}</span>
          </button>
        ))}
      </div>
    </>
  );
}

/** Frühester Sieg und, ausklappbar, wie sich die Siege auf die Turns verteilen. */
export function WinChart({ wonBy }: { wonBy: number[] }) {
  const bars = winTurns(wonBy);
  if (!bars.length) return null;
  const first = bars[0];
  const games = Math.round(first.share * GAMES);
  const text = (b: typeof first) => (b.turn >= LAST_TURN ? `${when(b.turn)}: ${percent(b.share)} of games`
    : `${when(b.turn)}: ${percent(b.share)} of games win here, ${percent(b.by)} by then`);
  return (
    <>
      <p>{first.turn >= LAST_TURN ? <strong>No win by Turn 15</strong> : <><strong>Earliest win: Turn {first.turn}</strong> ({games === 1 ? '1 game' : `${games.toLocaleString('en-US')} games`} of {GAMES.toLocaleString('en-US')})</>}</p>
      <details>
        <summary>Win turn chart</summary>
        <TurnColumns label="Share of test games won in each turn" bars={bars.map((b) => ({ turn: b.turn, share: b.share, text: text(b) }))} last={LAST_TURN} />
        <p className="quiet">Win turn. Tap a column for its numbers.</p>
      </details>
    </>
  );
}
