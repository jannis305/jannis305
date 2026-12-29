export type StaxLevel = 'hard' | 'medium' | 'light';
export type GcKind = 'fastmana' | 'tutor' | 'advantage' | 'disruption' | 'combo' | 'other';

/** Kartensorte, die ein Commander braucht, z. B. "rocks" oder "tribe:Elf". */
export type Want = string;

/** Alles, was die Bewertung über eine Karte wissen muss. Entsteht beim Bauen aus Scryfall-Daten. */
export interface Card {
  id: string;
  name: string;
  /** Weitere Namen, unter denen die Karte in Listen steht (z. B. die Vorderseite). */
  alt?: string[];
  mv: number;
  /** Farbige Manasymbole, z. B. "UU". */
  pips: string;
  type: string;
  /** Farbidentität, z. B. "WU". */
  ci: string;
  power?: number;
  /** Darf Commander sein. */
  cmd?: 1;
  /** Partner, Background usw.: erlaubt einen zweiten Commander. */
  partner?: 1;
  /** Stärke als Commander von 0 bis 1. */
  strength?: number;
  /** Stärke zusammen mit einem bestimmten Partner. */
  pairs?: [string, number][];
  wants?: Want[];
  land?: 1;
  /** 1 = kommt immer getappt, 0.5 = unter Umständen. */
  tapped?: number;
  /** Farben, die die Karte erzeugen kann. */
  makes?: string;
  /** Dauerhaft zusätzliches Mana pro Zug. */
  ramp?: number;
  /** Einmaliges Mana netto (Rituale, Lotus Petal). */
  burst?: number;
  draw?: number;
  /** 1 = findet alles, 0.5 = eingeschränkt. */
  tutor?: number;
  removal?: number;
  counter?: number;
  wipe?: number;
  protect?: number;
  /** Kann Artefakte oder Verzauberungen entfernen. */
  hitsStax?: 1;
  stax?: StaxLevel;
  mld?: 1;
  extraTurn?: 1;
  finisher?: number;
  /** Geschätzte zusätzliche Kampfkraft pro Zug (Tokens, Marken, Drain). */
  grow?: number;
  gc?: GcKind;
  banned?: 1;
}

export interface Combo {
  cards: string[];
  /** Zusätzlich nötige, nicht namentlich genannte Teile oder ein Abnehmer für unendliches Mana. */
  extra: number;
  /** Mana, das über die ausgespielten Teile hinaus nötig ist. */
  mana: number;
  twoCard: boolean;
  wins: boolean;
  /** Karte, die Commander sein muss. */
  commander?: string;
  result: string;
}

export interface DeckCard { card: Card; qty: number }

export interface Deck {
  name: string;
  commanders: Card[];
  main: DeckCard[];
  combos: Combo[];
}
