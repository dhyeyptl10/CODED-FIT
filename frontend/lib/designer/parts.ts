/**
 * "Design from scratch": the parts a garment is put together from, where to start, and what it costs.
 * The server checks the parts and works the price out again (backend/services/garmentDesign.js); a test there keeps both lists equal.
 */
export type Kind = 'top' | 'dress' | 'trousers' | 'skirt';
export type Side = 'front' | 'back';

export interface Parts {
  kind: Kind;
  /** Whose figure it is cut for. */
  cut: 'men' | 'women';
  body: string;
  length: string;
  neck: string;
  sleeve: string;
  sleeveShape: string;
  cuff: string;
  front: string;
  hem: string;
  pocket: string;
  waist: string;
}

export interface Layer {
  id: string;
  kind: 'text' | 'image';
  side: Side;
  text: string;
  color: string;
  font: 'sans-serif' | 'serif' | 'monospace';
  /** Middle of it, 0 to 100 over the print area. */
  x: number;
  y: number;
  /** Width, as a share of the print area. */
  scale: number;
  rotation: number;
  image?: string;
}

export interface Look {
  main: string;
  sleeves: string;
  trim: string;
  detail: string;
  pattern: string;
  second: string;
  /** Size of the pattern, 1 = normal. */
  scale: number;
  /** The customer's own picture, repeated over the cloth (pattern "own"). */
  tile?: string;
}

export interface GarmentDesign { name: string; parts: Parts; look: Look; layers: Layer[]; notes: string }

export interface Option { id: string; name: string }
const o = (list: string): Option[] => list.split(',').map(x => { const [id, name] = x.split(':'); return { id, name }; });

/** Every part with its choices, per kind of garment. The order is the order on the page. */
export const OPTIONS: Record<Kind, Partial<Record<keyof Parts, Option[]>>> = {
  top: {
    body: o('fitted:Fitted,straight:Straight,loose:Loose,flared:Flared'),
    length: o('crop:Cropped,waist:To the waist,hip:To the hip,thigh:To the thigh,knee:To the knee,calf:To the calf'),
    neck: o('round:Round,v:V-neck,deep:Deep round,square:Square,boat:Boat,high:High neck,shirt:Shirt collar,band:Band collar,hood:Hood'),
    sleeve: o('none:None,cap:Cap,short:Short,elbow:To the elbow,quarter:Three-quarter,long:Long'),
    sleeveShape: o('straight:Straight,loose:Loose,puff:Puff,bell:Bell'),
    cuff: o('plain:Plain,ribbed:Ribbed,button:Buttoned'),
    front: o('closed:Closed,placket:Short placket,buttons:Buttons,zip:Zip'),
    hem: o('straight:Straight,curved:Curved,slits:Side slits,ribbed:Ribbed'),
    pocket: o('none:None,chest:Chest pocket,sides:Side pockets,pouch:Front pouch')
  },
  dress: {
    body: o('fitted:Fitted,straight:Straight,loose:Loose,flared:Flared'),
    length: o('thigh:To the thigh,knee:To the knee,calf:To the calf,ankle:To the ankle'),
    neck: o('round:Round,v:V-neck,deep:Deep round,square:Square,boat:Boat,high:High neck,shirt:Shirt collar,band:Band collar'),
    sleeve: o('none:None,cap:Cap,short:Short,elbow:To the elbow,quarter:Three-quarter,long:Long'),
    sleeveShape: o('straight:Straight,loose:Loose,puff:Puff,bell:Bell'),
    cuff: o('plain:Plain,button:Buttoned'),
    front: o('closed:Closed,placket:Short placket,buttons:Buttons'),
    hem: o('straight:Straight,slits:Side slits'),
    waist: o('none:No belt,seam:Seam,belt:Belt'),
    pocket: o('none:None,sides:Side pockets')
  },
  trousers: {
    body: o('slim:Slim,straight:Straight,wide:Wide,flared:Flared'),
    length: o('short:Shorts,knee:To the knee,calf:To the calf,ankle:Full length'),
    waist: o('band:Waistband,elastic:Elastic,drawstring:Drawstring'),
    hem: o('straight:Plain,turned:Turned up,ribbed:Ribbed'),
    pocket: o('none:None,sides:Side pockets,cargo:Cargo pockets')
  },
  skirt: {
    body: o('straight:Straight,flared:Flared,pleated:Pleated'),
    length: o('thigh:To the thigh,knee:To the knee,calf:To the calf,ankle:To the ankle'),
    waist: o('band:Waistband,elastic:Elastic,drawstring:Drawstring'),
    hem: o('straight:Plain,slits:Side slits'),
    pocket: o('none:None,sides:Side pockets')
  }
};

