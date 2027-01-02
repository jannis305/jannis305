export type StaxLevel = 'hard' | 'medium' | 'light';
/** Wirkung einer Stax-Karte auf die Gegner am Tisch. */
export interface Lock {
  /** Anteil des Manas, der ausfällt (Winter Orb), und Nachteil für besondere Länder (Blood Moon). */
  mana?: number; moon?: 1;
  /** So viele Länder (Winter Orb) oder Permanents (Static Orb) enttappen noch. */
  lands?: number; rest?: number;
  /** So viele Kreaturen enttappen noch. Wer angegriffen hat, bleibt sonst getappt. */
  wake?: number;
  /** Trifft auch den Besitzer. Und: Wirkt nur ungetappt, wer es im Endstep vor dem eigenen Zug tappt, umgeht es selbst (Urza). */
  both?: 1; idle?: 1;
  /** Zauber kosten mehr: alle, nur die ohne Kreatur, mindestens so viel (Trinisphere). */
  tax?: number; toll?: number; floor?: number;
  /** Je Zauber, der in diesem Zug schon gespielt ist, so viel mehr (Damping Sphere). */
  creep?: number;
  /** Ein Zauber pro Zug, 2 = Kreaturen sind frei. */
  once?: 1 | 2;
  /** Fähigkeiten von Artefakten oder Kreaturen sind aus. */
  rocks?: 1; dorks?: 1;
  /** Keine Suche, keine zusätzlichen Karten, Zauber nur aus der Hand. */
  seek?: 1; draw?: 1; zone?: 1;
  /** Keine Zauber mit geraden Manakosten (Void Winnower). */
  even?: 1;
  /** Nichts aus dem Graveyard. Und: Im Zug des Besitzers kann niemand antworten (Grand Abolisher). */
  tomb?: 1; hush?: 1;
  /** Kreaturen kommen getappt ins Spiel. Und: Was ins Spiel kommt, löst nichts aus, 1 = Kreaturen, 2 = alles. */
  dazed?: 1; hollow?: 1 | 2;
}
export type GcKind = 'fastmana' | 'tutor' | 'advantage' | 'disruption' | 'combo' | 'other';

/** Kartensorte, die ein Commander braucht, z. B. "rocks" oder "tribe:Elf". */
export type Want = string;

