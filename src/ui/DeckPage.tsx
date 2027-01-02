import { useMemo, useState } from 'react';
import { record, type Game } from '../analysis/gameLog';
import { CEDH_FROM } from '../analysis/cedh';
import { adjusted, graded } from '../analysis/score';
import { AXES, AXIS_LABELS, countChanges, DEFAULTS, MAX_ADJUST, type Settings } from '../analysis/weights';
import { BRACKET_NAMES, EARLY_LIMIT, EXPECTED_TURN, type BracketResult, type Pace } from '../rules/brackets';
import type { Guess } from '../analysis/guess';
import type { SavedDeck } from '../data/store';
import { resolveSaved, type DeckView, type knownTests } from '../data/useAnalyses';
import { QrButton } from './QrCode';
import { shareDecks } from '../settings/share';
import { credit, Picture, useArt } from './art';
import { drawCard } from './cardImage';
import { frame, identity } from './magic';
import { CardNames, ImageButton, Meter, Pips, Playing, ShareButton, signed, Symbol } from './parts';
import type { Analysis } from '../analysis/score';
import type { CardIndex } from '../import/resolve';
import { Basis } from './GuessPage';
import { LastChange } from './LastChange';
import { Cedh } from './Cedh';
import { Standing } from './Standing';
import { SwapTest, type Wish } from './SwapTest';
import { CardImpact, CardsToTry } from './CardImpact';
import type { Impact, Impacts } from '../analysis/cardImpact';
import { ManaSection } from './ManaSection';
import { WinChart } from './WinChart';
import { CardList } from './CardList';
import { OpeningHand } from './OpeningHand';
import { TestGame } from './TestGame';

/** Was der Sieg-Turn für das Bracket bedeutet. */
function PaceNote({ bracket: { min, cards, pace } }: { bracket: BracketResult }) {
  if (cards >= 5) return null;
  if (!pace) return <p className="quiet">Based on the cards. The app also checks how early the deck wins.</p>;
  const last = pace.steps.at(-1)!, percent = (x: number) => `${Math.round(x * 100)}%`;
  const games = (s: Pace['steps'][number]) => `${percent(s.share)} of games against Bracket ${s.bracket} decks`;
  if (min === cards) return <p>Its speed fits: It {last.share < 0.005 ? 'almost never wins' : 'wins'} before Turn {EXPECTED_TURN[last.bracket]}{last.share < 0.005 ? ` against Bracket ${last.bracket} decks` : ` in only ${games(last)}`}.</p>;
  const early = pace.steps.filter((s) => s.share >= EARLY_LIMIT[s.bracket]);
  return (
    <>
      <p className="hint">Its cards fit Bracket {cards}, but it often wins before Turn {EXPECTED_TURN[early[0].bracket]}.</p>
      <ul className="plain">{early.map((s) => <li key={s.bracket}>Wins before Turn {EXPECTED_TURN[s.bracket]} in {games(s)}. More than {percent(EARLY_LIMIT[s.bracket])} is too fast for Bracket {s.bracket}.</li>)}</ul>
    </>
  );
}

const strengthText = (x: number | null) =>
  x === null ? 'There is no strength data for this commander.'
    : x >= 0.85 ? 'One of the strongest commanders there are.'
    : x >= 0.5 ? 'A strong commander.'
    : x >= 0.25 ? 'A solid commander.' : 'A commander for relaxed pods.';

/** Was die Spieler über ein geschätztes Deck angegeben haben. */
function known({ bracket, precon, theme, turn, seen }: Guess): string {
  const facts = [precon ? `precon ${precon.name}, ${precon.swaps ? `about ${precon.swaps} cards changed` : 'unchanged'}` : '', bracket ? `Bracket ${bracket}` : '', theme?.name ?? '', turn ? `wins around Turn ${turn}` : '', seen.length ? `${seen.length} ${seen.length === 1 ? 'card' : 'cards'} seen` : ''].filter(Boolean);
  return facts.length ? `You entered: ${facts.join(', ')}.` : 'You only entered the commander.';
}

