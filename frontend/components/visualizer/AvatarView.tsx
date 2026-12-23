'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Loader2, Pause, Play, RotateCcw } from 'lucide-react';
import { api, errorMessage, type Cut, type MyAvatar } from '@/services/api';
import { girthChange, waitText, type PieceKind } from '@/lib/avatar/body';
import { AvatarStage, type Slot } from '@/lib/avatar/stage';

export const STAGE = 'relative h-[64vh] overflow-hidden border border-gray-200 bg-[#dfe0e4] lg:h-[min(76vh,740px)]';
export type Outfit = Partial<Record<Slot, string>>;
export type View = '3d' | 'photo';

interface Props {
  avatar: MyAvatar;
  /** Which 3D file is on which part of the body. */
  outfit: Outfit;
  /** How much cloth there is to spare on each part, from the chosen size. */
  rooms?: { kind: PieceKind; value: number }[];
  /** What "On my photo" shows. */
  picture: { url: string; alt: string };
  view: View;
  onView: (v: View) => void;
  onChange: (patch: { heightCm?: number; weightKg?: number; cut?: Cut }) => void;
  /** Said while the 3D body is being made. */
  meanwhile: string;
  /** For the parent to load a piece before it is asked for. */
  stage?: React.MutableRefObject<AvatarStage | null>;
}

