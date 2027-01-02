import { readAnswers } from './answers';
import { readKill, readTheft } from './strikes';
import { readDrip } from './drip';
import { readCycle, readDues, readGift, readShift } from './gives';
import type { Card, GcKind } from '../types';
import { usualCost } from '../data/manaCost';
import { readBackground, readEarned, readHunt, readOneShot, readProbe, readRare, readSpells, readX, readStar, readTeam, readWalk, price } from './triggers';
import { readLock, staxLevel, tapsOwn } from './stax';

/** Ausschnitt eines Scryfall-Kartenobjekts. */
export interface RawCard {
  loyalty?: string;
  id?: string;
  artist?: string;
  oracle_id?: string;
  name: string;
  cmc?: number;
  mana_cost?: string;
  type_line?: string;
  oracle_text?: string;
  power?: string;
  toughness?: string;
  color_identity?: string[];
  produced_mana?: string[];
  keywords?: string[];
  game_changer?: boolean;
  legalities?: Record<string, string>;
  layout?: string;
  edhrec_rank?: number;
  card_faces?: { name: string; mana_cost?: string; type_line?: string; oracle_text?: string; power?: string; toughness?: string; artist?: string; loyalty?: string }[];
}

/** Offizielle Einteilung der Game Changer vom 14.12.2026. Neue Karten fallen auf eine Schätzung zurück. */
const GC_KINDS: Record<Exclude<GcKind, 'other'>, string[]> = {
  disruption: ['Aura Shards', 'Braids, Cabal Minion', 'Cyclonic Rift', 'Drannith Magistrate', 'Farewell', 'Fierce Guardianship',
    'Force of Will', 'Glacial Chasm', 'Grand Arbiter Augustin IV', 'Humility', 'Narset, Parter of Veils', 'Notion Thief',
    'Opposition Agent', 'Orcish Bowmasters', "Teferi's Protection", 'Tergrid, God of Fright', 'The Tabernacle at Pendrell Vale'],
  tutor: ['Crop Rotation', 'Demonic Consultation', 'Demonic Tutor', 'Enlightened Tutor', 'Entomb', 'Gamble', 'Gifts Ungiven',
    'Imperial Seal', 'Intuition', 'Mystical Tutor', 'Natural Order', 'Survival of the Fittest', 'Tainted Pact', 'Vampiric Tutor',
    'Worldly Tutor'],
  advantage: ["Bolas's Citadel", 'Field of the Dead', 'Griselbrand', "Jeska's Will", 'Mana Drain', 'Necropotence', 'Rhystic Study',
    'Seedborn Muse', 'Smothering Tithe', 'Sylvan Primordial', 'The One Ring'],
  fastmana: ['Ancient Tomb', 'Chrome Mox', "Gaea's Cradle", 'Gemstone Caverns', 'Grim Monolith', "Lion's Eye Diamond", 'Mana Vault',
    "Mishra's Workshop", 'Mox Amber', 'Mox Diamond', 'Mox Opal', "Serra's Sanctum"],
  combo: ['Ad Nauseam', 'Displacer Kitten', "Thassa's Oracle", 'Underworld Breach'],
};

/** Vom Tag „mass-land-denial“ erfasst, treffen aber nicht regelmäßig vier oder mehr Länder pro Person. */
const NOT_MLD = new Set(['Break the Ice', 'Destructive Flow', 'Drought', 'Earthlink', 'Gilt-Leaf Archdruid', 'Illusionary Terrain',
  'Price of Glory', 'Raiding Party', 'Rakdos the Defiler', 'Razing Snidd', 'Rumbling Crescendo', 'Shivan Harvest',
  'Stoneshaker Shaman', 'Tainted Aether', "Tsabo's Web", 'Whims of the Fates', 'Curse of the Cabal', 'Storm Cauldron', 'Pox', 'Pox Plague']);

const num = (w: string | undefined) =>
  ({ x: 3, a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, thirteen: 13 } as Record<string, number>)[w ?? ''] ??
  (Number(w) || 1);

function gcKind(name: string, c: Partial<Card>): GcKind {
  for (const [kind, names] of Object.entries(GC_KINDS)) if (names.includes(name.split(' // ')[0])) return kind as GcKind;
  if (c.ramp || c.burst || (c.land && c.makes)) return 'fastmana';
  return c.tutor ? 'tutor' : c.draw ? 'advantage' : c.stax || c.counter ? 'disruption' : 'other';
}

/** Schutz ohne Spontanzauber-Tag: Ziele umlenken, Gegner zum Schweigen bringen, das Team oder eine Kreatur schützen. */
function shield(text: string, isSpell: boolean, speed: number): number {
  const grants = /\b(?:hexproof|indestructible|shroud|protection from)\b/;
  if (/choose new targets for target|change (?:the|a) targets? of target/.test(text)) return isSpell ? speed : 0.8;
  if (/your opponents can't cast (?:noncreature )?spells (?:this turn|during your turn)|during (?:your turn|combat), your opponents can't cast/.test(text)) return isSpell ? speed : 1;
  const team = /(?:^|\n|: |, |\. )[^.\n:"]*\b(?:creatures|permanents|artifacts|enchantments|planeswalkers|commanders?) you control (?:each )?(?:have|has|gain) ([^.\n"]*)/.exec(text);
  if (team && grants.test(team[1])) return isSpell ? speed : 1;
  if (isSpell) return 0;
  const one = /(?:^|\n)[^.\n:]*: [^.\n]*target [^.\n]*you control gains? ([^.\n]*)/.exec(text);
  if (one && grants.test(one[1])) return 0.8;
  return /(?:^|\n)[^.\n]*spells you control can't be countered/.test(text) ? 0.5 : 0;
}

