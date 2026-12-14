/**
 * 3D body twin, the maths: a body built from someone's measurements, and a garment shell sized
 * from a `garmentFit()` result (lib/fitPreview.ts). Pure and DOM-free; mesh.ts draws it.
 *
 * Units: measurements arrive in inches (height in cm); everything here is metres, y up,
 * x across the body (−x is the body's right side as you face it), z towards the viewer.
 * Only `import type` here: Node's test runner loads this file directly.
 */

export const IN = 0.0254;
/** A tight area hugs the body by this much (inches) instead of cutting into it. */
export const MIN_EASE_IN = 0.3;

export type Verdict = 'tight' | 'close' | 'regular' | 'loose' | 'roomy';
export const VERDICT_COLOR: Record<Verdict, string> = {
  tight: '#e5192b', close: '#f59e0b', regular: '#16a34a', loose: '#3b82f6', roomy: '#1d4ed8'
};
/** Fit-map colour where the garment hugs the body but the size chart has no measurement for it. */
export const UNRATED_COLOR = '#a8a29e';

export interface Measurements {
  heightCm: number; chestIn: number; waistIn: number; hipIn: number;
  shoulderIn: number; sleeveIn: number; inseamIn: number; neckIn: number;
}

/** A horizontal ellipse: centre (cx, y, cz), semi-axes rx (width) and rz (depth). */
export interface Section { y: number; cx: number; cz: number; rx: number; rz: number }
export interface LimbPoint { x: number; y: number; z: number; r: number }
/** Centre line of a limb, root first. */
export type Limb = LimbPoint[];

type Level = 'crown' | 'chin' | 'neck' | 'shoulder' | 'chest' | 'waist' | 'hip' | 'crotch' | 'knee' | 'ankle';

export interface BodySpec {
  stature: number;
  levels: Record<Level, number>;
  shoulderHalf: number;
  /** Crotch up to the neck base. */
  torso: Section[];
  neck: Section[];
  head: { cy: number; rx: number; ry: number; rz: number };
  /** Index 0 is the −x side. */
  arms: [Limb, Limb];
  legs: [Limb, Limb];
}

export interface FitInput {
  family: string;
  size: string;
  areas: { area: string; garment: number; ease: number; verdict: Verdict }[];
  length: number;
  sleeve: number;
  chest: number;
  waist: number;
}

export interface ShellSection extends Section {
  area: string;
  verdict: Verdict;
  /** Held at body + MIN_EASE_IN by the body, not by the chart (e.g. a top's hem over wider hips). */
  clamped?: boolean;
}
export type ShellLimb = (LimbPoint & { area: string; verdict: Verdict })[];
export interface Anchor { area: string; verdict: Verdict; ease: number; x: number; y: number; z: number }

export interface GarmentSpec {
  kind: 'top' | 'bottom';
  torso: ShellSection[];
  sleeves: [ShellLimb, ShellLimb] | null;
  legs: [ShellLimb, ShellLimb] | null;
  hemY: number;
  anchors: Anchor[];
}

