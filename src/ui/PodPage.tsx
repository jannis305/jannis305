import { useMemo } from 'react';
import { adjusted, graded } from '../analysis/score';
import { comparePod, type Verdict } from '../analysis/comparePod';
import { otherLevels, suggestSwaps, type Lineup, type Option } from '../analysis/suggestSwaps';
import type { Player } from '../data/store';
import { AXES, AXIS_LABELS, type Settings } from '../analysis/weights';
import type { DeckView } from '../data/useAnalyses';
import { Meter, signed } from './parts';

const VERDICT: Record<Verdict, [string, string]> = {
  ok: ['Passt zusammen', 'Die Decks sind ähnlich stark.'],
  near: ['Spürbarer Unterschied', 'Spielbar, aber nicht alle starten mit gleichen Chancen.'],
  far: ['Unausgewogen', 'Mindestens ein Deck fällt deutlich aus der Runde.'],
};

function LineupCard({ title, lineup, onUse }: { title: string; lineup: Lineup; onUse: () => void }) {
  const pts = (o: Option) => adjusted(o.analysis.raw, o.adjust);
  return (
    <div className="lineup">
      <h3>{title}</h3>
      <ul>{lineup.swaps.map((x) => (
        <li key={x.to.id}><strong>{x.to.owner}</strong>: {x.to.name} ({pts(x.to)}) statt {x.from.name} ({pts(x.from)})</li>
      ))}</ul>
      <div className="row">
        <small>{VERDICT[lineup.result.verdict][0]}, {lineup.result.spread} Punkte Abstand, im Schnitt {lineup.average}</small>
        <button aria-label={`${title}: übernehmen`} onClick={onUse}>Übernehmen</button>
      </div>
    </div>
  );
}

export function PodPage({ views, pod, players, settings, onPod, onOpen, onAdd }: {
  views: DeckView[]; pod: string[]; players: Player[]; settings: Settings;
  onPod: (ids: string[]) => void; onOpen: (id: string) => void; onAdd: () => void;
}) {
  const chosen = views.filter((v) => pod.includes(v.saved.id));
  const ready = chosen.filter((v) => v.analysis);
  const options = useMemo(() => views.filter((v) => v.analysis).map((v): Option => ({
    id: v.saved.id, playerId: v.saved.playerId, owner: players.find((p) => p.id === v.saved.playerId)?.name ?? '',
    name: v.saved.name, analysis: v.analysis!, adjust: v.saved.adjust,
  })), [views, players]);
  const { result, swaps, levels } = useMemo(() => {
    const seats = options.filter((o) => pod.includes(o.id));
    if (seats.length < 2 || seats.length !== chosen.length) return { result: null, swaps: [], levels: {} as ReturnType<typeof otherLevels> };
    return { result: comparePod(seats, settings), swaps: suggestSwaps(seats, options, settings), levels: otherLevels(seats, options, settings) };
  }, [options, pod, settings, chosen.length]);
  const loose = views.filter((v) => !v.saved.playerId);
  const withDecks = players.map((p) => ({ p, decks: views.filter((v) => v.saved.playerId === p.id) })).filter((x) => x.decks.length);
  const several = withDecks.some((x) => x.decks.length > 1);
  const label = (v: DeckView) => `${v.saved.name}${v.analysis ? ` (${adjusted(v.analysis.raw, v.saved.adjust)})` : ''}`;
  const turn = (x: number) => (x >= 16 ? '15+' : x);

  return (
    <>
      <header className="top"><h1>Runde</h1></header>
      {views.length === 0 ? (
        <div className="empty"><h2>Noch keine Decks</h2><p>Für einen Vergleich brauchst du mindestens zwei.</p>
          <button className="primary" onClick={onAdd}>Deck hinzufügen</button></div>
      ) : (
        <fieldset className="seats">
          <legend>Wer spielt was?</legend>
          {withDecks.map(({ p, decks }) => {
            const current = decks.find((v) => pod.includes(v.saved.id))?.saved.id ?? '';
            return (
              <label key={p.id} className={current ? 'on' : ''}><span>{p.name}</span>
                <select value={current} disabled={!current && chosen.length >= 6}
                  onChange={(e) => onPod([...pod.filter((id) => !decks.some((v) => v.saved.id === id)), ...(e.target.value ? [e.target.value] : [])])}>
                  <option value="">Spielt nicht mit</option>
                  {decks.map((v) => <option key={v.saved.id} value={v.saved.id}>{label(v)}</option>)}
                </select>
              </label>
            );
          })}
          {loose.length > 0 && <div className="chips">
            {loose.map((v) => {
              const id = v.saved.id;
              const on = pod.includes(id);
              return (
                <label key={id} className={on ? 'on' : ''}>
                  <input type="checkbox" checked={on} disabled={!on && chosen.length >= 6}
                    onChange={() => onPod(on ? pod.filter((x) => x !== id) : [...pod, id])} />
                  {label(v)}
                </label>
              );
            })}
          </div>}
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
                      <small>{options.find((o) => o.id === v.saved.id)?.owner && `${options.find((o) => o.id === v.saved.id)!.owner} · `}Bracket {graded(v.analysis!, v.saved.adjust).fine} · {signed(r.delta)} zu den anderen</small></span>
                    <Meter value={r.points} />
                  </button>
                </li>
              );
            })}
          </ol>

          {(swaps.length > 0 || levels.weaker || levels.stronger) && (
            <section><h2>Andere Decks probieren</h2>
              {swaps.map((l, i) => <LineupCard key={l.ids.join()} title={i ? 'Oder so' : l.result.verdict === 'ok' ? 'So passt die Runde' : 'So wird es besser'} lineup={l} onUse={() => onPod(l.ids)} />)}
              {levels.weaker && <LineupCard title="Schwächere Runde" lineup={levels.weaker} onUse={() => onPod(levels.weaker!.ids)} />}
              {levels.stronger && <LineupCard title="Stärkere Runde" lineup={levels.stronger} onUse={() => onPod(levels.stronger!.ids)} />}
            </section>
          )}
          {result.verdict !== 'ok' && !swaps.length && !levels.weaker && !levels.stronger && (
            <p className="quiet">{several ? 'Mit den gespeicherten Decks dieser Spieler findet sich keine deutlich bessere Runde.'
              : 'Speichere mehrere Decks pro Spieler, dann schlägt dir die App passende Wechsel vor.'}</p>
          )}

          {result.notes.length > 0 && (
            <section><h2>Worauf achten?</h2>
              <ul className="notes">{result.notes.map((n) => <li key={n.text} className={n.level}>{n.text}</li>)}</ul>
            </section>
          )}
          {result.suggestions.length > 0 && (
            <section><h2>Oder die Liste ändern</h2>{result.suggestions.map((s) => <p key={s}>{s}</p>)}</section>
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
                    return <td key={v.saved.id} className={s === best && ready.some((x) => x.analysis!.axes[k].score < best) ? 'best' : ''}>{s}</td>;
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