export const PART_NAMES: Record<keyof Parts, string> = {
  kind: 'Garment', cut: 'Cut for', body: 'Fit', length: 'Length', neck: 'Neck', sleeve: 'Sleeves', sleeveShape: 'Sleeve shape', cuff: 'Cuffs', front: 'Front', hem: 'Hem', pocket: 'Pockets', waist: 'Waist'
};

export const PATTERNS = o('plain:Plain,stripes:Stripes,pinstripe:Pinstripe,checks:Checks,gingham:Gingham,dots:Dots,block:Colour block,ombre:Fade,floral:Small flowers,own:Your own picture');

const BASE: Parts = { kind: 'top', cut: 'men', body: 'straight', length: 'hip', neck: 'round', sleeve: 'short', sleeveShape: 'straight', cuff: 'plain', front: 'closed', hem: 'straight', pocket: 'none', waist: 'none' };
const LOOK: Look = { main: '#F2EFE8', sleeves: '#F2EFE8', trim: '#F2EFE8', detail: '#F2EFE8', pattern: 'plain', second: '#1F2A44', scale: 1 };
const one = (c: string, more: Partial<Look> = {}): Look => ({ ...LOOK, main: c, sleeves: c, trim: c, detail: '#F2EFE8', ...more });

/** Where to begin. Everything can be changed afterwards. */
export const STARTS: { id: string; name: string; cuts: ('men' | 'women')[]; parts: Partial<Parts>; look: Look }[] = [
  { id: 'tshirt', name: 'T-shirt', cuts: ['men', 'women'], parts: {}, look: one('#F2EFE8') },
  { id: 'shirt', name: 'Shirt', cuts: ['men', 'women'], parts: { neck: 'shirt', sleeve: 'long', cuff: 'button', front: 'buttons', hem: 'curved', pocket: 'chest' }, look: one('#BFD0E3') },
  { id: 'kurta', name: 'Kurta', cuts: ['men', 'women'], parts: { neck: 'band', sleeve: 'long', front: 'placket', length: 'knee', hem: 'slits' }, look: one('#E7D3A7', { detail: '#8A5A2B' }) },
  { id: 'hoodie', name: 'Hoodie', cuts: ['men', 'women'], parts: { neck: 'hood', sleeve: 'long', cuff: 'ribbed', hem: 'ribbed', pocket: 'pouch', body: 'loose' }, look: one('#3A3D42') },
  { id: 'sweatshirt', name: 'Sweatshirt', cuts: ['men', 'women'], parts: { sleeve: 'long', cuff: 'ribbed', hem: 'ribbed', body: 'loose' }, look: one('#8C9A7B') },
  { id: 'jacket', name: 'Jacket', cuts: ['men', 'women'], parts: { neck: 'shirt', sleeve: 'long', cuff: 'button', front: 'zip', pocket: 'sides', hem: 'ribbed' }, look: one('#1F2A44') },
  { id: 'polo', name: 'Polo', cuts: ['men'], parts: { neck: 'shirt', front: 'placket', cuff: 'ribbed' }, look: one('#244A33') },
  { id: 'croptop', name: 'Crop top', cuts: ['women'], parts: { body: 'fitted', length: 'crop', neck: 'square', sleeve: 'short', sleeveShape: 'puff' }, look: one('#D98E8E') },
  { id: 'blouse', name: 'Blouse', cuts: ['women'], parts: { neck: 'v', sleeve: 'quarter', sleeveShape: 'bell', body: 'loose' }, look: one('#F3E3D7') },
  { id: 'tank', name: 'Tank top', cuts: ['men', 'women'], parts: { neck: 'deep', sleeve: 'none' }, look: one('#17181B') },
  { id: 'dress', name: 'Dress', cuts: ['women'], parts: { kind: 'dress', body: 'flared', length: 'knee', neck: 'round', sleeve: 'short', waist: 'seam' }, look: one('#6B2232') },
  { id: 'anarkali', name: 'Anarkali', cuts: ['women'], parts: { kind: 'dress', body: 'flared', length: 'ankle', neck: 'deep', sleeve: 'quarter', waist: 'seam' }, look: one('#1E5B57', { trim: '#D8B25A' }) },
  { id: 'trousers', name: 'Trousers', cuts: ['men', 'women'], parts: { kind: 'trousers', body: 'straight', length: 'ankle', waist: 'band', pocket: 'sides' }, look: one('#3A3D42') },
  { id: 'joggers', name: 'Joggers', cuts: ['men', 'women'], parts: { kind: 'trousers', body: 'slim', length: 'ankle', waist: 'drawstring', hem: 'ribbed', pocket: 'sides' }, look: one('#575B60') },
  { id: 'palazzo', name: 'Palazzo', cuts: ['women'], parts: { kind: 'trousers', body: 'wide', length: 'ankle', waist: 'elastic' }, look: one('#E7D3A7') },
  { id: 'shorts', name: 'Shorts', cuts: ['men', 'women'], parts: { kind: 'trousers', body: 'straight', length: 'short', waist: 'drawstring', pocket: 'sides' }, look: one('#C9B58F') },
  { id: 'skirt', name: 'Skirt', cuts: ['women'], parts: { kind: 'skirt', body: 'flared', length: 'knee', waist: 'band' }, look: one('#17243D') }
];

