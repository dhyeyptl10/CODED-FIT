'use client';

import React, { useMemo, useRef, useState } from 'react';
import { Loader2, Sparkles, Trash2, Upload, X } from 'lucide-react';
import type { AvatarPiece, BodyProfile, MyAvatar, StoreProduct } from '@/services/api';
import { forYourBody } from '@/lib/stylist';
import { underway } from '@/lib/avatar/useAvatar';
import { PIECE_KINDS, kindOfProduct, waitText, type PieceKind } from '@/lib/avatar/body';
import { inr } from '@/lib/collections';

interface Props {
  avatar: MyAvatar;
  products: StoreProduct[];
  loading: boolean;
  error: string;
  onRetry: () => void;
  /** Pictures already loaded, by file name. */
  pictures: Record<string, string>;
  /** The piece that is looked at now, worn in 3D or only on the photo. */
  shown: string;
  busy: string;
  kind: PieceKind;
  onKind: (k: PieceKind) => void;
  onWear: (kind: PieceKind, key: string) => void;
  onAdd: (what: { product: StoreProduct } | { file: File; kind: PieceKind | 'outfit' }) => void;
  onRemove: (key: string) => void;
  /** The pointer is on a piece: load its 3D already. */
  onNear: (piece: AvatarPiece) => void;
  /** The person's measurements, for pieces picked for their body. */
  profile?: BodyProfile | null;
}

/** One short line on a piece that is not in 3D yet. */
function progress(p: AvatarPiece) {
  if (p.state === 'failed') return p.photo ? 'On your photo only' : 'Did not work';
  if (p.state === 'working') return p.step || 'Being made';
  return `${p.photo ? 'On your photo, ' : ''}3D in ${waitText(p.minutes).replace('almost ready', 'a moment')}`;
}

