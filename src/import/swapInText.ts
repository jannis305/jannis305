import type { Card } from '../types';
import { parseDecklist } from './parseDecklist';
import type { CardIndex } from './resolve';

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

/** Ersetzt ganze Kartennamen im Listentext, z. B. deutsche durch englische. Mengen und Set-Angaben bleiben. */
export function renameInText(text: string, names: Map<string, string>): string {
  const lines = text.replace(/\r/g, '').split('\n');
  for (const l of parseDecklist(text)) { const to = names.get(l.name); if (to) lines[l.line] = lines[l.line].replace(l.name, () => to); }
  return lines.join('\n');
}
