import type { Analysis } from './score';
import { adjusted } from './score';
import type { Settings } from './weights';

export interface PodDeck { name: string; analysis: Analysis; adjust: number }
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
  suggestions: string[];
}

const verdictOf = (spread: number, s: Settings): Verdict => (spread <= s.ok ? 'ok' : spread <= s.far ? 'near' : 'far');
const spreadOf = (xs: number[]) => Math.max(...xs) - Math.min(...xs);
const list = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} und ${xs[xs.length - 1]}`);

export function comparePod(decks: PodDeck[], s: Settings): PodResult {
  const points = decks.map((d) => adjusted(d.analysis.raw, d.adjust));
  const spread = spreadOf(points);
  const verdict = verdictOf(spread, s);
  const flippedByAdjust = verdictOf(spreadOf(decks.map((d) => d.analysis.raw)), s) !== verdict;
  const ranking = points
    .map((p, index) => {
      const others = points.filter((_, i) => i !== index);
      return { index, points: p, delta: Math.round(p - others.reduce((a, b) => a + b, 0) / others.length) };
    })
    .sort((a, b) => b.points - a.points);

  const notes: PodNote[] = [];
  const suggestions: string[] = [];

  // Tempo
  const byTurn = decks.map((d, i) => ({ i, turn: d.analysis.sim.win[1] })).sort((a, b) => a.turn - b.turn);
  const fast = byTurn[0];
  const slowest = byTurn[byTurn.length - 1];
  if (byTurn[1].turn - fast.turn >= 2 || slowest.turn - fast.turn >= 3) {
    const others = decks.filter((_, i) => i !== fast.i);
    const weak = others.filter((d) => d.analysis.axes.interaction.score < 60);
    notes.push({
      level: 'warn',
      text: `${decks[fast.i].name} gewinnt solo etwa ab T${fast.turn}, das langsamste Deck erst um T${slowest.turn >= 16 ? '15+' : slowest.turn}.` +
        (weak.length ? ` ${list(weak.map((d) => d.name))} ${weak.length > 1 ? 'haben' : 'hat'} wenig Antworten.` : ' Die anderen haben aber genug Interaktion, um mitzureden.'),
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
      const what = lock ? `schränkt den Tisch ab etwa T${lock} stark ein` : 'bremst den Tisch mit vielen Stax-Karten';
      notes.push(prepared
        ? { level: 'info', text: `${d.name} ist ein Stax-Deck und ${what}. Die anderen sind stark genug und haben Antworten.` }
        : { level: 'warn', text: `${d.name} ist ein Stax-Deck und ${what}. Die Spielweise passt evtl. nicht zur Runde, auch wenn die Punkte passen. Passende Antworten: ${others.map((o, k) => `${o.name} ${answers[k]}`).join(', ')}.` });
    });
  }

  // Regeln gegen Spielstärke
  const mins = decks.map((d) => d.analysis.bracket.min);
  if (spreadOf(mins) >= 2) notes.push({ level: 'warn', text: `Die offiziellen Brackets liegen auseinander (${mins.join(', ')}).` });
  if (flippedByAdjust) notes.push({ level: 'info', text: 'Erst eure Handkorrekturen führen zu diesem Ergebnis.' });

  // Vorschläge
  if (verdict !== 'ok') {
    const top = ranking[0];
    const low = ranking[ranking.length - 1];
    const strong = top.delta >= -low.delta;
    const d = decks[strong ? top.index : low.index];
    const a = d.analysis;
    if (strong) {
      const cards = [...a.axes.power.drivers.slice(0, 3), ...(a.stax.plan ? a.stax.drivers.slice(0, 2) : []), ...a.axes.wins.drivers.slice(0, 1)];
      const names = [...new Set(cards.map((c) => c.name))].slice(0, 5);
      if (names.length) suggestions.push(`${d.name} abschwächen: Am meisten ziehen ${list(names)} das Deck hoch.`);
    } else {
      const weakest = (['interaction', 'consistency', 'tempo'] as const).reduce((x, y) => (a.axes[y].score < a.axes[x].score ? y : x));
      const tip = { interaction: 'mehr günstiges Removal', consistency: 'mehr Kartenvorteil und eine bessere Manabasis', tempo: 'mehr günstiger Ramp und eine flachere Manakurve' }[weakest];
      suggestions.push(`${d.name} stärken: Am meisten bringt: ${tip}.`);
    }
  }
  return { verdict, spread, ranking, flippedByAdjust, notes, suggestions };
}