/** Auslösende Fähigkeit. „attacker“ zählt je Angreifer, „turn“ einmal pro Zug. */
export interface Trigger {
  /** Braucht einen Angriff dieser Kreatur: frisch und ohne Haste geht es noch nicht. */
  fight?: 1;
  /** „becomes tapped“: Auch frische Kreaturen lösen aus, wenn ein Vehicle oder Springleaf Drum sie tappt (Magda). */
  taps?: 1;
  /** Höchstens einmal pro Zug. */
  once?: 1;
  /** „Another creature“: Die Karte selbst zählt nicht mit. */
  other?: 1;
  /** Typen der erzeugten Token, z. B. 'Elf Warrior'. */
  kin?: string;
  /** Kostet Tappen: Eine frische Kreatur muss ohne Haste einen Zug warten. */
  tap?: 1;
  on: 'cast' | 'land' | 'etb' | 'attacker' | 'turn' | 'ping' | 'dies' | 'gain' | 'strip' | 'aim' | 'draw' | 'token' | 'sac' | 'toss' | 'leave' | 'mark' | 'finale' | 'ring' | 'dungeon' | 'milled' | 'now';
  /** Nur bei der so vielten gezogenen Karte im Zug. */
  nth?: number;
  /** Verdoppelt Stärke bis zum Zugende: 1 = eigene, 2 = die einer anderen Kreatur (mit Haste), 3 = die des ganzen Teams.
   *  7 = Double Strike für sich selbst, 8 = für alle eigenen Kreaturen des Typs in `of` (Atarka). Beides zählt je Zug nur einmal.
   *  Verdoppelt +1/+1-Marken: 4 = eigene, 5 = auf allen Kreaturen, 6 = auf einer Kreatur. */
  dbl?: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
  /** So viele eigene Karten werden nach dem Ziehen abgeworfen, 99 = die ganze Hand. */
  toss?: number;
  /** Bei 'toss' und 'leave': einmal je Ereignis, egal wie viele Karten es sind. */
  batch?: 1;
  /** Token-Kopie einer Karte dieser Art aus dem Graveyard (bei 'toss' der abgeworfenen) mit dieser Stärke (The Scarab God). */
  ghost?: [string, number];
  /** So viele Länder kommen aus der Bibliothek ins Spiel (Sword of the Animist). */
  lay?: number;
  /** Erfahrungsmarken. */
  xp?: number;
  /** Die Karte selbst bekommt nur in diesem Zug so viel Stärke (Prowess, Goblin Piledriver). -1 = ihre eigene, weil nur sie noch einmal angreift. */
  hulk?: number;
  /** Sucht so viele Länder auf die Hand (Land Tax, Expedition Map). */
  plow?: number;
  /** Der Ring versucht dich so oft. Ab 2 zieht und wirft er beim Angriff, ab 4 verliert jeder Gegner 3 Leben. */
  tempt?: number;
  /** So viele Dungeon-Räume, `lead`: nimmt die Initiative. */
  venture?: number;
  lead?: 1;
  /** Rad-Marken, zusammen für drei Gegner gerechnet. */
  rads?: number;
  /** Zaubert Spontanzauber und Hexereien aus dem Graveyard: [höchster Manawert, Anzahl, 1 = mit Manakosten, so viel Mana extra für alle]. */
  recite?: [number, number, (0 | 1)?, number?];
  /** Kopiert den gezauberten Spruch so oft. */
  copy?: number;
  /** Holt die beste Karte dieser Art aus dem Graveyard ins Spiel. */
  regain?: string;
  /** Mit `put`: alle passenden Kreaturen aus der Hand. */
  all?: 1;
  /** Opfert dafür so viele Artefakte dieser Art. */
  eats?: [string, number, 1?]; // 1 = keine Token
  /** Opfert dafür einen Token oder eine kleine Kreatur. */
  sac?: 1;
  /** Löst im Upkeep aus, zusätzliche Upkeeps wiederholen es. */
  early?: 1;
  /** Zieht jedes Mal eine Karte mehr (The One Ring). */
  climb?: 1;
  /** Je Gegner, der Kampfschaden bekommen hat (Tymna). */
  reach?: 1;
  /** Extrazüge (Time Sieve). */
  turns?: number;
  /** So viele zusätzliche Upkeeps (Obeka: je Schaden). */
  upkeep?: number;
  /** So viele Länder kommen aus dem Graveyard ins Spiel. */
  soil?: number;
  /** Millt Gegner: [Karten, 1 = jeden Gegner]. −1 = die halbe Bibliothek. */
  rout?: [number, 0 | 1];
  /** Magecraft: Auch kopierte Zauber lösen aus. */
  copies?: 1;
  /** Kommt getappt und angreifend, schlägt also sofort zu. */
  rush?: 1;
  /** Bonus für alle Angreifer nur in diesem Zug. */
  flare?: number;
  /** Wirkt beim ersten, zweiten und dritten Mal im Zug verschieden (Omnath, Locus of Creation). */
  steps?: Omit<Trigger, 'on' | 'of'>[];
  /** So viele Karten verliert jeder Gegner (Abwerfen oder Opfern), Auslöser dafür ist 'strip'. */
  strip?: number;
  /** Holt, was Gegner abwerfen oder opfern, auf die eigene Seite (Tergrid). */
  spoils?: 1;
  /** Giftmarken je Auslösung, jede zählt wie 4 Schaden. */
  venom?: number;
  proliferate?: number;
  /** Löst beim Angreifen aus, nicht erst beim Schaden. */
  war?: 1;
  /** Lebensgewinn, wichtig für Karten mit „whenever you gain life“ (on: 'gain'). */
  heal?: number;
  /** Schatz-Token oder einmaliges Mana. */
  coins?: number;
  /** Ab sechs Ländern Kopien von sich selbst statt einfacher Token (Scute Swarm). */
  splits?: 1;
  /** Bei 'ping' (Gegner verliert Leben): 'exact' = genau 1, 'burn' = nur ohne Kampf. Sonst: verlangter Typ, 'spell' für Spontanzauber und Hexereien, '' für alles. */
  of: string;
  /** Schaden am ganzen Tisch. */
  hit?: number; // für drei Gegner gerechnet, simulate.ts passt es an die Pod-Größe an
  /** Davon je getroffenem Gegner. */
  per?: number;
  /** Löst durch die Gegner aus, so oft pro Runde. Schaden trifft dann nur den Auslöser. */
  rivals?: number;
  power?: number;
  bodies?: number;
  /** Marken oder Bonus für jede Kreatur. */
  each?: number;
  /** Nur diese Kreaturen bekommen die Marken von `each`, mit `|` getrennt. */
  whose?: string;
  /** Zusätzliche Combat-Phasen in diesem Turn. */
  phase?: number;
  cards?: number;
  /** Legt eine Kreatur dieses Typs ('' = jede) gratis aus der Hand ins Spiel. */
  put?: string[];
  /** Wie `seek`, aber auf die Hand (Tezzeret, Cruel Captain). */
  fetch?: [string, number];
  /** So viele Loyalitätsmarken für den Planeswalker selbst. */
  loyal?: number;
  /** Mit `regain`: höchstens dieser Manawert (Jolted Awake). */
  light?: number;
  /** Sucht eine Karte dieser Typen ('' = jede) mit höchstens diesem Manawert und legt sie ins Spiel (Zur). */
  seek?: [string, number];
  /** Menge richtet sich nach dem Kampfschaden der Kreatur („that many“). */
  many?: 1;
  /** Die Menge gilt je eigenem Permanent dieser Art, siehe `amount` in simulate.ts ('Goblin', 'Land', 'hand', 'grave', 'pips:B', …). */
  by?: string;
  /** Anteil davon, z. B. 0.5 für „half the number of“. */
  share?: number;
  /** Ein einziger Token, dessen Stärke die Menge ist. */
  tall?: 1;
  /** Gilt erst ab so vielen Permanents dieser Art (Field of the Dead, Valakut). */
  min?: [number, string];
  /** Gilt nur für Karten von dort: Exil, Graveyard, überall außer der Hand oder ohne sie zu zaubern. */
  src?: 'exile' | 'grave' | 'away' | 'put';
  /** Nur bei Zaubern ab diesem Manawert. */
  heavy?: number;
  /** Token-Kopien: wovon (beste Kreatur, bester Token, sie selbst), 0 = bleibt, 1 = nur diesen Zug mit Haste, 2 = bleibt und hat Haste, wie viele, 1 = auch von Legenden. */
  dupe?: ['Creature' | 'Token' | 'self', 0 | 1 | 2, number, 0 | 1];
  /** Statt zu ziehen: die beste Karte dieser Art aus dem Graveyard auf die Hand ('' = jede), Eternal Witness. */
  recall?: string;
  /** Ein Zauber bis zu diesem Manawert gratis von der Hand (Rishkar's Expertise). */
  gift?: number;
  /** Sieht so viele Karten der Bibliothek an (0 = so viele, wie die Karte Stärke hat, -1 = bis etwas passt) und legt passende ins Spiel: Art ('Creature+!Human|Land'), Manawert, Anzahl, der Rest kommt: 1 = auf die Hand, 2 = in den Graveyard. */
  peek?: [number, string, number, number, (1 | 2)?];
  /** Spielt die oberste Karte der Bibliothek gratis (Urza). */
  lucky?: 1;
  /** Die Karte aus der Hand oder mit `raise` aus dem Graveyard greift sofort an und wird danach geopfert (Sneak Attack, Feldon). */
  brief?: 1;
  /** Erkundet: 1 = eine Kreatur, -1 = jede eigene. */
  explore?: 1 | -1;
  /** Gilt schon aus der Command Zone (Eminence). */
  zone?: 1;
  /** Nur Kreaturen mit mindestens (`strong`) oder höchstens (`weak`) so viel Stärke. */
  strong?: number;
  weak?: number;
  /** Nur solange es keines dieser Art gibt (Ophiomancer). */
  none?: string;
  /** Erzeugt Food- oder Clue-Token. */
  food?: number;
  clue?: number;
  /** Die Münzen sind Schatz-Token, kein bloßes Mana. */
  gold?: 1;
  /** Discover: ein Gratis-Zauber aus der eigenen Bibliothek bis zu diesem Manawert. */
  find?: number;
  /** Kosten, die beim Auslösen gezahlt werden können („you may pay {1}“). */
  fee?: number;
  /** Ab so vielen Ländern haben die Token diese Stärke (The Necrobloom). */
  late?: [number, number];
  /** Schaden in Höhe der Stärke der eintretenden Kreatur. */
  might?: 1;
  /** Steht auf der Rückseite und gilt erst nach dem Umdrehen, siehe Card.shift. */
  back?: 1;
  /** Karten aus der eigenen Bibliothek in den Graveyard. -1 = bis zum ersten Standardland, -2 = je enttapptem Permanent. */
  mill?: number;
  /** Millt jeden Zug so viele Karten mehr. */
  more?: number;
  raise?: Raise;
  /** Löst auch aus, wenn Kreaturenkarten sonst in den Graveyard kommen oder ihn verlassen. */
  churn?: 1;
  /** Tokens, Marken und Karten gibt es je Gegner. */
  perRival?: 1;
  /** Gratis-Zauber aus fremden Bibliotheken, siehe Card.loot. */
  loot?: [number, 0 | 1];
  /** Lebensverlust statt Schaden, wird nicht verstärkt. */
  drain?: 1;
}

