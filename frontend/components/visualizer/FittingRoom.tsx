'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { api, suitsCut, type AvatarPiece, type BodyProfile, type StoreProduct } from '@/services/api';
import { garmentFit, suggestSize } from '@/lib/fitPreview';
import { kindOfProduct, roomChange, type PieceKind } from '@/lib/avatar/body';
import type { AvatarStage } from '@/lib/avatar/stage';
import { useAvatar, usePictures } from '@/lib/avatar/useAvatar';
import { useCatalog } from '@/lib/useCatalog';
import { AvatarStart } from './AvatarStart';
import { AvatarView, STAGE, type Outfit, type View } from './AvatarView';
import { BuyCard } from './BuyCard';
import { WhatToWear } from './WhatToWear';

// Trousers after the top: a top brings its own clean trousers, chosen trousers win.
const KINDS: PieceKind[] = ['top', 'bottom', 'shoes', 'cap'];

interface Props {
  profile: BodyProfile;
  hasPhoto: boolean;
  onNewPhoto: () => void;
  /** A product to put on straight away, from its product page. */
  wearProduct?: string;
  /** A piece of your own that was just sent from Customize: show it. */
  showPiece?: string;
}

/** A dress or a whole outfit: one piece that dresses the legs too. */
const whole = (p?: AvatarPiece) => !!p && p.kind === 'top' && p.files.bottom === `${p.key}-bottom.glb`;

