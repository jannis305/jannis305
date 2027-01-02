/**
 * Baut public/cards.json aus den Bulk-Dateien von Scryfall und
 * public/combos.json aus den Combos von Commander Spellbook.
 * Aufruf: npm run data   (Dateien werden in .cache/ einen Tag lang wiederverwendet)
 */
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { categorize, type RawCard } from '../src/analysis/categorize';
import { commanderWants, tribeWords } from '../src/analysis/commander';
import { packCombos, type ApiVariant } from '../src/data/combos';

const HEADERS = { 'User-Agent': 'commander-deck-vergleich/0.1', Accept: 'application/json' };
const SKIP_LAYOUTS = new Set(['token', 'double_faced_token', 'emblem', 'art_series', 'vanguard', 'scheme', 'planar', 'reversible_card']);

/** Bulk-Dateien kommen als gepacktes JSONL: ein Objekt pro Zeile. */
async function bulk<T>(type: string): Promise<T[]> {
  const file = `.cache/${type}.jsonl.gz`;
  const fresh = await stat(file).then((s) => Date.now() - s.mtimeMs < 86_400_000, () => false);
  if (!fresh) {
    const meta = await fetch(`https://api.scryfall.com/bulk-data/${type}`, { headers: HEADERS });
    if (!meta.ok) throw new Error(`Scryfall bulk-data/${type}: ${meta.status} ${await meta.text()}`);
    const { jsonl_download_uri: uri } = (await meta.json()) as { jsonl_download_uri?: string };
    if (!uri) throw new Error(`Scryfall bulk-data/${type}: kein Download-Link in der Antwort`);
    const res = await fetch(uri, { headers: HEADERS });
    if (!res.ok) throw new Error(`${uri}: ${res.status}`);
    await mkdir('.cache', { recursive: true });
    await writeFile(file, Buffer.from(await res.arrayBuffer()));
  }
  const raw = await readFile(file);
  const text = (raw[0] === 0x1f && raw[1] === 0x8b ? gunzipSync(raw) : raw).toString('utf8');
  return text.split('\n').filter(Boolean).map((l) => JSON.parse(l) as T);
}

interface Tag { id: string; slug: string; parent_ids: string[]; taggings: { oracle_id: string }[] }

const SPELLBOOK = 'https://backend.commanderspellbook.com/variants/';
/**
 * Alle Combos aus zwei Karten, auch mit „einem passenden Zauber“, und verbreitete Combos mit drei oder vier Karten.
 * Selten gezählt werden auch Combos neuer Karten und solche, die ihren Commander brauchen: Die kommen trotzdem dazu.
 */
const COMBO_QUERIES = ['legal:commander cards=2 templates=0 popularity<100', 'legal:commander cards=2 templates>=1 popularity<100', 'legal:commander cards<=3 popularity>=100', 'legal:commander cards=4 popularity>=1000',
  'legal:commander cards=3 popularity<100 is:commander', 'legal:commander cards=4 popularity<1000 is:commander',
  'legal:commander cards=3 popularity<100 popularity>=2 is:featured -is:commander', 'legal:commander cards=4 popularity<1000 popularity>=50 is:featured -is:commander'];

