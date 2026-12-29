import { useState } from 'react';
import type { Analysis } from '../analysis/score';
import { AXES, AXIS_LABELS } from '../analysis/weights';

export const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');

export function Meter({ value, tone }: { value: number; tone?: 'stax' }) {
  return <span className={`meter ${tone ?? ''}`} aria-hidden="true"><span style={{ width: `${value}%` }} /></span>;
}

export function MiniProfile({ a }: { a: Analysis }) {
  return (
    <span className="mini" role="img" aria-label={AXES.map((k) => `${AXIS_LABELS[k]} ${a.axes[k].score}`).join(', ')}>
      {AXES.map((k) => <span key={k}><span style={{ height: `${Math.max(4, a.axes[k].score)}%` }} /></span>)}
    </span>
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
      setMsg('Link kopiert');
      setTimeout(() => setMsg(''), 2500);
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setUrl(full);
    }
  };
  return (
    <>
      <button onClick={() => void share()}>{msg || label}</button>
      {url && <input readOnly value={url} aria-label="Link zum Kopieren" onFocus={(e) => e.target.select()} />}
    </>
  );
}
