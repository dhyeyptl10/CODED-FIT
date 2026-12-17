/**
 * Draws a garment laid out flat, from its parts, as one SVG. Measures are millimetres of a size M, x = 0 is the middle,
 * y = 0 the highest point of the shoulder (or the waist for trousers and skirts).
 * The same picture is the preview, the thumbnail of every choice, the picture in the bag and what the 3D try-on gets.
 */
import type { GarmentDesign, Layer, Parts, Side } from './parts';

/** How the finishing looks in the drawing. "matching" takes the detail colour. */
export const BUTTON_COLOURS: Record<string, string> = { matte: '#22242A', pearl: '#EFE9DF', horn: '#5C4033', brass: '#B08D57', wood: '#8A6A45' };
export const ZIP_COLOURS: Record<string, string> = { silver: '#C3C6CA', black: '#1D1E21', brass: '#B08D57' };

type P = [number, number];
const n = (v: number) => Math.round(v * 10) / 10;
const at = (p: P) => `${n(p[0])} ${n(p[1])}`;
const flip = (p: P): P => [-p[0], p[1]];
const line = (ps: P[]) => ps.map((p, i) => `${i ? 'L' : 'M'}${at(p)}`).join('');
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => t * t * (3 - 2 * t);

/** A smooth line through points. */
function smooth(ps: P[], start = true): string {
  let d = start ? `M${at(ps[0])}` : `L${at(ps[0])}`;
  for (let i = 0; i < ps.length - 1; i++) {
    const a = ps[Math.max(0, i - 1)], b = ps[i], c = ps[i + 1], e = ps[Math.min(ps.length - 1, i + 2)];
    d += `C${at([b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6])} ${at([c[0] - (e[0] - b[0]) / 6, c[1] - (e[1] - b[1]) / 6])} ${at(c)}`;
  }
  return d;
}

/** Half the width at a height, smooth between the given ones. */
function widthAt(stops: P[], y: number): number {
  if (y <= stops[0][0]) return stops[0][1];
  for (let i = 1; i < stops.length; i++) if (y <= stops[i][0]) return mix(stops[i - 1][1], stops[i][1], ease((y - stops[i - 1][0]) / (stops[i][0] - stops[i - 1][0])));
  return stops[stops.length - 1][1];
}

function rgb(hex: string) { const v = parseInt(hex.slice(1), 16); return [v >> 16, (v >> 8) & 255, v & 255]; }
const lightness = (hex: string) => { const [r, g, b] = rgb(hex); return (r * 0.3 + g * 0.59 + b * 0.11) / 255; };
const shade = (hex: string, k: number) => `rgb(${rgb(hex).map(c => Math.round(Math.min(255, c * k))).join()})`;
const esc = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

/** A fold: a soft stroke, dark (in the valley) or light (on the ridge). */
interface Fold { d: string; w: number; a: number; light?: boolean }

interface Draft {
  /** Pieces from the back to the front. */
  pieces: { d: string; fill: 'main' | 'sleeves' | 'trim' | 'inside'; turn?: number; folds?: Fold[]; round?: [number, number]; flat?: boolean }[];
  /** Seams, stitches, buttons: drawn over the pieces. */
  over: string;
  box: [number, number, number, number];
  /** Print area: left, top, width, height. */
  print: [number, number, number, number];
  body: string;
}

const LENGTH: Record<string, number> = { crop: 430, waist: 520, hip: 690, thigh: 860, knee: 1030, calf: 1230, ankle: 1400 };
const SLEEVE: Record<string, number> = { cap: 75, short: 215, elbow: 330, quarter: 455, long: 610 };

