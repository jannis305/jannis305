import { graded } from '../analysis/score';
import { comparePod, type Verdict } from '../analysis/comparePod';
import { AXES, AXIS_LABELS, type Settings } from '../analysis/weights';
import type { DeckView } from '../data/useAnalyses';
import { Meter, signed } from './parts';

const VERDICT: Record<Verdict, [string, string]> = {
  ok: ['Passt zusammen', 'Die Decks sind ähnlich stark.'],
  near: ['Spürbarer Unterschied', 'Spielbar, aber nicht alle starten mit gleichen Chancen.'],
  far: ['Unausgewogen', 'Mindestens ein Deck fällt deutlich aus der Runde.'],
};

export function PodPage({ views, pod, settings, onPod, onOpen, onAdd }: {
  views: DeckView[]; pod: string[]; settings: Settings;
  onPod: (ids: string[]) => void; onOpen: (id: string) => void; onAdd: () => void;
}) {
  const chosen = views.filter((v) => pod.includes(v.saved.id));
  const ready = chosen.filter((v) => v.analysis);
  const result = ready.length >= 2 && ready.length === chosen.length
    ? comparePod(ready.map((v) => ({ name: v.saved.name, analysis: v.analysis!, adjust: v.saved.adjust })), settings) : null;
  const turn = (x: number) => (x >= 16 ? '15+' : x);

  return (
    <>
      <header className="top"><h1>Runde</h1></header>
      {views.length === 0 ? (
        <div className="empty"><h2>Noch keine Decks</h2><p>Für einen Vergleich brauchst du mindestens zwei.</p>
          <button className="primary" onClick={onAdd}>Deck hinzufügen</button></div>
      ) : (
        <fieldset className="chips">
          <legend>Wer spielt mit?</legend>
          {views.map(({ saved }) => {
            const on = pod.includes(saved.id);
            return (
              <label key={saved.id} className={on ? 'on' : ''}>
                <input type="checkbox" checked={on} disabled={!on && chosen.length >= 6}
                  onChange={() => onPod(on ? pod.filter((x) => x !== saved.id) : [...pod, saved.id])} />
                {saved.name}
              </label>
            );
          })}
        </fieldset>
      )}
      {views.length > 0 && chosen.length < 2 && <p className="quiet">Wähle mindestens zwei Decks aus.</p>}
      {chosen.length >= 2 && !result && <p className="quiet">Decks werden durchgespielt …</p>}
      {result && (
        <>
          <section className={`verdict ${result.verdict}`} aria-live="polite">
            <h2>{VERDICT[result.verdict][0]}</h2>
            <p>{VERDICT[result.verdict][1]} Zwischen dem stärksten und dem schwächsten liegen {result.spread} Punkte.</p>
          </section>

          <ol className="ranking">
            {result.ranking.map((r) => {
              const v = ready[r.index];
              return (
                <li key={v.saved.id}>
                  <button onClick={() => onOpen(v.saved.id)}>
                    <span className="points">{r.points}</span>
                    <span className="who"><strong>{v.saved.name}</strong>
                      <small>Bracket {graded(v.analysis!, v.saved.adjust).fine} · {signed(r.delta)} zum Rest der Runde</small></span>
                    <Meter value={r.points} />
                  </button>
                </li>
              );
            })}
          </ol>

          {result.notes.length > 0 && (
            <section><h2>Worauf achten?</h2>
              <ul className="notes">{result.notes.map((n) => <li key={n.text} className={n.level}>{n.text}</li>)}</ul>
            </section>
          )}
          {result.suggestions.length > 0 && (
            <section><h2>So wird es ausgeglichener</h2>{result.suggestions.map((s) => <p key={s}>{s}</p>)}</section>
          )}

          <section>
            <h2>Im Vergleich</h2>
            <div className="scroll"><table>
              <thead><tr><td />{ready.map((v) => <th key={v.saved.id} scope="col">{v.saved.name}</th>)}</tr></thead>
              <tbody>
                {AXES.map((k) => {
                  const best = Math.max(...ready.map((v) => v.analysis!.axes[k].score));
                  return <tr key={k}><th scope="row">{AXIS_LABELS[k]}</th>{ready.map((v) => {
                    const s = v.analysis!.axes[k].score;
                    return <td key={v.saved.id} className={s === best ? 'best' : ''}>{s}</td>;
                  })}</tr>;
                })}
                <tr><th scope="row">Stax</th>{ready.map((v) => <td key={v.saved.id}>{v.analysis!.stax.score}</td>)}</tr>
                <tr><th scope="row">Gewinn solo</th>{ready.map((v) => <td key={v.saved.id}>T{turn(v.analysis!.sim.win[1])}</td>)}</tr>
                <tr><th scope="row">Removal, Counter</th>{ready.map((v) => <td key={v.saved.id}>{v.analysis!.counts.removal + v.analysis!.counts.wipes + v.analysis!.counts.counters}</td>)}</tr>
                <tr><th scope="row">Game Changer</th>{ready.map((v) => <td key={v.saved.id}>{v.analysis!.counts.gameChangers}</td>)}</tr>
              </tbody>
            </table></div>
          </section>
        </>
      )}
    </>
  );
}
