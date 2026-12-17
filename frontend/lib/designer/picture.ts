import { drawGarment, pageFor } from './draw';
import type { GarmentDesign, Side } from './parts';

const asUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

/** The drawing as an address for an <img>; nothing in it can reach the page. */
export const drawingUrl = (d: GarmentDesign, opts: Parameters<typeof drawGarment>[1] = {}) => asUrl(drawGarment(d, opts).svg);

/** The design as a real picture: on a plain page the garment stands out from, or on the colour given. */
export async function photograph(d: GarmentDesign, opts: { side?: Side; height?: number; page?: string; type?: 'image/png' | 'image/webp' | 'image/jpeg'; quality?: number } = {}): Promise<HTMLCanvasElement> {
  const { side = 'front', height = 1500, page = pageFor(d.look) } = opts;
  const width = Math.round(height * 0.8);
  const { svg } = drawGarment(d, { side, page });
  const img = new Image();
  img.src = asUrl(svg.replace('<svg ', `<svg width="${width}" height="${height}" `));
  await img.decode();
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  c.getContext('2d')!.drawImage(img, 0, 0, width, height);
  return c;
}

/** Small enough to travel with the bag and the order. */
export async function smallPicture(d: GarmentDesign): Promise<string> {
  const c = await photograph(d, { height: 560, page: '#f4f4f5' });
  const url = c.toDataURL('image/webp', 0.82);
  return url.startsWith('data:image/webp') ? url : c.toDataURL('image/jpeg', 0.82);
}

export async function pictureFile(d: GarmentDesign, name: string): Promise<File> {
  const c = await photograph(d);
  const blob = await new Promise<Blob | null>(done => c.toBlob(done, 'image/png'));
  if (!blob) throw new Error('The picture of your design could not be made. Please try again.');
  return new File([blob], name, { type: 'image/png' });
}

/** The customer's own picture, small enough to keep with the design. */
export async function readPicture(file: File, longest: number): Promise<string> {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) throw new Error('Choose a PNG, JPG or WebP image under 5 MB.');
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode().catch(() => { throw new Error('This picture could not be opened. Try another one.'); });
    for (let side = longest; side > 200; side *= 0.75) {
      const k = Math.min(1, side / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.width * k));
      c.height = Math.max(1, Math.round(img.height * k));
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      const data = c.toDataURL('image/webp', 0.86);
      if (data.length < 700000) return data;
    }
    throw new Error('This picture is too detailed. Try a smaller one.');
  } finally {
    URL.revokeObjectURL(url);
  }
}