/** Kreaturen aus dem Graveyard ins Spiel: [höchstens so viele, Gesamtstärke, Manawert je Karte]. 99 = egal. */
export type Raise = [number, number, number];

/** Ausrüstung oder Aura für einen Angreifer. */
export interface Gear {
  /** Bonus auf die Stärke, mit `per` je Permanent dieser Art, z. B. 'Artifact|Enchantment'. */
  up: number;
  per?: string;
  /** Doppelschlag. */
  twice?: 1 | 2;
  haste?: 1;
  infect?: 1;
  /** Kosten zum Anlegen. Fehlt bei Auren. */
  equip?: number;
  /** Legt sich beim Eintritt selbst an. */
  auto?: 1;
  link?: 1;
  /** Schützt den Träger (Hexproof, Shroud, …). In Partien ohne Gegenwehr bringt das nichts. */
  guard?: 1;
  /** Bonus je geopferter Kreatur (Fallen Ideal). */
  feeds?: number;
  /** Kopien des Trägers greifen die anderen Gegner mit an. */
  myriad?: 1;
}

/** Alles, was die Bewertung über eine Karte wissen muss. Entsteht beim Bauen aus Scryfall-Daten. */
export interface Card {
  id: string;
  name: string;
  /** Weitere Namen, unter denen die Karte in Listen steht (z. B. die Vorderseite). */
  alt?: string[];
  mv: number;
  /** Farbige Manasymbole, z. B. "UU". */
  pips: string;
  /** Gedruckte Kosten, nur wenn sie sich nicht aus `mv` und `pips` ergeben (X, Hybrid, Phyrexian, ohne Kosten). */
  cost?: string;
  type: string;
  /** Farbidentität, z. B. "WU". */
  ci: string;
  power?: number;
  /** Darf Commander sein. */
  cmd?: 1;
  /** Erlaubt einen zweiten Commander: die Art des Partners, `with:Name` oder eine der Hälften `choose`/`background` und `companion`/`doctor`. */
  partner?: string;
  /** Stärke als Commander von 0 bis 1. */
  strength?: number;
  /** Stärke zusammen mit einem bestimmten Partner. */
  pairs?: [string, number][];
  wants?: Want[];
  land?: 1;
  /** 1 = kommt immer getappt, 0.5 = unter Umständen. */
  tapped?: number;
  /** Was ein Tutor findet: [Typen mit | und +, höchster und kleinster Manawert, 1 = sofort und sicher]. Fehlt, wenn eine Bedingung nicht lesbar ist. */
  hunt?: [string, number, number, 0 | 1, 1?];
  /** Sucht jeden Zug, z. B. Razaketh, Captain Sisay, Fiend Artisan: [Mana ohne X, 1 = tappt, 1 = opfert eine Kreatur, 2 = wirft eine ab (Survival of the Fittest), 3 = opfert sich selbst (Moonsilver Key), 4 = opfert eine Artefaktkreatur (Arcum Dagsson), 1 = direkt ins Spiel, Typen wie bei `hunt` mit ! = nicht und $ = macht Mana, höchster Manawert, −1 = X]. */
  probe?: [number, 0 | 1, 0 | 1 | 2 | 3 | 4, 0 | 1, string, number];
  /** Jede zusätzliche Karte kommt doppelt (Teferi's Ageless Insight). */
  brims?: 1;
  /** Zieht nicht von selbst: Die Karten kosten Mana oder Opfer, oder es gibt sie nur einmal. */
  earns?: 1;
  /** Gibt ihre Karten erst, wenn sie sich opfert (Mind Stone) oder aufsteigt (Wizard Class): [Mana, Karten, 1 = bleibt liegen]. */
  cash?: [number, number, 0 | 1];
  /** Wann sich die Karte umdreht: > 0 = für so viel Mana, 0 = wenn eine andere eigene Kreatur geht, 0.5 = wenn eine stirbt, -n = nach n eigenen Zügen. */
  shift?: number;
  /** Zusatzkosten eines Zaubers: eine eigene Karte dieser Arten opfern (Village Rites, Deadly Dispute). */
  offer?: string;
  /** Kostet eine Handkarte: Chrome Mox einen Zauber, Mox Diamond ein Land. */
  stake?: 'Spell' | 'Land';
  /** Bringt erst Mana, wenn so viele passende Karten im Spiel sind: Mox Opal [3, 'Artifact'], Mox Amber [1, 'Legend']. */
  ready?: [number, string];
  /** Cumulative upkeep: so viel Mana je Altersmarke (Mystic Remora). */
  ages?: number;
  /** Der Tutor legt die Karte oben auf die Bibliothek, sie kommt also mit der nächsten gezogenen Karte (Vampiric Tutor). */
  atop?: 1;
  /** So viele Handkarten kommen danach zurück auf die Bibliothek (Brainstorm). */
  stow?: number;
  /** Cycling: [Mana, '' = eine Karte, 'Land' oder ein Typ = sucht danach]. */
  cycle?: [number, string];
  /** Skullclamp: [Equip-Kosten, Karten], wenn eine Kreatur mit Toughness 1 damit stirbt. */
  clamp?: [number, number];
  /** Zauber dieser Typen ('' = alle) von der Bibliothek wirken. 1 = bezahlt mit Leben (Bolas's Citadel). */
  topcast?: [string, 0 | 1];
  /** Karten gegen Leben: 'reveal' = Ad Nauseam, 'fill' = jeden Zug die Hand füllen (Necropotence), 'seven' = Griselbrand, 'half' = die halbe Bibliothek. */
  bleed?: 'reveal' | 'fill' | 'seven' | 'half';
  /** Opfert Artefakte für so viel Mana (Krark-Clan Ironworks). */
  smelt?: number;
  /** Farben, die die Karte erzeugen kann. */
  makes?: string;
  /** Alle Farben sind bezahlbar (Chromatic Lantern). */
  rainbow?: 1;
  /** Dauerhaft zusätzliches Mana pro Zug. */
  ramp?: number;
  /** Einmaliges Mana netto (Rituale, Lotus Petal). */
  burst?: number;
  /** Rain of Filth: Jedes Land gibt ein Mana mehr und ist dann weg. Nur für den Sieg oder Ad Nauseam. */
  filth?: 1;
  /** City of Traitors: geht, sobald ein anderes Land gespielt wird. */
  brittle?: 1;
  /** Final Fortune: ein Extrazug, und wer darin nicht gewinnt, verliert. */
  fortune?: 1;
  /** Einmaliges Mana, das liegen bleibt, bis es gebraucht wird, weil sich die Karte dafür opfert (Tinder Wall). */
  spare?: number;
  /** Nur mit Suspend spielbar, weil die Manakosten fehlen: Turns bis zur Wirkung und Preis (Ancestral Vision, Lotus Bloom). */
  suspend?: [number, number];
  /** Dieses Mana kostet nichts, die Karte geht aus der Hand ins Exil (Simian Spirit Guide). */
  exile?: 1;
  draw?: number;
  /** Karten pro Zug eines liegenden Permanents, siehe drip.ts. Ohne Angabe eine. */
  drip?: number;
  /** 1 = findet alles, 0.5 = eingeschränkt. */
  tutor?: number;
  removal?: number;
  counter?: number;
  wipe?: number;
  protect?: number;
  /** Länder in Massen: 1 = alle aus dem eigenen Graveyard, 2 = alle im Spiel gegen neue tauschen (Scapeshift). */
  relands?: 1 | 2;
  /** Zahlt so viel Leben für einen ausgeschalteten Gegner (Aetherflux Reservoir). */
  nuke?: number;
  /** Enttappt so viele eigene Länder beim Ausspielen, z. B. Frantic Search. 99 = alle. */
  rewind?: number;
  /** So oft Cascade. */
  cascade?: number;
  /** Gibt eigenen Zaubern Cascade: [Typ oder 'colorless', ab Manawert, wie oft, 'hand' = nur aus der Hand, 'first' = nur der erste im Zug]. */
  grants?: [string, number, number, '' | 'hand' | 'first'];
  /** Kosten für das zweite Mal aus dem Graveyard. */
  flashback?: number;
  storm?: 1;
  /** Kopien greifen die anderen Gegner mit an. 2 = das ganze Team. */
  myriad?: 1 | 2;
  /** Planeswalker: Loyalität beim Eintreten und je Fähigkeit Kosten und Wirkung. Leer = nicht lesbar. */
  walk?: [number, [number, Omit<Trigger, 'on' | 'of'>][]];
  /** Wann Removal wirkt, das nicht einfach beim Ausspielen trifft, siehe strikes.ts. */
  kill?: [when: number, edict: 0 | 1 | 2 | 3 | 4, cost: number];
  /** Nur am Tisch wichtig, siehe answers.ts. Anteil des Schadens, der an Blockern vorbeikommt: selbst, für das ganze Team, für eigene Token. */
  evade?: number; lift?: number; airy?: number;
  /** Boardwipe: Preis (Overload zählt), 1 = trifft nur die Gegner, was er trifft: c = Kreaturen, a = Artefakte und Verzauberungen. */
  sweep?: [number, 0 | 1, string];
  /** Anteil des Angriffs auf dich, den die Karte verhindert (Propaganda, Silent Arbiter). */
  moat?: number;
  /** Genauer: Mana je Angreifer, höchstens so viele Angreifer. `all`: gilt für jeden Angriff, auch für deine. */
  gate?: { pay?: number; few?: number; all?: 1 };
  /** Removal, das keine Kreaturen trifft. */
  spares?: 1;
  /** Removal und Boardwipes mit festem Schaden: größere Kreaturen überleben. */
  limit?: number;
  /** Counterspell: nur diese Kartentypen, nur bis zu diesem Manawert, wirkungslos gegen so viel freies Mana. */
  bars?: string; upTo?: number; toll?: number;
  /** Kann Artefakte oder Verzauberungen entfernen. */
  hitsStax?: 1;
  stax?: StaxLevel;
  lock?: Lock;
  /** Tappt jederzeit ein eigenes Artefakt oder Permanent, z. B. Urza oder Icy Manipulator. */
  stills?: 1;
  /** Drei Mana für die ganze Hand (Diamond Lion, Lion's Eye Diamond). */
  lion?: 1;
  mld?: 1;
  extraTurn?: 1;
  finisher?: number;
  /** Geschätzte zusätzliche Kampfkraft pro Zug (Tokens, Marken, Drain). */
  grow?: number;
  gc?: GcKind;
  /** Legt beim Eintritt Kreaturen aus den obersten n Karten ins Spiel: [n, höchster Manawert, Typ oder '', wie viele, ohne Angabe eine]. */
  dig?: [number, number, string, number?];
  /** Kommt als Kopie einer Kreatur ins Spiel. */
  clone?: 1;
  /** Lässt eine Kreatur neu eintreten: 1 = einmal, 2 = jeden Zug. */
  flicker?: 1 | 2;
  /** Eintrittsfähigkeiten lösen ein weiteres Mal aus. */
  doubles?: 1;
  /** Gibt zu jedem passenden Zauber aus der Hand einen billigeren gratis: verlangter Typ oder ''. */
  freebie?: string;
  /** Alle Kreaturen dieses Typs (oder '') bekommen +X/+X je Kreatur dieses Typs. */
  swell?: string;
  trig?: Trigger[];
  gear?: Gear;
  /** Eigener Bonus je angelegter Ausrüstung oder Aura: [Stärke, 'Aura', 'Equipment' oder 'Aura|Equipment']. */
  armed?: [number, string];
  /** Legt Ausrüstung gratis an (Sigarda's Aid, Puresteel Paladin). */
  arms?: 1;
  /** Holt zu jeder gezauberten Aura eine weitere aus der Bibliothek (Light-Paws). */
  weaves?: 1;
  /** Ein Zauber macht einen Angreifer für einen Zug stärker: [Bonus, -1 = verdoppelt; 1 = Doppelschlag; Kosten]. */
  bolster?: [number, 0 | 1, number];
  /** Wenn eine Kreatur allein angreift (Exalted, Rafiq): [Bonus, 1 = Doppelschlag]. */
  alone?: [number, 0 | 1];
  /** Auslöser lösen ein weiteres Mal aus: [Ereignis wie in Trigger.on, 'war', 'hit' (Kampfschaden) oder 'any'; Typ der Quelle, 'tribe' oder '']. */
  echo?: [string, string];
  /** Zusätzliche Länder pro Zug, bei Zaubern nur in diesem Zug. */
  acres?: number;
  /** Länder aus dem Graveyard oder von der Bibliothek spielen. */
  regrow?: 1;
  tops?: 1;
  /** Kosten zum Anlegen, vorher wirkt `tops` und `topcast` nicht (The Reality Chip). */
  hitch?: number;
  /** Land, das sich opfert und ein anderes holt: zwei Länder treten ein. */
  fetch?: 1;
  /** So viele Länder legt die Karte selbst ins Spiel. */
  lays?: number;
  /** Das Mana kommt über Auslöser, Schätze oder Länder, nicht jeden Zug von selbst. */
  flow?: 1;
  /** Schätze beim Ausspielen. */
  stash?: number;
  /** Beim Eintritt ein Token je Land, Kreatur usw.: [Art, Stärke je Token]. */
  sprout?: [string, number];
  strip?: number;
  /** Gift je Kampfschaden (Toxic). */
  toxic?: number;
  rout?: [number, 0 | 1];
  /** Gegner millen doppelt (Bruvac). */
  routs?: 1;
  /** Defender: greift nicht an. */
  wall?: 1;
  /** So viel mehr Widerstandskraft als Stärke. */
  butt?: number;
  /** Kreaturen machen Schaden nach Widerstandskraft (Doran). 2 = nur solche mit Defender. */
  stiff?: 1 | 2;
  /** Kreaturen mit Defender dürfen angreifen. */
  march?: 1;
  /** Kopiert eintretende Kreaturen als Token: [Typ, Mana je Kopie, 1 = nur bis Zugende]. */
  mirror?: [string, number, 0 | 1];
  /** Gibt aus dem Graveyard Haste (Anger). */
  haunts?: 1;
  /** Angreifer werden für jeden anderen Angreifer des Typs stärker (Shared Animosity). */
  horde?: 1;
  /**
   * Kostet weniger: je Permanent einer Art, 'power' = Gesamtstärke, 'strong' = größte Stärke, 'convoke', 'swing' = Angreifer,
   * 'rivals' = Gegner, 'domain' = zwei je Landtyp, 'loot' = Artefakte eines Gegners, 'hurt' = verlorene Lebenspunkte,
   * 'sum:…' und 'top:…' = Summe oder höchster Wert der Manakosten dieser Permanents.
   */
  lighter?: string;
  /** Kostet so viel weniger, sobald die Bedingung erfüllt ist. Ohne Bedingung gilt sie als erfüllt. */
  cut?: [number, [number, string]?];
  /** Kopiert einen eigenen Instant oder Sorcery, der gerade gespielt wird (Reverberate, Dualcaster Mage). */
  forks?: 1;
  /** Stärke wächst je eigenem Permanent dieser Art, siehe Trigger.by (Adeline, Master of Etherium). */
  star?: [string, number];
  /** Schläft, bis es von `star` so viele gibt, und hat dann diese Stärke (Götter mit Devotion, The Ancient One). */
  sleeps?: [number, number];
  /** Einmalige Wirkung beim Zaubern oder Eintreten, deren Menge vom Board abhängt (Gray Merchant). */
  now?: Omit<Trigger, 'on' | 'of'>;
  /** Farbiges Mana dieser Farben fällt weg: 1 = nur beim gewählten Kreaturentyp und je Farbe eins (Morophon), 0 = ganz (K'rrik). */
  prism?: [string, 0 | 1];
  /** Fähigkeiten für Mana: Kosten, 1 = nur einmal pro Zug, Wirkung. */
  sinks?: [number, 0 | 1, Omit<Trigger, 'on' | 'of'>][];
  /** Opfert Länder: Kosten, 1 = nur einmal pro Zug, Wirkung (Zuran Orb, Hearthhull). */
  raze?: [number, 0 | 1, Omit<Trigger, 'on' | 'of'>];
  /** Opfert beim Spielen ein Land (Harrow) oder jeden Zug eines (The Gitrog Monster). */
  tithe?: 1 | 2;
  /** Gewinnt das Spiel: wovon, wie viel, und was es kostet (Felidar Sovereign, Revel in Riches, Halo Fountain). */
  wins?: [string, number, number?];
  /** Holt alle Karten dieser Art aus dem Graveyard ins Spiel (Replenish, Wake the Past). */
  revive?: string;
  /** Opfert so viele Treasures und holt dafür eine Karte dieser Art ins Spiel (Magda). */
  spend?: [number, string];
  /** Der erste Zauber dieser Art im Zug kostet so viel weniger, mit Zuwachs pro Zug und Chance, dass es klappt (Eluge, Aminatou). */
  sale?: [string, number, number, number];
  /** Rabatt und Kopien gelten schon aus der Command Zone (The Ur-Dragon, Inalla). */
  zone?: 1;
  /** Zauber dieser Art bis zu diesem Manawert kosten nichts (Omniscience, Dracogenesis). */
  gratis?: [string, number];
  /** Das ganze Team bekommt diesen Zug Infect (Triumph of the Hordes). */
  plague?: 1;
  /** X Mana: Jede eigene Kreatur hat diesen Zug Stärke X (Mirror Entity). */
  even?: 1;
  /** Gibt beim Ausspielen +1/+1 je Kreatur des gewählten Typs (Banner of Kinship). */
  banner?: 1;
  /** Alle Zauber für höchstens so viel Mana (Fist of Suns, Jodah). */
  flat?: number;
  /** So viel Mana lässt sich mit Leben bezahlen (Phyrexian Mana). */
  phy?: number;
  /** Hat jeden Kreaturentyp (Changeling). */
  shifter?: 1;
  /** Lebensgewinn: 2 = doppelt, 1 = einer mehr. */
  lush?: 1 | 2;
  /** Extrazüge, die der Zauber dir selbst gibt. */
  encore?: number;
  /** Ninjutsu-Kosten. Bei `ninjas` für alle Kreaturen auf deiner Hand (Satoru Umezawa). */
  ninja?: number;
  ninjas?: number;
  /** Enttappt das im Zug jedes Gegners: alles, Kreaturen oder Artefakte (Seedborn Muse). 'Land' einmal pro Runde (Wilderness Reclamation). */
  wakes?: 'all' | 'Creature' | 'Artifact' | 'Land';
  /** Hat Flash. 2 = gibt allen deinen Zaubern Flash. */
  flash?: 1 | 2;
  /** Verdoppelt die eigenen Token einmal (Second Harvest). */
  harvest?: 1;
  /** Zauber auf eine eigene Kreatur, z. B. Crimson Wisps. 2 = gibt Haste. */
  aims?: 1 | 2;
  /** Kopiert solche Zauber auf das ganze Team (Zada). */
  fan?: 1;
  /** Solche Zauber kommen am Zugende zurück auf die Hand (Feather). */
  refund?: 1;
  /** Giftmarken für jeden Gegner beim Ausspielen. */
  venom?: number;
  proliferate?: number;
  /** Lifelink. */
  link?: 1;
  /** Eigene Haste, eigener Doppelschlag, Infect. */
  swift?: 1;
  double?: 1;
  infect?: 1;
  /** Macht sich mit Mana selbst größer: [Kosten, Bonus]. */
  fire?: [number, number];
  /** Einmaliger Direktschaden: [am ganzen Tisch, je Gegner]. */
  burn?: [number, number];
  /** X in den Kosten, `n`-mal: je Punkt X gibt es Stärke, Token, Karten, Schaden am ganzen Tisch, Mana usw. Ausgespielt wird ab `min`. */
  x?: {
    n: number; min: number; power?: number;
    /** Token je X mit dieser Stärke (-1 = X/X). `tall` ist ein einzelnes X/X-Token. */
    bodies?: number; might?: number; tall?: 1;
    cards?: number; burn?: number; ramp?: number;
    /** Sucht eine Karte dieser Art mit Manawert X und legt sie ins Spiel. */
    find?: string;
    /** Deckt X Karten auf, alle bleibenden kommen ins Spiel (Genesis Wave). */
    wave?: 1;
    /** Holt X Kreaturen bis zu diesem Manawert zurück. */
    raise?: number;
    mill?: 1 | 2;
    /** Ab diesem X bekommt das Team +X/+X (Finale of Devastation). */
    over?: number;
  };
  /** Lässt Karten aus dem Exil spielen. Daraus schätzt die Testpartie, wie oft „cast from exile“ zutrifft. */
  impulse?: 1;
  /** Aus jedem Treasure, Food oder Clue wird eines von jeder Art (Academy Manufactor). */
  maker?: 1;
  /** Ein Treasure mehr bei jedem Erzeugen (Xorn). */
  hoard?: 1;
  /** Ein Food mehr bei jedem Erzeugen von Token, und drei Food werden eine Karte (Peregrin Took). */
  baker?: 1;
  /** Jedes Food gibt auch Mana (Night of the Sweets' Revenge). */
  pantry?: 1;
  /** Ab so vielen Angriffen bekommt das Team diesen Bonus (Beastmaster Ascension). */
  quest?: [number, number];
  /** Artefakte ohne Kreaturentyp greifen diesen Zug mit dieser Stärke an. */
  awaken?: number;
  /** Verdoppelt oder kopiert X-Zauber: 1 = jeden, 2 = den ersten im Zug. */
  doubleX?: 1 | 2;
  /** Nur in der Testpartie: so viele Karten deckt Genesis Wave gerade auf. */
  wave?: number;
  /** +N für alle eigenen Kreaturen. */
  anthem?: number;
  /** Nur diese Kreaturen bekommen `anthem` (Lords wie „Other Vampires you control“). */
  lord?: string;
  /** Alle anderen Kreaturen haben diese Grundstärke (Graaz). Der Unterschied zum Schnitt im Deck zählt als Bonus. */
  level?: number;
  haste?: 1;
  /** Fähigkeiten eigener Kreaturen gehen sofort, angreifen dürfen sie nicht (Tyvar, Thousand-Year Elixir). */
  quick?: 1;
  /** Doppelschlag oder zusätzlicher Angriff. */
  twice?: 1;
  /** Vervielfacht eigenen Schaden: [Faktor, auch im Kampf]. */
  amp?: [number, 0 | 1];
  /** Mehr Schaden je Treffer: [plus, auch im Kampf]. */
  plus?: [number, 0 | 1];
  /** Nicht-Kampfschaden macht je Treffer mindestens so viel. */
  least?: number;
  /** Beim Eintritt Gratis-Zauber aus jeder Bibliothek, z. B. Etali: [Zauber je Spieler, auch die eigene]. */
  loot?: [number, 0 | 1];
  /** Karten in den eigenen Graveyard beim Ausspielen. */
  mill?: number;
  dredge?: number;
  /** Sucht so viele Karten in den Graveyard (Entomb, Buried Alive). */
  /** Karten, die aus der Bibliothek in den Graveyard gehen, −1 = eine zusätzlich zur Karte für die Hand (Final Parting). */
  bury?: number;
  raise?: Raise;
  /** Mutate-Kosten und was beim Mutieren zurückkommt. */
  mutate?: number;
  mutRaise?: Raise;
  /** Enttappt beim Angriff alle eigenen Länder, das Mana geht in die zweite Hauptphase: je nach eigener Kreatur, Träger oder Team. */
  relight?: 'self' | 'gear' | 'team';
  /** Zauber, der allen eigenen Kreaturen für einen Zug Double Strike gibt (Akroma's Will). */
  onslaught?: 1;
  /** Eigene Kreaturen-Token haben diese Stärke (Divine Visitation). */
  divine?: number;
  /** Die Fähigkeit in `sinks` geht erst mit so vielen Marken. Je Gegner und Runde kommt eine dazu, wenn er keinen Schaden macht (Luminarch Ascension). */
  ascends?: number;
  /** Opfert eine Kreatur für Schaden in Höhe ihrer Stärke (Jarad, Brion Stoutarm): [Mana, 1 = tappt, 1 = trifft jeden Gegner, Kreaturentyp]. */
  fling?: [number, 0 | 1, 0 | 1, string];
  /** Opfert beliebig viele Kreaturen ohne Kosten. Zahl = Mana je Opfer, 'mill' = Karten nach Stärke. */
  outlet?: 'free' | 'mill' | 'draw' | number;
  /** Holt beim Sterben Kreaturen mit zusammen so viel Manawert ins Spiel (Protean Hulk). */
  legacy?: number;
  /** Was die Kreatur beim Sterben hinterlässt (Solemn Simulacrum, Kokusho, Worldspine Wurm). */
  last?: Omit<Trigger, 'on' | 'of'>;
  /** Verdoppelt bei jedem Angriff seine Marken. */
  swells?: 1;
  /** Beim Eintritt Marken auf alle Kreaturen, die diesen Zug kamen. */
  rally?: number;
  /** Kann stattdessen als Land gespielt werden. */
  orLand?: 1;
  /** Eigene Kreaturen kehren nach dem Tod einmal zurück (Luminous Broodmoth). */
  again?: 1;
  /** Kommt mit so vielen +1/+1-Marken, -1 = Kreaturen im Graveyard. */
  marks?: number;
  /** Verlässt das Spielfeld im Zug jedes Spielers und kehrt zurück, z. B. Norin the Wary. */
  blink?: 1;
  /** Bonus für alle für einen Zug, -1 = Zahl der Kreaturen. */
  overrun?: number;
  doubleTokens?: 1;
  /** Mehr +1/+1-Marken: [mal, plus], z. B. [1, 1] für Hardened Scales. */
  piles?: [number, number];
  /** So viele eigene Karten werden nach dem Ziehen abgeworfen. */
  toss?: number;
  /** Kapitel einer Saga, eines je Zug. `null` hat in den Testpartien keine Wirkung. */
  saga?: (Omit<Trigger, 'on' | 'of'> | null)[];
  /** Jeder Token bringt einen 1/1-Token mehr (Chatterfang). */
  chatter?: 1;
  /** Artefakte und Verzauberungen ab diesem Manawert greifen mit dieser Stärke an (Bello). */
  stirs?: [number, number];
  /** Artefakte sind Länder (Toph, the First Metalbender). */
  forges?: 1;
  /** Zahlt so viel für eine zusätzliche 1/1-Kopie. `broods`: alle eigenen Kreaturen können das (Zinnia). */
  offspring?: number;
  broods?: number;
  /** Jeden Zug eine Karte je Art aus dem Graveyard spielen (Muldrotha, Karador). Mit `|` getrennt: eine von beiden. */
  unbury?: [string, number][];
  /** Spontanzauber und Hexereien bekommen Flashback (Iroh). */
  recast?: 1;
  /** Kreaturen ab Manawert 4 greifen sofort an, sterben und ziehen eine Karte (Henzie). */
  blitz?: 1;
  /** Artefakte sind Food (Ragost). */
  feast?: 1;
  /** 1: kopiert Spontanzauber und Hexereien je vorher gespieltem (Thousand-Year Storm). 2: nur den letzten im Zug (Storm). */
  storms?: 1 | 2;
  /** Spontanzauber und Hexereien werden kopiert, wenn eine kleine Kreatur geopfert wird (Silverquill). */
  casualty?: 1;
  /** Karten dieser Art kommen für so viel Mana, lösen doppelt aus und greifen als Kopie sofort an (Ashling). */
  evokes?: [string, number];
  /** Kommt für so viel Mana selbst aus dem Graveyard zurück, wenn diese Art im Spiel ist. 'land': bei jedem Land. */
  rises?: [number, string];
  /** Aktivierte Fähigkeiten dieser Kartenart ('' = alle) kosten so viel weniger, mindestens {1}. */
  eases?: [string, number];
  /** Jeder kopierte Zauber wird einmal öfter kopiert (Twinning Staff). */
  staff?: 1;
  /** Kommt als Kopie eines eigenen Artefakts oder einer Verzauberung ins Spiel (Mirrormade). */
  mimic?: string;
  /** Proliferate wirkt einmal öfter (Tekuthal). */
  prolific?: 1;
  /** Marken sterbender Kreaturen bleiben erhalten (The Ozolith). */
  keeps?: 1;
  /** Gelesen, aber ohne Gegner wirkungslos: Ausweichen, Schutz, Flash, Graveyard-Hate. */
  idle?: 1;
  /** Undying oder Persist: stirbt zweimal. */
  undying?: 1;
  /** Spontanzauber und Hexereien kosten je eigener Kreatur {1} weniger. */
  affin?: 1;
  /** Diese Saga kommt am Ende verwandelt zurück, mit dieser Stärke (0: keine Kreatur). */
  flips?: number;
  /** Wirft die Hand ab und zieht so viele neue Karten (Wheel of Fortune). */
  wheel?: number;
  /** Macht passende eigene Zauber billiger: [Betrag, Arten]. Ohne Arten für alles, 'tribe'/'kind' = häufigste Art im Deck. */
  cheaper?: [number, string[]];
  /** Mana wächst mit: 'Creature', ein Typ wie 'Elf' oder 'Forest', 'power' (größte Stärke) oder 'grave' (Kreaturen im Graveyard). */
  bloom?: string;
  /** Aktivierungskosten für bloom. */
  bloomCost?: number;
  /** bloom gilt erst ab so vielen Kreaturen (Growing Rites of Itlimoc). */
  ripens?: number;
  /** Eigene Kreaturen dieses Typs geben Mana: [Typ, Mana je Kreatur, Gruppengröße, 1 = auch frische]. */
  lends?: [string, number, number, 0 | 1];
  /** Enttappt jeden Zug eine Manakreatur für so viel Mana. */
  wake?: number;
  /** Enttappt einmal alle eigenen Kreaturen. */
  untaps?: 1;
  /** Kreaturen dieses Typs enttappen jeden Zug einmal und bekommen eine Marke (Dionus). */
  twin?: string;
  /** Tappt so viele Kreaturen dieses Typs, jeder Gegner verliert so viel Leben (Lathril). */
  crew?: [number, string, number];
  /** So viele eigene Kreaturen lassen sich hiermit auch ohne Haste tappen (Crew, Springleaf Drum). */
  seats?: number;
  /** Tappt so viele Kreaturen oder Artefakte für eine Wirkung: [Anzahl, Typ, Wirkung, 1 = nur einmal pro Zug]. */
  taps?: [number, string, Omit<Trigger, 'on' | 'of'>, 0 | 1];
  /** Überschüssiges Mana für das Team: [Kosten, Bonus (-1 = größte Stärke), 1 = nur einmal pro Zug]. */
  pump?: [number, number, 0 | 1];
  /** Ein Angreifer bekommt jeden Zug +1 je Kreatur dieses Typs (Timberwatch Elf). */
  surge?: string;
  /** Erzeugt einen Token je Kreatur dieses Typs (Elven Ambush). */
  flock?: string;
  kin?: string;
  /** Bringt eine große Kreatur ohne ihre Kosten ins Spiel. */
  cheat?: 1;
  /** Zahl der Token beim Eintritt. */
  bodies?: number;
  /** Macht aus endlos eintretenden Kreaturen einen Sieg (z. B. Impact Tremors). */
  etbPayoff?: 1;
  /** Gewinnt mit leerer Bibliothek (Thassa's Oracle). */
  deckout?: 1;
  /** Mischt den Graveyard in die Bibliothek, wenn sie dort landet (Kozilek, Butcher of Truth). */
  reshuffles?: 1;
  /** Mittleres Bracket, das Spieler auf EDHREC Decks mit diesem Commander geben. */
  label?: number;
  banned?: 1;
}

