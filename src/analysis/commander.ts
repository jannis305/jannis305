import type { Card, Want } from '../types';

/** Was ein Commander vom Deck braucht: Anzahl passender Karten, ab der er voll unterstützt ist. */
const WANTS: Record<string, { target: number; label: string; test: (c: Card) => unknown }> = {
  rocks: { target: 13, label: 'mana rocks and mana creatures', test: (c) => !c.land && (c.ramp || c.burst) && !/Instant|Sorcery/.test(c.type) },
  noncreature: { target: 42, label: 'noncreature spells', test: (c) => !c.land && !/Creature/.test(c.type) },
  spells: { target: 28, label: 'instants and sorceries', test: (c) => /Instant|Sorcery/.test(c.type) },
  artifact: { target: 24, label: 'artifacts', test: (c) => /Artifact/.test(c.type) },
  enchantment: { target: 22, label: 'enchantments', test: (c) => /Enchantment/.test(c.type) },
  gear: { target: 14, label: 'Auras and Equipment', test: (c) => /Aura|Equipment/.test(c.type) },
  etb: { target: 10, label: 'cards that pay off creatures entering', test: (c) => c.etbPayoff || c.doubles || c.trig?.some((t) => t.on === 'etb') },
};
const TRIBE_TARGET = 18;

/** Wie sehr der Commander vom Deck abhängt: 0 = immer stark, 1 = ohne passende Karten wertlos. */
const DEFAULT_DEPENDENCE = 0.7;
const DEPENDENCE: Record<string, number> = {
  'Kinnan, Bonder Prodigy': 1, 'Vivi Ornitier': 0.3, 'Urza, Lord High Artificer': 0.6, 'Magda, Brazen Outlaw': 1,
  'Thrasios, Triton Hero': 0.3, 'Tymna the Weaver': 0.4, 'Korvold, Fae-Cursed King': 0.4, 'Tergrid, God of Fright': 0.5,
  'Etali, Primal Conqueror': 0.3, 'Atraxa, Grand Unifier': 0.2, 'Winota, Joiner of Forces': 0.8,
};
/** Wo die Einstufung der Spieler die Stärke unterschätzt. */
const STRENGTH: Record<string, number> = { 'Vivi Ornitier': 1 };

export interface CommanderResult {
  name: string;
  /** 0 bis 1 nach Einstufung der Spieler, null = keine Daten. */
  strength: number | null;
  /** 0 bis 1, null = nicht messbar. */
  support: number | null;
  have: number;
  target: number;
  label: string;
  /** Stärke nach Abzug fehlender Unterstützung. */
  effect: number;
}

export function rateCommander(commanders: Card[], cards: { card: Card; qty: number }[]): CommanderResult | null {
  const rated = commanders.map((c): CommanderResult => {
    const partner = commanders.find((x) => x !== c);
    const base = c.pairs?.find(([n]) => n === partner?.name)?.[1] ?? STRENGTH[c.name] ?? c.strength ?? null;
    let best = { support: null as number | null, have: 0, target: 0, label: '' };
    for (const w of c.wants ?? []) {
      const tribe = w.startsWith('tribe:') ? w.slice(6) : '';
      const rule = tribe
        ? { target: TRIBE_TARGET, label: `${tribe} cards`, test: (x: Card) => new RegExp(`\\b${tribe}\\b`).test(x.type) }
        : WANTS[w];
      const have = cards.reduce((s, d) => s + (d.card.id !== c.id && rule.test(d.card) ? d.qty : 0), 0);
      const support = Math.min(1, have / rule.target);
      if (best.support === null || support > best.support) best = { support, have, target: rule.target, label: rule.label };
    }
    const dependence = DEPENDENCE[c.name] ?? DEFAULT_DEPENDENCE;
    // Ohne messbaren Bedarf vorsichtig von ordentlicher Unterstützung ausgehen.
    return { name: c.name, strength: base, ...best, effect: (base ?? 0) * (1 - dependence * (1 - (best.support ?? 0.8))) };
  });
  return rated.sort((a, b) => b.effect - a.effect || (b.strength ?? 0) - (a.strength ?? 0))[0] ?? null;
}

/**
 * Punkte mit Commander. Der Zuschlag wächst mit der Stärke des restlichen Decks.
 * Sehr starke, unterstützte Commander heben ein Deck außerdem auf eine Mindestpunktzahl.
 */
export function withCommander(points: number, effect: number, weight: number): number {
  const bonus = effect * (3 + 7 * (points / 100)) * weight;
  // Der kleine Anteil der eigenen Punkte hält bessere Listen auch an der Untergrenze vorn.
  const floor = (55 * effect + 0.1 * points) * Math.min(1, weight);
  return Math.round(Math.min(100, Math.max(points + bonus, floor)));
}

/** Leitet aus dem Regeltext ab, welche Karten ein Commander will. */
export function commanderWants(text: string, tribes: Map<string, string>): Want[] {
  const t = text.replace(/\([^)]*\)/g, '');
  const low = t.toLowerCase();
  const wants: Want[] = [];
  if (/tap a nonland permanent for mana/.test(low)) return ['rocks'];
  if (/a player casts a spell or a creature attacks, exile/.test(low)) return ['etb'];
  if (/noncreature spell/.test(low) && !/opponent casts a noncreature/.test(low)) wants.push('noncreature');
  if (/instant (or|and|and\/or) sorcery/.test(low)) wants.push('spells');
  if (/artifacts? (spells? )?you (control|cast)|artifact spell|sacrifice an(other)? artifact|for each artifact|artifacts? you control/.test(low)) wants.push('artifact');
  if (/enchantments? you control|enchantment spell|constellation|for each enchantment/.test(low)) wants.push('enchantment');
  if (/\b(auras?|equipment)\b/.test(low)) wants.push('gear');
  // Selbst erzeugte Tokens und Verneinungen sagen nichts über den Bedarf.
  const own = t.replace(/create [^.]*? tokens?/gi, '').replace(/non-\w+/g, '');
  for (const word of new Set(own.match(/\b[A-Z][a-z]+\b/g) ?? [])) {
    const tribe = tribes.get(word);
    if (tribe && new RegExp(`(other|another|untapped|tapped|attacking|each|number of|cast|all|for|or more|a|an|your)\\s+(\\w+\\s+)?${word}\\b|\\b${word}s? (you control|spells?|creatures?|cards?)`).test(own)) {
      wants.push(`tribe:${tribe}`);
    }
  }
  return [...new Set(wants)];
}

/** Ein- und Mehrzahl jedes Kreaturentyps. */
export function tribeWords(types: Iterable<string>): Map<string, string> {
  const map = new Map<string, string>();
  for (const x of types) {
    if (x === 'Aura' || x === 'Equipment') continue;
    map.set(x, x);
    map.set(/(l|r|al)f$/.test(x) && x !== 'Dwarf' ? `${x.slice(0, -1)}ves` : x === 'Dwarf' ? 'Dwarves' : x.endsWith('y') ? `${x.slice(0, -1)}ies` : `${x}s`, x);
  }
  return map;
}
