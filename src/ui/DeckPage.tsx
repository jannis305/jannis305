import { useState } from 'react';
import { adjusted, graded } from '../analysis/score';
import { AXES, AXIS_LABELS, DEFAULTS, MAX_ADJUST, type Settings } from '../analysis/weights';
import { BRACKET_NAMES } from '../rules/brackets';
import type { SavedDeck } from '../data/store';
import type { DeckView } from '../data/useAnalyses';
import { shareDeck } from '../settings/share';
import { Meter, ShareButton, signed } from './parts';

export function DeckPage({ view, player, settings, onBack, onEdit, onPatch, onDelete }: {
  view: DeckView; player?: string; settings: Settings; onBack: () => void; onEdit: () => void;
  onPatch: (p: Partial<SavedDeck>) => void; onDelete: () => void;
}) {
  const { saved, resolved, analysis: a } = view;
  const [confirm, setConfirm] = useState(false);
  const head = (
    <>
      <button className="back" onClick={onBack}>Alle Decks</button>
      <header className="top"><div>
        <h1>{saved.name}</h1>
        <p className="quiet">{resolved.commanders.map((c) => c.name).join(' / ') || 'Commander fehlt'}{player && ` · Deck von ${player}`}</p>
      </div></header>
    </>
  );
  if (!a) return <>{head}<p className="quiet">Deck wird durchgespielt …</p></>;

  const points = adjusted(a.raw, saved.adjust);
  const min = a.bracket.min;
  const { fine, playsLike } = graded(a, saved.adjust);
  return (
    <>
      {head}
      <section className="result">
        <div>
          <p className="big">{points}<small>/100</small></p>
          {saved.adjust !== 0 && <p className="quiet">{a.raw} berechnet, {signed(saved.adjust)} angepasst</p>}
        </div>
        <div>
          <p className="bracket">Bracket {fine}</p>
          <p className="quiet">{BRACKET_NAMES[min]}{min === 2 ? ' oder Exhibition' : ''}</p>
          {playsLike !== min && <p className="hint">Spielt sich eher wie Bracket {playsLike}</p>}
        </div>
      </section>
      {a.cardCount !== 100 && <p className="hint">Bewertet wurden {a.cardCount} statt 100 Karten.</p>}

      <section>
        <h2>Profil</h2>
        {AXES.map((k) => (
          <details key={k} className="axis">
            <summary>
              <span className="axisname">{AXIS_LABELS[k]}</span><span className="axisval">{a.axes[k].score}</span>
              <Meter value={a.axes[k].score} />
              <span className="axisnote">{a.axes[k].note}</span>
            </summary>
            {a.axes[k].drivers.length
              ? <p>Trägt am meisten bei: {a.axes[k].drivers.map((d) => d.name).join(' · ')}</p>
              : <p>Keine Karten gefunden, die diesen Wert erhöhen.</p>}
          </details>
        ))}
        <details className="axis">
          <summary>
            <span className="axisname">Stax</span><span className="axisval">{a.stax.score}</span>
            <Meter value={a.stax.score} tone="stax" />
            <span className="axisnote">{a.stax.plan ? 'Stax ist der Spielplan' : a.stax.drivers.length ? 'Einzelne Stax-Karten, kein Spielplan' : 'Kein Stax'}</span>
          </summary>
          <p>{a.stax.drivers.length ? a.stax.drivers.map((d) => d.name).join(' · ') : 'Keine Stax-Karten gefunden.'}</p>
          <p className="quiet">Zählt nur über Tempo und Siegwege in die Punkte, und erst wenn es der Spielplan ist.</p>
        </details>
      </section>

      <section>
        <h2>Anpassung</h2>
        <label className="slider">
          <span>Spielt sich stärker oder schwächer?</span><output>{signed(saved.adjust)}</output>
          <input type="range" min={-MAX_ADJUST} max={MAX_ADJUST} value={saved.adjust} onChange={(e) => onPatch({ adjust: Number(e.target.value) })} />
        </label>
        <label className="field"><span>Notiz</span>
          <input value={saved.note} maxLength={140} placeholder="z. B. spielt sich langsamer als gedacht" onChange={(e) => onPatch({ note: e.target.value })} />
        </label>
      </section>

      <section>
        <h2>Warum Bracket {min}?</h2>
        <ul className="plain">{a.bracket.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
        {min === 2 && <p className="quiet">Bracket 1 hängt von der Absicht ab und lässt sich aus einer Liste nicht erkennen.</p>}
      </section>

      {a.combos.length > 0 && (
        <section>
          <h2>Combos</h2>
          <ul className="plain">
            {a.combos.slice(0, 12).map((c) => (
              <li key={c.cards.join()}><strong>{c.cards.join(' + ')}</strong><br /><span className="quiet">{c.result}</span></li>
            ))}
          </ul>
          {a.combos.length > 12 && <p className="quiet">und {a.combos.length - 12} weitere</p>}
        </section>
      )}

      <section>
        <h2>Zahlen</h2>
        <dl className="counts">
          {([['Länder', a.counts.lands], ['Ramp', a.counts.ramp], ['Kartenvorteil', a.counts.draw], ['Tutoren', a.counts.tutors],
            ['Removal', a.counts.removal], ['Counter', a.counts.counters], ['Boardwipes', a.counts.wipes],
            ['Ø Manawert', a.counts.avgMv.toFixed(2).replace('.', ',')]] as [string, string | number][]).map(([k, v]) =>
            <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
        </dl>
        <p className="quiet">Der Gewinn-Turn kommt aus 1.500 vereinfachten Solo-Partien ohne Gegenwehr. Nutze ihn zum Vergleichen, nicht als Vorhersage.</p>
      </section>

      <div className="row">
        <button onClick={onEdit}>Liste bearbeiten</button>
        <ShareButton label="Deck teilen" title={saved.name} link={() => shareDeck({ ...saved, player })} />
        {confirm
          ? <><button className="danger" onClick={onDelete}>Wirklich löschen</button><button onClick={() => setConfirm(false)}>Behalten</button></>
          : <button onClick={() => setConfirm(true)}>Löschen</button>}
      </div>
      {JSON.stringify(settings) !== JSON.stringify(DEFAULTS) &&
        <p className="quiet">Bewertet mit deinen eigenen Gewichten.</p>}
    </>
  );
}
