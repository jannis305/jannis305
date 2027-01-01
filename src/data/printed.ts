import { normalize } from '../import/resolve';

const SEARCH = 'https://api.scryfall.com/cards/search?unique=cards&q=';
/** So viele Namen passen in eine Anfrage. */
const BATCH = 15;
/** Scryfall bittet um Pausen zwischen den Anfragen. */
const PAUSE = 120;
interface Found { name: string; printed_name?: string; card_faces?: { printed_name?: string }[] }
export interface Printed { name: string; printed: string }
const known = new Map<string, Promise<Printed[]>>();

/** Anführungszeichen und Klammern hätten in der Suche eine eigene Bedeutung. */
const clean = (s: string) => s.replace(/["“”„()\\:<>=]/g, ' ').replace(/\s+/g, ' ').trim();
/** Die aufgedruckten Namen: der ganze und die einzelnen Seiten. */
const prints = (c: Found) => [c.printed_name, ...(c.card_faces ?? []).map((f) => f.printed_name)].filter((n): n is string => Boolean(n));

async function search(q: string): Promise<Found[]> {
  const res = await fetch(SEARCH + encodeURIComponent(q));
  if (res.status === 404 || res.status === 400) return [];
  if (!res.ok) throw new Error(`Scryfall ${res.status}`);
  return ((await res.json()) as { data?: Found[] }).data ?? [];
}

/** Karten, auf denen dieser Name in einer anderen Sprache steht. An Scryfall geht nur der getippte Name. */
export function printedLike(query: string): Promise<Printed[]> {
  const q = clean(query).toLowerCase();
  let have = known.get(q);
  if (!have) {
    have = search(`lang:any "${q}"`).then((list) => list.flatMap((c) => { const p = prints(c); return p.length ? [{ name: c.name, printed: p[0] }] : []; }));
    known.set(q, have);
    have.catch(() => known.delete(q));
  }
  return have;
}

const key = (s: string) => normalize(s) || s.trim().toLowerCase();

/** Englische Namen zu Namen in anderen Sprachen, z. B. für eine deutsche Liste. Was Scryfall nicht kennt, fehlt. */
export async function toEnglish(names: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>(), all = [...new Set(names)].filter((n) => clean(n).length > 1);
  for (let i = 0; i < all.length; i += BATCH) {
    if (i) await new Promise((r) => setTimeout(r, PAUSE));
    const part = all.slice(i, i + BATCH);
    const found = await search(`lang:any (${part.map((n) => `!"${clean(n)}"`).join(' or ')})`);
    const byPrint = new Map(found.flatMap((c) => prints(c).map((p) => [key(p), c.name] as const)));
    for (const n of part) { const hit = byPrint.get(key(n)); if (hit) out.set(n, hit); }
  }
  return out;
}
