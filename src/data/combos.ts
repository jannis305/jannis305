import type { Card, Combo } from '../types';

/** Ausschnitt einer Combo aus der Commander-Spellbook-API. */
export interface ApiVariant {
  /** `zoneLocations`: wo die Karte am Anfang liegt, z. B. H = Hand, B = Battlefield, C = Command Zone. */
  uses: { card: { name: string }; mustBeCommander?: boolean; zoneLocations?: string[] }[];
  requires: { template: { name: string; scryfallQuery?: string | null } }[];
  produces: { feature: { name: string } }[];
  manaValueNeeded: number;
  notablePrerequisites?: string | null;
}
/** Platzsparende Form in combos.json. Karten und Ergebnisse sind Verweise auf die beiden Listen. */
export interface ComboFile {
  names: string[];
  results: string[];
  /** Karten, die eine Zusatzbedingung erfüllen, z. B. alle Persist-Kreaturen. */
  needs: number[][];
  /** [Karten, Zusatzteile, Mana, Bits (1 Zwei-Karten, 2 gewinnt, 4 endlos Eintritte, ab 8 siehe LOOPS, ab 1024 je Karte: kommt von der Hand), Ergebnisse, Position des Commanders oder -1, Bedingungen] */
  list: [number[], number, number, number, number[], number, number[]?][];
}

const DIRECT = /^(near-)?infinite (combat (phases|damage)|damage|lifeloss|turns|mill\b|poison)|^infinite creature tokens|^near-infinite creature tokens with haste|^win the game|^exile each opponent's library|each opponent loses the game|^infinite combat/i;
/** Magda und Co. holen das halbe Deck aufs Battlefield. Was dort gewinnt, hat ein solches Deck dabei. */
const FETCH = /^put (all|most) (artifact|creature|permanent) cards\b.* library onto the battlefield/i;
const ETB = /^infinite (creature etb|etb)/i;
const MANA = /^(near-)?infinite (\w+ )?mana\b/i;
/**
 * Voraussetzungen, die man sich erst erarbeiten muss: viele Permanents oder Marken, eine volle Hand, schon gewirkte Zauber.
 * Sie zählen wie ein Zusatzteil. Harmlose wie „dein Leben ist mindestens 5“ ändern nichts.
 */
const COUNT = '(?:three|four|five|six|seven|eight|nine|ten|[3-9]|[1-9]\\d)';
const HARD = new RegExp(`number of cards in hand|number of goblins|cast at least \\w+ (?:other )?spells|(?:control|have) (?:at least )?${COUNT} (?:or more |additional |other |different )*(?!opponents|life|lands that|mana-producing)\\w+|${COUNT} or more [^.]*counters`, 'i');

const DRAW = 16, MILL = 32, CAST = 64, COPY = 512;
/** Ab diesem Bit steht je Karte, ob sie von der Hand oder aus der Command Zone gewirkt wird. */
const HAND = 1024;
const does = (on: string, of: RegExp) => (c: Card) => c.trig?.some((t) => t.on === on && of.test(t.of) && (t.hit || t.drain) && !t.once && !t.rivals);
/** Schleifen, die erst mit einer passenden Karte gewinnen: [Bit, Ergebnis, welche Karte daraus einen Sieg macht]. */
const LOOPS: [number, RegExp, (c: Card) => unknown][] = [
  [8, /^(near-)?infinite (creature ltb|death triggers|creature sacrifice triggers)/i, does('dies', /^$/)],
  [DRAW, /^(near-)?infinite (card draw|draw triggers|looting)(?! for (target|opponents))/i, (c) => c.deckout || c.storm || c.nuke || does('draw', /^$/)(c)],
  [MILL, /^(near-)?infinite self-mill/i, (c) => c.deckout || c.reshuffles],
  [CAST, /^(near-)?infinite (storm count|magecraft triggers)/i, (c) => c.storm || c.nuke || does('cast', /^(spell)?$/)(c)],
  [128, /^(near-)?infinite artifact (etb|ltb|sacrifice triggers)/i, (c) => does('etb', /^Artifact$/)(c) || does('sac', /^(Artifact)?$/)(c)],
  [256, /^(near-)?infinite landfall triggers/i, does('land', /^$/)],
  [COPY, /^infinite copies of one instant/i, () => false],
];
/** Trifft nur eine Person oder schadet dem eigenen Deck. */
const NARROW = /target opponent|self-mill|to all players/i;
/** Darüber ist es eher ein teurer Zufall als ein Plan (z. B. Mystical Tutor + Approach of the Second Sun). */
const MAX_TWO_CARD_MANA = 14;
/** Endloses Mana gewinnt erst mit einem Abnehmer und zählt deshalb nur, wenn die Combo selbst fast nichts kostet. */
const MAX_MANA_COMBO = 4;

