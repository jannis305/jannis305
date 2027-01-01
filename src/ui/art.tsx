import { useEffect, useState } from 'react';
import type { Card } from '../types';

export interface Artwork { name: string; src: string; artist: string }

/** Kartenname → Druck bei Scryfall und Künstler. Wird erst geladen, wenn jemand die Bilder einschaltet. */
let prints: Promise<Record<string, [string, string]>> | undefined;
const loadPrints = () => (prints ??= fetch('./prints.json').then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<Record<string, [string, string]>>; })
  .catch((e: unknown) => { prints = undefined; throw e; }));

export const artUrl = (print: string) => `https://cards.scryfall.io/art_crop/front/${print[0]}/${print[1]}/${print}.jpg`;

/** Bilder je Karte, leer solange sie ausgeschaltet oder nicht geladen sind. */
export function useArt(on: boolean, cards: Pick<Card, 'id' | 'name'>[]): Map<string, Artwork> {
  const [all, setAll] = useState<Record<string, [string, string]>>({});
  useEffect(() => {
    if (!on) return;
    let live = true;
    loadPrints().then((x) => { if (live) setAll(x); }, () => undefined);
    return () => { live = false; };
  }, [on]);
  return new Map(on ? cards.flatMap((c) => (all[c.name] ? [[c.id, { name: c.name, src: artUrl(all[c.name][0]), artist: all[c.name][1] }] as const] : [])) : []);
}

/** Lässt sich ein Bild nicht laden, verschwindet es und die Manazeichen bleiben sichtbar. */
export function Picture({ works }: { works: Artwork[] }) {
  const [bad, setBad] = useState<string[]>([]);
  const shown = works.filter((w) => !bad.includes(w.src));
  if (!shown.length) return null;
  return <span className="picture" aria-hidden="true">{shown.map((w) => <img key={w.src} src={w.src} alt="" crossOrigin="anonymous" decoding="async" onError={() => setBad((b) => [...b, w.src])} />)}</span>;
}

/** Scryfall verlangt Künstler und Rechteinhaber neben beschnittenen Bildern. */
export const credit = (works: Artwork[]) => `Art by ${[...new Set(works.map((w) => w.artist))].join(', ')}. ©Wizards of the Coast LLC.`;
