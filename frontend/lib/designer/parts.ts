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
  /** Finishing: what the buttons, zip, cords and thread are. */
  button: string;
  zipper: string;
  cord: string;
  stitch: string;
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
    pocket: o('none:None,chest:Chest pocket,sides:Side pockets,pouch:Front pouch'),
    button: o('matching:Matching the cloth,matte:Matte black,pearl:Mother of pearl,horn:Horn,brass:Antique brass,wood:Wood'),
    zipper: o('matching:Matching the cloth,silver:Silver metal,black:Black metal,brass:Brass metal'),
    cord: o('flat:Flat cord,round:Round cord,none:No cord'),
    stitch: o('tone:Matching thread,contrast:Contrast thread,double:Double stitched')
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
    pocket: o('none:None,sides:Side pockets'),
    button: o('matching:Matching the cloth,matte:Matte black,pearl:Mother of pearl,horn:Horn,brass:Antique brass,wood:Wood'),
    stitch: o('tone:Matching thread,contrast:Contrast thread,double:Double stitched')
  },
  trousers: {
    body: o('slim:Slim,straight:Straight,wide:Wide,flared:Flared'),
    length: o('short:Shorts,knee:To the knee,calf:To the calf,ankle:Full length'),
    waist: o('band:Waistband,elastic:Elastic,drawstring:Drawstring'),
    hem: o('straight:Plain,turned:Turned up,ribbed:Ribbed'),
    pocket: o('none:None,sides:Side pockets,cargo:Cargo pockets'),
    button: o('matching:Matching the cloth,matte:Matte black,pearl:Mother of pearl,horn:Horn,brass:Antique brass,wood:Wood'),
    zipper: o('matching:Matching the cloth,silver:Silver metal,black:Black metal,brass:Brass metal'),
    cord: o('flat:Flat cord,round:Round cord,none:No cord'),
    stitch: o('tone:Matching thread,contrast:Contrast thread,double:Double stitched')
  },
  skirt: {
    body: o('straight:Straight,flared:Flared,pleated:Pleated'),
    length: o('thigh:To the thigh,knee:To the knee,calf:To the calf,ankle:To the ankle'),
    waist: o('band:Waistband,elastic:Elastic,drawstring:Drawstring'),
    hem: o('straight:Plain,slits:Side slits'),
    pocket: o('none:None,sides:Side pockets'),
    button: o('matching:Matching the cloth,matte:Matte black,pearl:Mother of pearl,horn:Horn,brass:Antique brass,wood:Wood'),
    zipper: o('matching:Matching the cloth,silver:Silver metal,black:Black metal,brass:Brass metal'),
    cord: o('flat:Flat cord,round:Round cord,none:No cord'),
    stitch: o('tone:Matching thread,contrast:Contrast thread,double:Double stitched')
  }
};

export const PART_NAMES: Record<keyof Parts, string> = {
  kind: 'Garment', cut: 'Cut for', body: 'Fit', length: 'Length', neck: 'Neck', sleeve: 'Sleeves', sleeveShape: 'Sleeve shape', cuff: 'Cuffs', front: 'Front', hem: 'Hem', pocket: 'Pockets', waist: 'Waist',
  button: 'Buttons', zipper: 'Zip', cord: 'Drawcords', stitch: 'Stitching'
};

/** The parts that finish a garment, chosen on their own step after the shape. */
export const FINISHING: (keyof Parts)[] = ['button', 'zipper', 'cord', 'stitch'];


export const PATTERNS = o('plain:Plain,stripes:Stripes,pinstripe:Pinstripe,checks:Checks,gingham:Gingham,dots:Dots,block:Colour block,ombre:Fade,floral:Small flowers,own:Your own picture');

const BASE: Parts = { kind: 'top', cut: 'men', body: 'straight', length: 'hip', neck: 'round', sleeve: 'short', sleeveShape: 'straight', cuff: 'plain', front: 'closed', hem: 'straight', pocket: 'none', waist: 'none', button: 'matching', zipper: 'matching', cord: 'flat', stitch: 'tone' };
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
  const upper = p.kind === 'top' || p.kind === 'dress';
  if (part === 'button' && !(upper ? ['placket', 'buttons'].includes(p.front) || p.cuff === 'button' : p.waist === 'band')) return [];
  if (part === 'zipper' && !(upper ? p.front === 'zip' : p.waist === 'band')) return [];
  if (part === 'cord' && !(upper ? p.neck === 'hood' : p.waist === 'drawstring')) return [];
  return all;
}

