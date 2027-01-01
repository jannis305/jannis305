import { pathOf, readTypical, slugOf, type Typical } from '../analysis/guess';
import { readPrecon, type Precon, type PreconList } from '../analysis/precon';

const ROOT = 'https://json.edhrec.com/pages/';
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
      let page = await get(`average-decks/${key}`) as { redirect?: unknown } | null;
      // Partner stehen manchmal unter der anderen Reihenfolge.
      const moved = typeof page?.redirect === 'string' ? /^\/average-decks\/([a-z0-9-]+)/.exec(page.redirect)?.[1] : undefined;
      if (moved && moved !== slug) page = await get(`average-decks/${pathOf(moved, bracket, theme)}`) as typeof page;
      return readTypical(page, commanders);
    })();
    known.set(key, have);
    have.catch(() => known.delete(key));
  }
  return have;
}

let index: Promise<Precon[]> | undefined;
/** Alle Precons, zum Aussuchen. Die Datei gehört zur App. */
export const loadPrecons = () => (index ??= fetch('./precons.json').then((r) => { if (!r.ok) throw new Error('precons.json'); return r.json() as Promise<Precon[]>; }).catch((e: unknown) => { index = undefined; throw e; }));

const boxes = new Map<string, Promise<PreconList | null>>();
/** Die Liste eines Precons und die üblichen Änderungen, möglichst für diesen Commander. */
export function preconList(precon: Precon, commanders: string[]): Promise<PreconList | null> {
  const own = commanders[0] === undefined || precon.commanders.includes(commanders[0]), key = own ? precon.slug : `${precon.slug}/${slugOf(commanders)}`;
  let have = boxes.get(key);
  if (!have) {
    have = (async () => readPrecon(await get(`precon/${key}`) ?? (own ? null : await get(`precon/${precon.slug}`))))();
    boxes.set(key, have);
    have.catch(() => boxes.delete(key));
  }
  return have;
}
