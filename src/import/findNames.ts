import type { Card } from '../types';
import { normalize, paired, type CardIndex } from './resolve';

/** So viele Buchstaben dürfen höchstens falsch sein. Kurze Eingaben müssen stimmen. */
const slips = (q: string) => (q.length < 4 ? 0 : q.length < 8 ? 1 : 2);

/** Abstand zwischen der Eingabe und dem Anfang eines Namens: „nethroy“ zu „nethroi apex of death“ ist 1. */
function slip(q: string, name: string, max: number): number {
  const b = name.slice(0, q.length + max);
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= q.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (q[i - 1] === b[j - 1] ? 0 : 1));
      best = Math.min(best, cur[j]);
    }
    if (best > max) return 99;
    prev = cur;
  }
  return Math.min(...prev);
}

/** Karten, deren Name zur Eingabe passt: genaue Treffer, dann Wortanfänge, dann irgendwo im Namen, je nach Beliebtheit (Reihenfolge der Kartendatei). Passt keiner, zählen auch Tippfehler. */
export function findNames(query: string, index: CardIndex, allow: (c: Card) => boolean, max = 6): Card[] {
  const q = normalize(query);
  if (q.length < 2) return [];
  const pick = (rank: (n: string) => number) => index.search(rank).filter(([, c]) => allow(c)).sort((a, b) => a[0] - b[0]).slice(0, max).map(([, c]) => c);
  const found = pick((n) => (n === q ? 0 : ` ${n}`.includes(` ${q}`) ? 1 : n.includes(q) ? 2 : 9));
  const most = slips(q);
  if (found.length || !most) return found;
  return pick((n) => {
    let best = 9;
    // Der erste Buchstabe eines Wortes stimmt fast immer. So bleibt die Suche auch am Handy schnell.
    for (let i = 0; i >= 0; i = n.indexOf(' ', i) + 1 || -1) if (n[i] === q[0]) best = Math.min(best, slip(q, n.slice(i), most) + (i ? 0.5 : 0));
    return best;
  });
}

/** Karten, die in ein Deck dieser Farben dürfen. */
export const fits = (colors: string, skip: Set<string>) => (c: Card) => !c.banned && !skip.has(c.id) && [...c.ci].every((x) => colors.includes(x));
/** Commander, auf Wunsch nur mögliche Partner. */
export const leads = (partnerOf?: Card) => (c: Card) => Boolean(c.cmd) && !c.banned && (partnerOf ? paired(c, partnerOf) : c.partner !== 'background');
