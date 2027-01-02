import { useEffect, useMemo, useState } from 'react';
import { blend, fitSeen, guessText, MAX_SEEN, shiftOf, type Guess, type Typical } from '../analysis/guess';
import { COMBOS_FROM, preconsFor, upgrade, withoutCombos, type Precon } from '../analysis/precon';
import { adjusted, graded, type Analysis } from '../analysis/score';
import type { ComboIndex } from '../data/combos';
import { loadPrecons, preconList, typicalList } from '../data/edhrec';
import type { Player, SavedDeck } from '../data/store';
import { deckName, normalize, type CardIndex } from '../import/resolve';
import { fits, leads } from '../import/findNames';
import { BRACKET_NAMES } from '../rules/brackets';
import type { Card } from '../types';
import { Picture, useArt } from './art';
import { frame, identity, winRange } from './magic';
import { NamePicks } from './NamePicks';
import { Pips, Playing } from './parts';

function Search({ label, note, placeholder, index, allow, precons, onPrecon, onPick }: { /** Auch nach dem Namen eines Precons suchen. */ precons?: Precon[]; onPrecon?: (p: Precon) => void; label: string; note?: string; placeholder: string; index: CardIndex; allow: (c: Card) => boolean; onPick: (c: Card) => void }) {
  const [query, setQuery] = useState(''), q = normalize(query);
  const boxes = useMemo(() => (q.length < 3 || !precons ? [] : precons.filter((p) => ` ${normalize(p.name)}`.includes(` ${q}`)).slice(0, 4)), [q, precons]);
  return (
    <>
      <label className="field"><span>{label}</span>
        <input value={query} autoComplete="off" spellCheck={false} placeholder={placeholder} onChange={(e) => setQuery(e.target.value)} />
        {note && <small>{note}</small>}
      </label>
      <NamePicks query={query} index={index} allow={allow} more={boxes.map((p) => ({ key: p.slug, label: p.name, note: `Precon · ${p.commanders.join(' + ')}`, pick: () => onPrecon?.(p) }))} onPick={(c) => { onPick(c); setQuery(''); }} />
    </>
  );
}

const leader = leads();
/** So viele getauschte Karten stehen zur Wahl. */
const SWAPS: [number, string][] = [[0, 'None, straight from the box'], [5, 'About 5'], [10, 'About 10'], [20, 'About 20'], [30, '30 or more']];
const TURNS = [4, 5, 6, 7, 8, 9, 10, 11, 12];
type Result = { text: string; guess: Guess; analysis: Analysis } | { problem: 'offline' | 'missing' };

