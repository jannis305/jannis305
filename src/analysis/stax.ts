import type { Card, Lock, StaxLevel } from '../types';

const HARD = [
  'Winter Orb', 'Static Orb', 'Stasis', 'Rising Waters', 'Hokori, Dust Drinker', 'Winter Moon', 'Tangle Wire', 'Smokestack',
  'The Tabernacle at Pendrell Vale', 'Trinisphere', 'Contamination', 'Infernal Darkness', 'Humility', 'Knowledge Pool',
  'Possessed Portal', 'Lodestone Golem', 'Nether Void', 'The Abyss', 'Opposition', 'Drop of Honey', 'Mana Web',
  'Ritual of Subdual', 'Iona, Shield of Emeria',
  'Sire of Insanity', 'Tergrid, God of Fright',
  'Erayo, Soratami Ascendant', 'Vorinclex, Voice of Hunger', 'Jin-Gitaxias, Core Augur', 'Back to Basics', 'Blood Moon',
  'Magus of the Moon', 'Descent into Madness', 'Sunder', 'Limited Resources', 'Embargo', 'Magus of the Tabernacle',
];
const MEDIUM = [
  'Rule of Law', 'Arcane Laboratory', 'Eidolon of Rhetoric', 'Archon of Emeria', 'Ethersworn Canonist', 'Deafening Silence',
  'High Noon', 'Drannith Magistrate', 'Null Rod', 'Collector Ouphe', 'Stony Silence', 'Karn, the Great Creator',
  'Cursed Totem', 'Linvala, Keeper of Silence', 'Torpor Orb', 'Hushbringer', 'Opposition Agent',
  'Notion Thief', 'Narset, Parter of Veils', 'Hullbreacher', 'Aven Mindcensor', 'Teferi, Time Raveler',
  'Grafdigger\'s Cage', 'Containment Priest', 'Void Mirror', 'Lavinia, Azorius Renegade', 'Damping Sphere',
  'Sphere of Resistance', 'Thorn of Amethyst', 'Grand Arbiter Augustin IV',
  'Leonin Arbiter', 'Stranglehold', 'Dauthi Voidwalker', 'Rest in Peace',
  'Gaddock Teeg', 'Meddling Mage', 'Sanctum Prelate', 'Kataki, War\'s Wage',
  'Uba Mask', 'Chains of Mephistopheles', 'Spirit of the Labyrinth', 'Thalia, Heretic Cathar', 'Orb of Dreams',
  'Root Maze', 'Kismet', 'Frozen Aether',
  'Leyline of the Void', 'Ruric Thar, the Unbowed', 'Zur\'s Weirding', 'Oppression',
  'Lethal Vapors', 'Glowrider', 'Vryn Wingmare', 'Nullstone Gargoyle', 'Suppression Field',
  'Overburden', 'Mana Breach', 'Storm Cauldron', 'Braids, Cabal Minion', 'Bottomless Pit',
  'Yasharn, Implacable Earth', 'Angel of Jubilation', 'Aura of Silence', 'Thalia, Guardian of Thraben',
];
const LIGHT = [
  'Ghostly Prison', 'Propaganda', 'Sphere of Safety', 'Windborn Muse', 'Archangel of Tithes', 'Authority of the Consuls',
  'Blind Obedience', 'Imposing Sovereign', 'Esper Sentinel', 'Mystic Remora', 'Soulless Jailer', 'Weathered Runestone', 'Ankh of Mishra',
  'Zo-Zu the Punisher', 'Price of Glory', 'City of Solitude', 'Dosan the Falling Leaf', 'Defense Grid', 'Crawlspace',
  'Silent Arbiter', 'Collective Restraint', 'Norn\'s Annex', 'Elephant Grass',
];
const LEVELS = new Map<string, StaxLevel>([
  ...LIGHT.map((n) => [n, 'light'] as const),
  ...MEDIUM.map((n) => [n, 'medium'] as const),
  ...HARD.map((n) => [n, 'hard'] as const),
]);

