/**
 * Wann Removal wirkt, das nicht einfach beim Ausspielen trifft. Nur am Tisch wichtig.
 * `when`: 0 = beim Eintreten, 1 = jeden eigenen Zug ab dem nächsten, 2 = nur, wenn etwas dafür passiert, 3 = die Karte opfert sich dafür,
 * 4 = beim Eintreten und jeden eigenen Zug, 5 = gar nicht von selbst, 6 = Planeswalker, für so viel Loyalität (`cost`).
 * `edict`: Die Gegner opfern selbst, 1 = jeder sein Schwächstes, 2 = einer sein Schwächstes, 3 = jeder sein Stärkstes, 4 = jeder sein Schwächstes, aber kein Token. `cost`: Mana, das die Fähigkeit kostet.
 */
export type Kill = [when: number, edict: Edict, cost: number];
export type Edict = 0 | 1 | 2 | 3 | 4;

const STRIKE = new RegExp([
  '(?:destroy|exile)s? (?:up to )?(?:one |two |three |x |any number of )?(?:other )?(?:another )?(?:target|each|all|that (?:creature|permanent))|destroy it\\b',
  'deals? [^.]*damage[^.]*(?:target|that creature|each|any other|to it\\b)', 'gets? [+\u2212-][\\dx]+\\/[-\u2212][1-9x]', 'blights?\\b', 'airbend',
  'return (?:up to )?(?:one |two |x )?(?:other )?(?:another )?target [^.]*(?:owner|hand)', 'fights?\\b', '[-\u2212]1\\/[-\u2212]1 counters?',
  'gain control of (?:up to )?(?:one |x )?target(?![^.]*until end of turn)', 'owner[^.]* (?:shuffles|puts)', 'loses all (?:other )?abilities', '(?:destroy|exile) (?:one of )?(?:them|those)\\b', 'exchange control',
].join('|'));
/** Trifft nur eigene Karten, Karten im Graveyard oder Spieler. */
const HARMLESS = /(?:exile|return|destroy)s? (?:up to )?(?:one |two |x |any number of )?(?:other )?(?:another )?target [^.]*(?:you control|you own|cards?\b[^.]*graveyard)|damage to (?:target|each|that|the) (?:player|opponent)(?: or planeswalker)?/g;
const EDICT = /(each (?:other )?(?:player|opponent)|target (?:player|opponent)|that player|defending player|they)[^.]{0,40} (?:sacrifices? (?:a|an|another|one|two|three|x|\d+|that many) (?:[\w-]+,? (?:or )?){0,3}(?:creatures?|permanents?)\b|exiles? (?:a|an) (?:nontoken )?(?:creature|permanent)\b[^.]*they control)(?!\/)/;
/** Wer statt zu opfern auch etwas anderes wählen darf, tut das (Braids, Torment of Hailfire). */
const CHOICE = /unless[^.]*|(?:each opponent|each player|that player|target opponent) may [^.]*/g;
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const manaOf = (cost: string) => [...cost.matchAll(/\{([^}]+)\}/g)].reduce((n, [, x]) => n + (x === 't' || x === 'q' ? 0 : Number(x) || (x === 'x' ? 2 : x === '0' ? 0 : 1)), 0);

/** Trifft die Karte Kreaturen? Kosten, Auslöser und eigene Token zählen nicht („Sacrifice this creature: Destroy target artifact“). */
export const hitsCreatures = (text: string): boolean => text.toLowerCase().replace(/"[^"]*"|\([^)]*\)/g, '').split('\n').some((l) =>
  /\b(?:target|each|all|every|enchanted|another|those|other)\b[^.]*\b(?:creatures?|permanents?)\b|any target|creatures get [-\u2212]/.test(l.replace(/^[^."]*?: /, '').replace(/^(?:[^.:"\u2014]* \u2014 )?(?:when|whenever|at) [^,]*, /, '').replace(/create [^.]*|sacrifice [^.,]*/g, '')));

