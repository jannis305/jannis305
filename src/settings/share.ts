import { cleanGuess, type Guess } from '../analysis/guess';
import { MAX_ADJUST } from '../analysis/weights';
import type { CardIndex, Resolved } from '../import/resolve';
import { cleanSettings, type Profile } from './profiles';

export interface SharedDeck { name: string; text: string; commanders: string[]; adjust: number; note: string; player?: string; guess?: Guess }
export type Shared = { kind: 'decks'; decks: SharedDeck[] } | { kind: 'profile'; profile: Profile };
/** Ein Deck zum Verschicken: die erkannten Karten statt des Textes. */
export type Outgoing = Omit<SharedDeck, 'text' | 'commanders'> & { resolved: Pick<Resolved, 'commanders' | 'cards' | 'unknown'> };

const MAX_SIZE = 100_000, MAX_DECKS = 300;

async function pipe(data: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const reader = new Blob([data as BlobPart]).stream().pipeThrough(stream as ReadableWritablePair<Uint8Array, Uint8Array>).getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_SIZE) throw new Error('Link is too large');
    parts.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
const pack = (value: unknown) => pipe(new TextEncoder().encode(JSON.stringify(value)), new CompressionStream('deflate-raw'));
const unpack = async (bytes: Uint8Array): Promise<unknown> => JSON.parse(new TextDecoder().decode(await pipe(bytes, new DecompressionStream('deflate-raw'))));
const toText = (bytes: Uint8Array) => { let s = ''; for (const b of bytes) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const toBytes = (code: string) => Uint8Array.from(atob(code.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/** Kennung eines Kartennamens, drei Byte. Sie hängt nur am Namen und passt deshalb zu jedem Stand der Kartendaten. */
function codeOf(name: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 0x01000193);
  return ((h >>> 24) ^ h) & 0xffffff;
}
const books = new WeakMap<CardIndex, Map<number, string>>();
/** Kennung → Name. Teilen sich zwei Karten eine Kennung, steht dort nichts, und der Link nennt sie beim Namen. */
function bookOf(index: CardIndex) {
  let book = books.get(index);
  if (!book) {
    books.set(index, (book = new Map()));
    for (const name of index.names()) { const c = codeOf(name); book.set(c, book.has(c) ? '' : name); }
  }
  return book;
}

/** [Name, Zahl der Commander, Zahl der Karten, Korrektur, Notiz, Spieler, Anzahlen ungleich 1 als [Stelle, Anzahl, …], Namen ohne eigene Kennung als [Stelle, Name, …], unbekannte Zeilen, Angaben zu einem geschätzten Deck] */
type Head = [string, number, number, number, string, string, number[], (number | string)[], string[], Guess?];

/**
 * Mehrere Decks in einem Link: vorn ein gepackter Kopf, dahinter drei Byte je Karte.
 * So braucht ein Deck rund 450 Zeichen statt 1.600 und passt in einen QR-Code. Die Reihenfolge der Karten bleibt, damit beim Empfänger dieselben Testpartien herauskommen.
 */
export async function shareDecks(decks: Outgoing[], index: CardIndex): Promise<string> {
  const book = bookOf(index), codes: number[] = [];
  const heads = decks.map(({ name, adjust, note, player, guess, resolved: r }): Head => {
    const list = [...r.commanders.map((card) => ({ card, qty: 1 })), ...r.cards.filter((x) => !r.commanders.includes(x.card))];
    codes.push(...list.map((x) => codeOf(x.card.name)));
    const h: Head = [name, r.commanders.length, list.length, adjust, note, player ?? '',
      list.flatMap((x, i) => (x.qty === 1 ? [] : [i, x.qty])), list.flatMap((x, i) => (book.get(codeOf(x.card.name)) === x.card.name ? [] : [i, x.card.name])),
      r.unknown.map((u) => `${u.qty} ${u.name}`)];
    // Die Zahl der Partien gilt nur auf dem eigenen Gerät.
    if (guess) h[9] = { ...guess, games: undefined };
    return h;
  });
  const head = await pack(heads), out = new Uint8Array(2 + head.length + codes.length * 3);
  out.set([head.length >> 8, head.length & 255]); out.set(head, 2);
  codes.forEach((c, i) => out.set([c >> 16, (c >> 8) & 255, c & 255], 2 + head.length + i * 3));
  return `#decks=${toText(out)}`;
}

async function readDecks(bytes: Uint8Array, index: CardIndex): Promise<SharedDeck[]> {
  const book = bookOf(index), size = bytes[0] * 256 + bytes[1];
  const heads = await unpack(bytes.subarray(2, 2 + size));
  if (!Array.isArray(heads) || !heads.length || heads.length > MAX_DECKS) throw new Error('Link is damaged');
  let at = 2 + size;
  return (heads as Head[]).map((h) => {
    const [name, leaders, count, adjust, note, player, amounts, named, extra, guess] = h;
    if (!(count >= 0 && count <= 2000) || at + count * 3 > bytes.length) throw new Error('Link is damaged');
    const pairs = <T>(list: unknown) => { const m = new Map<number, T>(); if (Array.isArray(list)) for (let i = 0; i + 1 < list.length; i += 2) m.set(Number(list[i]), list[i + 1] as T); return m; };
    const qty = pairs<number>(amounts), own = pairs<string>(named);
    const cards = Array.from({ length: count }, (_, i) => {
      const code = (bytes[at] << 16) | (bytes[at + 1] << 8) | bytes[at + 2]; at += 3;
      // Fehlt die Karte hier, sind die Kartendaten älter als beim Absender.
      return { name: String(own.get(i) || book.get(code) || `Unknown card ${code}`), qty: Math.max(1, Math.min(999, Math.round(Number(qty.get(i))) || 1)) };
    });
    const line = (c: { name: string; qty: number }) => `${c.qty} ${c.name}`, n = Math.max(0, Math.min(2, Number(leaders) || 0));
    const rest = [...cards.slice(n).map(line), ...(Array.isArray(extra) ? extra.slice(0, 500).map(String) : [])].join('\n');
    return clean({ name, commanders: cards.slice(0, n).map((c) => c.name), adjust, note, player, guess, text: n ? `Commander\n${cards.slice(0, n).map(line).join('\n')}\n\nDeck\n${rest}` : rest });
  });
}
const clean = (d: { name: unknown; text: string; commanders: string[]; adjust: unknown; note: unknown; player: unknown; guess?: unknown }): SharedDeck => ({
  name: String(d.name || 'Shared deck').slice(0, 60), text: d.text, commanders: d.commanders.map(String).slice(0, 2),
  adjust: Math.max(-MAX_ADJUST, Math.min(MAX_ADJUST, Math.round(Number(d.adjust)) || 0)), note: String(d.note ?? '').slice(0, 140),
  ...(d.player ? { player: String(d.player).slice(0, 40) } : {}), ...(d.guess ? { guess: cleanGuess(d.guess) } : {}),
});

export const shareProfile = async (p: Profile) => `#profile=${toText(await pack(p))}`;
/** Der Teil eines Links oder einer Nachricht, den `readShared` versteht. */
export const sharedPart = (text: string) => /https?:\/\/\S*?(#(?:decks?|profile)=[\w-]+)/.exec(text)?.[1];

/** Liest einen geteilten Link. Inhalte sind fremd und werden deshalb geprüft. */
export async function readShared(hash: string, index: CardIndex): Promise<Shared | null> {
  const m = /^#(decks?|profile)=([\w-]+)$/.exec(hash);
  if (!m) return null;
  const bytes = toBytes(m[2]);
  if (m[1] === 'decks') return { kind: 'decks', decks: await readDecks(bytes, index) };
  const x = await unpack(bytes);
  if (m[1] === 'profile') {
    const p = x as Partial<Profile>;
    return { kind: 'profile', profile: { name: String(p?.name ?? 'Shared profile').slice(0, 40), settings: cleanSettings(p?.settings) } };
  }
  // Links aus früheren Versionen: ein Deck mit seinem ganzen Text.
  if (!Array.isArray(x) || typeof x[1] !== 'string') throw new Error('Link is damaged');
  return { kind: 'decks', decks: [clean({ name: x[0], text: x[1], commanders: Array.isArray(x[2]) ? (x[2] as string[]) : [], adjust: x[3], note: x[4], player: x[5] })] };
}
