import type { Card, Combo } from '../types';

/** Ausschnitt einer Combo aus der Commander-Spellbook-API. */
export interface ApiVariant {
  uses: { card: { name: string }; mustBeCommander?: boolean }[];
  requires: unknown[];
  produces: { feature: { name: string } }[];
  manaValueNeeded: number;
  bracketTag: string;
}
/** Platzsparende Form in combos.json. Karten und Ergebnisse sind Verweise auf die beiden Listen. */
export interface ComboFile {
  names: string[];
  results: string[];
  /** [Karten, Zusatzteile, Mana, Bits (1 Zwei-Karten, 2 gewinnt), Ergebnisse, Position des Commanders oder -1] */
  list: [number[], number, number, number, number[], number][];
}

const DIRECT = /^(near-)?infinite (combat (phases|damage)|damage|lifeloss|turns|mill\b|poison)|^infinite creature tokens|^win the game|each opponent loses the game|^infinite combat/i;
const MANA = /^infinite (\w+ )?mana\b/i;
/** Trifft nur eine Person oder schadet dem eigenen Deck. */
const NARROW = /target opponent|self-mill|to all players/i;
/** Darüber ist es eher ein teurer Zufall als ein Plan (z. B. Mystical Tutor + Approach of the Second Sun). */
const MAX_TWO_CARD_MANA = 14;

export function packCombos(variants: ApiVariant[]): ComboFile {
  const names = new Map<string, number>();
  const results = new Map<string, number>();
  const ref = (m: Map<string, number>, k: string) => { if (!m.has(k)) m.set(k, m.size); return m.get(k)!; };
  const list: ComboFile['list'] = variants.map((v) => {
    const out = v.produces.map((p) => p.feature.name);
    const direct = out.some((r) => DIRECT.test(r) && !NARROW.test(r));
    const mana = !direct && out.some((r) => MANA.test(r));
    const wins = direct || mana;
    const two = v.uses.length === 2 && !v.requires.length && v.manaValueNeeded < MAX_TWO_CARD_MANA && (direct || (wins && 'RS'.includes(v.bracketTag)));
    const shown = [...out].sort((a, b) => Number(DIRECT.test(b)) - Number(DIRECT.test(a)) || Number(MANA.test(b)) - Number(MANA.test(a)));
    return [
      v.uses.map((u) => ref(names, u.card.name)), v.requires.length + (mana ? 1 : 0), v.manaValueNeeded,
      (two ? 1 : 0) | (wins ? 2 : 0), shown.slice(0, 2).map((r) => ref(results, r)), v.uses.findIndex((u) => u.mustBeCommander),
    ];
  });
  return { names: [...names.keys()], results: [...results.keys()], list };
}

/** Findet Combos, deren Karten alle im Deck sind. */
export class ComboIndex {
  private byFirst = new Map<string, Combo[]>();
  constructor(file: ComboFile) {
    for (const [cards, extra, mana, bits, results, cmd] of file.list) {
      const names = cards.map((i) => file.names[i]);
      const combo: Combo = {
        cards: names, extra, mana, twoCard: Boolean(bits & 1), wins: Boolean(bits & 2),
        result: results.map((i) => file.results[i]).join(', '),
      };
      if (cmd >= 0) combo.commander = names[cmd];
      const have = this.byFirst.get(names[0]);
      if (have) have.push(combo); else this.byFirst.set(names[0], [combo]);
    }
  }
  find(cards: Card[], commanders: Card[]): Combo[] {
    const has = new Set(cards.map((c) => c.name));
    const cmd = new Set(commanders.map((c) => c.name));
    return cards.flatMap((c) => this.byFirst.get(c.name) ?? [])
      .filter((x) => x.cards.every((n) => has.has(n)) && (!x.commander || cmd.has(x.commander)))
      .sort((a, b) => Number(b.wins) - Number(a.wins) || Number(b.twoCard) - Number(a.twoCard) || a.cards.length + a.extra - b.cards.length - b.extra);
  }
}
