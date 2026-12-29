/**
 * Holt Precons und Durchschnittsdecks je Bracket von EDHREC nach tests/reference.json (Grundlage der Kalibrierung).
 * Die Bracket-Angabe stammt von den Spielern selbst, überwiegend noch nach dem System vor Dezember 2026.
 */
import { writeFile } from 'node:fs/promises';

const HEADERS = { 'User-Agent': 'commander-deck-vergleich/0.1' };
const LEVELS = ['core', 'upgraded', 'optimized', 'cedh'] as const;
const NORMAL = ['krenko-mob-boss', 'atraxa-praetors-voice', 'edgar-markov', 'the-ur-dragon', 'yuriko-the-tigers-shadow',
  'meren-of-clan-nel-toth', 'lathril-blade-of-the-elves', 'kinnan-bonder-prodigy', 'korvold-fae-cursed-king', 'kess-dissident-mage',
  'giada-font-of-hope', 'miirym-sentinel-wyrm', 'niv-mizzet-parun', 'chulane-teller-of-tales', 'pantlaza-sun-favored', 'isshin-two-heavens-as-one', 'vivi-ornitier'];
const STAX = ['grand-arbiter-augustin-iv', 'winota-joiner-of-forces', 'derevi-empyrial-tactician', 'urza-lord-high-artificer',
  'tergrid-god-of-fright', 'hokori-dust-drinker', 'yasharn-implacable-earth', 'zur-the-enchanter'];

const PRECONS = ['federation-fleet', 'klingon-fury', 'landing-party', 'we-are-the-borg', 'multiverse-reforged', 'avengers-assemble',
  'doom-prevails', 'the-fantastic-four', 'wakanda-forever', 'goblin-storm', 'hatsune-miku', 'odds-and-ends'];

interface Page { deck?: { commander: string[]; cards: Record<string, [string, number][]> }; header?: string }
export interface Reference { commander: string; level: string; stax: boolean; commanders: string[]; cards: [string, number][] }

const jobs = [
  ...PRECONS.map((c) => ({ c, level: 'precon', stax: false })),
  ...NORMAL.flatMap((c) => LEVELS.map((level) => ({ c, level: level as string, stax: false }))),
  ...STAX.map((c) => ({ c, level: 'stax', stax: true })),
];
const out: Reference[] = [];
for (let i = 0; i < jobs.length; i += 4) {
  const part = await Promise.all(jobs.slice(i, i + 4).map(async (j) => {
    const res = await fetch(`https://json.edhrec.com/pages/${j.level === 'precon' ? `precon/${j.c}` : `average-decks/${j.c}/${j.level}`}.json`, { headers: HEADERS });
    if (!res.ok) { console.warn(`fehlt: ${j.c}/${j.level} (${res.status})`); return null; }
    const page = (await res.json()) as Page;
    if (!page.deck) { console.warn(`ohne Liste: ${j.c}/${j.level}`); return null; }
    return { commander: j.c, level: j.level, stax: j.stax, commanders: page.deck.commander, cards: Object.values(page.deck.cards).flat() };
  }));
  for (const p of part) if (p) out.push(p);
}
await writeFile('tests/reference.json', JSON.stringify(out));
console.log(`${out.length} Referenzdecks`);
