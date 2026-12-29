import { useCallback, useEffect, useState } from 'react';
import type { Card } from '../types';
import { CardIndex } from '../import/resolve';
import { ComboIndex, type ComboFile } from '../data/combos';
import { load, save, type SavedDeck, type State } from '../data/store';
import { useAnalyses } from '../data/useAnalyses';
import { readShared, type Shared } from '../settings/share';
import { DeckEditor } from './DeckEditor';
import { DeckPage } from './DeckPage';
import { DeckList } from './DeckList';
import { PodPage } from './PodPage';
import { SettingsPage } from './SettingsPage';

type Tab = 'decks' | 'pod' | 'settings';
const TABS: [Tab, string][] = [['decks', 'Decks'], ['pod', 'Runde'], ['settings', 'Einstellungen']];

export function App() {
  const [state, setState] = useState<State>(load);
  const [index, setIndex] = useState<CardIndex | null>(null);
  const [combos, setCombos] = useState<ComboIndex | null>(null);
  const [dataDate, setDataDate] = useState('');
  const [error, setError] = useState('');
  const [tab, setTab] = useState<Tab>('decks');
  const [open, setOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState<SavedDeck | 'new' | null>(null);
  const [incoming, setIncoming] = useState<Shared | null>(null);
  const [storageFull, setStorageFull] = useState(false);

  useEffect(() => {
    const get = (file: string) => fetch(file).then((r) => { if (!r.ok) throw new Error(file); return r.json(); });
    Promise.all([get('./cards.json') as Promise<{ date: string; cards: Card[] }>, get('./combos.json') as Promise<ComboFile>])
      .then(([d, c]) => { setCombos(new ComboIndex(c)); setIndex(new CardIndex(d.cards)); setDataDate(d.date); })
      .catch(() => setError('Die Kartendaten konnten nicht geladen werden. Prüfe deine Verbindung und lade die Seite neu.'));
  }, []);

  useEffect(() => { setStorageFull(!save(state)); }, [state]);
  useEffect(() => { window.scrollTo(0, 0); }, [tab, open, editing]);

  useEffect(() => {
    const read = () => {
      readShared(location.hash)
        .then((s) => { if (s) setIncoming(s); })
        .catch(() => setError('Der geteilte Link ist unvollständig oder beschädigt.'))
        .finally(() => { if (location.hash) history.replaceState(null, '', location.pathname + location.search); });
    };
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);

  const patchDeck = useCallback((id: string, patch: Partial<SavedDeck>) =>
    setState((s) => ({ ...s, decks: s.decks.map((d) => (d.id === id ? { ...d, ...patch } : d)) })), []);
  const views = useAnalyses(state.decks, index, combos, state.settings);

  const store = (d: SavedDeck) => setState((s) => ({
    ...s,
    decks: s.decks.some((x) => x.id === d.id) ? s.decks.map((x) => (x.id === d.id ? d : x)) : [...s.decks, d],
    pod: s.pod.includes(d.id) || s.pod.length >= 6 ? s.pod : [...s.pod, d.id],
  }));
  const remove = (id: string) => {
    setState((s) => ({ ...s, decks: s.decks.filter((d) => d.id !== id), pod: s.pod.filter((x) => x !== id) }));
    setOpen(null);
  };
  const accept = () => {
    if (incoming?.kind === 'deck') {
      const id = crypto.randomUUID();
      store({ id, ...incoming.deck });
      setTab('decks');
      setOpen(id);
    } else if (incoming?.kind === 'profile') {
      const p = incoming.profile;
      setState((s) => ({ ...s, settings: p.settings, profiles: [...s.profiles.filter((x) => x.name !== p.name), p] }));
      setTab('settings');
    }
    setIncoming(null);
  };

  const view = views.find((v) => v.saved.id === open);
  let page;
  if (editing && index) {
    page = <DeckEditor index={index} deck={editing === 'new' ? null : editing} count={state.decks.length}
      onCancel={() => setEditing(null)}
      onSave={(d) => { store(d); setEditing(null); setTab('decks'); setOpen(d.id); }} />;
  } else if (tab === 'settings') {
    page = <SettingsPage state={state} views={views} dataDate={dataDate} onChange={(p) => setState((s) => ({ ...s, ...p }))} />;
  } else if (tab === 'pod') {
    page = <PodPage views={views} pod={state.pod} settings={state.settings}
      onPod={(pod) => setState((s) => ({ ...s, pod }))} onOpen={(id) => { setTab('decks'); setOpen(id); }} onAdd={() => setEditing('new')} />;
  } else if (view) {
    page = <DeckPage view={view} settings={state.settings} onBack={() => setOpen(null)} onEdit={() => setEditing(view.saved)}
      onPatch={(p) => patchDeck(view.saved.id, p)} onDelete={() => remove(view.saved.id)} />;
  } else {
    page = <DeckList views={views} ready={Boolean(index)} hasDecks={state.decks.length > 0} onOpen={setOpen} onAdd={() => setEditing('new')} />;
  }

  return (
    <div className="shell">
      <main>
        {error && <p className="banner bad" role="alert">{error}</p>}
        {storageFull && <p className="banner bad" role="alert">Dein Browser speichert nichts. Nach dem Schließen sind die Decks weg.</p>}
        {incoming && (
          <div className="banner" role="alert">
            <p>{incoming.kind === 'deck'
              ? `Geteiltes Deck „${incoming.deck.name}“ zu deinen Decks hinzufügen?`
              : `Geteiltes Profil „${incoming.profile.name}“ übernehmen? Deine aktuellen Regler werden ersetzt.`}</p>
            <div className="row">
              <button className="primary" onClick={accept}>{incoming.kind === 'deck' ? 'Hinzufügen' : 'Übernehmen'}</button>
              <button onClick={() => setIncoming(null)}>Verwerfen</button>
            </div>
          </div>
        )}
        {page}
      </main>
      <nav aria-label="Bereiche">
        {TABS.map(([key, label]) => (
          <button key={key} aria-current={tab === key && !editing ? 'page' : undefined}
            onClick={() => { setTab(key); setOpen(null); setEditing(null); }}>{label}</button>
        ))}
      </nav>
    </div>
  );
}
