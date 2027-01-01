import { pathOf, readTypical, slugOf, type Typical } from '../analysis/guess';

const ROOT = 'https://json.edhrec.com/pages/average-decks/';
const known = new Map<string, Promise<Typical | null>>();

async function get(path: string): Promise<unknown> {
  const res = await fetch(`${ROOT}${path}.json`);
  // Seiten, die es nicht gibt, meldet EDHREC als 403.
  if (res.status === 403 || res.status === 404) return null;
  if (!res.ok) throw new Error(`EDHREC ${res.status}`);
  return res.json();
}

/**
 * Die typische Liste für diesen Commander, auf Wunsch nur aus Decks eines Brackets oder einer Spielweise. Null, wenn es keine gibt.
 * An EDHREC geht nur der Name des Commanders, nichts über die Spieler.
 */
export function typicalList(commanders: string[], bracket = 0, theme?: string): Promise<Typical | null> {
  const slug = slugOf(commanders), key = pathOf(slug, bracket, theme);
  let have = known.get(key);
  if (!have) {
    have = (async () => {
      let page = await get(key) as { redirect?: unknown } | null;
      // Partner stehen manchmal unter der anderen Reihenfolge.
      const moved = typeof page?.redirect === 'string' ? /^\/average-decks\/([a-z0-9-]+)/.exec(page.redirect)?.[1] : undefined;
      if (moved && moved !== slug) page = await get(pathOf(moved, bracket, theme)) as typeof page;
      return readTypical(page, commanders);
    })();
    known.set(key, have);
    have.catch(() => known.delete(key));
  }
  return have;
}
