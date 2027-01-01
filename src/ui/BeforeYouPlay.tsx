import { graded } from '../analysis/score';
import { tableTalk, talkText } from '../analysis/tableTalk';
import { winTurns } from '../analysis/turns';
import type { DeckView } from '../data/useAnalyses';
import { winRange } from './magic';
import { CardNames, CopyButton } from './parts';

/** Was man sich vor der Partie sagt: Tempo, Combos, Game Changer, Stax. */
export function BeforeYouPlay({ seats }: { seats: DeckView[] }) {
  const rows = seats.map((v) => {
    const a = v.analysis!, first = winTurns(a.sim.wonBy)[0]?.turn;
    const cards = v.resolved.cards.map((c) => c.card);
    return {
      id: v.saved.id, name: v.saved.name, talk: tableTalk([...v.resolved.commanders.filter((c) => !cards.includes(c)), ...cards], a.combos),
      head: `Bracket ${graded(a, v.saved.adjust).fine}, usually wins on ${winRange(a)}${first && first < a.sim.win[0] ? `, T${first} at the earliest` : ''}`,
    };
  });
  return (
    <section>
      <details>
        <summary><h2>Before you play</h2></summary>
        <p className="quiet">What to tell each other before the game. Winning turns are without opponents.</p>
        <ul className="talk">{rows.map((r) => (
          <li key={r.id}>
            <h3>{r.name}</h3>
            <p>{r.head}</p>
            {r.talk.length ? <dl>{r.talk.map((t) => (
              <div key={t.label}><dt>{t.label}</dt><dd>{t.groups.map((g) => <span key={g.cards.join()}><CardNames names={g.cards} sep=" + " />{g.extra && '+ other pieces'}</span>)}{t.more > 0 && <small>and {t.more} more</small>}</dd></div>
            ))}</dl> : <p className="quiet">No combos, Game Changers, extra turns or land denial.</p>}
          </li>
        ))}</ul>
        <CopyButton label="Copy as text" text={rows.map((r) => talkText(r.name, r.head, r.talk)).join('\n\n')} />
      </details>
    </section>
  );
}