/** The rail: pick a part of the outfit, click a piece, and the 3D body wears it. Store pieces are made ready beforehand. */
export function WhatToWear({ avatar, products, loading, error, onRetry, pictures, shown, busy, kind, onKind, onWear, onAdd, onRemove, onNear, profile }: Props) {
  const file = useRef<HTMLInputElement>(null);
  const [type, setType] = useState('');
  const about = PIECE_KINDS.find(k => k.kind === kind)!;
  const shop = useMemo(() => products.filter(p => kindOfProduct(p) === kind), [products, kind]);
  const types = useMemo(() => [...new Map(shop.map(p => [p.categorySlug, p.category])).entries()], [shop]);
  const only = types.some(([slug]) => slug === type) ? type : '';
  const pieces = useMemo(() => new Map(avatar.pieces.filter(p => p.productId).map(p => [p.productId, p])), [avatar.pieces]);
  const mine = avatar.pieces.filter(p => p.kind === kind && !p.store);
  const failed = avatar.pieces.filter(p => p.kind === kind && p.state === 'failed' && p.say && (p.key === shown || !p.store));
  const bare = !avatar.wearing[kind];
  const ready = avatar.pieces.filter(p => p.store && p.state === 'done').length;
  const making = avatar.pieces.filter(p => p.store && underway(p)).length;
  const picked = useMemo(() => (profile ? forYourBody(shop, profile, 6) : []), [shop, profile]);

  const card = (p: StoreProduct, reason?: string) => {
    const piece = pieces.get(p.id);
    const on = !!piece && (avatar.wearing[kind] === piece.key || shown === piece.key);
    return (
      <button
        key={p.id}
        type="button"
        disabled={busy === p.id}
        aria-pressed={on}
        onPointerEnter={() => piece && onNear(piece)}
        onClick={() => (piece && (piece.state === 'done' || (piece.state === 'failed' && piece.photo)) ? onWear(kind, piece.key) : onAdd({ product: p }))}
        className="self-start text-left"
      >
        <span className={`relative block aspect-[3/4] w-full overflow-hidden border bg-gray-100 ${on ? 'border-gray-900 outline outline-2 outline-[#e5192b]' : 'border-transparent hover:border-gray-500'}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={p.images[0]} alt="" loading="lazy" className="h-full w-full object-cover" />
          {busy === p.id && <span className="absolute inset-0 grid place-items-center bg-surface/60"><Loader2 size={20} className="animate-spin" /></span>}
          {piece && piece.state !== 'done' && <span className={`absolute inset-x-0 bottom-0 px-1.5 py-1 text-[11px] leading-tight text-surface ${piece.state === 'failed' ? 'bg-[#9b0f1c]/90' : 'bg-gray-900/80'}`}>{progress(piece)}</span>}
        </span>
        <span className="mt-1.5 line-clamp-2 text-[12px] leading-tight text-gray-800">{p.name}</span>
        <span className="mt-0.5 block text-[12px] text-gray-500">{inr(p.price)}</span>
        {reason && <span className="mt-1 block text-[12px] leading-snug text-gray-600">{reason}</span>}
      </button>
    );
  };

  return (
    <section aria-labelledby="wear-title">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="wear-title" className="font-headline text-2xl font-black uppercase tracking-tight">What to wear</h2>
        {avatar.state === 'done' && making > 0 && <p role="status" className="text-[13px] text-gray-600">{ready} pieces ready, {making} more on the way</p>}
      </div>

      <div className="mt-4 grid grid-cols-4 gap-px border border-gray-300 bg-gray-300" role="tablist" aria-label="Part of the outfit">
        {PIECE_KINDS.map(k => (
          <button
            key={k.kind}
            type="button"
            role="tab"
            aria-selected={kind === k.kind}
            onClick={() => { onKind(k.kind); setType(''); }}
            className={`px-2 py-3 text-sm font-semibold ${kind === k.kind ? 'bg-gray-900 text-surface' : 'bg-surface text-gray-800 hover:bg-gray-50'}`}
          >
            {k.label}
          </button>
        ))}
      </div>

      {types.length > 1 && (
        <div className="mt-4 flex gap-4 overflow-x-auto pb-1 text-sm" role="group" aria-label="Type of clothing">
          {[['', 'All'], ...types].map(([slug, label]) => (
            <button key={slug} type="button" aria-pressed={only === slug} onClick={() => setType(slug)} className={`shrink-0 border-b-2 pb-1 ${only === slug ? 'border-[#e5192b] font-semibold text-gray-900' : 'border-transparent text-gray-600 hover:text-gray-900'}`}>
              {label}
            </button>
          ))}
        </div>
      )}

      {!loading && picked.length > 0 && !only && (
        <div className="mt-5 border border-gray-200 bg-[#f7f7f8] p-4">
          <h3 className="flex items-center gap-2 text-sm font-semibold"><Sparkles size={15} className="text-[#e5192b]" /> Picked for your body</h3>
          <p className="mt-0.5 text-[12px] text-gray-600">From your {profile!.heightCm} cm and {profile!.weightKg} kg{profile!.recommendedSize ? `, all made in your size ${profile!.recommendedSize}` : ''}.</p>
          <div className="mt-3 grid grid-cols-3 gap-x-3 gap-y-5">{picked.map(({ product, reason }) => card(product, reason))}</div>
        </div>
      )}

      {error && (
        <p className="cf-error mt-4">
          {error} <button type="button" onClick={onRetry} className="cf-link">Try again</button>
        </p>
      )}
      <div className="mt-4 grid grid-cols-3 gap-x-3 gap-y-5 sm:grid-cols-4">
        <button type="button" onClick={() => onWear(kind, '')} aria-pressed={bare} className="self-start text-left">
          <span className={`grid aspect-[3/4] w-full place-items-center overflow-hidden border bg-gray-50 ${bare ? 'border-gray-900 outline outline-2 outline-[#e5192b]' : 'border-gray-200 hover:border-gray-500'}`}>
            {pictures['photo.jpg'] && kind !== 'cap' ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={pictures['photo.jpg']} alt="" className={`h-full w-full object-cover ${kind === 'top' ? 'object-top' : kind === 'bottom' ? 'object-center' : 'object-bottom'}`} />
            ) : (
              <X size={22} className="text-gray-400" />
            )}
          </span>
          <span className="mt-1.5 block text-[12px] leading-tight text-gray-800">{about.none}</span>
        </button>
        {loading && Array.from({ length: 7 }).map((_, i) => <div key={i} className="aspect-[3/4] animate-pulse bg-gray-100" />)}
        {!loading &&
          shop.filter(p => !only || p.categorySlug === only).map(p => card(p))}
      </div>
      {!loading && !error && shop.length === 0 && <p className="mt-4 text-sm text-gray-600">The store has nothing here right now. Use a picture of {about.own} below.</p>}

      <h3 className="mt-8 text-sm font-semibold text-gray-900">Something of your own</h3>
      <p className="mt-1 text-[13px] text-gray-600">Add a clear picture of {about.own} and see it on your body too.</p>
      <div className="mt-3 grid grid-cols-3 gap-x-3 gap-y-5 sm:grid-cols-4">
        <button type="button" onClick={() => file.current?.click()} disabled={!!busy} className="self-start text-left">
          <span className="grid aspect-[3/4] w-full place-items-center border border-dashed border-gray-400 text-gray-600 hover:border-gray-900 hover:text-gray-900">
            {busy === 'file' ? <Loader2 size={20} className="animate-spin" /> : <Upload size={20} />}
          </span>
          <span className="mt-1.5 block text-[12px] leading-tight text-gray-800">Add a picture</span>
        </button>
        <input
          ref={file}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          aria-label={`Picture of ${about.own}`}
          onChange={e => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) onAdd({ file: f, kind });
          }}
        />
        {mine.map(p => {
          const on = avatar.wearing[kind] === p.key || shown === p.key;
          const img = p.photo ? pictures[p.photo] : '';
          return (
            <div key={p.key} className="relative self-start">
              <button type="button" onClick={() => onWear(kind, p.key)} onPointerEnter={() => onNear(p)} disabled={p.state !== 'done' && !p.photo} aria-pressed={on} className="w-full text-left disabled:cursor-default">
                <span className={`relative block aspect-[3/4] w-full overflow-hidden border bg-gray-50 ${on ? 'border-gray-900 outline outline-2 outline-[#e5192b]' : 'border-gray-200 hover:border-gray-500'}`}>
                  {img ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={img} alt="" className="h-full w-full object-cover object-top" />
                  ) : (
                    <span className="grid h-full place-items-center text-gray-400"><Upload size={20} /></span>
                  )}
                  {p.state !== 'done' && <span className={`absolute inset-x-0 bottom-0 px-1.5 py-1 text-[11px] leading-tight text-surface ${p.state === 'failed' ? 'bg-[#9b0f1c]/90' : 'bg-gray-900/85'}`}>{progress(p)}</span>}
                </span>
                <span className="mt-1.5 line-clamp-2 text-[12px] leading-tight text-gray-800">{p.title}</span>
              </button>
              <button type="button" onClick={() => onRemove(p.key)} aria-label={`Remove ${p.title}`} className="absolute right-1 top-1 bg-surface/90 p-1 text-gray-600 hover:text-[#e5192b]">
                <Trash2 size={13} />
              </button>
            </div>
          );
        })}
      </div>
      {failed.map(p => <p key={p.key} className="cf-note mt-3">{p.title}: {p.say}</p>)}
    </section>
  );
}
