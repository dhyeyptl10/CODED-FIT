'use client';

import React, { useEffect, useRef, useState } from 'react';
import type { PrintLayer, PrintSide, StudioDesign, StudioGarment } from './types';

/**
 * The garment pictures hold only the light and shade of the cloth (cut from our own product photos),
 * so any colour can be put on the cloth alone. `zone` is the print area, in % of the picture.
 */
const W = 1254, H = 1566;
/** The grey that stands for the cloth's plain colour. */
const PLAIN = 0.78;
interface Zone { top: number; left: number; width: number; height: number }
const PICTURES: Record<StudioGarment, { file: string; zone: Record<PrintSide, Zone> }> = {
  tshirt: { file: 'tee', zone: { front: { top: 29, left: 32, width: 36, height: 42 }, back: { top: 25, left: 31, width: 38, height: 46 } } },
  hoodie: { file: 'hoodie', zone: { front: { top: 32, left: 33, width: 34, height: 25 }, back: { top: 34, left: 31, width: 38, height: 38 } } },
  sweatshirt: { file: 'sweatshirt', zone: { front: { top: 28, left: 32, width: 36, height: 40 }, back: { top: 25, left: 31, width: 38, height: 44 } } },
  'zip-hoodie': { file: 'zip-hoodie', zone: { front: { top: 36, left: 35, width: 30, height: 18 }, back: { top: 34, left: 31, width: 38, height: 38 } } },
  tank: { file: 'tank', zone: { front: { top: 36, left: 36, width: 27, height: 26 }, back: { top: 33, left: 36, width: 27, height: 28 } } }
};
const ROOM = { slim: 0.95, regular: 1, relaxed: 1.03, oversized: 1.07 };

const picture = (garment: StudioGarment, side: PrintSide) => `/images/studio/${PICTURES[garment].file}-${side}.webp`;
/** A small picture of a garment, for the list to choose from. */
export const garmentPhoto = (garment: StudioGarment) => picture(garment, 'front');

const load = (src: string) => new Promise<HTMLImageElement>((resolve, reject) => {
  const image = new Image();
  image.onload = () => resolve(image);
  image.onerror = reject;
  image.src = src;
});

/** Puts the colour on the cloth. Dark colours keep a little of the light, or their folds would disappear. */
function paint(canvas: HTMLCanvasElement, cloth: HTMLImageElement, hex: string) {
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;
  ctx.drawImage(cloth, 0, 0, W, H);
  const image = ctx.getImageData(0, 0, W, H);
  const d = image.data;
  const n = parseInt(hex.slice(1), 16);
  const colour = [n >> 16, (n >> 8) & 255, n & 255];
  const table = colour.map(c => Uint8ClampedArray.from({ length: 256 }, (_, s) => (c * s) / 255 / PLAIN + 0.2 * (s - PLAIN * 255) * (1 - c / 255)));
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue;
    const s = d[i];
    d[i] = table[0][s];
    d[i + 1] = table[1][s];
    d[i + 2] = table[2][s];
  }
  ctx.putImageData(image, 0, 0);
}

/** Sizes as a share of the print area's width, the same on screen and in the downloaded picture. */
const sizeOf = (layer: PrintLayer) => (layer.scale / 100) * (layer.kind === 'image' ? 1.1 : layer.kind === 'art' ? 0.99 : 0.46);

interface Props {
  design: StudioDesign;
  side: PrintSide;
  captureRef: React.MutableRefObject<null | (() => string)>;
  selectedLayerId?: string;
  onSelectLayer?: (id: string) => void;
  onMoveLayer?: (id: string, x: number, y: number) => void;
}

