/**
 * Schreibt public/bots.json: die Decks, die Bots im Reiter „Simulate“ spielen.
 * Bracket 2 bis 4 sind die Durchschnittslisten aus tests/reference.json, cEDH sind Listen von Commandern, die in cEDH üblich sind.
 * Quelle: EDHREC. Gespeichert werden nur Kartennamen.
 * Aufruf: npm run bots   (braucht public/cards.json und public/combos.json)
 */
import { readFile, writeFile } from 'node:fs/promises';
import { analyze } from '../src/analysis/score';
import { simulate } from '../src/analysis/simulate';
import { DEFAULTS } from '../src/analysis/weights';
import { loadData, loadReference } from '../tests/reference';
import { CEDH_COMMANDERS } from './cedh-commanders';

const HEADERS = { 'User-Agent': 'commander-deck-vergleich/0.1' };
const BRACKET: Record<string, number> = { core: 2, upgraded: 3, optimized: 4 };
type Raw = Parameters<typeof loadReference>[0][number];

const data = loadData();
const raw = (JSON.parse(await readFile('tests/reference.json', 'utf8')) as Raw[]).filter((r) => r.level in BRACKET);
const top: Raw[] = [];
for (let i = 0; i < CEDH_COMMANDERS.length; i += 4) {
  await Promise.all(CEDH_COMMANDERS.slice(i, i + 4).map(async (c) => {
    const res = await fetch(`https://json.edhrec.com/pages/average-decks/${c}/cedh.json`, { headers: HEADERS });
    const deck = res.ok ? ((await res.json()) as { deck?: { commander: string[]; cards: Record<string, [string, number][]> } }).deck : undefined;
    if (!deck) { console.warn(`fehlt: ${c} (${res.status})`); return; }
    top.push({ commander: c, level: 'cedh', stax: false, commanders: deck.commander, cards: Object.values(deck.cards).flat() });
  }));
}
top.sort((a, b) => a.commander.localeCompare(b.commander));
// Nur Listen, die die App selbst als cEDH erkennt.
const cedh = loadReference(top, data).filter((r) => analyze(r.deck, DEFAULTS, simulate(r.deck, 400)).cedh.level === 'yes');

const names: string[] = [], at = new Map<string, number>();
const ref = (n: string) => { let i = at.get(n); if (i === undefined) { at.set(n, (i = names.length)); names.push(n); } return i; };
const decks = [...loadReference(raw, data).map((r) => ({ b: BRACKET[r.level], r })), ...cedh.map((r) => ({ b: 5, r }))].map(({ b, r }) => ({
  b, c: r.deck.commanders.map((c) => ref(c.name)), m: r.deck.main.map(({ card, qty }) => (qty > 1 ? [ref(card.name), qty] : ref(card.name))),
}));
await writeFile('public/bots.json', JSON.stringify({ date: new Date().toISOString().slice(0, 10), names, decks }));
console.log([2, 3, 4, 5].map((b) => `Bracket ${b}: ${decks.filter((d) => d.b === b).length}`).join(', '));
