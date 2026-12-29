import type { Card, Trigger } from '../types';

const NUM: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, x: 2, 'that many': 2, 'that much': 2, 'a number of': 2 };
const num = (w: string | undefined) => NUM[w ?? ''] ?? (Number(w) || 1);
const cap = (x: string) => x.replace(/^\w/, (y) => y.toUpperCase());

/** Wann löst es aus? `types`: bekannte Kreaturentypen in Kleinschreibung. */
function condition(c: string, own: string): Pick<Trigger, 'on' | 'of' | 'rivals'> | null {
  // Angenommen wird je Gegner und Runde: eine Karte, ein Zauber, ein Mana-Land, alle zwei Runden eine Kreatur.
  if (/same name/.test(c)) return null;
  const often = /second|third|except the first|during your turn/.test(c) ? 0.25 : /mana value|instant or sorcery/.test(c) ? 0.5 : /casts (a|an|their first) (noncreature|creature|artifact|enchantment|instant)/.test(c) ? 0.5 : 1;
  if (/(opponent|player)('s)? (draws|casts|taps a land)|(each|an) (opponent|player)'s (upkeep|draw step|end step)|each upkeep/.test(c)) return { on: 'turn', of: '', rivals: 3 * often };
  if (/enters? under an opponent|opponents? controls? enters?/.test(c)) return { on: 'turn', of: '', rivals: 1.5 };
  if (/opponents?\b[^,]*\bloses? [^,]*life|opponent loses|source you control[^,]*deals? [^,]*damage to an? (opponent|player)|opponents? (is|are) dealt (noncombat )?damage/.test(c)) {
    if (/first time/.test(c)) return { on: 'turn', of: '' };
    return { on: 'ping', of: /exactly 1 life/.test(c) ? 'exact' : /noncombat/.test(c) ? 'burn' : '' };
  }
  if (/^(an|each|one or more|your)? ?opponents?\b|opponent (casts|draws|controls|discards|sacrifices)|enchanted player|you're dealt|becomes the target/.test(c) && !/damage to an? (player|opponent)|damage to one or more/.test(c)) return null;
  let m = /you cast (?:a |an |your (?:first|second|third) |another |one or more )?(.*?)\s?spells?/.exec(c);
  if (m) {
    const of = m[1].replace(/ or .*/, '').trim();
    return { on: /your (first|second|third)/.test(c) ? 'turn' : 'cast', of: /instant|sorcery/.test(m[1]) ? 'spell' : of.startsWith('noncreature') ? 'noncreature' : /^[a-z]+$/.test(of) ? cap(of) : '' };
  }
  if (/lands? (you control )?enters?/.test(c)) return { on: 'land', of: '' };
  m = /(?:another |a |an |other )(?:nontoken )?(\w+)?(?: creature)?s?(?: or \w+)? (?:you control )?enters?/.exec(c);
  if (m && /you control|creature/.test(c) && !c.includes(`${own} enters`)) return { on: 'etb', of: m[1] && !/creature|permanent|nontoken|other|token/.test(m[1]) ? cap(m[1]) : '' };
  if (/one or more [^.]*(attack|deal combat damage)|you attack/.test(c)) return { on: 'turn', of: '' };
  m = /\b(?:a|another|an) (?:(\w+) )?(?:creature |token )?you control (?:attacks|deals combat damage)/.exec(c);
  if (m) return { on: 'attacker', of: m[1] && !/creature|token|nontoken/.test(m[1]) ? cap(m[1]) : '' };
  if (/attacks|deals combat damage|deals damage to a/.test(c)) return { on: 'turn', of: '' };
  if (/\bdies\b|sacrifice/.test(c)) return { on: 'turn', of: '' };
  if (/your (upkeep|end step|draw step|precombat|first main)|combat on your turn|each (upkeep|end step|combat)|the end step/.test(c)) return { on: 'turn', of: '' };
  return null;
}

/** Was passiert? Schaden gilt für den ganzen Tisch mit drei Gegnern. */
function effect(e: string): Omit<Trigger, 'on' | 'of'> {
  const out: Omit<Trigger, 'on' | 'of'> = {};
  let m = /each opponent loses (\w+(?: much)?) life/.exec(e) ?? /(\w+(?: much)?) damage to each (?:opponent|player)/.exec(e);
  if (m && /loses/.test(m[0])) out.drain = 1;
  if (m) { out.per = Math.min(4, num(m[1])); out.hit = 3 * out.per; }
  else if ((m = /(?:target (?:opponent|player)|that player|they) loses? (\w+) life/.exec(e) ?? /(\w+) damage to (?:any target|target (?:opponent|player)|that player|them)/.exec(e))) out.hit = out.per = Math.min(5, num(m[1]));
  else if (/each opponent loses life equal to|damage to each opponent equal to|deals that much damage to each opponent/.test(e)) { out.hit = 6; out.per = 2; }
  m = /create (a number of|that many|\w+) (?:tapped )?(?:and attacking )?(\d+|x)\/(?:\d+|x)/.exec(e);
  if (m) { out.bodies = Math.min(4, num(m[1])); out.power = out.bodies * Math.min(6, m[2] === 'x' ? 2 : Number(m[2])); }
  m = /put (a|an|one|two|three|x|that many) \+1\/\+1 counters? on (each|all)?/.exec(e);
  if (m) { if (m[2]) out.each = Math.min(3, num(m[1])); else out.power = (out.power ?? 0) + Math.min(4, num(m[1])); }
  if ((m = /creatures you control get \+(\d+|x)\/\+(?:\d+|x)/.exec(e))) out.each = (out.each ?? 0) + (m[1] === 'x' ? 2 : Math.min(4, Number(m[1])));
  if ((m = /\bdraws? (a|an|one|two|three|x|that many) (?:additional )?cards?/.exec(e)) && !/discard|unless|pay \{/.test(e)) out.cards = Math.min(3, num(m[1]));
  if ((m = /exile the top (card|two|three|four|x) ?(?:cards )?of your library[^]*?you may (?:play|cast)/.exec(e))) out.cards = m[1] === 'card' ? 1 : Math.min(3, num(m[1]));
  if (/put that card into your hand/.test(e)) out.cards = 1;
  if ((m = /put (?:an?|one) ([^.]*?)(?:creature |permanent )?card[^.]* from your hand onto the battlefield/.exec(e))) out.put = (m[1].match(/[a-z]+/g) ?? []).filter((x) => !/^(or|and|creature|permanent)$/.test(x)).map(cap);
  return out;
}

/** Wird stärker, je mehr Gegner am Tisch sitzen. */
export const scales = (c: Card): boolean => Boolean(c.blink || c.loot || (c.burnX ?? 0) > 1 || (c.burn && c.burn[0] > c.burn[1]) ||
  c.trig?.some((t) => t.rivals || t.perRival || t.loot || (t.hit ?? 0) > (t.per ?? 1)));

/** Gratis-Zauber aus den Bibliotheken aller Spieler, z. B. Etali. Oben liegt zu gut 60 % kein Land. */
function loot(e: string): [number, 0 | 1] | undefined {
  const m = /each (player|opponent)(?:'s library| exiles)/.exec(e);
  if (!m || !/you may cast (?:any number of|those|them|spells)[^.]*without paying/.test(e)) return undefined;
  return [/until they exile a nonland/.test(e) ? 1 : 0.62, m[1] === 'player' ? 1 : 0];
}

/** Liest auslösende Fähigkeiten und Dauerwirkungen für das ganze Team aus dem Regeltext. */
export function readTeam(text: string, name: string, isSpell: boolean): Partial<Card> {
  const out: Partial<Card> = {};
  const own = name.toLowerCase().split(' // ')[0].split(',')[0];
  const trig: Trigger[] = [];
  if (!isSpell) for (const line of text.split('\n')) {
    const m = /(?:^|— |\. )(?:whenever|at the beginning of) ([^,]+(?:, [^,]*? or [^,]+)?), (.*)$/.exec(line);
    if (!m) continue;
    const when = condition(m[1], own);
    const what = effect(m[2].replace(/^(?:if this artifact is untapped, )?that creature's controller creates/, 'create'));
    if (when?.on === 'etb' && /damage equal to (?:its|that creature's) power to (?:any|target|each)/.test(m[2])) { delete what.hit; delete what.per; what.might = 1; }
    // Kosten im Effekt machen ihn unzuverlässig.
    const free = loot(m[2]);
    if (free) what.loot = free;
    if (/for each opponent(?! who)/.test(m[2]) && (what.bodies || what.power || what.cards)) what.perRival = 1;
    if (when?.rivals) {
      if (/\bif\b/.test(m[1]) || /unless|where x|\bif (?!you control)/.test(m[2])) continue;
      if (what.hit) trig.push({ ...when, hit: what.per, per: what.per });
      else if (/damage equal to that spell's mana value/.test(m[2])) trig.push({ ...when, hit: 3, per: 3 });
      else if (Object.keys(what).length && !/that player|they |its controller|you may pay/.test(m[2])) {
        // Hilft dir selbst: auch im eigenen Zug, wenn es für jeden Spieler gilt.
        trig.push({ ...when, ...what });
        const type = /a player casts an? (\w+)/.exec(m[1])?.[1];
        if (/each (?:player's )?upkeep/.test(m[1])) trig.push({ on: 'turn', of: '', ...what });
        else if (type && !/second|third/.test(m[1])) trig.push({ on: 'cast', of: /instant|sorcery/.test(type) ? 'spell' : type === 'noncreature' ? type : type === 'spell' ? '' : cap(type), ...what });
      }
      continue;
    }
    // Jeder Endschritt zählt ohne Bedingung auch in den Zügen der Gegner.
    if (when && /^each end step$/.test(m[1]) && Object.keys(what).length && !/\bif\b|\bx\b|this turn|you may pay|sacrifice/.test(m[2])) trig.push({ on: 'turn', of: '', rivals: 3, ...what });
    if (when && Object.keys(what).length && !/^(you may )?(pay|sacrifice)/.test(m[2])) trig.push({ ...when, ...what });
  }
  // Tippen für Token, Schaden oder Karten, z. B. Krenko.
  const tap = isSpell ? null : /(?:^|\n)(?:\{\d\}, )?\{t\}: ([^\n]*)/.exec(text);
  const tapped = tap ? effect(tap[1]) : {};
  if (tap && (tapped.hit || tapped.bodies || tapped.cards)) trig.push({ on: 'turn', of: '', ...tapped, ...(/where x is the number of \w+ you control/.test(tap[1]) ? { swarm: 1 as const, bodies: 1, power: 1 } : {}) });
  // Einmaliger Schaden: ganzer Zauber oder Eintrittsfähigkeit.
  const once = isSpell ? text : /when (?:this [\w ]+|[^,.]*) enters[^,]*, ([^\n]*)/.exec(text)?.[1];
  const x = isSpell && /\bx damage to each opponent|each opponent loses x life|repeat the following process x times/.test(text) ? 3
    : isSpell && /\bx damage to (?:any target|target (?:player|opponent))|target (?:player|opponent) loses x life/.test(text) ? 1 : 0;
  const free = once && loot(once);
  if (free) out.loot = free;
  if (x) out.burnX = x;
  else if (once) {
    const b = effect(once);
    if (b.hit) out.burn = [b.hit, b.per ?? 1];
  }
  if (/when(?:ever)? a player casts a spell or a creature attacks, exile [^.]*\. return it to the battlefield [^.]*next end step/.test(text)) out.blink = 1;
  if (trig.length) out.trig = trig;
  const team = /(?:^|\n|\. )(?:other )?(?:\w+ )?(?:creatures|creature tokens|tokens) you control (get|have)([^."]*)/g;
  if (!isSpell) for (const m of text.matchAll(team)) {
    if (/until end of turn/.test(m[2]) || /as long as/.test(m[2])) continue;
    const p = /\+(\d+)\/\+\d+/.exec(m[2]);
    if (p) out.anthem = (out.anthem ?? 0) + Number(p[1]);
    if (/haste/.test(m[2])) out.haste = 1;
    if (/double strike/.test(m[2])) out.twice = 1;
  }
  // Angriff für einen Zug, z. B. Craterhoof Behemoth oder Overrun.
  const over = /creatures you control (?:get|gain)[^."]*\+(x|\d+)\/\+(?:x|\d+)[^."]*until end of turn/.exec(text);
  if (over && !/whenever|\}:/.test(text)) out.overrun = over[1] === 'x' ? -1 : Number(over[1]);
  // Schaden verstärken, z. B. Fiery Emancipation, Torbran oder Ojer Axonil.
  const boost = isSpell ? null : /\bif (?:a|another|an) [^.]*?(?:source|creature|permanent)[^.]*? would deal ([^.]*)/.exec(text);
  if (boost && !/opponent controls would|to you\b|to this creature|chosen|enchanted|equipped|until|this turn|instant or sorcery|giant|counter on it/.test(boost[0])) {
    const fight = /noncombat/.test(boost[0]) ? 0 : 1;
    const plus = /damage plus (\d+)/.exec(boost[1]);
    if (plus) out.plus = [Number(plus[1]), fight];
    else if (/triple/.test(boost[1])) out.amp = [3, fight];
    else if (/double|twice/.test(boost[1])) out.amp = [2, fight];
    else if (/noncombat damage less than/.test(boost[1])) out.least = 4;
  }
  if (/additional combat phase/.test(text) && !isSpell && /whenever|at the beginning/.test(text)) out.twice = 1;
  if (/(?:twice that many|that many plus one)[^.]*(?:tokens?|counters?)/.test(text) && !isSpell) out.doubleTokens = 1;
  if (!isSpell && /(?:^|\n)(?:[\w ]+ )?spells you cast (?:cost|of the chosen type cost)[^.]*less to cast/.test(text)) out.cheaper = 1;
  if (/(?:return|put) (?:target |up to one target |a |enchanted )?[^.]*creature card[^.]*(?:onto|to) the battlefield/.test(text) && isSpell && !/library|mana value [1-3] or less/.test(text)) out.cheat = 1;
  return out;
}
