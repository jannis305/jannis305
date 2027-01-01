import { useEffect, useState } from 'react';
import { adjusted, graded, normalizeAxes } from '../analysis/score';
import { AXES, AXIS_LABELS, countChanges, DEFAULTS, FINES, FINE_LABELS, type Settings } from '../analysis/weights';
import type { State } from '../data/store';
import type { DeckView } from '../data/useAnalyses';
import { RULES_DATE, RULES_URL } from '../rules/brackets';
import { shareDecks, shareProfile } from '../settings/share';
import type { CardIndex } from '../import/resolve';
import { Backup } from './Backup';
import { Ask, ShareButton, Stepper } from './parts';

const factor = (x: number) => (x === 0 ? 'off' : `${x.toFixed(1)}×`);
const day = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('en-US', { dateStyle: 'medium' });

function Slider({ label, shown, value, max, step, min = 0, onChange }: {
  label: string; shown: string; value: number; max: number; step: number; min?: number; onChange: (x: number) => void;
}) {
  return (
    <label className="slider"><span>{label}</span><output>{shown}</output>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

export function SettingsPage({ state, views, dataDate, index, onChange }: {
  state: State; views: DeckView[]; dataDate: string; index: CardIndex | null; onChange: (p: Partial<State>) => void;
}) {
  const live = state.settings;
  // Ein Entwurf gilt erst nach der Bestätigung.
  const [draft, setDraft] = useState<Settings | null>(null);
  const liveAxes = JSON.stringify(live.axes);
  useEffect(() => setDraft(null), [liveAxes]);
  const s = draft ?? live;
  const changes = countChanges(s, live);
  const [name, setName] = useState('');
  const [previewId, setPreviewId] = useState('');
  const set = (p: Partial<Settings>) => setDraft({ ...s, ...p });
  /** Regler gelten sofort. Nur die obersten Beträge, Zurücksetzen und Profile fragen nach. */
  const setNow = (p: Partial<Settings>) => { onChange({ settings: { ...live, ...p } }); setDraft((d) => d && { ...d, ...p }); };
  const share = normalizeAxes(s.axes);
  const tuned = FINES.filter((k) => s.fine[k] !== 1);
  const ready = views.filter((v) => v.analysis);
  const preview = ready.find((v) => v.saved.id === previewId) ?? ready[0];
  const profileName = name.trim();
  const before = preview && adjusted(preview.analysis!.raw, preview.saved.adjust);
  const next = preview && (changes ? preview.rate?.(s) : null) || preview?.analysis;
  const after = preview && adjusted(next!.raw, preview.saved.adjust);

  const [resetting, setResetting] = useState(false);
  return (
    <>
      <header className="top"><h1>Settings</h1>
        <button disabled={!countChanges(s, DEFAULTS)} onClick={() => setResetting(true)}>Reset to defaults</button></header>
      {resetting && <Ask title="Reset your weights and limits?" yes="Reset" no="Keep mine" onNo={() => setResetting(false)} onYes={() => { setResetting(false); set(structuredClone(DEFAULTS)); }} />}

      {preview && (
        <div className="preview">
          <span className="points">{before !== after && <small>{before} → </small>}{after}</span>
          <label><span>Preview</span>
            <select value={preview.saved.id} onChange={(e) => setPreviewId(e.target.value)}>
              {ready.map((v) => <option key={v.saved.id} value={v.saved.id}>{v.saved.name}</option>)}
            </select></label>
          <span>Bracket {graded(next!, preview.saved.adjust).fine}</span>
        </div>
      )}

      <section>
        <h2>What counts how much?</h2>
        <p className="quiet">Amounts are converted so that they always add up to 100%.</p>
        {AXES.map((k) => <Stepper key={k} label={AXIS_LABELS[k]} value={s.axes[k]} min={0} max={100} step={5}
          note={[`${Math.round(share[k] * 100)}% of the score`, s.axes[k] !== live.axes[k] && `was ${live.axes[k]}`].filter(Boolean).join(', ')}
          onChange={(x) => set({ axes: { ...s.axes, [k]: x } })} />)}
      </section>

      <section>
        <h2>Stax</h2>
        <Slider label="Effect on the score" shown={factor(s.stax)} value={s.stax} max={2} step={0.1} onChange={(stax) => setNow({ stax })} />
        <label className="check"><input type="checkbox" checked={s.staxWarning} onChange={(e) => setNow({ staxWarning: e.target.checked })} />
          Warn about stax decks in a pod</label>
      </section>

      <section>
        <h2>Commander</h2>
        <Slider label="Effect on the score" shown={factor(s.commander)} value={s.commander} max={2} step={0.1} onChange={(commander) => setNow({ commander })} />
      </section>

      <section>
        <details>
          <summary><h2>Fine-tuning</h2></summary>
          <p className="quiet">{tuned.length ? `Changed: ${tuned.map((k) => `${FINE_LABELS[k]} ${factor(s.fine[k])}`).join(', ')}` : 'How much single card groups count, such as removal or tutors.'}</p>
          {FINES.map((k) => <Slider key={k} label={FINE_LABELS[k]} shown={factor(s.fine[k])} value={s.fine[k]} max={2} step={0.1}
            onChange={(x) => setNow({ fine: { ...s.fine, [k]: x } })} />)}
        </details>
      </section>

      <section>
        <h2>When is a pod a bad match?</h2>
        <Slider label="Good match up to" shown={`${s.ok} points apart`} value={s.ok} min={3} max={30} step={1} onChange={(ok) => setNow({ ok, far: Math.max(s.far, ok + 1) })} />
        <Slider label="Unbalanced above" shown={`${s.far} points apart`} value={s.far} min={5} max={50} step={1} onChange={(far) => setNow({ far, ok: Math.min(s.ok, far - 1) })} />
      </section>

      <section>
        <h2>Weight presets</h2>
        <p className="quiet">Save your weights to switch between playgroups or share them with friends.</p>
        {state.profiles.map((p) => (
          <div className="profile" key={p.name}><strong>{p.name}</strong>
            <span className="row">
              <button onClick={() => set(p.settings)}>Load</button>
              <ShareButton label="Share" title={p.name} link={() => shareProfile(p)} />
              <button onClick={() => onChange({ profiles: state.profiles.filter((x) => x !== p) })}>Remove</button>
            </span></div>
        ))}
        <form className="row" onSubmit={(e) => {
          e.preventDefault();
          if (!profileName) return;
          onChange({ profiles: [...state.profiles.filter((p) => p.name !== profileName), { name: profileName, settings: s }] });
          setName('');
        }}>
          <input aria-label="Preset name" value={name} maxLength={40} placeholder="Our playgroup" onChange={(e) => setName(e.target.value)} />
          <button disabled={!profileName}>{state.profiles.some((p) => p.name === profileName) ? 'Replace preset' : 'Save preset'}</button>
        </form>
      </section>

      <section>
        <h2>Artwork</h2>
        <label className="check"><input type="checkbox" checked={state.art} onChange={(e) => onChange({ art: e.target.checked })} />
          Show commander artwork</label>
        <p className="quiet">Loads about 60 KB per commander from Scryfall, once. After that it works offline.</p>
      </section>

      <Backup state={state} onChange={onChange} />
      {index && views.length > 1 && (
        <section>
          <h2>Share with your group</h2>
          <p className="quiet">One link with every deck and its player. Friends who already have a deck only get the new list.</p>
          <div className="row"><ShareButton label={`Share all ${views.length} decks`} title="Our decks" link={() => shareDecks(views.map((v) => ({ ...v.saved, player: state.players.find((p) => p.id === v.saved.playerId)?.name, resolved: v.resolved })), index)} /></div>
        </section>
      )}

      <footer className="quiet">
        <p>Bracket rules from <a href={RULES_URL}>{day(RULES_DATE)}</a>. Your weights never change the minimum bracket.</p>
        <p>Commander strength from how players label their decks on EDHREC. Card data from Scryfall{dataDate && `, as of ${day(dataDate)}`}. Combos from Commander Spellbook. Your decks stay on this device. When you tap a card name, its picture comes from Scryfall (about 100 KB). Card names the app doesn't know are looked up there, and estimated decks load a typical list from EDHREC by commander name.</p>
        <p>Pod Check is unofficial Fan Content permitted under the <a href="https://company.wizards.com/en/legal/fancontentpolicy">Fan Content Policy</a>. Not approved or endorsed by Wizards. Portions of the materials used are property of Wizards of the Coast. ©Wizards of the Coast LLC.</p>
        <p>Symbols from the Mana font by Andrew Gioia. Typefaces: Grenze by Omnibus-Type and Alegreya Sans by Huerta Tipográfica.</p>
      </footer>

      {changes > 0 && (
        <div className="confirm" role="alert">
          <p><strong>Do you really want to change this?</strong> {changes === 1 ? '1 change affects' : `${changes} changes affect`} how all decks and pods are rated.</p>
          <div className="row">
            <button onClick={() => setDraft(null)}>Keep as it was</button>
            <button className="primary" onClick={() => { onChange({ settings: s }); setDraft(null); }}>Yes, change it</button>
          </div>
        </div>
      )}
    </>
  );
}