/**
 * `templates`: je Bedingung die passenden Kartennamen. Fehlt eine, gilt sie als nicht prüfbar.
 * `equips`: Kosten zum Anlegen. Spellbook setzt voraus, dass die Ausrüstung schon getragen wird.
 */
export function packCombos(variants: ApiVariant[], templates: Map<string, string[]> = new Map(), equips: Map<string, number> = new Map()): ComboFile {
  const names = new Map<string, number>();
  const results = new Map<string, number>();
  const ref = (m: Map<string, number>, k: string) => { if (!m.has(k)) m.set(k, m.size); return m.get(k)!; };
  const needIds = new Map([...templates.keys()].map((k, i) => [k, i]));
  const cast = (u: ApiVariant['uses'][number]) => Boolean(u.zoneLocations?.length && u.zoneLocations.every((z) => z === 'H' || z === 'C'));
  const list: ComboFile['list'] = variants.map((v) => {
    const out = v.produces.map((p) => p.feature.name);
    const direct = out.some((r) => DIRECT.test(r) && !NARROW.test(r));
    const fetched = !direct && out.some((r) => FETCH.test(r));
    const mana = !direct && !fetched && out.some((r) => MANA.test(r));
    const wins = direct || fetched || mana;
    const two = v.uses.length === 2 && !v.requires.length && v.manaValueNeeded < MAX_TWO_CARD_MANA && (direct || (mana && v.manaValueNeeded <= MAX_MANA_COMBO));
    const shown = [...out].sort((a, b) => Number(DIRECT.test(b)) - Number(DIRECT.test(a)) || Number(FETCH.test(b)) - Number(FETCH.test(a)) || Number(MANA.test(b)) - Number(MANA.test(a)));
    const needs = v.requires.map((r) => needIds.get(r.template.name)).filter((i) => i !== undefined);
    return [
      v.uses.map((u) => ref(names, u.card.name)), v.requires.length + (mana ? 1 : 0) + (HARD.test(v.notablePrerequisites ?? '') ? 1 : 0), v.manaValueNeeded + v.uses.reduce((s, u) => s + (equips.get(u.card.name) ?? 0), 0),
      (two ? 1 : 0) | (wins ? 2 : 0) | (wins ? 0 : (out.some((r) => ETB.test(r)) ? 4 : 0) | LOOPS.reduce((s, [bit, re]) => s | (out.some((r) => re.test(r)) ? bit : 0), 0)) | v.uses.reduce((s, u, i) => s | (cast(u) ? HAND << i : 0), 0), shown.slice(0, 2).map((r) => ref(results, r)), v.uses.findIndex((u) => u.mustBeCommander),
      ...(needs.length ? [needs] as [number[]] : [] as []),
    ];
  });
  const needs = [...templates.values()].map((cards) => cards.map((n) => ref(names, n)));
  return { names: [...names.keys()], results: [...results.keys()], needs, list };
}

