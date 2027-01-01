import { useEffect, useMemo, useRef, useState } from 'react';
import { deckLink } from '../import/parseDecklist';
import { deckName, paired, type CardIndex } from '../import/resolve';
import { toEnglish } from '../data/printed';
import { renameInText } from '../import/swapInText';
import { resolveSaved } from '../data/useAnalyses';
import type { Player, SavedDeck } from '../data/store';
import { sharedPart } from '../settings/share';
import { Picture, useArt } from './art';
import { frame, identity } from './magic';
import { Pips } from './parts';

const EXAMPLE = `1 Atraxa, Praetors' Voice (2X2) 190
1 Sol Ring
Arcane Signet
…`;

export function DeckEditor({ index, deck, players, playerId, start = '', count, art: showArt, onSave, onCancel, onGuess, onDirty, onLink }: {
  index: CardIndex; deck: SavedDeck | null; players: Player[]; playerId?: string; /** Aus einer anderen App geteilter Text. */ start?: string; count: number; art: boolean;
  onSave: (d: SavedDeck, player: string) => void; onCancel: () => void; /** Es gibt keine Liste, das Deck soll geschätzt werden. */ onGuess: () => void; onDirty: (dirty: boolean) => void;
  /** Jemand hat statt einer Liste einen geteilten Link eingefügt. */
  onLink: (hash: string) => void;
}) {
  const [name, setName] = useState(deck?.name ?? '');
  const owner = players.find((p) => p.id === playerId)?.name ?? '';
  const [player, setPlayer] = useState(owner);
  const [text, setText] = useState(deck?.text ?? start);
  const [chosen, setChosen] = useState<string[]>(deck?.commanders ?? []);
  const changed = text.trim() !== (deck?.text ?? '').trim() || (deck !== null && (name !== deck.name || player !== owner || chosen.join() !== deck.commanders.join()));
  useEffect(() => { onDirty(changed); return () => onDirty(false); });
  const r = useMemo(() => resolveSaved({ text, commanders: chosen }, index), [text, chosen, index]);
  const total = r.cards.reduce((s, c) => s + c.qty, 0);
  const lands = r.cards.reduce((s, c) => s + (c.card.land ? c.qty : 0), 0);
  const link = sharedPart(text);
  const follow = useRef(onLink);
  useEffect(() => { follow.current = onLink; });
  useEffect(() => { if (link) follow.current(link); }, [link]);
  // Auch „Schau dir mein Deck an: https://…“, wie es andere Apps teilen.
  const isLink = !link && total === 0 && /https?:\/\/\S+/.test(text), site = isLink ? deckLink(text) : null;
  const banned = r.cards.filter((c) => c.card.banned).map((c) => c.card.name);
  const [first, second] = r.commanders;
  const colors = identity(r.commanders);
  const auto = deckName(r.commanders) || `Deck ${count + 1}`;
  const works = [...useArt(showArt, r.commanders).values()];
  const [noPaste, setNoPaste] = useState(false);
  const paste = () => navigator.clipboard.readText().then((t) => { if (t.trim()) setText(t); setNoPaste(!t.trim()); }, () => setNoPaste(true));
  const partners = first ? r.candidates.filter((c) => paired(c, first)) : [];

  const [looking, setLooking] = useState<true | 'none' | 'offline' | null>(null);
  useEffect(() => setLooking(null), [text]);
  /** Deutsche und andere Namen gegen die englischen tauschen. */
  const look = async () => {
    setLooking(true);
    const names = await toEnglish(r.unknown.map((u) => u.name)).catch(() => null);
    if (names?.size) setText((t) => renameInText(t, names));
    else setLooking(names ? 'none' : 'offline');
  };
  const fix = (from: string, to: string) => setText((t) => t.split('\n').map((l) => (l.includes(from) ? l.replace(from, to) : l)).join('\n'));

  return (
    <>
      <header className="top"><h1>{deck ? 'Edit list' : 'Add deck'}</h1></header>
      <div className="field">
        <div className="top listhead">
          <label htmlFor="list">Deck list</label>
          {'clipboard' in navigator && <button onClick={paste}>{text ? 'Replace with copied list' : 'Paste copied list'}</button>}
        </div>
        {noPaste && <p className="hint" role="status">Nothing to paste, or the browser doesn't allow it. Hold the field below and choose “Paste”.</p>}
        <textarea id="list" value={text} rows={8} spellCheck={false} placeholder={EXAMPLE} onChange={(e) => { setText(e.target.value); setNoPaste(false); }} />
        <small>From Moxfield: “More”, then “Export”, then copy. Plain card names, one per line, work too. So do links shared from this app.</small>
      </div>

      {!text.trim() && !deck && <p className="row nolist"><span>A precon, or a friend's deck and you only know the commander?</span><button onClick={onGuess}>Estimate without a list</button></p>}
      {deck?.guess && !isLink && <p className="banner">This list is only an estimate. Replace it with the real one, and the app rates the real deck.</p>}
      {isLink && <p className="banner">A link alone isn't enough, the app needs the card names. {site ? <><a href={site.url} target="_blank" rel="noreferrer">Open the deck on {site.site}</a>, copy the list from its export and paste it here.</> : 'Copy the list from the export and paste it here.'}</p>}
      {total > 0 && (
        <section>
          {first && (
            <div className="mtg small" style={frame(colors)}>
              <span className="frame">
                <span className="plate"><strong>{name.trim() || auto}</strong><Pips colors={colors} /></span>
                {works.length > 0 && <span className="art"><Picture works={works} /></span>}
                <span className="strip">{r.commanders.map((c) => c.name).join(' / ')}</span>
                <span className="plate type"><span><b>{total} cards</b> — {lands} lands</span></span>
              </span>
            </div>
          )}
          {total !== 100 && <p className="hint">{total} cards recognized, a Commander deck has 100.</p>}
          {banned.length > 0 && <p className="hint">Banned in Commander: {banned.join(', ')}</p>}
          {r.candidates.length > 0 ? (
            <label className="field">
              <span>Commander{r.guessed ? ' (guessed, please check)' : ''}</span>
              <select value={first?.name ?? ''} onChange={(e) => setChosen([e.target.value])}>
                {[...new Set([...r.commanders, ...r.candidates])].map((c) => <option key={c.id}>{c.name}</option>)}
              </select>
            </label>
          ) : <p className="hint">No possible commander found in the list.</p>}
          {first?.partner && partners.length > 0 && (
            <label className="field">
              <span>Second commander</span>
              <select value={second?.name ?? ''} onChange={(e) => setChosen(e.target.value ? [first.name, e.target.value] : [first.name])}>
                <option value="">None</option>
                {partners.map((c) => <option key={c.id}>{c.name}</option>)}
              </select>
            </label>
          )}
        </section>
      )}
      {r.unknown.length > 0 && !isLink && (
        <section>
          <h2>{r.unknown.length === 1 ? '1 card not recognized' : `${r.unknown.length} cards not recognized`}</h2>
          <p className="row"><button disabled={looking === true} onClick={() => void look()}>{looking === true ? 'Looking them up…' : 'Look up names in other languages'}</button>
            <small role="status">{looking === 'none' ? 'No other names found.' : looking === 'offline' ? 'This needs a connection.' : ''}</small></p>
          <ul className="unknown">
            {r.unknown.slice(0, 30).map((u, i) => (
              <li key={i}>
                <span>{u.name}</span>
                <span className="row">
                  {u.suggestions.map((s) => <button key={s.id} onClick={() => fix(u.name, s.name)}>{s.name}</button>)}
                  {!u.suggestions.length && <small>No suggestion. It won't be counted.</small>}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <label className="field">
        <span>Player</span>
        <input value={player} maxLength={40} placeholder="e.g. Alex" autoComplete="off" onChange={(e) => setPlayer(e.target.value)} />
      </label>
      {players.length > 0 && (
        <div className="row picks" role="group" aria-label="Existing players">
          {players.map((p) => <button key={p.id} aria-pressed={p.name === player} onClick={() => setPlayer(p.name)}>{p.name}</button>)}
        </div>
      )}
      <label className="field">
        <span>Deck name</span>
        <input value={name} maxLength={60} placeholder={auto} onChange={(e) => setName(e.target.value)} />
      </label>
      <div className="row end">
        <button onClick={onCancel}>Cancel</button>
        <button className="primary" disabled={!total} onClick={() => onSave({
          id: deck?.id ?? crypto.randomUUID(), text, adjust: deck?.adjust ?? 0, note: deck?.note ?? '',
          name: name.trim() || auto,
          commanders: chosen.length ? chosen : r.commanders.map((c) => c.name),
          // Mit einer anderen Liste ist es keine Schätzung mehr, und die Korrektur dafür entfällt.
          ...(deck?.guess && text.trim() === deck.text.trim() ? { guess: deck.guess } : { guess: undefined, ...(deck?.guess && deck.adjust === deck.guess.auto ? { adjust: 0 } : {}) }),
        }, player)}>Save deck</button>
      </div>
    </>
  );
}
