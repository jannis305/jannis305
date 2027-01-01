import { hitsCreatures } from './strikes';
import type { Card } from '../types';

/**
 * Was nur am Tisch zählt: Ausweichen beim Angriff und was Removal, Boardwipes und Counterspells treffen.
 * `text` ist der bereinigte Regeltext in Kleinbuchstaben, `cost` die aufgedruckten Kosten.
 */
export function readAnswers(c: Card, text: string, cost: string, printed = text) {
  const lines = text.split('\n').map((l) => l.replace(/\([^)]*\)/g, '').trim());
  const round = (x: number) => Math.round(x * 100) / 100;
  /** Teil des Schadens, der an Blockern vorbeikommt. */
  const slips = (words: string) => {
    const odds = [[/can't be blocked(?! (?:except|by|unless))|shadow|horsemanship|unblockable/, 1], [/flying|fear\b|intimidate|can't be blocked/, 0.7], [/menace|trample/, 0.5], [/skulk/, 0.3]] as const;
    return round(1 - odds.reduce((left, [is, x]) => (is.test(words) ? left * (1 - x) : left), 1));
  };
  if (/Creature/.test(c.type)) {
    // Nur Zeilen aus Schlüsselwörtern und Sätze über die Karte selbst, nicht, was sie anderen gibt.
    const own = lines.filter((l) => /^[a-z][a-z ,]*$/.test(l) && l.split(', ').every((w) => w.split(' ').length <= 3) || /^(?:~|this creature|[\w', ]{2,40}?) can't be blocked/.test(l) && !/creatures? you control|target|enchanted|equipped/.test(l));
    const x = slips(own.join('; '));
    if (x) c.evade = x;
  }
  const team = [...text.matchAll(/(?:^|\n|, |\. |: |and )(?:attacking |other )?(?:creatures|\w+s) you control (?:each )?(?:get \+\w+\/\+\w+ and )?(?:have|gain|can't be)([^.\n"]*)/g)].map((m) => m[0]).join('; ');
  const lift = slips(team);
  if (lift) c.lift = lift;
  const airy = slips([...text.matchAll(/create [^.\n]*creature tokens?[^.\n]* with ([^.\n]*)/g)].map((m) => m[1]).join('; '));
  if (airy && c.kin) c.airy = airy;

  // Propaganda und Co.: So viel vom Angriff auf dich fällt weg.
  const tax = /can't attack you(?: or [^.\n]*?)? unless [^.\n]*pays? \{(\w)\}/.exec(text);
  const moat = /prevent all damage that would be dealt to you(?!r| this turn)|(?:^|\n)creatures (?:without flying )?can't attack(?: you)?\.?(?:\n|$)/.test(text) ? 0.85
    : /(?:no more than (?:one|two) creatures?|only (?:one|two) creatures?) can attack/.test(text) ? 0.6 : tax ? Math.min(0.6, 0.15 + 0.15 * (Number(tax[1]) || 2)) : 0;
  if (moat && !/Instant|Sorcery/.test(c.type)) c.moat = round(moat);
  // „More than one creature can attack you“ meint nur dich, „can attack each combat“ alle. Angriffe auf Planeswalker zählen nicht.
  const few = /no more than (one|two) creatures? can attack( you)? each combat/.exec(text);
  if (c.moat && (few || tax)) c.gate = few ? { few: few[1] === 'one' ? 1 : 2, ...(few[2] ? {} : { all: 1 as const }) } : { pay: Number(tax![1]) || 4 };
  else if (few === null && moat === 0.6 && !tax) delete c.moat;

  const small = /(?:deals? (\d+) damage to (?:each|any|target|all|another|up to)|gets? -\d+\/-(\d+))/.exec(text);
  const limit = small ? Number(small[1] ?? small[2]) : 0;
  const creature = /(?:target|each|all|every|enchanted|a|another|those|other)[^.\n]*\b(?:creatures?|permanents?)\b|any target|creatures get -/.test(text);
  if (c.removal) {
    if (c.hitsStax && !hitsCreatures(printed)) c.spares = 1;
    if (limit) c.limit = limit;
  }
  if (c.wipe) {
    const over = /overload ((?:\{[^}]+\})+)/.exec(text)?.[1];
    const x = (cost.match(/\{X\}/g) ?? []).length;
    const price = over ? [...over.matchAll(/\{([^}]+)\}/g)].reduce((s, [, p]) => s + (Number(p) || (p === 'x' ? 3 : 1)), 0) : c.mv + 3 * x;
    const gear = /(?:artifacts?|enchantments?|nonland permanents?|permanents)/.test(text) && /(?:destroy|exile|return|put)s? (?:all|each|target)[^.\n]*(?:artifact|enchantment|permanent)/.test(text);
    c.sweep = [price, over || /you don't control|(?:your opponents|an opponent|each opponent|target (?:player|opponent)) controls?/.test(text) ? 1 : 0, (creature ? 'c' : '') + (gear ? 'a' : '')];
    if (limit) c.limit = limit;
  }
  if (c.counter) {
    const what = /counter target ((?:[\w-]+,? )*?)spell/.exec(text)?.[1].trim();
    const kinds = (what?.match(/\b(?:noncreature|creature|instant|sorcery|artifact|enchantment|planeswalker)\b/g) ?? []).map((w) => w[0].toUpperCase() + w.slice(1));
    if (kinds.length) c.bars = kinds.join('|');
    // Red Elemental Blast und Co. treffen nur eine Farbe.
    const hue = /counter target (white|blue|black|red|green) spell|counter target spell if it's (white|blue|black|red|green)/.exec(text);
    if (hue) c.bars = `hue:${'WUBRG'[['white', 'blue', 'black', 'red', 'green'].indexOf(hue[1] ?? hue[2])]}`;
    const mv = /counter target [^.\n]*with mana value (\d)/.exec(text);
    if (mv) c.upTo = Number(mv[1]);
    const toll = /counter [^.\n]*unless its controller pays \{(\d)\}/.exec(text);
    if (toll) c.toll = Number(toll[1]);
  }
}
