import { useState } from 'react';
import { adjusted, graded, normalizeAxes } from '../analysis/score';
import { AXES, AXIS_LABELS, DEFAULTS, FINES, FINE_LABELS, type Settings } from '../analysis/weights';
import type { State } from '../data/store';
import type { DeckView } from '../data/useAnalyses';
import { RULES_DATE, RULES_URL } from '../rules/brackets';
import { shareProfile } from '../settings/share';
import { ShareButton } from './parts';

const factor = (x: number) => (x === 0 ? 'aus' : `${x.toFixed(1).replace('.', ',')}×`);
const day = (iso: string) => iso.split('-').reverse().join('.');

function Slider({ label, shown, value, max, step, min = 0, onChange }: {
  label: string; shown: string; value: number; max: number; step: number; min?: number; onChange: (x: number) => void;
}) {
  return (
    <label className="slider"><span>{label}</span><output>{shown}</output>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

export function SettingsPage({ state, views, dataDate, onChange }: {
  state: State; views: DeckView[]; dataDate: string; onChange: (p: Partial<State>) => void;
}) {
  const s = state.settings;
  const [name, setName] = useState('');
  const [previewId, setPreviewId] = useState('');
  const set = (p: Partial<Settings>) => onChange({ settings: { ...s, ...p } });
  const share = normalizeAxes(s.axes);
  const ready = views.filter((v) => v.analysis);
  const preview = ready.find((v) => v.saved.id === previewId) ?? ready[0];
  const profileName = name.trim();
  const changed = JSON.stringify(s) !== JSON.stringify(DEFAULTS);

  return (
    <>
      <header className="top"><h1>Einstellungen</h1>
        <button disabled={!changed} onClick={() => set(structuredClone(DEFAULTS))}>Auf Standard zurücksetzen</button></header>

      {preview && (
        <div className="preview">
          <span className="points">{adjusted(preview.analysis!.raw, preview.saved.adjust)}</span>
          <label><span>Vorschau</span>
            <select value={preview.saved.id} onChange={(e) => setPreviewId(e.target.value)}>
              {ready.map((v) => <option key={v.saved.id} value={v.saved.id}>{v.saved.name}</option>)}
            </select></label>
          <span>Bracket {graded(preview.analysis!, preview.saved.adjust).fine}</span>
        </div>
      )}

      <section>
        <h2>Was zählt wie viel?</h2>
        <p className="quiet">Die Anteile ergeben zusammen immer 100 %.</p>
        {AXES.map((k) => <Slider key={k} label={AXIS_LABELS[k]} shown={`${Math.round(share[k] * 100)} %`} value={s.axes[k]} max={100} step={5}
          onChange={(x) => set({ axes: { ...s.axes, [k]: x } })} />)}
      </section>

      <section>
        <h2>Stax</h2>
        <Slider label="Einfluss auf die Punkte" shown={factor(s.stax)} value={s.stax} max={2} step={0.1} onChange={(stax) => set({ stax })} />
        <label className="check"><input type="checkbox" checked={s.staxWarning} onChange={(e) => set({ staxWarning: e.target.checked })} />
          In der Runde vor Stax-Decks warnen</label>
      </section>

      <section>
        <h2>Feinregler</h2>
        {FINES.map((k) => <Slider key={k} label={FINE_LABELS[k]} shown={factor(s.fine[k])} value={s.fine[k]} max={2} step={0.1}
          onChange={(x) => set({ fine: { ...s.fine, [k]: x } })} />)}
      </section>

      <section>
        <h2>Ab wann passt eine Runde nicht?</h2>
        <Slider label="Passt bis" shown={`${s.ok} Punkte Abstand`} value={s.ok} min={3} max={30} step={1} onChange={(ok) => set({ ok, far: Math.max(s.far, ok + 1) })} />
        <Slider label="Unausgewogen über" shown={`${s.far} Punkte Abstand`} value={s.far} min={5} max={50} step={1} onChange={(far) => set({ far, ok: Math.min(s.ok, far - 1) })} />
      </section>

      <section>
        <h2>Regler-Profile</h2>
        <p className="quiet">Speichere deine Regler, um zwischen Runden zu wechseln oder sie mit Freunden zu teilen.</p>
        {state.profiles.map((p) => (
          <div className="profile" key={p.name}><strong>{p.name}</strong>
            <span className="row">
              <button onClick={() => set(p.settings)}>Laden</button>
              <ShareButton label="Teilen" title={p.name} link={() => shareProfile(p)} />
              <button onClick={() => onChange({ profiles: state.profiles.filter((x) => x !== p) })}>Entfernen</button>
            </span></div>
        ))}
        <form className="row" onSubmit={(e) => {
          e.preventDefault();
          if (!profileName) return;
          onChange({ profiles: [...state.profiles.filter((p) => p.name !== profileName), { name: profileName, settings: s }] });
          setName('');
        }}>
          <input aria-label="Name des Profils" value={name} maxLength={40} placeholder="Unsere Runde" onChange={(e) => setName(e.target.value)} />
          <button disabled={!profileName}>{state.profiles.some((p) => p.name === profileName) ? 'Profil ersetzen' : 'Profil speichern'}</button>
        </form>
      </section>

      <footer className="quiet">
        <p>Bracket-Regeln vom <a href={RULES_URL}>{day(RULES_DATE)}</a>. Das Mindest-Bracket ändert sich durch deine Regler nicht.</p>
        <p>Kartendaten von Scryfall{dataDate && `, Stand ${day(dataDate)}`}. Combos von Commander Spellbook. Deine Decks bleiben auf diesem Gerät.</p>
        <p>Inoffizielles Fanprojekt, nicht von Wizards of the Coast unterstützt.</p>
      </footer>
    </>
  );
}
