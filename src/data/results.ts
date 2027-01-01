import type { Impact, Impacts } from '../analysis/cardImpact';
import type { PodStats } from '../analysis/podGame';
import type { SimResult } from '../analysis/simulate';
import type { Pace } from '../rules/brackets';

declare const __BUILD__: string;
/** Ein gespeichertes Ergebnis. `old`: Die App rechnet inzwischen genauer. */
export interface Known<T> { value: T; old: boolean }
type Box = { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void };

/**
 * Ergebnisse der Testpartien im Speicher des Geräts. Sie bleiben nach dem Schließen und nach einem Update der App erhalten.
 * Nach einem Update gelten sie als alt, bis jemand neu rechnen lässt.
 */
export class Results<T> {
  private items?: Map<string, [build: string, value: T]>;
  private later?: ReturnType<typeof setTimeout>;
  private full = false;
  constructor(readonly name: string, private most: number, private fits: (x: unknown) => boolean, private build = __BUILD__, private box: () => Box = () => localStorage) {}

  private all() {
    if (this.items) return this.items;
    this.items = new Map();
    try {
      const x = JSON.parse(this.box().getItem(this.name) ?? '[]') as unknown;
      if (Array.isArray(x)) for (const e of x as unknown[]) if (Array.isArray(e) && e.length === 3 && typeof e[0] === 'string' && this.fits(e[2])) this.items.set(e[0], [String(e[1]), e[2] as T]);
    } catch { /* Ohne Speicher rechnet die App beim nächsten Mal neu. */ }
    return this.items;
  }
  get(key: string): Known<T> | undefined {
    const x = this.all().get(key);
    return x && { value: x[1], old: x[0] !== this.build };
  }
  set(key: string, value: T) {
    const all = this.all();
    // Das Neueste steht hinten, das Älteste fällt zuerst heraus.
    all.delete(key); all.set(key, [this.build, value]);
    while (all.size > this.most) all.delete(all.keys().next().value!);
    this.later ??= setTimeout(() => this.flush(), 400);
  }
  /** Vergisst alles, worauf `what` zutrifft. */
  forget(what: (key: string) => boolean) {
    for (const k of [...this.all().keys()]) if (what(k)) this.items!.delete(k);
    this.later ??= setTimeout(() => this.flush(), 400);
  }
  flush() {
    if (!this.later) return;
    clearTimeout(this.later); this.later = undefined;
    if (this.full) return;
    try { this.box().setItem(this.name, JSON.stringify([...this.all()].map(([k, [b, v]]) => [k, b, v]))); } catch { this.drop(); }
  }
  /** Macht Platz, wenn der Speicher voll ist. Die Decks gehen vor. */
  drop() {
    this.full = true;
    try { this.box().removeItem(this.name); } catch { /* Dann ist auch nichts gespeichert. */ }
  }
}

const number = (x: unknown) => typeof x === 'number';
const isSim = (x: unknown) => {
  const s = x as SimResult | null;
  return Boolean(s && number(s.typical) && number(s.early) && number(s.players) && number(s.cards) && number(s.burnShare) && number(s.mulligans) && number(s.comboShare) && number(s.lockShare)
    && Array.isArray(s.win) && Array.isArray(s.wonBy) && Array.isArray(s.example) && s.stuck && typeof s.stuck === 'object');
};
const isPace = (x: unknown) => Array.isArray(x) ? x.every(number) : Boolean(x && number((x as Pace).bracket) && Array.isArray((x as Pace).steps));

export const sims = new Results<SimResult>('deckvergleich-sims-v1', 200, isSim);
export const paces = new Results<Pace | number[]>('deckvergleich-pace-v2', 300, isPace);
const isImpacts = (x: unknown): x is Impact[] => Array.isArray(x) && x.every((i: Impact | null) => i && typeof i.name === 'string' && number(i.turns));
const isTest = (x: unknown) => isImpacts(x) || Boolean(x && isImpacts((x as Impacts).best) && isImpacts((x as Impacts).weakest));
const isTable = (x: unknown) => {
  const s = x as PodStats | null;
  return Boolean(s && number(s.games) && number(s.none) && Array.isArray(s.ends) && Array.isArray(s.seats) && s.seats.every((p) => p && p.how && [p.turns, p.out, p.locked, p.jails].every(Array.isArray)));
};
/** „Best and weakest cards“ und „Cards to try“. */
export const cardTests = new Results<Impacts | Impact[]>('deckvergleich-cards-v1', 60, isTest);
/** Partien am Tisch aus „Simulate“. */
export const tables = new Results<PodStats>('deckvergleich-tables-v1', 40, isTable);
const ALL = [sims, paces, cardTests, tables];
/** Löscht alle gespeicherten Ergebnisse, damit die Decks Platz haben. */
export const dropResults = () => { for (const r of ALL) r.drop(); };
// Beim Schließen sofort sichern, sonst fehlt das zuletzt Gerechnete.
if (typeof document === 'object') {
  const keep = () => { for (const r of ALL) r.flush(); };
  addEventListener('pagehide', keep);
  document.addEventListener('visibilitychange', () => { if (document.hidden) keep(); });
  // Der frühere Zwischenspeicher galt nur bis zum nächsten Update.
  try { localStorage.removeItem('deckvergleich-pace-v1'); } catch { /* Ohne Speicher gibt es auch nichts zu löschen. */ }
}