async function combos(): Promise<ApiVariant[]> {
  const file = '.cache/combos.json';
  if (await stat(file).then((s) => Date.now() - s.mtimeMs < 86_400_000, () => false)) return JSON.parse(await readFile(file, 'utf8')) as ApiVariant[];
  const get = async (q: string, offset: number) => {
    const url = `${SPELLBOOK}?${new URLSearchParams({ q, limit: '100', offset: String(offset), count: 'true' })}`;
    for (let attempt = 1; ; attempt++) {
      const res = await fetch(url, { headers: HEADERS });
      if (res.ok) return (await res.json()) as { count: number; results: ApiVariant[] };
      if (attempt === 4) throw new Error(`Commander Spellbook: ${res.status} bei ${url}`);
      await new Promise((r) => setTimeout(r, attempt * 3000));
    }
  };
  const all: ApiVariant[] = [];
  for (const q of COMBO_QUERIES) {
    const first = await get(q, 0);
    all.push(...first.results);
    const offsets: number[] = [];
    for (let o = 100; o < first.count; o += 100) offsets.push(o);
    // Vier gleichzeitige Anfragen, um den Dienst nicht zu belasten.
    for (let i = 0; i < offsets.length; i += 4) {
      const pages = await Promise.all(offsets.slice(i, i + 4).map((o) => get(q, o)));
      for (const p of pages) all.push(...p.results);
    }
  }
  // Ändert Spellbook seine Felder, bricht das Update hier ab, statt falsche Daten zu veröffentlichen.
  if (!all.every((v) => typeof v.manaValueNeeded === 'number' && v.uses?.length && v.uses.every((u) => u.zoneLocations?.length) && Array.isArray(v.requires) && v.produces?.every((p) => p.feature?.name))) throw new Error('Commander Spellbook liefert andere Felder als erwartet.');
  const slim = all.map(({ uses, requires, produces, manaValueNeeded, notablePrerequisites }) => ({
    uses: uses.map((u) => ({ card: { name: u.card.name }, mustBeCommander: u.mustBeCommander, zoneLocations: u.zoneLocations })),
    requires: requires.map((r) => ({ template: { name: r.template.name, scryfallQuery: r.template.scryfallQuery } })), produces: produces.map((p) => ({ feature: { name: p.feature.name } })), manaValueNeeded, ...(notablePrerequisites && { notablePrerequisites }),
  }));
  await mkdir('.cache', { recursive: true });
  await writeFile(file, JSON.stringify(slim));
  return slim;
}

/** Fragt bei Scryfall ab, welche Karten eine Combo-Bedingung wie „Persist Creature“ erfüllen. */
async function comboTemplates(variants: ApiVariant[]): Promise<Map<string, string[]>> {
  const file = '.cache/templates.json';
  if (await stat(file).then((s) => Date.now() - s.mtimeMs < 86_400_000, () => false)) return new Map(JSON.parse(await readFile(file, 'utf8')) as [string, string[]][]);
  const queries = new Map<string, string>();
  for (const v of variants) for (const { template: t } of v.requires) if (t.scryfallQuery) queries.set(t.name, t.scryfallQuery);
  const out = new Map<string, string[]>();
  for (const [name, q] of queries) {
    const cards: string[] = [];
    let url: string | undefined = `https://api.scryfall.com/cards/search?${new URLSearchParams({ q: `(${q}) legal:commander` })}`;
    for (let page = 0; url; page++) {
      // Sehr allgemeine Bedingungen erfüllt praktisch jedes Deck, sie bleiben ungeprüft.
      if (page === 5) { cards.length = 0; break; }
      await new Promise((r) => setTimeout(r, 550));
      let res = await fetch(url, { headers: HEADERS });
      if (res.status === 429) { await new Promise((r) => setTimeout(r, 30_000)); res = await fetch(url, { headers: HEADERS }); }
      if (!res.ok) { console.warn(`Bedingung „${name}“ nicht prüfbar (${res.status})`); cards.length = 0; break; }
      const body = (await res.json()) as { data: { name: string }[]; next_page?: string };
      cards.push(...body.data.map((c) => c.name));
      url = body.next_page;
    }
    if (cards.length) out.set(name, cards);
  }
  await writeFile(file, JSON.stringify([...out]));
  return out;
}

/** Zweitnamen aus Sonderdrucken, z. B. „Awesome Android“ für Containment Construct. */
async function flavorNames(): Promise<Map<string, Set<string>>> {
  interface Print { oracle_id?: string; flavor_name?: string; card_faces?: { flavor_name?: string }[] }
  const names = new Map<string, Set<string>>();
  let url: string | undefined = 'https://api.scryfall.com/cards/search?q=has%3Aflavorname&unique=prints';
  while (url) {
    const res: Response = await fetch(url, { headers: HEADERS });
    if (!res.ok) throw new Error(`Scryfall-Suche: ${res.status}`);
    const page = (await res.json()) as { data: Print[]; next_page?: string };
    for (const c of page.data) for (const n of [c.flavor_name, ...(c.card_faces ?? []).map((f) => f.flavor_name)]) {
      if (n && c.oracle_id) names.set(c.oracle_id, (names.get(c.oracle_id) ?? new Set()).add(n));
    }
    url = page.next_page;
    await new Promise((r) => setTimeout(r, 500));
  }
  return names;
}