function upper(d: GarmentDesign, side: Side): Draft {
  const p = d.parts, w = p.cut === 'women', back = side === 'back', dress = p.kind === 'dress', k = w ? 0.95 : 1;
  const loose = p.body === 'loose', fitted = p.body === 'fitted', flared = p.body === 'flared';
  const bare = p.sleeve === 'none', sw = (w ? 188 : 222) + (loose ? 24 : 0) - (bare ? (p.neck === 'deep' ? 34 : 16) : 0), sy = 52 - (bare ? 8 : 0), cw = (w ? 226 : 262) + (loose ? 36 : fitted || flared ? -8 : 0), ad = (w ? 215 : 238) + (loose ? 18 : 0);
  const wy = (w ? 395 : 430), ww = w ? (dress && (fitted || flared) ? 182 : fitted ? 194 : flared ? 208 : loose ? 264 : 222) : fitted ? 238 : loose ? 296 : 259;
  const hy = wy + 195, hw = w ? (fitted ? (dress ? 232 : 222) : loose ? 268 : 238) : fitted ? 250 : loose ? 300 : 262;
  const len = LENGTH[p.length] * k, ribbed = p.hem === 'ribbed', end = ribbed ? len - 58 : len;
  const spread = dress ? (p.length === 'ankle' ? 0.46 : 0.5) : 0.34;
  const stops: P[] = [[ad, cw], [wy, ww]];
  if (flared) stops.push([wy + 60, ww + 26], [Math.max(len, wy + 80), ww + 26 + Math.max(0, len - wy - 60) * spread]);
  else stops.push([hy, hw], [Math.max(len, hy + 1), hw + (dress || len > hy ? (len - hy) * (fitted ? -0.015 : 0.05) : 0)]);
  const half = (y: number) => widthAt(stops, y) - (ribbed && y > end - 60 ? ease((y - end + 60) / 60) * 14 : 0);

  // Neck: half width, depth in front and at the back.
  const hood = p.neck === 'hood', shirt = p.neck === 'shirt', band = p.neck === 'band', high = p.neck === 'high';
  const nw = { round: 92, v: 90, deep: 112, square: 118, boat: 150, high: 74, shirt: 80, band: 78, hood: 96 }[p.neck] ?? 92;
  const nd = ({ round: 92, v: 190, deep: 178, square: 150, boat: 44, high: 26, shirt: 78, band: 82, hood: 96 }[p.neck] ?? 92) * (w ? 1.04 : 1);
  const bd = p.neck === 'deep' ? 70 : p.neck === 'boat' ? 26 : 22;
  const neckLine = (deep: number, kind: string): string => {
    if (kind === 'v') return `C${at([-nw * 0.82, deep * 0.36])} ${at([-nw * 0.3, deep * 0.8])} ${at([0, deep])}C${at([nw * 0.3, deep * 0.8])} ${at([nw * 0.82, deep * 0.36])} ${at([nw, 0])}`;
    if (kind === 'square') return `L${at([-nw + 10, deep - 8])}Q${at([-nw + 11, deep])} ${at([-nw + 20, deep])}L${at([nw - 20, deep])}Q${at([nw - 11, deep])} ${at([nw - 10, deep - 8])}L${at([nw, 0])}`;
    return `C${at([-nw * 0.98, deep * 0.62])} ${at([-nw * 0.6, deep])} ${at([0, deep])}C${at([nw * 0.6, deep])} ${at([nw * 0.98, deep * 0.62])} ${at([nw, 0])}`;
  };
  const frontNeck = neckLine(nd, p.neck === 'v' || p.neck === 'square' ? p.neck : 'round'), backNeck = neckLine(bd, 'round');
  const neck = back ? backNeck : frontNeck;

  // Side, hem, and the whole body.
  const ys: number[] = [];
  for (let y = ad; y < end; y += 45) ys.push(y);
  ys.push(end);
  const left: P[] = ys.map(y => [-half(y), y]);
  const ew = half(end), waves = flared ? (dress ? 7 : 5) : 0;
  let hem: string;
  if (p.hem === 'curved') hem = `C${at([-ew, end + 4])} ${at([-ew * 0.86, end + 6])} ${at([-ew * 0.62, end + 42])}C${at([-ew * 0.3, end + 78])} ${at([ew * 0.3, end + 78])} ${at([ew * 0.62, end + 42])}C${at([ew * 0.86, end + 6])} ${at([ew, end + 4])} ${at([ew, end])}`;
  else if (waves) {
    hem = '';
    for (let i = 0; i < waves; i++) { const a = mix(-ew, ew, i / waves), b = mix(-ew, ew, (i + 1) / waves), sag = (x: number) => 40 * (1 - (x / ew) ** 2); hem += `Q${at([(a + b) / 2, end + sag((a + b) / 2) + (i % 2 ? 4 : 30)])} ${at([b, end + sag(b)])}`; }
  } else hem = `Q${at([0, end + (ribbed ? 8 : 22)])} ${at([ew, end])}`;
  const body = `M${at([-nw, 0])}${neck}L${at([sw, sy])}${armPath(sw, sy, cw, ad, bare, 1)}${smooth(left.map(flip), false)}${reverseHem(hem, ew, end, waves, p.hem === 'curved', ribbed)}${smooth([...left].reverse(), false)}${armUp(sw, sy, cw, ad, bare)}Z`;

  const pieces: Draft['pieces'] = [];
  let over = '';
  let top = -8;
  // Inside of the back, seen through the neck.
  if (!back && !hood) pieces.push({ d: `M${at([-nw - 2, 2])}C${at([-nw * 0.6, bd * 0.6 - 6])} ${at([nw * 0.6, bd * 0.6 - 6])} ${at([nw + 2, 2])}L${at([nw, 4])}${reverseNeck(nd, nw, p.neck === 'v' || p.neck === 'square' ? p.neck : 'round')}Z`, fill: 'inside', flat: true });
  if (hood) {
    top = -292;
    if (back) pieces.push({ d: 'M-118 34C-168 -70 -150 -250 0 -286C150 -250 168 -70 118 34C60 62 -60 62 -118 34Z', fill: 'main', round: [-150, 150], folds: [{ d: 'M0 -280L0 30', w: 10, a: 0.22 }, { d: 'M-70 -180C-96 -90 -92 -30 -66 20', w: 26, a: 0.14 }, { d: 'M62 -170C92 -90 84 -20 60 20', w: 22, a: 0.1, light: true }] });
    else {
      pieces.push({ d: 'M-128 34C-190 -80 -150 -262 0 -284C150 -262 190 -80 128 34C104 86 52 122 0 134C-52 122 -104 86 -128 34Z', fill: 'main', round: [-170, 170], folds: [{ d: 'M-130 -60C-140 -150 -90 -230 -30 -262', w: 26, a: 0.12, light: true }] });
      pieces.push({ d: 'M0 112C-88 62 -124 -40 -100 -146C-78 -222 78 -222 100 -146C124 -40 88 62 0 112Z', fill: 'inside', flat: true });
    }
  }

  // Folds: pulled from under the arms, sagging over the waist. The two sides are never alike.
  const folds: Fold[] = [];
  for (const s of [-1, 1]) {
    const q = s < 0 ? 1 : 0.72, dy = s < 0 ? 0 : 26;
    folds.push({ d: `M${at([s * (cw - 4), ad + 8 + dy])}C${at([s * cw * 0.8, ad + 34 + dy])} ${at([s * cw * 0.62, ad + 84 + dy])} ${at([s * cw * (s < 0 ? 0.46 : 0.56), ad + 150 + dy])}`, w: 20, a: 0.13 * q });
    folds.push({ d: `M${at([s * (cw - 10), ad + 34 + dy])}C${at([s * cw * 0.84, ad + 74 + dy])} ${at([s * cw * 0.74, ad + 120])} ${at([s * cw * 0.68, ad + 190 + dy])}`, w: 16, a: 0.11 * q });
    folds.push({ d: `M${at([s * (cw - 20), ad - 4 + dy])}C${at([s * cw * 0.78, ad + 14 + dy])} ${at([s * cw * 0.64, ad + 44 + dy])} ${at([s * cw * 0.52, ad + 92 + dy])}`, w: 14, a: 0.08 * q, light: true });
    folds.push({ d: `M${at([s * sw * 0.9, sy + 24])}C${at([s * sw * 0.84, ad * 0.55])} ${at([s * cw * 0.8, ad * 0.9])} ${at([s * cw * 0.86, ad + 40])}`, w: 16, a: 0.1 * q });
    folds.push({ d: `M${at([s * nw * 1.05, 34])}C${at([s * nw * 1.3, 90])} ${at([s * cw * 0.6, ad * 0.7])} ${at([s * cw * 0.5, ad * 0.96])}`, w: 18, a: 0.06, light: true });
    if (fitted) folds.push({ d: `M${at([s * half(wy - 50), wy - 50 + dy])}Q${at([s * ww * 0.7, wy - 16 + dy])} ${at([s * ww * (s < 0 ? 0.4 : 0.52), wy - 22 + dy])}`, w: 12, a: 0.14 * q }, { d: `M${at([s * half(wy + 16), wy + 16 + dy])}Q${at([s * ww * 0.7, wy + 18 + dy])} ${at([s * ww * (s < 0 ? 0.5 : 0.4), wy + 40 + dy])}`, w: 12, a: 0.12 * q });
  }
  if (flared) {
    const from = dress ? wy : ad + 120, count = dress ? 11 : 7;
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count * 2 - 1, j = ((i * 37) % 10) / 10;
      folds.push({ d: `M${at([t * half(from) * 0.9, from + 10 + j * 60])}C${at([t * half(from + 80), from + 130])} ${at([t * ew * 0.82, mix(from, end, 0.6)])} ${at([t * ew * 0.97, end + 30])}`, w: 16 + j * 20, a: 0.2, light: false });
      folds.push({ d: `M${at([(t + 0.09) * half(from) * 0.9, from + 40 + j * 50])}C${at([(t + 0.09) * half(from + 80), from + 150])} ${at([(t + 0.09) * ew * 0.82, mix(from, end, 0.6)])} ${at([(t + 0.09) * ew * 0.97, end + 30])}`, w: 14 + j * 12, a: 0.15, light: true });
    }
  } else if (end > 420) {
    const down = (x: number, from: number, sway: number) => `M${at([x * half(from), from])}C${at([x * half(from) + sway, mix(from, end, 0.35)])} ${at([x * half(end) - sway, mix(from, end, 0.7)])} ${at([x * half(end), end + 6])}`;
    folds.push({ d: down(-0.34, mix(ad, end, 0.36), 14), w: 24, a: 0.08 }, { d: down(0.44, mix(ad, end, 0.48), -16), w: 22, a: 0.09 }, { d: down(-0.05, mix(ad, end, 0.55), 10), w: 22, a: 0.05, light: true }, { d: down(0.7, mix(ad, end, 0.62), 8), w: 18, a: 0.07 });
    if (end > 800) folds.push({ d: down(-0.66, hy, 12), w: 26, a: 0.11 }, { d: down(-0.18, hy + 60, -10), w: 24, a: 0.09 }, { d: down(0.16, hy + 20, 12), w: 26, a: 0.06, light: true }, { d: down(0.6, hy + 40, -14), w: 26, a: 0.11 });
  }
  pieces.push({ d: body, fill: 'main', folds, round: [-Math.max(cw, ew), Math.max(cw, ew)] });

  const stitch = (path: string, width = 2.2) => `<path d="${path}" fill="none" class="st" stroke-width="${width}" stroke-dasharray="7 5"/>`;
  const seam = (path: string, width = 3) => `<path d="${path}" fill="none" class="se" stroke-width="${width}"/>`;

  // Ribs at the hem.
  if (ribbed) {
    const rib = `M${at([-ew, end])}Q${at([0, end + 8])} ${at([ew, end])}L${at([ew - 8, len])}Q${at([0, len + 10])} ${at([-ew + 8, len])}Z`;
    pieces.push({ d: rib, fill: 'trim', round: [-ew, ew] });
    for (let x = -ew + 12; x < ew - 8; x += 11) over += seam(`M${n(x)} ${n(end + 6 - Math.abs(x / ew) * 4)}L${n(x * 0.975)} ${n(len + 4 - Math.abs(x / ew) * 6)}`, 1.6);
  } else if (p.hem === 'straight' || p.hem === 'slits') over += waves ? '' : stitch(`M${at([-ew + 4, end - 20])}Q${at([0, end + 2])} ${at([ew - 4, end - 20])}`);
  if (p.hem === 'slits') for (const s of [-1, 1]) { const sl = dress ? Math.min(330, (len - wy) * 0.42) : Math.min(210, (len - ad) * 0.36), x0 = half(end - sl); over += `<path d="M${at([s * x0, end - sl])}C${at([s * (x0 - 4), end - sl * 0.5])} ${at([s * (ew - 6), end - sl * 0.2])} ${at([s * (ew - 13), end + 4])}L${at([s * (ew + 2), end + 1])}C${at([s * (ew + 1), end - sl * 0.4])} ${at([s * (x0 + 1), end - sl * 0.7])} ${at([s * x0, end - sl])}Z" fill="#000" opacity=".34"/>` + stitch(`M${at([s * (x0 - 9), end - sl])}C${at([s * (x0 - 12), end - sl * 0.5])} ${at([s * (ew - 17), end - sl * 0.2])} ${at([s * (ew - 25), end])}`, 1.8); }
  if (dress && p.waist !== 'none') {
    if (p.waist === 'belt') pieces.push({ d: `M${at([-half(wy - 18) - 2, wy - 18])}Q${at([0, wy])} ${at([half(wy - 18) + 2, wy - 18])}L${at([half(wy + 20) + 2, wy + 20])}Q${at([0, wy + 38])} ${at([-half(wy + 20) - 2, wy + 20])}Z`, fill: 'trim', round: [-ww, ww] });
    else over += seam(`M${at([-half(wy), wy])}Q${at([0, wy + 16])} ${at([half(wy), wy])}`);
  }

  // Sleeves.
  if (p.sleeve !== 'none') {
    const L = SLEEVE[p.sleeve] * k, turn = { cap: 46, short: 35, elbow: 29, quarter: 25, long: 21 }[p.sleeve] ?? 30, a = (turn * Math.PI) / 180;
    const dx = Math.sin(a), dy = Math.cos(a), bell = p.sleeveShape === 'bell', puff = p.sleeveShape === 'puff', ribs = p.cuff === 'ribbed' && !bell && !puff && p.sleeve !== 'cap', button = p.cuff === 'button' && !bell && !puff && (p.sleeve === 'long' || p.sleeve === 'quarter');
    const base = { cap: 178, short: 168, elbow: 148, quarter: 126, long: 100 }[p.sleeve] ?? 150, eww = (bell ? base + 78 : puff ? Math.max(100, base - 38) : p.sleeveShape === 'loose' ? base + 36 : base) * (w ? 0.9 : 1) + (loose ? 14 : 0);
    const cuffLong = ribs ? (p.sleeve === 'short' || p.sleeve === 'elbow' ? 28 : 56) : button ? 58 : puff ? 16 : 0, run = L - cuffLong;
    const S: P = [-sw, sy], U: P = [-cw, ad];
    const along = (from: P, l: number, inn = 0): P => [from[0] - dx * l + dy * inn, from[1] + dy * l + dx * inn];
    const out = along(S, run), inner = along(S, run, eww), bulge = puff ? 46 : loose ? 14 : 7;
    const path = (s: number) => {
      const f = (q: P): P => (s < 0 ? q : flip(q));
      const mo = along(S, run * 0.45, -bulge), mi: P = [mix(U[0], inner[0], 0.5) + (puff ? -18 : 5) * 1, mix(U[1], inner[1], 0.5) + (puff ? 34 : -3)];
      return `M${at(f(S))}C${at(f(along(S, run * 0.16, -bulge * 0.9)))} ${at(f(mo))} ${at(f(along(S, run * 0.72, bell ? 0 : -bulge * (puff ? 0.9 : 0.4))))}${`S${at(f(along(S, run * (puff ? 0.96 : 0.9), bell ? -26 : 0)))} ${at(f(out))}`}Q${at(f(along(S, run + (bell ? 26 : 9), eww / 2)))} ${at(f(inner))}Q${at(f(mi))} ${at(f(U))}C${at(f([-sw + 8, ad - 50]))} ${at(f([-sw + 16, sy + 70]))} ${at(f(S))}Z`;
    };
    for (const s of [-1, 1]) {
      const f = (q: P): P => (s < 0 ? q : flip(q)), fs: Fold[] = [];
      fs.push({ d: `M${at(f([U[0] + 6, U[1] - 10]))}C${at(f(along(U, run * 0.1, 10)))} ${at(f(along(S, run * 0.4, eww * 0.62)))} ${at(f(along(S, run * 0.55, eww * 0.3)))}`, w: 20, a: s < 0 ? 0.17 : 0.12 });
      fs.push({ d: `M${at(f(along(S, 20, 24)))}L${at(f(along(S, run * 0.95, eww * 0.24)))}`, w: 20, a: 0.08, light: true });
      fs.push({ d: `M${at(f(U))}L${at(f(inner))}`, w: 30, a: 0.2 });
      if (L > 400) for (const t of s < 0 ? [0.5, 0.6, 0.72] : [0.46, 0.64, 0.7]) fs.push({ d: `M${at(f(along(S, run * t, eww * 1.05 + (1 - t) * 40)))}Q${at(f(along(S, run * (t + 0.02), eww * 0.5)))} ${at(f(along(S, run * (t - 0.05), eww * 0.12)))}`, w: 15, a: 0.18 });
      if (puff) for (const t of [0.2, 0.4, 0.6, 0.8]) { fs.push({ d: `M${at(f([mix(S[0], U[0], t), mix(S[1], U[1], t)]))}L${at(f(along(S, run * 0.42, eww * t * 1.2 - 10)))}`, w: 12, a: 0.22 }); fs.push({ d: `M${at(f(along(S, run, eww * t)))}L${at(f(along(S, run * 0.6, eww * t * 1.15 - 10)))}`, w: 12, a: 0.24 }); }
      if (bell) for (const t of [0.22, 0.5, 0.78]) fs.push({ d: `M${at(f(along(S, run * 0.55, eww * mix(0.35, 0.65, t))))}L${at(f(along(S, run, eww * t)))}`, w: 18, a: 0.2 });
      const xs = [f(S)[0], f(U)[0], f(out)[0], f(inner)[0]];
      pieces.push({ d: path(s), fill: 'sleeves', folds: fs, turn: s * -turn, round: [Math.min(...xs) - 8, Math.max(...xs) + 4] });
      over += seam(`M${at(f(S))}C${at(f([-sw + 16, sy + 70]))} ${at(f([-sw + 8, ad - 50]))} ${at(f(U))}`, 3.4);
      if (cuffLong && !puff) {
        const taper = ribs ? 7 : 3, a1 = along(S, run, 2), b1 = along(S, run, eww - 2), a2 = along(S, L, taper), b2 = along(S, L, eww - taper);
        pieces.push({ d: `M${at(f(a1))}L${at(f(b1))}L${at(f(b2))}L${at(f(a2))}Z`, fill: 'trim', turn: s * -turn });
        if (ribs) for (let t = 0.06; t < 0.97; t += 10 / eww) over += seam(`M${at(f([mix(a1[0], b1[0], t), mix(a1[1], b1[1], t)]))}L${at(f([mix(a2[0], b2[0], t), mix(a2[1], b2[1], t)]))}`, 1.5);
        else { over += seam(`M${at(f(a1))}L${at(f(b1))}`, 2.6); const m = along(S, run + 28, eww - 18); over += knob(f(m), 6); }
      } else if (puff) over += seam(`M${at(f(out))}L${at(f(inner))}`, 5);
      else over += stitch(`M${at(f(along(S, run - 18, 3)))}Q${at(f(along(S, run - 9, eww / 2)))} ${at(f(along(S, run - 18, eww - 3)))}`);
    }
  } else over += seam(`M${at([-sw + 4, sy])}${armPath(sw - 12, sy, cw - 10, ad, true, -1)}`, 2.4) + seam(`M${at([sw - 4, sy])}${armPath(sw - 12, sy, cw - 10, ad, true, 1)}`, 2.4);

  // Collar.
  const trimBand = (path: string, clip: string, width: number) => ({ path, clip, width });
  let collar = '';
  if (['round', 'v', 'deep', 'boat', 'square'].includes(p.neck)) {
    const b = trimBand(`M${at([-nw, 0])}${neck}`, body, p.neck === 'round' ? 46 : 30);
    collar += `<g clip-path="url(#ID-body)"><path d="${b.path}" fill="none" stroke="rgba(0,0,0,.28)" stroke-width="${b.width + 5}"/><path d="${b.path}" fill="none" class="tr" stroke-width="${b.width}"/></g>`;
    if (!back) collar += `<path d="M${at([-nw + 1, 3])}C${at([-nw * 0.6, bd * 0.6 + 3])} ${at([nw * 0.6, bd * 0.6 + 3])} ${at([nw - 1, 3])}" fill="none" class="tr" stroke-width="${p.neck === 'round' ? 16 : 9}" opacity=".8"/>`;
  }
  if (high) {
    top = -86;
    pieces.push({ d: `M${at([-nw - 3, 4])}C${at([-nw + 8, -20])} ${at([-nw + 8, -50])} ${at([-nw + 4, -78])}Q${at([0, back ? -86 : -66])} ${at([nw - 4, -78])}C${at([nw - 8, -50])} ${at([nw - 8, -20])} ${at([nw + 3, 4])}Q${at([0, nd + 26])} ${at([-nw - 3, 4])}Z`, fill: 'trim', round: [-nw, nw], folds: [{ d: `M${at([-nw + 10, -14])}Q0 22 ${at([nw - 10, -14])}`, w: 12, a: 0.22 }] });
  }
  if (band) {
    top = -46;
    if (back) pieces.push({ d: `M${at([-nw - 2, 4])}L${at([-nw + 10, -40])}Q0 -48 ${at([nw - 10, -40])}L${at([nw + 2, 4])}Q0 ${bd + 24} ${at([-nw - 2, 4])}Z`, fill: 'trim', round: [-nw, nw] });
    else {
      pieces.push({ d: `M${at([-nw + 10, -40])}Q0 -50 ${at([nw - 10, -40])}L${at([nw - 1, 6])}Q0 34 ${at([-nw + 1, 6])}Z`, fill: 'inside', flat: true });
      for (const s of [-1, 1]) { const f = (q: P): P => (s < 0 ? q : flip(q)); pieces.push({ d: `M${at(f([-nw - 3, 2]))}L${at(f([-nw + 10, -40]))}C${at(f([-nw + 14, 10]))} ${at(f([-nw * 0.5, 44]))} ${at(f([-5, 52]))}L${at(f([-3, nd + 5]))}C${at(f([-nw * 0.66, nd]))} ${at(f([-nw, nd * 0.6]))} ${at(f([-nw - 3, 2]))}Z`, fill: 'trim' }); }
    }
  }
  if (shirt) {
    top = -62;
    if (back) pieces.push({ d: `M${at([-nw - 18, 26])}C${at([-nw - 6, -20])} ${at([-nw + 8, -44])} ${at([-nw + 20, -54])}Q0 -66 ${at([nw - 20, -54])}C${at([nw - 8, -44])} ${at([nw + 6, -20])} ${at([nw + 18, 26])}Q0 50 ${at([-nw - 18, 26])}Z`, fill: 'trim', round: [-nw - 20, nw + 20] });
    else {
      pieces.push({ d: `M${at([-nw + 14, -50])}Q0 -66 ${at([nw - 14, -50])}L${at([nw - 2, 6])}Q0 40 ${at([-nw + 2, 6])}Z`, fill: 'inside', flat: true });
      for (const s of [-1, 1]) { const f = (q: P): P => (s < 0 ? q : flip(q)); pieces.push({ d: `M${at(f([-nw + 16, -54]))}C${at(f([-nw + 10, -16]))} ${at(f([-nw * 0.5, 32]))} ${at(f([-4, 62]))}L${at(f([-62, 142]))}C${at(f([-nw - 8, 100]))} ${at(f([-nw - 24, 66]))} ${at(f([-nw - 26, 34]))}C${at(f([-nw - 16, -10]))} ${at(f([-nw, -44]))} ${at(f([-nw + 16, -54]))}Z`, fill: 'trim', folds: [{ d: `M${at(f([-nw - 20, 36]))}L${at(f([-62, 140]))}`, w: 12, a: 0.14 }] }); over += ''; }
    }
  }
  if (hood && !back) over += `<path d="M0 112C-88 62 -124 -40 -100 -146C-78 -222 78 -222 100 -146C124 -40 88 62 0 112" fill="none" class="se" stroke-width="5"/>` + stitch('M0 130C-104 74 -144 -44 -118 -156C-92 -244 92 -244 118 -156C144 -44 104 74 0 130', 2) + [-1, 1].map(s => `<circle cx="${s * 34}" cy="104" r="5" class="ce"/><path d="M${s * 34} 106C${s * 40} 170 ${s * 30} 220 ${s * 38} 288" fill="none" class="co" stroke-width="7" stroke-linecap="round"/>`).join('');

  // Front: placket, buttons or zip.
  const start = shirt ? 62 : band ? nd - 26 : hood ? 112 : nd;
  if (!back && p.front !== 'closed') {
    const stop = p.front === 'placket' ? start + 185 : len + (p.hem === 'curved' ? 56 : ribbed ? 8 : 10);
    if (p.front === 'zip') over += `<path d="M0 ${n(start)}L0 ${n(stop)}" stroke="#0006" stroke-width="20" fill="none"/><path d="M0 ${n(start)}L0 ${n(stop)}" class="zi" stroke-width="11" stroke-dasharray="3.4 3" fill="none"/><path d="M-7 ${n(start + 12)}h14l-3 40h-8z" class="zp"/>` + stitch(`M-18 ${n(start + 12)}L-18 ${n(stop - 4)}`, 1.8) + stitch(`M18 ${n(start + 12)}L18 ${n(stop - 4)}`, 1.8);
    else {
      over += `<path d="M-19 ${n(start + 2)}L-19 ${n(stop)}L19 ${n(stop)}L19 ${n(start + 2)}Z" class="pl"/>` + seam(`M19 ${n(start + 4)}L19 ${n(stop)}${p.front === 'placket' ? 'L-19 ' + n(stop) : ''}`, 2.6) + seam(`M-19 ${n(start + 4)}L-19 ${n(stop)}`, 1.6);
      const gap = p.front === 'placket' ? 62 : 92;
      for (let y = start + 26; y < stop - 22; y += gap) over += knob([0, y], 7.5);
    }
  }

  // Pockets.
  if (!back) {
    if (p.pocket === 'chest') { const x = w ? 52 : 64, y = ad - 6; over += `<path d="M${x} ${y}h98v92l-49 26l-49 -26z" class="po"/>` + stitch(`M${x + 4} ${y + 18}h90`, 1.8); }
    if (p.pocket === 'sides') for (const s of [-1, 1]) { const y = Math.min(hy - 60, end - 190); if (y > ad + 60) over += seam(`M${at([s * (half(y) - 40), y])}L${at([s * (half(y + 130) - 16), y + 130])}`, 3.4) + stitch(`M${at([s * (half(y) - 50), y])}L${at([s * (half(y + 130) - 26), y + 130])}`, 1.8); }
    if (p.pocket === 'pouch') { const b = end - 6, t = b - 190; over += `<path d="M-92 ${t}L92 ${t}L158 ${t + 100}L158 ${b}L-158 ${b}L-158 ${t + 100}Z" class="po"/>` + stitch(`M-100 ${t + 8}L-150 ${t + 102}M100 ${t + 8}L150 ${t + 102}`, 2); }
  }
  if (back && !dress && ad) over += seam(`M${at([-sw + 6, sy + 48])}Q0 ${sy + 62} ${at([sw - 6, sy + 48])}`, shirt ? 2.6 : 0.01);

  const reach = p.sleeve === 'none' ? Math.max(cw, sw) : sw + Math.sin((({ cap: 46, short: 35, elbow: 29, quarter: 25, long: 21 }[p.sleeve] ?? 30) * Math.PI) / 180) * SLEEVE[p.sleeve] * k + 14;
  const bottom = Math.max(len + (p.hem === 'curved' ? 64 : waves ? 60 : 24), p.sleeve === 'long' ? sy + SLEEVE.long * k * 0.95 : 0);
  const area = Math.min(len, 720) - nd - 70;
  return { pieces, over: collar + over, box: [-Math.max(reach, ew, cw), top, Math.max(reach, ew, cw), bottom], print: [-150, (back ? 60 : nd + 24), 300, Math.max(140, area + (back ? 40 : 0))], body };
}

