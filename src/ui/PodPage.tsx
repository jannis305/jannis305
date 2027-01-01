import { useMemo, useState, type ReactNode } from 'react';
import { cedhCounts, tableAnswers } from '../analysis/cedh';
import { adjusted, graded } from '../analysis/score';
import { comparePod, type Verdict } from '../analysis/comparePod';
import { fairPods, otherLevels, suggestSwaps, type Lineup, type Option } from '../analysis/suggestSwaps';
import type { Game } from '../analysis/gameLog';
import type { Player } from '../data/store';
import { AXES, AXIS_LABELS, POD, type Settings } from '../analysis/weights';
import type { DeckView } from '../data/useAnalyses';
import { LAST_TURN, winTurns } from '../analysis/turns';
import { LogGame } from './LogGame';
import { SeenCards } from './SeenCards';
import { BeforeYouPlay } from './BeforeYouPlay';
import { PodTable, WinLanes } from './PodTable';
import { useArt } from './art';
import { drawPod } from './cardImage';
import { identity, toneColors, TONES, winRange } from './magic';
import { apart, CardNames, ImageButton, Playing, Stepper, Symbol } from './parts';

const VERDICT: Record<Verdict, [string, string]> = {
  ok: ['Good match', 'These decks are about equally strong.'],
  near: ['Noticeable gap', 'Playable, but not everyone starts with the same chances.'],
  far: ['Unbalanced', "At least one deck clearly doesn't fit this pod."],
};

/** Ein stärkerer Pod, der schon als Tausch oben steht, erscheint nicht noch einmal. */
function distinct(levels: ReturnType<typeof otherLevels>, swaps: Lineup[]): ReturnType<typeof otherLevels> {
  const known = new Set(swaps.map((l) => l.ids.join()));
  const fresh = (l?: Lineup) => (l && !known.has(l.ids.join()) ? l : undefined);
  return { weaker: fresh(levels.weaker), stronger: fresh(levels.stronger) };
}

function LineupCard({ title, lineup, onUse }: { title: string; lineup: Lineup; onUse: () => void }) {
  const pts = (o: Option) => adjusted(o.analysis.raw, o.adjust);
  return (
    <div className="lineup">
      <h3>{title}</h3>
      <ul>{lineup.swaps.map((x) => (
        <li key={x.from.id}><strong>{x.to.owner}</strong>: {x.to.name} ({pts(x.to)}) instead of {x.from.name} ({pts(x.from)})</li>
      ))}</ul>
      <div className="row">
        <small>{VERDICT[lineup.result.verdict][0]}, {apart(lineup.result.spread)}, average {lineup.average}</small>
        <button aria-label={`${title}: use this pod`} onClick={onUse}>Use this pod</button>
      </div>
    </div>
  );
}

/** Wer ist da? Die App sucht je Spieler ein Deck, sodass die Runde passt. */
function FairPods({ players, options, settings, start, onUse }: {
  players: Player[]; options: Option[]; settings: Settings; start: string[]; onUse: (ids: string[]) => void;
}) {
  const [here, setHere] = useState(start);
  const present = players.filter((p) => here.includes(p.id));
  const pods = useMemo(() => fairPods(players.filter((p) => here.includes(p.id)).map((p) => p.id), options, settings), [players, here, options, settings]);
  const levels = pods.map((l) => l.average);
  const title = (l: Lineup, i: number) => (i === 0 ? 'Best match' : l.average < levels[0] ? 'Fair, but weaker' : 'Fair, but stronger');
  return (
    <details className="fair">
      <summary>Find a fair pod</summary>
      <fieldset className="seats">
        <legend>Who is playing?</legend>
        <div className="chips">{players.map((p) => {
          const on = here.includes(p.id);
          return (
            <label key={p.id} className={on ? 'on' : ''}>
              <input type="checkbox" checked={on} disabled={!on && present.length >= POD.max}
                onChange={() => setHere(on ? here.filter((x) => x !== p.id) : [...here, p.id])} />
              {p.name} ({options.filter((o) => o.playerId === p.id).length})
            </label>
          );
        })}</div>
      </fieldset>
      {present.length < 2 && <p className="quiet">Choose at least two players. The number shows how many decks they have saved.</p>}
      {pods.map((l, i) => {
        const seats = l.ids.map((id) => options.find((o) => o.id === id)!);
        return (
          <div className="lineup" key={l.ids.join()}>
            <h3>{title(l, i)}</h3>
            <ul>{seats.map((o) => <li key={o.id}><strong>{o.owner}</strong>: {o.name} ({adjusted(o.analysis.raw, o.adjust)})</li>)}</ul>
            {l.result.notes.filter((n) => n.level === 'warn').map((n) => <p className="quiet" key={n.text}>{n.text}</p>)}
            <div className="row">
              <small>{VERDICT[l.result.verdict][0]}, {apart(l.result.spread)}, average {l.average}</small>
              <button aria-label={`${title(l, i)}: use this pod`} onClick={() => onUse(l.ids)}>Use this pod</button>
            </div>
          </div>
        );
      })}
    </details>
  );
}