export function GarmentPreview({ design, side, captureRef, selectedLayerId, onSelectLayer, onMoveLayer }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const zoneRef = useRef<HTMLDivElement>(null);
  const art = useRef(new Map<string, HTMLImageElement>());
  const drag = useRef<{ id: string; dx: number; dy: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [failed, setFailed] = useState(false);
  const { zone } = PICTURES[design.garmentType];
  const area = zone[side];
  const layers = design.layers.filter(l => l.side === side);

  useEffect(() => {
    let active = true;
    load(picture(design.garmentType, side))
      .then(cloth => { if (active && canvas.current) { paint(canvas.current, cloth, design.colorHex); setFailed(false); } })
      .catch(() => active && setFailed(true));
    return () => { active = false; };
  }, [design.garmentType, design.colorHex, side]);

  // The picture to download: the same cloth, with the design drawn on it.
  useEffect(() => {
    captureRef.current = () => {
      const out = document.createElement('canvas');
      out.width = W;
      out.height = H;
      const ctx = out.getContext('2d');
      if (!ctx || !canvas.current || failed) return '';
      ctx.fillStyle = '#e3e4e8';
      ctx.fillRect(0, 0, W, H);
      ctx.drawImage(canvas.current, 0, 0);
      const box = { x: (area.left / 100) * W, y: (area.top / 100) * H, w: (area.width / 100) * W, h: (area.height / 100) * H };
      for (const layer of layers) {
        const size = sizeOf(layer) * box.w;
        ctx.save();
        ctx.translate(box.x + ((layer.x - 20) / 60) * box.w, box.y + ((layer.y - 20) / 60) * box.h);
        ctx.rotate((layer.rotation * Math.PI) / 180);
        const image = art.current.get(layer.id);
        if (layer.kind === 'image') {
          if (image?.naturalWidth) ctx.drawImage(image, -size / 2, (-size * image.naturalHeight) / image.naturalWidth / 2, size, (size * image.naturalHeight) / image.naturalWidth);
        } else {
          ctx.fillStyle = layer.color;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.font = `900 ${size}px ${layer.font}`;
          ctx.fillText(layer.text, 0, 0);
        }
        ctx.restore();
      }
      return out.toDataURL('image/png');
    };
    return () => { captureRef.current = null; };
  });

  const at = (e: React.PointerEvent) => {
    const r = zoneRef.current!.getBoundingClientRect();
    return { x: 20 + ((e.clientX - r.left) / r.width) * 60, y: 20 + ((e.clientY - r.top) / r.height) * 60 };
  };
  const hold = (n: number) => Math.round(Math.max(20, Math.min(80, n)));
  const tool = 'h-9 min-w-9 bg-surface px-2 text-sm font-semibold text-gray-900 hover:bg-gray-100';

  return (
    <div className="relative aspect-square select-none overflow-hidden bg-[#e3e4e8]">
      <div className="absolute left-1/2 top-1/2 w-full transition-transform duration-300" style={{ aspectRatio: `${W} / ${H}`, transform: `translate(-50%, -50%) scale(${zoom * ROOM[design.fit]})` }}>
        <canvas ref={canvas} className="h-full w-full" role="img" aria-label={`${design.colorName} ${design.garmentType}, ${side}`} />
        <div ref={zoneRef} className={`absolute border border-dashed ${layers.length ? 'border-black/25' : 'border-black/35'}`} style={{ top: `${area.top}%`, left: `${area.left}%`, width: `${area.width}%`, height: `${area.height}%`, containerType: 'inline-size' }}>
          {!layers.length && <p className="pointer-events-none grid h-full place-items-center"><span className="bg-surface/85 px-2 py-1 text-[12px] text-gray-700">Your design goes here</span></p>}
          {layers.map(layer => (
            <div
              key={layer.id}
              onPointerDown={e => {
                e.stopPropagation();
                onSelectLayer?.(layer.id);
                const p = at(e);
                drag.current = { id: layer.id, dx: layer.x - p.x, dy: layer.y - p.y };
                e.currentTarget.setPointerCapture(e.pointerId);
              }}
              onPointerMove={e => {
                if (drag.current?.id !== layer.id) return;
                const p = at(e);
                onMoveLayer?.(layer.id, hold(p.x + drag.current.dx), hold(p.y + drag.current.dy));
              }}
              onPointerUp={() => { drag.current = null; }}
              onPointerCancel={() => { drag.current = null; }}
              className={`absolute cursor-grab touch-none active:cursor-grabbing ${selectedLayerId === layer.id ? 'outline outline-2 outline-offset-4 outline-[#e5192b]' : 'hover:outline hover:outline-1 hover:outline-black/50'}`}
              style={{
                left: `${((layer.x - 20) / 60) * 100}%`, top: `${((layer.y - 20) / 60) * 100}%`,
                width: layer.kind === 'image' ? `${sizeOf(layer) * 100}%` : 'max-content',
                transform: `translate(-50%, -50%) rotate(${layer.rotation}deg)`
              }}
            >
              {layer.kind === 'image' && layer.image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img ref={el => { if (el) art.current.set(layer.id, el); else art.current.delete(layer.id); }} src={layer.image} alt={layer.text || 'Your picture'} className="pointer-events-none block w-full" />
              ) : (
                <span className="block whitespace-nowrap leading-none" style={{ color: layer.color, fontFamily: layer.font, fontWeight: 900, fontSize: `${sizeOf(layer) * 100}cqw` }}>{layer.text}</span>
              )}
            </div>
          ))}
        </div>
      </div>
      {failed && <p role="alert" className="absolute inset-0 grid place-items-center bg-[#e3e4e8] p-8 text-center text-sm">The picture couldn’t load. Reload the page to try again.</p>}
      <div className="absolute right-4 top-4 flex gap-px bg-gray-200" role="group" aria-label="Zoom">
        <button type="button" className={tool} aria-label="Zoom out" disabled={zoom <= 1} onClick={() => setZoom(z => Math.max(1, +(z - 0.25).toFixed(2)))}>−</button>
        <button type="button" className={tool} aria-label="Zoom in" disabled={zoom >= 2} onClick={() => setZoom(z => Math.min(2, +(z + 0.25).toFixed(2)))}>+</button>
      </div>
    </div>
  );
}