/** Ein Deck ohne Liste: Commander und Bracket genügen, alles Weitere macht die Schätzung genauer. */
export function GuessPage({ index, combos, deck, players, playerId, person = '', games, count, art: showArt, onTest, onSave, onCancel, onDirty }: {
  index: CardIndex; combos: ComboIndex; deck: SavedDeck | null; players: Player[]; playerId?: string; count: number; art: boolean;
  /** Name vom Platz am Tisch, für den geschätzt wird. */
  person?: string;
  /** Was die eingetragenen Partien über das Deck sagen. */
  games?: { games: number; turn: number | null };
  onTest: (text: string, commanders: string[], guess: Pick<Guess, 'bracket' | 'seen'>) => Promise<Analysis>;
  onSave: (d: SavedDeck, player: string) => void; onCancel: () => void; onDirty: (dirty: boolean) => void;
}) {
  const old = deck?.guess, owner = players.find((p) => p.id === playerId)?.name ?? '';
  const [leaders, setLeaders] = useState<Card[]>(() => (deck ? deck.commanders.flatMap((n) => index.find(n) ?? []) : []));
  const [bracket, setBracket] = useState<number | null>(old ? old.bracket : null);
  const [theme, setTheme] = useState(old?.theme);
  const [turn, setTurn] = useState(old?.turn);
  const [seen, setSeen] = useState<Card[]>(() => (old?.seen ?? []).flatMap((n) => index.find(n) ?? []));
  const [player, setPlayer] = useState(owner || person);
  const [name, setName] = useState(deck?.name ?? '');
  const [typical, setTypical] = useState<Typical | null>(null);
  const [result, setResult] = useState<(Result & { key: string }) | null>(null);
  const [again, setAgain] = useState(0);
  const [precons, setPrecons] = useState<Precon[]>([]);
  useEffect(() => { loadPrecons().then(setPrecons, () => {}); }, []);
  const [precon, setPrecon] = useState(old?.precon);

  const names = leaders.map((c) => c.name), colors = identity(leaders), auto = deckName(leaders) || `Deck ${count + 1}`;
  const works = [...useArt(showArt, leaders).values()];
  const key = JSON.stringify([names, precon ?? bracket, theme?.slug, turn, seen.map((c) => c.name), again]);
  const changed = !deck ? leaders.length > 0 : name !== deck.name || player !== owner || JSON.stringify([names, precon ?? bracket, theme?.slug, turn, seen.map((c) => c.name)]) !== JSON.stringify([deck.commanders, old?.precon ?? old?.bracket, old?.theme?.slug, old?.turn, old?.seen]);
  useEffect(() => { onDirty(changed); return () => onDirty(false); });

  useEffect(() => {
    if (!leaders.length || (bracket === null && !precon)) return;
    let live = true;
    const done = (r: Result) => { if (live) setResult({ ...r, key }); };
    const timer = setTimeout(() => void (async () => {
      const box = precon && (await loadPrecons()).find((p) => p.slug === precon.slug);
      if (precon) {
        const page = box && await preconList(box, names), cards = (l: string[]) => l.flatMap((n) => index.find(n) ?? []);
        if (!page) return done({ problem: 'missing' });
        // Führt ein anderer Commander das Deck, rückt der ursprüngliche in die 99.
        const list = [...page.cards, ...page.commanders.map((n): [string, number] => [n, 1])].flatMap(([n, qty]) => { const card = index.find(n); return card && !leaders.includes(card) ? [{ card, qty }] : []; });
        const extra = seen.filter((c) => !list.some((x) => x.card === c)).length, allowed = fits(colors, new Set(leaders.map((c) => c.id)));
        const popular = cards(page.add).filter((c) => allowed(c) && !seen.includes(c)), wins = (l: Card[]) => combos.find([...leaders, ...l], leaders).filter((c) => c.wins).length;
        const add = precon.swaps && precon.swaps < COMBOS_FROM ? withoutCombos([...list.map((x) => x.card), ...seen], popular, wins, precon.swaps) : popular;
        const text = guessText(leaders, fitSeen(upgrade(list, add, cards(page.cut).filter((c) => !seen.includes(c)), Math.max(0, precon.swaps - extra)), seen, 100 - leaders.length));
        const analysis = await onTest(text, names, { bracket: 0, seen: seen.map((c) => c.name) });
        return done({ text, analysis, guess: { bracket: 0, base: 0, decks: 0, precon, ...(turn !== undefined && { turn }), seen: seen.map((c) => c.name), ...(games?.games ? { games: games.games } : {}), auto: shiftOf(analysis.raw, analysis.sim.win[1], { bracket: 0, turn }) } });
      }
      if (bracket === null) return;
      const all = await typicalList(names);
      if (live) setTypical(all);
      // Genau passend zuerst, dann ohne Spielweise, dann alle Decks mit diesem Commander.
      const tries: [number, typeof theme][] = [[bracket, theme], [bracket, undefined], [0, theme], [0, undefined]];
      let found: { page: Typical; base: number; theme: typeof theme } | undefined;
      for (const [b, t] of tries) {
        const page = await typicalList(names, b, t?.slug);
        if (page) { found = { page, base: b, theme: t }; break; }
      }
      const known = (page: Typical) => page.cards.flatMap(([n, qty]) => { const card = index.find(n); return card && !leaders.includes(card) && [...card.ci].every((x) => colors.includes(x)) ? [{ card, qty }] : []; });
      let list = found && known(found.page), mixed = false;
      // Seltenes Paar: Jeder Commander für sich hat meistens eine typische Liste.
      if (!found && names.length === 2) for (const b of bracket ? [bracket, 0] : [0]) {
        const both = (await Promise.all(names.map((n) => typicalList([n], b)))).filter((x) => x !== null);
        if (!both.length || (both.length < 2 && b)) continue;
        found = { page: both[0], base: b, theme: undefined };
        list = both[1] ? blend(known(both[0]), known(both[1]), 98) : known(both[0]);
        mixed = true;
        break;
      }
      if (!found || !list) return done({ problem: 'missing' });
      const text = guessText(leaders, fitSeen(list, seen, 100 - leaders.length));
      const analysis = await onTest(text, names, { bracket, seen: seen.map((c) => c.name) });
      done({ text, analysis, guess: {
        bracket, base: found.base, ...(found.theme && { theme: found.theme }), ...(turn !== undefined && { turn }), seen: seen.map((c) => c.name),
        decks: mixed ? 0 : found.page.decks[found.base] ?? 0, ...(mixed && { mixed: 1 as const }), ...(games?.games ? { games: games.games } : {}), auto: shiftOf(analysis.raw, analysis.sim.win[1], { bracket, turn }),
      } });
    })().catch(() => done({ problem: 'offline' })), 250);
    return () => { live = false; clearTimeout(timer); };
    // Alles, wovon die Schätzung abhängt, steckt in `key`.
  }, [key]);

  const now = result?.key === key ? result : null, ready = now && 'guess' in now ? now : null;
  const shown = ready ?? (result && 'guess' in result ? result : null);
  /** Wer die Punkte schon selbst korrigiert hat, behält seinen Wert. */
  const adjust = ready ? (deck && old && deck.adjust !== old.auto ? deck.adjust : ready.guess.auto) : 0;
  const [first] = leaders;
  const allowCard = useMemo(() => fits(colors, new Set([...leaders, ...seen].map((c) => c.id))), [colors, leaders, seen]);
  const allowPartner = useMemo(() => leads(first), [first]);
  const mine = useMemo(() => (names.length ? preconsFor(precons, names) : []), [precons, names.join()]);
  const choose = (p: Precon | null) => setPrecon(p ? { slug: p.slug, name: p.name, swaps: precon?.swaps ?? 0 } : undefined);
  const open = (p: Precon) => { lead(p.commanders.flatMap((n) => index.find(n) ?? [])); setPrecon({ slug: p.slug, name: p.name, swaps: 0 }); };
  /** Ein unverändertes Precon ist keine Schätzung, die Liste steht fest. */
  const exact = Boolean(ready?.guess.precon && !ready.guess.precon.swaps && !ready.guess.seen.length && ready.guess.turn === undefined);
  const lead = (l: Card[]) => { setPrecon(undefined); setLeaders(l); setTheme(undefined); setTypical(null); setResult(null); setSeen([]); };

  return (
    <>
      <header className="top"><h1>{deck ? 'Refine the estimate' : 'Estimate a deck'}</h1></header>
      <p className="quiet">For a deck you have no list of. The app takes the precon or a typical deck with this commander from EDHREC and fits it to what you know.</p>

      {!first ? <Search label="Commander" placeholder="e.g. Krenko, or the name of a precon" precons={precons} onPrecon={open} index={index} allow={leader} onPick={(c) => lead([c])} /> : (
        <div className="mtg small" style={frame(colors)}>
          <span className="frame">
            <span className="plate"><strong>{name.trim() || auto}</strong><Pips colors={colors} /></span>
            {works.length > 0 && <span className="art"><Picture works={works} /></span>}
            <span className="strip">{names.join(' / ')}</span>
            <span className="plate type">{shown && ready ? <span><b>Bracket {graded(ready.analysis, adjust).fine}</b> — wins {winRange(ready.analysis)}</span> : now ? <span>No estimate yet</span> : bracket === null && !precon ? <span>Choose a bracket below</span> : <Playing>Estimating…</Playing>}</span>
          </span>
          <span className="pt">{ready ? `${exact ? '' : '≈'}${adjusted(ready.analysis.raw, adjust)}` : '…'}</span>
        </div>
      )}
      {first && <div className="row after"><button onClick={() => lead([])}>Change commander</button>{leaders[1] && <button onClick={() => lead([first])}>Remove {deckName([leaders[1]])}</button>}</div>}
      {first?.partner && !leaders[1] && <Search label="Second commander, if there is one" placeholder="e.g. Tymna" index={index} allow={allowPartner} onPick={(c) => lead([first, c])} />}

      {first && (
        <>
          {mine.length > 0 && (
            <fieldset className="chips">
              <legend>Is it a precon?</legend>
              <label className={precon ? '' : 'on'}><input type="radio" name="precon" checked={!precon} onChange={() => choose(null)} />No, or not sure</label>
              {mine.map((p) => <label key={p.slug} className={precon?.slug === p.slug ? 'on' : ''}><input type="radio" name="precon" checked={precon?.slug === p.slug} onChange={() => choose(p)} />{p.name}</label>)}
            </fieldset>
          )}
          {precon ? (
            <label className="field"><span>How many cards did they change?</span>
              <select value={precon.swaps} onChange={(e) => setPrecon({ ...precon, swaps: Number(e.target.value) })}>{SWAPS.map(([n, label]) => <option key={n} value={n}>{label}</option>)}</select>
              <small>The app swaps in what players add to this precon most often.</small>
            </label>
          ) : <fieldset className="chips">
            <legend>Which bracket, roughly?</legend>
            {[1, 2, 3, 4, 5, 0].map((b) => (
              <label key={b} className={bracket === b ? 'on' : ''}>
                <input type="radio" name="bracket" checked={bracket === b} onChange={() => setBracket(b)} />{b ? `${b} ${BRACKET_NAMES[b]}` : 'No idea'}
              </label>
            ))}
          </fieldset>}

          {now && 'problem' in now && (
            <p className="banner bad" role="alert">{now.problem === 'missing' ? precon ? 'EDHREC has no list of this precon. Choose “No, or not sure” and a bracket instead.' : 'EDHREC has no typical deck for this commander yet. Add the cards you know as a list instead.'
              : 'The typical deck could not be loaded. Check your connection.'}{now.problem === 'offline' && <> <button onClick={() => setAgain(again + 1)}>Try again</button></>}</p>
          )}
          {ready && <Basis guess={ready.guess} wanted={precon ? undefined : theme?.name} />}

          {(bracket !== null || precon) && (
            <section>
              <h2>Make it more precise</h2>
              <p className="quiet">All optional. You can add more after every game.</p>
              {!precon && typical && typical.themes.length > 0 && (
                <label className="field"><span>How does it play?</span>
                  <select value={theme?.slug ?? ''} onChange={(e) => { const t = typical.themes.find((x) => x.slug === e.target.value); setTheme(t && { slug: t.slug, name: t.name }); }}>
                    <option value="">Not sure</option>
                    {(theme && !typical.themes.some((t) => t.slug === theme.slug) ? [theme, ...typical.themes] : typical.themes).map((t) => <option key={t.slug} value={t.slug}>{t.name}</option>)}
                  </select>
                </label>
              )}
              <label className="field"><span>When does it usually win?</span>
                <select value={turn ?? ''} onChange={(e) => setTurn(e.target.value ? Number(e.target.value) : undefined)}>
                  <option value="">Not sure</option>
                  {TURNS.map((t) => <option key={t} value={t}>{t === TURNS[0] ? `Turn ${t} or earlier` : t === TURNS.at(-1) ? `Turn ${t} or later` : `Around Turn ${t}`}</option>)}
                </select>
                {games && games.turn !== null && <small>In your logged games it won on Turn {Math.round(games.turn)}{games.games > 1 && ' on average'}.</small>}
              </label>
              {seen.length < MAX_SEEN && <Search label="Cards you have seen in it" note={`Each one replaces a similar card in the ${precon ? 'precon' : 'typical deck'}.`} placeholder="Card name" index={index} allow={allowCard} onPick={(c) => setSeen([...seen, c])} />}
              {seen.length > 0 && <div className="row seen" role="group" aria-label="Cards you have seen">{seen.map((c) => <button key={c.id} aria-label={`Remove ${c.name}`} onClick={() => setSeen(seen.filter((x) => x !== c))}>{c.name} <span aria-hidden="true">×</span></button>)}</div>}
            </section>
          )}

          <label className="field"><span>Player</span>
            <input value={player} maxLength={40} placeholder="e.g. Alex" autoComplete="off" onChange={(e) => setPlayer(e.target.value)} />
          </label>
          {players.length > 0 && (
            <div className="row picks" role="group" aria-label="Existing players">
              {players.map((p) => <button key={p.id} aria-pressed={p.name === player} onClick={() => setPlayer(p.name)}>{p.name}</button>)}
            </div>
          )}
          <label className="field"><span>Deck name</span>
            <input value={name} maxLength={60} placeholder={auto} onChange={(e) => setName(e.target.value)} />
          </label>
        </>
      )}
      <div className="row end">
        <button onClick={onCancel}>Cancel</button>
        <button className="primary" disabled={!ready} onClick={() => ready && onSave({
          id: deck?.id ?? crypto.randomUUID(), name: name.trim() || auto, text: ready.text, commanders: names, adjust, note: deck?.note ?? '', ...(!exact && { guess: ready.guess }),
        }, player)}>{exact ? 'Save deck' : 'Save estimate'}</button>
      </div>
    </>
  );
}

