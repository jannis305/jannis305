import { credit, type Artwork } from './art';
import { bands, plateColor } from './magic';

export interface CardImage {
  name: string; commander: string; colors: string; type: string; rarity: number; points: number; foot: string;
  /** Artwork der Commander, leer ohne Bilder. */
  art: Artwork[];
  /** Die Zeilen im Textfeld: Zeichen, Beschriftung, Hinweis, Wert von 0 bis 100. */
  rows: { symbol: string; label: string; note: string; value: number }[];
}

const W = 1000, H = 1400, BLACK = '#0b0a0a', INK = '#17130e';
const PIPS: Record<string, string> = { W: '#fffbd5', U: '#aae0fa', B: '#cbc2bf', R: '#f9aa8f', G: '#9bd3ae', C: '#ccc2c0' };
const RARITY: Record<number, string> = { 2: '#5f7078', 3: '#94690a', 4: '#b53a10', 5: '#b53a10' };

/** Das Zeichen steht nur im Stylesheet. */
function glyph(name: string): string {
  const el = document.body.appendChild(Object.assign(document.createElement('i'), { className: `sym sym-${name}`, hidden: false }));
  const text = getComputedStyle(el, '::before').content.replace(/["']/g, '');
  el.remove();
  return text;
}

const loadImage = (src: string) => new Promise<HTMLImageElement | null>((done) => {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => done(img);
  img.onerror = () => done(null);
  img.src = src;
});

/** Zeichnet das Deck als Karte, zum Teilen im Gruppenchat. */
export async function drawCard(d: CardImage): Promise<Blob> {
  await Promise.all(['600 60px Grenze', '400 30px "Alegreya Sans"', '700 30px "Alegreya Sans"'].map((f) => document.fonts.load(f)));
  await document.fonts.load('60px Symbols', glyph('w'));
  const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H });
  const g = canvas.getContext('2d')!;
  const box = (x: number, y: number, w: number, h: number, r: number | DOMPointInit, fill: string | CanvasGradient) => {
    g.beginPath(); g.roundRect(x, y, w, h, r); g.fillStyle = fill; g.fill();
  };
  const colors = (layer: number, x: number, w: number) => {
    const fill = g.createLinearGradient(x, 0, x + w, 160);
    for (const [c, from, to] of bands(d.colors, layer)) { fill.addColorStop(from / 100, c); fill.addColorStop(to / 100, c); }
    return fill;
  };
  const plate = (x: number, y: number, w: number, h: number) => {
    const r = { x: 26, y: h / 2 };
    box(x - 3, y - 3, w + 6, h + 6, r, BLACK);
    box(x, y, w, h, r, plateColor(d.colors));
  };
  /** Text in einer Zeile, bei Bedarf kleiner, zuletzt gekürzt. */
  const text = (s: string, x: number, y: number, size: number, max: number, font = '400', color = INK, align: CanvasTextAlign = 'left') => {
    const face = font === 'title' ? '600 $px Grenze, Georgia, serif' : font === 'symbol' ? '$px Symbols' : `${font} $px "Alegreya Sans", sans-serif`;
    const set = (n: number) => { g.font = face.replace('$', String(n)); };
    set(size);
    const least = size * 0.62;
    while (size > least && g.measureText(s).width > max) set(--size);
    let shown = s;
    while (shown.length > 1 && g.measureText(shown).width > max) shown = `${shown.replace(/…$/, '').slice(0, -1).trimEnd()}…`;
    g.textAlign = align; g.textBaseline = 'middle'; g.fillStyle = color;
    g.fillText(shown, x, y);
    return g.measureText(shown).width;
  };

  box(0, 0, W, H, 48, BLACK);
  box(34, 34, W - 68, H - 140, 26, colors(0, 34, W - 68));

  plate(52, 52, W - 104, 96);
  const pips = [...d.colors];
  pips.forEach((c, i) => {
    const x = W - 92 - (pips.length - 1 - i) * 58;
    g.fillStyle = '#14100c'; g.beginPath(); g.arc(x - 2, 103, 25, 0, 7); g.fill();
    g.fillStyle = PIPS[c]; g.beginPath(); g.arc(x, 100, 25, 0, 7); g.fill();
    text(glyph(c.toLowerCase()), x, 101, 40, 60, 'symbol', '#14100c', 'center');
  });
  text(d.name, 82, 99, 62, W - 190 - pips.length * 58, 'title');

  // Bildfeld mit den Manazeichen
  const ax = 66, aw = W - 132, ay = 151, ah = 370;
  box(ax, ay, aw, ah, 0, BLACK);
  g.save();
  g.beginPath(); g.rect(ax + 3, ay, aw - 6, ah); g.clip();
  g.fillStyle = colors(0, ax, aw); g.fillRect(ax, ay, aw, ah);
  const size = [300, 260, 210, 175, 145][pips.length - 1];
  pips.forEach((c, i) => text(glyph(c.toLowerCase()), ax + (aw * (i + 0.5)) / pips.length, ay + 155, size, aw, 'symbol', '#ffffff38', 'center'));
  const pictures = (await Promise.all(d.art.map((w) => loadImage(w.src)))).filter((x) => x !== null);
  pictures.forEach((img, i) => {
    const w = aw / pictures.length, scale = Math.max(w / img.width, ah / img.height), sw = w / scale, sh = ah / scale;
    g.drawImage(img, (img.width - sw) / 2, (img.height - sh) * 0.3, sw, sh, ax + w * i, ay, w, ah);
  });
  const shade = g.createRadialGradient(W / 2, ay + ah / 2, 200, W / 2, ay + ah / 2, 560);
  shade.addColorStop(0, '#0000'); shade.addColorStop(1, '#0009');
  if (!pictures.length) { g.fillStyle = shade; g.fillRect(ax, ay, aw, ah); }
  g.fillStyle = '#000a'; g.fillRect(ax, ay + ah - 68, aw, 68);
  text(d.commander, ax + 24, ay + ah - 33, 38, aw - 48, '400', '#fff');
  g.restore();

  plate(52, 524, W - 104, 74);
  text(d.type, 82, 561, 40, W - 240, '700');
  text(glyph('bracket'), W - 92, 561, 44, 60, 'symbol', RARITY[d.rarity] ?? INK, 'center');

  // Textfeld
  const ty = 601, th = 660;
  box(ax, ty, aw, th, 0, BLACK);
  box(ax + 3, ty, aw - 6, th - 3, 0, colors(2, ax, aw));
  const step = (th - 44) / d.rows.length;
  d.rows.forEach((r, i) => {
    const y = ty + 14 + step * i;
    text(glyph(r.symbol), ax + 52, y + step / 2 - 2, 46, 60, 'symbol', INK, 'center');
    const used = text(r.label, ax + 104, y + step / 2 - 14, 38, 330, '700');
    text(r.note, ax + 120 + used, y + step / 2 - 13, 34, aw - 250 - used, '400');
    box(ax + 104, y + step / 2 + 16, aw - 220, 12, 6, '#0000001f');
    box(ax + 104, y + step / 2 + 16, Math.max(12, ((aw - 220) * r.value) / 100), 12, 6, r.symbol === 'stax' ? '#5c4190' : '#23483a');
    text(String(r.value), W - ax - 28, y + step / 2, 50, 90, '700', INK, 'right');
  });

  text(d.foot, 52, pictures.length ? 1312 : 1330, 32, 610, '400', '#c9c4b9');
  if (pictures.length) text(credit(d.art), 52, 1350, 26, 610, '400', '#c9c4b9');
  const score = String(d.points);
  g.font = '600 92px Grenze';
  const sw = g.measureText(score).width;
  g.font = '600 44px Grenze';
  const all = sw + g.measureText('/100').width + 76;
  const px = W - 34 - all;
  plate(px, 1246, all, 118);
  const w1 = text(score, px + 36, 1304, 92, 300, 'title');
  text('/100', px + 38 + w1, 1320, 44, 200, 'title');

  return new Promise((done, fail) => canvas.toBlob((b) => (b ? done(b) : fail(new Error('No image'))), 'image/png'));
}
