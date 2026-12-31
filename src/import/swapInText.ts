import type { Card } from '../types';
import { parseDecklist } from './parseDecklist';
import { normalize, type CardIndex } from './resolve';

export interface CardSwap { out: Card; in: Card }

/** Tauscht eine Karte direkt im Listentext. Der Rest der Liste bleibt, wie er ist. Null, wenn die Karte fehlt. */
export function swapInText(text: string, swap: CardSwap, index: CardIndex): string | null {
  const hit = parseDecklist(text).findLast((l) => !l.commander && index.find(l.name) === swap.out);
  if (!hit) return null;
  const lines = text.replace(/\r/g, '').split('\n');
  const next = `1 ${swap.in.name}`;
  // Die neue Karte steht an derselben Stelle. So mischen die Testpartien beide Listen gleich, und der Vergleich schwankt kaum.
  lines.splice(hit.line, 1, ...(hit.qty > 1 ? [lines[hit.line].replace(/\d+/, String(hit.qty - 1)), next] : [next]));
  return lines.join('\n');
}

/** Karten, deren Name zur Eingabe passt und deren Farben ins Deck passen. Treffer am Wortanfang zuerst, dann nach Beliebtheit (Reihenfolge der Kartendatei). */
export function findCards(query: string, colors: string, index: CardIndex, skip: Set<string>, max = 6): Card[] {
  const q = normalize(query);
  if (q.length < 2) return [];
  const rank = (c: Card) => { const n = normalize(c.name); return n === q ? 0 : ` ${n}`.includes(` ${q}`) ? 1 : n.includes(q) ? 2 : 9; };
  return index.cards.filter((c) => !c.banned && !skip.has(c.id) && [...c.ci].every((x) => colors.includes(x)))
    .map((c) => [rank(c), c] as const).filter(([r]) => r < 9)
    .sort((a, b) => a[0] - b[0]).slice(0, max).map(([, c]) => c);
}