export function startFrom(id: string, cut: 'men' | 'women'): GarmentDesign {
  const s = STARTS.find(x => x.id === id) ?? STARTS[0];
  const women = cut === 'women' && s.parts.kind === undefined && !s.parts.body && s.id !== 'jacket' ? { body: 'fitted' } : {};
  return { name: s.name, parts: fitting({ ...BASE, ...s.parts, ...women, cut }), look: { ...s.look }, layers: [], notes: '' };
}

/** Only the choices that mean something for this garment: no cuffs without sleeves, no buttons under a hood. */
export function choices(p: Parts, part: keyof Parts): Option[] {
  const all = OPTIONS[p.kind][part] ?? [];
  if (part === 'sleeveShape' && (p.sleeve === 'none' || p.sleeve === 'cap')) return [];
  if (part === 'cuff' && (p.sleeve === 'none' || p.sleeve === 'cap' || p.sleeveShape === 'bell' || p.sleeveShape === 'puff')) return [];
  if (part === 'cuff' && !['long', 'quarter'].includes(p.sleeve)) return all.filter(x => x.id !== 'button');
  if (part === 'front' && p.neck === 'high') return all.filter(x => x.id === 'closed' || x.id === 'zip');
  if (part === 'front' && p.neck === 'hood') return all.filter(x => x.id !== 'placket');
  if (part === 'hem' && p.kind === 'top' && p.body === 'flared') return all.filter(x => x.id !== 'ribbed');
  if (part === 'pocket' && ['buttons', 'zip'].includes(p.front)) return all.filter(x => x.id !== 'pouch');
  if (part === 'pocket' && ['crop', 'waist'].includes(p.length)) return all.filter(x => x.id === 'none' || x.id === 'chest');
  return all;
}

/** The same garment with every part that no longer fits put back to the first choice that does. */
export function fitting(p: Parts): Parts {
  const out = { ...p };
  for (const part of ['body', 'length', 'neck', 'sleeve', 'sleeveShape', 'cuff', 'front', 'hem', 'pocket', 'waist'] as const) {
    const list = choices(out, part);
    if (!list.some(x => x.id === out[part])) out[part] = list[0]?.id ?? BASE[part];
  }
  return out;
}

/** The studio's plain garment each kind is priced from, and what the extra work costs. */
export const PRICES = {
  base: { top: 'tee', dress: 'tee', trousers: 'jogger', skirt: 'jogger' } as Record<Kind, string>,
  kind: { dress: 700 } as Record<string, number>,
  neck: { high: 100, shirt: 200, band: 200, hood: 500 } as Record<string, number>,
  sleeve: { quarter: 150, long: 200 } as Record<string, number>,
  sleeveShape: { puff: 150, bell: 150 } as Record<string, number>,
  front: { placket: 150, buttons: 300, zip: 300 } as Record<string, number>,
  length: { thigh: 200, knee: 300, calf: 450, ankle: 550 } as Record<string, number>,
  body: { flared: 250, pleated: 350 } as Record<string, number>,
  pocket: { chest: 100, sides: 150, pouch: 200, cargo: 250 } as Record<string, number>,
  pattern: { own: 400 } as Record<string, number>,
  printedSide: 199
};

