'use client';

import React, { useMemo, useRef } from 'react';
import { drawGarment, placeOf, printSvg } from '@/lib/designer/draw';
import { drawingUrl } from '@/lib/designer/picture';
import type { GarmentDesign, Side } from '@/lib/designer/parts';

interface Props {
  design: GarmentDesign;
  side: Side;
  selected: string;
  onSelect: (id: string) => void;
  onMove: (id: string, x: number, y: number) => void;
}

/** The garment, large. Words and pictures lie over it and can be dragged. */
export function DesignPreview({ design, side, selected, onSelect, onMove }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const held = useRef<{ id: string; dx: number; dy: number } | null>(null);
  // The garment is heavy to draw and stays the same while something is dragged over it.
  const { parts, look, layers } = design;
  const cloth = useMemo(() => drawingUrl({ name: '', parts, look, layers: [], notes: '' }, { side, id: 'big', layers: false }), [parts, look, side]);
  const { view, print, body } = useMemo(() => drawGarment({ name: '', parts, look, layers: [], notes: '' }, { side, fine: false }), [parts, look, side]);
  const marked = layers.find(l => l.id === selected && l.side === side);
  const spot = marked && placeOf(marked, print);

  const at = (e: React.PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    const x = view[0] + ((e.clientX - r.left) / r.width) * view[2], y = view[1] + ((e.clientY - r.top) / r.height) * view[3];
    return { x: ((x - print[0]) / print[2]) * 100, y: ((y - print[1]) / print[3]) * 100 };
  };
  const take = (e: React.PointerEvent) => {
    const id = (e.target as Element).closest('[data-layer]')?.getAttribute('data-layer');
    const layer = layers.find(l => l.id === id);
    onSelect(layer?.id ?? '');
    if (!layer) return;
    const p = at(e);
    held.current = { id: layer.id, dx: layer.x - p.x, dy: layer.y - p.y };
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    e.preventDefault();
  };
  const drag = (e: React.PointerEvent) => {
    if (!held.current) return;
    const p = at(e), fix = (v: number) => Math.min(100, Math.max(0, Math.round(v * 10) / 10));
    onMove(held.current.id, fix(p.x + held.current.dx), fix(p.y + held.current.dy));
  };
  const drop = () => { held.current = null; };

  return (
    <div ref={box} className="relative aspect-[4/5] w-full select-none overflow-hidden bg-[#eeeeef]">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={cloth} alt={`Your ${design.name.toLowerCase()}, ${side}`} className="absolute inset-0 h-full w-full" draggable={false} />
      <svg viewBox={view.join(' ')} className="absolute inset-0 h-full w-full" onPointerDown={take} onPointerMove={drag} onPointerUp={drop} onPointerCancel={drop} style={{ touchAction: layers.some(l => l.side === side) ? 'none' : 'auto' }} aria-hidden="true">
        <clipPath id="design-print"><path d={body} /></clipPath>
        <g clipPath="url(#design-print)" className="cursor-move" dangerouslySetInnerHTML={{ __html: printSvg(layers, side, print) }} />
        {spot && <rect x={-spot.size / 2} y={-spot.size * 0.25} width={spot.size} height={spot.size / 2} transform={`translate(${spot.x} ${spot.y}) rotate(${marked.rotation})`} fill="none" stroke="#e5192b" strokeWidth={3} strokeDasharray="10 7" pointerEvents="none" />}
      </svg>
    </div>
  );
}
