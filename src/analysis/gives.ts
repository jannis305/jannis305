import type { Card, Trigger } from '../types';

const NUM: Record<string, number> = { a: 1, an: 1, another: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twenty: 20 };
const num = (w: string | undefined) => NUM[w ?? ''] ?? (Number(w) || 1);
const cap = (x: string) => x.replace(/^\w/, (y) => y.toUpperCase());
const price = (x: string) => [...x.matchAll(/\{([^}]+)\}/g)].reduce((s, m) => s + (Number(m[1]) || (/^[0XTQ]$/i.test(m[1]) ? 0 : 1)), 0);

/** „artifact, creature, and/or land“ als Typen: | = oder, + = und, ! = nicht, '' = jede bleibende Karte außer Ländern. */
const kindsOf = (words: string): string => {
  const groups = words.trim().split(/,? (?:and\/or|or|and) (?:a |an )?|, (?:a |an )?/).map((g) => g.split(' ').filter((w) => w && !/^(?:card|cards|nonland|historic|permanent)$/.test(w))
    .map((w) => (/^non-?/.test(w) ? '!' + cap(w.replace(/^non-?/, '')) : cap(w))).join('+'));
  if (/\bhistoric\b/.test(words)) return 'Artifact|Legendary|Saga';
  if (/^(?:tapped )?permanent$|(?:^|[, ])permanent$/.test(words.trim()) && !/nonland/.test(words) && groups.every((g) => !g)) groups.push('Land');
  return [...new Set(groups)].join('|');
};

