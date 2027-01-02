import type { Card, DeckCard } from '../types';
import { swapFor } from './guess';

/** Ein fertig gekauftes Deck. `others`: Commander, die Spieler stattdessen aus demselben Deck nehmen, Paare als „A + B“. */
export interface Precon { slug: string; name: string; set: string; commanders: string[]; others: string[] }
/** Die Liste aus der Packung und was Spieler daran ändern, das Häufigste zuerst. */
export interface PreconList { commanders: string[]; cards: [name: string, qty: number][]; add: string[]; cut: string[] }

/** Liest eine Precon-Seite von EDHREC. Fremde Daten, deshalb geprüft. Null, wenn keine Liste darin steht. */
export function readPrecon(page: unknown): PreconList | null {
  const x = page as { deck?: { commander?: unknown; cards?: Record<string, unknown> }; container?: { json_dict?: { cardlists?: unknown } } } | null;
  const commanders = (Array.isArray(x?.deck?.commander) ? x.deck.commander : []).filter((n): n is string => typeof n === 'string');
  const cards = Object.values(x?.deck?.cards ?? {}).flatMap((l) => (Array.isArray(l) ? l : []))
    .filter((c): c is [string, number] => Array.isArray(c) && typeof c[0] === 'string' && Number(c[1]) > 0).map(([n, q]): [string, number] => [n, Math.min(99, Math.round(q))]);
  if (!commanders.length || cards.reduce((s, c) => s + c[1], 0) < 90) return null;
  const lists = (Array.isArray(x?.container?.json_dict?.cardlists) ? x.container.json_dict.cardlists : []) as { tag?: string; cardviews?: { name?: unknown; num_decks?: unknown }[] }[];
  const views = (...tags: string[]) => lists.filter((l) => tags.includes(String(l?.tag)) && Array.isArray(l.cardviews)).flatMap((l) => l.cardviews!).filter((c): c is { name: string; num_decks?: unknown } => typeof c?.name === 'string');
  const add = views('cardstoadd', 'landstoadd').map((c) => ({ name: c.name, n: Number(c.num_decks) || 0 })).sort((a, b) => b.n - a.n).map((c) => c.name);
  return { commanders, cards, add, cut: views('cardstocut', 'landstocut').map((c) => c.name) };
}

/** So könnte das Precon nach `n` getauschten Karten aussehen: Die häufigsten Ergänzungen ersetzen, was Spieler meistens rausnehmen. */
export function upgrade(list: DeckCard[], add: Card[], cut: Card[], n: number): DeckCard[] {
  const out = list.map((x) => ({ ...x })), fresh = add.filter((c) => !out.some((x) => x.card === c)).slice(0, n), kept = new Set(fresh);
  for (const s of fresh) {
    const gone = cut.map((c) => out.find((x) => x.card === c)).find((x) => x && Boolean(x.card.land) === Boolean(s.land)) ?? swapFor(out, s, kept);
    if (gone) { if (gone.qty > 1) gone.qty--; else out.splice(out.indexOf(gone), 1); }
    out.push({ card: s, qty: 1 });
  }
  return out;
}

/** Bis zu so vielen getauschten Karten steckt noch keine neue Gewinn-Combo im Deck: bei keinem von 16 echten Precons mit höchstens 15 Änderungen. */
export const COMBOS_FROM = 11;
/** Die ersten `n` Ergänzungen ohne die, die mit dem Rest eine Gewinn-Combo bilden. `wins` zählt die Gewinn-Combos in einer Kartenliste. */
export function withoutCombos(list: Card[], add: Card[], wins: (cards: Card[]) => number, n = Infinity): Card[] {
  const have = [...list], before = wins(have), out: Card[] = [];
  for (const c of add) {
    if (out.length >= n) break;
    if (!have.includes(c) && wins([...have, c]) <= before) { have.push(c); out.push(c); }
  }
  return out;
}

/** Precons, aus denen ein Deck mit diesen Commandern stammen kann, das mit genau diesem Commander zuerst. */
export const preconsFor = (all: Precon[], commanders: string[]): Precon[] => {
  const key = commanders.join(' + ');
  const own = all.filter((p) => p.commanders.includes(commanders[0])), other = all.filter((p) => !own.includes(p) && p.others.some((o) => o === key || (commanders.length === 1 && o.split(' + ').includes(key))));
  return [...own, ...other].slice(0, 6);
};