const knob = (p: P, r: number) => `<circle cx="${n(p[0])}" cy="${n(p[1] + 1.6)}" r="${r + 0.8}" fill="#000" opacity=".3"/><circle cx="${n(p[0])}" cy="${n(p[1])}" r="${r}" class="bt"/><path d="M${n(p[0] - 2)} ${n(p[1] - 2)}h.1M${n(p[0] + 2)} ${n(p[1] + 2)}h.1M${n(p[0] + 2)} ${n(p[1] - 2)}h.1M${n(p[0] - 2)} ${n(p[1] + 2)}h.1" stroke="#0009" stroke-width="1.9" stroke-linecap="round"/>`;

/** Armhole from the shoulder down to under the arm; `s` = which side. */
const armPath = (sw: number, sy: number, cw: number, ad: number, bare: boolean, s: number) =>
  bare ? `C${at([s * (sw - 34), sy + 60])} ${at([s * (sw - 18), ad - 40])} ${at([s * cw, ad])}` : `C${at([s * (sw - 16), sy + 70])} ${at([s * (sw - 8), ad - 50])} ${at([s * cw, ad])}`;
const armUp = (sw: number, sy: number, cw: number, ad: number, bare: boolean) =>
  bare ? `C${at([-sw + 18, ad - 40])} ${at([-sw + 34, sy + 60])} ${at([-sw, sy])}` : `C${at([-sw + 8, ad - 50])} ${at([-sw + 16, sy + 70])} ${at([-sw, sy])}`;

