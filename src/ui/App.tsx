import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CardIndex } from '../import/resolve';
import { ComboIndex, type ComboFile } from '../data/combos';
import { change, cleanPod, load, putDeck, save, sortShared, takeShared, type SavedDeck, type State } from '../data/store';
import { impactOf, knownTests, sameList, suggestFor, testHand, tryList, useAnalyses } from '../data/useAnalyses';
import { usePodSim } from '../data/usePodSim';
import { readShared, sharedPart, type Shared } from '../settings/share';
import { DeckEditor } from './DeckEditor';
import { GuessPage } from './GuessPage';
import { DeckPage } from './DeckPage';
import { DeckList } from './DeckList';
import { GamesPage } from './GamesPage';
import { Incoming } from './Incoming';
import { LifeSetup } from './LifeSetup';
import { record } from '../analysis/gameLog';
import { LifeTable } from './LifeTable';
import { loadLife, saveLife, type LifeGame } from '../life/lifeGame';
import { Moved } from './Moved';
import { PodPage } from './PodPage';
import { SimulatePage, simTable, type SimTable } from './SimulatePage';
import { SettingsPage } from './SettingsPage';
import { useLayer, useScroll } from './back';
import { Ask, Symbol } from './parts';

type Tab = 'decks' | 'pod' | 'simulate' | 'games' | 'settings';
const TABS: [Tab, string][] = [['decks', 'Decks'], ['pod', 'Pod'], ['simulate', 'Simulate'], ['games', 'Games'], ['settings', 'Settings']];