const DEFAULTS: Measurements = {
  heightCm: 178, chestIn: 40, waistIn: 32, hipIn: 38, shoulderIn: 18, sleeveIn: 25, inseamIn: 31, neckIn: 15.5
};
/** The limits a saved profile can have (backend/models/FitProfile.js); values outside are clamped. */
const RANGE: Record<keyof Measurements, [number, number]> = {
  heightCm: [120, 230], chestIn: [25, 65], waistIn: [20, 60], hipIn: [25, 65],
  shoulderIn: [12, 30], sleeveIn: [15, 40], inseamIn: [20, 42], neckIn: [11, 24]
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (t: number) => t * t * (3 - 2 * t);

function clean(m: Partial<Measurements>): Measurements {
  const out = { ...DEFAULTS };
  for (const key of Object.keys(DEFAULTS) as (keyof Measurements)[]) {
    const v = m[key];
    const [lo, hi] = RANGE[key];
    // Missing or not a number → the default; a number outside the profile limits → the nearest limit.
    if (typeof v === 'number' && Number.isFinite(v)) out[key] = clamp(v, lo, hi);
  }
  return out;
}

/** Ramanujan's second approximation; within 0.04% for these shapes. */
export function ellipsePerimeter(rx: number, rz: number): number {
  const h = ((rx - rz) / (rx + rz)) ** 2;
  return Math.PI * (rx + rz) * (1 + (3 * h) / (10 + Math.sqrt(4 - 3 * h)));
}

/** Semi-axes of the ellipse with this perimeter and depth/width ratio. */
export function ellipseFromGirth(girth: number, ratio: number): { rx: number; rz: number } {
  const rx = girth / ellipsePerimeter(1, ratio);
  return { rx, rz: rx * ratio };
}

const section = (y: number, girth: number, ratio: number): Section => ({ y, cx: 0, cz: 0, ...ellipseFromGirth(girth, ratio) });

/** Key sections plus `steps` smoothly interpolated ones between each pair (keys kept exactly). */
function interpolate(keys: Section[], steps: number): Section[] {
  const out: Section[] = [keys[0]];
  for (let i = 1; i < keys.length; i++) {
    const [a, b] = [keys[i - 1], keys[i]];
    for (let s = 1; s <= steps; s++) {
      const t = s / (steps + 1);
      const k = smooth(t);
      out.push({ y: lerp(a.y, b.y, t), cx: lerp(a.cx, b.cx, k), cz: lerp(a.cz, b.cz, k), rx: lerp(a.rx, b.rx, k), rz: lerp(a.rz, b.rz, k) });
    }
    out.push(b);
  }
  return out;
}

export function bodySpec(input: Partial<Measurements>): BodySpec {
  const m = clean(input);
  const H = m.heightCm / 100;
  const levels: Record<Level, number> = {
    crown: H, chin: 0.87 * H, neck: 0.82 * H, shoulder: 0.81 * H, chest: 0.72 * H, waist: 0.61 * H,
    hip: 0.52 * H, crotch: clamp(m.inseamIn * IN, 0.42 * H, 0.5 * H), knee: 0.285 * H, ankle: 0.04 * H
  };
  const shoulderHalf = (m.shoulderIn * IN) / 2;
  const chest = section(levels.chest, m.chestIn * IN, 0.72);
  const neckBase = section(levels.neck, m.neckIn * IN, 0.9);

  const torso = interpolate([
    section(levels.crotch, m.hipIn * IN * 0.94, 0.8),
    section(levels.hip, m.hipIn * IN, 0.78),
    section(levels.waist, m.waistIn * IN, 0.8),
    chest,
    // Upper chest to the shoulders: wider (the shoulder girdle), shallower, then in to the neck.
    { y: lerp(levels.chest, levels.shoulder, 0.6), cx: 0, cz: 0, rx: Math.max(chest.rx, shoulderHalf * 0.9), rz: chest.rz * 0.92 },
    { y: levels.shoulder - 0.012 * H, cx: 0, cz: -0.004, rx: Math.max(chest.rx * 0.95, shoulderHalf * 0.86), rz: chest.rz * 0.72 },
    { y: levels.shoulder, cx: 0, cz: -0.006, rx: neckBase.rx * 1.9, rz: chest.rz * 0.55 },
    neckBase
  ], 3);

  const ry = 0.068 * H;
  const head = { cy: levels.crown - ry, rx: 0.044 * H, ry, rz: 0.055 * H };
  // The neck runs up into the head (to about the ears), never wider than the head there.
  const neckTopY = levels.chin + 0.03 * H;
  const inside = Math.sqrt(1 - ((neckTopY - head.cy) / ry) ** 2) * 0.85;
  const neckTop = section(neckTopY, m.neckIn * IN * 0.92, 0.95);
  const neck = interpolate([neckBase, {
    ...neckTop, cz: 0.004, rx: Math.min(neckTop.rx, head.rx * inside), rz: Math.min(neckTop.rz, head.rz * inside)
  }], 2);

  // Arms hang from the shoulder point in an A-pose, 12° out from the body.
  const armLength = clamp(m.sleeveIn * IN, 0.29 * H, 0.4 * H);
  const rUpper = (0.31 * m.chestIn * IN) / (2 * Math.PI);
  const rFore = (0.27 * m.chestIn * IN) / (2 * Math.PI);
  const rWrist = (0.17 * m.chestIn * IN) / (2 * Math.PI);
  const angle = (12 * Math.PI) / 180;
  const arm = (side: -1 | 1): Limb => {
    const root = { x: side * (shoulderHalf - rUpper * 0.55), y: levels.shoulder - rUpper * 0.6, z: -0.005 };
    const along = (d: number, r: number): LimbPoint => ({
      x: root.x + side * Math.sin(angle) * d, y: root.y - Math.cos(angle) * d, z: root.z, r
    });
    return [along(0, rUpper), along(0.3 * armLength, rUpper * 0.92), along(0.46 * armLength, rFore * 1.05),
      along(0.7 * armLength, rFore), along(armLength, rWrist)];
  };

  // Legs from the hip sockets straight down to the ankles, tapering by the standard girths.
  const hipRx = section(levels.hip, m.hipIn * IN, 0.78).rx;
  const g = (k: number) => (k * m.hipIn * IN) / (2 * Math.PI);
  const leg = (side: -1 | 1): Limb => {
    const x = (t: number) => side * hipRx * lerp(0.48, 0.42, t);
    const span = levels.crotch + 0.06 - levels.ankle;
    const at = (y: number, r: number): LimbPoint => ({ x: x((levels.crotch + 0.06 - y) / span), y, z: 0, r });
    return [at(levels.crotch + 0.06, g(0.58)), at(levels.crotch - 0.05, g(0.56)), at(lerp(levels.crotch, levels.knee, 0.55), g(0.47)),
      at(levels.knee, g(0.39)), at(lerp(levels.knee, levels.ankle, 0.32), g(0.37)), at(levels.ankle, g(0.24))];
  };

  return { stature: H, levels, shoulderHalf, torso, neck, head, arms: [arm(-1), arm(1)], legs: [leg(-1), leg(1)] };
}

/* ───────── Garment ───────── */

/** Body section at height y (interpolated), extending the lowest one downwards. */
function bodyAt(torso: Section[], y: number): Section {
  if (y <= torso[0].y) return { ...torso[0], y };
  for (let i = 1; i < torso.length; i++) {
    const [a, b] = [torso[i - 1], torso[i]];
    if (y <= b.y) {
      const t = (y - a.y) / (b.y - a.y || 1);
      return { y, cx: lerp(a.cx, b.cx, t), cz: lerp(a.cz, b.cz, t), rx: lerp(a.rx, b.rx, t), rz: lerp(a.rz, b.rz, t) };
    }
  }
  return { ...torso[torso.length - 1], y };
}

/** The body section grown (same shape) to the garment's girth, never below body + MIN_EASE. */
function grow(s: Section, garmentGirth: number): Section {
  const body = ellipsePerimeter(s.rx, s.rz);
  const k = Math.max(garmentGirth, body + MIN_EASE_IN * IN) / body;
  return { ...s, rx: s.rx * k, rz: s.rz * k };
}

/** Points along a limb's centre line from distance d0 to d1 (metres from the root), every `step`. */
function along(limb: Limb, d0: number, d1: number, count: number): LimbPoint[] {
  const seg: number[] = [];
  for (let i = 1; i < limb.length; i++) {
    seg.push(Math.hypot(limb[i].x - limb[i - 1].x, limb[i].y - limb[i - 1].y, limb[i].z - limb[i - 1].z));
  }
  const total = seg.reduce((a, b) => a + b, 0);
  const pointAt = (d: number): LimbPoint => {
    let rest = clamp(d, 0, total);
    for (let i = 0; i < seg.length; i++) {
      if (rest <= seg[i] || i === seg.length - 1) {
        const t = Math.min(1, rest / (seg[i] || 1));
        const [a, b] = [limb[i], limb[i + 1]];
        return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), z: lerp(a.z, b.z, t), r: lerp(a.r, b.r, t) };
      }
      rest -= seg[i];
    }
    return limb[limb.length - 1];
  };
  // Beyond the end of the limb, carry on in the last segment's direction (a sleeve past the wrist).
  const last = limb[limb.length - 1];
  const prev = limb[limb.length - 2];
  const dir = { x: (last.x - prev.x) / (seg[seg.length - 1] || 1), y: (last.y - prev.y) / (seg[seg.length - 1] || 1), z: (last.z - prev.z) / (seg[seg.length - 1] || 1) };
  const out: LimbPoint[] = [];
  for (let i = 0; i < count; i++) {
    const d = lerp(d0, d1, i / (count - 1));
    if (d <= total) out.push(pointAt(d));
    else out.push({ x: last.x + dir.x * (d - total), y: last.y + dir.y * (d - total), z: last.z + dir.z * (d - total), r: last.r });
  }
  return out;
}