/** The hem is described from left to right; the outline walks it from right to left. All hems are even, so the mirror image does. */
function reverseHem(hem: string, ew: number, end: number, waves: number, curved: boolean, ribbed: boolean): string {
  if (curved) return `C${at([ew, end + 4])} ${at([ew * 0.86, end + 6])} ${at([ew * 0.62, end + 42])}C${at([ew * 0.3, end + 78])} ${at([-ew * 0.3, end + 78])} ${at([-ew * 0.62, end + 42])}C${at([-ew * 0.86, end + 6])} ${at([-ew, end + 4])} ${at([-ew, end])}`;
  if (waves) return hem.replace(/(-?[\d.]+) (-?[\d.]+)(?= |Q|$)/g, (_, x, y) => `${n(-x)} ${y}`);
  return `Q${at([0, end + (ribbed ? 8 : 22)])} ${at([-ew, end])}`;
}
function reverseNeck(nd: number, nw: number, kind: string): string {
  if (kind === 'v') return `C${at([nw * 0.82, nd * 0.36])} ${at([nw * 0.3, nd * 0.8])} ${at([0, nd])}C${at([-nw * 0.3, nd * 0.8])} ${at([-nw * 0.82, nd * 0.36])} ${at([-nw, 0])}`;
  if (kind === 'square') return `L${at([nw - 10, nd])}L${at([-nw + 10, nd])}L${at([-nw, 0])}`;
  return `C${at([nw * 0.98, nd * 0.62])} ${at([nw * 0.6, nd])} ${at([0, nd])}C${at([-nw * 0.6, nd])} ${at([-nw * 0.98, nd * 0.62])} ${at([-nw, 0])}`;
}