export interface Combo {
  cards: string[];
  /** Zusätzlich nötige, nicht namentlich genannte Teile oder ein Abnehmer für unendliches Mana. */
  extra: number;
  /** Mana, das der Ablauf kostet. Der Preis der Karten in `hand` ist darin schon enthalten. */
  mana: number;
  /** Karten, die erst im Ablauf gewirkt werden. Alle anderen liegen vorher schon. */
  hand?: string[];
  twoCard: boolean;
  wins: boolean;
  /** Endlos eintretende Kreaturen, gewinnt nur mit passender Karte. */
  etb?: boolean;
  /** Andere Schleifen, die erst mit einer passenden Karte gewinnen, als Bits (LOOPS in combos.ts). */
  loop?: number;
  /** Karten im Deck, die aus der Schleife einen Sieg machen. */
  closers?: string[];
  /** Gewinnt erst im nächsten Zug, weil die Schleife nur das Spielfeld füllt. */
  slow?: boolean;
  /** Karte, die Commander sein muss. */
  commander?: string;
  /** Je prüfbarem Zusatzteil die Karten im Deck, die es liefern, z. B. alle Persist-Kreaturen. In `extra` mitgezählt. */
  needs?: string[][];
  result: string;
}

export interface DeckCard { card: Card; qty: number }

export interface Deck {
  name: string;
  commanders: Card[];
  main: DeckCard[];
  combos: Combo[];
}
