import type { Resolved } from './resolve';

/** Die Liste als Text zum Einfügen: Commander zuerst, dann das Deck. Unbekannte Karten bleiben am Ende erhalten. */
export function deckText({ commanders, cards, unknown }: Pick<Resolved, 'commanders' | 'cards' | 'unknown'>): string {
  const main = [
    ...cards.filter((x) => !commanders.includes(x.card)).map(({ card, qty }) => `${qty} ${card.name}`),
    ...unknown.map(({ name, qty }) => `${qty} ${name}`),
  ].join('\n');
  return commanders.length ? `Commander\n${commanders.map((c) => `1 ${c.name}`).join('\n')}\n\nDeck\n${main}` : main;
}