export function PodPage({ counter, art, views, pod, players, settings, size, onSize, onPod, onOpen, onAdd, onGuess, onLog, onSimulate, games, onRefine, onSkip }: {
  counter: ReactNode; art: boolean; views: DeckView[]; pod: string[]; players: Player[]; settings: Settings;
  /** Spieler am Tisch, für die Testpartien. */
  size: number; onSize: (n: number) => void;
  onPod: (ids: string[]) => void; onOpen: (id: string) => void; onAdd: () => void; onGuess: () => void; onLog: (g: Game) => void; onSimulate: () => void;
  games: Game[]; onRefine: (id: string) => void; onSkip: (id: string, games: number) => void;
}) {
  const chosen = views.filter((v) => pod.includes(v.saved.id));
  const ready = chosen.filter((v) => v.analysis);
  const [choosing, setChoosing] = useState(chosen.length < 2);
  const options = useMemo(() => views.filter((v) => v.analysis).map((v): Option => ({
    id: v.saved.id, playerId: v.saved.playerId, owner: players.find((p) => p.id === v.saved.playerId)?.name ?? '',
    name: v.saved.name, analysis: v.analysis!, adjust: v.saved.adjust, guessed: Boolean(v.saved.guess),
  })), [views, players]);
  const { result, swaps, levels } = useMemo(() => {
    const seats = options.filter((o) => pod.includes(o.id));
    if (seats.length < 2 || seats.length !== chosen.length) return { result: null, swaps: [], levels: {} as ReturnType<typeof otherLevels> };
    const swaps = suggestSwaps(seats, options, settings);
    return { result: comparePod(seats, settings), swaps, levels: distinct(otherLevels(seats, options, settings), swaps) };
  }, [options, pod, settings, chosen.length]);
  // Die Tabelle zeigt die Decks in derselben Reihenfolge wie der Tisch.
  const seats = result ? result.ranking.map((r) => ready[r.index]) : [];
  // Ab hier zählt, wer zuerst droht und wer ohne Mana antworten kann.
  const cedh = seats.length > 0 && seats.every((v) => v.analysis && v.analysis.cedh.level !== 'no');
  const pictures = useArt(art, seats.flatMap((v) => v.resolved.commanders));
  const owner = (v: DeckView) => players.find((p) => p.id === v.saved.playerId)?.name ?? '';
  const image = result && (
    <ImageButton label="Share as image" name="pod" draw={() => drawPod({
      title: VERDICT[result.verdict][0], gap: `${result.spread} apart`, tone: toneColors(result.verdict),
      lines: [VERDICT[result.verdict][1]], foot: `Tested for ${size} players · Pod Check`,
      seats: seats.map((v) => ({
        name: v.saved.name, colors: identity(v.resolved.commanders), points: adjusted(v.analysis!.raw, v.saved.adjust),
        note: [owner(v), `Bracket ${graded(v.analysis!, v.saved.adjust).fine}`, `wins ${winRange(v.analysis!)}`].filter(Boolean).join(' · '),
        art: v.resolved.commanders.flatMap((c) => pictures.get(c.id) ?? []),
      })),
    })} />
  );
  const loose = views.filter((v) => !v.saved.playerId);
  const withDecks = players.map((p) => ({ p, decks: views.filter((v) => v.saved.playerId === p.id) })).filter((x) => x.decks.length);
  const tested = players.filter((p) => options.some((o) => o.playerId === p.id));
  const several = withDecks.some((x) => x.decks.length > 1);
  const label = (v: DeckView) => `${v.saved.name}${v.analysis ? ` (${v.saved.guess ? '≈' : ''}${adjusted(v.analysis.raw, v.saved.adjust)})` : ''}`;
  const turn = (x: number) => (x >= 16 ? '15+' : x);

  const setup = (
    <details className="setup" open={choosing} onToggle={(e) => setChoosing(e.currentTarget.open)}>
      <summary>{chosen.length} {chosen.length === 1 ? 'deck' : 'decks'}, {size} players at the table</summary>
      <fieldset className="seats">
          <legend>Which decks are playing?</legend>
          <p className="quiet">Up to {POD.max} decks. One player can bring several.</p>
          {[...withDecks.map(({ p, decks }) => ({ key: p.id, name: p.name, decks })), ...(loose.length ? [{ key: '', name: withDecks.length ? 'No player' : '', decks: loose }] : [])].map((g) => (
            <div className="seat" key={g.key} role="group" aria-label={g.name || 'Decks'}>
              {g.name && <h3>{g.name}</h3>}
              <div className="chips">
                {g.decks.map((v) => {
                  const id = v.saved.id;
                  const on = pod.includes(id);
                  return (
                    <label key={id} className={on ? 'on' : ''}>
                      <input type="checkbox" checked={on} disabled={!on && chosen.length >= POD.max}
                        onChange={() => onPod(on ? pod.filter((x) => x !== id) : [...pod, id])} />
                      {label(v)}
                    </label>
                  );
                })}
              </div>
            </div>
          ))}
        </fieldset>
          <p className="row nolist"><span>Someone without a deck list?</span><button onClick={onGuess}>Estimate their deck</button></p>
          <Stepper label="Pod size" note="Players at the table, including you" value={size} min={POD.min} max={POD.max} step={1} onChange={onSize} />
          <p className="quiet">All decks are tested for this many players. More players help decks that hit every opponent at once and slow down decks that attack.</p>
          {chosen.length !== size && chosen.length >= 3 && (
            <p className="row"><small>You picked {chosen.length} decks.</small><button onClick={() => onSize(chosen.length)}>Set pod size to {chosen.length}</button></p>
          )}
    </details>
  );

  return (
    <>
      <header className="top"><h1>Pod</h1>{counter}</header>
      {views.length === 0 ? (
        <div className="empty"><h2>No decks yet</h2><p>You need at least two to compare.</p>
          <div className="row"><button className="primary" onClick={onAdd}>Add deck</button><button onClick={onGuess}>Estimate without a list</button></div></div>
      ) : (
        setup
      )}
      {tested.length >= 2 && (
        <FairPods players={tested} options={options} settings={settings} onUse={onPod}
          start={tested.filter((p) => chosen.some((v) => v.saved.playerId === p.id)).map((p) => p.id)} />
      )}
      {views.length > 0 && chosen.length < 2 && <p className="quiet">Choose at least two decks.</p>}
      {chosen.length >= 2 && !result && <p className="quiet"><Playing>Playtesting decks…</Playing></p>}
      {result && (
        <>
          <PodTable result={result} decks={ready} art={art} onOpen={onOpen} owner={owner} />
          <section className="mtg verdict" style={TONES[result.verdict]} aria-live="polite">
            <div className="frame">
              <div className="plate"><h2>{VERDICT[result.verdict][0]}</h2></div>
              <div className="text">
                <p>{VERDICT[result.verdict][1]} The strongest and weakest are {apart(result.spread)}.</p>
                {result.notes.length > 0 && <ul>{result.notes.map((n) => <li key={n.text}>{n.text}</li>)}</ul>}
              </div>
            </div>
          </section>
          <button className="wide" onClick={onSimulate}>Simulate this pod</button>
        </>
      )}
      {chosen.length >= 2 && (
        <LogGame key={pod.join()} extra={image} onSave={onLog} seats={chosen.map((v) => ({ deckId: v.saved.id, deck: v.saved.name, player: owner(v) }))} />
      )}
      <SeenCards views={chosen} games={games} onRefine={onRefine} onSkip={onSkip} />
      {result && (
        <>
          <section><h2>Who wins when</h2><WinLanes decks={ready} /></section>
          <BeforeYouPlay seats={seats} />

          {(swaps.length > 0 || levels.weaker || levels.stronger) && (
            <section><h2>Try other decks</h2>
              {swaps.map((l, i) => <LineupCard key={l.ids.join()} title={i ? 'Or this' : l.result.verdict === 'ok' ? 'This makes a good match' : 'This helps'} lineup={l} onUse={() => onPod(l.ids)} />)}
              {levels.weaker && <LineupCard title="Weaker pod" lineup={levels.weaker} onUse={() => onPod(levels.weaker!.ids)} />}
              {levels.stronger && <LineupCard title="Stronger pod" lineup={levels.stronger} onUse={() => onPod(levels.stronger!.ids)} />}
            </section>
          )}
          {result.verdict !== 'ok' && !swaps.length && !levels.weaker && !levels.stronger && (
            <p className="quiet">{several ? "No clearly better pod is possible with these players' saved decks."
              : 'Save more than one deck per player to get swap suggestions.'}</p>
          )}

          {result.suggestions.length > 0 && (
            <section><h2>{swaps.length || levels.weaker || levels.stronger ? 'Or change the list' : 'Change the list'}</h2>{result.suggestions.map((s) => <div key={s.lead}><p>{s.lead}</p>{s.names.length > 0 && <><p><CardNames names={s.names} /></p><p className="quiet">{s.tail}</p></>}</div>)}</section>
          )}

          {cedh && (
            <section className="cedh">
              <h2>Can the table stop it?</h2>
              <p className="quiet">How likely someone else has drawn an answer that costs no mana before a deck usually wins. Extra draws and tutors come on top.</p>
              <ul className="rows">{tableAnswers(seats.map((v) => ({ list: v.resolved.cards, win: v.analysis!.sim.win[1] }))).map((chance, i) => (
                <li key={seats[i].saved.id}><p><span><strong>{seats[i].saved.name}</strong><small>Usually wins on Turn {turn(seats[i].analysis!.sim.win[1])}</small></span><b>{Math.round(chance * 100)}%</b></p></li>
              ))}</ul>
            </section>
          )}

          <section>
            <h2>Side by side</h2>
            <div className="scroll"><table className={seats.length > 4 ? 'many' : ''}>
              <thead><tr><td />{seats.map((v) => <th key={v.saved.id} scope="col"><span>{v.saved.name}</span></th>)}</tr></thead>
              <tbody>
                {AXES.map((k) => {
                  const best = Math.max(...seats.map((v) => v.analysis!.axes[k].score));
                  return <tr key={k}><th scope="row"><Symbol name={k} />{AXIS_LABELS[k]}</th>{seats.map((v) => {
                    const s = v.analysis!.axes[k].score;
                    return <td key={v.saved.id} className={s === best && seats.some((x) => x.analysis!.axes[k].score < best) ? 'best' : ''}>{s}</td>;
                  })}</tr>;
                })}
                <tr><th scope="row"><Symbol name="stax" />Stax</th>{seats.map((v) => <td key={v.saved.id}>{v.analysis!.stax.score}</td>)}</tr>
                <tr><th scope="row">Solo win</th>{seats.map((v) => <td key={v.saved.id}>T{turn(v.analysis!.sim.win[1])}</td>)}</tr>
                <tr><th scope="row">Earliest win</th>{seats.map((v) => <td key={v.saved.id}>T{turn(winTurns(v.analysis!.sim.wonBy)[0]?.turn ?? LAST_TURN)}</td>)}</tr>
                <tr><th scope="row">Answers</th>{seats.map((v) => <td key={v.saved.id}>{v.analysis!.counts.removal + v.analysis!.counts.wipes + v.analysis!.counts.counters}</td>)}</tr>
                {cedh && ['Fast mana', 'Free interaction'].map((name, i) => <tr key={name}><th scope="row">{name}</th>{seats.map((v) => <td key={v.saved.id}>{cedhCounts(v.resolved.cards)[i]}</td>)}</tr>)}
                {cedh && <tr><th scope="row">Won by Turn 4</th>{seats.map((v) => <td key={v.saved.id}>{Math.round((v.analysis!.sim.wonBy[3] ?? 0) * 100)}%</td>)}</tr>}
                <tr><th scope="row">Game Changers</th>{seats.map((v) => <td key={v.saved.id}>{v.analysis!.counts.gameChangers}</td>)}</tr>
              </tbody>
            </table></div>
          </section>
        </>
      )}
    </>
  );
}