/** Your own body in 3D: turn it, come closer, set height and weight. What it wears comes from the parent. */
export function AvatarView({ avatar, outfit, rooms, picture, view, onView, onChange, meanwhile, stage: shared }: Props) {
  const mount = useRef<HTMLDivElement>(null);
  const own = useRef<AvatarStage | null>(null);
  const stage = shared ?? own;
  const [noGl, setNoGl] = useState(false);
  const [spinning, setSpinning] = useState(true);
  const [close, setClose] = useState(false);
  const [loading, setLoading] = useState(0);
  const [lost, setLost] = useState('');
  const ready = avatar.state === 'done';
  const show3d = ready && view === '3d' && !noGl;

  useEffect(() => {
    if (!ready || !mount.current) return;
    let s: AvatarStage;
    try {
      s = new AvatarStage(mount.current, api.avatarFile);
    } catch {
      setNoGl(true);
      return;
    }
    s.onTouched = () => setSpinning(false);
    stage.current = s;
    return () => {
      stage.current = null;
      s.dispose();
    };
  }, [ready, stage]);

  const roomsNow = useRef(rooms);
  roomsNow.current = rooms;
  const clothes = JSON.stringify(outfit);
  useEffect(() => {
    const s = stage.current;
    if (!s || !ready) return;
    let live = true;
    setLost('');
    for (const [slot, name] of Object.entries(JSON.parse(clothes) as Record<Slot, string>)) {
      setLoading(n => n + 1);
      s.wear(slot as Slot, name)
        .then(() => { for (const r of roomsNow.current ?? []) s.room(r.kind, r.value); })
        .catch(e => { if (live) setLost(errorMessage(e)); })
        .finally(() => setLoading(n => n - 1));
    }
    return () => { live = false; };
  }, [clothes, ready, stage]);
  useEffect(() => { for (const r of rooms ?? []) stage.current?.room(r.kind, r.value); }, [rooms, stage]);

  const girth = girthChange({ heightCm: avatar.photoHeightCm, weightKg: avatar.photoWeightKg }, avatar);
  useEffect(() => { stage.current?.body(avatar.heightCm, girth); }, [avatar.heightCm, girth, ready, stage]);
  const changed = avatar.heightCm !== avatar.photoHeightCm || avatar.weightKg !== avatar.photoWeightKg;

  return (
    <div>
      <div className={STAGE}>
        {ready && <div ref={mount} className={`absolute inset-0 ${show3d ? '' : 'invisible'}`} role="img" aria-label="Your body in 3D. Drag to turn it." />}
        {!show3d && (
          <div className="absolute inset-0 grid place-items-center bg-[#ececee]">
            {picture.url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={picture.url} alt={picture.alt} className="absolute inset-0 h-full w-full object-contain" />
            ) : (
              <Loader2 className="animate-spin text-gray-500" />
            )}
          </div>
        )}

        {ready && !noGl && (
          <div className="absolute left-3 top-3 flex border border-gray-300 bg-surface text-[13px]" role="radiogroup" aria-label="How to see yourself">
            {(['photo', '3d'] as const).map(v => (
              <button key={v} type="button" role="radio" aria-checked={view === v} onClick={() => onView(v)} className={`px-3.5 py-2 font-semibold ${view === v ? 'bg-gray-900 text-surface' : 'text-gray-700 hover:bg-gray-100'}`}>
                {v === '3d' ? 'See in 3D' : 'On my photo'}
              </button>
            ))}
          </div>
        )}
        {show3d && loading > 0 && (
          <p className="absolute right-3 top-3 flex items-center gap-2 bg-surface px-3 py-2 text-[13px]"><Loader2 size={14} className="animate-spin" /> Getting dressed…</p>
        )}
        {show3d && lost && <p role="alert" className="absolute inset-x-3 top-16 bg-surface px-3 py-2 text-[13px] text-[#9b0f1c]">{lost}</p>}
        {show3d && (
          <div className="absolute bottom-3 left-3 flex gap-1.5">
            <StageButton label="Turn left" onClick={() => { stage.current?.turn(-45); setSpinning(false); }}><ChevronLeft size={16} /></StageButton>
            <StageButton label="Turn right" onClick={() => { stage.current?.turn(45); setSpinning(false); }}><ChevronRight size={16} /></StageButton>
            <StageButton label={spinning ? 'Stop turning' : 'Turn slowly'} onClick={() => { stage.current?.spin(!spinning); setSpinning(!spinning); }}>{spinning ? <Pause size={16} /> : <Play size={16} />}</StageButton>
            <StageButton label="From the front" onClick={() => { stage.current?.front(); setSpinning(false); setClose(false); }}><RotateCcw size={16} /></StageButton>
            <button type="button" onClick={() => { stage.current?.frame(close ? 'body' : 'face'); setClose(!close); }} className="border border-gray-300 bg-surface px-3 text-[13px] font-semibold hover:bg-gray-100">{close ? 'Whole body' : 'Closer'}</button>
          </div>
        )}
        {!ready && (
          <div role="status" className="absolute inset-x-3 bottom-3 bg-surface p-4">
            <p className="flex items-center gap-2 text-sm font-semibold">
              {avatar.state !== 'offline' && <Loader2 size={15} className="animate-spin" />}
              {avatar.state === 'offline' ? 'The 3D studio is off' : `Your 3D body is being made, ${waitText(avatar.minutes)}`}
            </p>
            <p className="mt-1 text-[13px] text-gray-600">{avatar.state === 'offline' ? avatar.say : `${avatar.step ? `${avatar.step}. ` : ''}${meanwhile}`}</p>
          </div>
        )}
      </div>

      <div className="mt-4 grid gap-5 border border-gray-200 p-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <p className="text-[13px] font-semibold">Clothes for</p>
          <div className="mt-1.5 flex w-max border border-gray-900" role="group" aria-label="Clothes for">
            {(['men', 'women'] as const).map(c => (
              <button key={c} type="button" aria-pressed={avatar.cut === c} onClick={() => avatar.cut !== c && onChange({ cut: c })} className={`px-3.5 py-1.5 text-[13px] font-semibold capitalize ${avatar.cut === c ? 'bg-gray-900 text-surface' : 'bg-surface hover:bg-gray-50'}`}>{c}</button>
            ))}
          </div>
          <p className="mt-1 text-[12px] text-gray-500">Only pieces for {avatar.cut ?? 'men'}, and unisex pieces, are offered. Changing it takes off what you wear.</p>
        </div>
        <Slider label="Height" unit="cm" min={140} max={210} value={avatar.heightCm} onChange={v => onChange({ heightCm: v })} />
        <Slider label="Weight" unit="kg" min={40} max={150} value={avatar.weightKg} onChange={v => onChange({ weightKg: v })} />
        {changed && (
          <button type="button" onClick={() => onChange({ heightCm: avatar.photoHeightCm, weightKg: avatar.photoWeightKg })} className="cf-link justify-self-start text-[13px]">
            Back to my photo ({avatar.photoHeightCm} cm, {avatar.photoWeightKg} kg)
          </button>
        )}
      </div>
      <p className="mt-2 text-[12px] text-gray-500">Made by AI from one photo, so the back is an estimate. Drag to turn; pinch or Ctrl + scroll to zoom.</p>
    </div>
  );
}

function StageButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" onClick={onClick} aria-label={label} title={label} className="border border-gray-300 bg-surface p-2 hover:bg-gray-100">{children}</button>;
}

function Slider({ label, unit, min, max, value, onChange }: { label: string; unit: string; min: number; max: number; value: number; onChange: (v: number) => void }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const id = `my3d-${label.toLowerCase()}`;
  const commit = () => {
    const v = Math.round(Number(text));
    if (v >= min && v <= max) onChange(v);
    else setText(String(value));
  };
  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <label htmlFor={id} className="text-sm font-semibold">{label}</label>
        <span className="flex items-center gap-1.5 text-sm text-gray-600">
          <input
            type="number"
            inputMode="numeric"
            min={min}
            max={max}
            value={text}
            aria-label={`${label} in ${unit}`}
            onChange={e => setText(e.target.value)}
            onBlur={commit}
            onKeyDown={e => { if (e.key === 'Enter') commit(); }}
            className="w-[4.5rem] border border-gray-300 px-2 py-1 text-right tabular-nums"
          />{' '}
          {unit}
        </span>
      </div>
      <input id={id} type="range" min={min} max={max} value={value} onChange={e => onChange(Number(e.target.value))} className="mt-2 w-full accent-[#e5192b]" />
    </div>
  );
}
