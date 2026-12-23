/**
 * Numbers behind the 3D garments in the Design studio. The garments are sewn in Blender from the size chart
 * (tools/blender); each file holds size M and every other sewn size as a change from M. No three.js here, so it can be tested.
 */
import type { PrintLayer, PrintSide, StudioDesign, StudioGarment } from '../../components/design-studio/types';

export const SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL'] as const;
/** The sizes in the files: the shop's, and one more at each end for the smallest size in slim and the biggest in oversized. */
export const SEWN = ['XS-slim', ...SIZES, 'XXL-wide'] as const;
type Sewn = (typeof SEWN)[number];
export type Fit = StudioDesign['fit'];

const CHEST: Record<Sewn, number> = { 'XS-slim': 37, XS: 39, S: 41.5, M: 44.5, L: 47.5, XL: 50.5, XXL: 53.5, 'XXL-wide': 59.5 };
/** How many sizes from M, which is also how many inches longer. */
const STEPS: Record<Sewn, number> = { 'XS-slim': -2.2, XS: -2, S: -1, M: 0, L: 1, XL: 2, XXL: 3, 'XXL-wide': 4.5 };

/** Print area in metres on size M, from the middle and from the neck point: the same part of the garment as on the photos. */
interface Zone { width: number; top: number; height: number }
/** One garment's file in public/models, its length in M (inches), its print areas, and the metres of cloth on its cloth pictures (tools/blender/finish.py). */
interface Cut { file: string; length: number; cloth: { w: number; h: number; neck: number }; zone: Record<PrintSide, Zone> }
const SWEAT = { length: 27.5, cloth: { w: 1.24, h: 1.39, neck: 0.73 } };
const HOOD_BACK = { width: 0.362, top: 0.11, height: 0.452 };
export const CUTS: Record<StudioGarment, Cut> = {
  tshirt: { file: 'tee', length: 28, cloth: { w: 1.24, h: 1.01, neck: 0.73 }, zone: { front: { width: 0.369, top: 0.134, height: 0.447 }, back: { width: 0.39, top: 0.092, height: 0.489 } } },
  sweatshirt: { file: 'sweatshirt', ...SWEAT, zone: { front: { width: 0.304, top: 0.131, height: 0.4225 }, back: { width: 0.321, top: 0.103, height: 0.465 } } },
  hoodie: { file: 'hoodie', ...SWEAT, zone: { front: { width: 0.324, top: 0.086, height: 0.298 }, back: HOOD_BACK } },
  'zip-hoodie': { file: 'zip-hoodie', ...SWEAT, zone: { front: { width: 0.286, top: 0.134, height: 0.214 }, back: HOOD_BACK } },
  tank: { file: 'tank', length: 28, cloth: { w: 1.24, h: 0.77, neck: 0.75 }, zone: { front: { width: 0.2186, top: 0.214, height: 0.263 }, back: { width: 0.2186, top: 0.185, height: 0.283 } } }
};
/** Where the middle of the front and of the back are on the cloth pictures. */
const MIDDLE: Record<PrintSide, number> = { front: 0.31, back: 0.93 };

/** Chest all the way round, and length from the shoulder, in inches: a regular fit in lib/fitPreview.ts. */
export const chestOf = (size: Sewn) => CHEST[size];
export const lengthOf = (garment: StudioGarment, size: Sewn) => CUTS[garment].length + STEPS[size];
const ROOM: Record<Fit, number> = { slim: -2, regular: 0, relaxed: 2, oversized: 6 };
const LONGER: Record<Fit, number> = { slim: 0, regular: 0, relaxed: 0, oversized: 1.5 };

/** How much of each size to mix for a size and fit, and how much taller to draw it so that its length is right. */
export function garmentShape(garment: StudioGarment, size: string, fit: Fit): { weights: Record<Exclude<Sewn, 'M'>, number>; tall: number } {
  const s = SIZES.find(x => x === size) ?? 'M';
  const chest = CHEST[s] + ROOM[fit];
  const i = SEWN.findIndex((_, k) => chest <= CHEST[SEWN[k + 1]]);
  const [a, b] = [SEWN[i], SEWN[i + 1]];
  const t = (chest - CHEST[a]) / (CHEST[b] - CHEST[a]);
  const share: Record<Sewn, number> = { 'XS-slim': 0, XS: 0, S: 0, M: 0, L: 0, XL: 0, XXL: 0, 'XXL-wide': 0 };
  share[a] = 1 - t;
  share[b] = t;
  const { M: _, ...weights } = share;
  return { weights, tall: (lengthOf(garment, s) + LONGER[fit]) / ((1 - t) * lengthOf(garment, a) + t * lengthOf(garment, b)) };
}

/** The whole front or back piece of size M, in metres. */
const WIDTH = (CHEST.M / 2) * 0.0254;
const heightOf = (garment: StudioGarment) => CUTS[garment].length * 0.0254;

/** The front or back piece on the cloth pictures, as shares of them, from the top left. */
export function printWindow(garment: StudioGarment, side: PrintSide) {
  const { w, h, neck } = CUTS[garment].cloth;
  return { u: (MIDDLE[side] - WIDTH / 2) / w, v: (h - neck) / h, w: WIDTH / w, h: heightOf(garment) / h };
}

/** A canvas for the whole piece, `width` pixels wide, and the print area on it. A big print may run over the area, as on the photo. */
export function printCanvas(garment: StudioGarment, side: PrintSide, width: number) {
  const z = CUTS[garment].zone[side], k = width / WIDTH;
  return { width, height: Math.round(heightOf(garment) * k), box: { x: ((WIDTH - z.width) / 2) * k, y: z.top * k, w: z.width * k, h: z.height * k } };
}

/** Sizes as a share of the print area's width, the same on screen, in 3D and in the downloaded picture. */
export const sizeOf = (layer: Pick<PrintLayer, 'scale' | 'kind'>) => (layer.scale / 100) * (layer.kind === 'image' ? 1.1 : layer.kind === 'art' ? 0.99 : 0.46);

interface Box { x: number; y: number; w: number; h: number }
/** Middle and size of a layer inside a print area drawn at `box`. */
export function placeLayer(layer: Pick<PrintLayer, 'x' | 'y' | 'scale' | 'kind'>, box: Box) {
  return { x: box.x + ((layer.x - 20) / 60) * box.w, y: box.y + ((layer.y - 20) / 60) * box.h, size: sizeOf(layer) * box.w };
}

/** Draws text, symbols and pictures in the print area at `box`. */
export function drawLayers(ctx: CanvasRenderingContext2D, layers: PrintLayer[], box: Box, pictureOf: (layer: PrintLayer) => HTMLImageElement | undefined) {
  for (const layer of layers) {
    const { x, y, size } = placeLayer(layer, box);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((layer.rotation * Math.PI) / 180);
    if (layer.kind === 'image') {
      const image = pictureOf(layer);
      if (image?.naturalWidth) {
        const height = (size * image.naturalHeight) / image.naturalWidth;
        ctx.drawImage(image, -size / 2, -height / 2, size, height);
      }
    } else {
      ctx.fillStyle = layer.color;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `900 ${size}px ${layer.font}`;
      ctx.fillText(layer.text, 0, 0);
    }
    ctx.restore();
  }
}
