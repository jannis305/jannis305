# Pod Check

Web-App, die Commander-Decks vergleicht: Punkte, Profil, Bracket und ob die Runde zusammenpasst.

## Starten
```
npm install
npm run dev        # lokal öffnen
npm run dev -- --host   # auch am Handy im selben WLAN
```

## Befehle
| Befehl | Zweck |
|---|---|
| `npm test` | alle Prüfungen |
| `npm run build` | fertige App nach `dist/` |
| `npm run data` | Karten (Scryfall) und Combos (Commander Spellbook) neu laden. Die Kartendatei enthält keine IDs, der Name dient als Schlüssel: Das halbiert den Download (0,8 statt 1,7 MB) |
| `npm run staples` | messen, welche Karten cEDH-Decks gemeinsam haben |
| `npm run tournaments` | cEDH-Turniere von TopDeck.gg neu auswerten, braucht `TOPDECK_API_KEY` |
| `npx tsx scripts/fetch-reference.ts` | Referenzdecks von EDHREC neu laden |
| `npx tsx scripts/calibrate.ts` | Bewertung aller Referenzdecks anzeigen |

Hinter einem Proxy vor `npm run data` zusätzlich `NODE_USE_ENV_PROXY=1` setzen.

## Wo steht was?
- `src/rules/brackets.ts`: offizielle Regeln. Beim nächsten Bracket-Update hier anpassen, die Einteilung der Game Changer steht in `src/analysis/categorize.ts`.
- `src/analysis/weights.ts`: Standardgewichte, Schwellen, Punktebereiche.
- `src/analysis/simulate.ts`: Ablauf der Testpartien. `src/analysis/triggers.ts` liest auslösende Fähigkeiten und Team-Boni aus dem Regeltext.
- Pod-Größe: Gespielt wird gegen 40 Leben je Gegner. `PACE` in `src/analysis/weights.ts` gleicht aus, dass größere Pods alle Decks bremsen, damit Punkte und Brackets vergleichbar bleiben. Nach größeren Änderungen an der Simulation neu messen.
- Karten, die mit der Spielerzahl stärker werden (z. B. Etali, Norin, Purphoros), erkennt `scales` in `src/analysis/triggers.ts` am Regeltext. Eine Namensliste gibt es nicht. Gratis-Zauber aus fremden Bibliotheken werden als typischer Kartenmix geschätzt.
- Graveyard: Die Testpartien kennen Mill, Dredge, Sac Outlets, Death Trigger je Kreatur, Reanimation und Mutate-Commander wie Nethroi. Erkannt wird alles am Regeltext (`milled`, `raised` in `triggers.ts`). Protean Hulk, Hermit Druid, Fauna Shaman, Greater Good und Karten mit Land-Rückseite spielt die App ebenfalls aus. Mit Haste (auch „as though those creatures had haste“, z. B. Tyvar) tappen frische Kreaturen sofort, sonst erst im nächsten Zug. Kostensenker verbilligen nur passende Zauber und nie farbiges Mana, mitwachsende Dorks wie Priest of Titania geben mit dem Board mehr Mana. Auch Cryptolith Rite, Marwyn, Lathril, Lords für einen Typ und Pump-Fähigkeiten wie Ezuri werden ausgespielt; für Mana getappte Kreaturen greifen dabei nicht an. Nur Kreaturen zählen im Graveyard, Escape und gemillte Flashback-Karten fehlen.
- Wann Nethroi kommt (`ripe`): mit mindestens zwei Zielen im Graveyard, aber nicht, solange eine mindestens doppelt so starke Karte bezahlbar auf der Hand liegt. Längeres Warten auf einen volleren Graveyard war in 4.000 Partien nicht schneller. Diamond Lion (`lion`) gibt die Hand für 3 Mana ab, wenn der Commander dadurch sofort kommt und mehr bringt als die Hand. In Decks, die Lion's Eye Diamond für eine Combo brauchen, bleibt es liegen.
- Skullclamp (`clamp`): zieht nur, wenn 1 Mana bezahlt wird und ein kleines Token oder eine unwichtige Kreatur mit Toughness 1 stirbt, mit Sac Outlet auch eine größere. Auslöser von anderer Ausrüstung wirken erst, wenn eine angriffsbereite Kreatur sie trägt.
- Karten aus der Bibliothek direkt ins Spiel (`peek`, `dig`, gelesen von `readLook` in `gives.ts`): Collected Company, Gishath, Aang. Das Gefundene landet im Spiel und nicht zusätzlich auf der Hand, der Rest geht je nach Karte nach unten, auf die Hand oder in den Graveyard.
- Wann ein Permanent seine Karte gibt (`readGift` in `gives.ts`): beim Ausspielen, beim Sterben (`last`, Solemn Simulacrum), gegen ein Opfer (`cash`, Mind Stone) oder gar nicht. Mind Stone und Co. opfert die Simulation erst mit leerer Hand und genug Mana. Cycling (`cycle`) kostet sein Mana.
- Doppelseitige Karten (`shift`, `back`): Die Rückseite wirkt erst nach dem Umdrehen, bei Aang also erst, wenn eine andere Kreatur das Spielfeld verlassen hat. Räume öffnen ihre zweite Tür für deren Kosten. Esika wird als The Prismatic Bridge gespielt.
- Karten, die man bezahlen muss (`readEarned` in `triggers.ts`, Feld `earns`): Liegt ein Permanent mit Kartenvorteil im Spiel und der Text nennt dafür nur Kosten (Thrasios, Staff of Domination), ein Opfer (Yawgmoth) oder „when … enters“ (Kozilek), gibt es keine Gratiskarte je Zug. Nur wer durch Auslöser oder Dauerwirkungen zieht, zählt weiter als Motor mit einer Karte je Zug. Insight Engine und The Magic Mirror ziehen jedes Mal eine mehr (`climb`).
- Karten wie Teferi's Ageless Insight und Alhammarret's Archive (`brims`) ziehen selbst nichts. Sie verdoppeln jede zusätzliche Karte, den normalen Zug im Draw Step nicht.
- Upkeep: Was „at the beginning of your upkeep“ wirkt (`early`, Phyrexian Arena, Bitterblossom), kommt zu Beginn des Zugs und damit frühestens im Zug nach dem Ausspielen.
- Voltron: `readGear` in `triggers.ts` liest Ausrüstung, Auren, Pump-Zauber und Exalted. Alles hängt am Commander, sonst an der stärksten Kreatur. 21 Commander-Schaden oder 10 Infect schalten einen Gegner aus.
- Einmaliges Mana: Rituale und Lotus Petal (`burst`) gelten nur in dem Turn. Karten, die sich für Mana opfern (`spare`, z. B. Tinder Wall), geben es einmal, es bleibt bis dahin liegen. Lion's Eye Diamond zählt nur in Combos, weil es die Hand leert. Suspend-Karten ohne Manakosten (`suspend`) wirken erst nach ihren Turns.
- Tappen ohne Angriff (`seats`, `taps`): Vehicles und Springleaf Drum tappen auch Kreaturen, die gerade erst gekommen sind. Magda macht daraus sofort Treasures.
- Gratis angreifen (`put`): Kaalia und Ilharg heben die teuerste passende Karte für den Angriff auf. Lightning Greaves und Swiftfoot Boots geben Haste auch für Angriffs- und Tap-Fähigkeiten des Trägers.
- Länder und Schätze: zusätzliche Länder pro Zug, Fetchlands (zwei Eintritte), Länder aus Graveyard oder Bibliothek und Schätze (`readLands`, `coins`). Schätze bleiben bis zum Ausgeben liegen.
- Auslöser verdoppeln (`readEcho`, z. B. Isshin, Teysa Karlov), Lebensgewinn (zählt nur mit „whenever you gain life“), Abwerfen und Opfern der Gegner (`strip`, z. B. Tergrid), Gift und Proliferate. Eine Giftmarke zählt wie 4 Schaden, weil 10 Marken so viel bewirken wie 40 Schaden.
- Zauber auf eigene Kreaturen (`aims`): Zada kopiert sie auf das Team (`fan`), Feather holt sie zurück (`refund`), Heroic löst aus (`on: 'aim'`). Solche Zauber warten auf den Commander.
- Zauber mit Extra (`readSpells`): Cascade und Discover spielen den nächsten billigeren Zauber gratis, auch wenn ein anderer Commander Cascade verleiht (Zhulodok, The First Sliver). Flashback geht nach dem Ausspielen ein zweites Mal, wenn es Mana kostet. Storm wartet, bis im Zug drei Zauber gespielt sind. Myriad trifft auch die anderen Gegner. Frantic Search und Co. geben das Mana der enttappten Länder zurück.
- Länder in Massen (`relands`): Splendid Reclamation und Lumra holen alle Länder aus dem Graveyard, Scapeshift tauscht sie aus. Jedes Land löst Landfall einzeln aus. Bedingungen wie „sieben Länder mit verschiedenen Namen“ (`min`) gelten vereinfacht ab der Anzahl, die Namen prüft die App nicht.
- Treasure, Food und Clue sind Token wie andere auch (`craft`): Sie lösen Token-Auslöser aus und zählen als Artefakte. Übriges Mana macht Clues zu Karten. Food wird gegessen, wenn eine Karte auf gewonnenes Leben wartet. Academy Manufactor, Xorn und Peregrin Took vermehren sie. Ein d20 zählt als zehn.
- Auslöser mit Einschränkung: `heavy` ist der Mindest-Manawert, `src` die Herkunft (Exil, Graveyard, außerhalb der Hand, nicht gezaubert). Karten, die man aus dem Exil spielen darf (`impulse`), liegen in der Testpartie auf der Hand. Deshalb trifft „from exile“ so oft zu, wie ihr Anteil am Deck ist.
- Wenn-Bedingungen am Anfang einer Wirkung (`limit`): „if you gained life this turn“, „if you control your commander“, City's Blessing, Giftmarken, drei oder mehr Artefakte (`min`) und „if you control no Snakes“ (`none`). Was ein Deck allein nie erfüllt, zählt nicht.
- Gratis-Zauber (`gratis`: Omniscience, Dracogenesis, Rooftop Storm), Infect fürs ganze Team (`plague`: Triumph of the Hordes, wird erst gespielt, wenn es gewinnt), Mirror Entity (`even`) und Stärke-Grenzen bei Auslösern (`strong`, `weak`: Garruk's Uprising zieht nur für Kreaturen ab Stärke 4).
- Geteilte Karten und Räume (`layout: split`) zählen mit Kosten und Text der günstigeren Hälfte, nicht mit beiden zusammen.
- Token-Kopien (`dupe`: Heat Shimmer, Kiki-Jiki, Extravagant Replication, Populate) kopieren die beste eigene Kreatur oder den besten Token. Kopien mit „sacrifice“ oder „exile“ gelten nur für den Zug.
- Kosten außer Mana (`readDues` in `gives.ts`): ein Opfer (`offer`, Village Rites), eine Handkarte (`stake`, Chrome Mox), ein Gegenstück im Spiel (`ready`, Mox Opal), steigender Upkeep (`ages`, Mystic Remora). Tutoren, die oben auf die Bibliothek legen (`atop`), ersetzen die gezogene Karte. Karten aus dem Graveyard (`recall`, Eternal Witness) kommen wirklich von dort.
- Fähigkeiten für Mana (`sinks`: Kosten, nur einmal pro Zug, Wirkung) nutzen das Mana, das am Ende des Zuges übrig ist. Suche direkt ins Spiel (Sisay) kommt zuerst, der Blick auf die obersten Karten (`peek`: Kinnan) erst, wenn die Hand das Mana nicht braucht. Fähigkeiten mit Opfern oder Bedingungen („activate only if“) zählen nicht.
- Eminence (`zone`) wirkt schon aus der Command Zone: The Ur-Dragon, Edgar Markov, Inalla. Magda opfert Treasures (`spend`), Hakbal erkundet (`explore`), Eluge und Aminatou verbilligen den ersten passenden Zauber im Zug (`sale`), Sneak Attack lässt die Kreatur nur einmal angreifen (`brief`).
- Opfern (`sac`): Fetchlands, ausgegebene Treasures, gegessenes Food, geknackte Clues und geopferte Token lösen Korvold, Mirkwood Bats, Titania oder The Gitrog Monster aus. Länder werden für Zuran Orb oder Hearthhull (`raze`) nur geopfert, wenn es sich lohnt und genug liegen bleiben.
- Andere Siege (`wins`): Felidar Sovereign, Revel in Riches, Mechanized Production, Approach of the Second Sun, Darksteel Reactor, Halo Fountain oder Laboratory Maniac gewinnen in den Testpartien, sobald die Bedingung erfüllt ist. Bei Lebenspunkten sind 8 Punkte Verlust durch Angriffe eingerechnet.
- Massenrückholung (`revive`): Replenish, Wake the Past und Co. kommen, wenn mindestens drei passende Karten im Graveyard liegen.
- Abwerfen (`toss`, `wheel`): Looten und Zusatzkosten nehmen die schwächste Karte aus der Hand, überzählige Länder zuerst. Auslöser dafür sind `on: 'toss'`, für Karten aus dem Graveyard `on: 'leave'`. `ghost` legt eine Token-Kopie aus dem Graveyard ins Spiel (The Scarab God, Hashaton).
- +1/+1-Marken (`piles`, `on: 'mark'`, `dbl` 4 bis 6): Hardened Scales und Branching Evolution vermehren Marken, Parallel Lives nur Token. Verdoppelte Marken bleiben liegen.
- Sagas (`saga`): ein Kapitel je Zug, `null` heißt ohne Wirkung in den Testpartien. Danach wird die Saga geopfert (`on: 'finale'` für Tom Bombadil und Narci) oder kommt verwandelt zurück (`flips`).
- Commander-Mechaniken: Erfahrungsmarken (`xp`), Karten aus dem Graveyard spielen (`unbury`, je Eintrag eine Karte pro Zug), zusätzliche Upkeeps (`early`, `upkeep`), Opfern für eine Wirkung (`sac`: erst Token, dann Kreaturen mit wenig Wert), `offspring`/`broods`, Chatterfang (`chatter`), Bello (`stirs`), Henzie (`blitz`), Iroh (`recast`), Affinity für Zauber (`affin`).
- Kopierte Zauber (`copy`, `storms`, `casualty`): Kopien wirken wie das Original, Kopien von Kreaturen sind Token, legendäre Karten bleiben einfach. Ashling (`evokes`) macht teure Elementals billig und kopiert sie.
- Aus dem Graveyard zurück (`rises`: Preis und nötiger Typ, 'land' bei Landfall) kommen Gravecrawler und Co. mit übrigem Mana. Mit Opferstelle und Blood Artist wiederholt sich das. `undying` steht für Undying und Persist: Die Kreatur stirbt zweimal.
- Artefakte opfern (`eats` in `sinks`): erst Clue, Food und Treasure, mit Ragost (`feast`) oder für große Wirkungen (Time Sieve, Goblin Welder) auch Thopter und Artefakte ohne eigene Wirkung. Am Ende des Zuges prüft die Simulation, ob alle Artefakte zusammen den Tisch ausschalten (Breya, Marionette Master).
- Krark-Clan Ironworks (`smelt`) und Altäre zahlen fehlendes Mana für Combos, Commander und teure Karten.
- Tutoren (`hunt`) finden nur, was ihr Text erlaubt, und nur, was noch in der Bibliothek ist. Combo-Teile, die einmal wirken, bleiben auf der Hand, bis die Combo fertig ist.
- Zauber von der Bibliothek (`topcast`): Mystic Forge, Bolas's Citadel. Karten gegen Leben (`bleed`): Ad Nauseam, Necropotence, Griselbrand. Combo-Decks graben damit weiter, bis die Combo beisammen ist.
- Karten, die jeden Zug suchen (`probe`, gelesen von `readProbe`): Razaketh, Captain Sisay, Fiend Artisan, Fauna Shaman, Survival of the Fittest. Sie suchen zuerst, was der Combo fehlt, und geopfert oder abgeworfen wird die Karte mit dem kleinsten Wert. Ohne Tappen höchstens dreimal je Zug.
- Entomb, Buried Alive und Co. (`bury`) legen ihr Ziel in den Graveyard und werden nur gespielt, wenn das Deck etwas zurückholt oder Underworld Breach das Combo-Teil spielen kann. Final Parting (−1) holt dazu eine Karte auf die Hand.
- Nach dem Angriff folgt eine zweite Hauptphase, wenn er Mana, Karten oder Landdrops gebracht hat (Ancient Copper Dragon, Klauth). Sword of Feast and Famine, Bear Umbra und Nature's Will enttappen dafür die Länder (`relight`).
- Akroma's Will (`onslaught`) kommt nur für einen Angriff ab 14 Schaden oder für den Sieg, sonst bleibt es als Schutz auf der Hand. Luminarch Ascension (`ascends`) sammelt eine Marke je Gegner und Runde, am Tisch eine weniger, wenn man Leben verloren hat. Divine Visitation (`divine`) macht Kreaturen-Token zu 4/4. Zauber mit Paradigm wirken jeden Zug noch einmal.
- Kreaturen gegen Schaden opfern (`fling`): Jarad und Brion Stoutarm warten, bis es für den Sieg reicht oder die Kreatur weniger wert ist als ihr Schaden. Urza spielt mit übrigem Mana die oberste Karte gratis (`lucky`).
- Double Strike (`dbl`): 7 = nur für sich selbst, 8 = für jede Kreatur des Typs (Atarka), beides einmal je Zug. Verdoppelte Stärke (1) zählt dagegen jedes Mal (Tifa Lockhart).
- Mulligans: Combo-Decks mit mindestens fünf Tutoren geben beim ersten Blick und nach dem Gratis-Mulligan auch langsame Hände zurück (`EAGER`). Die Gewichte stammen aus 18.500 Starthänden der cEDH-Listen.
- Underworld Breach spielt Combo-Teile auch aus dem Graveyard und wird am Ende des Zuges geopfert. Austauschbare Combo-Teile, etwa die Cantrips für Stella Lee, bleiben auf der Hand.
- Jeska's Will rechnet mit sechs Karten auf der vollsten gegnerischen Hand, Mana Geyser mit neun getappten Ländern. Beides ist geschätzt.
- Rituale (`burst`) zahlen den Commander, Combos, Karten gegen Leben und den Tutor für das letzte Combo-Teil. Fehlt nur noch ein Teil, bleiben sie dafür auf der Hand. Spirit Guides (`exile`) kosten nichts.
- Alles auf einen Zug: Rain of Filth (`filth`) gibt je Land ein Mana mehr und kostet alle Länder, die App nimmt es nur für die Combo oder Ad Nauseam. Final Fortune (`fortune`) kommt, wenn die Combo bereitliegt und nur Mana fehlt. Gewinnt der Extrazug nicht, ist die Partie verloren. City of Traitors (`brittle`) geht mit dem nächsten gespielten Land.
- Tutoren auf dem Commander wirken beim Eintreten, wenn sie sicher sind: Godo legt Helm of the Host direkt ins Spiel. Combos mit Ausrüstung kosten zusätzlich das Anlegen, außer sie legt sich selbst an (Nim Deathmantle, Sword of the Meek, Living weapon).
- Artefakt-Decks: Arcum Dagsson (`probe`) opfert ein Artefakt-Token und legt ein Artefakt ins Spiel, das keine Kreatur ist. Moonsilver Key kostet noch einmal {1} und findet nur Artefakte, die Mana machen (`$`). Planeswalker suchen mit ihrer Fähigkeit (`fetch`) statt beim Ausspielen und bekommen Loyalität durch Auslöser (`loyal`). The Reality Chip (`hitch`) wirkt erst angelegt. Uthros Research Craft zieht, sobald die Kreaturen zusammen Stärke 3 haben. Copy Artifact wartet auf ein eigenes Artefakt, ab Turn 3 kopiert es sonst einen Manastein der Gegner. Windfall und Co. tauschen auch eine volle Hand, wenn fast nur Länder und tote Karten darin sind.
- Karten wie Rhystic Study ziehen je Gegner: Kostet der Ausweg {1}, zahlt etwa jeder zweite, bei {4} jeder fünfte. Geschätzt, nicht gemessen. The One Ring (`climb`) zieht jeden Turn eine Karte mehr, Tymna (`reach`) eine je Gegner, höchstens so viele, wie Kreaturen angreifen.
- Ring (`tempt`): ab zwei Versuchungen Karte ziehen und abwerfen beim Angriff, ab vier 3 Leben je Gegner. Dungeons (`venture`, mit Initiative `lead`): vier Räume wie in der Lost Mine, mit Initiative fünf wie in der Undercity, die Wirkungen sind vereinfacht.
- Rad-Marken (`rads`): Gegner verlieren je Zug knapp zwei Drittel ihrer Marken als Leben. Dabei und bei anderem Millen lösen Karten mit `on: 'milled'` aus (The Wise Mothman).
- Zauber aus dem Graveyard (`recite`): Mizzix's Mastery, Kess, Torrential Gearhulk. Jeder Zauber geht danach ins Exil. Training Grounds und Co. (`eases`) senken die Kosten von Fähigkeiten.
- Stärke nur für einen Turn (`hulk`): Prowess, Goblin Piledriver. Ländersuche auf die Hand (`plow`): Sylvan Scrying, Land Tax mit einem Land je Turn, weil nicht immer ein Gegner mehr Länder hat.
- Zusätzliche Combats (`phase`) zählen nur mit ihrer Bedingung: Najeela braucht fünf freie Mana, Moraug einen Landfall. Die Gebühr wird nur zurückgelegt, wenn das Board mindestens 8 Stärke hat.
- Wer verstärkt wird: `whose` schränkt +1/+1-Marken ein (Edgar Markov nur Vampire), `lord` den festen Bonus (Lord of Atlantis). Der Lord zählt mit dem Anteil der Kreaturen und Token im Deck, die wirklich passen.
- Götter (`sleeps`) greifen erst an, wenn die Devotion reicht. Exalted und Co. (`alone`) gelten für einen Angreifer, nicht für das Team.
- Token zählen nur, wenn sie ohne Bezahlung kommen. Was eine Kreatur beim Sterben hinterlässt, steht in `last` (Solemn Simulacrum, Kokusho): Solche Kreaturen werden zuerst geopfert.
- Seltene Regeln, die fast nur auf Commandern stehen, sammelt `readRare`. Ein Background gibt seinen Text dem Commander (`readBackground`), feste Boni wirken wie eine Aura.
- „Of the chosen type“ heißt `lord: 'tribe'`: der häufigste Kreaturentyp im Deck. `level` ist die Grundstärke, die andere Kreaturen bekommen (Graaz).
- „Tap three untapped Merfolk: …“ heißt `taps`. Frische Kreaturen tappen zuerst, Angreifer nur, wenn die Wirkung mehr bringt als ihr Schaden. Für Mana heißt es `lends`, auch mit Artefakten (Urza).
- `src/analysis/playtests.ts` enthält alle Aufträge, die viele Testpartien spielen, `src/analysis/turns.ts` die Kleinigkeiten, die auch die Oberfläche braucht. Die Oberfläche importiert `simulate.ts` und `playtests.ts` nie direkt, sonst lädt sie beim Start rund 100 KB mehr.
- „Cards to try“ (`suggestCards.ts`): `candidates` wählt 60 beliebte Karten, deren Merkmale im Deck viel häufiger sind als sonst. In zwei Runden mit je 5.000 Partien ersetzen sie zufällige Karten des Decks. Gezeigt wird nur die zweite Runde, sonst sähen Glückstreffer zu gut aus.
- `cardImage.ts` zeichnet das Deck (`drawCard`) und den Pod (`drawPod`) als Bild zum Teilen, mit denselben Bausteinen.
- Jedes Deck merkt sich in `before` die Liste vor der letzten Änderung. Daraus entsteht „Last change“ auf der Deckseite.
- Die Tests laufen auf GitHub etwa dreimal so lang wie hier, deshalb hat jeder 20 Sekunden Zeit.
- Ramp kommt vor dem Commander, außer er würde dadurch einen Zug später gespielt.
- Commander auf Lesefehler prüfen: alle Commander mit demselben schwachen Deck spielen lassen und die schnellsten nachlesen. Wer dort weit vorne liegt, ohne dass der Text es hergibt, ist falsch gelesen.
- Kopien eigener Artefakte und Verzauberungen (`mimic`): Mirrormade, Sculpting Steel. Kopiert wird das wertvollste, das nicht legendär ist.
- Ohne Gegner wirkungslose Karten (`idle`: Ausweichen, Schutz, Flash, Graveyard-Hate) gelten als gelesen und stehen nicht unter „can't read“.
- „Win paths“ zählt Combos, Finisher, Burn und Locks. Siege im Kampf stecken schon in „Speed“. Getestet: Ein Zuschlag dafür passte schlechter zu den Angaben der Spieler.
- Artefakte und Verzauberungen lösen beim Eintreten aus (`arrive`), auch Treasure, Food und Clue.
- Manafarben (`cover`, `payable`): Eine Karte kommt erst, wenn genug Quellen ihrer Farben liegen. Treasures zahlen jede Farbe, Fetchlands holen, was am meisten fehlt, Hybridkosten gehen immer. Die Deckseite zeigt je Farbe, wie oft sie in Turn 4 fehlt (`stuck`). Signets und Filterlands zählen netto, Dreifarben-Länder geben ein Mana.
- X-Zauber (`readX`, Feld `x`): Was X bewirkt (Stärke, Token, Karten, Schaden, Mana, Suche ins Spiel). In den Testpartien kommen sie zuletzt und nehmen das ganze übrige Mana, aber erst ab einem sinnvollen X (`min`) oder wenn sie gewinnen. Zaxara, Unbound Flourishing und Magus Lucea Kane zählen mit.
- „Choose one“ (`modal`): Es zählt der Punkt mit der größten Wirkung, bei „one or more“ zählen alle. Auslöser beim Erzeugen von Token (`token`) reagieren auch auf Treasures.
- Planeswalker (`walk`): `readWalk` liest Loyalität und Fähigkeiten. In den Testpartien nutzt jeder pro Zug eine davon, abgewogen nach Wirkung und verbleibender Loyalität. Proliferate erhöht sie. Embleme zählen nicht, und Gegner greifen Planeswalker nicht an.
- Schutz (`shield` in `categorize.ts`): Umlenken, Silence-Effekte, Hexproof oder Indestructible für das Team und Schutz-Ausrüstung zählen zur Interaktion, aber schwächer als Antworten.
- Extrazüge (`encore`) spielt die App als weiteren Zug in derselben Runde. Ninjutsu (`ninja`, mit Satoru Umezawa `ninjas`) nimmt einen kleinen Angreifer zurück auf die Hand. Mit Seedborn Muse und Co. (`wakes`) lösen Tap-Fähigkeiten auch in den Zügen der Gegner aus, und Karten mit Flash werden dort bezahlt. Amass zählt als wachsender Token.
- Mengen nach dem Board: Kreaturen wie Adeline wachsen mit (`star`), Auslöser wie bei The Scarab God zählen, was wirklich im Spiel ist (`by`, gerechnet in `amount`). `now` ist dasselbe für einmalige Wirkungen (Gray Merchant). „You may pay {1}“ kostet Mana (`fee`). Morophon und K'rrik sparen farbiges Mana (`prism`), Fist of Suns deckelt die Kosten (`flat`), Phyrexian Mana wird mit Leben bezahlt (`phy`), Changelings haben jeden Kreaturentyp im Deck (`shifter`).
- Regeln fürs Team (`readTeamRules`): Token-Kopien (Miirym), Schaden nach Widerstandskraft (Doran, Arcades), Defender greifen sonst nicht an, Shared Animosity, Anger im Graveyard, Rabatte nach Board (Affinity, Convoke, The Great Henge). Mill (`rout`) leert drei Bibliotheken zu je 90 Karten. „Whenever you draw a card“ löst bei jeder gezogenen Karte aus.
- Tempo: `alike` in `simulate.ts` gibt allen Karten dieselben Felder, das spart rund ein Drittel Rechenzeit.
- Combos mit einem Zusatzteil wie „eine Persist-Kreatur“ (`needs`) gelingen in den Testpartien erst, wenn eine passende Karte da ist, Tutoren suchen danach. Nicht prüfbare Zusatzteile klappen in zwei von drei Zügen.
- Schleifen ohne eigenen Sieg (`LOOPS` in `src/data/combos.ts`) gewinnen erst mit der passenden Karte: endlos sterbende Kreaturen mit Blood Artist, endlose Karten mit Thassa's Oracle, endlose Zauber mit Grapeshot. Die App nennt sie bei „Combos“ hinter „Wins with“.
- Aufwendige Voraussetzungen einer Combo (`HARD`), etwa vier Squirrels oder eine volle Hand, zählen wie ein Zusatzteil.
- Findet eine Suche das nächste Combo-Teil nicht, weil es der falsche Typ ist, holt sie ein Teil der nächstbesten Combo (`lure`). Beispiel: Sisay findet nur legendäre Karten.
- Combos: Unendliches Mana aus zwei Karten zählt nur als Zwei-Karten-Combo, wenn sie höchstens 4 zusätzliches Mana braucht (`MAX_MANA_COMBO` in `src/data/combos.ts`). `npm run data` bricht ab, wenn Commander Spellbook seine Felder ändert oder bekannte Combos fehlen.
- `src/analysis/stax.ts`: Stax-Karten nach Härte.
- `src/analysis/commander.ts`: Zuschlag für den Commander und welche Karten er braucht. Oben stehen Handkorrekturen, z. B. für Vivi.
- `scripts/commander-strength.json`: Stärke der 500 häufigsten Commander, aus den Bracket-Angaben der Spieler auf EDHREC. Neu holen mit `npx tsx scripts/fetch-commanders.ts`, danach `npm run data`.

## Partien am Tisch
Im Reiter „Simulate“ spielen 2 bis 6 Decks gegeneinander, auf freien Plätzen sitzen Bots. Nach 400 Partien zeigt die App Siege je Deck, das Ende der Partien und verhinderte Siegversuche.
- `src/analysis/simulate.ts`: `prepare` bereitet ein Deck vor, `start` liefert eine Partie, die nach jedem Zug anhält (`step`). Ohne Tisch läuft sie wie die normalen Testpartien. Alles, was nur mit Mitspielern gilt, hängt an `table`.
- `src/ui/back.ts`: die Zurück-Taste. Jede offene Ebene (Reiter, Deck, Editor, angesehene Partie, Zähler) meldet sich mit `useLayer` an und bekommt einen Eintrag im Verlauf. „Zurück“ schließt die oberste Ebene, von der Deckliste aus verlässt es die App. `useScroll` kehrt beim Schließen an die alte Stelle der Liste zurück. Der Editor fragt nach, bevor Änderungen verloren gehen.
- `src/analysis/podGame.ts`: der Tisch. `playPod` lässt reihum ziehen, wählt Angriffsziele (`attack`, meist der Stärkste), lässt blocken, kontern (`allows`, `claim`), Removal und Boardwipes verteilen. Gegner sehen die Hand nicht, nur ihre Größe.
- Wer als Bedrohung gilt: `might` bewertet, was offen liegt (Schaden pro Zug, Board, Kreaturen, Mana, Handkarten, Stax, sichtbare Combo-Teile), `chance` nimmt das Leben dazu. Die Gewichte sagen in 10.000 Partien mit ausgelosten Zielen den Sieger voraus. Angriffe richten sich nach `might`, Removal, Burn, Boardwipes und Counterspells nach `chance`.
- Welche Karte gefährlich ist: `fear` in `simulate.ts`, also ihr Wert im Spiel plus Aufschlag für Game Changer, Kartenmotoren, Extrazüge und Finisher. Der letzte Counter bleibt für Siegversuche, in cEDH gewinnt man damit messbar öfter.
- Neue Regeln so prüfen: Ein Spieler nutzt sie, drei mit gleich starken Decks nicht. Gewinnt er seltener als 25 %, ist die Regel schlecht.
- `src/analysis/answers.ts`: liest Evasion, Boardwipes, Grenzen von Removal und Countern und Karten wie Propaganda.
- `src/analysis/strikes.ts`: liest, wann Removal von Permanents wirkt (`kill`): beim Eintreten, jeden eigenen Zug (Angriff, Upkeep, Tappen), nur mit Auslöser, gegen das eigene Opfer oder als Fähigkeit eines Planeswalkers, dazu die Manakosten. Steht „sacrifices a creature“ auf der Karte, wählen die Gegner selbst und geben ihr Schwächstes her (`bait`), außer die Karte verlangt das Stärkste. In den Solo-Testpartien spielt das keine Rolle.
- `public/bots.json`: die Decks der Bots, 17 Durchschnittslisten von EDHREC je Bracket 2 bis 4 und cEDH-Listen, die die App selbst als cEDH erkennt. Neu bauen mit `npm run bots`.
- `src/ui/PodReplay.tsx`: „Watch one game“ zeigt eine der 400 Partien Zug für Zug. Die Ereignisse entstehen nur, wenn `playPod` Namen bekommt, das Ergebnis bleibt gleich.
- Was in fremden Zügen passiert (Norin, Rhystic Study, Sheoldred), löst am Tisch `passing` nach jedem Zug eines Gegners aus. Die anderen können die Karte also vorher entfernen. Allein gespielt zählt es weiter im eigenen Zug.
- Die Bedrohung durch Direktschaden steht in `Signs.heat`. Removal trifft bevorzugt die Karte, die zuletzt am meisten Schaden gemacht hat (`harm`).
- `mana` einer Combo ist der Preis des ganzen Ablaufs, Karten aus `hand` eingeschlossen. Die Simulation zieht deren Kosten ab, damit sie nicht doppelt zählen.
- „How your decks lose“ (`Losses` in `src/ui/SimulatePage.tsx`): wie oft ein Deck rausfliegt und wie oft vorher jemand anders gewinnt. Die Vergleichszahlen `TYPICAL` sind Mediane der Bot-Decks, nach `npm run bots` neu zählen.
- Nach Änderungen prüfen: gleiche Decks gewinnen gleich oft, stärkere Brackets öfter, höhere Brackets sind früher fertig (`tests/podGame.test.ts`).
- Stax (`lock`, gelesen von `readLock` in `stax.ts`): Jede Karte verbietet den Gegnern, was ihr Text sagt, z. B. mehr als einen Zauber pro Zug, Suchen, Kartenziehen, Mana aus Artefakten oder den Commander. Steuern machen Zauber teurer. Mit Grand Abolisher und Teferi kann im eigenen Zug niemand antworten. Winter Orb lässt ein Land enttappen, Static Orb zwei Permanents (`lands`, `rest`). Was solche Karten sonst an Mana kosten, ist geschätzt (`mana`).
- Stax, der alle trifft (`both`), bremst auch den Besitzer. Umgehen kann er es so: Karten, die nur ungetappt wirken (`idle`: Winter Orb, Static Orb, Trinisphere), tappt er im Endstep vor seinem Zug, wenn er ein Artefakt jederzeit tappen kann (`stills`, gelesen von `tapsOwn`: Urza, Clock of Omens, Icy Manipulator). Seedborn Muse und Wilderness Reclamation enttappen in fremden Zügen. Würde die Karte den Besitzer mehr bremsen als die anderen, bleibt sie auf der Hand (`backfires`).
- „Locked out“: `grip` vergleicht zu Beginn jedes Zugs, wie viel Mana ein Spieler mit seiner Hand und dem Commander verbauen könnte, mit und ohne Stax. Nimmt Stax zwei Züge hintereinander mindestens 80 % (`LOCKED`), gilt er als ausgesperrt. Gemessen an 7.200 Partien mit Stax-Decks: So jemand gewinnt noch drei Viertel so oft wie ein freier Spieler. Gegen normale Decks schlägt die Anzeige praktisch nie an.
- Angriffe unter Stax: Was nicht enttappt (`wake`: Static Orb, Stasis, Smoke), greift im nächsten Zug nicht an und blockt nicht. Propaganda und Ghostly Prison (`gate.pay`) kosten Mana je Angreifer, dafür ist ein Drittel des Manas da. Silent Arbiter und Crawlspace (`gate.few`) begrenzen die Zahl der Angreifer. Wer nicht durchkommt, greift mit dem Rest den Nächsten an.
- Authority of the Consuls und Blind Obedience (`dazed`): Kreaturen kommen getappt, also keine Haste und keine frischen Blocker. Torpor Orb (`hollow`): Kreaturen, die ins Spiel kommen, lösen Karten wie Impact Tremors nicht aus. Die eigene Fähigkeit der Kreatur wirkt in der Simulation trotzdem noch. Beide Arten sperren niemanden aus (`binding`).
- Blocker zu Hause lassen: Jeder Angriff wägt ab, was er beim Stärksten anrichtet und was die fehlenden Blocker kosten. Die Regel gewann in 7.200 Partien 1,3 Punkte öfter als die alte Schwelle.
- Bekannte Schwächen: Langsame Stax-Decks (Hokori, Grand Arbiter, Yasharn) gewinnen wohl zu selten. Sie sperren den Tisch aus, haben dann aber selbst kaum Mana und Karten für den Sieg. Absprachen, Bluffs und gestohlene Karten fehlen.

## Bracket mit Sieg-Turn
Das Bracket richtet sich zuerst nach den Karten (`RULES` in `src/rules/brackets.ts`). Danach spielt jedes Deck 240 Partien gegen drei Bots dieses Brackets (`src/analysis/pace.ts`). Gewinnt es zu oft vor dem Turn, den Wizards für das Bracket nennt (`EXPECTED_TURN`: 8, 7 und 5 für Bracket 2, 3 und 4), steigt es um eine Stufe und spielt dort noch einmal. Sinken kann es nie, und Punkte und cEDH-Erkennung ändern sich nicht.
- `EARLY_LIMIT`: ab diesem Anteil früher Siege steigt ein Deck (15, 12 und 8 %). Gemessen an den Referenzdecks, höchstens jedes zehnte liegt über der Grenze. Nach Änderungen an den Partien neu messen.
- `src/data/background.ts`: rechnet im Hintergrund, nachdem alle Punkte dastehen, und speichert das Ergebnis je Liste (siehe „Schnell öffnen“).
- Ohne Bots, etwa offline direkt nach dem ersten Öffnen, gilt nur das Bracket nach Karten.

Auf der Games-Seite steht ab drei eingetragenen Partien die simulierte Siegquote neben der echten. Dafür spielt die App dieselben Pods nach (`podsToCompare` in `src/analysis/gameLog.ts`).

## Schnell öffnen
Beim Öffnen rechnet die App nichts neu. Mit zwölf Decks stehen alle Punkte nach etwa 0,45 Sekunden da, vorher waren es 5 (Chromium, Prozessor auf ein Viertel gedrosselt).
- `src/data/results.ts`: speichert die Testpartien je Deckliste und Pod-Größe auf dem Gerät, `deckvergleich-sims-v1` für die Punkte und `deckvergleich-pace-v2` für Bracket und Tischpartien. Zwölf Decks brauchen rund 20 KB. Ist der Speicher voll, fallen diese Ergebnisse weg, die Decks bleiben.
- Gerechnet wird nur, wenn eine Liste neu oder geändert ist oder sich die Pod-Größe ändert.
- Auch „Simulate“ (`deckvergleich-tables-v1`), „Best and weakest cards“ und „Cards to try“ (`deckvergleich-cards-v1`) stehen nach dem Schließen der App noch da. Nach einem Update bieten sie an, neu zu rechnen.
- Nach einem Update mit anderen Karten oder Regeln bleiben die alten Ergebnisse stehen, und die Deckliste weist darauf hin. „Refresh“ spielt alle Testpartien neu und nennt Decks, deren Punkte sich ändern. Ohne Update kommt dasselbe heraus, denn die Partien sind bei gleicher Liste immer gleich gemischt.
- `src/data/worker.ts`: verteilt die Decks auf bis zu vier Worker, ein Prozessorkern bleibt für die Oberfläche frei. Worauf jemand wartet (Kartentausch, Starthand), kommt vor den übrigen Decks.
- `cards.json` hat eine Karte je Zeile, Basic Lands und beliebte Karten zuerst. `CardIndex` liest nur so weit, bis alle Karten der Decks gefunden sind, und packt nur diese aus. Jeder Name gehört dort nur einer Karte.

## Aussehen
Ein Deck sieht aus wie eine Magic-Karte: Rahmen in den Farben des Commanders, Punkte als Power/Toughness-Box.
- `src/ui/magic.ts`: Farben und ihre gedruckte Reihenfolge, Rahmenverläufe.
- `src/data/manaCost.ts`: Manakosten als Symbole und die Deckliste nach Kartentypen. In `cards.json` steht `cost` nur, wenn sich die gedruckten Kosten nicht aus `mv` und `pips` ergeben (X, Hybrid, Phyrexian, ohne Kosten).
- `src/ui/fonts/`: Schriften und Symbole, Lizenzen in `LICENSES.txt`. `symbols.woff2` enthält nur die benutzten Zeichen der Schrift „Mana“ (7 statt 187 KB). Für ein neues Zeichen mit `pyftsubset mana.ttf --unicodes=… --flavor=woff2` neu erzeugen und in `style.css` eintragen. In Grenze und Alegreya Sans sind gleich hohe Ziffern (`lnum`) fest eingestellt, weil das Deckbild (`src/ui/cardImage.ts`) sie sonst nicht nutzen kann.
- Keine Schriften, Logos oder Bilder von Wizards verwenden. Der Hinweis auf die Fan Content Policy steht unten in den Settings und muss bleiben.

## Punktzahl einordnen
„Where … points stand“ auf der Deckseite zeigt, wo Precons, Decks für Bracket 2 bis 4 und cEDH-Listen liegen (`TYPICAL` in `src/analysis/weights.ts`). Ein Test schlägt an, wenn die Bereiche für Precons und Bracket 2 bis 4 nicht mehr stimmen. Den Bereich für cEDH und den Bestwert nach größeren Änderungen an den Testpartien von Hand nachmessen.

## Symbol
`public/icon.svg` ist die Vorlage. Daraus stammen `icon-192.png`, `icon-512.png`, `icon-maskable-512.png` (mit Rand, Android schneidet es zu) und `apple-touch-icon.png` (ohne runde Ecken). Die PNGs gehören nicht zum Offline-Paket.

## Spieler und Deckwechsel
Jedes Deck kann einem Spieler gehören. In der Runde spielt jeder höchstens eines davon. Passt die Runde nicht, sucht `src/analysis/suggestSwaps.ts` unter den anderen Decks derselben Spieler nach Wechseln, möglichst nur einem. Dazu kommen ausgeglichene Runden, die insgesamt schwächer oder stärker sind.

## Karten austauschen
Auf der Deckseite testet „Try card swaps“ Änderungen, ohne die Liste zu speichern. Die neue Karte steht im Listentext an derselben Stelle (`src/import/swapInText.ts`), dadurch werden beide Listen gleich gemischt und der Vergleich schwankt nur um etwa 1 Prozentpunkt. Die Suche zeigt beliebte Karten zuerst, dafür ist `public/cards.json` nach EDHREC-Rang sortiert.

## Beste und schwächste Karten
Auf der Deckseite unter „Best and weakest cards“ spielt die App 8.000 weitere Partien und vergleicht Partien, in denen eine Karte unter den ersten 14 lag, mit allen anderen. Gezeigt werden nur klare Unterschiede. Antworten, Schutz und Stax fehlen bei den schwächsten Karten, weil die Testpartien keine Gegenwehr kennen. Code: `src/analysis/cardImpact.ts`.

## Artwork
Aus, bis es jemand auf der Deckseite oder in den Einstellungen einschaltet (`art` im gespeicherten Stand). `npm run data` schreibt dafür `public/prints.json`: je Commander den Druck bei Scryfall und den Künstler. Die Bilder (`art_crop`, rund 60 KB) kommen von `cards.scryfall.io` und bleiben im Cache des Service Workers, danach gehen sie auch offline. Scryfall verlangt, dass Künstler und ©Wizards neben zugeschnittenen Bildern stehen, deshalb `credit` in `src/ui/art.tsx`. Die Farben der Bilder nicht verändern.

## Deckbild und Kartenansicht
„Copy decklist“ unter der aufgeklappten Decklist kopiert die Liste als Text: Commander zuerst, dann das Deck (`src/import/deckText.ts`). Karten, die die App nicht kennt, bleiben am Ende erhalten.

„Opening hands“ auf der Deckseite zieht sieben Karten und vergleicht sie mit einer neuen Hand nach dem Gratis-Mulligan (`src/analysis/opening.ts`): je 500 Testpartien mit genau dieser Hand, verglichen wird der durchschnittliche Siegturn. Ab 0,3 Turns Unterschied steht dort „Keep“ oder „Mulligan“, darunter „Close call“. Der Durchschnitt statt des Medians zählt, weil sonst Hände mit einem Land zu gut aussehen: Sie gewinnen oft schnell, bleiben aber auch oft stecken. Darüber steht bei Händen mit weniger als drei Ländern die genau gerechnete Chance auf das dritte Land bis Turn 3.

„Share as image“ zeichnet das Deck als Karte (PNG) und öffnet auf dem Handy das Teilen-Menü, am Computer wird es gespeichert. Unterstrichene Kartennamen zeigen beim Antippen das Kartenbild. Es kommt erst dann von Scryfall und braucht Internet.

## Decks teilen
„Share deck“ und „QR code“ stehen auf der Deckseite, für alle Decks eines Spielers in der Deckliste unter „More“, für die ganze Runde in den Einstellungen. Das andere Handy fragt nach, bevor etwas gespeichert wird: Neue Decks kommen dazu, bei vorhandenen (gleicher Spieler und Name, oder gleiche Karten) wird nur die Liste erneuert, eigene Korrektur und Notiz bleiben. Die vorige Liste lässt sich auf der Deckseite zurückholen.

- Ein Deck braucht rund 450 Zeichen: Der Link enthält je Karte eine Kennung aus drei Byte, die nur vom Kartennamen abhängt (`src/settings/share.ts`). Alte Links (`#deck=`) gehen weiter.
- Alles steckt im Teil hinter dem `#`. Der geht nicht an den Server.
- Passen die Decks nicht in einen QR-Code, zeigt die App mehrere nacheinander (`src/ui/QrCode.tsx`, Bibliothek `uqr`, MIT).
- Auf Android steht Pod Check nach der Installation in der Teilen-Liste anderer Apps (`share_target` in `vite.config.ts`). Eine geteilte Kartenliste landet in „Add deck“, ein geteilter Link aus Pod Check wird gleich gelesen. Teilt eine andere App nur einen Link zur Deckseite, bittet die App um die Liste aus dem Export. Das iPhone bietet das Web-Apps nicht an.
- Auf dem iPhone öffnet ein Link immer Safari, und die App auf dem Home-Bildschirm hat dort einen eigenen Speicher. Deshalb gibt es im Hinweis „Copy link“: Den Link fügt man in der App unter „Add deck“ ein. Das geht auf jedem Gerät.

## Deck ohne Liste schätzen
Kennst du von einem Mitspieler nur den Commander und ungefähr das Bracket, schätzt die App sein Deck: unter „Add deck“ mit „Estimate without a list“ oder mit „Estimate their deck“ auf den Seiten Pod und Simulate und bei Gästen im Lebenspunkte-Zähler. Danach sitzt das Deck gleich am richtigen Platz. Das Deck spielt danach überall mit (Pod, Simulate, Lebenspunkte-Zähler, Games) und trägt ein „≈“ vor der Punktzahl.

- **Grundlage:** die Durchschnittsliste von EDHREC für diesen Commander, möglichst aus Decks des angegebenen Brackets. Die App lädt sie direkt von dort, dabei geht nur der Name des Commanders raus. Fehlt die passende Liste, nimmt sie die nächstbeste und sagt das.
- **Precon:** Gibt es zum Commander ein fertiges Commander-Deck, fragt die App „Is it a precon?“. Du kannst auch direkt den Namen des Precons eintippen. Unverändert ist es keine Schätzung, denn die Liste steht fest. Sind Karten getauscht, setzt die App die häufigsten Änderungen anderer Spieler ein (5, 10, 20 oder 30). Bei 5 und 10 lässt sie Karten weg, die zusammen eine neue Gewinn-Combo ergäben (`COMBOS_FROM`). Gemessen an 109 echten, veränderten Precons von Archidekt (Januar 2027) liegt die Hälfte höchstens 3 Punkte daneben, vier von fünf höchstens 7. Das Verzeichnis `public/precons.json` ergänzt die Veröffentlichung jede Woche um neue Precons, von Hand mit `npm run precons`. Code: `src/analysis/precon.ts`.
- **Zwei Commander:** Zur Wahl stehen nur erlaubte Paare. Gibt es für ein seltenes Paar keine typische Liste, mischt die App die Listen beider Commander und sagt das (`blend`).
- **Genauer machen** (alles freiwillig, später über „Add what you know“): Spielweise, üblicher Sieg-Turn, gesehene Karten. Jede gesehene Karte ersetzt die ähnlichste Karte der typischen Liste, Länder ersetzen Basics.
- **Bracket:** Es gilt deine Angabe. Nur der Commander und gesehene Karten können es erhöhen, z. B. Blood Moon.
- **Punkte:** Starke typische Listen sind besser gebaut als echte Decks, deshalb zieht die App dort etwas ab. Je Turn, den das Deck früher oder später gewinnt als die Liste, kommen zwei Punkte dazu oder weg (`shiftOf`).
- **Genauigkeit:** gemessen an 126 echten Decks mit Bracket-Angabe von Archidekt (Januar 2027). Die Hälfte der Schätzungen liegt höchstens 5 Punkte daneben, vier von fünf höchstens 11. Eingetragene Partien verbessern sie weiter, siehe „Echte Partien“.
- **Nach einer Partie** fragt die App bei geschätzten Decks nach neu gesehenen Karten („Add cards“ oder „Nothing new“) und nennt beim Sieg-Turn den Schnitt aus euren Partien.
- **Namen eintippen:** Tippfehler sind erlaubt („krenco“). Kennt die App einen Namen nicht, sucht sie ihn bei Scryfall in anderen Sprachen, z. B. „Ur-Drache“ oder „Blitzschlag“. Das gilt auch beim Kartentausch. Deutsche Listen übersetzt unter „Add deck“ der Knopf „Look up names in other languages“. Dafür braucht es Internet, und an Scryfall gehen nur die Kartennamen (`src/data/printed.ts`, `src/import/findNames.ts`).
- **Echte Liste:** „Enter the real list“ ersetzt die Schätzung, die Partien bleiben beim Deck.
- Code: `src/analysis/guess.ts`, `src/data/edhrec.ts`, `src/ui/GuessPage.tsx`.

## Ausgewogene Runde finden
Auf der Pod-Seite unter „Find a fair pod“ wählst du, wer mitspielt. Die App nimmt je Spieler ein gespeichertes Deck und zeigt bis zu drei Runden auf verschiedenen Niveaus. Code: `fairPods` in `src/analysis/suggestSwaps.ts`.

## Vor der Partie
„Before you play“ auf der Pod-Seite fasst je Deck zusammen, was man sich vorher sagt: Bracket, üblicher und frühester Sieg-Turn, Combos, Landzerstörung, Stax, Extra-Turns und Game Changer. „Copy as text“ kopiert es für den Chat. Code: `src/analysis/tableTalk.ts`, `src/ui/BeforeYouPlay.tsx`.

## Lebenspunkte-Zähler
Über „Life counter“ auf der Pod- oder Games-Seite. Die Decks aus dem Pod sitzen schon, Gäste brauchen kein gespeichertes Deck.
- Tippen zählt eins, gedrückt halten zählt Zehner. Schnelles Tippen auf dasselbe Feld nimmt „Undo“ auf einmal zurück.
- Commander-Schaden zählt je Commander, Partner also getrennt, und zieht gleich Leben ab. Dazu Gift, Commander Tax und Leben aller Gegner (Drain).
- Monarch und Initiative hat immer höchstens eine Person. Scheidet sie aus, geht der Titel am Ende des Zugs an die Person, die gerade dran ist. Unter „More counters“: Energy, Experience und Rad.
- Ausgeschieden ist, wer 0 Leben, 21 Schaden von einem Commander oder 10 Gift hat. „Still in the game“ hebt das auf, z. B. bei Platinum Angel.
- Die Felder drehen sich zu den Spielern, das Handy liegt in der Mitte. Der Bildschirm bleibt an, und eine laufende Partie übersteht das Neuladen.
- Regeln: `src/life/lifeGame.ts`, Oberfläche: `LifeSetup.tsx` und `LifeTable.tsx`. Der Spielstand liegt getrennt von den Decks und kommt nicht in die Sicherung.

## cEDH
- **Erkennung** (`src/analysis/isCedh.ts`): Ein Deck ist cEDH, wenn es mindestens 70 % der Karten spielt, die drei von vier cEDH-Listen in seinen Farben gemeinsam haben, dazu mindestens fünf der sieben schnellen Manakarten aus fast jeder Liste (Chrome Mox, Mox Diamond, Lotus Petal, Mana Vault, Sol Ring, Ancient Tomb, Gemstone Caverns) und mindestens 60 Punkte. Gemessen: Alle 37 cEDH-Listen schaffen das, keines der Referenzdecks von Precon bis Bracket 4. „Almost“ heißt: die Hälfte der Karten und drei der sieben. Budget-Listen ohne diese Karten gelten nicht als cEDH, auch wenn sie viele Punkte haben.
- **Was fehlt:** Ab Bracket 4, ab 60 Punkten oder wenn es knapp ist, zeigt die Deckseite die fehlenden Karten nach Aufgabe sortiert. `npm run staples` misst die Liste neu (`src/analysis/staples.json`, nur Anteile je Karte), etwa nach großen Sets oder Banns.
- **Vergleich** darunter: schnelles Mana, Tutoren, kostenlose Antworten, Counterspells, Länder und Manakurve neben 37 Listen bekannter cEDH-Commander, dazu die Siege bis Turn 3 bis 6. Die Punkte ändert das nicht. Werte: `src/analysis/cedh.ts`, von Hand nachmessen, wenn sich die Testpartien stark ändern.
- **Pod-Vergleich:** Sitzt ein cEDH-Deck neben anderen, steht das als Hinweis dabei. Sind alle Decks cEDH oder fast, kommen schnelles Mana, kostenlose Antworten und der Anteil früher Siege dazu. „Can the table stop it?“ rechnet aus, wie wahrscheinlich jemand anderes vor dem üblichen Siegzug eine kostenlose Antwort gezogen hat, nur aus Starthand und normalen Zügen.
- **Rundentimer:** beim Start des Lebenspunkte-Zählers oder im Menü, 50 bis 90 Minuten. Er läuft weiter, wenn das Handy gesperrt ist, und zählt danach Überzeit.
- **EDH Top 16** ist nur verlinkt. Die Seite erlaubt keine freien Abfragen, also nichts von dort auslesen.
- **Turnierzahlen** kommen von der offiziellen Schnittstelle von TopDeck.gg, sobald es einen Schlüssel gibt (kostenlos auf topdeck.gg/developers). Er gehört als Secret `TOPDECK_API_KEY` in die Repo-Einstellungen unter „Secrets and variables“, „Actions“, niemals in den Code oder die App. Ohne Schlüssel fehlen nur die Zahlen.
- `scripts/build-tournaments.ts` fragt keine Spielernamen ab und speichert nur Summen je Commander. Der Hinweis „Data provided by TopDeck.gg“ mit Link ist Pflicht und muss bleiben. Keine Werbung und kein Verkauf mit diesen Daten.

## Echte Partien
Auf der Pod-Seite trägst du ein, wer in welchem Turn gewonnen hat. Wer mit dem Lebenspunkte-Zähler spielt, speichert die Partie am Ende mit einem Tipp. Der Tab „Games“ zeigt die Bilanz je Spieler und je Deck. „Even odds“ ist die Zahl der Siege, die bei gleich starken Decks zu erwarten wäre. Die App meldet eine Bewertung nur, wenn ein Deck auffällig oft oder selten gewinnt (unter 10 % wahrscheinlich bei gleich starken Decks, ab 3 Partien) und seine Punkte das nicht schon erklären. Dann schlägt sie eine Punktzahl vor, die besser zu den Partien passt („Use 58 points“), und ändert erst auf Tippen etwas: Das setzt die Korrektur des Decks. Code: `src/analysis/gameLog.ts`.

Der Vorschlag (`fitAdjust`) gleicht alle Decks und Partien gemeinsam ab. 25 Punkte Vorsprung machen die Siegchance e-mal so groß, gemessen an 7.370 simulierten Tischpartien mit 201 Decks. Wenige Partien verschieben wenig: Drei Siege in drei Partien geben etwa 4 Punkte. Mitgezählt wird dabei immer auch, wie gut ein Deck gespielt wird.

Die Partien liegen wie die Decks nur auf dem Handy.

## Sicherung
Unter Settings speicherst du alles als Datei und lädst es auf einem anderen Gerät wieder. Beim Laden kommt nur dazu, was fehlt, Vorhandenes bleibt unverändert (`src/data/backup.ts`).

## Grenzen
- Der Gewinn-Turn stammt aus vereinfachten Solo-Partien ohne Gegenwehr. Er taugt zum Vergleichen, nicht als Vorhersage.
- Synergien erkennt die App nur zum Teil: Combos, auslösende Fähigkeiten, Tokens, Marken, Klone, Burn und Blinken (z. B. Aang oder Norin). Schreine und Planeswalker mit Emblemen können zu niedrig liegen, dafür gibt es die Korrektur pro Deck.
- Commander-Stärke: Spieler ordnen oft das ganze Deck ein, nicht den Commander allein. Seltene und neue Commander haben keinen Wert und bekommen keinen Zuschlag.
- Combos: alle mit zwei Karten. Mit drei oder vier Karten nur verbreitete, dazu Combos neuer Karten und solche, die ihren Commander brauchen (`COMBO_QUERIES` in `scripts/build-card-data.ts`).
- Die Referenzdecks sind Durchschnittslisten, von Spielern überwiegend nach dem alten Bracket-System eingestuft.