export function DeckPage({ view, tests, games, player, settings, index, art: showArt, onArt, onTry, onImpact, onHand, onSuggest, from, onBack, onEdit, onRefine, onPatch, onDelete }: {
  view: DeckView; tests: ReturnType<typeof knownTests>; games: Game[]; player?: string; settings: Settings; index: CardIndex; art: boolean; from: string; onArt: () => void; onTry: (text: string, commanders?: string[]) => Promise<Analysis>; onImpact: () => Promise<Impacts>; onHand: (hand?: string[]) => Promise<number>; onSuggest: () => Promise<Impact[]>; onBack: () => void; onEdit: () => void; onRefine: () => void;
  onPatch: (p: Partial<SavedDeck>) => void; onDelete: () => void;
}) {
  const { saved, resolved, analysis: a } = view, { before, guess } = saved;
  const old = useMemo(() => before && resolveSaved(before, index), [before, index]);
  const [confirm, setConfirm] = useState(false);
  const [wish, setWish] = useState<Wish | null>(null);
  const colors = identity(resolved.commanders);
  const works = [...useArt(showArt, resolved.commanders).values()];
  const title = <div className="plate"><h1>{saved.name}</h1><Pips colors={colors} /></div>;
  const art = (
    <div className="art">
      <div className="marks" aria-hidden="true">{[...colors].map((c) => <i key={c} className={`sym sym-${c.toLowerCase()}`} />)}</div>
      <Picture works={works} />
      {!showArt && resolved.commanders.length > 0 && <button className="showart" onClick={onArt}>Show artwork</button>}
      <p>{resolved.commanders.map((c) => c.name).join(' / ') || 'No commander'}</p>
    </div>
  );
  const back = <button className="back" onClick={onBack}>‹ {from}</button>;
  if (!a) return <>{back}<article className="mtg" style={frame(colors)}><div className="frame">{title}{art}<div className="plate type"><Playing>Playtesting deck…</Playing></div></div></article></>;

  const points = adjusted(a.raw, saved.adjust);
  const min = a.bracket.min;
  const { fine, playsLike } = graded(a, saved.adjust);
  const c = a.commander;
  const real = record(games, saved.id);
  // Die Angabe gilt für einzelne Commander, nicht für Paare.
  const label = resolved.commanders.length === 1 ? resolved.commanders[0].label : undefined;
  const banned = [...new Set([...resolved.commanders, ...resolved.cards.map((x) => x.card)].filter((x) => x.banned).map((x) => x.name))];
  const image = () => drawCard({
    art: works,
    name: saved.name, colors, points, rarity: min, commander: resolved.commanders.map((x) => x.name.split(' // ')[0]).join(' / ') || 'No commander',
    type: `Bracket ${fine} — ${BRACKET_NAMES[min]}${min === 2 ? ' or Exhibition' : ''}${a.cedh.level === 'yes' ? ' · cEDH' : ''}`,
    rows: [...AXES.map((k) => ({ symbol: k, label: AXIS_LABELS[k], note: a.axes[k].note, value: a.axes[k].score })),
      ...(a.stax.plan ? [{ symbol: 'stax', label: 'Stax', note: 'The game plan', value: a.stax.score }] : [])],
    foot: [player, `${a.sim.players}-player pod`, saved.adjust ? `${a.raw} calculated, ${signed(saved.adjust)} adjusted` : '', 'Pod Check'].filter(Boolean).join(' · '),
  });
  return (
    <>
      {back}
      <article className="mtg" style={frame(colors)}>
        <div className="frame">
          {title}{art}
          <div className="plate type"><span><b>Bracket {fine}</b> — {BRACKET_NAMES[min]}{min === 2 ? ' or Exhibition' : ''}{a.cedh.level === 'yes' ? ' · cEDH' : ''}</span><i className={`sym sym-bracket rarity-${min}`} aria-hidden="true" /></div>
          <div className="text">
            {AXES.map((k) => (
              <details key={k} className="axis">
                <summary>
                  <Symbol name={k} />
                  <span className="axisname">{AXIS_LABELS[k]} <span>{a.axes[k].note}</span></span><span className="axisval">{a.axes[k].score}</span>
                  <Meter value={a.axes[k].score} />
                </summary>
                {a.axes[k].drivers.length
                  ? <p>Biggest contributors: <CardNames names={a.axes[k].drivers.map((d) => d.name)} /></p>
                  : <p>No cards found that raise this score.</p>}
                {k === 'wins' && <p>Counts combos, finishers, burn and locks. Fast wins in combat count under Speed.</p>}
              </details>
            ))}
            <details className="axis">
              <summary>
                <Symbol name="stax" />
                <span className="axisname">Stax <span>{a.stax.plan ? 'The game plan' : a.stax.drivers.length ? 'A few cards, not the game plan' : 'None'}</span></span><span className="axisval">{a.stax.score}</span>
                <Meter value={a.stax.score} tone="stax" />
              </summary>
              <p>{a.stax.drivers.length ? <CardNames names={a.stax.drivers.map((d) => d.name)} /> : 'No stax cards found.'}</p>
              <p>Counts toward the score only through Speed and Win paths, and only when it is the game plan.</p>
            </details>
          </div>
        </div>
        <p className="foot">{[player, `${a.cardCount} cards`, `${a.sim.players}-player pod`].filter(Boolean).join(' · ')}{works.length > 0 && <small>{credit(works)}</small>}</p>
        <p className="pt">{guess && '≈'}{points}<span>/100</span></p>
      </article>
      {guess && (
        <section className="estimate">
          <h2>This is an estimate</h2>
          <p>Nobody has entered the real list. {known(guess)}</p>
          <Basis guess={guess} />
          <p className="quiet">{saved.adjust === guess.auto
            ? guess.auto !== 0 && `The ${guess.precon ? 'list' : 'typical deck'} rates ${a.raw}. ${Math.abs(guess.auto)} ${Math.abs(guess.auto) === 1 ? 'point' : 'points'} ${guess.auto < 0 ? 'less' : 'more'} because ${guess.turn === undefined ? 'real decks are usually less tuned than the typical one' : 'of how early it usually wins'}. `
            : `The ${guess.precon ? 'list' : 'typical deck'} rates ${a.raw}, ${signed(saved.adjust)} adjusted by hand. `}Half of such estimates are within {guess.precon ? 3 : 5} points of the real deck, four in five within {guess.precon ? 7 : 11}.</p>
          <div className="row"><button className="primary" onClick={onRefine}>Add what you know</button><button onClick={onEdit}>Enter the real list</button></div>
        </section>
      )}
      <p className="quiet">Tap a line to see the cards behind it, and a card name to see the card.</p>
      {saved.adjust !== 0 && !guess && <p className="quiet">{a.raw} calculated, {signed(saved.adjust)} adjusted</p>}
      {min > a.bracket.cards && <p className="hint">Bracket {min} because it often wins early. Its cards fit Bracket {a.bracket.cards}.</p>}
      {playsLike !== min && !(min > a.bracket.cards && playsLike < min) && <p className="hint">Plays more like Bracket {playsLike}</p>}
      {a.cardCount !== 100 && <p className="hint">Rated {a.cardCount} cards instead of 100.</p>}
      {banned.length > 0 && <p className="quiet">Banned in Commander: {banned.join(', ')}</p>}

      <Standing points={points} tuned={countChanges(settings, DEFAULTS) > 0} />

      {before && old && !guess && <LastChange key={JSON.stringify([before, saved.text, a.sim.players, settings])} old={old} now={resolved} analysis={a}
        onTry={() => onTry(before.text, before.commanders)} onRestore={() => onPatch(before)} />}

      <section>
        <h2>When it wins</h2>
        <WinChart wonBy={a.sim.wonBy} />
        {real.games > 0 && <p><strong>Real games: {real.wins} of {real.games} won</strong>{real.turn !== null && `, on Turn ${real.turn.toFixed(1).replace('.0', '')} on average`}</p>}
        {a.sim.burnShare >= 0.05 && <p>Burn: {Math.round(a.sim.burnShare * 100)}% of all damage</p>}
        {a.scaling.length > 0 && <p>Stronger with more players: <CardNames names={a.scaling} /></p>}
        <details>
          <summary>A typical test game</summary>
          <TestGame turns={a.sim.example} />
        </details>
        <details>
          <summary>How this deck was tested</summary>
          <ul className="plain">
            <li>1,500 games with {guess ? 'the estimated' : 'your real'} list, shuffled anew each time and played with no opposition. Use the win turn to compare decks, not as a prediction: real opponents slow most decks down. The Simulate tab plays with opponents.</li>
            <li>Hands with too few or too many lands, or nothing to play early, are mulliganed. The first mulligan is free, then it's one card less each time. Combo decks with many tutors also mulligan slow hands. Average: {a.sim.mulligans.toFixed(1)} per game.</li>
            <li>Each turn the app plays a land, then casts what its mana and colors allow: ramp, the commander, tutors, card draw and creatures. Triggers, tokens, planeswalkers, Equipment, burn, mill, poison, lifegain and the graveyard all count, and it checks whether a combo is ready.</li>
            <li>A game is won with a combo or {40 * (a.sim.players - 1)} damage, 40 for {a.sim.players === 2 ? 'your opponent' : `each of ${a.sim.players - 1} opponents`}. 21 commander damage or 10 poison counters also knock out an opponent, and cards that win the game by themselves count too. You can change the pod size under Pod.</li>
            <li>“Usually wins” covers the middle half of all games. “Fast games” is the turn by which at least 1 game in 20 is won, here {a.sim.early > 15 ? 'later than Turn 15' : `Turn ${a.sim.early}`}.</li>
            <li>Not covered: blockers, removal and other opposition, and some unusual card effects. For cards that punish opponents, each one is assumed to draw a card and cast a spell or attack every turn.</li>
            {a.unread.length > 0 && <li>{a.unread.length} {a.unread.length === 1 ? 'card has an effect' : 'cards have effects'} the app can't read. Creatures among them only count as attackers: <CardNames names={a.unread} /></li>}
          </ul>
        </details>
      </section>

      <ManaSection mana={a.mana} avgMv={a.counts.avgMv} stuck={a.sim.stuck} list={[...resolved.commanders.filter((x) => !resolved.cards.some((d) => d.card === x)).map((card) => ({ card, qty: 1 })), ...resolved.cards]} />

      <CardList resolved={resolved} title={guess ? (guess.precon ? 'Likely decklist' : 'Typical decklist') : undefined} />

      {/* Einzelne Karten zu prüfen lohnt sich nur bei einer echten Liste. */}
      {!guess && <>
        <OpeningHand key={`hand ${saved.id} ${a.sim.players} ${saved.text}`} deck={view.deck} onTest={onHand} />

        <CardImpact key={`${saved.id} ${a.sim.players} ${saved.text}`} known={tests.impact} onTest={onImpact} onSwap={(id) => setWish({ out: id })} />

        <CardsToTry key={`try ${saved.id} ${a.sim.players} ${saved.text}`} known={tests.toTry} onFind={onSuggest} onAdd={(id) => setWish({ in: id })} />

        <SwapTest key={saved.id} wish={wish} view={view} index={index} onTry={onTry} onSave={(text) => onPatch({ text })} />

        {(a.cedh.level !== 'no' || points >= CEDH_FROM || min >= 4) && <Cedh analysis={a} resolved={resolved} />}
      </>}

      {a.combos.length > 0 && (
        <section>
          <details>
            <summary><h2>{guess ? 'Possible combos' : 'Combos'} ({a.combos.length})</h2></summary>
            <ul className="plain">
              {a.combos.slice(0, 30).map((c) => (
                <li key={c.cards.join()}><strong><CardNames names={c.cards} sep=" + " /></strong><br /><span className="quiet">{c.result}{c.closers && <>. Wins with <CardNames names={c.closers} /></>}</span></li>
              ))}
            </ul>
            {a.combos.length > 30 && <p className="quiet">and {a.combos.length - 30} more</p>}
          </details>
        </section>
      )}

      <section>
        <h2>What's in it</h2>
        <dl className="counts">
          {([['Lands', a.counts.lands], ['Ramp', a.counts.ramp], ['Card advantage', a.counts.draw], ['Tutors', a.counts.tutors],
            ['Removal', a.counts.removal], ['Counterspells', a.counts.counters], ['Board wipes', a.counts.wipes],
            ['Protection', a.counts.protection]] as [string, string | number][]).map(([k, v]) =>
            <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
        </dl>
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
        <h2>Why Bracket {min}?</h2>
        {!guess?.bracket && <PaceNote bracket={a.bracket} />}
        <ul className="plain">{a.bracket.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
        {min === 2 && !guess?.bracket && <p className="quiet">Bracket 1 depends on intent and can't be detected from a list.</p>}
      </section>

      <section>
        <h2>Adjustment</h2>
        <p className="quiet">Does your deck play stronger or weaker than this rating? Correct it here.</p>
        <label className="slider">
          <span>Points added or removed</span><output>{signed(saved.adjust)}</output>
          <input type="range" min={-MAX_ADJUST} max={MAX_ADJUST} value={saved.adjust} onChange={(e) => onPatch({ adjust: Number(e.target.value) })} />
        </label>
        <label className="field"><span>Note</span>
          <input value={saved.note} maxLength={140} placeholder="e.g. plays slower than expected" onChange={(e) => onPatch({ note: e.target.value })} />
        </label>
      </section>

      <div className="row">
        {!guess && <button onClick={onEdit}>Edit list</button>}
        <ShareButton label="Share deck" title={saved.name} link={() => shareDecks([{ ...saved, player, resolved }], index)} />
        <QrButton decks={() => [{ ...saved, player, resolved }]} index={index} />
        <ImageButton label="Share as image" name={saved.name} draw={image} />
        {confirm
          ? <><button className="danger" onClick={onDelete}>Delete for good</button><button onClick={() => setConfirm(false)}>Keep</button></>
          : <button onClick={() => setConfirm(true)}>Delete</button>}
      </div>
      {JSON.stringify(settings) !== JSON.stringify(DEFAULTS) &&
        <p className="quiet">Rated with your custom weights.</p>}
    </>
  );
}
