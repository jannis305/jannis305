/**
 * Baut public/tournaments.json aus cEDH-Turnieren von TopDeck.gg (Quelle auch für EDH Top 16).
 * Aufruf: TOPDECK_API_KEY=… npm run tournaments
 * Den Schlüssel gibt es kostenlos auf https://topdeck.gg/developers. Er bleibt geheim: nie in die App oder ins Repo schreiben.
 * Die Zahlen werden höchstens alle sechs Tage neu geholt, bis dahin gilt die veröffentlichte Datei (PUBLISHED_URL).
 * Ohne Schlüssel bleibt die vorhandene Datei stehen.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { CardIndex } from '../src/import/resolve';
import { tally, type Event, type TournamentFile } from '../src/data/tournaments';
import type { Card } from '../src/types';

const DAYS = 180, MIN = 50;
const key = process.env.TOPDECK_API_KEY;

async function load(from: number, to: number): Promise<Event[]> {
  const res = await fetch('https://topdeck.gg/api/v2/tournaments', {
    method: 'POST',
    headers: { Authorization: key!, 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': 'commander-deck-vergleich/0.1' },
    // Namen und IDs der Spieler werden nicht angefragt.
    body: JSON.stringify({ game: 'Magic: The Gathering', format: 'EDH', start: from, end: to, participantMin: MIN, columns: ['decklist', 'wins', 'draws', 'losses'] }),
  });
  if (!res.ok) throw new Error(`TopDeck.gg: ${res.status} ${(await res.text()).slice(0, 200)}`);
  return res.json() as Promise<Event[]>;
}

/** Zuletzt veröffentlichte Zahlen, damit nicht jede Änderung an der App neue Anfragen auslöst. */
async function published(): Promise<TournamentFile | null> {
  const url = process.env.PUBLISHED_URL;
  if (!url) return null;
  try {
    const res = await fetch(url);
    const file = res.ok ? ((await res.json()) as TournamentFile) : null;
    return file?.date && file.commanders ? file : null;
  } catch { return null; }
}

const old = key ? await published() : null;
const keep = async (file: TournamentFile) => { await writeFile('public/tournaments.json', JSON.stringify(file)); console.log(`Turniere: Stand ${file.date} bleibt.`); };
if (!key) console.log('Turniere: kein TOPDECK_API_KEY, die vorhandene Datei bleibt.');
else if (old && Date.now() - Date.parse(old.date) < 6 * 86_400_000) await keep(old);
else try {
  const now = Math.floor(Date.now() / 1000), step = 30 * 86_400, events: Event[] = [];
  // Höchstens fünf Anfragen je Minute sind erlaubt.
  for (let i = 0; i * 30 < DAYS; i++) {
    if (i) await new Promise((r) => setTimeout(r, 13_000));
    events.push(...await load(now - (i + 1) * step, now - i * step - 1));
  }
  const index = new CardIndex((JSON.parse(await readFile('public/cards.json', 'utf8')) as { cards: Card[] }).cards);
  const file = tally(events, (name) => index.find(name), { date: new Date().toISOString().slice(0, 10), days: DAYS, min: MIN });
  if (file.decks < 500) throw new Error(`nur ${file.decks} Decks gefunden`);
  await writeFile('public/tournaments.json', JSON.stringify(file));
  console.log(`Turniere: ${file.events} mit ${file.decks} Decks, ${Object.keys(file.commanders).length} Commander`);
} catch (e) {
  console.warn('Turniere nicht aktualisiert:', (e as Error).message);
  if (old) await keep(old);
}
