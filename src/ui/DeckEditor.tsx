import { useMemo, useState } from 'react';
import type { CardIndex } from '../import/resolve';
import { resolveSaved } from '../data/useAnalyses';
import type { Player, SavedDeck } from '../data/store';

const EXAMPLE = `1 Atraxa, Praetors' Voice (2X2) 190
1 Sol Ring
Arcane Signet
…`;

export function DeckEditor({ index, deck, players, playerId, count, onSave, onCancel }: {
  index: CardIndex; deck: SavedDeck | null; players: Player[]; playerId?: string; count: number;
  onSave: (d: SavedDeck, player: string) => void; onCancel: () => void;
}) {
  const [name, setName] = useState(deck?.name ?? '');
  const [player, setPlayer] = useState(players.find((p) => p.id === playerId)?.name ?? '');
  const [text, setText] = useState(deck?.text ?? '');
  const [chosen, setChosen] = useState<string[]>(deck?.commanders ?? []);
  const r = useMemo(() => resolveSaved({ text, commanders: chosen }, index), [text, chosen, index]);
  const total = r.cards.reduce((s, c) => s + c.qty, 0);
  const isLink = /^\s*https?:\/\/\S+\s*$/.test(text);
  const banned = r.cards.filter((c) => c.card.banned).map((c) => c.card.name);
  const [first, second] = r.commanders;
  const partners = r.candidates.filter((c) => c.partner && c !== first);

  const fix = (from: string, to: string) => setText((t) => t.split('\n').map((l) => (l.includes(from) ? l.replace(from, to) : l)).join('\n'));

  return (
    <>
      <header className="top"><h1>{deck ? 'Edit list' : 'Add deck'}</h1></header>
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
        <input value={name} maxLength={60} placeholder={first?.name.split(',')[0] ?? `Deck ${count + 1}`} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="field">
        <span>Deck list</span>
        <textarea value={text} rows={12} spellCheck={false} placeholder={EXAMPLE} onChange={(e) => setText(e.target.value)} />
        <small>From Moxfield: “More”, then “Export”, then copy. Plain card names, one per line, work too.</small>
      </label>

      {isLink && <p className="banner">Links can't be loaded yet. Please copy the list from the export and paste it here.</p>}
      {total > 0 && (
        <section>
          <p className={total === 100 ? 'quiet' : 'hint'}>{total} cards recognized{total === 100 ? '' : ', a Commander deck has 100'}.</p>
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
      <div className="row end">
        <button onClick={onCancel}>Cancel</button>
        <button className="primary" disabled={!total} onClick={() => onSave({
          id: deck?.id ?? crypto.randomUUID(), text, adjust: deck?.adjust ?? 0, note: deck?.note ?? '',
          name: name.trim() || first?.name.split(',')[0] || `Deck ${count + 1}`,
          commanders: chosen.length ? chosen : r.commanders.map((c) => c.name),
        }, player)}>Save deck</button>
      </div>
    </>
  );
}
