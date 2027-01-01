import { describe, expect, it } from 'vitest';
import { byType, costSymbols, typeLabel } from '../src/data/manaCost';
import { loadData } from './reference';

const { index } = loadData();
const card = (n: string) => index.find(n)!;

describe('Manakosten', () => {
  it.each([
    ['Sol Ring', ['1']], ['Counterspell', ['U', 'U']], ['Nethroi, Apex of Death', ['2', 'W', 'B', 'G']],
    ['Memnite', ['0']], ['Toxic Deluge', ['2', 'B']], // gewöhnliche Kosten stehen nicht extra in den Daten
    ['Walking Ballista', ['X', 'X']], ['Kitchen Finks', ['1', 'G/W', 'G/W']], ['Dismember', ['1', 'B/P', 'B/P']],
    ['Ancestral Vision', []], ['Forest', []], ['Fire // Ice', ['1', 'R']], ['Bonecrusher Giant', ['2', 'R']],
  ])('%s', (name, want) => expect(costSymbols(card(name))).toEqual(want));
});

describe('Deckliste', () => {
  it('ordnet nach Typ, Manawert und Namen und verliert keine Karte', () => {
    const list = ['Forest', 'Dryad Arbor', 'Sol Ring', 'Grizzly Bears', 'Llanowar Elves', 'Solemn Simulacrum', 'Ponder', 'Counterspell', 'Liliana Vess']
      .map((n) => ({ card: card(n), qty: n === 'Forest' ? 30 : 1 }));
    const groups = byType(list);
    expect(groups.map((g) => [typeLabel(g.type, g.n), g.cards.map((x) => x.card.name)])).toEqual([
      ['Creatures (3)', ['Llanowar Elves', 'Grizzly Bears', 'Solemn Simulacrum']], ['Planeswalker (1)', ['Liliana Vess']],
      ['Sorcery (1)', ['Ponder']], ['Instant (1)', ['Counterspell']], ['Artifact (1)', ['Sol Ring']], ['Lands (31)', ['Dryad Arbor', 'Forest']],
    ]);
    expect(groups.reduce((s, g) => s + g.n, 0)).toBe(38);
  });
});