export function App() {
  const [state, setState] = useState<State>(load);
  const [index, setIndex] = useState<CardIndex | null>(null);
  const [combos, setCombos] = useState<ComboIndex | null>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<Tab>('decks');
  const [filter, setFilter] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ deck: SavedDeck | null; playerId?: string; text?: string; /** Ohne Liste: Das Deck wird geschätzt. */ guess?: boolean;
    /** Woher die Schätzung kommt: Dort geht es danach weiter, beim Zähler mit dem Platz und Namen des Gastes. */ from?: 'life' | 'simulate' | 'games'; seat?: string; person?: string } | null>(null);
  const [incoming, setIncoming] = useState<(Shared & { hash: string }) | null>(null);
  const [storageFull, setStorageFull] = useState(false);
  // Eine laufende Partie geht nach dem Neuladen genau dort weiter.
  const [life, setLife] = useState<LifeGame | null>(loadLife);
  const [seating, setSeating] = useState(false);
  const [joined, setJoined] = useState<{ id: string; seat: string } | null>(null);
  // Ohne eigene Wahl sitzt der Pod am Tisch.
  const [table, setTable] = useState<SimTable | null>(null);
  const sim = usePodSim();

  useEffect(() => {
    const get = (file: string) => fetch(file).then((r) => { if (!r.ok) throw new Error(file); return r.text(); });
    Promise.all([get('./cards.json'), get('./combos.json')])
      .then(([d, c]) => { setCombos(new ComboIndex(JSON.parse(c) as ComboFile)); setIndex(new CardIndex(d)); })
      .catch(() => setError('Card data could not be loaded. Check your connection and reload the page.'));
  }, []);

  useEffect(() => { setStorageFull(!save(state)); }, [state]);
  // Bittet den Browser, die Decks nicht bei Platzmangel zu löschen.
  const some = state.decks.length > 0;
  useEffect(() => { if (some) void navigator.storage?.persist?.().catch(() => {}); }, [some]);
  // Ungespeicherte Änderungen gehen nicht ohne Rückfrage verloren.
  const dirty = useRef(false);
  const [leaving, setLeaving] = useState<{ go: () => void } | null>(null);
  const leave = (go: () => void) => { if (dirty.current) setLeaving({ go }); else go(); };
  const playing = Boolean(life?.open);
  useLayer(tab !== 'decks', () => setTab('decks'));
  useLayer(open !== null, () => setOpen(null));
  useLayer(seating, () => setSeating(false));
  useLayer(editing !== null, () => leave(() => setEditing(null)));
  useLayer(playing, () => setLife((g) => g && { ...g, open: false }));
  useScroll([tab, open, seating, Boolean(editing), Boolean(editing?.guess), playing].join(), [tab !== 'decks', open, seating, editing, playing].filter(Boolean).length);
  useEffect(() => { saveLife(life); }, [life]);

  /** Liest einen geteilten Link und fragt, ob er übernommen werden soll. Sagt, ob das ging. */
  const receive = useCallback(async (hash: string) => {
    try {
      const s = index && await readShared(hash, index);
      if (s) { setIncoming({ ...s, hash }); setError(''); scrollTo(0, 0); }
      return Boolean(s);
    } catch { setError('The shared link is incomplete or damaged.'); return false; }
  }, [index]);
  useEffect(() => {
    if (!index) return;
    const read = () => {
      // Aus einer anderen App geteilter Text kommt als Abfrage an: entweder ein Link aus Pod Check oder eine Liste.
      const query = new URLSearchParams(location.search), text = [query.get('text'), query.get('url')].filter(Boolean).join('\n') || query.get('title') || '';
      const link = sharedPart(text);
      if (text && !link) setEditing({ deck: null, text });
      void receive(link ?? location.hash);
      if (location.hash || text) history.replaceState(history.state, '', location.pathname);
    };
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, [index, receive]);

  const patchDeck = useCallback((id: string, patch: Partial<SavedDeck>) =>
    setState((s) => ({ ...s, decks: s.decks.map((d) => (d.id === id ? change(d, patch) : d)) })), []);
  const { views, refreshing, refresh } = useAnalyses(state.decks, index, combos, state.settings, state.podSize);

  const store = (d: SavedDeck, player: string) => setState((s) => putDeck(s, d, player));
  const refine = (id: string) => { const deck = state.decks.find((d) => d.id === id); if (deck) setEditing({ deck, playerId: deck.playerId, guess: true, from: 'games' }); };
  const skip = (id: string, games: number) => { const guess = state.decks.find((d) => d.id === id)?.guess; if (guess) patchDeck(id, { guess: { ...guess, games } }); };
  /** Ein geschätztes Deck ist gespeichert: zurück dorthin, wo es gebraucht wird. */
  const placed = (id: string) => {
    const { from, seat } = editing!;
    setEditing(null);
    if (from === 'life') setJoined({ id, seat: seat! });
    else if (from === 'simulate') {
      const t = table ?? simTable(state.pod, state.podSize), at = t.seats.findIndex((x) => !state.decks.some((d) => d.id === x));
      setTable({ ...t, seats: t.seats.map((x, i) => (i === at ? id : x)) });
    } else if (!from && tab !== 'pod') { setTab('decks'); setOpen(id); }
  };
  const renamePlayer = (id: string, name: string) => setState((s) => ({ ...s, players: s.players.map((p) => (p.id === id ? { ...p, name } : p)) }));
  const removePlayer = (id: string) => setState((s) => ({
    ...s, players: s.players.filter((p) => p.id !== id),
    decks: s.decks.map((d) => (d.playerId === id ? { ...d, playerId: undefined } : d)),
  }));
  const remove = (id: string) => {
    setState((s) => ({ ...s, decks: s.decks.filter((d) => d.id !== id), pod: s.pod.filter((x) => x !== id) }));
    setOpen(null);
  };
  const arrivals = useMemo(() => (incoming?.kind === 'decks' && index ? sortShared(state, incoming.decks, (a, b) => sameList(a, b, index)) : []), [incoming, index, state]);
  const accept = () => {
    if (incoming?.kind === 'decks') {
      const taken = arrivals.map((a) => ({ ...a, id: a.have?.id ?? crypto.randomUUID() }));
      setState((s) => takeShared(s, taken));
      setTab('decks');
      setFilter('');
      setOpen(taken.length === 1 ? taken[0].id : null);
    } else if (incoming?.kind === 'profile') {
      const p = incoming.profile;
      setState((s) => ({ ...s, settings: p.settings, profiles: [...s.profiles.filter((x) => x.name !== p.name), p] }));
      setTab('settings');
    }
    setIncoming(null);
  };

  const view = views.find((v) => v.saved.id === open);
  if (life?.open) return (
    <LifeTable game={life} art={state.art} onGame={setLife} onDiscard={() => setLife(null)}
      onSave={(g) => { setState((s) => ({ ...s, games: [...s.games, g] })); setLife(null); setTab('games'); setOpen(null); }} />
  );
  const counter = <button onClick={() => (life ? setLife({ ...life, open: true }) : setSeating(true))}>{life ? 'Resume game' : 'Life counter'}</button>;
  let page;
  if (editing?.guess && index && combos) {
    page = <GuessPage index={index} deck={editing.deck} players={state.players} playerId={editing.playerId} person={editing.person} combos={combos} count={state.decks.length} art={state.art} onDirty={(x) => { dirty.current = x; }}
      games={editing.deck ? record(state.games, editing.deck.id) : undefined}
      onTest={(text, commanders, guess) => tryList({ id: '', name: '', text, commanders, adjust: 0, note: '', guess }, text, index, combos, state.settings, state.podSize)}
      onCancel={() => leave(() => setEditing(null))}
      onSave={(d, player) => { store(d, player); placed(d.id); }} />;
  } else if (editing && index) {
    page = <DeckEditor index={index} deck={editing.deck} players={state.players} playerId={editing.playerId} start={editing.text} count={state.decks.length} art={state.art} onDirty={(x) => { dirty.current = x; }} onLink={(hash) => void receive(hash).then((ok) => { if (ok) setEditing(null); })}
      onCancel={() => leave(() => setEditing(null))} onGuess={() => setEditing({ ...editing, guess: true })}
      onSave={(d, player) => { store(d, player); setEditing(null); setTab('decks'); setOpen(d.id); }} />;
  } else if (seating) {
    page = null;
  } else if (view && index && combos) {
    page = <DeckPage view={view} tests={knownTests(view, state.podSize)} index={index} onTry={(text, commanders) => tryList({ ...view.saved, ...(commanders && { commanders }) }, text, index, combos, state.settings, state.podSize)} onImpact={() => impactOf(view, combos, state.podSize)} onHand={(hand) => testHand(view, state.podSize, hand)} onSuggest={() => suggestFor(view, index, combos, state.podSize)} art={state.art} onArt={() => setState((s) => ({ ...s, art: true }))} games={state.games} player={state.players.find((p) => p.id === view.saved.playerId)?.name} settings={state.settings} from={tab === 'decks' ? 'All decks' : TABS.find(([key]) => key === tab)![1]} onBack={() => setOpen(null)} onEdit={() => setEditing({ deck: view.saved, playerId: view.saved.playerId })} onRefine={() => setEditing({ deck: view.saved, playerId: view.saved.playerId, guess: true })}
      onPatch={(p) => patchDeck(view.saved.id, p)} onDelete={() => remove(view.saved.id)} />;
  } else if (tab === 'settings') {
    page = <SettingsPage state={state} views={views} dataDate={index?.date ?? ''} index={index} onChange={(p) => setState((s) => ({ ...s, ...p }))} />;
  } else if (tab === 'games') {
    page = <GamesPage counter={counter} art={state.art} games={state.games} views={views} gap={state.settings.ok} onRefine={refine} onSkip={skip} onPod={() => setTab('pod')} onOpen={setOpen} onAdjust={(id, adjust) => patchDeck(id, { adjust })}
      onRemove={(id) => setState((s) => ({ ...s, games: s.games.filter((g) => g.id !== id) }))} />;
  } else if (tab === 'simulate') {
    page = <SimulatePage counter={counter} views={views} players={state.players} table={table ?? simTable(state.pod, state.podSize)} onTable={setTable}
      index={index} combos={combos} run={sim.run} onStart={(key, seats) => void sim.start(key, seats)} onCancel={sim.cancel} onAdd={() => setEditing({ deck: null })} onGuess={() => setEditing({ deck: null, guess: true, from: 'simulate' })} />;
  } else if (tab === 'pod') {
    page = <PodPage counter={counter} art={state.art} views={views} pod={state.pod} players={state.players} settings={state.settings} size={state.podSize} onSize={(podSize) => setState((s) => ({ ...s, podSize }))}
      onPod={(pod) => setState((s) => ({ ...s, pod: cleanPod(pod, s.decks) }))} onOpen={setOpen} onAdd={() => setEditing({ deck: null })} onGuess={() => setEditing({ deck: null, guess: true })}
      onSimulate={() => { setTable(simTable(state.pod, state.podSize)); setTab('simulate'); }}
      onLog={(g) => setState((s) => ({ ...s, games: [...s.games, g] }))} games={state.games} onRefine={refine} onSkip={skip} />;
  } else {
    page = <DeckList gap={state.settings.ok} filter={filter} onFilter={setFilter} views={views} refreshing={refreshing} onRefresh={refresh} players={state.players} ready={Boolean(index)} hasDecks={state.decks.length > 0} art={state.art} onOpen={setOpen}
      onAdd={(playerId) => setEditing({ deck: null, playerId })} onRename={renamePlayer} onRemovePlayer={removePlayer}
      index={index} />;
  }

  return (
    <div className="shell">
      <main>
        <Moved />
        {error && <p className="banner bad" role="alert">{error}</p>}
        {storageFull && <p className="banner bad" role="alert">Your browser is not saving anything. Your decks will be gone once you close this page.</p>}
        {incoming && (incoming.kind === 'profile' || arrivals.length > 0) && <Incoming shared={incoming} link={location.origin + location.pathname + incoming.hash} arrivals={arrivals} onAccept={accept} onDiscard={() => setIncoming(null)} />}
        {page}
        {/* Bleibt stehen, während für einen Gast ein Deck geschätzt wird. Sonst wären Plätze und Einstellungen weg. */}
        {seating && <div hidden={Boolean(editing)}><LifeSetup views={views} pod={state.pod} players={state.players} size={state.podSize} joined={joined} onGuess={(seat, person) => setEditing({ deck: null, guess: true, from: 'life', seat, person })}
          onCancel={() => setSeating(false)} onStart={(g) => { setLife(g); setSeating(false); }} /></div>}
      </main>
      <nav aria-label="Sections">
        {TABS.map(([key, label]) => (
          <button key={key} aria-current={tab === key && !editing ? 'page' : undefined}
            onClick={() => leave(() => { setTab(key); setOpen(null); setEditing(null); setSeating(false); })}><Symbol name={key} />{label}</button>
        ))}
      </nav>
      {leaving && <Ask title="Discard your changes?" yes="Discard" no="Keep editing" onNo={() => setLeaving(null)} onYes={() => { dirty.current = false; setLeaving(null); leaving.go(); }} />}
    </div>
  );
}
