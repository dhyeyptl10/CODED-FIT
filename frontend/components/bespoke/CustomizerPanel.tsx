'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Loader2, Ruler, ShoppingBag } from 'lucide-react';
import type { ButtonStyle, CollarStyle, CuffStyle } from '@coded-fit/shared';
import { api, errorMessage, type BodyProfile, type Fabric } from '@/services/api';
import { inr } from '@/lib/collections';
import { baseFor, COLLAR_PRICE, detailsFor, MONOGRAM_PRICE, offered, tailoringPrice } from '@/lib/tailoring';
import { useCatalog } from '@/lib/useCatalog';
import { useAuthStore } from '@/store/authStore';
import { useCartStore } from '@/store/cartStore';
import { useCustomizerStore, type Cut } from '@/store/customizerStore';

const COLOURS: [string, string][] = [
  ['Navy', '#1F2A44'], ['Black', '#17181B'], ['White', '#FFFFFF'], ['Cream', '#EFE7D6'],
  ['Charcoal', '#3A3D42'], ['Wine', '#6B2232'], ['Forest', '#244A33'], ['Sand', '#C9B58F']
];
const CUTS: { id: Cut; name: string; note: string }[] = [
  { id: 'slim', name: 'Slim', note: 'Close to the body' },
  { id: 'regular', name: 'Regular', note: 'Easy, classic room' },
  { id: 'relaxed', name: 'Relaxed', note: 'Loose and roomy' },
  { id: 'oversized', name: 'Oversized', note: 'Extra wide and long' }
];
const COLLARS: { id: CollarStyle; name: string; note: string }[] = [
  { id: 'spread', name: 'Spread', note: 'The everyday collar' },
  { id: 'cutaway', name: 'Cutaway', note: `Wide open points, +₹${COLLAR_PRICE}` },
  { id: 'band', name: 'Band', note: `Stands up, no points, +₹${COLLAR_PRICE}` },
  { id: 'cuban', name: 'Cuban', note: `Open neck, +₹${COLLAR_PRICE}` }
];
const CUFFS: { id: CuffStyle; name: string; note: string }[] = [
  { id: 'barrel', name: 'Single button', note: 'Square corner' },
  { id: 'rounded', name: 'Rounded', note: 'Soft corner' },
  { id: 'mitered', name: 'Angled', note: 'Cut corner' },
  { id: 'french', name: 'French', note: 'Folded back, for cufflinks' }
];
const BUTTONS: { id: ButtonStyle; name: string; note: string }[] = [
  { id: 'matte-obsidian', name: 'Matte black', note: 'Plain and dark' },
  { id: 'mother-of-pearl', name: 'Mother of pearl', note: 'Light, with a shine' },
  { id: 'horn', name: 'Horn', note: 'Warm brown' },
  { id: 'antique-brass', name: 'Antique brass', note: 'Metal' }
];

