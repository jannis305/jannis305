/** Wer Karten nur tauscht, findet öfter das Richtige, hat aber nicht mehr. */
const SWAP = 0.3;

/**
 * Karten pro Zug, die ein Permanent bringt, wenn kein Auslöser es genauer sagt. Ohne Angabe zählt eine.
 * Die Werte sind geschätzt: Was eine Bedingung braucht, bringt weniger, reines Austauschen fast nichts.
 */
export function readDrip(text: string): number {
  const t = text.replace(/"[^"]*"/g, (q) => (/draw/.test(q) ? q : '')), has = (r: RegExp) => r.test(t);
  // Tauscht nur Karten aus: Teferi's Puzzle Box, Abundance, Baral, Hordewing Skaab.
  if (has(/puts? (?:the|all the) cards in their hand on the bottom|if you would draw a card, you may instead|then draws? that many cards/)) return SWAP;
  const gains = t.split('\n').filter((l) => /\bdraws?\b|into your hand|to your hand|to its owner's hand|you may (?:play|cast)|monarch|investigate|discover/.test(l));
  if (gains.length && gains.every((l) => /discard (?:a card|all the cards in your hand|that many cards)/.test(l) && !/opponent discards|whenever you discard|draws? (?:two|three|four)/.test(l))) return SWAP;
  // Füllt die Hand jeden Zug auf: Doctor Octopus, The Ten Rings. Kozilek tut das nur beim Ausspielen.
  if (has(/at the beginning of [^.]*if you have fewer than \w+ cards in hand, draw cards equal to the difference/)) return 3;
  // Nur mit Bedingung: Agent of Treachery, Ghirapur Orrery.
  const each = /\bif (?:you control|that player has)/.test(t) ? null : /at the beginning of (?:each player's|your) (?:draw step|upkeep|end step)[^.]*draws? (two|three) (?:additional )?cards/.exec(t);
  if (each) return each[1] === 'two' ? 2 : 3;
  // Gegner suchen oder Schaden abbekommen: kommt selten vor.
  if (has(/while an opponent is searching|whenever this creature is dealt damage|whenever [^.,]* is dealt damage, draw/)) return 0.25;
  // Oberste Karte, nur wenn sie passt.
  if (has(/look at the top card of your library\. if it's an? [^.]*card[^.]*(?:chosen type|, you may reveal)/)) return 0.4;
  if (has(/whenever you gain life, you may pay|whenever one or more \+1\/\+1 counters are put on this creature, return/)) return 0.5;
  // Kreaturen, die sterben, kommen auf die Hand zurück. Ohne Gegenwehr stirbt wenig.
  if (has(/whenever another (?:nontoken )?creature you control dies, return|if you have the city's blessing/)) return 0.5;
  if (has(/you become the monarch/) && !has(/\bdraws?\b/)) return 0.75;
  // Karten von oben gegen Kampfschaden: Länder und falsche Farben fallen weg.
  if (has(/exile the top card of (?:that|each) player's library[^]*you may (?:cast|play)/)) return 0.6;
  return 1;
}
