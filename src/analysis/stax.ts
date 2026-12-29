import type { StaxLevel } from '../types';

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
