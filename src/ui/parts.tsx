import { useEffect, useRef, useState } from 'react';
import type { AxisKey } from '../analysis/weights';
import { costSymbols } from '../data/manaCost';
import type { Card } from '../types';

/** „1 point apart“, „12 points apart“ */
export const apart = (n: number) => `${n} ${n === 1 ? 'point' : 'points'} apart`;
export const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');

export function Meter({ value, tone }: { value: number; tone?: 'stax' }) {
  return <span className={`meter ${tone ?? ''}`} aria-hidden="true"><span style={{ width: `${value}%` }} /></span>;
}

const COLOR_NAMES: Record<string, string> = { W: 'White', U: 'Blue', B: 'Black', R: 'Red', G: 'Green', C: 'Colorless' };
export type SymbolName = 'decks' | 'pod' | 'simulate' | 'games' | 'settings' | AxisKey | 'stax' | 'bracket';

/** Zeichen aus der eingebetteten Symbolschrift, rein schmückend. */
export const Symbol = ({ name }: { name: SymbolName }) => <i className={`sym sym-${name}`} aria-hidden="true" />;

export function Pips({ colors }: { colors: string }) {
  return (
    <span className="pips" role="img" aria-label={[...colors].map((c) => COLOR_NAMES[c]).join(', ')}>
      {[...colors].map((c) => <i key={c} className={`pip pip-${c.toLowerCase()} sym sym-${c.toLowerCase()}`} />)}
    </span>
  );
}

/** Ladeanzeige: Die fünf Manasymbole leuchten der Reihe nach auf. */
export const Playing = ({ children }: { children: React.ReactNode }) => (
  <span className="playing" role="status">
    <span className="pips" aria-hidden="true">{[...'wubrg'].map((c) => <i key={c} className={`pip pip-${c} sym sym-${c}`} />)}</span>{children}
  </span>
);

const spoken = (x: string) => x.split('/').map((p) => COLOR_NAMES[p]?.toLowerCase() ?? (p === 'P' ? 'Phyrexian' : p === 'S' ? 'snow' : p)).join(' or ');

/** Die Manakosten einer Karte, gezeichnet wie auf der Karte. */
export function Cost({ card }: { card: Card }) {
  const symbols = costSymbols(card);
  if (!symbols.length) return null;
  return (
    <span className="pips manacost" role="img" aria-label={`Costs ${symbols.map(spoken).join(', ')}`}>
      {symbols.map((x, i) => {
        const [a, b] = x.split('/').map((p) => p.toLowerCase());
        const glyph = (p: string) => (/^[wubrgcps]$/.test(p) ? <i className={`sym sym-${p}`} /> : <b>{p.toUpperCase()}</b>);
        if (b === 'p') return <span key={i} className={`pip pip-${a}`}>{glyph('p')}</span>;
        return b ? <span key={i} className={`pip half half-${a} to-${b}`}>{glyph(a)}{glyph(b)}</span> : <span key={i} className={`pip pip-${/^[wubrg]$/.test(a) ? a : 'c'}`}>{glyph(a)}</span>;
      })}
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

const picture = (name: string) => `https://api.scryfall.com/cards/named?format=image&version=normal&exact=${encodeURIComponent(name)}`;

/** Zeigt die Karte groß. Das Bild kommt erst beim Antippen von Scryfall. */
function CardView({ name, onClose }: { name: string; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  useEffect(() => { box.current?.showModal(); }, []);
  return (
    <dialog ref={box} className="cardview" aria-label={name} onClose={onClose} onClick={() => box.current?.close()}>
      {state === 'failed'
        ? <p>Couldn't load {name}. Card images need an internet connection.</p>
        : <img src={picture(name)} alt={name} width={488} height={680} onLoad={() => setState('ready')} onError={() => setState('failed')} />}
      {state === 'loading' && <p className="wait">Loading {name}…</p>}
      <button autoFocus>Close</button>
    </dialog>
  );
}

/** Rückfrage, bevor etwas verloren geht. „Zurück“ und Escape heißen Nein. */
export function Ask({ title, yes, no, onYes, onNo }: { title: string; yes: string; no: string; onYes: () => void; onNo: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => { box.current?.showModal(); }, []);
  return (
    <dialog ref={box} className="ask" aria-label={title} onClose={onNo}>
      <h2>{title}</h2>
      <div className="row"><button autoFocus onClick={onNo}>{no}</button><button onClick={onYes}>{yes}</button></div>
    </dialog>
  );
}

/** Kartennamen, die sich antippen lassen. */
export function CardNames({ names, sep = ' · ', label }: { names: string[]; sep?: string; label?: string }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <>
      {names.map((n, i) => (
        // „2 Forest“ zeigt Forest. Das Trennzeichen steht im Knopf, sonst rutscht es beim Umbruch an den Anfang der nächsten Zeile.
        <span key={n}><button type="button" className="cardname" onClick={() => setOpen(n.replace(/^\d+ /, ''))}><span>{label ?? n}</span>{i < names.length - 1 && <i aria-hidden="true">{sep.trimEnd().replace(' ', '\u00a0')}</i>}</button>{' '}</span>
      ))}
      {open !== null && <CardView name={open} onClose={() => setOpen(null)} />}
    </>
  );
}

/** Teilt ein Bild über das Handy-Menü, sonst wird es gespeichert. */
export function ImageButton({ label, name, draw }: { label: string; name: string; draw: () => Promise<Blob> }) {
  const [msg, setMsg] = useState('');
  const share = async () => {
    setMsg('Drawing…');
    try {
      const file = new File([await draw()], `${name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'deck'}.png`, { type: 'image/png' });
      if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file] }); setMsg(''); return; }
      const url = URL.createObjectURL(file);
      Object.assign(document.createElement('a'), { href: url, download: file.name }).click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setMsg('Image saved');
    } catch (e) {
      if ((e as Error).name === 'AbortError') { setMsg(''); return; }
      setMsg("Couldn't share the image");
    }
    setTimeout(() => setMsg(''), 2500);
  };
  return <button disabled={msg === 'Drawing…'} onClick={() => void share()}>{msg || label}</button>;
}

/** Kopiert Text in die Zwischenablage. Geht das nicht, steht er zum Markieren da. */
export function CopyButton({ label, text }: { label: string; text: string }) {
  const [msg, setMsg] = useState('');
  const [manual, setManual] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setManual(false);
      setMsg('Copied');
      setTimeout(() => setMsg(''), 2500);
    } catch { setManual(true); }
  };
  return (
    <>
      <button onClick={() => void copy()}>{msg || label}</button>
      {manual && <textarea readOnly rows={6} value={text} aria-label="Text to copy" onFocus={(e) => e.target.select()} />}
    </>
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