const [cards, tagFile, variants, flavor] = await Promise.all([
  bulk<RawCard>('oracle-cards'), bulk<Tag>('oracle-tags'), combos(), flavorNames(),
]);
if (variants.length < 8000) throw new Error(`Nur ${variants.length} Combos gelesen, erwartet sind über 8.000.`);

// Karten tragen nur den genauesten Tag, die Obertags werden hier ergänzt.
const tagById = new Map(tagFile.map((t) => [t.id, t]));
const tags = new Map<string, Set<string>>();
for (const t of tagFile) {
  const slugs = new Set<string>();
  const walk = (x: Tag | undefined) => {
    if (!x || slugs.has(x.slug)) return;
    slugs.add(x.slug);
    x.parent_ids.forEach((id) => walk(tagById.get(id)));
  };
  walk(t);
  for (const { oracle_id: id } of t.taggings) {
    if (!tags.has(id)) tags.set(id, new Set());
    for (const s of slugs) tags.get(id)!.add(s);
  }
}
if (!tagById.size) throw new Error('Keine Tags gelesen. Hat sich das Format von oracle-tags geändert?');

const strength = JSON.parse(await readFile('scripts/commander-strength.json', 'utf8')) as Record<string, [number, number]>;
const pairs = new Map<string, [string, number][]>();
for (const [name, [x]] of Object.entries(strength)) {
  const [a, b] = name.split(' // ');
  if (!b) continue;
  pairs.set(a, [...(pairs.get(a) ?? []), [b, x]]);
  pairs.set(b, [...(pairs.get(b) ?? []), [a, x]]);
}
const creatureTypes = new Set(cards.filter((c) => /Creature/.test(c.type_line ?? '') && c.legalities?.commander === 'legal')
  .flatMap((c) => (c.type_line ?? '').split(' // ')[0].split('—')[1]?.trim().split(/\s+/) ?? []));
const tribes = tribeWords(creatureTypes);

// Basic Lands und beliebte Karten zuerst: Die Kartensuche übernimmt diese Reihenfolge, und die App liest die Datei nur bis zur letzten Karte der Decks.
const rank = (c: (typeof cards)[number]) => (/^Basic Land/.test(c.type_line ?? '') ? -1 : /^Basic Snow Land/.test(c.type_line ?? '') ? 0 : c.edhrec_rank ?? 1e9);
const out = [...cards].sort((a, b) => rank(a) - rank(b))
  .filter((c) => !SKIP_LAYOUTS.has(c.layout ?? '') && ['legal', 'banned'].includes(c.legalities?.commander ?? ''))
  .map((c) => {
    const card = categorize(c, tags.get(c.oracle_id ?? ''));
    if (card.cmd) {
      const wants = commanderWants(c.oracle_text ?? (c.card_faces ?? []).map((f) => f.oracle_text ?? '').join('\n'), tribes);
      if (wants.length) card.wants = wants;
      const own = strength[card.name] ?? strength[card.name.split(' // ')[0]];
      if (own) [card.strength, card.label] = own;
      if (pairs.has(card.name)) card.pairs = pairs.get(card.name);
    }
    const more = flavor.get(card.id);
    return more ? { ...card, alt: [...(card.alt ?? []), ...more] } : card;
  });
// Jeder Name gehört zu genau einer Karte. Heißt eine Karte selbst so, gewinnt sie, sonst die beliebteste.
const taken = new Set(out.map((c) => c.name));
for (const c of out) if (c.alt) {
  c.alt = c.alt.filter((a) => !taken.has(a) && taken.add(a));
  if (!c.alt.length) delete c.alt;
}
if (out.length < 20_000) throw new Error(`Nur ${out.length} Karten gelesen, erwartet sind über 20.000.`);

const gcs = out.filter((c) => c.gc);
const missing = ['ramp', 'draw', 'tutor', 'removal', 'counter', 'wipe', 'mld', 'extraTurn', 'stax'].filter((k) => !out.some((c) => k in c));
if (missing.length) throw new Error(`Kategorien ohne Karten: ${missing.join(', ')}. Haben sich die Tags geändert?`);

