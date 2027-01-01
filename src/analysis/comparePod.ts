import type { Analysis } from './score';
import { adjusted } from './score';
import type { Settings } from './weights';

export interface PodDeck { name: string; analysis: Analysis; adjust: number; /** Nur geschätzt: Tipps zu einzelnen Karten wären geraten. */ guessed?: boolean }
export type Verdict = 'ok' | 'near' | 'far';
export interface PodNote { level: 'info' | 'warn'; text: string }
export interface PodResult {
  verdict: Verdict;
  spread: number;
  /** Sortiert von stark nach schwach. */
  ranking: { index: number; points: number; delta: number }[];
  /** Die Ampel wäre ohne Handkorrekturen anders. */
  flippedByAdjust: boolean;
  notes: PodNote[];
  /** Satz vor den Karten, die Karten selbst und der Satz danach. */
  suggestions: { lead: string; names: string[]; tail: string }[];
}

const verdictOf = (spread: number, s: Settings): Verdict => (spread <= s.ok ? 'ok' : spread <= s.far ? 'near' : 'far');
const spreadOf = (xs: number[]) => Math.max(...xs) - Math.min(...xs);
const list = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

export function comparePod(decks: PodDeck[], s: Settings): PodResult {
  const points = decks.map((d) => adjusted(d.analysis.raw, d.adjust));
  const spread = spreadOf(points);
  const verdict = verdictOf(spread, s);
  // Bei geschätzten Decks gehört der Ausgleich zur Schätzung, nicht zu den Korrekturen von Hand.
  const flippedByAdjust = verdictOf(spreadOf(decks.map((d, i) => (d.guessed ? points[i] : d.analysis.raw))), s) !== verdict;
  const ranking = points
    .map((p, index) => {
      const others = points.filter((_, i) => i !== index);
      return { index, points: p, delta: Math.round(p - others.reduce((a, b) => a + b, 0) / others.length) };
    })
    .sort((a, b) => b.points - a.points);

  const notes: PodNote[] = [];
  const suggestions: PodResult['suggestions'] = [];

  // Tempo
  const byTurn = decks.map((d, i) => ({ i, turn: d.analysis.sim.win[1] })).sort((a, b) => a.turn - b.turn);
  const fast = byTurn[0];
  const slowest = byTurn[byTurn.length - 1];
  if (byTurn[1].turn - fast.turn >= 2 || slowest.turn - fast.turn >= 3) {
    const others = decks.filter((_, i) => i !== fast.i);
    const weak = others.filter((d) => d.analysis.axes.interaction.score < 60);
    notes.push({
      level: 'warn',
      text: `${decks[fast.i].name} wins solo from about T${fast.turn}, the slowest deck only around T${slowest.turn >= 16 ? '15+' : slowest.turn}.` +
        (weak.length ? ` ${list(weak.map((d) => d.name))} ${weak.length > 1 ? 'have' : 'has'} few answers.` : ' But the others have enough interaction to keep up.'),
    });
  }

  // Stax: Spielweise, unabhängig von den Punkten
  if (s.staxWarning) {
    decks.forEach((d, i) => {
      if (!d.analysis.stax.plan) return;
      const others = decks.filter((_, j) => j !== i);
      const answers = others.map((o) => o.analysis.counts.staxAnswers);
      const prepared = others.every((o, k) => answers[k] >= 7 && o.analysis.raw >= d.analysis.raw - s.ok);
      const lock = d.analysis.sim.lock;
      const what = lock ? `heavily restricts the table from about T${lock}` : 'slows the table down with many stax cards';
      notes.push(prepared
        ? { level: 'info', text: `${d.name} is a stax deck and ${what}. The others are strong enough and have answers.` }
        : { level: 'warn', text: `${d.name} is a stax deck and ${what}. The play style may not suit this pod, even if the scores match. Answers available: ${others.map((o, k) => `${o.name} ${answers[k]}`).join(', ')}.` });
    });
  }

  // cEDH am selben Tisch wie andere Decks
  const competitive = decks.filter((d) => d.analysis.cedh.level === 'yes'), casual = decks.filter((d) => d.analysis.cedh.level === 'no');
  if (competitive.length && casual.length) {
    const one = competitive.length === 1;
    notes.push({ level: 'warn', text: `${list(competitive.map((d) => d.name))} ${one ? 'is a cEDH deck' : 'are cEDH decks'}, ${list(casual.map((d) => d.name))} ${casual.length === 1 ? "isn't" : "aren't"}.` });
  }

  // Regeln gegen Spielstärke
  const mins = decks.map((d) => d.analysis.bracket.min);
  if (spreadOf(mins) >= 2) notes.push({ level: 'warn', text: `The official brackets are far apart (${mins.join(', ')}).` });
  if (flippedByAdjust) notes.push({ level: 'info', text: 'This result only comes from your manual adjustments.' });

  // Vorschläge
  if (verdict !== 'ok') {
    const top = ranking[0];
    const low = ranking[ranking.length - 1];
    const strong = top.delta >= -low.delta;
    const d = decks[strong ? top.index : low.index];
    const a = d.analysis;
    if (d.guessed) suggestions.push({ lead: `${d.name} is only estimated. Ask for the real list before changing anything.`, names: [], tail: '' });
    else if (strong) {
      const cards = [...a.axes.power.drivers.slice(0, 3), ...(a.stax.plan ? a.stax.drivers.slice(0, 2) : []), ...a.axes.wins.drivers.slice(0, 1)];
      // Combos stehen als „A + B“ in der Liste.
      const names = [...new Set(cards.flatMap((c) => c.name.split(' + ')))].slice(0, 6);
      if (names.length) suggestions.push({ lead: `These cards make ${d.name} strongest:`, names, tail: 'Without them it moves closer to the others.' });
    } else {
      const weakest = (['interaction', 'consistency', 'cards', 'tempo'] as const).reduce((x, y) => (a.axes[y].score < a.axes[x].score ? y : x));
      const tip = { interaction: 'more cheap removal', consistency: 'more tutors and a better mana base', cards: 'more card advantage', tempo: 'more cheap ramp and a lower mana curve' }[weakest];
      suggestions.push({ lead: `${d.name} needs ${tip} most.`, names: [], tail: '' });
    }
  }
  return { verdict, spread, ranking, flippedByAdjust, notes, suggestions };
}