/** The same garment with every part that no longer fits put back to the first choice that does. */
export function fitting(p: Parts): Parts {
  const out = { ...p };
  for (const part of ['body', 'length', 'neck', 'sleeve', 'sleeveShape', 'cuff', 'front', 'hem', 'pocket', 'waist', 'button', 'zipper', 'cord', 'stitch'] as const) {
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
  button: { pearl: 200, horn: 150, brass: 100, wood: 100 } as Record<string, number>,
  zipper: { silver: 150, black: 150, brass: 150 } as Record<string, number>,
  stitch: { contrast: 100, double: 150 } as Record<string, number>,
  printedSide: 199
};

/** What this garment costs before the cloth. Length is only charged where more cloth goes in than in the plain piece. */
export function makingPrice(d: Pick<GarmentDesign, 'parts' | 'layers'> & { look: Pick<Look, 'pattern'> }): number {
  const p = d.parts, upper = p.kind === 'top' || p.kind === 'dress';
  let sum = (PRICES.kind[p.kind] ?? 0) + (PRICES.body[p.body] ?? 0) + (PRICES.pocket[p.pocket] ?? 0) + (PRICES.pattern[d.look.pattern] ?? 0);
  sum += (PRICES.button[p.button] ?? 0) + (PRICES.zipper[p.zipper] ?? 0) + (PRICES.stitch[p.stitch] ?? 0);
  if (upper) sum += (PRICES.neck[p.neck] ?? 0) + (PRICES.sleeve[p.sleeve] ?? 0) + (p.sleeve === 'none' || p.sleeve === 'cap' ? 0 : PRICES.sleeveShape[p.sleeveShape] ?? 0) + (PRICES.front[p.front] ?? 0);
  if (p.kind === 'top' || p.kind === 'dress') sum += PRICES.length[p.length] ?? 0;
  return sum + printedSides(d.layers) * PRICES.printedSide;
}

export const printedSides = (layers: Layer[]) => new Set(layers.filter(l => (l.kind === 'image' ? !!l.image : !!l.text.trim())).map(l => l.side)).size;

/** Our designer's own designs, whole: a place to start that already looks right. */
export const PICKS: { id: string; name: string; cut: 'men' | 'women'; start: string; parts: Partial<Parts>; look: Partial<Look>; note: string }[] = [
  { id: 'oxford', name: 'Weekend Oxford shirt', cut: 'men', start: 'shirt', parts: { button: 'pearl', pocket: 'chest' }, look: { main: '#BFD0E3', sleeves: '#BFD0E3', trim: '#BFD0E3' }, note: 'Soft blue with mother-of-pearl buttons: smart enough for work, easy at the weekend.' },
  { id: 'mandarin', name: 'Mandarin collar shirt', cut: 'men', start: 'shirt', parts: { neck: 'band', button: 'wood', pocket: 'none' }, look: { main: '#5B5B36', sleeves: '#5B5B36', trim: '#5B5B36' }, note: 'A band collar in olive with wooden buttons. Wear it open over a tee or buttoned to the top.' },
  { id: 'linen-kurta', name: 'Sand linen kurta', cut: 'men', start: 'kurta', parts: { button: 'horn', stitch: 'contrast' }, look: { main: '#E7D3A7', sleeves: '#E7D3A7', trim: '#E7D3A7', detail: '#8A5A2B' }, note: 'Knee length with side slits, horn buttons and brown thread: festive without trying too hard.' },
  { id: 'night-hoodie', name: 'Midnight hoodie', cut: 'men', start: 'hoodie', parts: { cord: 'round', stitch: 'contrast' }, look: { main: '#1F2A44', sleeves: '#1F2A44', trim: '#1F2A44', detail: '#F2EFE8' }, note: 'Navy with cream cords and cream stitching that show up just enough in the dark.' },
  { id: 'track-jacket', name: 'Track jacket', cut: 'men', start: 'jacket', parts: { neck: 'high', zipper: 'silver' }, look: { main: '#17181B', sleeves: '#17181B', trim: '#F2EFE8', detail: '#C3C6CA' }, note: 'Black with a high neck, white edges and a silver zip. A classic that goes with jeans or joggers.' },
  { id: 'gingham', name: 'Gingham summer shirt', cut: 'men', start: 'shirt', parts: { sleeve: 'short', button: 'horn' }, look: { main: '#F2EFE8', sleeves: '#F2EFE8', trim: '#F2EFE8', pattern: 'gingham', second: '#2A4B9B', scale: 1 }, note: 'Blue gingham with short sleeves and horn buttons, for hot days and holidays.' },
  { id: 'clubhouse-polo', name: 'Clubhouse polo', cut: 'men', start: 'polo', parts: { button: 'pearl' }, look: { main: '#244A33', sleeves: '#244A33', trim: '#F2EFE8' }, note: 'Forest green with a cream collar and cuffs. Pearl buttons keep it sharp.' },
  { id: 'chinos', name: 'Everyday chinos', cut: 'men', start: 'trousers', parts: { button: 'horn' }, look: { main: '#C9B58F', sleeves: '#C9B58F', trim: '#C9B58F' }, note: 'Straight sand chinos with a horn button. They go with every shirt here.' },
  { id: 'cargo', name: 'Utility cargo joggers', cut: 'men', start: 'joggers', parts: { pocket: 'cargo', cord: 'round' }, look: { main: '#5B5B36', sleeves: '#5B5B36', trim: '#5B5B36', detail: '#17181B' }, note: 'Olive with cargo pockets and black cords: made for moving.' },
  { id: 'day-dress', name: 'Day dress', cut: 'women', start: 'dress', parts: { neck: 'v', sleeveShape: 'puff' }, look: { main: '#F3E3D7', sleeves: '#F3E3D7', trim: '#F3E3D7', pattern: 'floral', second: '#6B2232', scale: 1 }, note: 'Small wine flowers on cream, a V-neck and puff sleeves, to the knee.' },
  { id: 'linen-blouse', name: 'Linen blouse', cut: 'women', start: 'blouse', parts: { stitch: 'contrast' }, look: { main: '#BFD0E3', sleeves: '#BFD0E3', trim: '#BFD0E3', detail: '#F2EFE8' }, note: 'Sky blue with bell sleeves and white stitching. Light and easy.' },
  { id: 'festive-anarkali', name: 'Festive anarkali', cut: 'women', start: 'anarkali', parts: {}, look: { main: '#1E5B57', sleeves: '#1E5B57', trim: '#D8B25A' }, note: 'Deep teal to the ankle with gold edges, for weddings and festivals.' }
];

/** A designer pick, ready to change. */
export function fromPick(id: string): GarmentDesign {
  const p = PICKS.find(x => x.id === id) ?? PICKS[0];
  const d = startFrom(p.start, p.cut);
  return { ...d, name: p.name, parts: fitting({ ...d.parts, ...p.parts }), look: { ...d.look, ...p.look } };
}

/** "Mother of pearl buttons, contrast thread": the finishing that is not plain. */
export function finishWords(p: Parts): string {
  const out: string[] = [];
  const name = (part: keyof Parts) => choices(p, part).find(x => x.id === p[part])?.name.toLowerCase();
  if (choices(p, 'button').length && p.button !== 'matching') out.push(`${name('button')} buttons`);
  if (choices(p, 'zipper').length && p.zipper !== 'matching') out.push(`${name('zipper')} zip`);
  if (choices(p, 'cord').length && p.cord !== 'flat') out.push(name('cord') ?? '');
  if (p.stitch !== 'tone') out.push(name('stitch') ?? '');
  return out.filter(Boolean).join(', ');
}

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

/* ---------- Our designer's advice ---------- */

/** What we know of the person it is for: from their fit profile. */
export interface Body { heightCm?: number; weightKg?: number; chestIn?: number; waistIn?: number; shoulderIn?: number }
/** One piece of advice, and the change it suggests. `body` when it comes from the person's measurements. */
export interface Tip { id: string; text: string; label: string; patch: { parts?: Partial<Parts>; look?: Partial<Look> }; body?: boolean }

const light = (hex: string) => { const v = parseInt(hex.slice(1), 16); return (((v >> 16) & 255) * 0.3 + ((v >> 8) & 255) * 0.59 + (v & 255) * 0.11) / 255; };
/** The same colour a shade darker. */
const deeper = (hex: string) => '#' + [1, 3, 5].map(i => Math.round(parseInt(hex.slice(i, i + 2), 16) * 0.8).toString(16).padStart(2, '0')).join('').toUpperCase();

/** Up to three things our designer would change, first those for the person's body. */
export function advice(d: GarmentDesign, body?: Body | null): Tip[] {
  const p = d.parts, l = d.look, out: Tip[] = [];
  const upper = p.kind === 'top' || p.kind === 'dress', top = p.kind === 'top', kurta = top && p.neck === 'band' && p.front === 'placket';
  const add = (t: Tip) => out.push(t);
  const h = body?.heightCm ?? 0, w = body?.weightKg ?? 0, bmi = h && w ? w / (h / 100) ** 2 : 0;
  if (h && h < 168 && top && !kurta && ['thigh', 'knee', 'calf'].includes(p.length))
    add({ id: 'length-for-height', body: true, text: `At ${h} cm, a top that ends at the hip keeps your legs looking long.`, label: 'Make it hip length', patch: { parts: { length: 'hip' } } });
  if (h >= 183 && top && ['crop', 'waist'].includes(p.length))
    add({ id: 'length-tall', body: true, text: 'At your height, a top to the hip or thigh sits better than a short one.', label: 'Make it hip length', patch: { parts: { length: 'hip' } } });
  if (bmi >= 27 && (p.body === 'fitted' || (p.kind === 'trousers' && p.body === 'slim')))
    add({ id: 'easy-fit', body: true, text: 'A straight fit sits easier through the middle and drapes better than a close one.', label: 'Use a straight fit', patch: { parts: { body: 'straight' } } });
  if (bmi && bmi < 19.5 && top && p.body === 'fitted')
    add({ id: 'slim-build', body: true, text: 'On a slim build, a straight fit adds a little shape where a fitted one clings.', label: 'Use a straight fit', patch: { parts: { body: 'straight' } } });
  if (bmi >= 27 && l.pattern === 'stripes')
    add({ id: 'pinstripe', body: true, text: 'Fine stripes running up and down make a long line; wide stripes across add width.', label: 'Use pinstripes', patch: { look: { pattern: 'pinstripe' } } });
  if ((body?.shoulderIn ?? 0) >= 19.5 && top && p.cut === 'men' && p.neck === 'round')
    add({ id: 'shoulders-v', body: true, text: 'A V-neck balances broad shoulders and opens up the chest.', label: 'Use a V-neck', patch: { parts: { neck: 'v' } } });

  const buttons = choices(p, 'button').length > 0;
  if (buttons && p.button === 'matching' && light(l.main) < 0.35)
    add({ id: 'pearl-buttons', text: 'On a dark cloth, mother-of-pearl buttons catch the light like a tailor’s finish.', label: 'Use pearl buttons', patch: { parts: { button: 'pearl' } } });
  if (buttons && p.button === 'matching' && light(l.main) >= 0.35)
    add({ id: 'horn-buttons', text: 'Horn buttons give a light cloth a warm, natural finish.', label: 'Use horn buttons', patch: { parts: { button: 'horn' } } });
  if (top && p.neck === 'shirt' && p.front === 'buttons' && p.sleeve === 'long' && p.pocket === 'none')
    add({ id: 'chest-pocket', text: 'A chest pocket makes a long-sleeved shirt look finished.', label: 'Add a chest pocket', patch: { parts: { pocket: 'chest' } } });
  if (kurta && ['knee', 'calf'].includes(p.length) && p.hem === 'straight')
    add({ id: 'kurta-slits', text: 'Side slits let a long kurta move when you walk.', label: 'Add side slits', patch: { parts: { hem: 'slits' } } });
  if (upper && l.pattern === 'plain' && l.trim === l.main && ['shirt', 'band', 'hood', 'high'].includes(p.neck))
    add({ id: 'darker-collar', text: 'A collar a shade darker than the body adds depth without shouting.', label: 'Darken the collar', patch: { look: { trim: deeper(l.main) } } });
  if (upper && p.sleeve !== 'none' && l.sleeves !== l.main && l.trim === l.main)
    add({ id: 'tie-sleeves', text: 'Repeat the sleeve colour on the collar and cuffs to tie the look together.', label: 'Match the edges', patch: { look: { trim: l.sleeves } } });
  if (choices(p, 'cord').length && p.cord !== 'none' && Math.abs(light(l.detail) - light(l.main)) < 0.15)
    add({ id: 'cord-colour', text: 'Cords in a contrast colour make the hood look finished.', label: 'Contrast cords', patch: { look: { detail: light(l.main) < 0.5 ? '#F2EFE8' : '#17181B' } } });
  if (l.pattern === 'stripes' && p.body === 'loose' && l.scale >= 1)
    add({ id: 'fine-stripes', text: 'On a loose cut, finer stripes look neater.', label: 'Make the stripes finer', patch: { look: { scale: 0.7 } } });
  return out.slice(0, 3);
}

/** The design with the advice taken. */
export const applyTip = (d: GarmentDesign, t: Tip): GarmentDesign => ({ ...d, parts: fitting({ ...d.parts, ...t.patch.parts }), look: { ...d.look, ...t.patch.look } });