/** Kosten zum Anlegen. Was sich selbst anlegt, kostet nichts: Nim Deathmantle, Sword of the Meek, Living weapon. */
const clings = (text: string) => text.split('\n').some((l) => /^(?:Living weapon|For Mirrodin!|Job select)/.test(l) || (/^When/.test(l) && !/[Ee]quipped|a Shaman/.test(l) && /\battach (?:this Equipment|it|that Equipment) to|attach [A-Z][\w' ]+ to/.test(l)));
const equips = new Map(cards.flatMap((c) => {
  const m = clings(c.oracle_text ?? '') ? null : /^(?:Equip|Reconfigure) (?:\{(\d+)\})?((?:\{[^}\d]+\})*)/m.exec(c.oracle_text ?? '');
  return m ? [[c.name, Number(m[1] ?? 0) + (m[2].match(/\{/g) ?? []).length] as const] : [];
}));
const packed = packCombos(variants, await comboTemplates(variants), equips);
// Bekannte Zwei-Karten-Combos als Stichprobe: Fehlt eine, stimmt die Einstufung nicht mehr.
const twoCard = new Set(packed.list.filter((x) => x[3] & 1).map((x) => x[0].map((i) => packed.names[i]).sort().join('|')));
for (const pair of [["Demonic Consultation", "Thassa's Oracle"], ['Exquisite Blood', 'Sanguine Bond'], ['Basalt Monolith', 'Kinnan, Bonder Prodigy'], ['Priest of Titania', 'Staff of Domination']]) {
  if (!twoCard.has(pair.sort().join('|'))) throw new Error(`Zwei-Karten-Combo fehlt: ${pair.join(' + ')}`);
}
if (packed.list.length < 10_000 || twoCard.size < 1_500) throw new Error(`Nur ${packed.list.length} Combos, davon ${twoCard.size} mit zwei Karten.`);
// Die IDs von Scryfall sind Zufall und machten komprimiert die halbe Datei aus. Die App nimmt den Namen, der ist eindeutig.
if (new Set(out.map((c) => c.name)).size < out.length) throw new Error('Zwei Karten haben denselben Namen.');
// Eine Karte je Zeile, der Name zuerst: So liest die App beim Öffnen nur die Karten, die sie braucht (siehe CardIndex).
// Seltene Zeichen stehen als \\u-Code da. So belegt der Text auf dem Handy nur den halben Speicher.
const plain = (s: string) => s.replace(/[^\x00-\xff]/g, (x) => `\\u${x.charCodeAt(0).toString(16).padStart(4, '0')}`);
await writeFile('public/cards.json', `{"date":"${new Date().toISOString().slice(0, 10)}","cards":[\n${plain(out.map((c) => JSON.stringify(c, (k, v: unknown) => (k === 'id' ? undefined : v))).join(',\n'))}\n]}`);
// Artwork der Commander, erst geladen, wenn es jemand einschaltet.
const cmds = new Set(out.filter((c) => c.cmd).map((c) => c.id));
const art = Object.fromEntries(cards.filter((c) => cmds.has(c.oracle_id ?? '')).map((c) => [c.name, [c.id, c.card_faces?.[0]?.artist ?? c.artist ?? 'unknown']]));
await writeFile('public/prints.json', JSON.stringify(art));
await writeFile('public/combos.json', JSON.stringify(packed));
// Gebannte Karten fehlen cEDH-Decks nicht mehr. Neu gemessen wird mit `npm run staples`.
const legal = new Set(out.filter((c) => !c.banned).map((c) => c.name));
const staples = await readFile('src/analysis/staples.json', 'utf8');
const kept = staples.split('\n').filter((l) => !l.startsWith('["') || legal.has((JSON.parse(l.replace(/,$/, '')) as string[])[0]));
if (kept.length < staples.split('\n').length) await writeFile('src/analysis/staples.json', kept.join('\n').replace(/,\n\]\}/, '\n]}'));
console.log(`${out.length} Karten, ${gcs.length} Game Changer, ${packed.list.length} Combos`);