/** Übersetzt Regeltext und Scryfall-Tags (samt Obertags) in Bewertungsmerkmale. */
const KEYWORDS = /^(?:flying|first strike|deathtouch|vigilance|trample|menace|reach|flash|defender|indestructible|hexproof(?: from [\w ]+)?|shroud|fear|intimidate|skulk|shadow|horsemanship|haste|lifelink|wither|flanking|changeling|partner|[a-z]+walk|ward(?: |—).*|protection from .*|enchant .*|equip(?: |—).*)$/;
/** Sätze, die ohne Gegner nichts bewirken: Ausweichen, Schutz, Flash für andere Karten, Graveyard-Hate, Scry. */
const QUIET = [
  /can't (?:be blocked|block|be regenerated|be countered|gain life|be the target)/, /can block /, /blocks? (?:only|each|if able)/, /regenerate/, /prevent (?:all|the next)[^.]* damage/, /\bprevent that damage/,
  /as though (?:they|it) had flash/, /^you have hexproof/, /(?:have|has|gains?) (?:(?:flying|first strike|deathtouch|vigilance|trample|menace|reach|indestructible|hexproof|shroud|fear|lifelink|horsemanship|ward \{\d\}|[a-z]+walk|protection from [\w ]+)(?:,? and |, |$| until end of turn))+$/,
  /isn't a creature$/, /remove target attacking creature/, /^when(?:ever)? [^,]* blocks?\b/, /^creatures your opponents control/, /target opponent gains control/, /^players can't/, /^you can't/, /choose a color$/, /^all damage that would be dealt to you/,
  /exile (?:target player's|all|each opponent's|target card from an?|all cards from (?:all|target player's)) graveyards?/, /^(?:[^.]*, )?scry \d$/, /^look at the top card of your library/, /tapped$/, /^as [^,]* enters, choose/, /goad/, /damage isn't removed|legend rule/,
];
/** Hat die Karte nur solche Sätze? Kosten und Auslöser davor spielen dann keine Rolle. */
const silent = (text: string) => text.split('\n').every((line) => !line.trim() || line.split(/(?:,|;) /).every((w) => KEYWORDS.test(w.trim())) || line.split(/\. ?/).filter(Boolean).every((s) => QUIET.some((q) => q.test(s))));

export function categorize(raw: RawCard, tags: Set<string> = new Set()): Card {
  const faces = raw.card_faces ?? [];
  const front = faces[0];
  // The Prismatic Bridge: Wer Esika spielt, will die Rückseite, die jede Runde eine Kreatur bringt.
  if (raw.layout === 'modal_dfc' && /at the beginning of your upkeep, reveal cards from the top of your library until you reveal a creature/i.test(faces[1]?.oracle_text ?? '')) {
    const { type_line, mana_cost, oracle_text } = faces[1];
    const c = categorize({ ...raw, layout: 'normal', card_faces: undefined, type_line, mana_cost, oracle_text, cmc: price(mana_cost ?? '') }, tags);
    delete c.ramp; delete c.makes;
    return { ...c, alt: faces.map((f) => f.name ?? ''), cmd: 1 };
  }
  // Rückseite als Land: Dann beschreibt nur die Vorderseite den Zauber.
  const orLand = faces.length === 2 && /\bLand\b/.test(faces[1].type_line ?? '') && !/\bLand\b/.test(front?.type_line ?? '') && !/transform/i.test(raw.layout ?? '');
  // Geteilte Karten und Räume: Gespielt wird die günstigere Hälfte.
  const halves = raw.layout === 'split' && faces.length === 2 ? faces.map((f) => price(f.mana_cost ?? '')) : null;
  const half = halves ? faces[halves[1] < halves[0] ? 1 : 0] : undefined;
  let text = (half?.oracle_text ?? raw.oracle_text ?? (orLand ? faces.slice(0, 1) : faces).map((f) => f.oracle_text ?? '').join('\n')).toLowerCase()
    .replace(/\([^)]*\)/g, '')
    // Alte Formulierung für „dies“.
    .replace(/(?:is|are) put into (?:a|your) graveyard from the battlefield/g, 'dies')
    // Ein d20 ergibt im Schnitt zehn (Ancient Copper Dragon und Co.).
    .replace(/roll a d20\. (you create|draw)( a number of)? ((?:(?!equal)[^.])*?) equal to the result/g, (_, verb: string, _n, what: string) => `${verb} ten ${what}`);
  const type = raw.type_line ?? front?.type_line ?? '';
  const lent = /Background/.test(type) ? readBackground(text) : undefined;
  if (lent) text = lent.text;
  const frontType = type.split(' // ')[0];
  const cost = half?.mana_cost || raw.mana_cost || front?.mana_cost || '';
  const mv = halves ? Math.min(...halves) : raw.cmc ?? 0;
  const isLand = /\bLand\b/.test(frontType);
  const isCreature = /Creature/.test(frontType);
  const isInstant = /Instant/.test(frontType) || (raw.keywords ?? []).includes('Flash');
  const isSpell = /Instant|Sorcery/.test(frontType);
  const has = (...t: string[]) => t.some((x) => tags.has(x));
  const free = /rather than pay (this spell's|its) mana cost|without paying (this spell's|its) mana cost/.test(text) &&
    /if .*(commander|turn)|you may (exile|pay|discard|return)/.test(text);
  /** Billig und schnell ist mehr wert. */
  const speed = Math.max(0.5, Math.min(1.5, (free ? 1.5 : 1.35 - mv * 0.12) + (isInstant ? 0.15 : 0)));

  const c: Card = {
    id: raw.oracle_id ?? raw.name,
    name: raw.name,
    mv,
    pips: (cost.match(/\{([WUBRG])\}/g) ?? []).map((s) => s[1]).join(''),
    type: frontType,
    ci: (raw.color_identity ?? []).join(''),
  };
  const printed = cost.split(' // ')[0];
  if (!isLand && printed !== usualCost(mv, c.pips)) c.cost = printed;
  if (faces.length && raw.name.includes(' // ')) c.alt = faces.map((f) => f.name);
  const power = Number(raw.power ?? front?.power);
  const naps = cost ? null : /^suspend (\d+)—((?:\{[^}]+\})+)/m.exec(text);
  if (naps) c.suspend = [Number(naps[1]), (naps[2].match(/\{[^}]+\}/g) ?? []).reduce((x, s) => x + (Number(s.slice(1, -1)) || (s === '{0}' ? 0 : 1)), 0)];
  if (isCreature) c.power = Number.isFinite(power) ? power : 2;
  const star = isCreature ? readStar(text) : undefined;
  if (star) { c.star = star.star; if (star.base !== undefined) c.power = star.base; }
  // Schlafende Kreaturen: Götter ohne genug Devotion, The Ancient One, Arixmethes (fünf Zauber später, also etwa bei sieben Ländern).
  const faith = /as long as your devotion to ([a-z ]+) is less than (\w+), [^.\n]* isn't a creature/.exec(text);
  const grave = /can't attack(?: or block)? unless there are (\w+) or more [\w ]*cards in your graveyard/.exec(text);
  const nap: [string, number] | null = faith ? [`pips:${[...'WUBRG'].filter((_, i) => faith[1].includes(['white', 'blue', 'black', 'red', 'green'][i])).join('')}`, num(faith[2])]
    : grave ? ['mine', num(grave[1])] : /enters tapped with five slumber counters/.test(text) ? ['Land', 7] : null;
  if (isCreature && nap && c.power && !star) { c.star = [nap[0], 1]; c.sleeps = [nap[1], c.power]; c.power = 0; }
  const phy = (raw.mana_cost ?? front?.mana_cost ?? '').match(/\/P\}/g)?.length;
  if (phy) c.phy = phy;
  const butt = Number(raw.toughness ?? front?.toughness) - power;
  if (isCreature && butt > 0) c.butt = butt;
  const legendary = /Legendary/.test(frontType);
  if ((legendary && (isCreature || /Vehicle|Spacecraft/.test(frontType))) || /can be your commander/.test(text)) c.cmd = 1;
  if (/Background/.test(frontType)) c.cmd = 1;
  const partner = /(?:^|\n)partner with ([^(\n]+)|(?:^|\n)partner(?:—([^(\n]+))?|(?:^|\n)(friends forever|choose a background|doctor's companion)/i.exec(raw.oracle_text ?? front?.oracle_text ?? '');
  if (/Background/.test(frontType)) c.partner = 'background';
  else if (/Time Lord Doctor/.test(frontType)) c.partner = 'doctor';
  else if (partner) c.partner = partner[1] ? `with:${partner[1].trim()}` : partner[3] ? (/background/i.test(partner[3]) ? 'choose' : /doctor/i.test(partner[3]) ? 'companion' : 'friends forever') : partner[2]?.trim().toLowerCase() ?? 'any';

  if (orLand) c.orLand = 1;

  const makes = (raw.produced_mana ?? []).filter((m) => 'WUBRG'.includes(m)).join('');
  if (makes) c.makes = makes;

  if (isLand) {
    c.land = 1;
    if (/enters (the battlefield )?tapped/.test(text)) {
      c.tapped = /unless|you may pay|if you (don't|control)/.test(text) ? 0.5 : 1;
    }
    if (/search your library for a[^.]*(land|plains|island|swamp|mountain|forest)[^.]*battlefield/.test(text)) {
      c.makes = 'WUBRG';
      if (/sacrifice this land/.test(text)) c.fetch = 1;
      if (/onto the battlefield tapped/.test(text)) c.tapped = /untap that land/.test(text) ? 0.5 : 1;
    }
  }

  // Mana
  const taps = text.match(/\{t\}[^:\n]*: add ([^.\n]*)/);
  // Signets kosten selbst ein Mana, „{W}, {U}, or {B}“ gibt nur eines davon.
  const symbols = taps ? (taps[1].split(/, | or /)[0].match(/\{[^}]+\}/g) ?? []).length : 0;
  const fee = taps ? /(?:^|\n|— |")((?:\{[^}t]+\})+), $/.exec(text.slice(0, taps.index)) : null;
  const upkeep = fee ? (fee[1].match(/\{[^}]+\}/g) ?? []).reduce((x, s) => x + (Number(s.slice(1, -1)) || 1), 0) : 0;
  if (!isLand) {
    const sacrifices = /sacrifice (this artifact|this creature|this token|~)/.test(text) || (taps && /sacrifice/.test(taps[0]));
    // Tinder Wall und Blood Pet opfern sich für Mana. Das gibt es einmal, nicht in jedem Turn.
    const once = taps || isSpell ? null : /^([^:"\n]*\bsacrifice (?:~|this \w+)[^:"\n]*): add ([^.\n]*)/m.exec(text);
    const store = (n: number) => { if (n > 0) { c.spare = n; c.ramp = 1; c.flow = 1; } };
    if (/^exile (?:this card|~) from your hand: add \{/m.test(text)) { c.burst = 1; c.exile = 1; }
    else if (taps && !isSpell) {
      const out = Math.max(symbols - upkeep, /for each color among permanents you control/.test(text) ? 2 : 0, /two mana|two/.test(taps[1]) ? 2 - upkeep : 0, /three mana/.test(taps[1]) ? 3 : upkeep && !/for each|x mana|that much|equal to/.test(taps[1]) ? 0 : 1);
      // Lion's Eye Diamond: Mit dem Mana lässt sich aus der leeren Hand nichts mehr spielen, es zählt nur in Combos.
      if (/discard your hand/.test(taps[0])) delete c.makes;
      else if (sacrifices && /, sacrifice[^:]*: add/.test(text)) { if (out > mv) c.burst = out - mv; else store(out); }
      else if (out) c.ramp = out;
      if (/doesn't untap during your untap step/.test(text)) { c.ramp = undefined; c.burst = Math.max(1, out - mv); }
    } else if (once) {
      const price = (once[1].match(/\{[^}]+\}/g) ?? []).reduce((x, s) => x + (Number(s.slice(1, -1)) || 1), 0);
      if (/discard your hand/.test(once[1])) delete c.makes;
      else store((/^(one|two|three) mana/.test(once[2]) ? num(once[2].split(' ')[0]) : (once[2].split(/, | or /)[0].match(/\{[^}]+\}/g) ?? []).length) - price);
    } else if (isSpell && /\badd \{|add (one|two|three|four|five|six|seven|x) mana|create .*treasure/.test(text) && has('ritual')) {
      // Jeska's Will trifft die vollste Hand, Mana Geyser die Länder von drei Gegnern.
      const each = /for each card in target opponent's hand/.test(text) ? 6 : /for each tapped land your opponents control/.test(text) ? 9 : undefined;
      c.burst = Math.max(1, (each ?? text.match(/add ((\{[^}]+\})+)/)?.[1].match(/\{/g)?.length ?? mv + 1) - mv);
    } else if (/search your library for[^.]*(land|plains|island|swamp|mountain|forest) cards?[^.]*(put|onto)[^.]*battlefield/.test(text)) {
      c.ramp = /up to two|two basic/.test(text) && !/other into your hand|the other|one onto the battlefield(?: tapped)? and the rest/.test(text) ? 2 : 1;
      if (!/whenever|at the beginning of/.test(text)) c.lays = c.ramp;
      // Harrow und Co. opfern dafür ein Land.
      if (c.ramp === 2 && /sacrifice a land/.test(text)) c.ramp = 1;
    } else if (has('ramp') && !(orLand && !/add \{|add \w+ mana|land card|treasure/.test(text))) {
      c.ramp = 1;
    }
  } else if (taps) {
    if (symbols - upkeep >= 2 && !/spend this mana only/.test(text)) c.ramp = symbols - upkeep - 1;
    else if (/for each/.test(taps[1])) c.ramp = 2;
  }

  if (c.ramp && /for each color among permanents you control, add one mana/.test(text)) c.ramp = 2;

  if (/lands you control (?:have "\{t\}: add one mana of any color|are every basic land type)|you may spend mana as though it were mana of any color(?: to cast spells)?[.\n]/.test(text)) c.rainbow = 1;

  // Suchen (Landsuche zählt als Ramp)
  if ([...tags].some((t) => /^tutor-(card|creature|artifact|enchantment|instant|sorcery|permanent|legendary|planeswalker)/.test(t) && t !== 'tutor-artifact-land')) {
    c.tutor = (has('tutor-card') ? 1 : 0.6) * (mv >= 5 ? 0.6 : 1);
  } else if (GC_KINDS.tutor.includes(raw.name)) c.tutor = 0.8;
  const hunt = c.tutor && !isLand ? readHunt(text, isSpell) : undefined;
  if (hunt) c.hunt = hunt;
  else if (c.tutor && isSpell && /search your library for two cards\. put one into your hand/.test(text)) c.hunt = ['', 99, 0, 1];

  // Kartenvorteil
  if (!isLand && has('card-advantage')) {
    const m = /(?:draw|(?:target|each) player draws) (two|three|four|five|six|seven|x|that many) (additional )?cards?/.exec(text);
    if (!isSpell && has('draw-engine', 'repeatable-draw', 'repeatable-card-advantage', 'repeatable-impulsive-draw')) c.draw = 1.5;
    else if (m) c.draw = Math.min(2, num(m[1]) / 2);
    else if (has('burst-draw', 'wheel')) c.draw = 1.5;
    // Karten aus dem Exil, nur in diesem Zug spielbar.
    else if (isSpell && /exile the top three cards of your library[^.]*\. you may play them this turn/.test(text)) c.draw = 1;
    else c.draw = 0.35;
  }

  // Interaktion
  // Commandeer stiehlt den Zauber, statt ihn zu kontern.
  const taken = isSpell && /(?:^|\n)gain control of target (noncreature )?spell/.exec(text);
  if ((has('counterspell') || taken) && !isLand) c.counter = speed;
  if (taken && taken[1]) c.bars = 'Noncreature';
  if (has('sweeper') && !isLand) c.wipe = speed;
  if (has('removal') && !isLand && !c.wipe && !c.counter) c.removal = isSpell ? speed : speed * 0.7;
  const hits = has('removal-artifact', 'removal-enchantment', 'removal-permanent', 'removal-nonland', 'removal-noncreature') ||
    /(destroy|exile|return) [^.]*(artifact|enchantment|permanent)/.test(text);
  // Path to Exile und Ähnliches gibt dem Gegner Länder.
  // Mana nur für Fähigkeiten bezahlt keine Zauber.
  if (/spend this mana only to activate (?!an ability or cast)/.test(text)) { delete c.ramp; delete c.burst; }
  if (isSpell && c.removal) delete c.ramp;
  if ((c.removal || c.wipe) && hits) c.hitsStax = 1;
  if (!isLand && isInstant && has('protection') && !c.removal && !c.counter) c.protect = speed;

  // Spezielles
  if (has('extra-turn')) c.extraTurn = 1;
  if (isSpell && /take an extra turn after this one\. at the beginning of that turn's end step, you lose the game/.test(text)) c.fortune = 1;
  if (isSpell && /lands you control gain "sacrifice this land: add/.test(text)) c.filth = 1;
  if (isLand && /when you play another land, sacrifice (?:this land|~)/.test(text)) c.brittle = 1;
  if (has('mass-land-denial') && !/Planeswalker/.test(type) && !NOT_MLD.has(raw.name)) c.mld = 1;
  const stax = staxLevel(raw.name, text, tags, isSpell);
  if (stax) c.stax = stax;
  const lock = isSpell || /Saga/.test(type) ? undefined : readLock(text);
  if (lock && (stax || lock.hush || lock.dazed || lock.hollow)) c.lock = lock;
  if (!isLand && !isSpell && tapsOwn(text)) c.stills = 1;
  if (/discard your hand, sacrifice [^:\n]*: add three mana/.test(text)) c.lion = 1;
  if (/you win the game|(?<!you |don't |would )loses? the game/.test(text.replace(/whenever (?:an opponent|a player) loses the game/g, '')) && !/can't (win|lose)/.test(text)) c.finisher = 1;
  else if (/creatures you control (get|gain|have)[^.]*\+(x|[3-9])\/\+(x|[3-9])|additional combat phase|double (the )?(power|damage)|deals? double/.test(text)) c.finisher = 0.7;
  else if (/each opponent loses (x|that much|\d+) life/.test(text)) c.finisher = 0.35;

  // Planeswalker: Die Fähigkeiten mit Loyalität liest readWalk, der Rest wird gelesen wie bei jeder Karte.
  if (/Planeswalker/.test(type)) {
    const walk = /Planeswalker/.test(frontType) ? readWalk(text, Number(raw.loyalty ?? front?.loyalty)) : undefined;
    if (walk) {
      c.walk = walk;
      if (c.ramp && walk[1].some(([, e]) => e.coins)) c.flow = 1;
    }
    text = text.split('\n').filter((l) => !/^[+\u2212-]?(?:\d+|x): /.test(l)).join('\n');
  }

  // Spielfeld-Wachstum
  // Was Kosten hat oder in Anführungszeichen steht, kommt nicht von selbst.
  // Was erst die verwandelte Rückseite macht, bringt die Kreatur beim Ausspielen nicht mit.
  const fore = raw.layout === 'transform' && isCreature && front?.oracle_text ? front.oracle_text.toLowerCase().replace(/\([^)]*\)/g, '') : text;
  const given = isSpell ? text : fore.split('\n').filter((l) => !/^(?:[^{:."]*\u2014 |\d+\+ \| )?(?:when [^,]*\b(?:dies|leaves)\b(?<!enters[^,]*),|(?:\{[^t}]+\}|\{t\}, |sacrifice |remove |exile |discard |pay |tap |return )[^:."]*:)/.test(l)).join('\n').replace(isCreature ? /"[^"]*"/g : /$^/g, '');
  const token = /create (a|two|three|four|five|six|seven|eight|ten|thirteen|x|that many) (tapped )?(\d+)\/\d+/.exec(given);
  // Ob ein Token jede Runde kommt, sagt seine eigene Zeile, nicht der Rest der Karte.
  const before = token ? given.slice(0, token.index).split('\n') : [];
  // Ein Punkt von „choose one“ gehört zur Zeile darüber.
  const source = token ? before[/^•/.test(before.at(-1)!) ? before.findLastIndex((l) => !/^•/.test(l)) : before.length - 1] ?? '' : given;
  const repeats = /whenever|at the beginning of|\{t\}:/.test(source) && !isSpell;
  if (token) {
    if (!repeats) c.bodies = Math.min(13, num(token[1]));
    const made = num(token[1]) * Math.min(6, Number(token[3]) || 1);
    if (repeats) { if (!/if your life total is/.test(source)) c.grow = Math.min(4, made); }
    else if (!isCreature) c.power = Math.min(26, made);
    else c.power = (c.power ?? 0) + Math.min(6, made);
  } else if (repeats && /\+1\/\+1 counters? on/.test(text)) c.grow = 1;
  const servos = isCreature && !token ? Number(/(?:^|\n|, )fabricate (\d)/.exec(text)?.[1] ?? 0) : 0;
  if (servos) {
    c.power = (c.power ?? 0) + servos;
    // Zählt die Karte ihre eigene Stärke, sind die Marken besser als die Servos.
    if (/this creature's power/.test(text)) c.marks = servos; else { c.bodies = servos; c.kin = 'Servo Artifact'; }
  }
  const army = /(?:^|\n|[.,:] )amass (?:\w+ )?(\d+|x)/.exec(text);
  if (army && !token && !repeats) { c.bodies = 1; c.power = (c.power ?? 0) + (army[1] === 'x' ? 3 : Number(army[1])); c.kin = 'Army'; }
  else if (repeats && /each opponent loses/.test(text)) c.grow = 1.5;

  // Eintrittsfähigkeiten
  const dig = /when(?:ever)? [^.]*?\benters\b[^.]*, (?:look at|reveal) the top (\w+) cards of your library\. (?:you may )?put (?:a|an|all|any number of) (?:([a-z]+) )?(?:creature|permanent) cards?(?: with mana value (\d+) or less)?[^.]*onto the battlefield/.exec(text);
  if (dig) c.dig = [num(dig[1]), dig[3] ? Number(dig[3]) : 99, (dig[2] ?? '').replace(/^\w/, (x) => x.toUpperCase()), ...(/put (?:all|any number)/.test(dig[0]) ? [9] : [])] as Card['dig'];
  if (isCreature && /enters? (?:the battlefield )?(?:tapped )?as a copy of (?:any|a|another)[^.]*(?:creature|permanent)/.test(text)) c.clone = 1;
  if (has('flicker-creature', 'flicker-permanent', 'flicker-nonland') && !isLand) c.flicker = !isSpell && /at the beginning of|\}: exile|whenever [^.]*attacks/.test(text) ? 2 : 1;
  const cap = (x = '') => x.trim().replace(/^\w/, (y) => y.toUpperCase());
  const freebie = /whenever you cast an? (?:(\w+) )?spell(?: from your hand)?, exile cards from the top of your library until you exile an? [^.]*lesser mana value\. you may cast/.exec(text);
  if (freebie) c.freebie = cap(freebie[1]);
  const swell = /(?:^|\n|, )(?:other )?(\w+ )?creatures you control get \+x\/\+x, where x is the number of (?:\w+ )?creatures you control/.exec(text);
  if (swell && !isSpell) c.swell = cap(swell[1]);
  if (/(?:permanent|creature|\w+ you control)\b[^.\n]*\bentering\b[^.\n]*triggers an additional time/.test(text) && !/a land entering/.test(text)) c.doubles = 1;
  if (/whenever (?:a|another|one or more other)[^.]*(?:creature|permanent)s?[^.]* enters?[^.]*, [^.]*(?:each opponent loses|damage to (?:each opponent|any target|target)|each opponent mills|target opponent loses)/.test(text)) c.etbPayoff = 1;

  if (/(?:your library has no cards in it|equal to the number of cards in your library),? (?:then )?you win the game/.test(text)) c.deckout = 1;
  if (/is put into a graveyard from anywhere, (?:its owner shuffles|shuffle) (?:their|your) graveyard into (?:their|your) library/.test(text)) c.reshuffles = 1;

  Object.assign(c, readTeam(text, raw.name, isSpell), isLand ? {} : readSpells(text, isSpell));
  Object.assign(c, isSpell ? readOneShot(text) : readRare(text, raw.name, c));
  if (c.onslaught) c.finisher = Math.max(c.finisher ?? 0, 0.7);
  if (lent?.gear) c.gear = lent.gear;
  if (c.bolster && c.bolster[2] < 0) c.bolster[2] = c.mv;
  if (!/Creature/.test(c.type)) { delete c.swift; delete c.double; delete c.infect; delete c.fire; }
  // Ab 30 oder 40 Leben stärker: In Commander gilt das von Anfang an.
  const hale = /as long as you have (\d+) or more life, [^.\n]*?(creatures you control get|gets) \+(\d+)\/\+\d+/.exec(text);
  if (hale && Number(hale[1]) <= 40) { if (hale[2] === 'gets') { if (isCreature) c.power = (c.power ?? 0) + Number(hale[3]); } else c.anthem ??= Number(hale[3]); }
  if (c.relands) { delete c.lays; c.ramp = 1; c.flow = 1; }
  // Mana aus Kreaturen und reine Farbkorrektur sind kein eigenes Ramp.
  if (!isLand && (c.lends || /(?:^|\n)(?:other )?(?:lands|permanents) you control have "\{t\}: add one mana/.test(text)) && !/(?:^|\n)\{t\}[^\n"]*: add/.test(text)) delete c.ramp;
  // Mana über Schätze oder zusätzliche Länder statt jeden Zug von selbst.
  if (!isLand && (!taps || isSpell || /create/.test(taps[0])) && (c.acres || c.stash || c.relight || c.trig?.some((t) => t.coins || t.lay))) { c.ramp ??= 1; c.flow = 1; delete c.lays; }
  // Die grobe Token-Schätzung weicht der genauen Zahl.
  if (c.sprout) { if (isCreature) c.power = Number.isFinite(power) ? power : 2; else delete c.power; delete c.bodies; delete c.flock; }
  if (raw.layout === 'adventure' || /exile [^.]*\.[^\n]*(?:you may (?:play|cast)|may be cast)|\b(?:foretell|plot|suspend|airbend|cascade|discover|warp)\b|hideaway/.test(text)) c.impulse = 1;
  // Eine Saga wirkt Kapitel für Kapitel, nicht auf einmal.
  if (c.saga && !/Saga/.test(c.type)) delete c.saga;
  if (c.saga) {
    if (/then return it to the battlefield transformed/.test(text)) c.flips = Number(raw.card_faces?.[1]?.power) || 0;
    for (const k of ['grow', 'bodies', 'raise', 'rout', 'strip', 'mill', 'burn', 'now', 'toss'] as const) delete c[k];
    if (!isCreature) delete c.power;
    if (!isLand && c.ramp) { c.flow = 1; delete c.lays; }
  }
  // Räume: Die zweite Tür öffnet man später für ihre eigenen Kosten.
  if (half && /Room/.test(type)) {
    const door = faces[half === front ? 1 : 0], open = (door.oracle_text ?? '').toLowerCase().replace(/\([^)]*\)/g, ''), toll = price(door.mana_cost ?? '');
    const { trig, sinks } = readTeam(open, raw.name, false), gift = /when you unlock this door, draw (\w+) cards?(, then discard a card)?/.exec(open);
    for (const e of [...(trig ?? []), ...(sinks ?? []).map((s) => s[2])]) e.back = 1;
    if (trig) (c.trig ??= []).push(...trig);
    if (sinks) (c.sinks ??= []).push(...sinks);
    if (trig || sinks) c.shift = toll;
    if (gift) c.cash = [toll, num(gift[1]) - (gift[2] ? 1 : 0), 1];
  }
  // Die Rückseite gilt erst nach dem Umdrehen, bei Karten mit zwei spielbaren Seiten zählt die Vorderseite.
  if (faces.length === 2 && !orLand && /transform|flip|modal_dfc/.test(raw.layout ?? '') && c.flips === undefined) {
    const side = (i: number) => (faces[i].oracle_text ?? '').toLowerCase().replace(/\([^)]*\)/g, '').replace(/(?:is|are) put into (?:a|your) graveyard from the battlefield/g, 'dies');
    const face = side(0), first = readTeam(face, raw.name, isSpell), known = new Set([...(first.trig ?? []), ...(first.sinks ?? []).map(([, , e]) => e)].map((e) => JSON.stringify(e)));
    const turn = readShift(face), behind = (e: object) => !known.has(JSON.stringify(e));
    if (c.trig?.some(behind) || c.sinks?.some(([, , e]) => behind(e))) {
      if (turn === undefined) { c.trig = c.trig?.filter((t) => !behind(t)); c.sinks = c.sinks?.filter(([, , e]) => !behind(e)); }
      else { c.shift = turn; for (const e of [...(c.trig ?? []), ...(c.sinks ?? []).map((s) => s[2])]) if (behind(e)) e.back = 1; if (turn >= 1) c.sinks = c.sinks?.filter(([p, , e]) => e.back || p !== turn || e.cards || e.coins || e.bodies); }
      if (!c.trig?.length) delete c.trig;
      if (!c.sinks?.length) delete c.sinks;
    }
  }
  if (!isCreature) delete c.rises;
  if (c.rises?.[0] === -1) c.rises[0] = c.mv;
  if (!isLand && silent(text)) c.idle = 1;
  // Light-Paws sucht in der Simulation selbst.
  if (c.weaves && c.trig) { c.trig = c.trig.filter((t) => t.of !== 'Aura'); if (!c.trig.length) delete c.trig; }
  // Der Bonus je Erfahrungsmarke zählt über den Auslöser.
  if (c.trig?.some((t) => t.flare && t.by === 'xp')) delete c.anthem;
  const x = isLand ? undefined : readX(text, printed, c, isCreature);
  if (x) {
    c.x = x;
    // Was erst mit X entsteht, zählt nicht schon pauschal mit.
    if (x.bodies || x.tall) { delete c.bodies; if (!isCreature) delete c.power; }
    if (x.over) { delete c.overrun; delete c.rewind; }
    if (/if x is \d+ or more[^.]*[^]*untap up to five lands/.test(text)) delete c.rewind;
    if (x.ramp && !isCreature) { delete c.lays; delete c.rewind; }
  }
  // Skullclamp zieht nur, wenn jemand dafür bezahlt und stirbt.
  const clamp = /equipped creature gets \+\d+\/-1\b[^]*whenever equipped creature dies, draw (\w+) cards?[^]*(?:^|\n)equip \{(\d)\}/m.exec(text);
  if (clamp) { c.clamp = [Number(clamp[2]), clamp[1] === 'two' ? 2 : 1]; c.draw = 1.5; c.trig = c.trig?.filter((t) => !t.cards); if (!c.trig?.length) delete c.trig; }
  // Wer für Karten bezahlen muss oder nur einmal zieht, bekommt nicht zusätzlich jeden Zug eine.
  const alone = !isLand && !isSpell && !c.clamp && (c.draw ?? 0) >= 1.5 && !c.trig?.some((t) => t.cards) && !c.now?.cards && !c.walk && !c.saga;
  // Asmodeus: Die sieben Karten kommen erst für ein weiteres {B} auf die Hand und kosten sieben Leben, also einmal pro Zug.
  if (/if you would draw a card, exile the top card of your library face down instead/.test(text)) c.sinks = c.sinks?.map(([p, , e]) => [p + 1, 1, e]);
  if (/(?:^|\n)if you would draw a card(?: except the first one you draw in each of your draw steps)?, draw two cards instead/.test(text)) { c.brims = 1; c.earns = 1; }
  // Kinnan schaut nur gegen Mana nach, Greater Good zieht über das Opfern.
  const earned = !alone || c.brims ? null : c.outlet === 'draw' ? { sinks: [], once: 0 }
    : readEarned(text) ?? (c.sinks?.some(([, , e]) => e.peek || e.lucky) && !/(?:whenever|at the beginning)[^\n]*(?:draw|your hand|exile the top|reveal|may cast)/.test(text) ? { sinks: [], once: 0 } : null);
  if (earned) {
    c.earns = 1;
    if (earned.once && !c.x) c.now = { ...c.now, cards: earned.once };
    if (earned.sinks.length && !c.sinks?.some(([, , e]) => e.cards)) (c.sinks ??= []).push(...earned.sinks);
  }
  // Insight Engine, The Magic Mirror: jede Nutzung zieht eine Karte mehr. Andere „für jede“ zählen als zwei.
  const climbs = /put an? (\w+) counter on [^.]*, then draw a card for each \1 counter/.test(text);
  if (!isSpell) for (const e of [...(c.sinks ?? []).map((x) => x[2]), ...(c.trig ?? [])]) if (e.cards === 1 && !e.by && !e.climb && !e.eats) { if (climbs) e.climb = 1; else if ((c.sinks?.length ?? 0) === 1 && c.sinks![0][2] === e && /: [^\n]*draw a card for each/.test(text)) e.cards = 2; }
  if (!isLand && c.trig?.some((t) => t.cards)) c.draw = Math.max(c.draw ?? 0, 1.5);
  // Genau gelesene Auslöser ersetzen die grobe Schätzung.
  if (c.trig?.some((t) => t.hit || t.power || t.bodies || t.each || t.put || t.might || t.loot || t.flare || t.steps || t.venom || t.dbl || t.rout || t.xp || t.lay)) delete c.grow;
  // Was nur gegen Mana oder einmalig wächst, kommt nicht jede Runde von selbst dazu.
  const unpaid = text.split('\n').filter((l) => !/^(?:[^{:]*— |\d+\+ \| )?(?:\{[^t}]|[^:]*sacrifice (?:this|~))[^:]*:/.test(l)).map((l) => l.replace(/when(?:ever)? [^,]*,/g, '')).join('\n');
  if (c.alone || c.sinks?.some(([, , e]) => e.venture)) delete c.grow;
  if (c.grow && !/create |puts? [^.]*\+1\/\+1 counters? on|each opponent loses/.test(unpaid)) delete c.grow;
  // Fester Schaden wäre doppelt gezählt.
  if (c.amp && /life they lost this turn/.test(text)) delete c.trig;

  if (!isLand && !c.removal && !c.counter && !c.wipe && !c.stax && !c.protect) { const x = shield(text, isSpell, speed) || (c.gear?.guard ? 0.5 : 0); if (x) c.protect = x; }

  if (c.now?.peek?.[4] === 2) delete c.mill;
  if (c.dig && c.now?.peek) { const { peek: _, ...rest } = c.now; if (Object.keys(rest).length) c.now = rest; else delete c.now; }
  if (!isLand) {
    Object.assign(c, readDues(text, type));
    // Cultivate: das zweite Land kommt auf die Hand.
    if (c.lays && /put one onto the battlefield(?: tapped)? and the (?:other|rest) into your hand/.test(text)) c.now = { ...c.now, plow: 1 };
    if (c.now?.eats) delete c.offer;
    const gift = /you may cast a spell with mana value (\d) or less from your hand without paying its mana cost/.exec(text);
    if (gift && isSpell) c.now = { ...c.now, gift: Number(gift[1]) };
    if (!c.tutor) delete c.atop;
    // Mana Drain gibt sein Mana einmal, nicht jeden Zug.
    if (c.counter && isSpell) delete c.ramp;
    // Return of the Wildspeaker: eine der beiden Wahlen, meist die Karten.
    if (c.overrun && c.now?.cards && /(?:^|\n)choose one —/.test(text)) delete c.overrun;
    if (/activate only if you created a token this turn/.test(text)) for (const t of c.trig ?? []) if (t.tap && t.cards) t.min = [1, 'made'];
    const cycle = readCycle(text);
    if (cycle) c.cycle = cycle;
    // Die Karte gibt es erst beim Sterben, gegen ein Opfer oder gar nicht, weil das Gefundene ins Spiel kommt (Aang).
    if (c.draw && !c.earns && !c.walk) {
      const found = Boolean(c.cascade || c.now?.find || c.trig?.some((t) => t.find)), gift = readGift(text, found);
      if (!gift.any) c.earns = 1;
      else if (!isSpell && c.draw < 1.5 && !c.now?.cards && !c.trig?.some((t) => t.cards)) {
        if (!gift.now) c.earns = 1;
        if (gift.last && !c.last?.cards && !c.last?.coins) c.last = { ...c.last, cards: gift.last };
        if (gift.cash) c.cash = gift.cash;
        const acts = gift.acts.length && !c.sinks?.some(([, , e]) => e.cards) ? readEarned(gift.acts.join('\n'))?.sinks : undefined;
        if (acts?.length) (c.sinks ??= []).push(...acts);
      }
    }
  }
  if (!isLand && !isSpell && (c.draw ?? 0) >= 1.5) { const drip = readDrip(text); if (drip !== 1) c.drip = drip; }
  if (c.tutor && !isLand && !isSpell && !c.sinks?.some(([, , e]) => e.seek)) { const probe = readProbe(text); if (probe) c.probe = probe; }
  // Bei Adventures wie Brazen Borrower steckt das Removal im zweiten Zauber und wirkt beim Ausspielen.
  const tale = faces.length === 2 && !half && /Instant|Sorcery/.test(faces[1].type_line ?? '') && !/Instant|Sorcery/.test(frontType);
  const rules = tale ? faces.map((f) => f.oracle_text ?? '').join('\n') : half?.oracle_text ?? front?.oracle_text ?? raw.oracle_text ?? '';
  // Aetherflux Reservoir schaltet Spieler aus, das zählt als Siegweg.
  if (c.nuke) delete c.removal;
  if (!isLand && (!c.wipe || /Planeswalker/.test(frontType))) { const kill = (c.removal ? readKill : readTheft)(rules, raw.name, frontType); if (kill && !(tale && [2, 5].includes(kill[0]))) c.kill = kill; }
  readAnswers(c, text, cost, rules);
  if (raw.game_changer) c.gc = gcKind(raw.name, c);
  if (raw.legalities?.commander === 'banned') c.banned = 1;
  for (const k of ['ramp', 'burst'] as const) if (!c[k]) delete c[k];
  for (const k of ['tutor', 'removal', 'counter', 'wipe', 'protect'] as const) if (c[k]) c[k] = Math.round(c[k]! * 100) / 100;
  return c;
}
