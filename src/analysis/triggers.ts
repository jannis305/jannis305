import type { Card, Gear, Raise, Trigger } from '../types';
import { readLook, readRecall } from './gives';

const NUM: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, ten: 10, twelve: 12, x: 2, 'that many': 2, 'that much': 2, 'a number of': 2, nine: 9, eleven: 11, thirteen: 13, fourteen: 14, fifteen: 15, twenty: 20 };
const num = (w: string | undefined) => NUM[w ?? ''] ?? (Number(w) || 1);
const cap = (x: string) => x.replace(/^\w/, (y) => y.toUpperCase());

const COUNT = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
/** Aus „elves“ wird 'Elf'. */
const singular = (w: string) => cap(w.replace(/^elves$/, 'elf').replace(/^dwarves$/, 'dwarf').replace(/^wolves$/, 'wolf').replace(/^fungi$/, 'fungus').replace(/^mice$/, 'mouse').replace(/^(zomb|faer|hipp|kirin|eer|bog)ies$/, '$1ie').replace(/ies$/, 'y').replace(/^(?!plains$)(.*[^su])s$/, '$1'));
/** Typen des ersten erzeugten Tokens. */
const kinOf = (e: string) => {
  const words = /create [^.]*?(?:\d+|x)\/(?:\d+|x) ([a-z ,]*?)creature token/.exec(e)?.[1].split(/[ ,]+/);
  // „Artifact“ steht hinten: Thopter und Servos zählen auch als Artefakte.
  return words && [...words.filter((w) => w && !/^(white|blue|black|red|green|colorless|and|artifact|enchantment|legendary|snow|tapped)$/.test(w)), ...words.filter((w) => w === 'artifact')].map(cap).join(' ');
};


