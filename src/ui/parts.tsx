import { useState } from 'react';
import type { AxisKey } from '../analysis/weights';

export const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');

export function Meter({ value, tone }: { value: number; tone?: 'stax' }) {
  return <span className={`meter ${tone ?? ''}`} aria-hidden="true"><span style={{ width: `${value}%` }} /></span>;
}

const COLOR_NAMES: Record<string, string> = { W: 'White', U: 'Blue', B: 'Black', R: 'Red', G: 'Green', C: 'Colorless' };
export type SymbolName = 'decks' | 'pod' | 'games' | 'settings' | AxisKey | 'stax' | 'bracket';

/** Zeichen aus der eingebetteten Symbolschrift, rein schmückend. */
export const Symbol = ({ name }: { name: SymbolName }) => <i className={`sym sym-${name}`} aria-hidden="true" />;

export function Pips({ colors }: { colors: string }) {
  return (
    <span className="pips" role="img" aria-label={[...colors].map((c) => COLOR_NAMES[c]).join(', ')}>
      {[...colors].map((c) => <i key={c} className={`pip pip-${c.toLowerCase()} sym sym-${c.toLowerCase()}`} />)}
    </span>
  );
}

/** Liest eine getippte Zahl, auch mit Komma. Ungültiges ergibt null, zu Großes wird begrenzt. */
export function parseAmount(text: string, min: number, max: number, step: number): number | null {
  const t = text.trim().replace(',', '.').replace('−', '-');
  if (!t || !Number.isFinite(Number(t))) return null;
  const digits = step < 1 ? 10 : 1;
  return Math.min(max, Math.max(min, Math.round(Number(t) * digits) / digits)) + 0;
}

/** Betrag mit Minus und Plus. Eingetipptes gilt nach Enter oder beim Verlassen des Felds. */
export function Stepper({ label, note, unit, value, min, max, step, onChange }: {
  label: string; note?: string; unit?: string; value: number; min: number; max: number; step: number; onChange: (x: number) => void;
}) {
  const [typed, setTyped] = useState<string | null>(null);
  const shown = step < 1 ? value.toFixed(1) : String(value);
  const move = (by: number) => { const x = parseAmount(String(value + by), min, max, step); if (x !== null) onChange(x); };
  const commit = () => {
    const x = typed === null ? null : parseAmount(typed, min, max, step);
    setTyped(null);
    if (x !== null && x !== value) onChange(x);
  };
  return (
    <div className="stepper" role="group" aria-label={label}>
      <span className="what">{label}{note && <small>{note}</small>}</span>
      <button type="button" aria-label={`Decrease ${label}`} disabled={value <= min} onClick={() => move(-step)}>−</button>
      <span className="amount">
        <input type="text" inputMode={min < 0 ? 'text' : 'decimal'} aria-label={label} autoComplete="off" value={typed ?? shown}
          onFocus={(e) => e.target.select()} onChange={(e) => setTyped(e.target.value)} onBlur={commit}
          onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
        {unit && <span aria-hidden="true">{unit}</span>}
      </span>
      <button type="button" aria-label={`Increase ${label}`} disabled={value >= max} onClick={() => move(step)}>+</button>
    </div>
  );
}

/** Teilt über das Handy-Menü, sonst über die Zwischenablage. */
export function ShareButton({ label, title, link }: { label: string; title: string; link: () => Promise<string> }) {
  const [msg, setMsg] = useState('');
  const [url, setUrl] = useState('');
  const share = async () => {
    const full = location.origin + location.pathname + (await link());
    try {
      if (navigator.share) { await navigator.share({ title, url: full }); return; }
      await navigator.clipboard.writeText(full);
      setMsg('Link copied');
      setTimeout(() => setMsg(''), 2500);
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setUrl(full);
    }
  };
  return (
    <>
      <button onClick={() => void share()}>{msg || label}</button>
      {url && <input readOnly value={url} aria-label="Link to copy" onFocus={(e) => e.target.select()} />}
    </>
  );
}