/** Kuratierte Liste zuerst, Textmuster fangen seltenere und neue Karten auf. */
export function staxLevel(name: string, text: string, tags: Set<string>, oneShot: boolean): StaxLevel | undefined {
  const known = LEVELS.get(name);
  if (known) return known;
  // Einmalige Effekte und Schutz im eigenen Zug sind kein Stax.
  if (oneShot || name === 'Rhystic Study') return undefined;
  if (/during your turn|can't cast spells (this|until)/.test(text)) return undefined;
  if (/players can't untap more than|(permanents|lands|creatures|artifacts) don't untap during their controllers'/.test(text)) return 'hard';
  if (/(each player|players|opponents|each opponent) can't cast (more than one|spells|noncreature)/.test(text)) return 'medium';
  if (/activated abilities of (artifacts|creatures)[^.]*can't be activated/.test(text)) return 'medium';
  if (/(your opponents|opponents) can't (draw|search|cast)/.test(text)) return 'medium';
  if (/spells (your opponents|opponents) cast cost \{\d\} more|(noncreature )?spells cost \{\d\} more to cast/.test(text)) return 'light';
  if (tags.has('cast-tax')) return 'light';
  return undefined;
}

/** Gewicht einer Karte für Dichte und Lock. */
export const STAX_POINTS: Record<StaxLevel, number> = { hard: 2, medium: 1, light: 0.5 };

/** Was eine Stax-Karte den Gegnern am Tisch verbietet oder verteuert, aus dem Regeltext. Die Mana-Anteile sind geschätzt. */
export function readLock(text: string): Lock | undefined {
  const l: Lock = {};
  if (/skip their untap steps?/.test(text)) l.mana = 0.8;
  else if (/^permanents don't untap during/m.test(text)) l.mana = 0.7;
  else if (/can't untap more than one land|that player untaps a land they control/.test(text)) l.lands = 1;
  else if (/can't untap more than two permanents/.test(text)) l.rest = 2;
  else if (/can't untap more than one nonbasic land|nonbasic lands? (?:don't|doesn't) untap|nonbasic lands are (?:mountains|islands|swamps|plains|forests)/.test(text)) l.moon = 1;
  else if (/(?<!nonbasic |\w)lands don't untap during|that land doesn't untap during/.test(text)) l.mana = 0.5;
  else if (/if a land is tapped for mana, it produces|lands? (?:produces?|tapped for mana).*(?:\{b\}|colorless).* instead/.test(text)) l.mana = 0.5;
  else if (/returns? a land they control to its owner's hand|whenever a land is tapped for mana, return it/.test(text)) l.mana = 0.3;
  else if (/each player's upkeep, that player (?:sacrifices|taps)|all creatures have "at the beginning of your upkeep, (?:destroy|sacrifice) this creature unless you pay/.test(text)) l.mana = 0.3;
  else if (/(?:lands|permanents|artifacts, creatures, and lands)[^.]*enter(?: the battlefield)? tapped/.test(text)) l.mana = 0.15;
  // Was nicht enttappt, greift auch nicht wieder an. Bei Static Orb geht eins der zwei Permanents an eine Kreatur.
  if (l.mana && l.mana >= 0.7) l.wake = 0;
  else if (l.rest || /can't untap more than one creature/.test(text)) l.wake = 1;
  else if (/^creatures don't untap during/m.test(text) && !/untap all creatures/.test(text)) l.wake = 0;
  // Nur Steuern auf alle Zauber, nicht auf einzelne Farben oder Ziele.
  const tax = /(?:^|\. |, |— )(nonartifact |noncreature )?spells(?: your opponents cast)? cost \{(\d)\} more to cast(?! during| except| for each)/m.exec(text) ?? /whenever a(?:n opponent| player) casts (a )spell, [^.]*unless (?:that player pays?|they pay) \{(\d)\}/.exec(text);
  if (tax) l[tax[1]?.startsWith('noncreature') ? 'toll' : 'tax'] = Number(tax[2]);
  // Artefakte und Verzauberungen sind etwa die Hälfte der Zauber ohne Kreatur.
  const half = /(?:^|\n)artifact[^.\n]* spells your opponents cast cost \{(\d)\} more/.exec(text);
  if (half && !tax) l.toll = Number(half[1]) / 2;
  if (/each spell a player casts costs \{1\} more to cast for each other spell/.test(text)) l.creep = 1;
  if (/(?:creatures|permanents)(?:[^.\n]* your opponents(?: control)?)? enter(?: the battlefield)? tapped(?! this turn)/.test(text) && !/as long as/.test(text)) l.dazed = 1;
  const hollow = /(creatures|permanents) entering(?: the battlefield)?(?: or dying)? don't cause abilities/.exec(text);
  if (hollow) l.hollow = hollow[1] === 'permanents' ? 2 : 1;
  if (/spell that would cost less than three mana/.test(text)) l.floor = 3;
  if (/can't cast more than one noncreature spell each turn/.test(text)) l.once = 2;
  else if (/can't cast more than one (?:non[\w-]+ )?spell each turn|has cast a nonartifact spell this turn can't cast/.test(text)) l.once = 1;
  if (/activated abilities of (?:[^.]*, )?artifacts[^.]*can't be activated/.test(text)) l.rocks = 1;
  if (/activated abilities of (?:[^.]*, )?creatures[^.]*can't be activated/.test(text)) l.dorks = 1;
  if (/(?:opponents?|players?) can't search|while (?:they're|an opponent is|that player is) searching|opponents? (?:would search|searches) (?:a|their) library/.test(text)) l.seek = 1;
  if (/can't draw more than one card each turn|(?:an opponent|a player) would draw a card except the first/.test(text)) l.draw = 1;
  if (/opponents can't cast spells with even mana values/.test(text)) l.even = 1;
  if (/can't cast spells from anywhere other than their hands?/.test(text)) l.zone = 1;
  if (/can't cast spells from graveyards|put into (?:a|an opponent's) graveyard from anywhere, (?:instead )?exile it/.test(text)) l.tomb = 1;
  if (/during your turn, your opponents can't cast|opponents can't cast spells during your turn|cast spells(?: and activate abilities)? only during their own turns|only any time they could cast a sorcery/.test(text)) l.hush = 1;
  if (!Object.keys(l).length) return undefined;
  if (!l.hush && !/opponent/.test(text)) l.both = 1;
  if (/^as long as this artifact is untapped/m.test(text)) l.idle = 1;
  return l;
}

/** Nimmt die Karte anderen Mana oder Zauber? Getappte Kreaturen allein sperren niemanden aus. */
export const binding = (c: Card): boolean => (c.lock ? Object.keys(c.lock).some((k) => !['both', 'idle', 'hush', 'wake', 'dazed', 'hollow'].includes(k)) : Boolean(c.stax) && !c.moat);

/** Kann die Karte jederzeit ein eigenes Artefakt tappen? Damit liegt das eigene Winter Orb beim Enttappen schon getappt. */
export const tapsOwn = (text: string): boolean => text.split('\n').some((line) => {
  const [cost, effect] = line.split(/:(.*)/s);
  if (!effect || /only as a sorcery|^[+−-]?\d|^0/.test(line) || /sacrifice|discard/.test(cost)) return false;
  return /\btap (?:an|x|\w+) (?:other )?untapped (?:nontoken )?(?:artifacts?|permanents?)(?! creature)/.test(cost) || /^ (?:you may )?tap (?:or untap )?(?:up to \w+ |another )?target (?:noncreature )?(?:artifact|permanent)(?! creature)/.test(effect);
});