function lower(d: GarmentDesign, side: Side): Draft {
  const p = d.parts, w = p.cut === 'women', back = side === 'back', pieces: Draft['pieces'] = [];
  const seam = (path: string, width = 3) => `<path d="${path}" fill="none" class="se" stroke-width="${width}"/>`;
  const stitch = (path: string, width = 2) => `<path d="${path}" fill="none" class="st" stroke-width="${width}" stroke-dasharray="7 5"/>`;
  const gathered = p.waist !== 'band', W = (w ? 178 : 198) + (gathered ? 8 : 0), H = w ? 238 : 240, hy = 215;
  let over = '', body: string, reach: number, bottom: number;
  const waistband = () => {
    pieces.push({ d: `M${at([-W, 0])}Q0 ${back ? -8 : 14} ${at([W, 0])}L${at([W + 5, 44])}Q0 60 ${at([-W - 5, 44])}Z`, fill: 'trim', round: [-W, W] });
    over += seam(`M${at([-W - 5, 44])}Q0 60 ${at([W + 5, 44])}`, 2.6);
    if (gathered) for (let x = -W + 10; x < W - 4; x += 15) over += seam(`M${n(x)} ${n(9 - (x / W) ** 2 * 8)}l${n((x * 7) % 3)} 38`, 2);
    else { for (const x of [-0.62, 0.62]) over += `<path d="M${n(x * W - 7)} ${n(6)}h14v46h-14z" class="po"/>`; if (!back) over += knob([0, 30], 8); }
    if (p.waist === 'drawstring' && !back) over += [-1, 1].map(s => `<path d="M${s * 12} 34C${s * 26} 90 ${s * 14} 140 ${s * 24} 186" fill="none" class="co" stroke-width="7" stroke-linecap="round"/>`).join('');
  };
  const folds: Fold[] = [];
  if (p.kind === 'skirt') {
    const len = { thigh: 430, knee: 600, calf: 790, ankle: 960 }[p.length] ?? 600, flared = p.body === 'flared', pleated = p.body === 'pleated';
    const ew = flared ? H + len * 0.36 : pleated ? H + len * 0.2 : H - 6, stops: P[] = flared ? [[40, W + 5], [140, W + 55], [len, ew]] : [[40, W + 5], [hy, H], [len, ew]];
    const ys: number[] = []; for (let y = 40; y < len; y += 45) ys.push(y); ys.push(len);
    const left: P[] = ys.map(y => [-widthAt(stops, y), y]), waves = flared ? 7 : pleated ? 11 : 0;
    let hem = '';
    const sag = (x: number) => (waves ? 36 : 18) * (1 - (x / ew) ** 2);
    if (waves) for (let i = 0; i < waves; i++) { const a = mix(ew, -ew, i / waves), b = mix(ew, -ew, (i + 1) / waves); hem += pleated ? `L${at([mix(a, b, 0.84), len + sag(b) + 6])}L${at([b, len + sag(b)])}` : `Q${at([(a + b) / 2, len + sag((a + b) / 2) + (i % 2 ? 4 : 30)])} ${at([b, len + sag(b)])}`; }
    else hem = `Q${at([0, len + 24])} ${at([-ew, len])}`;
    body = `M${at([-W - 5, 40])}Q0 56 ${at([W + 5, 40])}${smooth(left.map(flip), false)}${hem}${smooth([...left].reverse(), false)}Z`;
    const count = pleated ? 11 : flared ? 12 : 4;
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count * 2 - 1, j = ((i * 37) % 10) / 10, y0 = pleated ? 46 : 60 + j * 70;
      const track = (q: number) => `M${at([(t + q) * (W + 4), y0])}C${at([(t + q) * widthAt(stops, 170), 190])} ${at([(t + q) * ew * 0.86, len * 0.66])} ${at([(t + q) * ew, len + 30])}`;
      if (pleated) { over += `<g clip-path="url(#ID-body)">${seam(track(1 / count), 2.4)}</g>`; folds.push({ d: track(0.75 / count), w: 18, a: 0.24 }, { d: track(-0.4 / count), w: 16, a: 0.13, light: true }); }
      else folds.push({ d: track(0), w: 18 + j * 18, a: flared ? 0.2 : 0.1 }, { d: track(0.09), w: 14 + j * 10, a: flared ? 0.15 : 0.08, light: true });
    }
    if (!waves) over += stitch(`M${at([-ew + 4, len - 20])}Q0 ${len + 4} ${at([ew - 4, len - 20])}`);
    if (p.hem === 'slits') for (const s of [-1, 1]) over += `<path d="M${at([s * widthAt(stops, len * 0.62), len * 0.62])}L${at([s * (ew - 30), len + 4])}L${at([s * (ew + 1), len + 2])}Z" fill="#000" opacity=".3"/>`;
    pieces.push({ d: body, fill: 'main', folds, round: [-ew, ew] });
    reach = ew; bottom = len + (waves ? 56 : 24);
  } else {
    const len = { short: 450, knee: 620, calf: 840, ankle: 1050 }[p.length] ?? 1050, cr = 300, slim = p.body === 'slim', wide = p.body === 'wide', flared = p.body === 'flared';
    const kn = slim ? 152 : wide ? 250 : flared ? 158 : 190, an = slim ? 122 : wide ? 268 : flared ? 262 : 172, width = (y: number) => widthAt([[cr, H - 10], [620, kn], [1050, an]], y);
    const ribbed = p.hem === 'ribbed', end = ribbed ? len - 56 : len, mid = (y: number) => mix(H / 2 + 6, (wide ? 158 : 132) + (flared ? 14 : 0), Math.min(1, (y - cr) / 500));
    const ys: number[] = []; for (let y = cr; y < end; y += 55) ys.push(y); ys.push(end);
    const outer: P[] = [[-W - 5, 42], [mix(-W - 5, -H, 0.58), 118], [-H, hy], ...ys.map((y): P => [-mid(y) - width(y) / 2, y])], inner: P[] = ys.map((y): P => [Math.min(-3, -mid(y) + width(y) / 2), y]);
    const foot = (s: number) => { const a = outer[outer.length - 1], b = inner[inner.length - 1]; return s < 0 ? `Q${at([(a[0] + b[0]) / 2, end + 16])} ${at(b)}` : `Q${at([-(a[0] + b[0]) / 2, end + 16])} ${at(flip(a))}`; };
    body = `M0 ${cr}L0 54Q${at([-W / 2, 52])} ${at([-W - 5, 42])}${smooth(outer, false)}${foot(-1)}${smooth([...inner].reverse(), false)}L0 ${cr}Z`;
    const right = `M0 ${cr}L0 54Q${at([W / 2, 52])} ${at([W + 5, 42])}${smooth(outer.map(flip), false)}${`Q${at([-(outer[outer.length - 1][0] + inner[inner.length - 1][0]) / 2, end + 16])} ${at(flip(inner[inner.length - 1]))}`}${smooth([...inner].reverse().map(flip), false)}L0 ${cr}Z`;
    for (const s of [-1, 1]) {
      const f = (q: P): P => (s < 0 ? q : flip(q)), fs: Fold[] = [];
      fs.push({ d: `M${at(f([-4, cr - 10]))}Q${at(f([-H * 0.4, cr - 40]))} ${at(f([-H * 0.72, cr - 110]))}`, w: 16, a: s < 0 ? 0.16 : 0.11 }, { d: `M${at(f([-4, cr + 6]))}Q${at(f([-H * 0.36, cr + 10]))} ${at(f([-H * 0.66, cr + 60]))}`, w: 14, a: s < 0 ? 0.1 : 0.15 }, { d: `M${at(f([-8, cr - 60]))}Q${at(f([-H * 0.3, cr - 96]))} ${at(f([-H * 0.6, cr - 100]))}`, w: 14, a: 0.1, light: true });
      fs.push({ d: `M${at(f([-mid(cr) + 4, 70]))}C${at(f([-mid(cr) - 8, cr]))} ${at(f([-mid(end) - 4, end * 0.7]))} ${at(f([-mid(end), end]))}`, w: 22, a: 0.07, light: true });
      if (end > 560) for (const y of s < 0 ? [588, 640] : [604, 662]) if (y < end) fs.push({ d: `M${at(f([-mid(y) + width(y) / 2, y]))}Q${at(f([-mid(y), y + 16]))} ${at(f([-mid(y) - width(y) * (s < 0 ? 0.3 : 0.1), y - 12]))}`, w: 12, a: 0.11 });
      if (end > 900 && !flared && !wide) for (const y of [end - 70, end - 34]) fs.push({ d: `M${at(f([-mid(y) - width(y) / 2, y]))}Q${at(f([-mid(y), y + 18]))} ${at(f([-mid(y) + width(y) * 0.4, y]))}`, w: 14, a: 0.17 });
      if (wide || flared) for (const t of [-0.28, 0.22]) fs.push({ d: `M${at(f([-mid(cr) + t * 120, cr + 80]))}L${at(f([-mid(end) + t * width(end), end]))}`, w: 26, a: 0.17 });
      const xs = [f(outer[outer.length - 1])[0], f(outer[2])[0], 0];
      pieces.push({ d: s < 0 ? body : right, fill: 'main', folds: fs, round: [Math.min(...xs), Math.max(...xs)] });
      const a = outer[outer.length - 1], b = inner[inner.length - 1];
      if (ribbed) { pieces.push({ d: `M${at(f([a[0] + 8, end]))}Q${at(f([(a[0] + b[0]) / 2, end + 12]))} ${at(f([b[0] - 8, end]))}L${at(f([b[0] - 14, len]))}Q${at(f([(a[0] + b[0]) / 2, len + 12]))} ${at(f([a[0] + 14, len]))}Z`, fill: 'trim' }); for (let t = 0.06; t < 0.97; t += 0.075) over += seam(`M${at(f([mix(a[0] + 8, b[0] - 8, t), end + 4]))}L${at(f([mix(a[0] + 14, b[0] - 14, t), len + 3]))}`, 1.6); }
      else if (p.hem === 'turned') { pieces.push({ d: `M${at(f([a[0] - 5, end - 46]))}Q${at(f([(a[0] + b[0]) / 2, end - 34]))} ${at(f([b[0] + 5, end - 46]))}L${at(f([b[0] + 4, end + 2]))}Q${at(f([(a[0] + b[0]) / 2, end + 18]))} ${at(f([a[0] - 4, end + 2]))}Z`, fill: 'trim' }); over += seam(`M${at(f([a[0] - 5, end - 46]))}Q${at(f([(a[0] + b[0]) / 2, end - 34]))} ${at(f([b[0] + 5, end - 46]))}`, 3); }
      else over += stitch(`M${at(f([a[0] + 3, end - 20]))}Q${at(f([(a[0] + b[0]) / 2, end - 6]))} ${at(f([b[0] - 3, end - 20]))}`);
      if (p.pocket !== 'none' && !back) over += seam(`M${at(f([-W * 0.66, 54]))}L${at(f([-H + 10, 176]))}`, 3.2) + stitch(`M${at(f([-W * 0.62, 58]))}L${at(f([-H + 22, 182]))}`, 1.8);
      if (p.pocket === 'cargo' && end > 560) { const y = end > 700 ? 420 : 350, x = -mid(y) - width(y) / 2 + 14; const q = [f([x, y]), f([x + 104, y]), f([x + 108, y + 130]), f([x + 4, y + 130])]; over += `<path d="${line(q)}Z" class="po"/><path d="${line([f([x - 4, y - 8]), f([x + 108, y - 8]), f([x + 108, y + 34]), f([x - 4, y + 34])])}Z" class="po"/>` + knob(f([x + 52, y + 24]), 6); }
      if (back) { const x = -W * 0.72, y = 110; over += `<path d="${line([f([x, y]), f([x + 104, y]), f([x + 102, y + 92]), f([x + 52, y + 112]), f([x + 2, y + 92])])}Z" class="po"/>`; }
    }
    over += seam(`M0 54L0 ${cr}`, 3);
    if (!back && p.waist === 'band') over += stitch('M30 56L30 190Q28 236 2 252', 2);
    reach = Math.max(H, -outer[outer.length - 1][0]); bottom = len + 24;
  }
  waistband();
  return { pieces, over, box: [-reach - 6, -10, reach + 6, bottom], print: p.kind === 'skirt' ? [-130, 110, 260, 260] : [-H + 14, 150, 170, 260], body };
}

