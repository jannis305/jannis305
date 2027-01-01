import type { Card, Combo } from '../types';
import { STAX_POINTS } from './stax';

/** Karten, die zusammengehören, z. B. eine Combo. `extra`: Es braucht noch Teile, die nicht beim Namen genannt sind. */
export interface Group { cards: string[]; extra?: boolean }
/** Ein Punkt, den man vor der Partie ansprechen sollte. `more`: So viele Einträge fehlen in der Liste. */
export interface Talk { label: string; groups: Group[]; more: number }

/** So viele Einträge nennt die Übersicht je Punkt. */
const SHOWN = 4;
/** Erst ab so vielen leichten Stax-Karten ist das ein Thema am Tisch. */
const STAX_FROM = 1.5;
const front = (c: Card) => c.name.split(' // ')[0];

/** Was die anderen vor der Partie wissen wollen, das Wichtigste zuerst. Leer, wenn nichts davon im Deck steckt. */
export function tableTalk(cards: Card[], combos: Combo[]): Talk[] {
  const point = (label: string, groups: Group[]): Talk[] => (groups.length ? [{ label, groups: groups.slice(0, SHOWN), more: Math.max(0, groups.length - SHOWN) }] : []);
  const named = (label: string, fits: (c: Card) => unknown) => point(label, [...new Set(cards.filter(fits).map(front))].map((n) => ({ cards: [n] })));
  const parts = (c: Combo): Group => ({ cards: c.cards, extra: c.extra > 0 });
  const wins = combos.filter((c) => c.wins), two = wins.filter((c) => c.twoCard);
  const stax = cards.filter((c) => c.stax), weight = stax.reduce((s, c) => s + STAX_POINTS[c.stax!], 0);
  return [
    ...point('Wins with two cards', two.map(parts)),
    ...(two.length ? [] : point('Wins with a combo', wins.map(parts))),
    ...named('Destroys or locks lands', (c) => c.mld),
    ...(weight >= STAX_FROM ? named('Slows everyone down', (c) => c.stax && !c.mld) : []),
    ...named('Extra turns', (c) => c.extraTurn),
    ...named('Game Changers', (c) => c.gc),
  ];
}

/** Dieselbe Übersicht als Text, z. B. für die Gruppe im Chat. */
export const talkText = (name: string, head: string, talk: Talk[]) =>
  [`${name}: ${head}`, ...talk.map((t) => `- ${t.label}: ${t.groups.map((g) => [...g.cards, ...(g.extra ? ['other pieces'] : [])].join(' + ')).join('; ')}${t.more ? ` and ${t.more} more` : ''}`), ...(talk.length ? [] : ['- No combos, Game Changers, extra turns or land denial'])].join('\n');