const BOTTOMS = new Set(['trousers', 'shorts']);

export function garmentSpec(fit: FitInput, body: BodySpec): GarmentSpec {
  const L = body.levels;
  const area = (name: string) => fit.areas.find(a => a.area === name);
  /** The named area, or the first one present from the fallbacks. */
  const pick = (...names: string[]) => names.map(area).find(Boolean) ?? fit.areas[0];
  const tag = (a: ReturnType<typeof pick>) => ({ area: a?.area ?? 'base', verdict: (a?.verdict ?? 'regular') as Verdict });
  const girth = (s: Section) => ellipsePerimeter(s.rx, s.rz);
  /** The ring's verdict, marked clamped when the body (not the chart) holds it out and the chart called it roomy enough. */
  const rate = (s: Section, target: number, t: { area: string; verdict: Verdict }) => ({
    ...t, clamped: target < girth(s) + MIN_EASE_IN * IN - 1e-9 && t.verdict !== 'tight' && t.verdict !== 'close'
  });

  if (BOTTOMS.has(fit.family)) {
    const waistG = (area('Waist')?.garment ?? fit.waist) * IN;
    const hipBody = girth(bodyAt(body.torso, L.hip));
    const hipG = (area('Hips')?.garment ?? fit.waist + 8) * IN;
    const hemY = Math.max(0.02, L.crotch - fit.length * IN);
    const keys = body.torso.filter(s => s.y >= L.crotch && s.y <= L.waist);
    if (keys[keys.length - 1].y < L.waist) keys.push(bodyAt(body.torso, L.waist));
    const torso: ShellSection[] = keys.map(s => {
      const t = clamp((s.y - L.hip) / (L.waist - L.hip), 0, 1);
      const target = s.y <= L.hip ? hipG : lerp(hipG, waistG, smooth(t));
      return { ...grow(s, target), ...rate(s, target, tag(s.y > lerp(L.hip, L.waist, 0.5) ? pick('Waist') : pick('Hips', 'Waist'))) };
    });
    const legEase = Math.max(MIN_EASE_IN * IN, hipG - hipBody) / (2 * Math.PI);
    const hips = tag(pick('Hips', 'Waist'));
    const legs = body.legs.map(limb => {
      const top = limb[0].y - L.crotch; // the leg starts a little inside the torso
      const len = top + (L.crotch - hemY);
      return along(limb, 0, len, 10).map((p, i, all) => ({ ...p, r: p.r + legEase * (1 - 0.4 * (i / (all.length - 1))), ...hips }));
    }) as [ShellLimb, ShellLimb];
    const anchor = (name: string, y: number) => {
      const a = area(name);
      if (!a) return null;
      const s = bodyAt(torso, y);
      return { area: a.area, verdict: a.verdict, ease: a.ease, x: 0, y, z: s.cz + s.rz + 0.01 };
    };
    const anchors = [anchor('Waist', L.waist), anchor('Hips', L.hip)].filter((a): a is Anchor => !!a);
    return { kind: 'bottom', torso, sleeves: null, legs, hemY, anchors };
  }

  // Tops: chest girth at the chest, waist girth at the waist, straight below it.
  const chestA = pick('Chest');
  const chestG = (area('Chest')?.garment ?? fit.chest) * IN;
  const waistG = (area('Waist')?.garment ?? fit.waist) * IN;
  const chestEase = chestG - girth(bodyAt(body.torso, L.chest));
  const shoulderG = area('Shoulders')?.garment;
  const hemY = Math.max(0.05, L.shoulder - fit.length * IN);
  const ys = body.torso.map(s => s.y).filter(y => y > hemY);
  const torso: ShellSection[] = [hemY, ...ys].map(y => {
    const s = bodyAt(body.torso, y);
    let target: number;
    if (y >= L.chest) {
      // Above the chest the garment keeps the chest's ease, easing off to 1″ at the collar.
      const t = clamp((y - L.chest) / (L.neck - L.chest), 0, 1);
      target = girth(s) + lerp(Math.max(chestEase, MIN_EASE_IN * IN), 1 * IN, t * t);
    } else if (y >= L.waist) {
      target = lerp(waistG, chestG, smooth((y - L.waist) / (L.chest - L.waist)));
    } else {
      target = waistG;
    }
    let shell = grow(s, target);
    if (shoulderG && y >= lerp(L.chest, L.shoulder, 0.6) && y < L.neck) {
      // A dropped shoulder: the garment's shoulder is wider than the body's.
      shell = { ...shell, rx: Math.max(shell.rx, Math.min((shoulderG * IN) / 2, shell.rx * 1.25)) };
    }
    const zone = y > lerp(L.chest, L.shoulder, 0.5) ? pick('Shoulders', 'Chest') : y >= (L.chest + L.waist) / 2 ? chestA : pick('Waist', 'Chest');
    return { ...shell, ...rate(s, target, tag(zone)) };
  });

  // Sleeves start at the garment's shoulder seam (further down the arm for a dropped shoulder).
  const drop = shoulderG ? Math.max(0, (shoulderG * IN) / 2 - body.shoulderHalf) : 0;
  const sleeveEase = (Math.max(MIN_EASE_IN, 0.35 * (chestEase / IN) + 1) * IN) / (2 * Math.PI);
  const sleeveTag = tag(pick('Sleeve', 'Shoulders', 'Chest'));
  const sleeves = fit.sleeve > 0
    ? (body.arms.map(limb => along(limb, drop, drop + fit.sleeve * IN, 10).map(p => ({ ...p, r: p.r + sleeveEase, ...sleeveTag }))) as [ShellLimb, ShellLimb])
    : null;

  const front = (y: number) => {
    const s = bodyAt(torso, y);
    return s.cz + s.rz + 0.01;
  };
  const anchors: Anchor[] = [];
  for (const a of fit.areas) {
    const base = { area: a.area, verdict: a.verdict, ease: a.ease };
    if (a.area === 'Chest') anchors.push({ ...base, x: 0, y: L.chest, z: front(L.chest) });
    else if (a.area === 'Waist') anchors.push({ ...base, x: 0, y: L.waist, z: front(L.waist) });
    else if (a.area === 'Shoulders') anchors.push({ ...base, x: body.shoulderHalf, y: L.shoulder, z: 0.03 });
    else if (a.area === 'Sleeve' && sleeves) {
      const mid = sleeves[1][Math.floor(sleeves[1].length / 2)];
      anchors.push({ ...base, x: mid.x + mid.r, y: mid.y, z: mid.z });
    }
  }
  return { kind: 'top', torso, sleeves, legs: null, hemY, anchors };
}

