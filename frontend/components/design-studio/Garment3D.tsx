'use client';

import React, { useEffect, useRef, useState } from 'react';
import { GarmentStage } from '@/lib/studio3d/stage';
import { GARMENTS, type PrintSide, type StudioDesign } from './types';

export interface GarmentView { picture: () => string; turnTo: (side: PrintSide) => void }

interface Props {
  design: StudioDesign;
  side: PrintSide;
  sizes: string[];
  viewRef: React.MutableRefObject<GarmentView | null>;
  onSide: (side: PrintSide) => void;
  onSize: (size: string) => void;
}

/** Your garment in 3D, in its true cut for the chosen size, with your design on it. Give it a `key` per garment: each one is a new view. */
export default function Garment3D({ design, side, sizes, viewRef, onSide, onSize }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const stage = useRef<GarmentStage | null>(null);
  const report = useRef(onSide);
  report.current = onSide;
  const opened = useRef(side);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [body, setBody] = useState(true);
  const { garmentType } = design;
  const name = GARMENTS.find(g => g.id === garmentType)?.name ?? 'Garment';

  useEffect(() => {
    if (!host.current) return;
    let active = true;
    let made: GarmentStage | null = null;
    try {
      made = new GarmentStage(host.current, garmentType, s => report.current(s));
      made.turnTo(opened.current);
      stage.current = made;
      const shown = made;
      viewRef.current = { picture: () => shown.picture(), turnTo: s => shown.turnTo(s) };
      made.load().then(() => active && setState('ready')).catch(() => active && setState('failed'));
    } catch {
      setState('failed');
    }
    return () => { active = false; stage.current = null; viewRef.current = null; made?.dispose(); };
  }, [viewRef, garmentType]);

  useEffect(() => { stage.current?.setColour(design.colorHex); }, [design.colorHex, state]);
  useEffect(() => { stage.current?.setShape(design.size, design.fit); }, [design.size, design.fit, state]);
  useEffect(() => { stage.current?.setLayers(design.layers); }, [design.layers, state]);
  useEffect(() => { stage.current?.showBody(body); }, [body, state]);

  const tool = 'h-9 min-w-9 bg-surface px-2 text-sm font-semibold text-gray-900 hover:bg-gray-100';
  return (
    <div className="select-none bg-[#e3e4e8]">
      <div className="relative aspect-square overflow-hidden">
        <div ref={host} className="absolute inset-0 cursor-grab active:cursor-grabbing" role="img" aria-label={`${design.colorName} ${name.toLowerCase()} in 3D, size ${design.size}, ${side}`} />
        {state === 'loading' && <p role="status" className="absolute inset-0 grid place-items-center text-sm text-[#4b5563]">Opening it in 3D…</p>}
        {state === 'failed' && <p role="alert" className="absolute inset-0 grid place-items-center bg-[#e3e4e8] p-8 text-center text-sm text-[#040415]">The 3D view couldn’t open on this device. Your design is safe: go back to Photo.</p>}
        {state === 'ready' && <>
          <button type="button" aria-pressed={body} onClick={() => setBody(b => !b)} className={`${tool} absolute left-4 top-4 px-3`}>{body ? 'Hide body' : 'Show body'}</button>
          <div className="absolute right-4 top-4 flex gap-px bg-gray-200" role="group" aria-label="Zoom">
            <button type="button" className={tool} aria-label="Zoom out" onClick={() => stage.current?.zoom(1.2)}>−</button>
            <button type="button" className={tool} aria-label="Zoom in" onClick={() => stage.current?.zoom(1 / 1.2)}>+</button>
          </div>
        </>}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 pb-4">
        <div className="flex gap-px bg-gray-200" role="group" aria-label="Size shown">
          {sizes.map(s => <button key={s} type="button" aria-pressed={design.size === s} onClick={() => onSize(s)} className={`h-9 min-w-10 px-2 text-sm font-semibold ${design.size === s ? 'bg-gray-900 text-surface' : 'bg-surface text-gray-900 hover:bg-gray-100'}`}>{s}</button>)}
        </div>
        <span className="text-[12px] text-[#4b5563]">{body ? 'On a 178 cm body, medium build' : `${name} on its own`}</span>
      </div>
    </div>
  );
}
