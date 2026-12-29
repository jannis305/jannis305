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
      <header className="top"><h1>{deck ? 'Liste bearbeiten' : 'Deck hinzufügen'}</h1></header>
      <label className="field">
        <span>Spieler</span>
        <input value={player} maxLength={40} placeholder="z. B. Lena" autoComplete="off" onChange={(e) => setPlayer(e.target.value)} />
      </label>
      {players.length > 0 && (
        <div className="row picks" role="group" aria-label="Vorhandene Spieler">
          {players.map((p) => <button key={p.id} aria-pressed={p.name === player} onClick={() => setPlayer(p.name)}>{p.name}</button>)}
        </div>
      )}
      <label className="field">
        <span>Name des Decks</span>
        <input value={name} maxLength={60} placeholder={first?.name.split(',')[0] ?? `Deck ${count + 1}`} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="field">
        <span>Deckliste</span>
        <textarea value={text} rows={12} spellCheck={false} placeholder={EXAMPLE} onChange={(e) => setText(e.target.value)} />
        <small>Aus Moxfield: „More“, dann „Export“, dann kopieren. Reine Kartennamen, einer pro Zeile, gehen auch.</small>
      </label>

      {isLink && <p className="banner">Links können noch nicht geladen werden. Kopiere bitte die Liste über den Export und füge sie hier ein.</p>}
      {total > 0 && (
        <section>
          <p className={total === 100 ? 'quiet' : 'hint'}>{total} Karten erkannt{total === 100 ? '' : ', ein Commander-Deck hat 100'}.</p>
          {banned.length > 0 && <p className="hint">In Commander gebannt: {banned.join(', ')}</p>}
          {r.candidates.length > 0 ? (
            <label className="field">
              <span>Commander{r.guessed ? ' (vermutet, bitte prüfen)' : ''}</span>
              <select value={first?.name ?? ''} onChange={(e) => setChosen([e.target.value])}>
                {[...new Set([...r.commanders, ...r.candidates])].map((c) => <option key={c.id}>{c.name}</option>)}
              </select>
            </label>
          ) : <p className="hint">Kein möglicher Commander in der Liste gefunden.</p>}
          {first?.partner && partners.length > 0 && (
            <label className="field">
              <span>Zweiter Commander</span>
              <select value={second?.name ?? ''} onChange={(e) => setChosen(e.target.value ? [first.name, e.target.value] : [first.name])}>
                <option value="">Keiner</option>
                {partners.map((c) => <option key={c.id}>{c.name}</option>)}
              </select>
            </label>
          )}
        </section>
      )}
      {r.unknown.length > 0 && !isLink && (
        <section>
          <h2>{r.unknown.length === 1 ? '1 Karte nicht erkannt' : `${r.unknown.length} Karten nicht erkannt`}</h2>
          <ul className="unknown">
            {r.unknown.slice(0, 30).map((u, i) => (
              <li key={i}>
                <span>{u.name}</span>
                <span className="row">
                  {u.suggestions.map((s) => <button key={s.id} onClick={() => fix(u.name, s.name)}>{s.name}</button>)}
                  {!u.suggestions.length && <small>Kein Vorschlag. Sie wird nicht mitgezählt.</small>}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="row end">
        <button onClick={onCancel}>Abbrechen</button>
        <button className="primary" disabled={!total} onClick={() => onSave({
          id: deck?.id ?? crypto.randomUUID(), text, adjust: deck?.adjust ?? 0, note: deck?.note ?? '',
          name: name.trim() || first?.name.split(',')[0] || `Deck ${count + 1}`,
          commanders: chosen.length ? chosen : r.commanders.map((c) => c.name),
        }, player)}>Deck speichern</button>
      </div>
    </>
  );
}