/** `text` ist der Regeltext der Vorderseite, wie er auf der Karte steht. */
export function readKill(text: string, name: string, type: string): Kill | undefined {
  if (/Saga/.test(type)) return undefined;
  const front = name.split(' // ')[0].toLowerCase(), own = [front, front.split(',')[0], ...(/Legendary/.test(type) ? [front.split(/[ ,]/)[0]] : [])].map(esc).join('|');
  const it = `(?:this (?:creature|artifact|enchantment|vehicle|permanent|aura|equipment|class|token|land)|${own})`;
  const t = text.toLowerCase()
    .replace(/annihilator (?:\d+|x)(?: \([^)]*\))?/g, `\nwhenever ${front} attacks, defending player sacrifices two permanents.\n`)
    .replace(/\([^)]*\)/g, '').replace(/\bward\u2014[^\n]*/g, '').replace(/\n•/g, ' •');
  // Nur die Wirkung zählt, nicht, worauf die Karte wartet („Whenever one or more -1/-1 counters are put …“).
  const does = (line: string) => line.replace(/^(?:[^.:"\u2014]* \u2014 )?(?:when|whenever|at) [^,]*, /, '').replace(HARMLESS, '');
  const edictOf = (line: string): Edict => { const m = EDICT.exec(line.replace(CHOICE, '')); return !m || STRIKE.test(does(line)) ? 0 : /greatest/.test(line) ? 3 : /target|that player|defending/.test(m[1]) ? 2 : /nontoken/.test(line) ? 4 : 1; };
  const counts = (line: string) => EDICT.test(line.replace(CHOICE, '')) || STRIKE.test(does(line));
  if (/Instant|Sorcery/.test(type)) { const e = t.split('\n').filter(counts), k = e.length === 1 ? edictOf(e[0]) : 0; return k ? [0, k, 0] : !e.length && /sacrifices? [^.]*permanent/.test(t) ? [5, 0, 0] : undefined; }
  if (/Planeswalker/.test(type)) {
    const own = t.split('\n').flatMap((l): Kill[] => { const m = /^([+\u2212-]?)(\d+): (.*)$/.exec(l); const what = m?.[3].replace(/"[^"]*"/g, '') ?? ''; return m && !/emblem/.test(what) && counts(what) ? [[6, edictOf(what), (m[1] && m[1] !== '+' ? -1 : 1) * Number(m[2])]] : []; });
    return own.sort((a, b) => b[2] - a[2])[0] ?? [t.split('\n').some((l) => new RegExp(`^when ${it} enters`).test(l) && counts(l)) ? 0 : 5, 0, 0];
  }
  if (/Aura/.test(type) && /^enchant (?!.*you control)/im.test(text)) return undefined;
  const self = (v: string) => new RegExp(`(?:when|whenever) ${it}[^,.]*\\b${v}`);
  let best: Kill | undefined, rank = 9;
  for (const line of t.split('\n')) {
    if (!counts(line)) continue;
    const e = edictOf(line), paid = /^(?:[^.:"—]* — )?([^."]*?):/.exec(line)?.[1];
    const enters = self('enters').test(line) || /^(?:when|whenever) you cast this spell/.test(line), strikes = self('(?:attacks|deals combat damage|deals damage)').test(line);
    const k: Kill = enters ? [strikes ? 4 : 0, e, 0]
      : paid && new RegExp(`sacrifice ${it}`).test(paid) ? [3, e, manaOf(paid)]
      : paid && !/whenever|^at /.test(paid) ? [/sacrifice|remove|discard|untapped/.test(paid) ? 2 : 1, e, manaOf(paid)]
      : strikes || /^(?:[^.:—]* — )?at the beginning of/.test(line) || /whenever (?:one or more |a |another )?[^.,]*creatures? you control[^.,]* (?:attacks?|deals? combat)|whenever you attack|equipped creature (?:attacks|deals)/.test(line) ? [1, e, 0]
      : /\bwhen [^,.]* dies|^when you (?:cycle|unlock)|damage to you\b/.test(line) ? [5, e, 0] : [2, e, 0];
    const order = [1, 2, 4, 3, 0, 5][k[0]] + (k[2] > 4 ? 2.5 : 0);
    if (order < rank) { rank = order; best = k; }
  }
  if (!best) return [5, 0, 0];
  return best[0] || best[1] ? best : undefined;
}

/** Karten, die dem Gegner etwas wegnehmen, aber kein Removal sind: Planeswalker wie Liliana of the Veil und dauerhafter Diebstahl (Gilded Drake, Agent of Treachery). */
export function readTheft(text: string, name: string, type: string): Kill | undefined {
  if (/Planeswalker/.test(type)) { const k = readKill(text, name, type); return k?.[0] === 6 ? k : undefined; }
  const t = text.toLowerCase();
  const steals = /(?:gain control of|exchange control of this creature and) (?:up to one )?target (?:nonland permanent|permanent|creature(?! you own))(?![^.\n]*(?:until|this turn|with mana value))|^enchant creature\n(?:.*\n)*you control enchanted creature/m.test(t);
  return steals && (/Instant|Sorcery|Aura/.test(type) || /when(?:ever)? [^.,\n]*enters[^.,\n]*, [^.\n]*control of/.test(t)) ? [0, 0, 0] : undefined;
}