/** `profile` is undefined while it loads and null when there is none. */
export function CustomizerPanel({ profile }: { profile: BodyProfile | null | undefined }) {
  const design = useCustomizerStore();
  const { change } = design;
  const { isAuthenticated, openLoginModal } = useAuthStore();
  const { products, loading, error: shopError, retry } = useCatalog({ customizable: 'true' });
  const [fabrics, setFabrics] = useState<Fabric[]>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; error: boolean } | null>(null);

  useEffect(() => { api.getFabrics().then(r => setFabrics(r.fabrics.filter(f => f.inStock))).catch(e => setNote({ text: errorMessage(e), error: true })); }, []);

  const garments = offered(products);
  const product = baseFor(design.garmentType, products);
  // A garment the store doesn't make (any more) gives way to the first one it does.
  useEffect(() => { if (garments.length && !product) change({ garmentType: garments[0].id }); }, [garments, product, change]);
  useEffect(() => { if (fabrics.length && !fabrics.some(f => f.fabricId === design.fabricId)) change({ fabricId: fabrics[0].fabricId }); }, [fabrics, design.fabricId, change]);

  if (loading) return <p role="status" className="text-gray-500">Loading garments…</p>;
  if (shopError) return <p role="alert" className="cf-error">{shopError} <button type="button" className="underline" onClick={retry}>Try again</button></p>;
  if (!product) return <p className="text-[15px] text-gray-600">Made to measure is closed at the moment. You can still <Link href="/studio" className="cf-link">print your own piece</Link>.</p>;

  const details = detailsFor(design.garmentType);
  const fabric = fabrics.find(f => f.fabricId === design.fabricId);
  const label = garments.find(g => g.id === design.garmentType)?.label ?? product.name;
  const total = tailoringPrice({ garment: design.garmentType, base: product.price, fabric: fabric?.priceAdd ?? 0, collar: design.collar, monogram: design.monogram });
  // The block we start cutting from; the measurements do the rest.
  const size = [profile?.recommendedSize, 'M', product.sizes[0]].find(s => s && product.sizes.includes(s)) ?? '';

  const addToBag = async () => {
    setBusy(true);
    setNote(null);
    try {
      const { outfit } = await api.saveDesign({
        source: 'tailoring', productId: product.id, size, garmentType: design.garmentType, fabricId: design.fabricId,
        colorName: design.colorName, colorHex: design.colorHex, fit: design.fit,
        collar: details.includes('collar') ? design.collar : 'spread', cuff: details.includes('cuff') ? design.cuff : 'barrel',
        button: details.includes('button') ? design.button : 'standard', pocket: 'none',
        monogram: design.monogram.trim(), title: `Made to measure ${label.toLowerCase()}, ${design.colorName.toLowerCase()}`
      });
      await useCartStore.getState().addCustom({ productId: product.id, size, color: design.colorName, qty: 1, outfitId: outfit._id });
      setNote({ text: `In your bag at ${inr(outfit.estimatedPrice)}.`, error: false });
    } catch (e) {
      setNote({ text: errorMessage(e), error: true });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-9">
      <Part title="Garment">
        <Choices label="Garment" value={design.garmentType} onPick={id => change({ garmentType: id })} options={garments.map(g => ({ id: g.id, name: g.label, note: `From ${inr(baseFor(g.id, products)!.price)}` }))} />
      </Part>

      <Part title="Cloth">
        <div role="radiogroup" aria-label="Cloth" className="divide-y divide-gray-200 border border-gray-200">
          {fabrics.map(f => (
            <button key={f.fabricId} type="button" role="radio" aria-checked={f.fabricId === design.fabricId} onClick={() => change({ fabricId: f.fabricId })} className={`flex w-full items-center gap-4 px-4 py-3 text-left ${f.fabricId === design.fabricId ? 'bg-gray-100 shadow-[inset_3px_0_0_#e5192b]' : 'hover:bg-gray-50'}`}>
              <span className="h-8 w-8 shrink-0 rounded-full border border-gray-300" style={{ background: f.previewColor }} />
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold">{f.name}</span>
                <span className="block text-[13px] text-gray-500">{[f.composition, f.gsm].filter(Boolean).join(' · ')}</span>
              </span>
              <span className="shrink-0 text-sm tabular-nums">{f.priceAdd ? `+${inr(f.priceAdd)}` : 'Included'}</span>
            </button>
          ))}
        </div>
      </Part>

      <Part title="Colour" value={design.colorName}>
        <div role="radiogroup" aria-label="Colour" className="flex flex-wrap gap-3">
          {COLOURS.map(([name, hex]) => (
            <button key={hex} type="button" role="radio" aria-checked={design.colorHex === hex} aria-label={name} title={name} onClick={() => change({ colorHex: hex, colorName: name })} className={`h-10 w-10 rounded-full border border-gray-300 ${design.colorHex === hex ? 'outline outline-2 outline-offset-[3px] outline-gray-900' : 'hover:border-gray-900'}`} style={{ background: hex }} />
          ))}
        </div>
      </Part>

      <Part title="Cut">
        <Choices label="Cut" value={design.fit} onPick={id => change({ fit: id })} options={CUTS} />
      </Part>

      {details.includes('collar') && <Part title="Collar"><Choices label="Collar" value={design.collar} onPick={id => change({ collar: id })} options={COLLARS} /></Part>}
      {details.includes('cuff') && <Part title="Cuffs"><Choices label="Cuffs" value={design.cuff} onPick={id => change({ cuff: id })} options={CUFFS} /></Part>}
      {details.includes('button') && <Part title="Buttons"><Choices label="Buttons" value={design.button} onPick={id => change({ button: id })} options={BUTTONS} /></Part>}

      {design.garmentType !== 'pants' && (
        <Part title="Initials on the chest">
          <input value={design.monogram} maxLength={4} onChange={e => change({ monogram: e.target.value.toUpperCase().replace(/[^A-Z0-9 .&]/g, '') })} placeholder="None" aria-label="Initials on the chest, up to 4 letters" className="cf-input !w-40 uppercase" />
          <p className="mt-2 text-[13px] text-gray-500">Up to 4 letters, +{inr(MONOGRAM_PRICE)}. Leave it empty for none.</p>
        </Part>
      )}

      <section aria-label="Your order" className="border border-gray-900 p-5">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="text-lg font-semibold leading-tight">{label} in {design.colorName.toLowerCase()}</h2>
          <p className="text-2xl font-semibold tabular-nums">{inr(total)}</p>
        </div>
        <p className="mt-1 text-[13px] text-gray-600">{[fabric?.name, `${design.fit} cut`].filter(Boolean).join(', ')}</p>

        {profile && (
          <p className="mt-4 flex gap-2 border-t border-gray-200 pt-4 text-[13px] text-gray-700">
            <Ruler size={16} className="mt-0.5 shrink-0" />
            <span>Cut to your fit: chest {profile.chestIn} in, waist {profile.waistIn} in, hips {profile.hipIn} in, height {profile.heightCm} cm. <Link href="/fit?tab=measure" className="cf-link">Change</Link></span>
          </p>
        )}

        {!isAuthenticated ? (
          <button type="button" className="cf-btn cf-btn-primary mt-4 w-full" onClick={() => openLoginModal('signin')}>Sign in to order</button>
        ) : profile === null ? (
          <Link href="/fit?tab=measure" className="cf-btn cf-btn-primary mt-4 w-full"><Ruler size={16} /> Add your measurements first</Link>
        ) : (
          <button type="button" className="cf-btn cf-btn-primary mt-4 w-full" disabled={busy || !profile || !fabric} onClick={addToBag}>
            {busy ? <Loader2 size={16} className="animate-spin" /> : <ShoppingBag size={16} />} Add to bag
          </button>
        )}
        <p role="status" className={`text-[13px] ${note ? 'mt-3' : ''} ${note?.error ? 'text-[#c4001f]' : 'text-emerald-700'}`}>{note?.text}</p>
        <p className="mt-3 text-[13px] text-gray-500">Made for you after you order, so it can’t be returned.</p>
      </section>
    </div>
  );
}

function Part({ title, value, children }: { title: string; value?: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mb-3 text-[15px] font-semibold">{title}{value && <span className="ml-2 font-normal text-gray-500">{value}</span>}</h2>
      {children}
    </section>
  );
}

function Choices<T extends string>({ label, value, options, onPick }: { label: string; value: T; options: { id: T; name: string; note: string }[]; onPick: (id: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {options.map(o => (
        <button key={o.id} type="button" role="radio" aria-checked={value === o.id} onClick={() => onPick(o.id)} className={`border px-3 py-3 text-left ${value === o.id ? 'border-gray-900 bg-gray-900 text-surface' : 'border-gray-300 hover:border-gray-900'}`}>
          <span className="block text-sm font-semibold">{o.name}</span>
          <span className={`mt-0.5 block text-[12px] ${value === o.id ? 'text-gray-300' : 'text-gray-500'}`}>{o.note}</span>
        </button>
      ))}
    </div>
  );
}
