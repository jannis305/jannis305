/**
 * Holt von EDHREC, in welche Brackets Spieler ihre Decks je Commander einordnen,
 * und schreibt daraus eine Stärke von 0 bis 1 und das mittlere Bracket nach scripts/commander-strength.json.
 */
import { writeFile } from 'node:fs/promises';
import { CEDH_COMMANDERS } from './cedh-commanders';

const HEADERS = { 'User-Agent': 'commander-deck-vergleich/0.1' };
const PAGES = 5;
const json = async (path: string) => {
  const res = await fetch(`https://json.edhrec.com/pages/${path}`, { headers: HEADERS });
  return res.ok ? res.json() : null;
};
interface View { name: string; slug?: string; sanitized: string }

const views: View[] = [];
const first = await json('commanders/year.json');
views.push(...first.container.json_dict.cardlists[0].cardviews);
for (let i = 1; i < PAGES; i++) {
  const page = await json(`commanders/year-past2years-${i}.json`);
  views.push(...(page?.cardviews ?? []));
}

/** Je Commander [Stärke, mittleres Bracket]. */
const out: Record<string, [number, number]> = {};
const queue = [...views];
await Promise.all(Array.from({ length: 6 }, async () => {
  for (let v = queue.shift(); v; v = queue.shift()) {
    const counts = (await json(`average-decks/${v.slug ?? v.sanitized}.json`))?.bracket_counts as Record<string, number> | undefined;
    if (!counts) continue;
    // Bracket 5 heißt auch „mit Mass Land Denial“. Norin mit Blood Moon landet dort, ohne cEDH zu sein. Außer bei cEDH-Commandern zählt 5 deshalb höchstens so oft wie 4.
    if (!CEDH_COMMANDERS.includes(v.slug ?? v.sanitized)) counts['5'] = Math.min(counts['5'] ?? 0, counts['4'] ?? 0);
    let n = 0, sum = 0;
    for (const [level, c] of Object.entries(counts)) { n += c; sum += Number(level) * c; }
    // Wenige Decks ziehen den Wert Richtung Durchschnitt.
    const mean = (sum + 3.2 * 200) / (n + 200);
    out[v.name] = [Math.round(Math.max(0, Math.min(1, (mean - 3) / 1.5)) * 100) / 100, Math.round(mean * 10) / 10];
  }
}));
if (Object.keys(out).length < 300) throw new Error(`Nur ${Object.keys(out).length} Commander gelesen`);
await writeFile('scripts/commander-strength.json', `{\n${Object.entries(out).sort().map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n')}\n}\n`);
console.log(`${Object.keys(out).length} Commander`);
