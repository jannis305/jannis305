import { useState } from 'react';
import { adjusted, graded } from '../analysis/score';
import { AXES, AXIS_LABELS, DEFAULTS, MAX_ADJUST, type Settings } from '../analysis/weights';
import { BRACKET_NAMES } from '../rules/brackets';
import type { SavedDeck } from '../data/store';
import type { DeckView } from '../data/useAnalyses';
import { shareDeck } from '../settings/share';
import { Meter, ShareButton, signed } from './parts';
import { WinChart } from './WinChart';

const strengthText = (x: number | null) =>
  x === null ? 'There is no strength data for this commander.'
    : x >= 0.85 ? 'One of the strongest commanders there are.'
    : x >= 0.5 ? 'A strong commander.'
    : x >= 0.25 ? 'A solid commander.' : 'A commander for relaxed pods.';

export function DeckPage({ view, player, settings, onBack, onEdit, onPatch, onDelete }: {
  view: DeckView; player?: string; settings: Settings; onBack: () => void; onEdit: () => void;
  onPatch: (p: Partial<SavedDeck>) => void; onDelete: () => void;
}) {
  const { saved, resolved, analysis: a } = view;
  const [confirm, setConfirm] = useState(false);
  const head = (
    <>
      <button className="back" onClick={onBack}>All decks</button>
      <header className="top"><div>
        <h1>{saved.name}</h1>
        <p className="quiet">{resolved.commanders.map((c) => c.name).join(' / ') || 'No commander'}{player && ` · ${player}`}</p>
      </div></header>
    </>
  );
  if (!a) return <>{head}<p className="quiet">Playtesting deck…</p></>;

  const points = adjusted(a.raw, saved.adjust);
  const min = a.bracket.min;
  const { fine, playsLike } = graded(a, saved.adjust);
  const c = a.commander;
  // Die Angabe gilt für einzelne Commander, nicht für Paare.
  const label = resolved.commanders.length === 1 ? resolved.commanders[0].label : undefined;
  const banned = [...new Set([...resolved.commanders, ...resolved.cards.map((x) => x.card)].filter((x) => x.banned).map((x) => x.name))];
  return (
    <>
      {head}
      <section className="result">
        <div>
          <p className="big">{points}<small>/100</small></p>
          {saved.adjust !== 0 && <p className="quiet">{a.raw} calculated, {signed(saved.adjust)} adjusted</p>}
        </div>
        <div>
          <p className="bracket">Bracket {fine}</p>
          <p className="quiet">{BRACKET_NAMES[min]}{min === 2 ? ' or Exhibition' : ''}</p>
          <p className="quiet">{a.sim.players}-player pod</p>
          {playsLike !== min && <p className="hint">Plays more like Bracket {playsLike}</p>}
        </div>
      </section>
      {a.cardCount !== 100 && <p className="hint">Rated {a.cardCount} cards instead of 100.</p>}
      {banned.length > 0 && <p className="quiet">Banned in Commander: {banned.join(', ')}</p>}

      <section>
        <h2>Profile</h2>
        {AXES.map((k) => (
          <details key={k} className="axis">
            <summary>
              <span className="axisname">{AXIS_LABELS[k]}</span><span className="axisval">{a.axes[k].score}</span>
              <Meter value={a.axes[k].score} />
              <span className="axisnote">{a.axes[k].note}</span>
            </summary>
            {a.axes[k].drivers.length
              ? <p>Biggest contributors: {a.axes[k].drivers.map((d) => d.name).join(' · ')}</p>
              : <p>No cards found that raise this score.</p>}
          </details>
        ))}
        <details className="axis">
          <summary>
            <span className="axisname">Stax</span><span className="axisval">{a.stax.score}</span>
            <Meter value={a.stax.score} tone="stax" />
            <span className="axisnote">{a.stax.plan ? 'Stax is the game plan' : a.stax.drivers.length ? 'A few stax cards, not the game plan' : 'No stax'}</span>
          </summary>
          <p>{a.stax.drivers.length ? a.stax.drivers.map((d) => d.name).join(' · ') : 'No stax cards found.'}</p>
          <p className="quiet">Counts toward the score only through Speed and Win paths, and only when it is the game plan.</p>
        </details>
      </section>

      {c && (
        <section>
          <h2>Commander</h2>
          <p><strong>{c.name.split(' // ')[0]}</strong> adds {c.points} {c.points === 1 ? 'point' : 'points'}. {strengthText(c.strength)}</p>
    {label !== undefined && (
            <p className={Math.abs(label - playsLike) >= 1.2 ? 'hint' : 'quiet'}>
              Players on EDHREC label decks with this commander Bracket {label.toFixed(1)} on average.
              {Math.abs(label - playsLike) >= 1.2 && ' That is far from this rating, so check it against your own experience.'}
            </p>
          )}
                {c.support !== null && c.strength !== null && c.strength >= 0.3 && (
            <p className={c.support < 0.6 ? 'hint' : 'quiet'}>
              {c.support < 0.6 ? 'Not enough support' : c.support < 0.9 ? 'Decent support' : 'Well supported'}: {c.have} {c.label}{c.have < c.target && `, ${c.target} or more would be ideal`}.
            </p>
          )}
        </section>
      )}

      <section>
        <h2>Adjustment</h2>
        <label className="slider">
          <span>Plays stronger or weaker?</span><output>{signed(saved.adjust)}</output>
          <input type="range" min={-MAX_ADJUST} max={MAX_ADJUST} value={saved.adjust} onChange={(e) => onPatch({ adjust: Number(e.target.value) })} />
        </label>
        <label className="field"><span>Note</span>
          <input value={saved.note} maxLength={140} placeholder="e.g. plays slower than expected" onChange={(e) => onPatch({ note: e.target.value })} />
        </label>
      </section>

      <section>
        <h2>Why Bracket {min}?</h2>
        <ul className="plain">{a.bracket.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
        {min === 2 && <p className="quiet">Bracket 1 depends on intent and can't be detected from a list.</p>}
      </section>

      {a.combos.length > 0 && (
        <section>
          <details>
            <summary><h2>Combos ({a.combos.length})</h2></summary>
            <ul className="plain">
              {a.combos.slice(0, 30).map((c) => (
                <li key={c.cards.join()}><strong>{c.cards.join(' + ')}</strong><br /><span className="quiet">{c.result}</span></li>
              ))}
            </ul>
            {a.combos.length > 30 && <p className="quiet">and {a.combos.length - 30} more</p>}
          </details>
        </section>
      )}

      <section>
        <h2>Numbers</h2>
        <dl className="counts">
          {([['Lands', a.counts.lands], ['Ramp', a.counts.ramp], ['Card advantage', a.counts.draw], ['Tutors', a.counts.tutors],
            ['Removal', a.counts.removal], ['Counterspells', a.counts.counters], ['Board wipes', a.counts.wipes],
            ['Avg. mana value', a.counts.avgMv.toFixed(2)]] as [string, string | number][]).map(([k, v]) =>
            <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
        </dl>
        <p className="quiet">The win turn comes from 1,500 simplified solo games with no opposition. Use it to compare decks, not as a prediction.</p>
      </section>

      <section>
        <h2>How this deck was tested</h2>
        <p>The app shuffles your real list and plays 1,500 games against nobody. It mulligans hands with too few or too many lands or nothing to play early: the first one is free, then one card less each time. Each turn it plays a land, then mana, the commander, tutors, card draw, clones and creatures. It counts triggers, tokens, team bonuses and extra damage, uses the graveyard (mill, sacrifice, death triggers, reanimation), and checks whether a combo is ready. A game is won with a combo or {40 * (a.sim.players - 1)} damage, 40 for each {a.sim.players === 2 ? 'opponent' : `of ${a.sim.players - 1} opponents`}. You can change the pod size under Pod. Combat and burn both count, and so do cards that trigger on burn.</p>
        <WinChart wonBy={a.sim.wonBy} />
        {a.sim.burnShare >= 0.05 && <p>Burn: {Math.round(a.sim.burnShare * 100)}% of all damage</p>}
        {a.scaling.length > 0 && <p>Stronger with more players: {a.scaling.join(', ')}</p>}
        <p>Mulligans: {a.sim.mulligans.toFixed(1)} per game on average</p>
        <p className="quiet">“Usually wins” covers the middle half of all test games: a quarter win earlier, a quarter later. “Fast games” is the turn by which at least 1 game in 20 is won, here {a.sim.early > 15 ? 'later than Turn 15' : `Turn ${a.sim.early}`}. Real opponents slow most decks down.</p>
        <details>
          <summary>A typical test game</summary>
          <ol className="plain">
            {a.sim.example.map((t) => <li key={t.turn}><strong>Turn {t.turn}</strong><br />{t.events.join('. ') || 'Nothing'}</li>)}
          </ol>
        </details>
        <details>
          <summary>What the tests ignore</summary>
          <ul className="plain">
            <li>Blockers, removal and other opposition, colors of mana, and most card-specific synergies. For cards that punish opponents, each one is assumed to draw a card and cast a spell or attack every turn.</li>
            {a.unread.length > 0 && <li>{a.unread.length} {a.unread.length === 1 ? 'card has an effect' : 'cards have effects'} the app can't read. Creatures among them only count as attackers: {a.unread.join(', ')}</li>}
          </ul>
        </details>
        <p className="quiet">Does your deck win much faster than this? Then use Adjustment above.</p>
      </section>

      <div className="row">
        <button onClick={onEdit}>Edit list</button>
        <ShareButton label="Share deck" title={saved.name} link={() => shareDeck({ ...saved, player })} />
        {confirm
          ? <><button className="danger" onClick={onDelete}>Delete for good</button><button onClick={() => setConfirm(false)}>Keep</button></>
          : <button onClick={() => setConfirm(true)}>Delete</button>}
      </div>
      {JSON.stringify(settings) !== JSON.stringify(DEFAULTS) &&
        <p className="quiet">Rated with your custom weights.</p>}
    </>
  );
}