/** What this garment costs before the cloth. Length is only charged where more cloth goes in than in the plain piece. */
export function makingPrice(d: Pick<GarmentDesign, 'parts' | 'layers'> & { look: Pick<Look, 'pattern'> }): number {
  const p = d.parts, upper = p.kind === 'top' || p.kind === 'dress';
  let sum = (PRICES.kind[p.kind] ?? 0) + (PRICES.body[p.body] ?? 0) + (PRICES.pocket[p.pocket] ?? 0) + (PRICES.pattern[d.look.pattern] ?? 0);
  if (upper) sum += (PRICES.neck[p.neck] ?? 0) + (PRICES.sleeve[p.sleeve] ?? 0) + (p.sleeve === 'none' || p.sleeve === 'cap' ? 0 : PRICES.sleeveShape[p.sleeveShape] ?? 0) + (PRICES.front[p.front] ?? 0);
  if (p.kind === 'top' || p.kind === 'dress') sum += PRICES.length[p.length] ?? 0;
  return sum + printedSides(d.layers) * PRICES.printedSide;
}

export const printedSides = (layers: Layer[]) => new Set(layers.filter(l => (l.kind === 'image' ? !!l.image : !!l.text.trim())).map(l => l.side)).size;

/** Which part of the body it is worn on, for the 3D. */
export const wornOn = (k: Kind): 'top' | 'bottom' | 'outfit' => (k === 'top' ? 'top' : k === 'dress' ? 'outfit' : 'bottom');

const word = (p: Parts, part: keyof Parts) => choices(p, part).find(x => x.id === p[part])?.name;

/** "Round neck, short sleeves, to the hip" */
export function inWords(p: Parts): string {
  const out: string[] = [];
  const low = (s?: string) => (s ?? '').toLowerCase();
  if (p.kind === 'top' || p.kind === 'dress') {
    const n = low(word(p, 'neck'));
    out.push(/neck|collar|hood/.test(n) ? n : `${n} neck`);
    out.push(p.sleeve === 'none' ? 'no sleeves' : `${low(word(p, 'sleeve')).replace('to the elbow', 'elbow')} sleeves`);
    if (p.front !== 'closed') out.push(low(word(p, 'front')));
  } else out.push(`${low(word(p, 'body'))} cut`);
  out.push(low(word(p, 'length')));
  const s = out.filter(Boolean).join(', ');
  return s[0].toUpperCase() + s.slice(1);
}

const HEX = /^#[0-9a-f]{6}$/i;
const PICTURE = /^data:image\/(png|jpeg|webp);base64,/;

/** A design that was kept (on this device or in the account), made whole again; null when it is not one. */
export function reopen(raw: unknown): GarmentDesign | null {
  const r = raw as Partial<GarmentDesign> | null;
  if (!r?.parts || !Object.hasOwn(OPTIONS, r.parts.kind)) return null;
  const parts = { ...BASE } as Record<string, string>;
  for (const key of Object.keys(BASE)) if (typeof r.parts[key as keyof Parts] === 'string') parts[key] = r.parts[key as keyof Parts];
  const l = (r.look ?? {}) as Partial<Look>, main = HEX.test(l.main ?? '') ? l.main! : LOOK.main;
  const colour = (v: string | undefined, d: string) => (HEX.test(v ?? '') ? v! : d);
  const tile = PICTURE.test(l.tile ?? '') ? l.tile : undefined;
  const pattern = PATTERNS.some(p => p.id === l.pattern) && (l.pattern !== 'own' || tile) ? l.pattern! : 'plain';
  return {
    name: String(r.name || 'My design').slice(0, 60),
    parts: fitting({ ...(parts as unknown as Parts), cut: parts.cut === 'women' ? 'women' : 'men' }),
    look: { main, sleeves: colour(l.sleeves, main), trim: colour(l.trim, main), detail: colour(l.detail, LOOK.detail), pattern, second: colour(l.second, LOOK.second), scale: Math.min(2, Math.max(0.5, Number(l.scale) || 1)), ...(tile ? { tile } : {}) },
    layers: (Array.isArray(r.layers) ? r.layers : []).filter(x => x && (x.kind === 'text' ? typeof x.text === 'string' : PICTURE.test(x.image ?? ''))).slice(0, 8).map((x, i) => ({
      id: String(x.id || i), kind: x.kind, side: x.side === 'back' ? 'back' : 'front', text: String(x.text || '').slice(0, 40), color: colour(x.color, '#111111'),
      font: (['sans-serif', 'serif', 'monospace'] as const).find(f => f === x.font) ?? 'sans-serif', x: Number(x.x) || 50, y: Number(x.y) || 25, scale: Number(x.scale) || 60, rotation: Number(x.rotation) || 0, ...(x.kind === 'image' ? { image: x.image } : {})
    })),
    notes: String(r.notes || '').slice(0, 500)
  };
}