function pattern(d: GarmentDesign, id: string, turn: number, base: string, box: Draft['box']): string {
  const { pattern: kind, second: c, scale, tile } = d.look, t = `patternTransform="rotate(${turn}) scale(${n(scale * 10) / 10})"`;
  const wrap = (w: number, h: number, inner: string) => `<pattern id="${id}" width="${w}" height="${h}" patternUnits="userSpaceOnUse" ${t}><rect width="${w}" height="${h}" fill="${base}"/>${inner}</pattern>`;
  switch (kind) {
    case 'stripes': return wrap(40, 56, `<rect width="40" height="24" fill="${c}"/>`);
    case 'pinstripe': return wrap(26, 20, `<rect x="11" width="2.6" height="20" fill="${c}"/>`);
    case 'checks': return wrap(90, 90, `<rect width="34" height="90" fill="${c}" opacity=".55"/><rect width="90" height="34" fill="${c}" opacity=".55"/><rect x="60" width="5" height="90" fill="${c}" opacity=".8"/><rect y="60" width="90" height="5" fill="${c}" opacity=".8"/>`);
    case 'gingham': return wrap(32, 32, `<rect width="16" height="32" fill="${c}" opacity=".5"/><rect width="32" height="16" fill="${c}" opacity=".5"/>`);
    case 'dots': return wrap(44, 44, `<circle cx="11" cy="11" r="7" fill="${c}"/><circle cx="33" cy="33" r="7" fill="${c}"/>`);
    case 'floral': {
      const flower = (x: number, y: number, r: number, a: number) => `<g transform="translate(${x} ${y}) rotate(${a})">${[0, 72, 144, 216, 288].map(q => `<ellipse cx="0" cy="${-r}" rx="${n(r * 0.62)}" ry="${r}" transform="rotate(${q})" fill="${c}"/>`).join('')}<circle r="${n(r * 0.5)}" fill="${base}"/></g>`;
      return wrap(110, 110, `${flower(28, 30, 11, 0)}${flower(84, 82, 13, 30)}${flower(86, 20, 7, 50)}${flower(24, 88, 8, 12)}<path d="M46 52q10 -12 22 -8q-8 12 -22 8M58 104q-4 -12 4 -20q8 10 -4 20" fill="${c}" opacity=".7"/>`);
    }
    case 'own': return tile ? wrap(150, 150, `<image href="${esc(tile)}" width="150" height="150" preserveAspectRatio="xMidYMid slice"/>`) : '';
    case 'ombre': return `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" y1="${box[1]}" x2="0" y2="${box[3]}"><stop offset=".25" stop-color="${base}"/><stop offset=".85" stop-color="${c}"/></linearGradient>`;
    case 'block': { const y = n(mix(Math.max(0, box[1]), box[3], mix(0.28, 0.62, Math.min(1, Math.max(0, (scale - 0.5) / 1.5))))); return `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" y1="${y}" x2="0" y2="${y + 1}"><stop offset="0" stop-color="${base}"/><stop offset="1" stop-color="${c}"/></linearGradient>`; }
    default: return '';
  }
}