/** Plain clothes the body wears under the piece being tried: a tee or trousers, 1″ of ease. */
export function baseLayer(kind: 'top' | 'bottom', body: BodySpec): GarmentSpec {
  const girthIn = (y: number) => {
    const s = bodyAt(body.torso, y);
    return ellipsePerimeter(s.rx, s.rz) / IN;
  };
  const L = body.levels;
  const area = (name: string, garment: number) => ({ area: name, garment, ease: 1, verdict: 'regular' as Verdict });
  const fit: FitInput = kind === 'top'
    ? { family: 'tee', size: 'base', length: 27, sleeve: 8, chest: girthIn(L.chest) + 1, waist: girthIn(L.waist) + 1,
        areas: [area('Chest', girthIn(L.chest) + 1), area('Waist', girthIn(L.waist) + 1)] }
    : { family: 'trousers', size: 'base', length: (L.crotch - L.ankle) / IN, sleeve: 0, chest: 0, waist: girthIn(L.waist) + 1,
        areas: [area('Waist', girthIn(L.waist) + 1), area('Hips', girthIn(L.hip) + 1)] };
  const g = garmentSpec(fit, body);
  const plain = <T extends { area: string; verdict: Verdict }>(x: T): T => ({ ...x, area: 'base', verdict: 'regular' });
  return {
    ...g,
    torso: g.torso.map(plain),
    sleeves: g.sleeves ? (g.sleeves.map(l => l.map(plain)) as [ShellLimb, ShellLimb]) : null,
    legs: g.legs ? (g.legs.map(l => l.map(plain)) as [ShellLimb, ShellLimb]) : null,
    anchors: []
  };
}

/** Sizes to offer for side-by-side comparison: the others, without made-to-measure or one-size. */
export function compareSizes(sizes: string[], current: string): string[] {
  return sizes.filter(s => s !== current && !/custom|one size/i.test(s));
}
