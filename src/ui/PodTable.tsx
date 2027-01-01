import { graded } from '../analysis/score';
import type { PodResult } from '../analysis/comparePod';
import { winTurns } from '../analysis/turns';
import type { DeckView } from '../data/useAnalyses';
import { credit, Picture, useArt } from './art';
import { frame, identity, winRange } from './magic';
import { Pips, signed } from './parts';

/** Der Tisch von oben: ein Platz je Deck, das stärkste zuerst, in der Mitte der Abstand. */
export function PodTable({ result, decks, art: showArt, owner, onOpen }: {
  result: PodResult; decks: DeckView[]; art: boolean; owner: (v: DeckView) => string; onOpen: (id: string) => void;
}) {
  const art = useArt(showArt, decks.flatMap((v) => v.resolved.commanders));
  return (
    <>
    <div className={`table ${result.verdict}`}>
      <ol>
        {result.ranking.map((r) => {
          const v = decks[r.index];
          const colors = identity(v.resolved.commanders);
          const works = v.resolved.commanders.flatMap((c) => art.get(c.id) ?? []);
          return (
            <li key={v.saved.id}>
              <button className={works.length ? 'pictured' : undefined} style={frame(colors)} onClick={() => onOpen(v.saved.id)}>
                <Picture works={works} />
                <Pips colors={colors} />
                <span className="score">{v.saved.guess && '≈'}{r.points}</span>
                <strong>{v.saved.name}</strong>
                <small>{[owner(v), `Bracket ${graded(v.analysis!, v.saved.adjust).fine}`, v.analysis!.cedh.level === 'yes' && 'cEDH'].filter(Boolean).join(' · ')}</small>
                <small>{signed(r.delta)} vs. {result.ranking.length === 2 ? 'the other' : 'the others'}</small>
              </button>
            </li>
          );
        })}
      </ol>
      <p className="gap"><strong>{result.spread}</strong> apart</p>
    </div>
    {art.size > 0 && <p className="quiet credit">{credit([...art.values()])}</p>}
    </>
  );
}

const END = 15;
/** Wer gewinnt wann: dick die mittlere Hälfte der Testpartien, dünn die schnellen. */
export function WinLanes({ decks }: { decks: DeckView[] }) {
  const sorted = [...decks].sort((a, b) => a.analysis!.sim.win[1] - b.analysis!.sim.win[1]);
  const first = Math.min(...decks.map((v) => Math.min(v.analysis!.sim.early, winTurns(v.analysis!.sim.wonBy)[0]?.turn ?? END)));
  const start = Math.max(1, Math.min(first, END - 4));
  const at = (t: number) => (100 * (Math.min(t, END + 1) - start)) / (END + 1 - start);
  const ticks = Array.from({ length: END + 1 - start }, (_, i) => start + i).filter((t) => (t - start) % 2 === 0);
  return (
    <>
      <ul className="lanes">
        {sorted.map((v) => {
          const { win: [from, , to], early } = v.analysis!.sim;
          return (
            <li key={v.saved.id}>
              <span className="lanename">{v.saved.name}</span>
              <span className="lane" aria-hidden="true">
                {early < from && <i className="early" style={{ left: `${at(early)}%`, width: `${at(from) - at(early)}%` }} />}
                <i className="run" style={{ ...frame(identity(v.resolved.commanders), 90), left: `${at(Math.min(from, END))}%`, width: `${at(to + 1) - at(Math.min(from, END))}%` }} />
              </span>
              <span className="lanewin">{winRange(v.analysis!)}</span>
            </li>
          );
        })}
        <li aria-hidden="true"><span className="lanename">Turn</span><span className="lane ticks">{ticks.map((t) => <small key={t} style={{ left: `${(at(t) + at(t + 1)) / 2}%` }}>{t}</small>)}</span></li>
      </ul>
      <p className="quiet">The thick bar covers the middle half of all test games, the thin line fast games.</p>
    </>
  );
}