const FONTS: Record<string, string> = { 'sans-serif': 'Arial, Helvetica, sans-serif', serif: 'Georgia, Times, serif', monospace: 'Courier New, monospace' };

/** Place and size of words or a picture on the garment, in the drawing's own measure. */
export function placeOf(l: Layer, print: Draft['print']) {
  const [x, y, w, h] = print;
  return { x: x + (l.x / 100) * w, y: y + (l.y / 100) * h, size: (l.scale / 100) * w };
}

/** The words and pictures on one side, as SVG. */
export function printSvg(layers: Layer[], side: Side, print: Draft['print']): string {
  let out = '';
  for (const x of layers.filter(v => v.side === side)) {
    const q = placeOf(x, print), tr = `translate(${n(q.x)} ${n(q.y)}) rotate(${n(x.rotation)})`;
    if (x.kind === 'image' && x.image) out += `<image data-layer="${esc(x.id)}" href="${esc(x.image)}" x="${n(-q.size / 2)}" y="${n(-q.size / 2)}" width="${n(q.size)}" height="${n(q.size)}" preserveAspectRatio="xMidYMid meet" transform="${tr}"/>`;
    else if (x.kind === 'text' && x.text.trim()) {
      const size = Math.min(q.size * 0.6, q.size / (0.64 * Math.max(1, x.text.length)));
      out += `<text data-layer="${esc(x.id)}" transform="${tr}" text-anchor="middle" dominant-baseline="central" font-family="${FONTS[x.font]}" font-weight="800" font-size="${n(size)}" fill="${esc(x.color)}">${esc(x.text)}</text>`;
    }
  }
  return out;
}