/** Findet Combos, deren Karten alle im Deck sind und deren Zusatzbedingungen das Deck erfüllt. */
export class ComboIndex {
  /** Je erster Karte die Einträge der Datei. Ausgepackt wird nur, was ein Deck braucht. */
  private packed = new Map<string, ComboFile['list']>();
  private byFirst = new Map<string, Combo[]>();
  private needs = new Map<Combo, Set<string>[]>();
  private sets: Set<string>[] = [];
  constructor(private file: ComboFile) {
    for (const entry of file.list) {
      const first = file.names[entry[0][0]], have = this.packed.get(first);
      if (have) have.push(entry); else this.packed.set(first, [entry]);
    }
  }
  private startingWith(first: string): Combo[] {
    const known = this.byFirst.get(first);
    if (known) return known;
    const { file } = this;
    const all = (this.packed.get(first) ?? []).map(([cards, extra, mana, bits, results, cmd, needs]) => {
      const names = cards.map((i) => file.names[i]);
      const combo: Combo = {
        cards: names, extra, mana, twoCard: Boolean(bits & 1), wins: Boolean(bits & 2),
        result: results.map((i) => file.results[i]).join(', '),
      };
      if (bits & 4) combo.etb = true;
      const loop = bits & (HAND - 1) & ~7;
      if (loop) combo.loop = loop;
      const hand = names.filter((_, i) => bits & (HAND << i));
      if (hand.length) combo.hand = hand;
      if (cmd >= 0) combo.commander = names[cmd];
      if (needs) this.needs.set(combo, needs.map((i) => (this.sets[i] ??= new Set(file.needs[i].map((n) => file.names[n])))));
      return combo;
    });
    this.byFirst.set(first, all);
    return all;
  }
  find(cards: Card[], commanders: Card[]): Combo[] {
    const has = new Set(cards.map((c) => c.name));
    const cmd = new Set(commanders.map((c) => c.name));
    // Endlos eintretende Kreaturen gewinnen erst mit einer Karte, die davon profitiert.
    const payoffCommander = commanders.find((c) => c.etbPayoff || c.dig);
    const payoff = payoffCommander ?? cards.find((c) => c.etbPayoff);
    const finish = (x: Combo): Combo => (!x.etb || !payoff || x.cards.includes(payoff.name) ? x
      : payoffCommander ? { ...x, wins: true, cards: [...x.cards, payoff.name], slow: !payoff.etbPayoff }
        : { ...x, wins: true, extra: x.extra + 1, needs: [...(x.needs ?? []), cards.filter((c) => c.etbPayoff && !x.cards.includes(c.name)).map((c) => c.name)] });
    /** Andere Schleifen gewinnen ebenso, wenn das Deck die Karte hat, die davon lebt. */
    const close = (x: Combo): Combo => {
      if (x.wins || !x.loop) return x;
      const pays = (c: Card) => !x.cards.includes(c.name) && LOOPS.some(([bit, , ok]) => x.loop! & bit && ok(c));
      const boss = commanders.find(pays);
      if (boss) return { ...x, wins: true, cards: [...x.cards, boss.name] };
      const fits = cards.filter(pays);
      if (!fits.length) return x;
      // Wer das ganze Deck zieht, findet die Karte selbst. Ein Titan muss nur ins Deck, und mit Underworld Breach reicht der Graveyard.
      const found = x.loop & DRAW || (x.loop & MILL && (fits.some((c) => c.reshuffles) || cards.some((c) => x.cards.includes(c.name) && c.now?.recite)));
      return { ...x, wins: true, extra: x.extra + 1, closers: fits.map((c) => c.name).slice(0, 4),
        ...(found ? { mana: x.mana + Math.min(...fits.map((c) => (c.reshuffles ? 0 : c.mv))) } : { needs: [...(x.needs ?? []), fits.map((c) => c.name)] }) };
    };
    return cards.flatMap((c) => this.startingWith(c.name))
      .filter((x) => x.cards.every((n) => has.has(n)) && (!x.commander || cmd.has(x.commander)))
      .map((x) => {
        const needs = this.needs.get(x);
        if (!needs) return x;
        const fit = needs.map((ok) => cards.filter((c) => ok.has(c.name) && !x.cards.includes(c.name)));
        // Zieht der kopierte Zauber eine Karte, zieht die Schleife das ganze Deck (Stella Lee mit Twitch).
        const cantrips = x.loop && x.loop & COPY && fit.length === 1 ? fit[0].filter((c) => c.draw) : [];
        return { ...x, needs: (cantrips.length ? [cantrips] : fit).map((n) => n.map((c) => c.name)), ...(cantrips.length && { loop: x.loop! | DRAW }) };
      })
      .filter((x) => (x.needs ?? []).every((n) => n.length))
      .map(finish)
      .map(close)
      .sort((a, b) => Number(b.wins) - Number(a.wins) || Number(b.twoCard) - Number(a.twoCard) || a.cards.length + a.extra - b.cards.length - b.extra);
  }
}