/** My Fit: the store's clothes on your own 3D body, in your size, and into the bag. */
export default function FittingRoom({ profile, hasPhoto, onNewPhoto, wearProduct, showPiece }: Props) {
  const { avatar, error, busy, run, change } = useAvatar();
  const { products: shop, loading, error: shopError, retry } = useCatalog({ limit: 200 });
  // Only what this body's cut can wear: men's or women's, and unisex.
  const products = useMemo(() => shop.filter(p => suitsCut(avatar?.cut, p.gender)), [shop, avatar?.cut]);
  const [note, setNote] = useState('');
  const stage = useRef<AvatarStage | null>(null);
  // A piece is seen on your photo first; the 3D, made beforehand, is one click away.
  const [view, setView] = useState<View>('photo');
  const [kind, setKind] = useState<PieceKind>('top');
  const [shown, setShown] = useState('');
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [remove, setRemove] = useState<AvatarPiece | null>(null);
  const pieces = useMemo(() => avatar?.pieces ?? [], [avatar?.pieces]);
  const wearing = avatar?.wearing;
  const worn = useMemo(() => KINDS.map(k => pieces.find(p => p.key === wearing?.[k])).filter((p): p is AvatarPiece => !!p), [pieces, wearing]);
  const shownPiece = pieces.find(p => p.key === shown);
  const productOf = (p?: AvatarPiece) => (p?.productId ? products.find(x => x.id === p.productId) : undefined);
  const sizeOf = (p: StoreProduct) => picked[p.id] || suggestSize(p, profile) || (p.sizes.includes('M') ? 'M' : p.sizes[0] || '');

  const outfit = useMemo(() => {
    const out: Outfit = { ...avatar?.files, cap: '' };
    for (const p of worn) Object.assign(out, p.files);
    return out;
  }, [avatar?.files, worn]);

  // The chosen size next to the size that fits: that is how much cloth there is to spare.
  const rooms = useMemo(
    () =>
      KINDS.map(k => {
        const p = worn.find(x => x.kind === k);
        const product = p?.productId ? products.find(x => x.id === p.productId) : undefined;
        const fits = product && suggestSize(product, profile);
        const size = product && (picked[product.id] || fits);
        return { kind: k, value: product && size && fits ? roomChange(garmentFit(product, size, profile)?.areas ?? null, garmentFit(product, fits, profile)?.areas ?? null) : 0 };
      }),
    [worn, products, picked, profile]
  );

  // "On my photo" shows the piece clicked last, else what is worn.
  const onPhoto = shownPiece?.photo ? shownPiece : shown ? undefined : worn.find(p => p.photo);
  const pictures = usePictures([...(avatar?.hasPhoto ? ['photo.jpg'] : []), ...(onPhoto?.photo ? [onPhoto.photo] : []), ...pieces.filter(p => !p.store && p.photo).map(p => p.photo!)]);

  /** What is worn once this piece is put on: a dress takes the trousers' place, trousers take a dress off. */
  const dressed = (k: PieceKind, key: string) => {
    const now = { ...wearing!, [k]: key };
    if (whole(pieces.find(x => x.key === key))) now.bottom = '';
    if (k === 'bottom' && key && whole(pieces.find(x => x.key === wearing?.top))) now.top = '';
    return now;
  };
  const wear = (k: PieceKind, key: string) => {
    const p = pieces.find(x => x.key === key);
    setShown(key);
    if (p && p.state !== 'done') setView('photo'); // only on the photo so far
    if (wearing && (!p || p.state === 'done')) change({ wearing: dressed(k, key) });
  };
  const add = (what: { product: StoreProduct } | { file: File; kind: PieceKind | 'outfit' }) =>
    run('product' in what ? what.product.id : 'file', async () => {
      const r = await api.addAvatarPiece('product' in what ? { productId: what.product.id } : what);
      setShown(r.key);
      if (r.avatar.pieces.find(p => p.key === r.key)?.photo) setView('photo');
      return r;
    });

  // The piece asked for last is put on by itself as soon as it is ready, and shown on the photo before that.
  const before = useRef<Record<string, string>>({});
  useEffect(() => {
    for (const p of pieces) {
      const now = `${p.state} ${!!p.photo}`, was = before.current[p.key];
      before.current[p.key] = now;
      if (!was || was === now || p.key !== shown) continue;
      if (p.state === 'done' && wearing) {
        change({ wearing: dressed(p.kind, p.key) });
      } else if (p.photo) setView('photo');
    }
    // Only when the pieces change: `change` is made anew on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pieces]);

  // Came from a product page: put that product on, once.
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current || !wearProduct || !avatar || avatar.state === 'failed' || avatar.state === 'offline' || !products.length) return;
    asked.current = true;
    const other = shop.find(p => p.id === wearProduct && !suitsCut(avatar.cut, p.gender));
    if (other) return setNote(`${other.name} is cut for ${other.gender}, and your 3D body wears ${avatar.cut === 'women' ? 'women’s' : 'men’s'} clothes, so it can’t go on it.`);
    const product = products.find(p => p.id === wearProduct);
    const k = product && kindOfProduct(product);
    if (!product || !k) return;
    setKind(k);
    const piece = avatar.pieces.find(p => p.productId === product.id);
    if (piece?.state === 'done') wear(k, piece.key);
    else void add({ product });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [avatar, products, wearProduct]);

  // Came from Customize with a design of your own: show it, on the photo until its 3D is ready.
  const sent = useRef(false);
  useEffect(() => {
    const p = showPiece && !sent.current ? pieces.find(x => x.key === showPiece) : undefined;
    if (!p) return;
    sent.current = true;
    setKind(p.kind);
    if (p.state === 'done') wear(p.kind, p.key);
    else {
      setShown(p.key);
      if (p.photo) setView('photo');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pieces, showPiece]);

  if (avatar === undefined) return <div className={`${STAGE} grid place-items-center text-gray-500`}><Loader2 className="animate-spin" /></div>;
  if (!avatar || avatar.state === 'failed') {
    return (
      <AvatarStart
        say={avatar?.say || ''}
        replaces={false}
        hasPhoto={hasPhoto}
        profile={profile}
        busy={busy === 'make'}
        error={error}
        onNewPhoto={onNewPhoto}
        onMake={cut => run('make', () => api.createAvatar({ heightCm: profile.heightCm, weightKg: profile.weightKg, cut }))}
      />
    );
  }

  const cards = [...new Set([shownPiece, ...worn])].filter(p => p && (p === shownPiece || p.kind !== shownPiece?.kind)).map(p => ({ piece: p!, product: productOf(p) })).filter(c => c.product);

  return (
    <div className="grid gap-8 lg:grid-cols-2 lg:gap-10">
      <div className="lg:sticky lg:top-24 lg:self-start">
        <AvatarView
          avatar={avatar}
          outfit={outfit}
          rooms={rooms}
          picture={{ url: pictures[onPhoto?.photo || 'photo.jpg'] || pictures['photo.jpg'] || '', alt: onPhoto ? `${onPhoto.title} on your photo` : 'You, cut out of your photo' }}
          view={view}
          onView={setView}
          onChange={change}
          meanwhile="Pick pieces now to see them on your photo. You can close this page and come back."
          stage={stage}
        />
      </div>
      <div className="min-w-0 space-y-8">
        {error && <p role="alert" className="cf-error">{error}</p>}
        {note && <p role="alert" className="cf-error">{note}</p>}
        {cards.map(({ piece, product }) => (
          <BuyCard key={product!.id} product={product!} profile={profile} size={sizeOf(product!)} onSize={s => setPicked(o => ({ ...o, [product!.id]: s }))} in3d={piece.state === 'done'} />
        ))}
        {remove && (
          <div role="alertdialog" aria-label={`Remove ${remove.title}?`} className="cf-fade border border-gray-900 p-4">
            <p className="text-sm">Remove “{remove.title}”?</p>
            <div className="mt-3 flex gap-2">
              <button type="button" onClick={() => { const key = remove.key; setRemove(null); void run('remove', () => api.removeAvatarPiece(key)); }} className="cf-btn cf-btn-primary">Remove</button>
              <button type="button" onClick={() => setRemove(null)} className="cf-btn cf-btn-secondary">Keep it</button>
            </div>
          </div>
        )}
        <WhatToWear
          avatar={avatar}
          products={products}
          loading={loading}
          error={shopError}
          onRetry={retry}
          pictures={pictures}
          shown={shown}
          busy={busy}
          kind={kind}
          onKind={setKind}
          onWear={wear}
          onAdd={add}
          onRemove={key => setRemove(pieces.find(p => p.key === key) ?? null)}
          onNear={p => { if (p.state === 'done') for (const name of Object.values(p.files)) stage.current?.warm(name); }}
          profile={profile}
        />
      </div>
    </div>
  );
}