export interface Drawing { svg: string; view: [number, number, number, number]; print: Draft['print']; body: string }

/**
 * `fine` = with the cloth's grain and soft folds; without, it is light enough for a page full of thumbnails.
 * `zoom` shows only a part: "neck", "sleeve", "front" …  `id` keeps several drawings on one page apart.
 */
const dk = (hex: string) => lightness(hex) < 0.22;

export function drawGarment(d: GarmentDesign, opts: { side?: Side; id?: string; fine?: boolean; page?: string; zoom?: 'neck' | 'all'; layers?: boolean } = {}): Drawing {
  const { side = 'front', id = 'g', fine = true, page = '', zoom = 'all', layers = true } = opts;
  const upperBody = d.parts.kind === 'top' || d.parts.kind === 'dress', t = upperBody ? upper(d, side) : lower(d, side), l = d.look;
  const colour = { main: l.main, sleeves: l.sleeves, trim: l.trim, inside: shade(l.main, 0.62) };
  const plain = l.pattern === 'plain' || (l.pattern === 'own' && !l.tile), defs: string[] = [], made = new Map<string, string>();
  const fillOf = (q: Draft['pieces'][number]) => {
    if (q.fill === 'trim' || q.fill === 'inside' || plain) return colour[q.fill];
    const turn = ['ombre', 'block'].includes(l.pattern) ? 0 : q.turn ?? 0, key = `${q.fill}${turn}`;
    if (!made.has(key)) { const pid = `${id}-p${made.size}`; defs.push(pattern(d, pid, turn, colour[q.fill], t.box)); made.set(key, pid); }
    return `url(#${made.get(key)})`;
  };
  let art = '';
  t.pieces.forEach((q, i) => {
    const c = `${id}-c${i}`, dark = lightness(colour[q.fill]) < 0.22;
    defs.push(`<clipPath id="${c}"><path d="${q.d}"/></clipPath>`);
    if (q.round) defs.push(`<linearGradient id="${c}r" gradientUnits="userSpaceOnUse" x1="${n(q.round[0])}" x2="${n(q.round[1])}" y1="0" y2="0"><stop offset="0" stop-opacity="${dark ? 0.5 : 0.3}"/><stop offset=".09" stop-opacity="${dark ? 0.2 : 0.1}"/><stop offset=".26" stop-opacity="0"/><stop offset=".74" stop-opacity="0"/><stop offset=".91" stop-opacity="${dark ? 0.2 : 0.1}"/><stop offset="1" stop-opacity="${dark ? 0.5 : 0.3}"/></linearGradient>`);
    art += `<path d="${q.d}" fill="${fillOf(q)}"/><g clip-path="url(#${c})">`;
    if (q.round) art += `<path d="${q.d}" fill="url(#${c}r)"/>`;
    if (q.folds?.length) {
      const paint = (f: Fold) => `<path d="${f.d}" stroke="${f.light ? '#fff' : '#000'}" stroke-width="${n(f.w)}" opacity="${n(f.a * (f.light ? (dark ? 0.8 : 1.5) : dark ? 1.9 : 1) * 100) / 100}"/>`;
      art += `<g fill="none" stroke-linecap="round"${fine ? ` filter="url(#${id}-soft)"` : ' opacity=".55"'}>${q.folds.map(paint).join('')}</g>`;
    }
    if (q.fill === 'inside') art += `<path d="${q.d}" fill="#000" opacity=".18"/>`;
    art += `</g><path d="${q.d}" fill="none" stroke="#000" stroke-opacity="${dark ? 0.55 : 0.26}" stroke-width="2.2"/>`;
  });
  defs.push(`<clipPath id="${id}-body"><path d="${t.body}"/></clipPath>`);
  if (fine) defs.push(`<filter id="${id}-soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="8"/></filter><filter id="${id}-grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".55 .62" numOctaves="2" seed="4"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  .9 0 0 0 -.33"/><feComposite in2="SourceAlpha" operator="in"/></filter>`);
  const grain = fine ? `<g filter="url(#${id}-grain)" opacity=".2">${t.pieces.map(q => `<path d="${q.d}"/>`).join('')}</g>` : '';
  const print = layers ? printSvg(d.layers, side, t.print) : '';
  const [x0, y0, x1, y1] = t.box;
  let view: Drawing['view'];
  if (zoom === 'neck') { const s = 430; view = [-s / 2, upperBody ? Math.max(-100, y0) - 24 : -30, s, s]; } else {
    const h = Math.max(y1 - y0, upperBody ? 620 : 560) * 1.12, w = Math.max((x1 - x0) * 1.12, h * 0.8), tall = Math.max(h, w / 0.8);
    view = [-tall * 0.4, (y0 + y1) / 2 - tall / 2, tall * 0.8, tall];
  }
  // Finishing: button and zip in their own material, thread matching or in contrast, cords or none.
  const fp = d.parts, button = BUTTON_COLOURS[fp.button] ?? l.detail, zip = ZIP_COLOURS[fp.zipper] ?? l.detail;
  const thread = Math.abs(lightness(l.detail) - lightness(l.main)) > 0.25 ? l.detail : lightness(l.main) < 0.5 ? '#F2EFE8' : '#17181B';
  const st = fp.stitch === 'contrast' ? `stroke:${thread};stroke-opacity:.9;stroke-width:2.6px` : fp.stitch === 'double' ? `stroke:${dk(l.main) ? '#fff' : '#000'};stroke-opacity:${dk(l.main) ? 0.42 : 0.5};stroke-width:3.4px` : `stroke:${dk(l.main) ? '#fff' : '#000'};stroke-opacity:${dk(l.main) ? 0.28 : 0.34}`;
  const cords = fp.cord === 'none' ? '.co{display:none}.ce{display:none}' : `.co{stroke:${l.detail}${fp.cord === 'flat' ? ';stroke-linecap:butt;stroke-width:9px' : ''}}.ce{fill:${l.detail}}`;
  const dark = lightness(l.main) < 0.22, css = `.se{stroke:#000;stroke-opacity:${dark ? 0.6 : 0.3}}.st{${st}}.tr{stroke:${l.trim}}.bt{fill:${button}}${cords}.zi{stroke:${zip}}.zp{fill:${zip}}.po{fill:#000;fill-opacity:.045;stroke:#000;stroke-opacity:${dark ? 0.6 : 0.34};stroke-width:2.6}.pl{fill:#fff;fill-opacity:.05}`;
  const own = css.replace(/\.(se|st|tr|bt|co|ce|zi|zp|po|pl)\{/g, `#${id} .$1{`);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" id="${id}" viewBox="${view.map(n).join(' ')}"><style>${own}</style><defs>${defs.join('')}</defs>${page ? `<rect x="${n(view[0])}" y="${n(view[1])}" width="${n(view[2])}" height="${n(view[3])}" fill="${page}"/>` : ''}${art}<g>${t.over.replace(/ID-/g, `${id}-`)}</g><g clip-path="url(#${id}-body)">${print}</g>${grain}</svg>`;
  return { svg, view, print: t.print, body: t.body };
}

/** A page colour the garment stands out from, so the try-on sees where it ends. */
export function pageFor(l: GarmentDesign['look']): string {
  const v = (lightness(l.main) + lightness(l.sleeves)) / 2;
  return v > 0.72 ? '#7d8188' : v > 0.42 ? '#f4f4f5' : '#e9e9ec';
}
