import type { Card, DeckCard } from '../types';

/** Ein Ergebnis von TopDeck.gg, ohne Namen der Spieler. */
export interface Result { leader?: string; decklist?: string; wins?: number; draws?: number; losses?: number }
export interface Event { topCut?: number; isTeamEvent?: boolean; isLeague?: boolean; standings?: Result[] }

/** Was Turnierlisten eines Commanders gemeinsam haben. Nur Summen, keine einzelnen Spieler oder Listen. */
export interface Field {
  /** Gespielte Decks und davon im Top Cut. */
  n: number; cut: number;
  w: number; d: number; l: number;
  /** [Nummer in `names`, Anteil der Listen in Prozent], häufigste zuerst. */
  cards?: [number, number][];
}
export interface TournamentFile { date: string; days: number; min: number; events: number; decks: number; cut: number; names: string[]; commanders: Record<string, Field> }

export const EMPTY: TournamentFile = { date: '', days: 0, min: 0, events: 0, decks: 0, cut: 0, names: [], commanders: {} };

/** TopDeck.gg nennt Partner alphabetisch und doppelseitige Karten nach der Vorderseite. */
export const leaderOf = (commanders: Pick<Card, 'name'>[]) => commanders.map((c) => c.name.split(' // ')[0]).sort().join(' / ');

/** Ab so vielen Decks zeigt die App Zahlen zu einem Commander, ab so vielen Listen auch Karten. */
export const ENOUGH = { decks: 20, lists: 15, share: 15 };

/** Zählt Turniere je Commander zusammen. `find` löst Kartennamen auf. */
export function tally(events: Event[], find: (name: string) => Card | undefined, about: Pick<TournamentFile, 'date' | 'days' | 'min'>): TournamentFile {
  const fields = new Map<string, Field & { lists: number; seen: Map<string, number> }>();
  let used = 0, decks = 0, cuts = 0;
  for (const e of events) {
    if (e.isTeamEvent || e.isLeague || !e.topCut || !e.standings?.length) continue;
    used++;
    e.standings.forEach((r, place) => {
      if (!r.leader) return;
      const key = r.leader.split(' / ').map((x) => x.split(' // ')[0].trim()).sort().join(' / ');
      const f = fields.get(key) ?? { n: 0, cut: 0, w: 0, d: 0, l: 0, lists: 0, seen: new Map<string, number>() };
      fields.set(key, f);
      const made = place < e.topCut! ? 1 : 0;
      f.n++; f.cut += made; decks++; cuts += made;
      f.w += r.wins ?? 0; f.d += r.draws ?? 0; f.l += r.losses ?? 0;
      const cards = cardsOf(r.decklist ?? '', find);
      if (cards.size < 40) return; // kein Text, nur ein Link
      f.lists++;
      for (const name of cards) f.seen.set(name, (f.seen.get(name) ?? 0) + 1);
    });
  }
  const names: string[] = [], at = new Map<string, number>();
  const number = (name: string) => { if (!at.has(name)) { at.set(name, names.length); names.push(name); } return at.get(name)!; };
  const commanders: Record<string, Field> = {};
  for (const [key, { lists, seen, ...f }] of [...fields].sort((a, b) => b[1].n - a[1].n)) {
    if (f.n < ENOUGH.decks) continue;
    commanders[key] = f;
    if (lists >= ENOUGH.lists) {
      f.cards = [...seen].map(([name, n]): [string, number] => [name, Math.round((100 * n) / lists)])
        .filter(([, share]) => share >= ENOUGH.share).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([name, share]) => [number(name), share]);
    }
  }
  return { ...about, events: used, decks, cut: decks ? cuts / decks : 0, names, commanders };
}

/** Kartennamen einer Liste ohne Commander, Standardländer und Sideboard. */
function cardsOf(text: string, find: (name: string) => Card | undefined): Set<string> {
  const out = new Set<string>();
  let skip = false;
  for (const line of text.replace(/\\n/g, '\n').split('\n')) {
    const head = /^~~\s*(.+?)\s*~~$/.exec(line.trim());
    if (head) { skip = !/^main/i.test(head[1]); continue; }
    const m = skip ? null : /^\d+x?\s+(.+?)\s*$/.exec(line.trim());
    const card = m && find(m[1]);
    if (card && !/^Basic/.test(card.type)) out.add(card.name);
  }
  return out;
}

export interface Standout { n: number; share: number; cutRate: number; average: number; winRate: number; missing: [string, number][]; unusual: string[] }

/** Vergleicht eine Liste mit den Turnierlisten ihres Commanders. */
export function compareField(file: TournamentFile, commanders: Card[], list: DeckCard[]): Standout | null {
  const f = file.commanders[leaderOf(commanders)];
  if (!f) return null;
  const own = new Set([...list.map((x) => x.card.name), ...commanders.map((c) => c.name)]);
  const shares = new Map((f.cards ?? []).map(([i, share]) => [file.names[i], share]));
  return {
    n: f.n, share: f.n / Math.max(1, file.decks), cutRate: f.cut / f.n, average: file.cut, winRate: f.w / Math.max(1, f.w + f.d + f.l),
    missing: [...shares].filter(([name, share]) => share >= 50 && !own.has(name)).slice(0, 15),
    unusual: f.cards ? list.filter((x) => !shares.has(x.card.name) && !commanders.includes(x.card) && !/^Basic/.test(x.card.type)).map((x) => x.card.name) : [],
  };
}