/** Karten von der Bibliothek direkt ins Spiel: Collected Company, Gishath, Aang. Siehe `Trigger.peek`. */
export function readLook(given: string): Trigger['peek'] {
  const e = given.replace(/cards? (and\/or|or) (an? )?(?=[a-z]+ cards?)/g, '$1 $2');
  if (/opponent (?:reveals|mills|exiles)|that player (?:reveals|mills)|each player (?:reveals|shuffles)|enchanted player|target player (?:reveals|mills)|its (?:controller|owner)|player's library/.test(e)) return undefined;
  const grave = /\bmills? |(?:rest|revealed this way that weren't[^.]*|others?) into your graveyard/.test(e);
  const limit = (s: string, x: number) => { const m = /mana value (\d+) or less/.exec(s); return m ? Number(m[1]) : /lesser mana value|mana value (?:x or less|less than)/.test(s) ? x : 99; };
  // Aufdecken, bis etwas Passendes kommt.
  const until = /(?:reveal|exile) cards from the top of your library until you (?:reveal|exile) (an?|x|that many|a number of|two|three) ([^.]*?) ?cards?\b([^.]*)\.([^\n]*)/.exec(e);
  if (until && /^[^"]*?(?:put|puts) (?:that card|it|those [^.]*|any number of those [^.]*|all [^.]*|one of [^.]*) onto the battlefield/.test(until[4]) && !/that many|sacrifice/.test(e.slice(0, until.index)))
    return [-1, kindsOf(until[2].replace(/ (?:of the chosen type|that shares.*)$/, '')), limit(until[3], 3), /^an?$/.test(until[1]) && !/for each/.test(until[3]) ? 1 : /^(?:two|three)$/.test(until[1]) ? num(until[1]) : 2];
  // Oberste Karte, wenn sie passt.
  const single = /(?:look at|reveal) the top card of your library\. (?:if (?:it's|that card is) (an?) ([^,.]*?) ?cards?\b([^,.]*), (?:you may )?put (?:it|that card) onto the battlefield)([^\n]*)/.exec(e);
  if (single && !/with mana value equal|by paying/.test(single[3])) return [1, kindsOf(single[2].replace(/ with.*$/, '')), limit(single[2] + single[3], 4), 1, ...(/(?:otherwise|if you don't|if that card isn't)[^.]*(?:into your hand|draw a card)/.test(single[4]) ? [1] : [])] as Trigger['peek'];
  const many = /(?:look at|reveals?|exiles?|mills?) (?:the top (\w+) cards|(that many|two|three|four|five|six|seven|eight|nine|ten|twenty|x) cards)(?: from the top)?(?: of your library)?\b([^\n]*)/.exec(e);
  if (!many || (!/library/.test(many[0]) && !/^mill/.test(many[0]))) return undefined;
  const put = /\b(?:put|puts|choose|return|reveal) (an?|one|any number of|up to \w+|all|each|two) ([^.]*?) ?cards?\b(?: each)?([^.]*?)(?:onto the battlefield|\. put (?:them|it|those cards) onto the battlefield)/.exec(many[3]);
  if (!put || /from (?:your hand|a graveyard|your graveyard)/.test(put[3]) || / into your hand| equal to the number/.test(put[2])) return undefined;
  const w = many[1] ?? many[2], n = NUM[w] ?? (/x is (?:this creature's|its|[\w',]+'s) power|that many/.test(many[0]) || w === 'that many' ? 0 : 5);
  const both = /and\/or/.test(put[2]) && /^an?$/.test(put[1]);
  const most = /any number|all|each/.test(put[1]) ? 9 : both ? 2 : num(put[1].replace('up to ', ''));
  return [n, kindsOf(put[2].replace(/ (?:of the chosen type|that share.*|with .*)$/, '')), limit(put[2] + put[3], 4), most, ...(/the rest into your hand/.test(many[3]) ? [1] : grave ? [2] : [])] as Trigger['peek'];
}

/** Zeilen, die eine Karte auf die Hand bringen oder spielbar machen. */
const HAND = /\bdraws? (?:an?|another|one|two|three|four|five|six|seven|ten|x|that|cards|half|\w+ cards|\w+ additional)\b|(?:into|to) your hand\b|into (?:their|its owner's) hands?\b|\byou may (?:play|cast) (?!an additional land|[^.]*from your hand|this card from your graveyard|(?:creature |this |artifact |noncreature )?(?:spells?|creatures?|card) as though)|\bexplores?\b|\blearn\b|\binvestigate\b|\bdiscover \d|\bcascade\b|\bdiscover x|become the monarch|take the initiative|\bventure into|\b(?:plot|foretell) |hideaway|conjure|perpetually|dredge|prepared/;
const spoken = (line: string) => HAND.test(line.replace(/each player may play the cards? they exiled/, 'you may play that card').replace(/(?:when(?:ever)?|if|unless) [^,.]*\bdraws?\b[^,.]*[,.]?/g, '').replace(/(?:each player's [^]*?|a player (?:casts|plays)[^,]*, )that player (?:may )?draws?/, 'you draw').replace(/(?:opponents?|its controller|that player|defending player) (?:may )?draws?[^.]*?(?=, then you draw|\.|$)/g, ''));
const gains = (line: string) => spoken(line.replace(/"[^"]*"/g, ''));

export interface Gift {
  /** Gibt die Karte überhaupt etwas auf die Hand? */
  any: boolean;
  /** Sofort beim Ausspielen. */
  now: boolean;
  /** So viele Karten beim Sterben. */
  last: number;
  cash?: Card['cash'];
  /** Zeilen mit aktivierten Fähigkeiten, die Karten bringen. */
  acts: string[];
}

/** Wann gibt ein Permanent seine Karte: beim Ausspielen, beim Sterben, gegen ein Opfer oder gar nicht? */
export function readGift(text: string, found: boolean): Gift {
  const out: Gift = { any: false, now: false, last: 0, acts: [] };
  const count = (l: string) => num(/draws? (\w+)/.exec(l)?.[1]);
  let head = '', level = 0;
  const lines = text.split('\n'), dumps = lines.map((l) => /^(?:[\w' ]+ — )?([^:"]*sacrifice (?:this|~)[^:"]*): (.*)/.exec(l)).find(Boolean);
  for (const raw of lines) {
    const line = raw.replace(/^[\w' ]{2,30} — /, '');
    const rung = /^((?:\{[^}]+\})+): level/.exec(line);
    if (rung) { level += price(rung[1]); continue; }
    if (!/^•/.test(line)) head = line;
    // Verliehene Fähigkeiten stehen in Anführungszeichen (Snake Umbra, Underworld Connections).
    if (line.includes('"') && !gains(line) && spoken(line)) { out.any = true; continue; }
    if (!gains(line) || (found && /\bdiscover\b|\bcascade\b/.test(line) && !/draw|hand/.test(line))) continue;
    const look = readLook(line);
    if (look && (look[4] === 1 || /if you don't, put a card/.test(line))) continue;
    out.any = true;
    const from = /^•/.test(line) ? head : line;
    const act = /^([^:"]*(?:\{|sacrifice|discard|pay |remove |tap |exile )[^:"]*): (.*)/.exec(from);
    if (/^(?:i|v)+(?:, (?:i|v)+)* — /.test(raw)) continue;
    if (act) {
      if (/from your graveyard|discard this card/.test(act[1])) continue;
      if (/(?:sacrifice|exile) (?:this|~)/.test(act[1])) { const back = /^add (?:one|\{\w\})/.test(act[2]) ? 1 : 0; out.cash ??= [Math.max(0, price(act[1]) - back), count(line), 0]; }
      else out.acts.push(line === from ? from : `${act[1]}: ${line}`);
    } else if (/^when this class becomes level/.test(from)) out.cash ??= [level, count(line), 1];
    else if (/^when(?:ever)? [^,]*\b(?:dies|leaves the battlefield|is put into [^,]*graveyard[^,]*)[^,]*,/.test(from)) {
      if (/enters or|enters and/.test(from)) out.now = true;
      out.last += /\bif\b/.test(line) && !/if you do/.test(line) ? 0 : count(line);
      const act2 = dumps && !gains(dumps[2]);
      if (act2 && !/enters/.test(from)) out.cash ??= [Math.max(0, price(dumps[1]) + price(/you may pay ((?:\{[^}]+\})+)/.exec(line)?.[1] ?? '') - (/^add (?:one|\{\w\})/.test(dumps[2]) ? 1 : 0)), 0, 0];
    } else if (/^(?:whenever|at the beginning)/.test(from) && !/enters|cast this spell/.test(from)) continue;
    else if (/^(?:cycling|[\w ]*cycling)/.test(from)) continue;
    else out.now = true;
  }
  return out;
}

/** Cycling: [Preis, '' = Karte ziehen, sonst die gesuchte Art]. */
export function readCycle(text: string): Card['cycle'] {
  const m = /(?:^|\n|, )(?:(basic land|[a-z]+?) ?)?cycling (?:—)?((?:\{[^}]+\})+)/.exec(text);
  if (!m) return undefined;
  const kind = /^(?:plains|island|swamp|mountain|forest|basic land|land|desert)$/.test(m[1] ?? '') ? 'Land' : cap(m[1] ?? '');
  return [price(m[2]), kind];
}

/** Wann sich eine doppelseitige Karte umdreht, siehe Card.shift. Ohne Angabe kommt die Rückseite nicht ins Spiel. */
export function readShift(front: string): number | undefined {
  const line = front.split('\n').find((l) => /\btransforms?\b|\bconvert\b|\bflip (?:it|this|[\w',]+)/.test(l));
  if (!line) return /\bdaybound\b/.test(front) ? -3 : undefined;
  const paid = /^(?:[\w' ]+ — )?((?:\{[^}]+\})+)[^:]*: /.exec(line) ?? /you may pay ((?:\{[^}]+\})+)/.exec(line);
  if (/three or more [\w ]*counters/.test(line)) return -3;
  if (paid && price(paid[1]) > 0) return price(paid[1]);
  if (/^when(?:ever)? (?:another|one or more other) [^,]*leaves? the battlefield/.test(line)) return 0;
  if (/^when(?:ever)? (?:another|a|one or more other) [^,]* (?:dies|die)\b/.test(line)) return 0.5;
  // Sobald die eigene Kreatur stirbt: ohne Gegenwehr nie.
  if (/^when(?:ever)? [^,]* dies\b/.test(line)) return undefined;
  return -2;
}

/** Was eine Karte außer Mana kostet oder verlangt, siehe die Felder in `Card`. */
export function readDues(text: string, type: string): Partial<Card> {
  const out: Partial<Card> = {};
  // Zusatzkosten: eine Kreatur oder ein Artefakt opfern. Mit Ausweg („or pay {3}{B}“) zählt es nicht.
  const given = /as an additional cost to cast this spell, sacrifice (?:an? |another )([\w ]+?)\./.exec(text) ?? /(?:^|\. )sacrifice a (creature)\. if you do, return the chosen/.exec(text);
  if (given && !/land|discard|pay|token/.test(given[1])) {
    const kinds: string[] = given[1].match(/artifact|creature|permanent/g) ?? [];
    if (kinds.length) out.offer = kinds.includes('permanent') ? 'Artifact|Creature' : kinds.map(cap).join('|');
  }
  // Chrome Mox und Mox Diamond kosten eine Handkarte, Mox Amber und Mox Opal brauchen ein Gegenstück im Spiel.
  if (/\bimprint — when this artifact enters, you may exile a nonartifact, nonland card from your hand/.test(text)) out.stake = 'Spell';
  if (/if this artifact would enter, you may discard a land card instead/.test(text)) out.stake = 'Land';
  if (/\{t\}: add one mana of any color among legendary creatures and planeswalkers you control/.test(text)) out.ready = [1, 'Legend'];
  if (/^metalcraft — \{t\}: add/m.test(text)) out.ready = [3, 'Artifact'];
  const ages = /(?:^|\n)cumulative upkeep[ —]*((?:\{[^}]+\})+)/.exec(text);
  if (ages && !/Land/.test(type)) out.ages = price(ages[1]);
  if (/search your library for [^\n]*(?:put (?:that card|the card|it|them) on top|put (?:that card|the card|it) on top of your library)/.test(text) && !/into your hand/.test(text)) out.atop = 1;
  const stow = /then put (two|a|one) cards? from your hand on(?: the)? (?:top|bottom) of your library/.exec(text);
  if (stow && !/Planeswalker/.test(type)) out.stow = num(stow[1]);
  return out;
}

/** Karten, die aus dem eigenen Graveyard auf die Hand kommen: [Arten, Anzahl]. */
export function readRecall(e: string): [string, number] | undefined {
  const m = /return (?:up to )?(two |three |one )?(?:other )?target ([^.]*?) ?cards?(?: with mana value (\d+) or less)? from your graveyard to your hand/.exec(e);
  if (!m || /\bland\b|name|type/.test(m[2])) return undefined;
  const kinds = m[2] === 'permanent' || m[2] === 'nonland permanent' ? '!Instant+!Sorcery' : m[2].split(/,? (?:or|and\/or) |, /).filter(Boolean).map((k) => k.split(' ').filter((w) => !/^(?:nonland|legendary)$/.test(w)).map((w) => (w.startsWith('non') ? '!' + cap(w.slice(3)) : cap(w))).join('+')).join('|');
  return [kinds.replace('+Permanent', '').replace('Historic', 'Artifact|Legendary|Saga'), num(m[1]?.trim())];
}