/** Was „sacrifice“ und „put into a graveyard“ außer Kreaturen betrifft. Leer = alles, 'Soil' = Landkarten von überall. */
function shed(c: string): { of: string; dies: boolean } | null {
  const m = /^(?:you|an? player)(?: create or)? sacrifices? (?:an?|another|one or more)(?: other)? ([^,]*)$/.exec(c)
    ?? /^(?:an?|another|one or more)(?: other)? (.*?)(?: you control)? (?:dies|leaves the battlefield)$/.exec(c)
    ?? /^one or more (land) cards are put into your graveyard from anywhere$/.exec(c);
  if (!m || /opponent|other than|without/.test(c)) return null;
  const what = m[1], all = /\bpermanent/.test(what);
  const kinds = [...what.replace(/creature tokens?/, 'token').matchAll(/\b(land|artifact|enchantment|food|treasure|clue|token|junk)s?\b/g)].map((x) => cap(x[1]));
  if (!all && !kinds.length) return null;
  const of = all ? (/nontoken/.test(what) ? 'Land' : '') : /cards are put/.test(c) ? 'Soil' : kinds.join('|');
  return { of, dies: all || /(?<!non)creature(?! token)/.test(what) };
}
/** Wann löst es aus? `types`: bekannte Kreaturentypen in Kleinschreibung. */
function condition(c: string, own: string): Pick<Trigger, 'on' | 'of' | 'rivals' | 'fight' | 'war' | 'once' | 'taps' | 'copies' | 'nth' | 'src' | 'heavy' | 'min' | 'strong' | 'weak' | 'other' | 'zone' | 'early'> | null {
  // Eigene Karten abwerfen, Karten verlassen den Graveyard, Marken kommen auf eigene Kreaturen.
  let own2 = /^you (?:cycle or |discard or cycle )?discard (?:an?|another|one or more) ?([\w, ]*?) ?(?:cards?\b|$)/.exec(c);
  if (own2) {
    const list: string[] = own2[1].match(/\b(creature|land|nonland|noncreature|artifact|enchantment|island|pirate|vehicle|instant|sorcery)\b/g) ?? [];
    return { on: 'toss', of: list.some((x) => /instant|sorcery/.test(x)) ? 'spell' : list.includes('noncreature') ? 'noncreature' : list.map((x) => (x === 'nonland' ? x : cap(x))).join('|'), ...(/first time/.test(c) ? { once: 1 as const } : {}) };
  }
  own2 = /^(?:one or more |an? )?([\w\/ ]*?) ?cards? leaves? your graveyard/.exec(c);
  if (own2) return { on: 'leave', of: (own2[1].match(/creature|artifact|land|enchantment/g) ?? []).map(cap).join('|') };
  own2 = /^(?:you put )?(?:one or more|an?) (?:\+1\/\+1 )?counters? (?:is |are |is put |are put )?on (a creature|a permanent|another creature|this creature|[\w'-]+)/.exec(c.replace(/ (?:is|are) put on/, ' on'));
  if (own2 && !/you don't control/.test(c)) return { on: 'mark', of: own2[1].startsWith('a') ? '' : 'self' };
  const draw = /^you draw (?:a card|your (?:first or )?(second|third|fourth|fifth) card)/.exec(c);
  if (draw) return { on: 'draw', of: '', ...(draw[1] ? { nth: 2 + ['second', 'third', 'fourth', 'fifth'].indexOf(draw[1]) } : {}) };
  // Heroic: 'self' nur für Zauber auf diese Kreatur, sonst für jede eigene.
  const aim = /(?:you cast|a player casts) an? [\w ]*?spell that targets (?:only )?(?:an? |one or more )?(?:single )?(.*)/.exec(c);
  if (aim) return /don't control|opponent|other than|permanents|artifact/.test(aim[1]) ? null : { on: 'aim', of: /creatures? you control|^creatures?$/.test(aim[1]) ? '' : 'self' };
  if (/\byou gain life/.test(c)) return { on: 'gain', of: '', ...(/first time/.test(c) ? { once: 1 as const } : {}) };
  const other = /\b(?:an)?other\b/.test(c) && !/\bor another\b/.test(c) ? { other: 1 as const } : {};
  const war = /\battacks?\b/.test(c) ? { war: 1 as const } : {};
  // Angenommen wird je Gegner und Runde: eine Karte, ein Zauber, ein Mana-Land, alle zwei Runden eine Kreatur.
  if (/spell with the same name/.test(c)) return null;
  const often = /second|third|except the first|during your turn/.test(c) ? 0.25 : /mana value|instant or sorcery/.test(c) ? 0.5 : /casts (a|an|their first) (noncreature|creature|artifact|enchantment|instant)/.test(c) ? 0.5 : 1;
  if (/(opponent|player)('s)? (draws|casts|taps a land)|(each|an) (opponent|player)'s (upkeep|draw step|end step)|each upkeep/.test(c)) return { on: 'turn', of: '', rivals: 3 * often };
  if (/enters? under an opponent|opponents? controls? enters?/.test(c)) return { on: 'turn', of: '', rivals: 1.5 };
  if (/opponents?\b[^,]*\bloses? [^,]*life|opponent loses|source you control[^,]*deals? [^,]*damage to an? (opponent|player|permanent or player)|opponents? (is|are) dealt (noncombat )?damage/.test(c)) {
    if (/first time/.test(c)) return { on: 'turn', of: '' };
    return { on: 'ping', of: /exactly 1 (?:life|damage)/.test(c) ? 'exact' : /noncombat/.test(c) ? 'burn' : '' };
  }
  if (/(?:opponent|player)s? (?:discards?|sacrifices?)/.test(c) && !/^you|creature you control/.test(c)) return { on: 'strip', of: '' };
  if (/^(an|each|one or more|your)? ?opponents?\b|opponent (casts|draws|controls|discards|sacrifices)|enchanted player|you're dealt|(?<!attacks or )becomes the target/.test(c) && !/damage to an? (player|opponent)|damage to one or more/.test(c)) return null;
  if (/^the ring tempts you|you choose a creature as your ring-bearer/.test(c)) return { on: 'ring', of: '' };
  if (/^you complete a dungeon/.test(c)) return { on: 'dungeon', of: '' };
  if (/nonland cards? (?:is|are) milled|mills? a nonland card/.test(c)) return { on: 'milled', of: '' };
  if (/final chapter ability of a saga/.test(c)) return { on: 'finale', of: '' };
  let m = /you cast (?:or copy )?(?:a |an |your (?:first|second|third) |another |one or more )?(.*?)\s?spells?/.exec(c);
  if (m) {
    const list = m[1].match(/\b(aura|equipment|vehicle)\b/g);
    if (list) return { on: /your (first|second|third)/.test(c) ? 'turn' : 'cast', of: list.map(cap).join('|') };
    // „Faerie or Wizard permanent spell“ nennt zwei Arten.
    const pair = /^([a-z]+) or ([a-z]+)(?: (?:permanent|creature))?$/.exec(m[1].trim());
    const of = m[1].replace(/ or .*/, '').trim();
    return { on: /your (first|second|third)/.test(c) ? 'turn' : 'cast', ...(/cast or copy/.test(c) ? { copies: 1 as const } : {}), of: /instant|sorcery/.test(m[1]) ? 'spell' : of.startsWith('noncreature') ? 'noncreature' : pair ? pair.slice(1, 3).map(cap).join('|') : /^[a-z]+$/.test(of) ? cap(of) : '' };
  }
  if (c === `${own} attack`) return { on: 'turn', of: '', war: 1, fight: 1 };
  if (c === `${own} becomes tapped` || c === 'this creature becomes tapped') return { on: 'turn', of: '', fight: 1 };
  const tapping = /^an? (\w+)(?: creature)? you control becomes tapped/.exec(c);
  if (tapping) return { on: 'attacker', of: tapping[1] === 'creature' ? '' : cap(tapping[1]), taps: 1 };
  if (/lands? (you control )?enters?/.test(c)) return { on: 'land', of: '' };
  const basic = /^an? (plains|island|swamp|mountain|forest) (?:you control )?enters/.exec(c);
  if (basic) return { on: 'land', of: cap(basic[1]) };
  if (/you create (?:or sacrifice )?an? (?:creature )?token|^an? (?:creature )?token (?:you control )?enters/.test(c)) return { on: 'token', of: '' };
  if (/you create one or more (?:creature )?tokens|one or more (?:creature )?tokens (?:you control )?enter/.test(c)) return { on: 'token', of: 'event' };
  m = /(?:another |a |an |other |one or more )(?:nontoken )?(\w+)?(?: creature)?s?(?: or \w+)? (?:you control )?enters?/.exec(c);
  if (m && /you control|creature/.test(c) && !c.includes(`${own} enters`)) return { on: 'etb', of: m[1] && !/creature|permanent|nontoken|other|token/.test(m[1]) ? singular(m[1]) : '', ...other };
  if (/one or more [^.]*(attack|deal combat damage)|you attack/.test(c)) return { on: 'turn', of: '', ...war };
  m = /\b(?:a|another|an) (?:([\w-]+) )?(?:creature |token )?you control (?:attacks|deals combat damage)/.exec(c);
  if (m) return { on: 'attacker', of: m[1]?.startsWith('non-') ? `!${cap(m[1].slice(4))}` : m[1] && !/creature|token|nontoken/.test(m[1]) ? cap(m[1]) : '', ...war };
  if (/attacks|deals combat damage|deals damage to a/.test(c)) return { on: 'turn', of: '', ...war, ...(/enters|equipped|enchanted/.test(c) ? {} : { fight: 1 as const }) };
  if (/(?:another|a|one or more other|one or more|nontoken|other) (?:\w+ )?creatures?(?: or [\w ]+)?(?: you control)? die|you sacrifice (?:a|another|one or more) (?:creature|permanent)/.test(c) && !/attacking|first time/.test(c)) return { on: 'dies', of: '', ...other };
  if (/creature you control with toughness greater than its power enters/.test(c)) return { on: 'etb', of: '', weak: 3 };
  const kin = /^(?:(.+) or )?another (?:nontoken )?(?!artifact|enchantment|land|permanent|token|creature)([a-z]+) you control dies/.exec(c);
  if (kin) return { on: 'dies', of: cap(kin[2]), ...(kin[1] ? {} : { other: 1 as const }) };
  const each = /^an? (?!artifact|enchantment|land|permanent|token|creature|nontoken|player)([a-z]+) you control dies/.exec(c);
  // Die Eier von Atla Palani sterben auch ohne Opferstelle, weil sie blocken.
  if (each) return each[1] === 'egg' ? { on: 'turn', of: '', early: 1, min: [1, 'Egg'] } : { on: 'dies', of: cap(each[1]) };
  if (/\bdies\b|sacrifice/.test(c)) return { on: 'turn', of: '' };
  if (/your (upkeep|end step|draw step|precombat|first main)|combat on your turn|each (upkeep|end step|combat)|the end step/.test(c)) return { on: 'turn', of: '', ...(/upkeep/.test(c) ? { early: 1 as const } : {}) };
  return null;
}

/** Karten, die aus der eigenen Bibliothek in den Graveyard gehen. */
function milled(e: string): number {
  let m = /(?<!player |opponent )\bmill (\w+) cards?/.exec(e);
  if (m) return Math.min(12, num(m[1]));
  m = /(?:reveal|look at) the top (\w+) cards of your library[^]*?rest into your graveyard/.exec(e);
  if (m) return Math.max(1, num(m[1]) - 1);
  if (/until you reveal a basic land[^]*into your graveyard/.test(e)) return -1;
  m = /\bsurveil (\d+)/.exec(e);
  return m ? Math.ceil(Number(m[1]) / 2) : 0;
}

/** Bringt Kreaturen aus dem eigenen Graveyard ins Spiel. */
function raised(e: string): Raise | undefined {
  if (/creature card in your graveyard\. if that card's mana value is less than or equal to the number of experience counters you have, return it to the battlefield/.test(e)) return [1, 99, -1];
  const m = /(?:returns?|put) (any number of|all|each|up to \w+|target|an?|one|two|three)\b[^.]*?(?:creature|permanent)(?: or planeswalker)? cards?[^.]*?(?:in|from) (?:your|a|all|their) graveyards?[^.]*?(?:to|onto) the battlefield/.exec(e);
  if (m) {
    if (/land permanent|enchanted/.test(m[0]) || (/their graveyard/.test(m[0]) && !/each player/.test(e))) return undefined;
    const many = /any number|all|each/.test(m[1]) ? 99 : num(m[1].replace('up to ', ''));
    return [many, Number(/total power (\d+)/.exec(e)?.[1] ?? 99), Number(/mana value (\d+) or less/.exec(m[0])?.[1] ?? (/mana value x plus/.test(m[0]) ? 5 : 99))];
  }
  if (/put any number of target creature cards with total mana value x or less from graveyards onto the battlefield/.test(e)) return [2, 10, 10];
  const pick = /choose (?:up to )?(\w+) target creature cards? in your graveyard[^]*return the chosen/.exec(e);
  if (pick) return [num(pick[1]), 99, 99];
  return /exiles all creature cards from their graveyard[^]*puts all cards they exiled this way onto the battlefield/.test(e) ? [99, 99, 99] : undefined;
}

/** Wie viele eigene Karten der Text abwerfen lässt. Gegner und „each player“ stehen in der dritten Person. */
function dumped(e: string): number {
  const m = /(?:^|[,.;:] |\bthen |\bmay |\bor |\band )discard (?:(a|one|two|three|that many) cards?|(your hand)|(any number of) cards)(?! (?:or pay|from|unless you pay)|: )/.exec(e);
  return !m ? 0 : m[2] ? 99 : m[3] ? 2 : m[1] === 'that many' ? 2 : num(m[1]);
}

/** Was passiert? Schaden gilt für den ganzen Tisch mit drei Gegnern. */
/** Was gezählt wird: „Goblins you control“ wird 'Goblin'. */
function counted(s: string): { by: string; share?: number } | undefined {
  if (/^experience counters?/.test(s)) return { by: 'xp' };
  if (/^cards? in your hand/.test(s)) return { by: 'hand' };
  if (/^spells? you(?:'ve| have) cast this turn/.test(s)) return { by: 'storm' };
  if (/^creature cards? in (?:your|all) graveyards?/.test(s)) return { by: 'grave' };
  if (/^(?:instants? (?:and|or|and\/or) )?sorcer(?:y|ies) cards? in your graveyard|^instant (?:and|or) sorcery cards? in your graveyard/.test(s)) return { by: 'spells' };
  if (/^(?:permanent )?cards? in your graveyard/.test(s)) return { by: 'mine' };
  if (/^cards? in all graveyards/.test(s)) return { by: 'graves' };
  if (/^cards? in your opponents' graveyards/.test(s)) return { by: 'foes' };
  if (/^(?:other |another |attacking )*legendary (?:creatures?|permanents?) (?:you control|on the battlefield)/.test(s)) return { by: 'Legendary' };
  if (/^auras? and equipment attached/.test(s)) return { by: 'Aura|Equipment' };
  const sorts = /^creatures you control that are (\w+) (?:and\/or|or|and) (\w+)/.exec(s);
  if (sorts) return { by: sorts.slice(1).map(singular).join('|') };
  const m = /^(?:(?:other|another|untapped|tapped|attacking|nontoken|basic|modified|legendary|token) )*((?:artifacts?|enchantments?)(?: and\/or |, | and | or )(?:artifacts?|enchantments?)|[a-z]+)((?: creatures?| tokens?| cards?)?) ?(?:on the battlefield|you control|of the chosen type you control)([^.\n]{0,40})/.exec(s);
  if (!m || / cards?/.test(m[2])) return undefined;
  if (/of the chosen type/.test(s)) return { by: 'tribe' };
  if (/^(?:permanents?|colors?|counters?|opponents?|types?|experience|differently|turns?)$/.test(m[1])) return undefined;
  const by = m[1].startsWith('token') || m[2] === ' tokens' && m[1] === 'creature' ? 'Token' : m[1].split(/ and\/or |, | and | or /).map(singular).join('|');
  return { by, ...(/^ with power [4-9]/.test(m[3]) || /^modified/.test(s) ? { share: 0.4 } : / with (?:first|double) strike/.test(m[3]) ? { share: 0.25 } : / with /.test(m[3]) && !/power [12] or less/.test(m[3]) ? { share: 0.5 } : {}) };
}

const PIPS: Record<string, string> = { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' };
/** Wonach sich die Menge richtet. `x` = „X is the number of …“, sonst „for each …“. */
function scale(e: string): { by: string; share?: number; x: boolean } | undefined {
  if (/draws? cards equal to the greatest power among/.test(e)) return { by: 'best', x: true };
  const x = /(?:where x is|equal to) (half |twice )?(?:your devotion to ([a-z ]+)|the (?:number of|amount of) ([^.\n]+))/.exec(e);
  if (x) {
    const what = x[2] ? { by: `pips:${Object.keys(PIPS).filter((k) => x[2].includes(k)).map((k) => PIPS[k]).join('')}` } : /^life you gained this turn/.test(x[3]) ? { by: 'life' } : counted(x[3]);
    if (!what || what.by === 'pips:') return undefined;
    const share = (x[1] === 'half ' ? 0.5 : x[1] === 'twice ' ? 2 : 1) * (('share' in what && what.share) || 1);
    return { by: what.by, x: true, ...(share !== 1 ? { share } : {}) };
  }
  const each = /\bfor each ([^.,\n]+)/.exec(e);
  const what = each ? counted(each[1]) : undefined;
  return what && { ...what, x: false };
}

/** Welche Kreaturen Marken bekommen: „each Merfolk you control“, „each creature you control with flying“. */
function ranks(s: string): { whose?: string; each?: number } {
  s = s.replace(/, (?:where|then) .*/, '');
  const m = /^ (?:(?:other|attacking|nontoken|untapped|tapped) )*([^.]*?)(?: creatures?)? (?:token )?(?:you control|target player controls)([^.]*)/.exec(s);
  if (!m) return {};
  const named = (x: string) => x.split(/,? (?:and\/or|and|or) |, /).map((k) => singular(k.replace(/^(?:an?|each) /, '').trim())).join('|');
  const own = /^ that's (?:an? )?(\w+(?: or an? \w+)?)$/.exec(m[2]);
  if (own && !/modified|enchanted|equipped/.test(own[1])) return { whose: named(own[1]) };
  if (/flying|flash|haste|modified|enchanted|entered|colorless|power/.test(m[1] + m[2])) return { each: 0.5 };
  return !m[1] || /^(?:creature|permanent|commander|of those|such)$/.test(m[1]) ? {} : /^[a-z]+(?:(?:, (?:and |and\/or )?| and\/or | and | or )[a-z]+)*$/.test(m[1]) ? { whose: named(m[1]) } : {};
}

/** Wirkung eines Textes, samt Mengen wie „X is the number of Goblins you control“. */
function effect(e: string): Omit<Trigger, 'on' | 'of'> {
  // Ob du Monarch bleibst, weiß niemand: nur der sichere Teil zählt.
  e = e.replace(/\.? (?:then )?if you're the monarch,(?! instead)[^]*/, '');
  // Was ein Token erst beim Sterben tut, passiert nicht beim Erzeugen (Judith, Devils).
  e = e.replace(/"when this (?:token|creature) dies, [^"]*"/g, '""');
  const out = plain(e), much = scale(e);
  const grown = /create (?:a|an) 0\/0 [^."]*token with "this token gets \+1\/\+1 for each ([^."]+)/.exec(e) ?? /create (?:a|an) [^.]*token with (?:[\w ,]+ and )?"this token's power and toughness are each equal to the number of ([^."]+)/.exec(e);
  const size = grown ? counted(grown[1]) : undefined;
  if (size) return { ...out, bodies: 1, power: 1, tall: 1, ...size };
  if (!much) return out;
  const { x, ...by } = much;
  // Kindred Summons, Aurora Awakener: eine Karte je Kreatur, Farbe …
  if (out.peek && out.peek[0] === -1 && /until you (?:reveal|exile) x/.test(e)) return { ...out, ...by, peek: [-1, out.peek[1], out.peek[2], 1] };
  if (!x) return Object.keys(out).some((k) => ['hit', 'bodies', 'power', 'cards', 'coins', 'heal', 'flare'].includes(k)) ? { ...out, ...by } : out;
  const one: Omit<Trigger, 'on' | 'of'> = {};
  if (out.per && /\bx (?:damage|life)|damage (?:to [^.]*?)?equal to|loses? life equal to/.test(e)) { one.hit = out.hit! > out.per ? 3 : 1; one.per = 1; if (out.drain) one.drain = 1; }
  if (/create (?:an?|one) (?:tapped )?x\/x/.test(e)) { one.bodies = 1; one.power = 1; one.tall = 1; }
  else if (out.bodies && /create (?:x|a number of) /.test(e)) { one.bodies = 1; one.power = (out.power ?? 0) / out.bodies; }
  else if (out.power && /(?:x|a number of) \+1\/\+1 counters/.test(e)) one.power = 1;
  if (out.each && /put x \+1\/\+1 counters? on each/.test(e)) { one.each = 1; if (out.whose) one.whose = out.whose; }
  if (one.bodies && out.kin) one.kin = out.kin;
  if (one.bodies && out.rush) one.rush = 1;
  if (/\bdraws? (?:x cards|cards equal to)/.test(e)) one.cards = 1;
  if (/gains? (?:x life|life equal to)/.test(e)) one.heal = 1;
  if (out.flare && /get \+x/.test(e)) one.flare = 1;
  if (/create x [^.]*treasure|add x mana|add an amount of/.test(e)) one.coins = 1;
  if (out.rout && /mills? (?:x cards|cards equal to)/.test(e)) one.rout = [1, out.rout[1]];
  return Object.keys(one).length ? { ...one, ...by } : out;
}

function plain(e: string): Omit<Trigger, 'on' | 'of'> {
  const out: Omit<Trigger, 'on' | 'of'> = {};
  let m = /each opponent loses (\w+(?: much)?) life/.exec(e) ?? /(\w+(?: much)?) damage to each (?:opponent|player)/.exec(e);
  if (m && /loses/.test(m[0])) out.drain = 1;
  if (m) { out.per = Math.min(4, num(m[1])); out.hit = 3 * out.per; }
  else if ((m = /(?:target (?:opponent|player)|that player|they) loses? (\w+) life/.exec(e) ?? /(\w+) damage to (?:any target|target (?:opponent|player)|that player|that permanent or player|them)/.exec(e))) out.hit = out.per = Math.min(5, num(m[1]));
  else if (/each opponent loses life equal to|damage to each opponent equal to|deals that much damage to each opponent/.test(e)) { out.hit = 6; out.per = 2; }
  m = /create (a number of|that many|\w+) (?:tapped )?(?:and attacking )?(\d+|x)\/(?:\d+|x)/.exec(e);
  if (m) { out.bodies = Math.min(m[1] === 'ten' ? 10 : 4, num(m[1])); out.power = out.bodies * Math.min(6, m[2] === 'x' ? 2 : Number(m[2])); }
  if (m) { const kin = kinOf(e); if (kin) out.kin = kin; }
  if ((m = /\bbolster (\d)/.exec(e))) out.power = (out.power ?? 0) + Number(m[1]);
  if ((m = /create (an?|x|two) mutagen tokens?/.exec(e))) out.power = (out.power ?? 0) + (m[1] === 'x' ? 3 : num(m[1]));
  if ((m = /creatures(?: you control)? with flying get \+(\d)\/\+\d until end of turn/.exec(e))) out.flare = Number(m[1]) / 2;
  if (/choose target artifact card in your graveyard\. you may sacrifice an artifact\. if you do, return the chosen card to the battlefield/.test(e)) out.regain = 'Artifact';
  if ((m = /\bamass (?:\w+ )?(\d+|x)/.exec(e))) out.power = (out.power ?? 0) + (m[1] === 'x' ? 3 : Math.min(6, Number(m[1])));
  m = /put (a|an|one|two|three|x|that many) \+1\/\+1 counters? on (each|all)?([^.\n]*)/.exec(e);
  if (m) {
    if (/roll a d20\. when you do, put x/.test(e)) out.power = 20;
    const some = m[2] && /^ of (?:up to )?(two|three|four|x)\b/.exec(m[3]);
    if (out.power === 20) { /* Ancient Bronze Dragon */ }
    else if (some) out.power = (out.power ?? 0) + Math.min(4, num(m[1])) * (some[1] === 'x' ? 3 : num(some[1]));
    else if (!m[2] || /^ (?:other )?land creature/.test(m[3])) out.power = (out.power ?? 0) + Math.min(4, num(m[1]));
    else Object.assign(out, { each: Math.min(3, num(m[1])) }, ranks(m[3]));
  }
  if ((m = /(?<!land )creatures you control get \+(\d+|x)\/\+(?:\d+|x)([^.]*)/.exec(e))) {
    const n = m[1] === 'x' ? 2 : Math.min(4, Number(m[1]));
    if (/until end of turn/.test(m[2]) || /until end of turn, creatures/.test(e)) out.flare = n; else out.each = (out.each ?? 0) + n;
  }
  if (/(?:tapped and attacking|onto the battlefield attacking)|create [^."]*creature tokens?[^."]* with [^."]*\bhaste\b/.test(e)) out.rush = 1;
  if (/each player (?:discards|loses|sacrifices)[^]*discards?[^]*sacrifices [^]*creatures?[^]*sacrifices [^]*lands?/.test(e)) out.strip = 2.5;
  else if ((m = /each (?:opponent|other player|player) (?:discards|sacrifices) (\w+)/.exec(e))) out.strip = m[1] === 'their' ? 4 : Math.min(4, num(m[1]));
  else if (/(?:target (?:opponent|player)|that player|defending player|they) (?:discards|sacrifices) (?:a|two)/.test(e)) out.strip = 1 / 3;
  if ((m = /(each opponent|that player|they|target (?:opponent|player)) gets? (\w+) poison counters?/.exec(e))) out.venom = num(m[2]) * (/each/.test(m[1]) ? 3 : 1);
  if (/\bproliferate\b/.test(e)) out.proliferate = /proliferate twice/.test(e) ? 2 : 1;
  if (/you may put that card from a graveyard onto the battlefield under your control|put that card onto the battlefield under your control/.test(e)) out.spoils = 1;
  if ((m = /\bdraws? (a|an|one|two|three|four|five|six|seven|ten|x|that many) (?:additional )?cards?/.exec(e.replace(/if you have one or fewer cards in hand, draw \w+ cards\. otherwise, /, ''))) && !/opponent may draw|0 or less life|can't, you draw|that player discards [^.]*, then draws|would draw a card/.test(e) && (dumped(e) ? !/pay \{/.test(e) : !/discard|unless|pay \{/.test(e.replace(/\b(?:each|that|target) (?:player|opponent) discards? [^.,]*/g, '')))) out.cards = Math.min(m[1] === 'x' || m[1] === 'that many' ? 3 : 10, num(m[1]));
  if ((m = /exile the top (card|two|three|four|x) ?(?:cards )?of your library[^]*?you may (?:play|cast)/.exec(e))) out.cards = m[1] === 'card' ? 1 : Math.min(3, num(m[1]));
  const n = milled(e);
  if (n) out.mill = n;
  const back = raised(e);
  if (back) out.raise = back;
  if ((m = /search your library for (?:an?|up to one) ([^.]*?)cards?(?: with mana value (\d+) or less)?[^.]*?(?:put (?:it|that card|them)|, put it) onto the battlefield/.exec(e)) && !/land|plains|island|swamp|mountain|forest/.test(m[1])) {
    out.seek = [(m[1].match(/[a-z]+/g) ?? []).filter((x) => !/^(or|and|nonland|permanent|legendary)$/.test(x)).map(cap).join('|') || (/^legendary/.test(m[1]) ? 'Legendary' : ''), Number(m[2] ?? (/mana value less than [^.]*power/.test(m[0]) ? 4 : /plus the sacrificed creature's mana value/.test(m[0]) ? 5 : 99))];
  }
  const mills = /(each opponent|each player|target (?:opponent|player)|that player|defending player|they) mills? (half|\w+)/.exec(e);
  if (/mills? cards equal to your life total/.test(e)) out.rout = [40, /each/.test(e) ? 1 : 0];
  else if (/each opponent exiles cards from the top of their library until that player has exiled cards with total mana value/.test(e)) out.rout = [10, 1];
  else if (mills) out.rout = [mills[2] === 'half' ? -1 : mills[2] === 'cards' ? 4 : /that/.test(mills[2]) ? 3 : num(mills[2]), /each/.test(mills[1]) ? 1 : 0];
  if ((m = /search your library for (an?|up to (?:two|three)|two|three|x) [^.]*?(?:land|plains|island|swamp|mountain|forest)[^.]*?onto the battlefield/.exec(e))) out.lay = num(m[1].replace('up to ', ''));
  if ((m = /\bearthbend (\d+|x(?:, where x is the number of ([^.]*))?)/.exec(e))) {
    const many = m[2] ? counted(m[2]) : undefined;
    if (many) Object.assign(out, many);
    out.power = (out.power ?? 0) + (many ? 1 : Number(m[1]) || 3);
  }
  if (/\bmanifest(?: dread| the top)|\bcloak (?:a|the) /.test(e)) { out.bodies = (out.bodies ?? 0) + 1; out.power = (out.power ?? 0) + 2; }
  // Einen zweiten legendären Token gäbe es nur, wenn der erste weg ist.
  if (!/sacrifice/.test(e) && (m = /create [\w' ]+, a legendary (\d+)\/\d+ [^.]*?(\w+) (?:artifact )?creature token/.exec(e))) { out.bodies = 1; out.power = Number(m[1]); out.kin = `Legendary ${cap(m[2])}`; out.none = out.kin; }
  else if (/create an? tarmogoyf token/.test(e)) { out.bodies = 1; out.power = 4; }
  if ((m = /you get (an|two|three) experience counters?/.exec(e))) out.xp = num(m[1]);
  if (/the ring tempts you/.test(e)) out.tempt = 1;
  if ((m = /\b(?:it|this creature) gets \+(\d+|x)\/\+(?:\d+|x) until end of turn(?: for each (?:other )?([\w ]+?)(?=[.,]|$))?/.exec(e)) && !/target|another creature/.test(e)) {
    const many = m[2] ? counted(`${m[2].replace(/^attacking /, '').replace(/ you control$/, '')} you control`) : undefined;
    if (many) out.by ??= many.by;
    if (!m[2] || many) out.hulk = m[1] === 'x' ? 4 : Math.min(8, Number(m[1]));
  }
  if ((m = /search your library for (an?|up to (?:two|three)) (?:basic |\w+ )?land cards?, reveal (?:it|them|those cards), (?:then )?put (?:it|them|those cards) into your hand/.exec(e))) out.plow = num(m[1].replace('up to ', ''));
  if (/(?:they lose|that player loses) half their life/.test(e)) { out.hit = 12; out.per = 12; out.drain = 1; }
  if (/damage equal to that spell's mana value to (?:any target|target opponent)/.test(e)) { out.hit = 3; out.per = 3; }
  // Lohnt sich mit kleiner Hand: im Schnitt zwei Karten mehr.
  const refill = /you may discard your hand\. if you do, draw four cards/.test(e);
  if (refill) out.cards = 2;
  if (/venture into the dungeon/.test(e)) out.venture = /twice/.test(e) ? 2 : 1;
  if (/you take the initiative/.test(e)) { out.venture = 1; out.lead = 1; }
  if ((m = /(each player|each opponent|target player|that player|defending player|they) gets? (an?|two|three|four|five|that many) rad counters?/.exec(e))) out.rads = (m[2] === 'that many' ? 3 : num(m[2])) * (/each/.test(m[1]) ? 3 : 1);
  if ((m = /you may cast (?:up to (one|two) )?(?:an? |target )?(?:target )?(?:artifact, |creature, )?(?:instant|sorcery)[^.]* from your graveyard[^.]*/.exec(e)) && !/costs \{8\} more|flashback/.test(e)) {
    out.recite = [Number(/mana value (\d+) or less/.exec(m[0])?.[1] ?? (/creature's power/.test(m[0]) ? 3 : 99)), m[1] ? num(m[1]) : 1, ...(/without paying/.test(m[0]) ? [] as const : [1] as [1])];
  } else if (/exile target card that's an instant or sorcery from your graveyard\. for each card exiled this way, copy it/.test(e)) out.recite = [99, 1, 0, 4];
  else if (/exile an instant or sorcery card at random from your graveyard\. then copy each card exiled/.test(e)) out.recite = [99, 2];
  if (/you get that many additional upkeep steps/.test(e)) out.upkeep = 2;
  if (/\bcopy (?:it|that spell|this spell|all spells you control)\b(?! for each)/.test(e)) out.copy = 1;
  if ((m = /return (?:up to one )?target (?:nonlegendary )?(artifact|enchantment|artifact or enchantment) card[^.]* from your graveyard to the battlefield/.exec(e))) out.regain = m[1].split(' or ').map(cap).join('|');
  if (/^put a loyalty counter on (?!each|another|target|enchanted)[^.]*$/.test(e.trim().replace(/\.$/, ''))) out.loyal = 1;
  if (/that player's life total becomes 1\b/.test(e)) { out.hit = 30; out.per = 30; }
  if (/put a creature card from among them onto the battlefield under your control/.test(e)) { out.bodies = 1; out.power = 5; }
  if (/put any number of creature cards from your hand onto the battlefield/.test(e)) { out.put = []; out.all = 1; }
  else if (/cast a spell from your hand without paying its mana cost/.test(e)) out.put = [];
  const again = out.cards || /is in your graveyard/.test(e) ? undefined : readRecall(e);
  if (again) { out.recall = again[0]; out.cards = again[1]; }
  if ((m = /you may cast a spell with mana value (\d) or less from your hand without paying its mana cost/.exec(e))) out.gift = Number(m[1]);
  const keeps = dumped(e);
  if (keeps && !refill) out.toss = keeps;
  // „Each player discards a card. Then you draw …“ trifft auch die eigene Hand (Kefka).
  else if (out.cards && /\beach player discards a card/.test(e)) out.toss = 1;
  // Dragon Mage: Die alte Hand ist weg, es bleibt also weniger als sieben.
  else if (out.cards && /\beach player discards their hand, then draws/.test(e)) out.cards = Math.max(1, out.cards - 3);
  else if (/\bconnives?\b(?! x)/.test(e)) { out.cards = 1; out.toss = 1; out.power = 0.6; }
  if ((m = /returns? (an?|one|two|up to \w+|target|all) (?:target )?(?:basic )?land cards? from your graveyard to the battlefield/.exec(e))) out.soil = m[1] === 'all' ? 5 : num(m[1].replace('up to ', ''));
  if (/(?<!target )\b(?:\w+s|creature tokens) you control gain (?:[\w, ]+(?:,| and) )?double strike[\w, ]* until end of turn/.test(e)) out.dbl = 3;
  else if (/(?:target|chosen|another|each|those|that)\b[\w' ]* gains? [\w, ]*double strike[\w, ]* until end of turn|creatures you control with counters on them gain double strike/.test(e)) out.dbl = 2;
  else if (/double strike[\w, ]* until end of turn/.test(e)) out.dbl = 7;
  else if (!/second time this ability|if the result/.test(e) && (m = /double the number of (?:\+1\/\+1|each kind of) counters? on (this creature|it|each creature you control|[\w', ]+)/.exec(e))) out.dbl = m[1] === 'this creature' ? 4 : /^each|any number/.test(m[1]) ? 5 : 6;
  else if (/another target creature you control gains haste and gets \+x\/\+x until end of turn, where x is that creature's power/.test(e)) out.dbl = 2;
  else if ((m = /double (?:the power(?: and toughness)? of )?([\w',\- ]+?)(?:'s power(?: and toughness)?)? until end of turn/.exec(e))) out.dbl = /each creature you control/.test(m[1]) ? 3 : /target/.test(m[1]) ? 2 : 1;
  if ((m = /you (?:may )?gain (\w+|that much) life/.exec(e))) out.heal = Math.min(5, num(m[1]));
  else if (/you gain life equal to/.test(e)) out.heal = 3;
  if ((m = /create (?:[^.]*? or )?(\w+|that many) (?:tapped )?treasure tokens?/.exec(e))) { out.coins = Math.min(10, num(m[1])); out.gold = 1; }
  else if ((m = /^(?:you may )?add (?:(one|two|three) mana|((?:\{[wubrgc]\})+))/.exec(e))) out.coins = m[1] ? num(m[1]) : m[2].length / 3;
  if (!/food token or a treasure/.test(e) && (m = /create (?:[^.]*?(?:,|,? and|,? or) )?(\w+) (?:tapped )?food tokens?/.exec(e))) out.food = Math.min(5, num(m[1]));
  if ((m = /create (?:[^.]*?(?:,|,? and|,? or) )?(\w+) (?:tapped )?clue tokens?|\binvestigate(?:( twice)|(?= for each| x times)|)/.exec(e))) out.clue = m[1] ? Math.min(5, num(m[1])) : m[2] ? 2 : 1;
  if (/put that card into your hand/.test(e)) out.cards = 1;
  if (/each [\w ]*creature you control explores/.test(e)) out.explore = -1;
  else if (/\bexplores\b/.test(e)) out.explore = 1;
  const look = readLook(e);
  if (look) { out.peek = look; if (look[4] === 2) delete out.mill; if (look[4] === 1 || !/draw|\. you may (?:play|cast)|put (?:all|up to)[^.]*into your hand/.test(e)) delete out.cards; }
  // Breach the Multiverse: dazu je Gegner eine Kreatur aus dessen Graveyard.
  if (/for each player, choose a creature or planeswalker card in that player's graveyard\. put those cards onto the battlefield under your control/.test(e)) { out.peek = [10, 'Creature|Planeswalker', 99, 1, 2]; out.bodies = 1; out.power = 4; out.perRival = 1; }
  if (/target opponent mills \w+ cards\. put a land card from their graveyard onto the battlefield/.test(e)) out.lay = 1;
  const undead = /token that's a copy of (?:it|that card), except it's an? (\d+)\/\d+/.exec(e);
  if (undead) {
    out.bodies = 1; out.power = Number(undead[1]);
    if (/graveyard|^create a tapped token that's a copy of that card/.test(e) && !/exile that token/.test(e)) out.ghost = [/enchantment card/.test(e) ? 'Enchantment' : 'Creature', out.power];
  }
  if (/\bpopulate\b/.test(e)) out.dupe = ['Token', 0, 1, 1];
  else if ((m = /create (an?|x|two|three) (?:tapped )?(?:and attacking )?tokens?(?: tapped and attacking)? (?:that's|that are) (?:a )?cop(?:y|ies) of (?:up to one )?([^,."]*)([^]*)/.exec(e)) && !/opponent|\binstead\b|artifact token|creature card/.test(m[2]) && !/for each creature token you control/.test(e)) {
    const what = /token you control/.test(m[2]) ? 'Token' : /^(?:an)?(?:other )?target [\w ]*(?:creature|permanent|elemental|elf|villain)|^(?:that|equipped|enchanted) creature/.test(m[2]) ? 'Creature' : /^this creature/.test(m[2]) ? 'self' : null;
    const brief = /(?:sacrifice|exile) (?:it|that token|this token|them|those tokens|the tokens?)\b/.test(m[3]);
    if (what) out.dupe = [what, brief ? 1 : /\bhaste\b/.test(m[3]) || /attacking/.test(m[0].slice(0, 60)) ? 2 : 0, Math.min(3, num(m[1])), /(?:isn't|not) legendary/.test(m[3]) ? 1 : 0];
  }
  if ((m = /\bdiscover (\d+)/.exec(e))) out.find = Number(m[1]);
  if ((m = /put (?:an?|one) ([^.]*?)(?:creature |permanent )?card[^.]* from your hand onto the battlefield/.exec(e)) && /sacrifice (?:it|the creature|that creature) at the beginning of the next end step/.test(e)) out.brief = 1;
  if (m) out.put = (m[1].match(/[a-z]+/g) ?? []).filter((x) => !/^(or|and|creature|permanent)$/.test(x)).map(cap);
  return out;
}

/** Zauber, die mehr tun als auf der Karte steht: Cascade, Flashback, Storm, Myriad und enttappte Länder. */
/** Was X in den Kosten bewirkt. `n` ist, wie oft X in den Kosten steht, `min` das kleinste X, für das sich der Zauber lohnt. */
export function readX(text: string, cost: string, c: Partial<Card>, isCreature: boolean): Card['x'] {
  const n = cost.match(/\{X\}/g)?.length;
  if (!n) return undefined;
  const x: NonNullable<Card['x']> = { n, min: 0 }, half = (w?: string) => (w === 'twice ' ? 2 : w === 'half ' ? 0.5 : 1);
  let m = /enters with (twice )?(?:x|a number of) \+1\/\+1 counters/.exec(text) ?? /(?:^|\n)()ravenous|enters, put ()x \+1\/\+1 counters on it/.exec(text);
  if (isCreature && m) { x.power = half(m[1]); x.min = (c.power ?? 0) >= 1 ? 1 : Math.ceil(3 / x.power); }
  if ((m = /create (twice )?x (?:tapped )?(?:and attacking )?(\d+|x)\/(?:\d+|x)/.exec(text))) { x.bodies = half(m[1]); x.might = m[2] === 'x' ? -1 : Number(m[2]); x.min ||= Math.ceil(3 / x.bodies); }
  else if (/create (?:a|an) x\/x|create a 0\/0 [^.]*token\. put x \+1\/\+1 counters on it/.test(text)) { x.tall = 1; x.min ||= 3; }
  if ((m = /draws? (half )?x cards/.exec(text))) { x.cards = half(m[1]); x.min ||= 3; }
  if (/each player mills x cards\. for each creature card put into a graveyard this way, you create a tapped 2\/2/.test(text)) { x.bodies = 1; x.might = 2; x.min = 3; } // vier Decks, gut ein Viertel Kreaturen
  if (/target opponent exiles the top x cards of their library\. you may cast any number of spells with mana value x or less/.test(text)) { x.bodies = 0.3; x.might = 3; x.min = 4; }
  if (/(?:^|\n)exile the top x cards of your library\. until the end of your next turn, you may play those cards/.test(text)) { x.cards = 0.8; x.min = 4; }
  const burn = /five times x damage to each of up to x targets/.test(text) ? 15 : /each opponent loses two times x life/.test(text) ? 6
    : /\bx damage to each opponent|each opponent loses x life|repeat the following process x times|x damage to each of up to three targets/.test(text) ? 3
    : /\bx damage (?:to (?:any target|target (?:player|opponent)|each of them)|divided)|target (?:player|opponent) loses x life/.test(text) ? 1 : 0;
  if (burn) { x.burn = burn; x.min ||= burn > 6 ? 3 : 5; }
  if ((m = /search your library(?: and\/or graveyard)? for an? (?:\w+ )?(creature|artifact|enchantment|permanent) card with mana value x or less(?:,| and) put (?:it|that card) onto the battlefield/.exec(text))) { x.find = cap(m[1]); x.min ||= 2; }
  if (/reveal the top x cards of your library\. you may put any number of permanent cards/.test(text)) { x.wave = 1; x.min ||= 4; }
  if ((m = /return x target creature cards (?:with mana value (\d) or less )?from your graveyard to the battlefield/.exec(text))) { x.raise = Number(m[1] ?? 99); x.min ||= 2; }
  if ((m = /(each opponent|target (?:player|opponent)) mills x cards/.exec(text))) { x.mill = m[1][0] === 'e' ? 2 : 1; x.min ||= 5; }
  if (/enters with x charge counters[^]*add (?:one|x) mana[^.]* for each charge counter/.test(text) || /until you reveal x land cards/.test(text)) { x.ramp = 1; x.min ||= 1; }
  else if (c.ramp && /top x cards[^]*lands? cards?[^.]*onto the battlefield/.test(text)) { x.ramp = 0.4; x.min ||= 4; }
  if ((m = /if x is (\d+) or more, creatures you control get \+x\/\+x/.exec(text))) x.over = Number(m[1]);
  return x.min ? x : undefined;
}

export function readSpells(text: string, isSpell: boolean): Partial<Card> {
  const out: Partial<Card> = {};
  const own = /(?:^|\n)((?:[a-z ]+, )*cascade(?:, cascade)*) *(?=\n|$)/.exec(text);
  if (own) out.cascade = own[1].match(/cascade/g)!.length;
  const gives = /(?:^|\n)(?:(\w+) )?spells you cast( from your hand)?(?: with mana value (\d+) or greater)? have "?((?:cascade(?:, )?)+)/.exec(text);
  if (gives) out.grants = [gives[1] === 'colorless' ? gives[1] : cap(gives[1] ?? ''), Number(gives[3] ?? 0), gives[4].match(/cascade/g)!.length, gives[2] ? 'hand' : ''];
  else if (/the first spell you cast each turn has cascade/.test(text)) out.grants = ['', 0, 1, 'first'];
  const back = /(?:^|\n)flashback(?: |\u2014)((?:\{[\dwubrgc]\})+)/.exec(text);
  if (back && isSpell) out.flashback = price(back[1]);
  if (isSpell && /(?:^|\n)storm *(?=\n|$)/.test(text)) out.storm = 1;
  if (/creatures you control have myriad/.test(text)) out.myriad = 2;
  else if (!isSpell && /(?:^|\n|, )myriad *(?=\n|$|,)/.test(text)) out.myriad = 1;
  const rest = isSpell ? text : /(?:^|\n)when [^,\n]* enters[^,\n]*, ([^\n]*)/.exec(text)?.[1] ?? '';
  const up = /untap (all|(?:up to )?(\w+)) (?:target )?lands(?: you control)?/.exec(rest);
  if (up) out.rewind = up[1] === 'all' ? 99 : num(up[2]);
  return out;
}

/** Fähigkeiten eines Planeswalkers. Embleme und andere letzte Fähigkeiten, die `effect` nicht kennt, bleiben leer. */
export function readWalk(text: string, loyalty: number): Card['walk'] {
  const list: [number, Omit<Trigger, 'on' | 'of'>][] = [];
  for (const line of text.split('\n')) {
    // Tezzeret the Seeker: meist für ein Artefakt bis Manawert 3.
    const find = /^[\u2212-]x: search your library for an? ([a-z]+) card with mana value x or less, put it onto the battlefield/.exec(line);
    if (find) list.push([-Math.min(3, loyalty), { seek: [cap(find[1]), 3] }]);
    const m = /^([+\u2212-]?)(\d+): (.*)$/.exec(line);
    if (!m) continue;
    const e = /emblem/.test(m[3]) ? {} : effect(m[3]);
    if (!e.cards && /(?:put|return) (?:it|that card|one of (?:them|those cards)|(?:an?|one|up to one|target|up to one target) [^.]*card[^.]*) (?:in)?to your hand/.test(m[3])) e.cards = 1;
    if (/^untap up to two target artifacts/.test(m[3])) e.coins = 2;
    if (/^untap target artifact\b/.test(m[3])) { e.coins = 1; delete e.power; }
    const get = /^search your library for an? (?:([a-z]+) )?card(?: with mana value (\d+) or less)?,[^.]* (?:into your hand|on top)/.exec(m[3]);
    if (get && !/^(?:land|basic|plains|island|swamp|mountain|forest)$/.test(get[1] ?? '')) { e.fetch = [cap(get[1] ?? ''), Number(get[2] ?? 99)]; delete e.cards; }
    const many = /\bdraw (four|five|six|seven|ten) cards/.exec(m[3]), back = /then put (a|two) cards? from your hand on(?: the)? top/.exec(m[3]);
    if (many) e.cards = num(many[1]);
    if (back && e.cards) e.cards = Math.max(0.5, e.cards - num(back[1]));
    const lands = /untap (?:up to )?(\w+) (?:target )?lands/.exec(m[3]);
    if (lands) e.coins = Math.min(4, num(lands[1]));
    list.push([m[1] && m[1] !== '+' ? -Number(m[2]) : Number(m[2]), e]);
  }
  return list.some(([, e]) => Object.keys(e).length) ? [Number.isFinite(loyalty) ? loyalty : 3, list] : undefined;
}

/** Wird stärker, je mehr Gegner am Tisch sitzen. */
export const scales = (c: Card): boolean => Boolean(c.blink || c.loot || c.rout?.[1] || (c.x?.burn ?? 0) > 1 || (c.burn && c.burn[0] > c.burn[1]) ||
  c.trig?.some((t) => t.rivals || t.perRival || t.loot || t.spoils || t.rout?.[1] || (t.venom ?? 0) >= 3 || (t.hit ?? 0) > (t.per ?? 1)));

/** Gratis-Zauber aus den Bibliotheken aller Spieler, z. B. Etali. Oben liegt zu gut 60 % kein Land. */
function loot(e: string): [number, 0 | 1] | undefined {
  if (/exile a card at random from each opponent's graveyard[^]*without paying/.test(e)) return [0.62, 0];
  const m = /each (player|opponent)(?:'s library| exiles)/.exec(e);
  if (!m || !/you may cast (?:any number of|those|them|spells)[^.]*without paying/.test(e)) return undefined;
  return [/until they exile a nonland/.test(e) ? 1 : 0.62, m[1] === 'player' ? 1 : 0];
}

const strongest = (e: Omit<Trigger, 'on' | 'of'>) => (e.hit ?? 0) * 2 + (e.cards ?? 0) * 5 + (e.bodies ?? 0) * 2 + (e.power ?? 0) * 2 + (e.each ?? 0) * 5 + (e.regain ? 8 : 0);

/** Was ein Tutor sicher findet: [Typen, höchster, kleinster Manawert]. Bei Bedingungen, die hier niemand liest, nichts. */
export function readHunt(text: string, isSpell: boolean): Card['hunt'] {
  // Eldritch Evolution und Neoform: meist stirbt dafür eine kleine Kreatur.
  text = text.replace(/mana value (?:x or less, where x is (\d) plus|equal to (\d) plus) the sacrificed creature's mana value\. put/, (_, a, b) => `mana value ${Number(a ?? b) + 3} or less, put`).replace(/mana value equal to (\d) plus the sacrificed creature's mana value, put/, (_, a) => `mana value ${Number(a) + 3} or less, put`);
  const m = /search your library for (?:an?|up to \w+) (?:([a-z' ,]*?) )?cards?( with (?:converted )?mana (?:value|cost) (\d+)( or less| or greater)?)?(?=[,. ]*(?:reveal|put|and put|and\/or|,|then|and reveal|that))/.exec(text);
  if (!m) return undefined;
  const kinds = (m[1] ?? '').split(/,? or |, /).filter(Boolean).map((w) => w.trim().split(' '));
  const known = /^(artifact|creature|enchantment|instant|sorcery|planeswalker|legendary|equipment|aura|land|basic|permanent|nonland|historic)$/;
  // Natural Order: die Farbe steht als ~G im Muster und wird an den Mana-Symbolen geprüft.
  for (const g of kinds) for (let i = 0; i < g.length; i++) if (PIPS[g[i]]) g[i] = `~${PIPS[g[i]]}`;
  if (kinds.some((g) => g.some((w) => /^(colorless|multicolored|nonlegendary|noncreature)$/.test(w)))) return undefined;
  // „a Goblin card“ nennt einen Kreaturentyp, mehrere unbekannte Wörter sind etwas anderes.
  if (kinds.some((g) => g.filter((w) => !known.test(w) && w[0] !== '~').length > 1)) return undefined;
  const mv = m[3] ? Number(m[3]) : 99, less = m[4] === ' or less', more = m[4] === ' or greater';
  return [kinds.map((g) => g.filter((w) => w !== 'permanent' && w !== 'nonland').map(cap).join('+')).filter(Boolean).join('|'), m[3] && !more ? mv : 99, m[3] && !less ? mv : 0, isSpell || /when [^,\n]* enters, [^\n]*search your library/.test(text) ? 1 : 0, ...(/^[^\n.]*(?:reveal (?:it|that card)[^.]*?)?,? (?:and )?put (?:it|that card) onto the battlefield/.test(text.slice(m.index + m[0].length)) ? [1] as [1] : [] as [])];
}

/**
 * Wie ein liegendes Permanent Karten zieht, wenn es das nicht jeden Zug von selbst tut.
 * `sinks`: gegen Mana oder Opfer, `once`: einmal beim Ausspielen. Nichts, wenn ein Auslöser oder eine Dauerwirkung zieht.
 */
export function readEarned(text: string): { sinks: NonNullable<Card['sinks']>; once: number } | null {
  const many = (w: string) => (/^(?:x|that|cards)/.test(w) ? 3 : num(w) || 1);
  const sinks: NonNullable<Card['sinks']> = [];
  let once = 0, found = false;
  for (const raw of text.replace(/"[^"]*"/g, '').split('\n')) {
    const line = raw.replace(/^[^:,{.]{2,30} — /, '');
    const whens = /^(?:whenever|at the beginning)/.test(line) ? line.slice(line.indexOf(',') + 1) : line;
    if (/^whenever [^,]*an opponent controls attack/.test(line) && /that player draws/.test(line)) continue;
    const draws = /draws? (?:half )?(an?|one|two|three|four|five|six|seven|x|that many|cards equal)\b(?: additional)?(?: cards?)?|(?:(?:into|to) your hand|you may (?:play|cast) (?:that|those|it|them|the|cards|one|any))/.exec(whens);
    if (!draws) continue;
    const act = /^([^:.]*(?:\{|sacrifice|discard|pay|remove|tap )[^:.]*): (.*)/.exec(line);
    if (act) {
      found = true;
      const [, paid, does] = act, n = /draws? (an?|one|two|three|four|five|six|seven|x|that many|cards equal)\b/.exec(does);
      // Nur, was Mana, Tappen oder eine Kreatur kostet. Anderes, etwa Marken, bleibt ungezählt.
      const finds = !n && /look at the top (?:three|four|five|six|seven|x) cards|exile the top card of your library[^.]*\. (?:until [^.]*, )?you may|until you reveal an? [^.]*card\. put that card into your hand|return (?:target|a) [^.]*card from your graveyard to your hand/.test(does);
      const land = /sacrifice a land/.test(paid) && n && many(n[1]) > 1;
      // Magus of the Wheel und Memory Jar: einmal, und die Hand geht dabei weg.
      if (n && /^exhaust/.test(raw)) { once += many(n[1]); continue; }
      if (n && /sacrifice (?:this|~)/.test(paid) && !/\}: add /.test(text)) { once += /discards? (?:their|your) hand|exiles all cards from their hand/.test(does) ? 3 : many(n[1]); continue; }
      if (!(n || finds) || /loyalty|exile|return|reveal/.test(paid) || /activate only if|target opponent|opponent draws|attacking/.test(does)) continue;
      const eats = /sacrifice (?:a|an|another|two|three)[^,:]*\bcreatures?\b/.test(paid);
      if (/sacrifice/.test(paid) && !eats && !land) continue;
      const toss = /discard (an?|one|two|three)/.exec(does)?.[1];
      const back = (/discard (?:a|another)/.test(paid) ? 1 : 0) + (toss ? num(toss) || 1 : 0);
      sinks.push([price(paid.replace(/\{[tqe]\}/g, '')), /\{t\}|\{q\}/.test(paid) || /only once each turn/.test(does) || (!/\{[\dwubrgcx]/.test(paid) && !/pay \d+ life/.test(paid)) ? 1 : 0, { cards: land ? many(n[1]) - 1 : n && !/\{e\}/.test(paid) ? many(n[1]) : 1, ...(eats ? { sac: 1 as const } : {}), ...(back ? { toss: back } : {}) }]);
    } else if (/^when [^,]*(?:enters|cast this spell|dies|leaves)/.test(line) && !/whenever|at the beginning/.test(line)) {
      found = true;
      const n = /draws? (?:half )?(an?|one|two|three|four|five|six|seven|x|that many|cards equal)\b/.exec(line);
      if (/^when [^,]*(?:enters|cast this spell)/.test(line) && !/opponent draws/.test(line)) once += !n || /discard any number of cards, then draw that many/.test(line) ? 1 : many(n[1]);
    } else return null;
  }
  return found ? { sinks, once } : null;
}

/** Aktivierte Suchen ohne Bedingung, die jeden Zug gehen. */
export function readProbe(text: string): Card['probe'] {
  // Arcum Dagsson: ein Artefakt-Token für ein beliebiges Artefakt.
  if (/\{t\}: target artifact creature's controller sacrifices it\. that player may search their library for a noncreature artifact card, put it onto the battlefield/.test(text)) return [0, 1, 4, 1, 'Artifact+!Creature', 99];
  const key = /((?:\{\d\})?), \{t\}, sacrifice this artifact: search your library for an artifact card with a mana ability\b[^.]*into your hand/.exec(text);
  if (key) return [price(key[1]), 1, 3, 0, 'Artifact+$', 99];
  for (const m of text.matchAll(/(?:^|\n)(?:[^—\n:"]* — )?([^:\n"]*): search your library for an? (?:([a-z' ,]*?) )?card(?: with mana value (x|\d+) or less)?,? (?:reveal (?:it|that card), )?(?:and )?put (?:it|that card) (onto the battlefield|into your hand)([^\n]*)/g)) {
    if (/activate only if|gains control|exile it|return it|onto the battlefield with|attach/.test(m[5])) continue;
    const rest = m[1].replace(/\{[^}]+\}/g, '').split(',').map((x) => x.trim()).filter(Boolean);
    const feed = rest.some((x) => /^sacrifice (?:a|another) creature$/.test(x));
    const drop = rest.includes('discard a creature card');
    if (!rest.every((x) => /^(?:discard a creature card|sacrifice (?:a|another) creature|pay \d life|remove a \w+ counter from (?:this \w+|[a-z ]+))$/.test(x))) continue;
    const kinds = (m[2] ?? '').split(/,? or |, /).filter(Boolean).map((g) => g.trim().split(' ').filter((w) => !/^(?:permanent|nonland)$/.test(w)).map(cap).join('+'));
    if (kinds.some((g) => /Land|Basic|White|Blue|Black|Red|Green|Multicolored/.test(g) || g.split('+').length > 2)) continue;
    const tap = /\{t\}/.test(m[1]), cost = price(m[1].replace(/\{t\}/g, ''));
    return [cost, tap ? 1 : 0, feed ? 1 : drop ? 2 : 0, m[4] === 'onto the battlefield' ? 1 : 0, kinds.filter(Boolean).join('|'), m[3] === 'x' ? -1 : m[3] ? Number(m[3]) : 99];
  }
  return undefined;
}

/** Kosten wie „{2}{W}“ als Zahl. */
export const price = (x: string) => [...x.matchAll(/\{([^}]+)\}/g)].reduce((s, m) => s + (Number(m[1]) || (/^[0X]$/i.test(m[1]) ? 0 : 1)), 0);

/** Ausrüstung, Auren, Pump-Zauber und Kreaturen, die davon leben. */
function readGear(text: string, own: string, isSpell: boolean): Partial<Card> {
  const out: Partial<Card> = {};
  const held = /(?:equipped|enchanted) (?:creature|permanent)(?:'s controller)? ?/;
  if (!isSpell && held.test(text)) {
    const gear: NonNullable<Card['gear']> = { up: 0 };
    for (const m of text.matchAll(/(?:equipped|enchanted) (?:creature|permanent) (?:gets|has [^.\n]*? and gets) (?:an additional )?\+(\d+|x)\/\+(?:\d+|x)([^.\n]*)/g)) {
      const each = /for each ([^.,\n]*)/.exec(m[2])?.[1];
      if (!each) { if (!/as long as|if /.test(m[2])) gear.up += m[1] === 'x' ? 3 : Number(m[1]); continue; }
      const kinds = [...each.matchAll(/\b(artifact|enchantment|aura|equipment|land|creature|plains|island|swamp|mountain|forest)s?\b/g)].map((k) => cap(k[1]));
      if (kinds.length && /you control|attached|on the battlefield/.test(each) && !gear.per) { gear.up = Number(m[1]) || 1; gear.per = kinds.join('|'); }
      else gear.up += 3 * (Number(m[1]) || 1);
    }
    const base = /(?:equipped|enchanted) creature (?:is|has|becomes)[^.\n]*base power and toughness (\d+)\//.exec(text);
    if (base) gear.up += Math.max(0, Number(base[1]) - 2);
    if (/(?:equipped|enchanted) creature [^.\n]*(?<!as long as [^.\n]*)double strike/.test(text)) gear.twice = /untap it\. after this phase, there is an additional combat/.test(text) ? 2 : 1;
    if (/(?:equipped|enchanted) creature [^.\n]*\bhaste\b/.test(text)) gear.haste = 1;
    if (/(?:equipped|enchanted) creature [^.\n]*\binfect\b/.test(text)) gear.infect = 1;
    const costs = [...text.matchAll(/(?:^|\n)equip(?: (?:legendary creature|commander))? ((?:\{[^}]+\})+)/g)].map((m) => price(m[1]));
    if (/(?:^|\n)equip\b/.test(text)) gear.equip = costs.length ? Math.min(...costs) : 1;
    if (/(?:^|\n)when [^,\n]*enters[^,\n]*, (?:you may )?attach (?:it|this|that)/.test(text)) gear.auto = 1;
    const feeds = /"?sacrifice a creature: (?:this|enchanted|equipped) creature gets \+(\d+)\//.exec(text);
    if (feeds) gear.feeds = Number(feeds[1]);
    if (/(?:equipped|enchanted) creature [^.\n]*\blifelink\b/.test(text)) gear.link = 1;
    if (/(?:equipped|enchanted) creature [^.\n]*\b(?:hexproof|shroud|indestructible|ward|protection from)\b/.test(text)) gear.guard = 1;
    if (/(?:equipped|enchanted) creature [^.\n]*\bmyriad\b/.test(text)) gear.myriad = 1;
    if (gear.up || gear.twice || gear.haste || gear.infect || gear.feeds || gear.myriad) out.gear = gear;
  }
  if (/equipment (?:you control )?enters[^.\n]*,[^.\n]*attach|attach any number of (?:auras and )?equipment|equipment you control have equip \{0\}|pay \{0\} rather than pay[^.\n]*equip/.test(text)) out.arms = 1;
  if (/aura you control enters[^\n]*search your library for an aura card/.test(text)) out.weaves = 1;
  const armed = /gets \+(\d+)\/\+\d+ for each (aura and equipment|equipment and aura|aura|equipment) (?:attached to (?:it|him|her)|you control)/.exec(text);
  if (armed && !held.test(text)) out.armed = [Number(armed[1]), armed[2].split(' and ').map(cap).join('|')];
  const exalted = (text.match(/(?:^|\n|, )exalted\b/g) ?? []).length + (/attacks alone, put a \+1\/\+1 counter on it/.test(text) ? 1 : /attacks alone, it gets \+x\/\+x/.test(text) ? 4 : 0) + Number(/creature you control attacks alone, (?:it|that creature) gets \+(\d+)\//.exec(text)?.[1] ?? 0);
  const lone = /creature you control attacks (?:a player )?alone, (?:it gains double strike|untap it|if it's the first combat|double its power)|attacks alone, double its power|samurai or warrior you control attacks alone, untap it|if no other creatures are attacking that player, [^\n]*(?:\n[^\n]*)?double strike/.test(text) ? 1 : 0;
  if (!isSpell && (exalted || lone)) out.alone = [exalted, lone];
  if (isSpell && /(?<!damage to )(?<!destroy )(?<!exile )(?<!tap )(?<!return )target creature(?: you control)? (?:gets \+|gains? (?!.*can't)|gets or gains|becomes \w+ and gains)|target creature can't block this turn\.\ndraw a card|until end of turn, target creature|double target creature's power|put [^.\n]*\+1\/\+1 counters? on target creature/.test(text) && !/gain control/.test(text)) out.aims = /target creature[^.\n]*(?:\.[^.\n]*(?:it|creature))?[^.\n]*\bhaste\b/.test(text) ? 2 : 1;
  if (!isSpell && /spell[^.\n]* targets only[^\n]*cop(?:y|ies) (?:that|the) spell for each other (?:creature|golem)/.test(text)) out.fan = 1;
  if (!isSpell && /cast an instant or sorcery spell that targets a creature you control, exile that card[^\n]*return it to your hand/.test(text)) out.refund = 1;
  if (!isSpell) {
    // Nur eigene Fähigkeiten, keine Aufzählung in einem Satz.
    const words = text.split('\n').filter((l) => !/\.$|[:"]/.test(l)).join('\n');
    if (/(?:^|\n|, )haste\b/.test(words)) out.swift = 1;
    if (/(?:^|\n|, )double strike\b/.test(words)) out.double = 1;
    if (/(?:^|\n|, )infect\b/.test(text)) out.infect = 1;
    if (/(?:^|\n|, )lifelink\b/.test(words)) out.link = 1;
    const fire = new RegExp(`(?:^|\\n)((?:\\{[\\dwubrg]\\})+): (?:this creature|${own.replace(/[^\w' ]/g, '.')}[^.\\n]*?) gets \\+(\\d+)/\\+\\d+ until end of turn`).exec(text);
    if (fire && Number(fire[2])) out.fire = [price(fire[1]), Number(fire[2])];
    return out;
  }
  const up = /target creature(?: you control)? (?:gains [^.\n]*? and )?gets \+(\d+|x)\/\+(?:\d+|x)[^.\n]*until end of turn/.exec(text) ?? /until end of turn, target creature(?: you control)? (?:gets \+(\d+|x)\/|becomes [^.\n]*?base power and toughness (\d+)\/)/.exec(text);
  const twofold = /double (?:the power of target creature|target creature's power)|\+x\/\+[x0][^.\n]*where x is (?:its|that creature's) power/.test(text);
  const strikes = /target creature[^.\n]*(?:gains?|and) [^.\n]*double strike/.test(text);
  if (up || twofold || strikes) out.bolster = [twofold ? -1 : up ? (up[2] ? Math.max(1, Number(up[2]) - 2) : up[1] === 'x' ? 3 : Number(up[1])) : 0, strikes ? 1 : 0, /rather than pay this spell's mana cost/.test(text) ? 0 : -1];
  return out;
}

/** Regeln für das ganze Team: Schaden nach Widerstandskraft, Token-Kopien, Rabatte nach Board. */
function readTeamRules(text: string, isSpell: boolean): Partial<Card> {
  const out: Partial<Card> = {};
  const line = (re: RegExp) => re.exec(text);
  const free = line(/for each \{([wubrg])\} in a cost, you may pay 2 life rather than pay that mana/);
  if (free) out.prism = [free[1].toUpperCase(), 0];
  else if (line(/spells of the chosen type you cast cost \{w\}\{u\}\{b\}\{r\}\{g\} less to cast/)) out.prism = ['WUBRG', 1];
  if (line(/you may pay \{w\}\{u\}\{b\}\{r\}\{g\} rather than pay the mana cost for spells you cast/)) out.flat = 5;
  if (!isSpell) {
    const free = line(/(?<!")\b(?:you|any player) may cast (\w+ )?spells (from your hand )?(?:with mana value (\d+) or less )?without paying (?:their|its) mana costs?/) ?? line(/you may pay \{0\} rather than pay the mana cost for (\w+ )?(?:creature )?spells you cast/);
    if (free && (free[1] || free[2])) out.gratis = [cap((free[1] ?? '').trim()), Number(free[3] ?? 99)];
    if (line(/\{x\}(?:, \{t\})?: [^.\n]*creatures you control have base power and toughness x\/x/)) out.even = 1;
    if (line(/enters with a [\w ]*counter on it for each creature you control of the chosen type[^]*get \+1\/\+1 for each/)) out.banner = 1;
  }
  const plague = isSpell && line(/creatures you control (?:get \+(\d)\/\+\d and )?gain [^.]*\binfect\b/);
  if (plague) { out.plague = 1; out.overrun = Number(plague[1] ?? 0); }
  if (isSpell && line(/put all creature cards from all graveyards onto the battlefield under your control/)) out.now = { bodies: 4, power: 12 };
  if (line(/(?:^|\n|, )changeling\b|(?:^|\n)this creature is every creature type/)) out.shifter = 1;
  if (line(/if you would gain life, you gain twice that much life instead/)) out.lush = 2;
  else if (line(/if you would gain life, you gain that much life plus 1 instead/)) out.lush = 1;
  const extra = isSpell && !/\bgift\b|you lose the game|if this spell|if you win|gets more votes|any player may|this one if /.test(text) ? line(/(?:^|[\n.,] ?)(?:then )?(?:target player |you )?takes? (an|two|three) extra turns? after this one/) : null;
  if (extra) out.encore = num(extra[1]);
  if (line(/reveal the top card of your library and put that card into your hand\. you lose life equal to its mana value\. you may repeat/)) out.bleed = 'reveal';
  else if (line(/target player draws cards equal to half the number of cards in their library/)) out.bleed = 'half';
  else if (line(/(?:^|\n)pay 7 life: draw seven cards/)) out.bleed = 'seven';
  else if (line(/(?:^|\n)pay 1 life: (?:draw a card|exile the top card of your library face down)|you may pay any amount of life\. if you do, draw that many cards/)) out.bleed = 'fill';
  const ninja = line(/(?:^|\n)(?:commander )?ninjutsu ((?:\{[^}]+\})+)/), ninjas = line(/each creature card in your hand has ninjutsu ((?:\{[^}]+\})+)/);
  if (ninja) out.ninja = price(ninja[1]);
  if (ninjas) out.ninjas = price(ninjas[1]);
  const wakes = line(/untap (?:all|each) ([\w ]*?)(?: you control)? during each other player's untap step/);
  if (wakes) out.wakes = /permanent/.test(wakes[1]) ? 'all' : /artifact/.test(wakes[1]) ? 'Artifact' : /creature/.test(wakes[1]) ? 'Creature' : undefined;
  else if (line(/at the beginning of your end step, untap all lands you control/)) out.wakes = 'Land';
  if (!out.wakes) delete out.wakes;
  if (line(/(?:^|\n)you may cast (?:noncreature |creature )?spells as though they had flash/)) out.flash = 2;
  else if (line(/(?:^|\n|, )flash(?:$|\n|,)/)) out.flash = 1;
  if (!isSpell) {
    if (line(/(?:^|\n|, )defender\b/)) out.wall = 1;
    const stiff = line(/it gets \+x\/\+x until end of turn, where x is the difference between its power and toughness/) ?? line(/(?:^|\n|turn, )each creature(?: you control)?( with defender)?(?: with toughness greater than its power)? assigns combat damage equal to its toughness/);
    if (stiff) out.stiff = stiff[1] ? 2 : 1;
    if (line(/(?:^|\n|and )(?:creatures you control )?can attack as though (?:it|they) didn't have defender/)) out.march = 1;
    const copy = line(/whenever (?:another|an?|one or more(?: other)?) (nontoken )?(\w+)(?: creatures?| permanents?)?(?: you control)? (?:of the chosen type )?enters?[^,\n]*, (?:if [^,\n]*, )?(?:you may pay ((?:\{[^}]+\})+)\. if you do, )?create a (?:tapped )?token that's a copy of (?:it|that \w+)([^\n]*)/);
    if (copy && !/once each turn|opponent/.test(copy[0])) out.mirror = [/chosen type/.test(copy[0]) ? 'tribe' : /creature/.test(copy[2]) ? '' : cap(copy[2]), copy[3] ? price(copy[3]) : 0, /(?:exile|sacrifice) (?:it|that token|them)[^.]* at/.test(copy[4]) ? 1 : 0];
    else if (line(/whenever you cast a spell of the chosen type, copy (?:that spell|it)/)) out.mirror = ['tribe', 0, 0];
    if (line(/as long as this card is in your graveyard and you control an? \w+, creatures you control have haste/)) out.haunts = 1;
    if (line(/\+1\/\+[01] (?:until end of turn )?for each other (?:attacking )?creature (?:on the battlefield )?that shares (?:a|at least one) creature type with it/)) out.horde = 1;
    if (line(/if (?:an opponent|a player|one or more cards|an? \w+) would mill[^.\n]*, (?:they|that player) mills? twice that many/)) out.routs = 1;
    if (line(/would lose life during your turn, they lose twice that much/) || line(/each opponent loses life equal to the life they lost this turn/)) out.amp = [2, 1];
  } else if (line(/for each token you control, create a token that's a copy/)) out.harvest = 1;
  const heap = line(/this spell costs \{x\} less to cast, where x is the (total|greatest) mana value (?:of|among) ([\w ]+?) you control/);
  const less = line(/this spell costs \{x\} less to cast, where x is the (total power|greatest power|greatest toughness|total mana value)/);
  const each = line(/(?:^|\n)(?:this spell costs \{1\} less to cast for each|affinity for) ([^.\n(]+)/);
  if (heap) out.lighter = `${heap[1] === 'total' ? 'sum' : 'top'}:${/historic/.test(heap[2]) ? 'historic' : /noncreature artifact/.test(heap[2]) ? 'rocks' : singular(heap[2].replace('noncreature ', ''))}`;
  else if (line(/this spell costs \{x\} less to cast, where x is the greatest number of artifacts an opponent controls/)) out.lighter = 'loot';
  else if (line(/this spell costs \{1\} less to cast for each attacking creature/)) out.lighter = 'swing';
  else if (line(/(?:^|\n)undaunted\b/)) out.lighter = 'rivals';
  else if (line(/this spell costs \{2\} less to cast for each basic land type among lands you control/)) out.lighter = 'domain';
  else if (line(/if your life total is less than your starting life total, this spell costs \{x\} less to cast/)) out.lighter = 'hurt';
  else if (line(/this spell costs \{1\} less to cast for each card type among cards in your graveyard/)) out.lighter = 'types';
  else if (less && !/mana value/.test(less[1])) out.lighter = less[1] === 'total power' ? 'power' : 'strong';
  else if (each && !/opponent|graveyard|target|attacking|life|hand/.test(each[1])) { const what = each[1].replace(/ (?:you control|on the battlefield).*/, '').trim(), k = kind(what) ?? (/^[a-z]+s?$/.test(what) && !/^(?:historic|permanent|color|planeswalker)/.test(what) ? singular(what) : undefined); if (k) out.lighter = k; }
  else if (each && /^(?:creature|permanent|historic) cards? in your graveyard/.test(each[1])) out.lighter = 'grave';
  else if (each && /^(?:instant|sorcery)[^.]* in your graveyard/.test(each[1])) out.lighter = 'spells';
  else if ((each && /^cards? in your graveyard/.test(each[1])) || line(/(?:^|\n|, )delve\b/)) out.lighter = 'mine';
  else if (line(/(?:^|\n|, )convoke\b/)) out.lighter = 'convoke';
  else if (line(/(?:^|\n|, )improvise\b/)) out.lighter = 'improvise';
  const cut = out.lighter ? undefined : readCut(text);
  if (cut) out.cut = cut;
  if (/copy target instant or sorcery spell(?: you control)?(?:\.|, except| with mana value 4 or less)/.test(text) && (isSpell || /when [^.\n]* enters,(?: if you cast it,)? copy target instant or sorcery/.test(text))) out.forks = 1;
  return out;
}

/** „This spell costs {3} less to cast if …“. Was nur vom Gegner abhängt, gilt als erfüllt. */
function readCut(text: string): Card['cut'] {
  const m = /this spell costs \{(\d)\} less to cast (?:if|as long as) ([^.\n]+)/.exec(text) ?? /if (there are ten or more creature cards total in all graveyards), this spell costs \{(\d)\} less/.exec(text);
  if (!m) return undefined;
  const [n, when] = /^\d$/.test(m[1]) ? [Number(m[1]), m[2]] : [Number(m[2]), m[1]];
  let x: RegExpExecArray | null;
  if (/ten or more creature cards/.test(when)) return [n, [25, 'graves']];
  if ((x = /you control a creature with power (\d) or greater|creature you control with power (\d) or greater/.exec(when))) return [n, [Number(x[1] ?? x[2]), 'best']];
  if (/you gained life this turn/.test(when)) return [n, [1, 'life']];
  if ((x = /drawn (\w+) or more cards this turn/.exec(when))) return [n, [num(x[1]), 'draws']];
  if ((x = /(\w+) or more instant (?:and\/or|or) sorcery cards in your graveyard/.exec(when))) return [n, [num(x[1]), 'spells']];
  if (/you control a creature with flying/.test(when)) return [n, [2, 'Creature']];
  if ((x = /you control (three|two|four|five) or more (artifacts|creatures|enchantments|lands)/.exec(when))) return [n, [num(x[1]), singular(x[2])]];
  if ((x = /(?:you control|targets) an? (?!creature|permanent|nonland|legendary|tapped|artifact|spell|multi)([a-z]+)(?: you control)?$/.exec(when))) return [n, [1, singular(x[1])]];
  return /^(?:an opponent controls|it targets a (?:legendary|tapped) creature|an opponent has|there are ten or more nonland permanents)/.test(when) ? [n] : undefined;
}

/** Zusätzliche Länder, Länder aus Graveyard oder Bibliothek, Token je Land. */
function readLands(text: string, isSpell: boolean): Partial<Card> {
  const out: Partial<Card> = {};
  const more = (isSpell ? /you may play (?:up to )?(an|two|three) additional lands? this turn/ : /(?:you|each player) may play (an|two|three) additional lands? on each of (?:your|their) turns/).exec(text);
  if (more) out.acres = num(more[1]);
  if (!isSpell && /you may play (?:lands|a land)\b[^.\n]* from your graveyard/.test(text)) out.regrow = 1;
  if (!isSpell && /you may play lands[^.\n]* from the top of your library/.test(text)) out.tops = 1;
  const enters = isSpell ? text : /when [^,\n]* enters[^,\n]*, ([^\n]*)/.exec(text)?.[1] ?? '';
  const each = /create a (\d+)\/\d+ [^.\n]*?creature tokens?(?: with [^.\n]*?)? for each (land|creature|artifact|enchantment|plains|island|swamp|mountain|forest) you control/.exec(enters)
    ?? /create x (?:tapped )?(\d+)\/\d+ [^.\n]*?tokens?[^.\n]*?where x is the number of (land|creature|artifact|enchantment|plains|island|swamp|mountain|forest)s? you control/.exec(enters);
  if (each) out.sprout = [cap(each[2]), Number(each[1])];
  return out;
}

/** „… triggers an additional time“, z. B. Isshin, Teysa Karlov, Harmonic Prodigy. */
function readEcho(text: string): Partial<Card> {
  const m = /\bif ([^.\n]*?)(?: causes a triggered ability| triggers,)[^.\n]*triggers an additional time/.exec(text);
  if (!m || /while you control|equipped creature|don't own|face-down/.test(m[0])) return {};
  const c = m[1];
  if (/triggered ability of/.test(c)) {
    if (/chosen type/.test(c)) return { echo: ['any', 'tribe'] };
    if (/power 2 or less/.test(c)) return { echo: ['any', 'small'] };
    const kinds = [...c.replace(/.*triggered ability of/, '').matchAll(/\b(?:an?|another) (\w+)/g)].map((x) => cap(x[1])).filter((x) => !/^(Creature|Permanent|Colorless)$/.test(x));
    return kinds.length ? { echo: ['any', kinds.join('|')] } : {};
  }
  const on = /attacking/.test(c) ? 'war' : /dying/.test(c) ? 'dies' : /casting|copying/.test(c) ? 'cast' : /combat damage/.test(c) ? 'hit' : /gaining life/.test(c) ? 'gain' : /\blands?\b[^.]*entering/.test(c) ? 'land' : '';
  return on ? { echo: [on, ''] } : {};
}

/** Liest auslösende Fähigkeiten und Dauerwirkungen für das ganze Team aus dem Regeltext. */
/** Kreaturen, deren Stärke mit dem Board wächst: fester Teil, Art und Bonus je Stück. */
export function readStar(text: string): { base?: number; star: [string, number] } | undefined {
  let m = /(?:^|\n)([^\n".]*?)'s power(?: and toughness)? (?:is|are) (?:each )?equal to (?:(\w+) plus )?(twice )?(?:the number of ([^."\n]+)|your devotion to ([a-z ]+))/.exec(text);
  if (m && !/token|create|enchanted|equipped|target|until/.test(m[1])) {
    const what = m[5] ? scale(`equal to your devotion to ${m[5]}`) : counted(m[4]);
    return what && { base: m[2] ? num(m[2]) : 0, star: [what.by, (m[3] ? 2 : 1) * (what.share ?? 1)] };
  }
  m = /(?:^|\n)(?:this creature|(?!equipped|enchanted|target|each|other)[\w',\- ]+) gets \+(\d)\/\+\d for each ([^.\n"]+)/.exec(text);
  const what = m && !/until/.test(m[2]) ? counted(m[2]) : undefined;
  return what && { star: [what.by, Number(m![1]) * (what.share ?? 1)] };
}

/** „Choose one —“ an einer Fähigkeit: Es zählt der Punkt, der am meisten bringt. */
const modal = (text: string) => text.replace(/((?:^|\n)(?:[iv]+(?:, )?)+ — |(?:^|\n|— )when(?:ever)? [^\n]*?, |(?:^|\n|— )at the beginning of [^\n]*?, )choose ((?:one|two|three|up to|any number)[^\n]*)\u2014((?:\n• [^\n]*)+)/g, (all, head: string, how: string, list: string) => {
  const rate = (e: Omit<Trigger, 'on' | 'of'>) => (e.hit ?? 0) + (e.power ?? 0) * 2 + (e.bodies ?? 0) + (e.each ?? 0) * 7 + (e.cards ?? 0) * 4 + (e.coins ?? 0) * 3 + (e.raise || e.seek ? 8 : 0) + Object.keys(e).length * 0.1;
  const sorted = list.split('\n• ').slice(1).map((x) => x.replace(/^[^.\u2014]{2,40} \u2014 /, '')).map((x) => ({ x, n: rate(effect(x)) })).sort((a, b) => b.n - a.n);
  if (!sorted[0].n) return all;
  if (/or more|or both|any number/.test(how)) return head + sorted.map((o) => o.x).join(' ');
  if (/^two/.test(how)) return head + sorted.slice(0, 2).map((o) => o.x).join(' ');
  // Jeder Punkt nur einmal im Zug (Galadriel): erst der beste, dann die anderen, geschrieben wie bei Omnath.
  if (/hasn't been chosen this turn/.test(how) && sorted.length === 3) return head + sorted.map((o, i) => (i ? `if it's the ${i === 1 ? 'second' : 'third'} time this ability has resolved this turn, ` : '') + o.x).join(' ');
  return head + sorted[0].x;
});

/** Das letzte Wort, das eine Kartenart nennt. */
const kind = (s: string) => s.replace(/historic permanent/, 'artifact').split(' ').map(singular).filter((k) => /^(Artifact|Enchantment|Creature|Land|Aura|Equipment|Token|Food|Clue|Treasure|Plains|Island|Swamp|Mountain|Forest)$/.test(k)).pop();

/** Die Wenn-Bedingung am Anfang einer Wirkung. `null` heißt: trifft ohne Zutun fast nie zu. */
function limit(text: string): Pick<Trigger, 'min' | 'none'> | null {
  let m: RegExpExecArray | null;
  if ((m = /^if you(?:'ve)? gained (?:(\w+) or more )?life this turn/.exec(text))) return { min: [m[1] ? num(m[1]) : 1, 'life'] };
  if (/^if your life total is/.test(text)) return null;
  if ((m = /^if you(?:'ve| have) drawn (\w+) or more cards this turn/.exec(text))) return { min: [num(m[1]), 'draws'] };
  if ((m = /^if creatures you control have total power (\d+) or greater/.exec(text))) return { min: [Number(m[1]), 'force'] };
  if (/^if you have a full party/.test(text)) return { min: [6, 'Creature'] };
  if (/^if you control an artifact with mana value 4 or greater/.test(text)) return { min: [2, 'Artifact'] };
  if (/^if you have the city's blessing/.test(text)) return { min: [10, 'all'] };
  if (/^if (?:there are )?seven or more cards (?:are )?in your graveyard/.test(text)) return { min: [7, 'mine'] };
  if (/^if you control (?:your|a) commander/.test(text)) return { min: [1, 'boss'] };
  if ((m = /^if an opponent has (\w+) or more poison counters/.exec(text))) return { min: [num(m[1]), 'poison'] };
  if ((m = /^if you control no (\w+?)s?\b(?: with (decayed))?/.exec(text)) && m[1] !== 'untapped') return { none: m[2] ? 'Zombie' : cap(m[1]) };
  if (/^if [^.]*(?:permanents you don't own|(?:thirty|twenty) or more (?!artifacts|creatures|lands))/.test(text)) return null;
  if ((m = /^if you control (?:at least )?(\w+)(?: or more)? ([\w ]+?)(?:,|$)/.exec(text)) && !/different|counters|power|name|other/.test(m[2])) {
    const k = kind(m[2]) ?? (/^(towns|gates|caves|deserts)$/.test(m[2]) ? singular(m[2]) : undefined), n = num(m[1]);
    if (k && n > 1) return { min: [n, k] };
    if (n > 1 && /^[a-z]+s$/.test(m[2]) && !/^(?:permanents|colors|types)$/.test(m[2])) return { min: [n, singular(m[2])] };
  }
  return {};
}

/** Teilt eine Wirkung in Sätze, wenn jeder nach etwas anderem zählt oder der letzte eine eigene Bedingung hat. */
function halve(s: string): { text: string; more: Pick<Trigger, 'min' | 'none'> | null }[] | undefined {
  const then = /^(.*?)\. then (if [^,]*, )(.*)$/.exec(s);
  if (then) {
    const more = limit(then[2] + then[3]);
    return more && !Object.keys(more).length ? undefined : [{ text: then[1], more: {} }, { text: then[3], more }];
  }
  const parts = s.split(/(?<=\.) /);
  if (parts.length !== 2 || /\b(?:that|those|it|this way|instead|if|when|they)\b/.test(parts[1])) return undefined;
  const [a, b] = parts.map((p) => scale(p)?.by);
  return a !== b && parts.every((p) => Object.keys(effect(p)).length) ? parts.map((p) => ({ text: p, more: {} })) : undefined;
}

const CHAPTER = /^((?:[iv]+(?:, )?)+) — (?:[^.\u2014]{2,30} — )?(.*)$/;
/** Kapitel einer Saga. Urza's Saga baut Constructs und holt am Ende ein billiges Artefakt. */
function readSaga(text: string): Card['saga'] {
  const out: NonNullable<Card['saga']> = [];
  for (const line of text.split('\n')) {
    const m = CHAPTER.exec(line);
    if (!m) continue;
    const e = /this saga gains "\{2\}, \{t\}: create a 0\/0/.test(m[2]) ? { bodies: 1, power: 1, tall: 1 as const, by: 'Artifact', fee: 3 }
      : /search your library for an artifact card with mana cost \{0\} or \{1\}/.test(m[2]) ? { seek: ['Artifact', 1] as [string, number] }
      : /this saga gains "|creatures? can't|when you next/.test(m[2]) ? {} : effect(m[2].replace(/^whenever [^,]*, .*/, '').replace(/,? (?:and|with) "[^"]*\bdies\b[^"]*"/g, ''));
    // Aus dem Graveyard oder von oben auf die Hand.
    if (!e.cards && !e.peek && !/discard/.test(m[2]) && /(?:into|to) your hand/.test(m[2])) (e as { cards?: number }).cards = /up to two/.test(m[2]) ? 2 : 1;
    for (const k of m[1].split(', ')) out[['i', 'ii', 'iii', 'iv', 'v', 'vi'].indexOf(k)] = Object.keys(e).length ? e : null;
  }
  return out.length ? out : undefined;
}

export function readTeam(given: string, name: string, isSpell: boolean): Partial<Card> {
  const whole = modal(given).replace(/then if there are three or more landmark counters on it, [^\n]*create three treasure tokens/, 'create a treasure token').replace(/draw a card for each card type among cards discarded this way/g, 'draw two cards').replace(/whenever a player plays a land, that player (?:may )?draws? a card/, 'whenever a land you control enters, draw a card').replace(/(?:if|as long as) [^,.\n]* is in the command zone or on the battlefield, /g, '');
  const out: Partial<Card> = {};
  const saga = readSaga(whole);
  if (saga) out.saga = saga;
  const text = saga ? whole.split('\n').filter((l) => !CHAPTER.test(l)).join('\n') : whole;
  const own = name.toLowerCase().split(' // ')[0].split(',')[0];
  const trig: Trigger[] = [];
  if (!isSpell) for (const line of text.split('\n')) {
    const m = /(?:^|— |\. )(?:whenever|at the beginning of) ([^,]+(?:, (?!you |search |create |draw |put |each |target |it |its |that |this |return |exile |choose |gain |if |look |reveal |destroy |tap |untap |up to |goad |scry |discard )(?:[^,]+, or [^,]+|[^,]*? or [^,]+))?), (.*)$/.exec(line);
    if (!m) continue;
    // Einzelne Angreifer: siehe alone. Meist greift das ganze Team an.
    if (/attacks (?:[^,]* )?alone$/.test(m[1]) || /^if no other creatures are attacking that player/.test(m[2])) {
      const e = effect(m[2]);
      for (const k of ['dbl', 'hulk', 'power', 'each', 'flare', 'phase'] as const) delete e[k];
      if (Object.keys(e).length) trig.push({ on: 'turn', of: '', war: 1, ...e });
      continue;
    }
    // Wer sich in Combats oder Marken verzählt, zählt zu viel: erst der sichere Teil, dann jeder Satz mit eigener Menge.
    m[2] = m[2].replace(/ if you draw \w+ or more cards this way, [^.]*\./, '');
    const size = /\bwith power (\d+) or (less|greater)/.exec(m[1]);
    const when = condition(size ? m[1].replace(/ (?:you control )?with power \d+ or (?:less|greater)( you control)?/, ' you control') : m[1], own);
    if (size && when && (when.on === 'etb' || when.on === 'attacker')) when[size[2] === 'less' ? 'weak' : 'strong'] = Number(size[1]);
    const toll = /^(?:draw a card, then )?you may pay ((?:\{\d\}|\{[wubrgc]\})+)\. (?:if|when) you do, /.exec(m[2]);
    if (toll) m[2] = m[2].slice(toll[0].length);
    if (when && /^(?:toss|leave|mark)$/.test(when.on)) m[2] = m[2].replace(/\bthat many\b/g, when.on === 'mark' ? 'two' : 'one').replace(/\bthat much damage\b/g, '1 damage').replace(/ for each card discarded this way/, '');
    const meal = /^you may sacrifice (?:a|another) (?:creature|[a-z]+ you control)\. (?:if|when) you do, /.exec(m[2]);
    if (meal) m[2] = m[2].slice(meal[0].length);
    m[2] = m[2].replace(/put a number of \+1\/\+1 counters on ([^.]*?) equal to (the number of [^.]*)/, 'put x +1/+1 counters on $1, where x is $2');
    const newly = when?.on === 'turn' && !when.war && /^if (another |an? )(?:nontoken )?([a-z]+)(?: creature)? entered (?:the battlefield )?under your control this turn, /.exec(m[2]);
    if (newly) { Object.assign(when!, { on: 'etb', of: /creature|permanent/.test(newly[2]) ? '' : cap(newly[2]), ...(newly[1] === 'another ' ? { other: 1 } : {}) }); m[2] = m[2].slice(newly[0].length).replace(/\. then if .*$/, '.'); }
    const halves = when && !when.rivals && !/^if /.test(m[2]) ? halve(m[2]) : undefined;
    if (halves) { for (const { text: part, more } of halves) { const e = effect(part); if (Object.keys(e).length && more) trig.push({ ...when!, ...e, ...more }); } continue; }
    const what = effect(m[2].replace(/^(?:if this artifact is untapped, )?that creature's controller creates/, 'create'));
    if (when && /^(?:toss|leave)$/.test(when.on)) {
      if (/one or more/.test(m[1]) && !/\b(?:one|1 damage)\b/.test(m[2])) what.batch = 1;
      // „Gets +2/+0 until end of turn“ gilt für eine Kreatur, nur in diesem Zug.
      const brief = /gets \+(\d)\/\+\d until end of turn/.exec(m[2]);
      if (brief) { what.hit = Number(brief[1]); what.per = what.hit; what.drain = 1; }
    }
    if (newly && Object.keys(what).length) what.once = 1;
    if (/^if it enlisted/.test(m[2])) when!.on = 'turn';
    if (/choose a second player to draw/.test(m[2])) { delete what.power; delete what.cards; }
    if (/each opponent may discard/.test(m[2])) delete what.toss;
    if (/difference between its power and toughness/.test(m[2])) delete what.hulk;
    if (when?.on === 'milled' && /each of up to x/.test(m[2])) { what.each = 1; delete what.power; }
    if (when?.on === 'mark') { delete what.power; delete what.each; }
    if (what.copy && when) {
      if (/you cast /.test(m[1])) {
        if (/your (?:first|second)/.test(m[1])) { when.on = 'cast'; what.once = 1; if (/second/.test(m[1])) what.min = [2, 'storm']; }
        // Azula kopiert nur im Kampf, das schaffen Instants.
        if (/ while [^,]* is attacking/.test(m[1])) when.of = 'Instant';
        if (/chosen type/.test(m[1])) delete what.copy; // siehe mirror
        else if (/flip|coin/.test(m[2])) what.copy = 0.5;
      } else if (when.on !== 'aim') delete what.copy;
    }
    if (/additional combat phase/.test(m[2]) && when && !/\{e\}/.test(m[2]) && !/ dies?$/.test(m[1])) {
      if (/only land creatures/.test(m[2])) what.hulk = 4;
      else if (/untap (?:it|him|her|that creature|target creature|one or two target attacking creatures)\b/.test(m[2])) { if (!/equipped/.test(m[1])) what.hulk = -1; }
      else what.phase = 1;
      if (/four or more card types/.test(m[2])) what.min = [8, 'mine'];
      if (/vehicle crewed/.test(m[1])) what.min = [1, 'Vehicle'];
      if (size && when.on === 'turn') what.min = [Number(size[1]), 'best'];
      const total = /total power (\d+) or greater/.exec(m[1]);
      if (total) what.min = [Number(total[1]), 'force'];
    }
    if (/remove (?:two|three|four|five) [\w ]*counters from[^.]*\. (?:when|if) you do/.test(m[2])) for (const k of ['each', 'power', 'bodies', 'cards'] as const) if (what[k]) what[k]! *= 0.5;
    if (when && /^if a (?:permanent (?:you controlled )?left the battlefield|creature died)(?: under your control)? this turn/.test(m[2]) && Object.keys(what).length) { when.on = 'dies'; what.once = 1; }
    if (when?.on === 'turn' && /creatures you control that entered this turn deal/.test(m[1])) { when.on = 'etb'; what.once = 1; if (!/haste/.test(m[1])) what.fee = 2; }
    if (meal && Object.keys(what).length) what.sac = 1;
    if (when?.on === 'etb' && /one or more/.test(m[1]) && !/that many|that much|for each/.test(m[2])) what.batch = 1;
    if (when?.on === 'etb' && /damage equal to (?:its|that creature's) power to (?:any|target|each)/.test(m[2])) { delete what.hit; delete what.per; what.might = 1; }
    if (toll && Object.keys(what).length) what.fee = price(toll[1]);
    const many = /if you control (?:at least )?(\w+) (?:or more )?(?:other )?(lands with different names|plains|islands|swamps|mountains|forests)\b/.exec(m[2]);
    if (many && !/instead/.test(m[2])) what.min = [num(many[1]) + (/other |different/.test(many[0]) ? 1 : 0), /lands/.test(many[2]) && !/is/.test(many[2].slice(0, 2)) ? 'Land' : singular(many[2])];
    const lim = when && !what.min && (!when.rivals || /^if you control no /.test(m[2])) && /^if /.test(m[2]) && !/instead/.test(m[2]) ? limit(m[2]) : {};
    if (lim === null) continue;
    if (Object.keys(what).length) Object.assign(what, lim);
    const late = what.bodies && /if you control (\w+) or more lands with different names, create a (\d+)\/\d+[^.]*instead/.exec(m[2]);
    if (late) what.late = [num(late[1]) + 1, Number(late[2])];
    // Kosten im Effekt machen ihn unzuverlässig.
    const free = loot(m[2]);
    if (free) what.loot = free;
    if (when?.on === 'dies' && /creature card is put into a graveyard/.test(line)) what.churn = 1;
    if (when && !when.rivals && ['cast', 'etb', 'token', 'attacker'].includes(when.on)) {
      const cond = `${m[1]} ${/^(?:then )?(if [^,]*),/.exec(m[2])?.[1] ?? ''}`;
      if (/spell you don't own/.test(cond)) when.src = 'away';
      else if (/(?:cast|enters?|entered)[^,]* from exile/.test(cond)) when.src = 'exile';
      else if (/(?:cast|enters?|entered)[^,]* from (?:a|your) graveyard/.test(cond)) when.src = 'grave';
      else if (/other than your hand/.test(cond)) when.src = 'away';
      else if (/none of them were cast|wasn't cast|weren't cast/.test(cond)) when.src = 'put';
      const heavy = when.on === 'cast' && /with (?:mana value|power) (\d+)/.exec(m[1]);
      if (heavy) when.heavy = Number(heavy[1]);
      if (/mana from a treasure was spent/.test(cond)) when.min = [1, 'Treasure'];
    }
    if (when && !when.rivals && /with \{x\} in its mana cost/.test(m[1])) {
      when.on = 'cast'; when.of = '{X}';
      if (/your first spell/.test(m[1])) what.once = 1;
      if (/create a 0\/0 [^.]*token, then put x \+1\/\+1 counters on it/.test(m[2])) Object.assign(what, { bodies: 1, power: 1, tall: 1, by: 'x' });
      else if (/put x \+1\/\+1 counters on/.test(m[2])) Object.assign(what, { power: 1, by: 'x' });
    }
    // „Whenever a Dragon you control attacks, it gains double strike“: jeder Dragon einmal (Atarka).
    const each = /^double the power of each (\w+) you control/.exec(m[2]);
    if (each && when?.on === 'turn' && what.dbl === 1) { when.of = cap(each[1]); what.dbl = 8; }
    if (when?.on === 'attacker' && (what.dbl === 1 || what.dbl === 7)) what.dbl = 8;
    // Kopien der eintretenden Kreatur macht schon `mirror`, von sterbenden bleibt nur ein kleiner Rest.
    if (when && /^eminence/.test(line)) when.zone = 1;
    if (what.dupe && (/dies/.test(m[1]) || (when?.on === 'etb' && /copy of that creature/.test(m[2])) || when?.rivals)) { delete what.dupe; if (Object.keys(what).join() === 'fee') delete what.fee; }
    const charge = when && /creatures? you control attacks?$/.test(m[1]) && /^(?:it|they) gets? \+(\d)\/\+\d until end of turn(?! for each)/.exec(m[2]);
    if (charge) { trig.push({ on: 'turn', of: '', war: 1, flare: Number(charge[1]) }); continue; }
    if (/for each opponent(?! who)/.test(m[2]) && (what.bodies || what.power || what.cards)) what.perRival = 1;
    if (when?.on === 'gain' && /loses? that much life|deals? that much damage/.test(m[2])) { delete what.hit; delete what.per; what.might = 1; what.drain = 1; }
    if (/if you control six or more lands, create a token that's a copy of this creature instead/.test(m[2])) what.splits = 1;
    // Omnath, Locus of Creation und Co.: jedes Mal im Zug etwas anderes.
    if (when && /time this ability has resolved this turn/.test(m[2]) && /third time/.test(m[2])) {
      const parts = m[2].split(/if (?:it's|this is) the (?:second|third) time[^,.]*, /).map(effect);
      if (parts.length === 3) { trig.push({ ...when, steps: parts }); continue; }
    }
    if (when && when.on !== 'turn' && /(?:triggers|do this) only once each turn/.test(line)) what.once = 1;
    // Nur bei einer Kartenart: etwa jede dritte abgeworfene Karte passt.
    if (when?.on === 'strip' && /discards an? (?:creature|land|noncreature)/.test(m[1])) { for (const k of ['bodies', 'power', 'cards', 'coins'] as const) if (what[k]) what[k]! *= 0.4; }
    const lost = shed(m[1]);
    if (lost && Object.keys(what).length && !/^(you may )?(pay|sacrifice)|unless|if it was attacking/.test(m[2])) {
      if (/only once each turn/.test(line)) what.once = 1;
      const late = /(?:^|\n)\d+\+ \| (?![^]*\n\d+\+ \|)/.exec(text);
      trig.push({ on: 'sac', of: lost.of, ...(late && text.indexOf(line) > late.index ? { min: [7, 'turn'] as [number, string] } : {}), ...what });
      if (lost.dies && when?.on !== 'dies') trig.push({ on: 'dies', of: '', ...what });
      if (!when || !/^(?:dies|strip|token)$/.test(when.on)) continue;
    }
    // Meist zahlt ein Teil der Gegner die Steuer.
    if (when?.rivals && /that player may pay \{\d\}\. if (?:the player|that player|they) do(?:es)?n't, you create a treasure/.test(m[2])) { trig.push({ on: 'turn', of: '', rivals: 1.5, coins: 1 }); continue; }
    // Tataru Taru: Außerhalb ihres eigenen Zugs ziehen Gegner nur ab und zu.
    if (/an opponent draws a card, if it isn't that player's turn/.test(m[1] + ', ' + m[2]) && what.coins) { trig.push({ on: 'turn', of: '', rivals: 0.5, coins: what.coins, gold: 1 }); continue; }
    // Rhystic Study und Co.: Je teurer der Ausweg, desto seltener zahlt jemand.
    const tax = when?.rivals && /\bdraw a card unless that player pays \{(\w)\}/.exec(m[2]);
    if (tax) { trig.push({ ...when!, rivals: when!.rivals! * (/[1x]/.test(tax[1]) ? 0.5 : 0.8), cards: 1 }); continue; }
    if (when?.rivals) {
      if (/that player loses 5 life unless they discard/.test(m[2])) { trig.push({ ...when, hit: 2, per: 2, strip: 1 / 6 }); continue; }
      if (/\bif\b|chosen name/.test(m[1]) || /unless|where x|\bif (?!you control)/.test(what.peek ? '' : m[2])) continue;
      if (what.hit) trig.push({ ...when, hit: what.per, per: what.per });
      else if (/damage equal to that spell's mana value/.test(m[2])) trig.push({ ...when, hit: 3, per: 3 });
      else if (/^that player (?:discards|sacrifices)/.test(m[2]) && what.strip) trig.push({ ...when, strip: what.strip });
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
    if (when && !newly && /^each end step$/.test(m[1]) && Object.keys(what).length && !/\bif\b|\bx\b|this turn|you may pay|sacrifice/.test(m[2])) trig.push({ on: 'turn', of: '', rivals: 3, ...what });
    if (when?.fight && /combat damage/.test(m[1]) && /that (?:many|much)/.test(m[2])) what.many = 1;
    if (when?.fight && /(?:^|\n|, )haste\b|\bhas haste/.test(text)) delete when.fight;
    if (when?.on === 'etb' && Object.keys(what).length && /triggers only once each turn/.test(line)) what.once = 1;
    if (when && Object.keys(what).length && !/^(you may )?(pay|sacrifice)/.test(m[2])) trig.push({ ...when, ...what });
  }
  if (/enchanted player's first upkeep each turn, that player gets an additional upkeep step/.test(text)) trig.push({ on: 'turn', of: '', upkeep: 1 });
  // Nach ein paar Runden hat Bloodchief Ascension drei Marken.
  if (/quest counter[^]*whenever a card is put into an opponent's graveyard from anywhere, [^\n]*that player loses? 2 life/.test(text)) trig.push({ on: 'turn', of: '', rivals: 3, hit: 2, per: 2, min: [4, 'turn'] });
  if (/(?:^|\n|, )battle cry\b/.test(text)) trig.push({ on: 'turn', of: '', war: 1, fight: 1, flare: 1 });
  const mob = /(?:^|\n|, )mobilize (\d)/.exec(text);
  if (mob) trig.push({ on: 'turn', of: '', war: 1, fight: 1, per: Number(mob[1]), hit: Number(mob[1]), drain: 1 });
  const annihilator = /(?:^|\n|, )annihilator (\d)/.exec(text);
  if (annihilator) trig.push({ on: 'turn', of: '', war: 1, fight: 1, strip: Number(annihilator[1]) / 3 });
  // Tippen für Token, Schaden oder Karten, z. B. Krenko.
  const tap = isSpell ? null : /(?:^|\n)\{t\}: ((?![^\n]*exiled with)[^\n]*)/.exec(text);
  const tapped = tap ? effect(tap[1]) : {};
  if (tapped.coins && /^(?:choose|add)/.test(tap![1])) delete tapped.coins;
  if (tap && /put an? (\w+) counter on [^.]*, then draw a card for each \1 counter/.test(text)) tapped.climb = 1;
  if (tap && (tapped.mill || tapped.hit || tapped.bodies || tapped.cards || tapped.coins || tapped.strip || tapped.venom || tapped.proliferate || tapped.rout || tapped.dupe || tapped.raise)) trig.push({ on: 'turn', of: '', tap: 1, ...tapped });
  // Tippen und eine Kreatur opfern, z. B. Marrow-Gnawer.
  const feast = isSpell ? null : /(?:^|\n)((?:\{[\dwubrgp/]+\})*)(?:, )?\{t\}, sacrifice (?:a|another|two) (?!land|artifact|treasure|food|clue|token|blood|desert|permanent|enchantment|forest|swamp)(?:nontoken )?[a-z]+(?: you control[^:\n]*)?: (?!add )([^\n]*)/.exec(text);
  if (feast && !/activate only (?:if|during|once)/.test(feast[2])) {
    const e = effect(feast[2]);
    delete e.heal;
    if (Object.keys(e).length) { if (feast[1]) (out.sinks ??= []).push([price(feast[1]), 1, { ...e, sac: 1 }]); else trig.push({ on: 'turn', of: '', tap: 1, sac: 1, ...e }); }
  }
  // Fähigkeiten für Mana, z. B. Maskwood Nexus oder Kinnan. Andere Kosten machen sie unzuverlässig.
  if (!isSpell) for (const m of text.replace(/"[^"]*"/g, '').matchAll(/(?:^|\n)((?:\{[\dwubrgc](?:\/[wubrgp])?\})+)(?:, pay \d+ life)?(, \{t\})?(, discard a card)?: ([^\n]*)/g)) {
    if (/opponent gains control|level \d|activate only if|exiled with/.test(m[4]) || (/target creature|this creature/.test(m[4]) && /until end of turn/.test(m[4]) && !/copy/.test(m[4]))) continue;
    const e = effect(m[4]);
    delete e.flare; delete e.heal;
    if (/^add|^(?:choose|each player adds)/.test(m[4])) delete e.coins;
    if (m[3] && !e.dupe) continue;
    if (Object.keys(e).some((k) => !/^(per|drain|by|share|gold|kin|power)$/.test(k)) || (e.power && !/target/.test(m[4]))) (out.sinks ??= []).push([price(m[1]), m[2] || /only once each turn/.test(m[4]) ? 1 : 0, e]);
  }
  const spend = /(?:^|\n)sacrifice (\w+) treasures: search your library for an? ([^.]*?) card, put (?:that card|it) onto the battlefield/.exec(text);
  if (spend) out.spend = [num(spend[1]), spend[2].split(/ or /).map(cap).join('|')];
  const miracle = /each (\w+) card in your hand has miracle\. its miracle cost is equal to its mana cost reduced by \{(\d)\}/.exec(text);
  if (miracle) out.sale = [cap(miracle[1]), Number(miracle[2]), 0, 0.6];
  else if (/the first instant or sorcery spell you cast each turn costs \{u\} +less to cast for each/.test(text)) out.sale = ['Instant|Sorcery', 1, 1, 1];
  // Einmaliger Schaden: ganzer Zauber oder Eintrittsfähigkeit.
  const once = isSpell ? text : /when (?:this [\w ]+|[^,.]*) enters[^,]*, ([^\n]*)/.exec(text)?.[1];
  const x = isSpell && /\bx damage to each opponent|each opponent loses x life|repeat the following process x times/.test(text) ? 3
    : isSpell && /\bx damage to (?:any target|target (?:player|opponent))|target (?:player|opponent) loses x life/.test(text) ? 1 : 0;
  // Menge nach dem Board: ersetzt die pauschalen Werte beim Ausspielen.
  const now = once ? effect(once.split('\n').find((l) => scale(l)) ?? '') : {};
  if (now.by && (now.hit || now.cards || now.heal || now.coins || now.power && !now.bodies)) out.now = now;
  else if (once) {
    const life = /(?:you|target player) gains? (\d+) life/.exec(once.replace(/"[^"]*"/g, '')), twice = /double (?:target player's|your) life total/.test(once);
    if (life || twice) out.now = { heal: twice ? 30 : Number(life![1]) };
  }
  if (once && milled(once)) out.mill = milled(once);
  // Eigene Karten abwerfen, auch als Zusatzkosten. Ein Wheel tauscht die ganze Hand.
  const wheel = isSpell && /(?:^|\n|, |\. |: )(?:each player|you and [^.]*?) (?:each )?(?:may )?(?:discards? their hands?|shuffles? (?:their hand and graveyard|[^.]*hand[^.]*) into (?:their|your) librar(?:y|ies)),?(?: and|,? then) draws? (\w+) cards|(each player discards their hand, then draws cards equal to)/.exec(text);
  if (wheel) out.wheel = wheel[2] ? 5 : num(wheel[1]);
  else {
    const cost = /as an additional cost to cast this spell, ([^\n]*?)\./.exec(text)?.[1] ?? '';
    const n = dumped(`${cost}.`) || (once ? dumped(once.split('\n').filter((l) => !/^(?:flashback|cycling|escape|madness|jump-start|retrace)/.test(l)).join('\n')) : 0);
    if (n) out.toss = n;
  }
  if (once && raised(once)) out.raise = raised(once);
  const burnt = /losing unspent mana causes that player to lose that much life/.test(text) && /\{t\}: each player adds ((?:\{[wubrgc]\})+)/.exec(text);
  // Gegner können das Mana selten ganz ausgeben.
  if (burnt) trig.push({ on: 'turn', of: '', tap: 1, per: burnt[1].length / 3 - 1, hit: burnt[1].length - 3, drain: 1 });
  const dredge = /(?:^|\n)dredge (\d+)/.exec(text);
  if (dredge) out.dredge = Number(dredge[1]);
  // Artefakte, Food, Clues oder Treasures für eine Wirkung opfern.
  for (const m of isSpell ? [] : text.matchAll(/(?:^|\n)((?:\{[\dwubrg]\})*)(?:, )?(\{t\})?(?:, )?sacrifice (an?|another|two|three|four|five) (nontoken |noncreature )?(artifact|food|clue|treasure)s?: (?!add )([^\n]*(?:\n•[^\n]*)*)/g)) {
    // Bei „choose one“ zählt die stärkste Wahl.
    const e = /^choose one/.test(m[6]) ? m[6].split('\n•').slice(1).map((x) => effect(x.trim())).sort((a, b) => strongest(b) - strongest(a))[/at random/.test(m[6]) ? 1 : 0] : effect(m[6]);
    if (/take an extra turn/.test(m[6])) e.turns = 1;
    if (e.hit || e.cards || e.bodies || e.power || e.each || e.regain || e.turns) (out.sinks ??= []).push([price(m[1]), m[2] ? 1 : 0, { ...e, eats: [cap(m[5]), num(m[3]) || 1] }]);
    if (m[4] === 'nontoken ') out.sinks?.at(-1)?.[2].eats?.push(1);
  }
  const melt = isSpell ? null : /(?:^|\n)sacrifice an artifact: add ((?:\{\w\})+)/.exec(text);
  if (melt) out.smelt = melt[1].length / 3;
  // Goblin Welder: ein kleines Artefakt gegen das beste aus dem Graveyard.
  if (isSpell) {
    // Trash for Treasure, Jolted Awake: ein Artefakt aus dem Graveyard.
    const back = /return (?:up to one )?target (artifact(?: or enchantment)?) card from your graveyard to the battlefield/.exec(text);
    if (back) out.now = { ...out.now, regain: back[1].split(' or ').map(cap).join('|'), ...(/additional cost to cast this spell, sacrifice an artifact/.test(text) && { eats: ['Artifact', 1] as [string, number] }) };
    if (/choose up to one target artifact or creature card in your graveyard\. you get \{e\}\{e\}[^]*return it from your graveyard to the battlefield/.test(text)) out.now = { regain: 'Artifact|Creature', light: 2 };
  }
  const spun = /(?:^|\n)(\d+)\+ \| whenever you cast an artifact spell, draw a card/.exec(text);
  // Uthros Research Craft: geladen wird es mit der Stärke der eigenen Kreaturen.
  if (spun) trig.push({ on: 'cast', of: 'Artifact', cards: 1, min: [Number(spun[1]), 'force'] });
  if (/\{t\}: choose target artifact a player controls and target artifact card in that player's graveyard/.test(text)) (out.sinks ??= []).push([0, 1, { regain: 'Artifact', eats: ['Artifact', 1] }]);
  const switched = /(?:^|\n)((?:\{[\dwubrg]\})+), \{t\}, return an artifact you control to its owner's hand: you may put an artifact card from your hand onto the battlefield/.exec(text);
  if (switched) (out.sinks ??= []).push([price(switched[1]), 1, { put: ['Artifact'] }]);
  const top = isSpell ? null : /(?:^|\n|, and )you may (?:play (?:historic )?lands and )?(?:cast ([a-z ,]*?) ?spells(?: of the (chosen type))?|(play) cards) from the top of your library( by paying life)?/.exec(text);
  if (top && !/by removing|by sacrificing|level 3|until end of turn, you may look|you can't (?:play|cast) /.test(text)) out.topcast = [top[2] ? 'tribe' : (top[1] ?? '').split(/ spells and |,? (?:and|or) |, /).filter((w) => w && w !== 'spells').map((w) => w.split(' ').map(cap).join('+')).join('|'), /if you cast a spell this way, pay life equal to its mana value rather/.test(text) ? 1 : 0];
  const chip = /as long as [^.\n]* is attached to a creature, you may play lands and cast spells from the top of your library[^]*\nreconfigure ((?:\{[^}]+\})+)/.exec(text);
  if (chip) { out.topcast = ['', 0]; out.tops = 1; out.hitch = price(chip[1]); }
  if (/(?:^|\n)artifacts you control are foods/.test(text)) {
    out.feast = 1;
    // Mit gewonnenem Leben enttappt er am Ende jedes Zuges: Eine Mahlzeit mehr kostet {2} extra.
    if (/if you gained life this turn, untap/.test(text) && out.sinks?.[0]) out.sinks.push([out.sinks[0][0] + 2, 0, { ...out.sinks[0][2], eats: ['Food', 2] }]);
  }
  // Kess: einmal pro Zug ein Zauber aus dem Graveyard, mit seinen Kosten.
  if (/(?:^|\n|, )prowess\b(?! until)/.test(text) && !/(?:creature|creatures|it|they|token)[\w ]* (?:has|have|gains?)[^.\n]*prowess/.test(text)) trig.push({ on: 'cast', of: 'noncreature', hulk: 1 });
  if (!isSpell && /at the beginning of your upkeep, if an opponent controls more lands than you, you may search your library for up to three basic land cards/.test(text)) {
    // Nicht jeden Turn hat ein Gegner mehr Länder: im Schnitt eins statt drei.
    for (const t of trig) if (t.plow) t.plow = 1;
  }
  if (/whenever an opponent casts a spell, that player draws seven cards/.test(text)) trig.push({ on: 'turn', of: '', rout: [7, 1] });
  if (/all sliver creatures get \+1\/\+1 for each other sliver/.test(text)) trig.push({ on: 'turn', of: '', war: 1, flare: 1, by: 'Sliver' });
  if (/whenever you cast a noncreature spell, [\w, ]+ you control get \+1\/\+1 until end of turn/.test(text)) trig.push({ on: 'cast', of: 'noncreature', flare: 1 });
  if (/whenever [^,]* attacks, choose target creature you control, then roll a d20[^]*create a tapped and attacking token that's a copy of that creature/.test(text)) trig.push({ on: 'turn', of: '', war: 1, fight: 1, dupe: ['Creature', 1, 1, 1] });
  const raced = isSpell ? null : /whenever another creature you control enters, (?:it|that creature) gets \+(\d)\/\+0 and gains haste until end of turn/.exec(text);
  if (raced) { out.haste = 1; for (let i = trig.length - 1; i >= 0; i--) if (trig[i].on === 'etb') trig.splice(i, 1); trig.push({ on: 'etb', of: '', other: 1, hulk: Number(raced[1]) }); }
  if (!isSpell && /\{t\}: creatures you control gain haste until end of turn/.test(text)) out.haste = 1;
  if (isSpell && /untap all nonland permanents you control/.test(text)) out.untaps = 1;
  const mimic = /you may have this (?:artifact|enchantment) enter as a copy of an?y? (artifact or enchantment|artifact|enchantment)/.exec(text);
  if (mimic) out.mimic = mimic[1].split(' or ').map(cap).join('|');
  // Zusätzliche Combats für Mana: Najeela, Aggravated Assault. Anzrag braucht Gegner, die blocken müssen.
  const phases = isSpell ? null : /(?:^|\n)((?:\{[^}]+\})+): (?:[^\n]*additional combat phase|[^\n]* must be blocked each combat this turn)/.exec(text);
  if (phases && (/additional combat/.test(phases[0]) || /becomes blocked, untap each creature you control/.test(text))) trig.push({ on: 'turn', of: '', war: 1, fee: price(phases[1]), phase: 1 });
  // Toph weckt ein Land mit so vielen Marken, wie sie gekostet hat, und gibt ihm Double strike.
  if (/land creatures you control have double strike/.test(text)) out.now = { ...out.now, power: 8 };
  // Clavileño macht angreifende Vampires zu Demons, die beim Sterben etwas hinterlassen.
  if (/target attacking vampire that isn't a demon becomes a demon/.test(text)) trig.push({ on: 'dies', of: 'Vampire', once: 1, cards: 1, bodies: 1, power: 4, kin: 'Vampire Demon' });
  // Acererak kostet drei Mana je Raum, bis der Dungeon fertig ist.
  if (/if you haven't completed tomb of annihilation, return/.test(text)) { trig.length = 0; (out.sinks ??= []).push([3, 0, { venture: 1 }]); }
  // Karten (Maps) kosten zum Opfern etwas mehr, das bleibt hier außen vor.
  if (!isSpell && /sacrifice this artifact: search your library for a land card, reveal it, put it into your hand/.test(text)) out.now = { ...out.now, plow: 1 };
  // Underworld Breach: einen Zug lang Zauber aus dem Graveyard, dafür müssen je drei Karten ins Exil.
  if (/each nonland card in your graveyard has escape|until end of turn, you may play lands and cast spells from your graveyard/.test(text)) out.now = { recite: [99, 3, 1, 0] };
  if (/each instant and sorcery card in your graveyard gains flashback until end of turn/.test(text)) out.now = { recite: [99, 3, 1, 0] };
  if (/you may pay x life, where x is the number of opponents that were dealt combat damage this turn/.test(text)) trig.push({ on: 'turn', of: '', reach: 1, cards: 1 });
  if (/if you would proliferate, proliferate twice instead/.test(text)) out.prolific = 1;
  if (/whenever a (?:creature|permanent) you control leaves the battlefield, if it had counters on it, put those counters on/.test(text)) out.keeps = 1;
  if (/once during each of your turns, you may cast an instant or sorcery spell from your graveyard/.test(text)) trig.push({ on: 'turn', of: '', recite: [99, 1, 1] });
  if (/(?:^|\n|, )extort *(?=\n|,|$)/.test(text)) trig.push({ on: 'cast', of: '', fee: 1, drain: 1, per: 1, hit: 3 });
  if (/one or more creature cards are put into your graveyard from anywhere, venture into the dungeon/.test(text)) trig.push({ on: 'dies', of: '', churn: 1, once: 1, venture: 1 });
  const ease = /(?:^|\n)(?:activated abilities of (creature|artifact)s(?: you control)?|abilities you activate that aren't mana abilities) cost \{(\d)\} less to activate/.exec(text);
  if (ease) out.eases = [cap(ease[1] ?? ''), Number(ease[2])];
  if (/if you would copy a spell one or more times, instead copy it that many times plus an additional time/.test(text)) out.staff = 1;
  if (trig.length) out.trig = trig;
  // Kopierte Zauber.
  if (/copy it for each other instant and sorcery spell you've cast before it this turn/.test(text)) out.storms = 1;
  else if (/the next instant or sorcery spell you cast this turn has storm/.test(text)) out.storms = 2;
  if (/each instant and sorcery spell you cast has casualty/.test(text)) out.casualty = 1;
  const evokes = /(\w+) permanent spells you cast from your hand gain evoke ((?:\{[\dwubrg]\})+)/.exec(text);
  if (evokes) out.evokes = [cap(evokes[1]), price(evokes[2])];
  // Kommt von selbst aus dem Graveyard zurück. -1 steht für die eigenen Manakosten.
  if (!isSpell) {
    const own = /you may cast this card from your graveyard(?! using| as long as you control (?!an? ))(?: as long as you control an? (\w+))?/.exec(text);
    const pays = /(?:^|\n)((?:\{[\dwubrg]\})+): return this card from your graveyard to the battlefield/.exec(text) ?? /whenever another creature is put into your graveyard from the battlefield, you may pay ((?:\{[\dwubrg]\})+)\. if you do, return this card from your graveyard to the battlefield/.exec(text);
    if (!/^[^\n]*\bequip\b|enchant creature/.test(text)) {
    if (own) out.rises = [-1, own[1] ? cap(own[1]) : ''];
    else if (pays) out.rises = [price(pays[1]), ''];
    else if (/whenever a land you control enters, you may return this card from your graveyard to the battlefield/.test(text)) out.rises = [0, 'land'];
    }
    if (/(?:^|\n|, )(?:undying|persist) ?(?=\n|,|$)/.test(text)) out.undying = 1;
    if (/other non-human creatures you control get \+1\/\+1 and have undying/.test(text)) { out.again = 1; out.anthem = 1; }
    if (/whenever a creature you control with a \+1\/\+1 counter on it dies, return that card to the battlefield under your control/.test(text)) out.again = 1;
    if (/other creatures you control have dethrone/.test(text)) trig.push({ on: 'turn', of: '', war: 1, each: 1 });
    // Der Bonus wächst mit dem Team, z. B. Jetmir.
    for (const m of text.matchAll(/creatures you control (?:also )?get \+(\d)\/\+\d and have ([\w ]+) as long as you control (\w+) or more creatures/g)) trig.push({ on: 'turn', of: '', flare: Number(m[1]), ...(/double strike/.test(m[2]) ? { dbl: 3 } : {}), min: [num(m[3]), 'Creature'] });
    if (/other nontoken creatures you control have fabricate 1/.test(text)) trig.push({ on: 'etb', of: '', other: 1, power: 1 });
    if (/reveal the top card of your library\. if it's a creature card that shares a creature type with a creature you control, you may cast it/.test(text)) trig.push({ on: 'turn', of: '', early: 1, peek: [1, 'tribe', 99, 1] });
    if (/if you gained life this turn, distribute up to that many \+1\/\+1 counters/.test(text)) trig.push({ on: 'turn', of: '', power: 1, by: 'life' });
    if (/whenever an artifact you control is put into a graveyard from the battlefield, target opponent loses life equal to this creature's power/.test(text)) trig.push({ on: 'sac', of: 'Artifact', hit: 3, per: 3, drain: 1 });
    if (/, sacrifice this creature: return target creature card from your graveyard to the battlefield/.test(text)) out.raise ??= [1, 99, 99];
    if (trig.length) out.trig = trig;
  }
  // Oberste Karten ansehen und passende auf die Hand nehmen, auch gesuchte.
  const seen = once && (/(?:reveal|look at) the top (\w+) cards of your library\.? (?:for each card type, you may put a card of that type|(put all|you may put any number of) [^.]*cards)[^.]*into your hand/.exec(once) ?? /search your library for up to (\w+) [^.]*cards?[^.]*put them into your hand/.exec(once));
  if (seen && !isSpell && !out.now) out.now = { cards: /^search/.test(seen[0]) ? num(seen[1]) : seen[2] ? Math.round(num(seen[1]) * 0.4) : 4 };
  // Mit Erfahrungsmarken wächst das ganze Team.
  if (/creatures you control get \+1\/\+[01] for each experience counter/.test(text)) trig.push({ on: 'turn', of: '', flare: 1, by: 'xp' });
  const swarm = isSpell ? null : /(?:^|\n)((?:\{[\dwubrg]\})+): creatures you control get \+x\/\+x until end of turn, where x is the number of experience counters/.exec(text);
  if (swarm) (out.sinks ??= []).push([price(swarm[1]), 0, { flare: 1, by: 'xp' }]);
  if (/those tokens plus that many 1\/1 green squirrel creature tokens are created instead/.test(text)) out.chatter = 1;
  const stirs = /during your turn, each non-equipment artifact and non-aura enchantment you control with mana value (\d) or greater is a (\d)\/\d/.exec(text);
  if (stirs) out.stirs = [Number(stirs[1]), Number(stirs[2])];
  if (/nontoken artifacts you control are lands in addition/.test(text)) out.forges = 1;
  const litter = /(?:^|\n)offspring ((?:\{[\dwubrg]\})+)/.exec(text);
  if (litter) out.offspring = price(litter[1]);
  const broods = /creature spells you cast gain offspring ((?:\{[\dwubrg]\})+)/.exec(text);
  if (broods) out.broods = price(broods[1]);
  const again = isSpell ? null : /(?:during each of your turns|once during each of your turns|once each turn|\{t\}:|activate only once each turn[^\n]*|discard a card:),? (?:choose target nonland permanent card in your graveyard\.[^.]*|you may )?(?:play a land and )?cast (?:a|an|one|target) ([a-z ]*?)(?:spell|card)?s?( of each permanent type)?(?: with mana value (\d) or less)?(?: from among[^.]*)? from your graveyard/.exec(text);
  if (again) {
    const all = 'Creature|Artifact|Enchantment|Planeswalker', what = again[1].trim(), most = Number(again[3] ?? 99);
    const kinds = again[2] ? all.split('|') : /instant|sorcery/.test(what) ? [] : /permanent/.test(what) || !what ? [all] : [what.split(' ').filter((x) => x !== 'or' && (x !== 'creature' || what === 'creature')).map(singular).join('|')];
    if (kinds.length) out.unbury = kinds.map((k) => [k, most]);
  }
  if (/each [\w\- ]*instant and sorcery card in your graveyard has flashback/.test(text)) out.recast = 1;
  if (/creature spell you cast with mana value 4 or greater has blitz/.test(text)) out.blitz = 1;
  if (/instant and sorcery spells you cast have affinity for creatures/.test(text)) out.affin = 1;
  const bury = /search your library for (?:up to )?(\w+)[^.]*cards?[^.]*put (?:that card|them|it|those cards) into your graveyard/.exec(text);
  if (bury && (isSpell || /(?:^|\n)when [^,\n]* enters, (?:you may )?search your library for (?:a|a creature|a nonlegendary) card, (?:and )?put (?:it|that card) into your graveyard/.test(text))) out.bury = num(bury[1]);
  else if (/search your library for (?:two cards|up to two creature cards)[^]*put one into your hand and the other into your graveyard/.test(text)) out.bury = -1;
  const mutate = /(?:^|\n)mutate ((?:\{[^}]+\})+)/.exec(text);
  if (mutate) {
    out.mutate = [...mutate[1].matchAll(/\{([^}]+)\}/g)].reduce((s, x) => s + (Number(x[1]) || 1), 0);
    const back = raised(/whenever this creature mutates, ([^\n]*)/.exec(text)?.[1] ?? '');
    if (back) out.mutRaise = back;
  }
  const sac = isSpell ? null : /(?:^|\n)(?:pay \d+ life, )?sacrifice (?:a|another) (?:creature|permanent)[^:\n]*: ([^\n]*)/.exec(text);
  if (sac && !/only once/.test(sac[1]) && !/return this/.test(sac[0].split(':')[0])) {
    const add = /^add ((?:\{\w\})+)/.exec(sac[1]);
    out.outlet = add ? add[1].length / 3 : /player mills cards equal to/.test(sac[1]) ? 'mill' : /^draw cards equal to/.test(sac[1]) ? 'draw' : 'free';
  }
  if (/whenever a (?:nontoken )?creature you control[^,.]* dies, return it to the battlefield|whenever [^,.]* or another nontoken creature you control dies, return that card to the battlefield/.test(text)) out.again = 1;
  const marks = /enters with (\w+) \+1\/\+1 counters? on it( for each creature card in your graveyard)?/.exec(text);
  if (marks && /^(a|two|three|four|five|six|seven|eight|ten)$/.test(marks[1]) && (marks[2] || !/for each|if /.test(text.slice(marks.index, marks.index + 120).split('.')[0]))) out.marks = marks[2] ? -1 : num(marks[1]);
  const legacy = /when this creature dies, search your library for any number of creature cards with total mana value (\d+) or less, put them onto the battlefield/.exec(text);
  if (legacy) out.legacy = Number(legacy[1]);
  const will = isSpell || legacy ? null : new RegExp(`(?:^|\\n)when(?:ever)? (?:this creature|${own.replace(/[^\w' ]/g, '.')}(?! or another)[\\w ]*?) (?:enters or )?(?:dies|leaves the battlefield), ([^\\n]*)`).exec(text);
  if (will && !/^(?:you may pay|exile|return (?:it|him|her|this))|\bif\b/.test(will[1])) {
    const e = effect(will[1]);
    for (const k of ['strip', 'seek', 'lay', 'put'] as const) delete e[k];
    if (Object.keys(e).length) out.last = e;
  }
  if (/(?:whenever this creature attacks|at the beginning of your upkeep|landfall — whenever a land you control enters), double the number of \+1\/\+1 counters/.test(text)) out.swells = 1;
  const rally = /put (\w+) \+1\/\+1 counters? on each of any number of target creatures that entered this turn/.exec(text);
  if (/whenever you cast a permanent spell with a mana cost that contains \{x\}, double the value of x/.test(text)) out.doubleX = 1;
  else if (/when you next cast a spell with \{x\} in its mana cost[^.]*, copy that spell|cast your first spell with \{x\} in its mana cost each turn, you may copy it/.test(text)) out.doubleX = 2;
  if (rally) out.rally = num(rally[1]);
  // Leben gegen Millen, z. B. Doom Whisperer: anfangs mehrfach, danach etwas weniger.
  const pay = /(?:^|\n)pay \d life: surveil (\d+)/.exec(text);
  if (pay) { out.mill = 3 * Number(pay[1]); trig.push({ on: 'turn', of: '', mill: Number(pay[1]) }); }
  if (/whenever a permanent becomes untapped, that permanent's controller mills a card/.test(text)) trig.push({ on: 'turn', of: '', mill: -2 });
  if (/put two \w+ counters on this \w+, then mill cards equal to the number/.test(text)) trig.push({ on: 'turn', of: '', mill: 2, more: 2 });
  // Loyalitätsfähigkeit, die den Graveyard nutzt, einmal beim Ausspielen.
  const minus = /(?:^|\n)[−-]\d+: ([^\n]*)/.exec(text)?.[1] ?? '';
  if (!isSpell && milled(minus) > 0 && raised(minus)) { out.mill = milled(minus); out.raise = raised(minus); }
  // Ersetzt jedes Ziehen (Underrealm Lich).
  if (/if you would draw a card, instead look at the top three[^]*rest into your graveyard/.test(text)) trig.push({ on: 'turn', of: '', mill: 2 });
  const free = once && loot(once);
  if (free) out.loot = free;
  if (!x && once) {
    const b = plain(once);
    if (b.hit) out.burn = [b.hit, b.per ?? 1];
  }
  // Collected Company, Cavalier of Thorns: einmal beim Ausspielen. Die grabenden Kreaturen stehen in `dig`.
  const look = once && !(isSpell && /the top x cards/.test(once)) ? readLook(once) : undefined;
  if (look && !/creatures you control|sacrifice x/.test(once!.slice(0, 60))) { const e = effect(once!); out.now = { ...out.now, peek: e.peek ?? look, ...(e.by && { by: e.by, ...(e.share && { share: e.share }) }), ...(e.perRival && { bodies: e.bodies, power: e.power, perRival: 1 as const }) }; }
  const loot2 = once && /create (\w+) (?:tapped )?treasure tokens?/.exec(once);
  if (loot2) out.stash = Math.min(5, num(loot2[1]));
  if (once) { const e = effect(once); if (e.strip) out.strip = e.strip; if (e.venom) out.venom = e.venom; if (e.proliferate) out.proliferate = e.proliferate; if (e.rout) out.rout = e.rout; if (e.find) out.now = { ...out.now, find: e.find }; if (e.all) out.now = { ...out.now, put: [], all: 1 }; if (e.regain && !isSpell) out.now = { ...out.now, regain: e.regain }; if (e.dbl === 5 && !isSpell) out.now = { ...out.now, dbl: 5 };
    for (const k of ['tempt', 'venture', 'lead', 'rads', 'recite', 'plow', 'gift'] as const) if (e[k] !== undefined) out.now = { ...out.now, [k]: e[k] };
    if (e.recall !== undefined && !out.now?.by && !out.now?.cards) out.now = { ...out.now, recall: e.recall, cards: e.cards };
    if (/\bearthbend \d/.test(once) && !out.now?.power) out.now = { ...out.now, power: e.power };
    const toll = /target (?:opponent|player) loses life equal to the number of ([^.]*)/.exec(once), due = toll && counted(toll[1]);
    if (due) out.now = { ...out.now, hit: 1, per: 1, drain: 1, ...due };
    const peers = /create a number of (\d)\/\d [^.]* tokens equal to the number of other creatures you control named ([^.]*)/.exec(once);
    if (peers) out.now = { bodies: 1, power: Number(peers[1]), by: `named:${peers[2].trim()}` };
  if (e.dupe && !/destroy|exile|create x/.test(once.split(/cop(?:y|ies) of/)[0])) out.now = { ...out.now, dupe: e.dupe }; }
  const toxic = isSpell ? null : /(?:^|\n|, )toxic (\d+)/.exec(text);
  if (toxic) out.toxic = Number(toxic[1]);
  // Fähigkeiten von Ländern und Artefakten mit Proliferate zählen einmal pro Zug.
  if (!isSpell && /(?:^|\n)(?:\{[^}]+\}(?:, )?)+: [^\n]*proliferate/.test(text)) trig.push({ on: 'turn', of: '', proliferate: 1 });
  const back = /(?:^|\n|\. |, )(?:then )?(?:you may )?return (?:all|any number of) land cards? [^.]*from your graveyard to the battlefield/.exec(once ?? '');
  const gifts = once ? plain(once) : {};
  if (gifts.food || gifts.clue) out.now = { ...out.now, ...(gifts.food && { food: gifts.food }), ...(gifts.clue && { clue: gifts.clue }) };
  if (/\{t\}, sacrifice a food: add one mana/.test(text)) out.stash = 1;
  if (/if you would create a clue, food, or treasure token, instead create one of each/.test(text)) out.maker = 1;
  if (/if you would create one or more treasure tokens, instead create those tokens plus an additional treasure/.test(text)) out.hoard = 1;
  if (/if one or more tokens would be created under your control, those tokens plus an additional food token are created instead/.test(text)) out.baker = 1;
  if (/foods? you control (?:have|has) "\{t\}: add/.test(text)) out.pantry = 1;
  const quest = /whenever a creature you control attacks, you may put a quest counter[^]*\b(\w+) or more quest counters on it, creatures you control get \+(\d+)\/\+\d+/.exec(text);
  if (quest) out.quest = [num(quest[1]), Number(quest[2])];
  const awaken = /when (?:this creature|[\w' ]+) enters, each noncreature artifact you control becomes a (?:\d+\/\d+|[^.]*base power and toughness) ?(\d+)?[^.]*until end of turn/.exec(text);
  if (awaken) out.awaken = Number(awaken[1] ?? /becomes a (\d+)\//.exec(text)?.[1] ?? 0) || undefined;
  const razed = isSpell ? null : /(?:^|\n)(?:\d+\+ \| )?((?:\{[^}t]+\})*)(?:, )?(\{t\}, )?sacrifice a land: ([^\n]*)/.exec(text);
  if (razed && !/^add/.test(razed[3])) out.raze = [razed[1] ? price(razed[1]) : 0, razed[2] ? 1 : 0, effect(razed[3])];
  if (/unless you sacrifice a land/.test(text)) out.tithe = 2;
  else if (/as an additional cost to cast this spell, sacrifice a land|(?:^|\n)sacrifice a land\. search|you may sacrifice a land\. if you do, search/.test(text)) out.tithe = 1;
  const revive = /return (?:all|each|any number of) ((?:aura|artifact|enchantment|nonland permanent)[^.]*?)(?: and planeswalker)? cards?[^.]* from (?:your graveyard|all graveyards) to the battlefield/.exec(text);
  if (revive && !/planeswalker abilities/.test(text) && !out.walk && !out.raise) out.revive = /permanent/.test(revive[1]) ? '' : (revive[1].match(/aura|artifact|enchantment|creature/g) ?? []).map(cap).join('|');
  const win = text.replace(/"[^"]*"/g, '').split('\n').find((l) => /you win the game/.test(l));
  if (win) {
    const own = /\b(\w+) or more (?:[\w+/]+ )?counters on (?:it|this)/.exec(win), have = /\bif you (?:control|have) (?:exactly )?(\w+)(?: or more)? ([\w ]+?)(?: with different names| in your hand| in hand)?,/.exec(win);
    const many = (x: string) => ({ thirteen: 13, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50 } as Record<string, number>)[x] ?? num(x);
    if (/library (?:with|has) no cards|while your library has no cards/.test(win)) out.wins = ['empty', 0];
    else if (/you've cast another spell named/.test(win)) out.wins = ['again', 2];
    else if (/same name as one another/.test(win)) { out.wins = ['copy', many(/(\w+) or more/.exec(win)![1])]; (out.trig ??= []).push({ on: 'turn', of: '', coins: 1, gold: 1 }); }
    else if (own && /at the beginning of your upkeep, (?:you may )?put an? \w+ counter on this/.test(text)) out.wins = ['tick', many(own[1])];
    else if (/untap (\w+) tapped creatures you control: you win/.test(win)) out.wins = ['Creature', 15, 5];
    else if (have && /^at the beginning of your (?:upkeep|end step)/.test(win)) {
      const n = many(have[1]) || Number(have[1]), what = have[2].trim();
      if (n >= 30 && what === 'life') out.wins = ['life', n]; else if (n && /^cards?$/.test(what)) out.wins = ['hand', n]; else if (n && what !== 'life' && /^[a-z]+$/.test(what)) out.wins = [singular(what), n];
    }
  }
  if (back) out.relands = 1;
  else if (isSpell && /sacrifice any number of lands\. search your library for up to that many land cards/.test(text)) out.relands = 2;
  const nuke = /(?:^|\n)pay (\d+) life: [^.\n]*deals \d+ damage to any target/.exec(text);
  if (nuke) out.nuke = Number(nuke[1]);
  Object.assign(out, readLands(text, isSpell), readEcho(text), readTeamRules(text, isSpell));
  if (/when(?:ever)? a player casts a spell or a creature attacks, exile [^.]*\. return it to the battlefield [^.]*next end step/.test(text)) out.blink = 1;
  if (trig.length) out.trig = trig;
  Object.assign(out, readGear(text, own, isSpell));
  const team = /(?:^|\n|\. )(?:each )?(?:other )?(?:(?!spacecraft|land|equipped|enchanted)(\w+) )?(?:creatures?|creature tokens|tokens) you control( of the chosen type| that's an? [\w, ]+?| with (?!flying, )(?:[\w+/' ]+?))? (?:each )?(gets?|ha(?:ve|s))\b([^."]*)/g;
  /** Für wen ein Bonus gilt, leer = für alle. */
  const ranked = (w = '') => { if (w && !/^(?:other|attacking|nontoken|token|creature|creatures|untapped|tapped|modified|blocking|unblocked)$|^non/.test(w)) out.lord = [...new Set([...(out.lord?.split('|') ?? []), singular(w)])].join('|'); };
  if (!isSpell) for (const m of text.matchAll(team)) {
    if (/until end of turn/.test(m[4]) || /as long as|for each charge counter/.test(m[4])) continue;
    // „with flying“, „with a counter on it“: im Schnitt jede zweite. Manakreaturen sind bekannt.
    const some = m[2]?.startsWith(' with'), mana = some && /mana ability/.test(m[2]);
    const p = /\+(\d+)\/\+\d+/.exec(m[4]);
    if (p) {
      out.anthem = (out.anthem ?? 0) + Number(p[1]) * (some && !mana ? 0.5 : 1);
      if (mana) out.lord = 'Dork';
      else if (/chosen type/.test(m[2] ?? '')) out.lord = 'tribe';
      else if (/^ that's/.test(m[2] ?? '')) out.lord = m[2].slice(7).match(/[a-z]+/g)!.filter((w) => !/^(an?|or|and)$/.test(w)).map(singular).join('|');
      else if (/tokens you control/.test(m[0])) out.lord = 'Token';
      else ranked(m[1]);
    }
    if (some || m[2]) continue;
    if (/haste/.test(m[4])) out.haste = 1;
    if (/double strike/.test(m[4])) out.twice = 1;
  }
  if (!isSpell && /(?:^|\n)all creatures have haste|creatures? you control have riot/.test(text)) out.haste = 1;
  if (!isSpell && /at the beginning of combat on your turn, (?:other )?(?:\w+ )?(?:creatures )?you control (?:gain|have)[^.\n]*\bhaste\b/.test(text)) out.haste = 1;
  if (/activate abilities of (?:other )?creatures you control as though those creatures had haste/.test(text)) out.quick = 1;
  // Angriff für einen Zug, z. B. Craterhoof Behemoth oder Overrun.
  const over = /(?<!land )creatures you control (?:get|gain)[^."]*\+(x|\d+)\/\+(?:x|\d+)[^."]*until end of turn/.exec(text);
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
  // Marken und Token sind zweierlei: Hardened Scales vermehrt nur Marken, Parallel Lives nur Token.
  const piles = /counters? would be put on|you would put one or more counters|effect would put one or more counters/.test(text) ? /that many plus (one|two)/.exec(text) ? [1, 1] : /twice that many/.test(text) ? [2, 0] : null : null;
  if (piles && !isSpell) out.piles = piles as [number, number];
  const extra = isSpell ? null : /(?:^|\n|— )(?:each )?(other |another )?((?:nontoken |colorless )?[a-z]+)(?: creatures?)? you control enters? with (an|two|three|a number of) additional \+1\/\+1 counters? on (?:it|them)( for each [a-z]+ you already control)?(?! for| if| equal)/.exec(text);
  if (extra) {
    const of = /creature|colorless|nontoken/.test(extra[2]) ? '' : singular(extra[2]);
    trig.push({ on: 'etb', of, ...(extra[1] ? { other: 1 as const } : {}), power: extra[3] === 'a number of' ? 2 : num(extra[3]), ...(extra[4] ? { by: of } : {}) });
    out.trig = trig;
  }
  else if (!isSpell && /other (?:non-\w+ )?creatures? you control (?:of the chosen type )?enters? with (?:an additional|a number of additional) \+1\/\+1 counters?/.test(text)) { trig.push({ on: 'etb', of: '', other: 1, power: /a number of/.test(text) ? 2 : 1 }); out.trig = trig; }
  if (!isSpell && /(?:twice that many|that many plus one)[^.]*tokens?|for each token you control (?:of the chosen type )?that entered this turn, create a token that's a copy/.test(text) && !isSpell) out.doubleTokens = 1;
  const lean = isSpell ? null : /(?:^|\n)(?:each spell you cast that's (?:an? )?([\w, ]+?) costs|(?:each )?creature spells? you cast with (?:power (\d) or greater|toughness greater than its power) costs?) \{(\d)\} less to cast/.exec(text);
  if (lean) out.cheaper = [Number(lean[3]), lean[1] ? lean[1].split(/,? (?:and|or) |, /) : [lean[2] ? `power${lean[2]}` : 'butt']];
  const less = isSpell || lean ? null : /(?:^|\n)(?:[\w' ]+ — )?(?:([\w ,]+?) )?spells (?:you cast )?(of the chosen type )?cost ((?:\{[\dwubrgx]\})+)[^.\n]*?less to cast([^.\n]*)/.exec(text);
  if (less && !/that target|if /.test(less[4]) && !/other than yours|as long as/.test(less[1] ?? '')) {
    const what = less[2] ? [/choose a creature type/.test(text) ? 'tribe' : 'kind']
      : (less[1] ?? '').replace(/^during your turn,|^other /, '').replace(/ spells\b| you cast\b/g, '').split(/,? (?:and|or) |, /).map((x) => x.trim()).filter((x) => x && x !== 'all');
    out.cheaper = [/for each/.test(less[4]) || less[3] === '{x}' ? 2 : Number(/\d/.exec(less[3])?.[0] ?? Math.min(2, less[3].length / 3)), what];
  }
  // Manaquellen, die mit dem Board wachsen, z. B. Priest of Titania.
  if (!isSpell) for (const [, before, pool] of text.matchAll(/(?:^|\n)([^\n:"]*)\{t\}: (?:choose a color\. )?(add [^\n]*)/g)) {
    const m = /for each (\w+) (?:you control|on the battlefield)(?! named)|number of (\w+) (?:you control|on the battlefield)(?! with)/.exec(pool);
    if (/number of creatures you control of the chosen type/.test(pool)) { out.bloom = 'tribe'; out.bloomCost = Number(/\{(\d)\}/.exec(before)?.[1] ?? 0); break; }
    if (/\{[2-9]\}/.test(before)) continue;
    if (m && !/ with /.test(pool)) out.bloom = singular(m[1] ?? m[2]);
    else if (/greatest power among creatures you control(?! that)/.test(pool)) out.bloom = 'power';
    else if (/number of creature cards in your graveyard/.test(pool)) out.bloom = 'grave';
    else if (/equal to (?:this creature|[^.]*)'s power|where x is (?:this creature|[^.]*)'s power/.test(pool) && !/sacrificed/.test(pool)) out.bloom = 'self';
    if (out.bloom) { if (/\{[1wubrg]\}/.test(before)) out.bloomCost = 1; break; }
  }
  const ripe = /if you control (\w+) or more creatures, transform/.exec(text);
  if (ripe && out.bloom) out.ripens = num(ripe[1]);
  // Kreaturen geben Mana, z. B. Cryptolith Rite oder Heritage Druid.
  const lend = isSpell ? null : /(?:^|\n)(?:other )?(\w+)(?: creatures)? you control have (?:vigilance and )?"\{t\}: add ([^."]*)/.exec(text);
  if (lend && !/^(lands?|artifacts?|permanents?|foods?|basic)$/.test(lend[1]) && !/basic lands|artifact creatures/.test(lend[0])) out.lends = [singular(lend[1]), /two mana/.test(lend[2]) ? 2 : Math.max(1, (lend[2].split(' or ')[0].match(/\{/g) ?? []).length), 1, 0];
  const group = isSpell ? null : /(?:^|\n)tap (an|two|three) untapped (\w+)(?: creature)? you control: add ([^.\n]*)/.exec(text);
  if (!isSpell && /(?:^|\n)tap an untapped creature you control: untap target basic land/.test(text)) out.lends = ['Creature', 1, 1, 1];
  if (group && !/permanent|blue/.test(group[2])) { const k = num(group[1]); out.lends = [singular(group[2]), Math.max(1, (group[3].match(/\{/g) ?? []).length) / k, k, 1]; }
  // Enttappt die beste Manakreatur noch einmal.
  const wake = isSpell ? null : /(?:^|\n)((?:\{[\dwubrg]\})*),? ?(?:\{t\}|\+1|return an? \w+ you control to its owner's hand)(?:, [^:\n]*)?: untap (?:another |up to one )?(?:other )?target (\w+)/.exec(text);
  if (wake && !/land|forest|artifact|attacking|island|swamp/.test(wake[2])) out.wake = [...wake[1].matchAll(/\{(\w)\}/g)].reduce((x, m) => x + (Number(m[1]) || 1), 0) + (/\{t\}: add/.test(text) || /return an?/.test(wake[0]) ? 1 : 0);
  if (isSpell && /^untap all creatures you control/.test(text)) out.untaps = 1;
  const twin = /(\w+) you control have "whenever this creature becomes tapped[^"]*untap it and put a \+1\/\+1 counter on it/.exec(text);
  if (twin) out.twin = singular(twin[1]);
  const taps = isSpell ? null : /(?:^|\n)(\{t\}, )?tap (an|two|three|four|five|seven) (?:other )?untapped (\w+?)(?: and\/or creatures)? you control: ((?!add |untap |until )[^\n]*)/.exec(text);
  if (taps && !/activate only if/.test(taps[4])) {
    const e = effect(taps[4]);
    if (/put a creature card from your hand/.test(taps[4])) e.put = ['Creature'];
    if (/^gain control of target creature/.test(taps[4])) Object.assign(e, { bodies: 1, power: 4 });
    if (/damage to each opponent/.test(taps[4]) || e.cards || e.bodies || e.proliferate || e.raise || e.put || e.seek || e.coins || e.rout || e.power || e.food) out.taps = [num(taps[2]), cap(singular(taps[3])), e, taps[1] || /activate only once/.test(taps[4]) ? 1 : 0];
  }
  const seat = /(\{t\}, )?tap (an|two|three) untapped \w+ you control: /.exec(text), drive = /(?:^|\n)(?:crew|saddle) (\d+)/.exec(text);
  if (seat && !isSpell) out.seats = seat[1] ? (seat[2] === 'an' ? 1 : seat[2] === 'two' ? 2 : 3) : 9;
  else if (drive) out.seats = Math.ceil(Number(drive[1]) / 2);
  const crew = /(?:\{t\}, |(?:^|\n))tap (\w+) untapped (\w+) you control: (?:each opponent|(target player)) loses (\d+) life/.exec(text);
  if (crew) out.crew = [COUNT.indexOf(crew[1]) > 0 ? COUNT.indexOf(crew[1]) : 5, singular(crew[2]), Number(crew[4]) / (crew[3] ? 3 : 1)];
  if (/(?:^|\n)eminence/.test(text)) out.zone = 1;
  // Mana ins Team stecken, z. B. Ezuri, Renegade Leader.
  const pump = isSpell ? null : /(?:^|\n)((?:\{[\dwubrg]\})+): (?:until end of turn, )?(?:each )?(?:other )?(?:(?:\w+ )?creatures?|\w+) you control (?:gets?|has base power and toughness) (?:\+(x|\d+)\/\+(?:x|\d+)|(\d+)\/\d+)([^\n]*)/.exec(text);
  if (pump && pump[2] !== '0' && (pump[2] !== 'x' || /greatest power/.test(pump[4]))) {
    const price = [...pump[1].matchAll(/\{(\w)\}/g)].reduce((x, m) => x + (Number(m[1]) || 1), 0);
    out.pump = [price, pump[3] ? Number(pump[3]) - 1 : pump[2] === 'x' ? -1 : Number(pump[2]), pump[3] || /only once/.test(pump[4]) ? 1 : 0];
  }
  const surge = isSpell ? null : /\{t\}: target creature gets \+x\/\+x until end of turn, where x is the number of (\w+) (?:on the battlefield|you control)/.exec(text);
  if (surge) out.surge = singular(surge[1]);
  const flock = /(?:^|\n)create a \d+\/\d+ [\w ]*creature token for each (\w+) you control/.exec(text);
  if (flock && isSpell) out.flock = singular(flock[1]);
  const kin = kinOf(text);
  if (kin) out.kin = kin;
  // Lords für einen Typ, z. B. „Other Elves you control get +1/+1“.
  const lord = isSpell || out.anthem ? null : /(?:^|\n)other (?!attacking|legendary|creatures)(\w+)(?: creatures)?(?: you control)? get \+(\d+)\/\+\d+(?![^\n]*until)/.exec(text);
  if (/nonlegendary creatures you control get \+1/.test(text)) { out.anthem = 1; delete out.lord; }
  if (lord) { out.anthem = Number(lord[2]); ranked(lord[1]); }
  else if (!isSpell && !out.anthem) {
    const lords = /(?:^|\n)(?:\w+s you control and other \w+s you control|other creatures you control with flying|each creature you control of the chosen type other than this vehicle) gets? \+(\d)\/\+\d(?![^\n]*until)/.exec(text);
    if (lords) out.anthem = Number(lords[1]);
  }
  if (/when this aura enters[^]*return enchanted creature card to the battlefield/.test(text)) out.cheat = 1;
  if (/(?:return|put) (?:target |up to one target |a |enchanted )?[^.]*creature card[^.]*(?:onto|to) the battlefield/.test(text) && isSpell && !/library|mana value [1-3] or less/.test(text)) out.cheat = 1;
  return out;
}

/** Zauber, die nur ein bestimmter Wortlaut verrät. */
export function readOneShot(text: string): Partial<Card> {
  const out: Partial<Card> = {};
  if (/(?<!target )creatures you control gain (?:[\w, ]+(?:,| and) )?double strike until end of turn/.test(text)) out.onslaught = 1;
  // Paradigm wiederholt den Zauber in jedem eigenen Zug.
  if (/\nparadigm/.test(text)) {
    const grow = /put (\w+) \+1\/\+1 counters? on each creature you control/.exec(text), draw = /target player draws (\w+) cards/.exec(text);
    const e = grow ? { each: num(grow[1]) } : draw ? { cards: num(draw[1]) } : undefined;
    if (e) { out.now = e; out.trig = [{ on: 'turn', of: '', ...(draw && { early: 1 as const }), ...e }]; }
  }
  return out;
}

/** Seltenere Regeln, die vor allem auf Commandern stehen. Ergänzt nur, was die Karte noch nicht kann. */
export function readRare(text: string, name: string, known: Partial<Card>): Partial<Card> {
  const out: Partial<Card> = {}, trig: Trigger[] = [], sinks: NonNullable<Card['sinks']> = [];
  const own = name.toLowerCase().split(' // ')[0].split(',')[0].replace(/[^\w' ]/g, '.');
  const turn = (t: Omit<Trigger, 'on' | 'of'>) => trig.push({ on: 'turn', of: '', ...t });
  const has = (r: RegExp) => r.test(text);
  let m: RegExpExecArray | null;
  const find = (r: RegExp) => (m = r.exec(text));
  const attack = { war: 1, fight: 1 } as const;

  // Beim Zaubern: Bruna, Sauron.
  if (find(/(?:^|\n)when you cast this spell, ([^\n]*)/)) {
    const e = effect(m![1]);
    if (e.raise) out.now = { raise: e.raise, ...(e.power && { power: e.power }), ...(e.mill && { mill: e.mill }) };
  }
  if (!known.now && find(new RegExp(`(?:^|\\n)when (?:this creature|${own})[^,\\n]* enters, put (an?|two) \\+1\\/\\+1 counters? on each (?:other )?creature you control`))) out.now = { each: num(m![1]) };
  // Kreaturen der Gegner übernehmen.
  const steal = new RegExp(`(?:^|\\n)when (?:this creature|${own})[^,\\n]* (enters|dies), gain control of target creature(?![^.]*until end of turn)`);
  if (find(steal)) { if (m![1] === 'dies') out.last = { bodies: 1, power: 4 }; else if (!known.now) out.now = { bodies: 1, power: 4 }; }

  // Aus dem Graveyard.
  if (find(/whenever [^,\n]* attacks, you may pay ((?:\{[^}]+\})+)\. if you do, return target creature card with power (\d) or less from your graveyard to the battlefield/)) turn({ ...attack, fee: price(m![1]), raise: [1, Number(m![2]), 99], rush: 1 });
  if (has(/whenever [^,\n]* attacks, defending player chooses a nonlegendary creature card in your graveyard\. you return that card to the battlefield/)) turn({ ...attack, raise: [1, 99, 99] });
  if (find(/((?:\{[^}]+\})+), \{t\}: create a token that's a copy of target creature card in your graveyard[^\n]*gains haste\. sacrifice it/)) turn({ tap: 1, fee: price(m![1]), raise: [1, 99, 99], brief: 1 });
  if (has(/\{x\}, \{t\}, exile an artifact card with mana value x from your graveyard: create two tokens that are copies of the exiled card/)) turn({ tap: 1, fee: 3, regain: 'Artifact' });
  if (has(/whenever you cast an instant or sorcery spell from your hand, you may cast up to one target card of the other type from your graveyard/)) trig.push({ on: 'cast', of: 'spell', recite: [99, 1, 1] });

  // Sterbende Kreaturen kommen als Kopie zurück.
  if (has(/whenever another nontoken creature you control dies, exile it\. if you do, create a token that's a copy of that creature/)) out.again = 1;
  if (has(/whenever a creature with power 1 or less dies, you may return that card to the battlefield at the beginning of the next end step/)) out.again = 1;
  if (find(/whenever another (?:nontoken )?(\w+) creature you control dies, create (a|two) tokens? that(?:'s a copy| are copies) of that creature, except [^.]*?(\d)\/\d/)) {
    const n = m![2] === 'two' ? 2 : 1;
    trig.push({ on: 'dies', of: cap(m![1]), other: 1, bodies: n, power: n * Number(m![3]) });
  }

  // Karten der Gegner.
  if (has(/you may play lands and cast spells from that player's hand this turn|choose target opponent\.[^\n]*you may play the top card of their library/)) turn({ early: 1, cards: 1 });
  if (find(/whenever [^,\n]* deals combat damage to a player, you may cast target [^.]*card from that player's graveyard([^.]*)/)) turn({ fight: 1, ...(/without paying/.test(m![1]) ? { loot: [1 / 3, 0] as [number, 0] } : { cards: 1 }) });

  // Artefakte gratis.
  if (has(/\{t\}: you may cast an artifact spell from your hand with mana value less than or equal to [^.]* without paying its mana cost/)) turn({ tap: 1, put: ['Artifact'] });
  if (has(/whenever [^,\n]* attacks, you may cast an artifact spell from your hand or graveyard by paying life/)) turn({ ...attack, put: ['Artifact'] });

  // Das Team stärken.
  if (has(/other creatures you control have prowess/)) trig.push({ on: 'cast', of: 'noncreature', flare: 1 });
  if (has(/other creatures you control have melee/)) out.anthem = 2;
  if (has(/each other creature you control gets \+1\/\+1 if it has flying, \+1\/\+1 if it has first strike/)) out.anthem = 1;
  if (find(/(?:^|\n)other creatures (?:you control )?have base power and toughness (\d+)\/\d+/)) out.level = Number(m![1]);
  if (has(/(?:^|\n)\{[^}]\}: creatures you control gain haste until end of turn/)) out.haste = 1;
  if (has(/whenever you cast a spell of the chosen type, put a charge counter on this artifact[^]*creatures you control of the chosen type get \+1\/\+1 for each charge counter/)) trig.push({ on: 'cast', of: 'Creature', each: 1 });
  if (has(/another target (?:\w+ you control|creature you control) gains (?:haste and )?myriad until end of turn/)) turn({ war: 1, hulk: 2, by: 'best' });
  if (has(/you may have [^.]* become a copy of another target creature you control until end of turn/)) turn({ ...attack, hulk: 1, by: 'best' });
  if (find(/you may have treasures you control become (\d)\/\d/)) turn({ war: 1, hulk: Number(m![1]), by: 'Treasure' });
  if (find(/if one or more [\w ]*tokens would be created under your control, those tokens plus (?:a|an additional) (\d)\/\d [^.]*creature token[^.]* are created instead/)) trig.push({ on: 'token', of: '', once: 1, bodies: 1, power: Number(m![1]) });
  if (has(/whenever [^,\n]* or another nightmare or horror you control enters, target opponent exiles cards from the top of their library until they exile a land card/)) trig.push({ on: 'etb', of: 'Nightmare|Horror', power: 2.4 });
  if (find(new RegExp(`put a number of \\+1\\/\\+1 counters equal to [^.]*'s power on another target creature`))) turn({ war: 1, power: known.power ?? 1 });

  // Sich selbst stärken.
  if (find(/(?:^|\n)\{(\d)\}: [^.\n]* gets \+x\/-x until end of turn, where x is the number of islands you control/)) out.fire = [Number(m![1]), 6];
  if (has(/as long as [^,.\n]* is equipped, (?:it|he|she) has double strike|has double strike as long as two or more equipment are attached/)) out.double = 1;
  if (has(/attach (?:up to one target|all) equipment you control to/)) out.arms = 1;
  if (has(/flip a coin until you lose a flip[^]*whenever a player wins a coin flip, double [^.]*power/)) turn({ ...attack, dbl: 1 });
  if (has(/whenever a commander you control deals combat damage to an opponent, it deals that much damage to each other opponent/)) out.gear = { up: 0, myriad: 1, auto: 1 };

  // Mana aus dem Angriff für die zweite Hauptphase.
  if (has(/equipped creature (?:deals combat damage to a player|attacks), [^.\n]*untap all lands you control|enchanted creature [^.\n]*whenever this creature attacks, untap all lands you control/)) out.relight = 'gear';
  else if (has(/whenever one or more creatures you control deal combat damage to a player, [^.\n]*untap all lands you control/)) out.relight = 'team';
  else if (has(/whenever [^,.\n]* (?:deals combat damage to a player|attacks), untap all lands you control/)) out.relight = 'self';
  if (has(/whenever [^,.\n]* attacks, add x mana in any combination of colors, where x is the total power of attacking creatures/)) turn({ ...attack, coins: 1, by: 'force' });
  if (has(/whenever one or more creatures you control attack, add that much mana/)) turn({ war: 1, coins: 1, by: 'Creature' });

  // Karten, die erst mit der Zeit oder mit vielen Kreaturen stark werden.
  if (find(/if one or more creature tokens would be created under your control, that many (\d+)\/\d+ [^.]*creature tokens[^.]* are created instead/)) out.divine = Number(m![1]);
  if (find(/at the beginning of each opponent's end step, if you didn't lose life this turn, you may put a quest counter[^]*\n((?:\{[^}]+\})+): create an? (\d)\/\d \w+ (\w+) creature token[^.]*\. activate only if [^.]* has (\w+) or more quest counters/)) {
    sinks.push([price(m![1]), 0, { bodies: 1, power: Number(m![2]), kin: cap(m![3]) }]);
    out.ascends = num(m![4]);
  }
  if (find(/((?:\{[^}]+\})+), \{t\}: create a token that's a copy of a card exiled with this artifact\. it gains haste\. exile it/)) turn({ tap: 1, fee: price(m![1]), raise: [1, 99, 99], brief: 1 });
  if (find(/((?:\{[^}]+\})+), \{t\}: search your library for a land card, reveal it, put it into your hand, then shuffle\. activate only if an opponent controls more lands than you/)) turn({ tap: 1, fee: price(m![1]), plow: 1 });
  // Token und Karten.
  if (has(/create a number of food tokens equal to the number of nontoken creatures you had enter/)) trig.push({ on: 'etb', of: '', food: 1 });
  if (find(/(?:^|\n)\{(\d)\}, return a land you control to its owner's hand: create an? (\d)\/\d/)) sinks.push([Number(m![1]) + 1, 0, { bodies: 1, power: Number(m![2]) }]);
  if (find(/(?:^|\n)((?:\{[^}]+\})+): create an? (\d)\/\d [^.]*creature token[^.]*\. activate only if you control an attacking/)) sinks.push([price(m![1]), 0, { bodies: 1, power: Number(m![2]) }]);

  if (find(/(?:^|\n)((?:\{[^}]+\})+): (?:shuffle your library, then )?exile the top card of your library\. until end of turn, you may play that card without paying its mana cost\.(?! activate only if)|(?:^|\n)((?:\{[^}]+\})+): shuffle your library, then exile the top card\. until end of turn, you may play that card without paying its mana cost/)) sinks.push([price(m![1] ?? m![2]), 0, { lucky: 1 }]);
  if (find(/(?:^|\n)((?:\{[^t}]+\})*),? ?(\{t\}, )?sacrifice (?:a|another) (?:(\w+) creature|creature|(snail)): ([^\n]*(?:loses life|deals damage) equal to the sacrificed creature's power[^\n.]*)/) && !/each creature/.test(m![5])) out.fling = [price(m![1]), m![2] ? 1 : 0, /each opponent/.test(m![5]) ? 1 : 0, cap(m![3] && m![3] !== 'colorless' ? m![3] : m![4] ?? '')];
  if (find(/(?:^|\n)((?:\{[^}]+\})+), \{t\}, put a \w+ counter on [^:\n]*: search your library for a creature card with mana value equal to the number of \w+ counters on/)) sinks.push([price(m![1]), 1, { seek: ['Creature', 3] }]);

  // Zauber.
  if (has(/instant and sorcery spells you cast have storm/)) out.storms = 1;
  if (has(/nonland cards in your hand have miracle \{0\}/)) out.sale = ['', 99, 0, 0.6];
  if (!known.sale && find(/the first ([\w -]+?) spell(?: with \w+)? you cast (?:each turn|during each of your turns) costs \{(\d)\} less/)) {
    const k = m![1].split(' or ').map((g) => g.split(' ').filter((w) => !/^non/.test(w)).map(cap).join(' ')).filter(Boolean);
    if (k.length && !/face-down|kicked/.test(m![1])) out.sale = [k.join('|'), Number(m![2]), 0, 1];
  }
  // Marionette Master verliert mit jedem Artefakt so viel Leben, wie er Stärke hat. Die Marken von Fabricate zählen mit.
  if (find(/whenever an artifact you control [^,]*, target opponent loses life equal to this creature's power/)) trig.push({ on: 'sac', of: 'Artifact', drain: 1, per: known.power ?? 1, hit: known.power ?? 1 });
  const again = /\{t\}: choose target (artifact|creature|enchantment) card in your graveyard\. you may cast that card this turn/.exec(text);
  if (again) out.unbury = [[cap(again[1]), 99]];
  for (const k of Object.keys(out) as (keyof Card)[]) if (known[k] !== undefined && k !== 'now') delete out[k];
  if (trig.length) out.trig = [...(known.trig ?? []), ...trig];
  if (sinks.length) out.sinks = [...(known.sinks ?? []), ...sinks];
  return out;
}

/** Ein Background gibt seinen Text dem Commander. Angriffe zählen, sobald überhaupt jemand angreift. */
export function readBackground(text: string): { text: string; gear?: Gear } {
  let gear: Gear | undefined;
  const lines = text.split('\n').flatMap((l) => {
    const m = /^commander creatures you own (.*)$/.exec(l);
    if (!m) return [l];
    const big = /get \+(\d+)\/\+\d+/.exec(m[1].replace(/"[^"]*"/g, '')) ?? /(?:base power and toughness) (\d+)\/\d+/.exec(m[1]);
    if (big) gear = { up: Number(big[1]) >= 10 ? 7 : Number(big[1]), auto: 1 };
    return [...m[1].matchAll(/"([^"]*)"/g)].map(([, q]) => {
      if (/gains double strike until end of turn/.test(q)) { gear = { up: 0, twice: 1, auto: 1 }; return ''; }
      if (/^this creature gets \+x\/\+0, where x is the number of creature cards in your graveyard/.test(q)) { gear = { up: 1, per: 'grave', auto: 1 }; return ''; }
      if (/another target creature you control gets \+x\/\+x until end of turn, where x is this creature's power/.test(q)) { gear = { up: 3, auto: 1 }; return ''; }
      return q.replace(/whenever this creature attacks a player, if no opponent has more life than that player, (?:you )?/, 'whenever you attack, ').replace(/whenever this creature attacks, /, 'whenever you attack, ')
        .replace(/^this creature enters with an additional \+1\/\+1 counter on it$/, '');
    }).filter(Boolean);
  });
  return { text: lines.join('\n'), gear };
}
