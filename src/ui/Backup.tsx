import { useRef, useState } from 'react';
import { makeBackup, mergeBackup, readBackup } from '../data/backup';
import type { State } from '../data/store';

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** Decks und Partien als Datei sichern, z. B. für ein neues Handy. */
export function Backup({ state, onChange }: { state: State; onChange: (s: State) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [note, setNote] = useState('');

  const save = async () => {
    const file = new File([makeBackup(state)], `pod-check-${new Date().toISOString().slice(0, 10)}.json`, { type: 'application/json' });
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return; } catch (e) { if ((e as Error).name === 'AbortError') return; }
    }
    const url = URL.createObjectURL(file);
    Object.assign(document.createElement('a'), { href: url, download: file.name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    setNote('Backup saved to your downloads.');
  };
  const read = async (file: File) => {
    try {
      const r = mergeBackup(state, readBackup(await file.text()));
      onChange(r.state);
      setNote(r.decks || r.games ? `Added ${[r.decks && count(r.decks, 'deck'), r.games && count(r.games, 'game')].filter(Boolean).join(' and ')}.` : 'Everything in this backup is already here.');
    } catch { setNote("This file isn't a Pod Check backup."); }
  };
  return (
    <section>
      <h2>Backup</h2>
      <p className="quiet">Your decks and games are stored only in this browser. Save a backup before you switch phones or clear your browser data. Loading one adds what is missing and never overwrites anything.</p>
      <div className="row">
        <button onClick={() => void save()} disabled={!state.decks.length}>Save backup</button>
        <button onClick={() => input.current?.click()}>Load backup</button>
        <input ref={input} type="file" accept=".json,application/json" hidden aria-label="Backup file"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) void read(f); e.target.value = ''; }} />
      </div>
      {note && <p role="status">{note}</p>}
    </section>
  );
}