const number = (n: number) => n.toLocaleString('en-US');
/** Worauf die Schätzung beruht, in einem Satz. */
export function Basis({ guess: g, wanted }: { guess: Guess; /** Gewünschte Spielweise, falls es dafür keine Liste gab. */ wanted?: string }) {
  if (g.precon) return (
    <p className="quiet">
      {g.precon.swaps ? `The precon ${g.precon.name} with about ${g.precon.swaps} of the changes players make most often` : `The precon ${g.precon.name} as it comes in the box`}{g.seen.length > 0 && `, with the ${g.seen.length === 1 ? 'card' : `${g.seen.length} cards`} you have seen`}. Lists from EDHREC.
    </p>
  );
  return (
    <p className="quiet">
      {g.mixed ? `EDHREC has no typical deck for this pair yet, so this mixes typical ${g.base ? `Bracket ${g.base} ` : ''}decks of each commander${g.seen.length ? ', with the cards you have seen' : ''}.` : <>Built from {g.decks ? `${number(g.decks)} ` : ''}{g.base ? `Bracket ${g.base} ` : ''}{g.theme ? `${g.theme.name} ` : ''}decks with this commander on EDHREC{g.seen.length > 0 && `, with the ${g.seen.length === 1 ? 'card' : `${g.seen.length} cards`} you have seen`}.</>}
      {g.bracket > 0 && g.base !== g.bracket && ` There is no typical Bracket ${g.bracket} deck yet.`}
      {wanted && !g.theme && ` There are too few ${wanted} decks, so this is the typical deck overall.`}
    </p>
  );
}
