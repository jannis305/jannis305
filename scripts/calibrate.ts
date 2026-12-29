/** Zeigt, wie die Referenzdecks bewertet werden. Aufruf: npx tsx scripts/calibrate.ts */
import { readFileSync } from 'node:fs';
import { AXES, DEFAULTS } from '../src/analysis/weights';
import { analyze } from '../src/analysis/score';
import { loadReference } from '../tests/reference';

const ref = loadReference(JSON.parse(readFileSync('tests/reference.json', 'utf8')));
const pad = (x: unknown, n: number) => String(x).padEnd(n);
const rows: { c: string; l: string; raw: number }[] = [];
const byLevel: Record<string, number[]> = {};
for (const r of ref) {
  const a = analyze(r.deck, DEFAULTS);
  rows.push({ c: r.commander, l: r.level, raw: a.raw });
  (byLevel[r.level] ??= []).push(a.raw);
  console.log(pad(r.commander, 30), pad(r.level, 10), pad(a.raw, 4), pad(a.fine, 3), 'wie', a.playsLike, ' ',
    AXES.map((k) => pad(a.axes[k].score, 4)).join(''), ' cmd', pad(`+${a.commander?.points} (${a.commander?.strength}, ${a.commander?.have}/${a.commander?.target})`, 20), ' stax', pad(a.stax.score, 4), 'T', a.sim.win.join('/'), 'lock', a.sim.lock, 'combos', a.combos.filter((c) => c.wins).length, r.missing.length ? `fehlt: ${r.missing}` : '');
}
for (const [l, xs] of Object.entries(byLevel)) {
  xs.sort((a, b) => a - b);
  console.log(pad(l, 10), 'n', xs.length, 'min', xs[0], 'median', xs[xs.length >> 1], 'max', xs[xs.length - 1], 'mittel', (xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(1));
}

const held = ['giada-font-of-hope', 'chulane-teller-of-tales', 'pantlaza-sun-favored', 'isshin-two-heavens-as-one'];
const order = ['core', 'upgraded', 'optimized', 'cedh'];
for (const h of [false, true]) {
  const names = [...new Set(rows.filter((r) => r.l === 'core' && held.includes(r.c) === h).map((r) => r.c))];
  const diffs = names.flatMap((c) => [1, 2, 3].map((i) => rows.find((r) => r.c === c && r.l === order[i])!.raw - rows.find((r) => r.c === c && r.l === order[i - 1])!.raw));
  console.log(h ? 'zurückgehalten' : 'Eichung', `${diffs.filter((d) => d > 0).length} von ${diffs.length} Stufen richtig geordnet`);
}
