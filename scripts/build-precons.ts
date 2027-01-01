/**
 * Schreibt public/precons.json: welche Precons es gibt, mit welchem Commander und welche anderen Commander Spieler aus demselben Deck nehmen.
 * Die Listen selbst lädt die App erst, wenn jemand ein Precon wählt. Quelle: EDHREC. Bekannte Precons werden nicht noch einmal abgefragt.
 * Aufruf: npm run precons   (braucht public/cards.json). Ist EDHREC nicht erreichbar, bleibt die Datei, wie sie ist.
 */
import { readFile, writeFile } from 'node:fs/promises';
import type { Precon } from '../src/analysis/precon';
import { loadData } from '../tests/reference';

const ROOT = 'https://json.edhrec.com/pages', HEADERS = { 'User-Agent': 'commander-deck-vergleich/0.1' }, FILE = 'public/precons.json';
/** Ab so vielen Decks auf EDHREC gilt ein anderer Commander als üblich. */
const OTHERS_FROM = 20;
interface Page { deck?: { commander?: string[] }; precon_commander_counts?: { value: string; count: number }[]; container?: { json_dict?: { cardlists?: { header: string; cardviews: { label?: string; url?: string }[] }[] } } }
const get = async (path: string): Promise<Page> => {
  const res = await fetch(`${ROOT}/${path}.json`, { headers: HEADERS });
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res.json() as Promise<Page>;
};

const old = JSON.parse(await readFile(FILE, 'utf8').catch(() => '[]')) as Precon[];
try {
  const { index } = loadData();
  /** Paare stehen bei EDHREC als „A // B“, doppelseitige Karten nur mit der Vorderseite. */
  const names = (s: string) => { const whole = index.find(s); return (whole ? [whole] : s.split(' // ').map((n) => index.find(n))).map((c) => c?.name); };
  const known = new Map(old.map((p) => [p.slug, p])), out: Precon[] = [];
  const all = ((await get('precon')).container?.json_dict?.cardlists ?? []).flatMap((l) => l.cardviews.map((c) => ({ set: l.header, name: c.label ?? '', slug: /^\/precon\/([a-z0-9-]+)$/.exec(c.url ?? '')?.[1] ?? '' })));
  if (all.length < 100) throw new Error(`nur ${all.length} Precons`);
  for (const p of all.filter((x) => x.slug && x.name)) {
    const have = known.get(p.slug);
    if (have) { out.push(have); continue; }
    const page = await get(`precon/${p.slug}`), commanders = (page.deck?.commander ?? []).map((n) => index.find(n)?.name);
    await new Promise((r) => setTimeout(r, 100));
    if (!commanders.length || commanders.some((n) => !n)) { console.warn(`übersprungen: ${p.name}`); continue; }
    const others = (page.precon_commander_counts ?? []).filter((c) => c.count >= OTHERS_FROM).map((c) => names(c.value)).filter((n): n is string[] => n.every(Boolean)).map((n) => n.join(' + ')).filter((n) => n !== commanders.join(' + '));
    out.push({ slug: p.slug, name: p.name, set: p.set.replace(/^Secret Lair: .*/, 'Secret Lair'), commanders: commanders as string[], others: others.slice(0, 12) });
  }
  await writeFile(FILE, `${JSON.stringify(out).replace(/\},\{/g, '},\n{')}\n`);
  console.log(`${out.length} Precons, davon ${out.filter((p) => !known.has(p.slug)).length} neu`);
} catch (e) {
  if (!old.length) throw e;
  console.warn(`Precons bleiben beim alten Stand: ${String(e)}`);
}
