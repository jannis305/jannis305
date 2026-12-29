import { MAX_ADJUST } from '../analysis/weights';
import { cleanSettings, type Profile } from './profiles';

export interface SharedDeck { name: string; text: string; commanders: string[]; adjust: number; note: string; player?: string }
export type Shared = { kind: 'deck'; deck: SharedDeck } | { kind: 'profile'; profile: Profile };

const MAX_SIZE = 100_000;

async function pipe(data: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const reader = new Blob([data as BlobPart]).stream().pipeThrough(stream as ReadableWritablePair<Uint8Array, Uint8Array>).getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_SIZE) throw new Error('Link ist zu groß');
    parts.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

async function encode(value: unknown): Promise<string> {
  const bytes = await pipe(new TextEncoder().encode(JSON.stringify(value)), new CompressionStream('deflate-raw'));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
async function decode(code: string): Promise<unknown> {
  const raw = atob(code.replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = await pipe(Uint8Array.from(raw, (c) => c.charCodeAt(0)), new DecompressionStream('deflate-raw'));
  return JSON.parse(new TextDecoder().decode(bytes));
}

export const shareDeck = async (d: SharedDeck) => `#deck=${await encode([d.name, d.text, d.commanders, d.adjust, d.note, d.player ?? ''])}`;
export const shareProfile = async (p: Profile) => `#profil=${await encode(p)}`;

/** Liest einen geteilten Link. Inhalte sind fremd und werden deshalb geprüft. */
export async function readShared(hash: string): Promise<Shared | null> {
  const m = /^#(deck|profil)=([\w-]+)$/.exec(hash);
  if (!m) return null;
  const x = await decode(m[2]);
  if (m[1] === 'profil') {
    const p = x as Partial<Profile>;
    return { kind: 'profile', profile: { name: String(p?.name ?? 'Geteiltes Profil').slice(0, 40), settings: cleanSettings(p?.settings) } };
  }
  if (!Array.isArray(x) || typeof x[1] !== 'string') throw new Error('Link ist beschädigt');
  const adjust = Number(x[3]) || 0;
  return {
    kind: 'deck',
    deck: {
      name: String(x[0] ?? 'Geteiltes Deck').slice(0, 60),
      text: x[1],
      commanders: Array.isArray(x[2]) ? x[2].map(String).slice(0, 2) : [],
      adjust: Math.max(-MAX_ADJUST, Math.min(MAX_ADJUST, adjust)),
      note: String(x[4] ?? '').slice(0, 140),
      ...(x[5] ? { player: String(x[5]).slice(0, 40) } : {}),
    },
  };
}
