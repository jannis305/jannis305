/**
 * Misst, welche Karten cEDH-Decks gemeinsam haben, und schreibt src/analysis/staples.json.
 * Quelle: Durchschnittslisten von EDHREC für bekannte cEDH-Commander. Gespeichert werden nur Anteile je Karte.
 * Aufruf: npm run staples   (braucht public/cards.json, danach die Grenzen in src/analysis/cedh.ts mit den Tests prüfen)
 */
import { readFile, writeFile } from 'node:fs/promises';
import { fast, free } from '../src/analysis/cedh';
import { CardIndex } from '../src/import/resolve';
import type { Card } from '../src/types';
import type { StapleFile } from '../src/analysis/cedh';

const HEADERS = { 'User-Agent': 'commander-deck-vergleich/0.1' };
/** Nach Farben gemischt, damit auch einfarbige Decks genug Vergleiche haben. */
const COMMANDERS = ['kraum-ludevics-opus-tymna-the-weaver', 'thrasios-triton-hero-tymna-the-weaver', 'dargo-the-shipwrecker-tymna-the-weaver', 'rograkh-son-of-rohgahh-silas-renn-seeker-adept',
  'rograkh-son-of-rohgahh-thrasios-triton-hero', 'malcolm-keen-eyed-navigator-vial-smasher-the-fierce', 'kinnan-bonder-prodigy', 'najeela-the-blade-blossom', 'sisay-weatherlight-captain',
  'kenrith-the-returned-king', 'terra-magical-adept', 'korvold-fae-cursed-king', 'etali-primal-conqueror', 'the-gitrog-monster', 'derevi-empyrial-tactician', 'glarb-calamitys-augur', 'inalla-archmage-ritualist',
  'kess-dissident-mage', 'marneus-calgar', 'tivit-seller-of-secrets', 'zur-the-enchanter', 'dihada-binder-of-wills', 'winota-joiner-of-forces', 'ob-nixilis-captive-kingpin', 'niv-mizzet-parun', 'ral-monsoon-mage',
  'stella-lee-wild-card', 'vivi-ornitier', 'talion-the-kindly-lord', 'yuriko-the-tigers-shadow', 'urza-lord-high-artificer', 'krrik-son-of-yawgmoth', 'godo-bandit-warlord', 'magda-brazen-outlaw',
  'lumra-bellow-of-the-woods', 'selvala-heart-of-the-wilds', 'yisan-the-wanderer-bard'];

interface List { ci: Set<string>; commanders: Card[]; cards: Set<string> }
const index = new CardIndex((JSON.parse(await readFile('public/cards.json', 'utf8')) as { cards: Card[] }).cards);
const lists: List[] = [];
for (let i = 0; i < COMMANDERS.length; i += 4) {
  await Promise.all(COMMANDERS.slice(i, i + 4).map(async (slug) => {
    const res = await fetch(`https://json.edhrec.com/pages/average-decks/${slug}/cedh.json`, { headers: HEADERS });
    const deck = res.ok ? ((await res.json()) as { deck?: { commander: string[]; cards: Record<string, [string, number][]> } }).deck : undefined;
    if (!deck) { console.warn(`fehlt: ${slug} (${res.status})`); return; }
    const commanders = deck.commander.map((n) => index.find(n)).filter((c): c is Card => Boolean(c));
    lists.push({ commanders, ci: new Set(commanders.flatMap((c) => [...c.ci])), cards: new Set(Object.values(deck.cards).flat().flatMap(([n]) => index.find(n)?.name ?? [])) });
  }));
}
if (lists.length < 30) throw new Error(`Nur ${lists.length} Listen gelesen.`);

const group = (c: Card) => (c.gc === 'fastmana' || (!c.land && (fast(c) || c.burst)) ? 'fast' : c.land ? 'land' : free(c) ? 'free' : c.tutor ? 'tutor' : c.counter || c.removal || c.protect ? 'answer' : 'value');
const share = (name: string, among: List[]) => (among.length < 5 ? undefined : Math.round((100 * among.filter((l) => l.cards.has(name)).length) / among.length));
const cards: StapleFile['cards'] = [];
for (const name of new Set(lists.flatMap((l) => [...l.cards]))) {
  const c = index.find(name)!;
  if (/^Basic/.test(c.type)) continue;
  const fits = lists.filter((l) => [...c.ci].every((x) => l.ci.has(x)) && !l.commanders.includes(c));
  // Farblose Karten wie Fetchländer und Mana Confluence lohnen sich mit einer Farbe oft nicht.
  const many = share(name, c.ci ? fits : fits.filter((l) => l.ci.size > 1)), one = c.ci ? many : share(name, fits.filter((l) => l.ci.size < 2));
  if (Math.max(many ?? 0, one ?? 0) >= 50) cards.push([name, c.ci, group(c), many ?? 0, one ?? 0]);
}
cards.sort((a, b) => b[3] - a[3] || a[0].localeCompare(b[0]));
await writeFile('src/analysis/staples.json', `{"date":"${new Date().toISOString().slice(0, 10)}","lists":${lists.length},"cards":[\n${cards.map((c) => JSON.stringify(c)).join(',\n')}\n]}\n`);
console.log(`${lists.length} Listen, ${cards.length} Karten, davon ${cards.filter((c) => c[3] >= 75).length} in mindestens drei von vier Listen`);
