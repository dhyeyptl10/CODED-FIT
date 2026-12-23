'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Box, Download, ImagePlus, Loader2, RotateCcw, Ruler, ShoppingBag, Sparkles, Trash2, Type } from 'lucide-react';
import { api, errorMessage, type BodyProfile, type Fabric } from '@/services/api';
import { inr } from '@/lib/collections';
import { drawingUrl, photograph, pictureFile, readPicture, smallPicture } from '@/lib/designer/picture';
import {
  FINISHING, OPTIONS, PART_NAMES, PATTERNS, PICKS, PRICES, STARTS, advice, applyTip, choices, finishWords, fitting, fromPick, inWords, makingPrice, printedSides, reopen, startFrom, wornOn,
  type GarmentDesign, type Layer, type Look, type Parts, type Side
} from '@/lib/designer/parts';
import { BUTTON_COLOURS, ZIP_COLOURS } from '@/lib/designer/draw';
import { useCatalog } from '@/lib/useCatalog';
import { useAuthStore } from '@/store/authStore';
import { useCartStore } from '@/store/cartStore';
import { DesignPreview } from './DesignPreview';

const DRAFT = 'coded-fit-design-draft-v1';
const COLOURS: [string, string][] = [
  ['Cream', '#F2EFE8'], ['White', '#FFFFFF'], ['Sand', '#C9B58F'], ['Mustard', '#D8A93A'], ['Rust', '#A4502F'], ['Red', '#C4001F'], ['Wine', '#6B2232'], ['Blush', '#D98E8E'],
  ['Lilac', '#B3A3CC'], ['Sky', '#BFD0E3'], ['Cobalt', '#2A4B9B'], ['Navy', '#1F2A44'], ['Teal', '#1E5B57'], ['Forest', '#244A33'], ['Sage', '#8C9A7B'], ['Olive', '#5B5B36'],
  ['Brown', '#5A3E2B'], ['Grey', '#A3A6AB'], ['Charcoal', '#3A3D42'], ['Black', '#17181B']
];
// From the first choice to the last button: every step is the customer's.
const TABS = [['garment', 'Garment'], ['fabric', 'Fabric'], ['shape', 'Shape'], ['colour', 'Colour'], ['finish', 'Finishing'], ['print', 'Print'], ['size', 'Size']] as const;
type Tab = (typeof TABS)[number][0];
const FONT_NAMES: [Layer['font'], string][] = [['sans-serif', 'Plain'], ['serif', 'Classic'], ['monospace', 'Typewriter']];

// Men's clothes keep to men's shapes: these choices are offered on women's pieces only.
const NOT_FOR_MEN: Partial<Record<Parts['kind'], Partial<Record<keyof Parts, string[]>>>> = {
  top: { body: ['flared'], length: ['crop'], neck: ['square', 'boat'], sleeve: ['cap'], sleeveShape: ['puff', 'bell'] },
  trousers: { body: ['flared'] }
};
const offered = (p: Parts, part: keyof Parts) => choices(p, part).filter(o => p.cut === 'women' || !NOT_FOR_MEN[p.kind]?.[part]?.includes(o.id));
const forMen = (d: GarmentDesign | null) => (d && (d.parts.cut === 'women' || STARTS.some(s => s.cuts.includes('men') && startFrom(s.id, 'men').parts.kind === d.parts.kind)) ? d : null);

const colourName = (hex: string) => COLOURS.find(([, h]) => h.toLowerCase() === hex.toLowerCase())?.[0] ?? 'Own colour';
const newId = () => Math.random().toString(36).slice(2, 10);
const first = () => startFrom('tshirt', 'men');

/** Design from scratch: put a garment together part by part, colour it, print on it, see it on your 3D body and order it. */
export default function DesignStudio() {
  const router = useRouter();
  const { isAuthenticated, ready, openLoginModal } = useAuthStore();
  const { products, loading, error: shopError, retry } = useCatalog({ customizable: 'true' });
  const [design, setDesign] = useState<GarmentDesign>(first);
  const [past, setPast] = useState<GarmentDesign[]>([]);
  const [side, setSide] = useState<Side>('front');
  const [tab, setTab] = useState<Tab>('garment');
  const [part, setPart] = useState<keyof Parts>('neck');
  const [selected, setSelected] = useState('');
  const [fabrics, setFabrics] = useState<Fabric[]>([]);
  const [fabricId, setFabricId] = useState('');
  const [size, setSize] = useState('');
  const [profile, setProfile] = useState<BodyProfile | null | undefined>(undefined);
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState<{ text: string; error: boolean; link?: { href: string; label: string } } | null>(null);
  const art = useRef<HTMLInputElement>(null);

  const { parts, look, layers } = design;
  const base = products.find(p => p.studioType === PRICES.base[parts.kind]);
  const fabric = fabrics.find(f => f.fabricId === fabricId);
  const making = makingPrice(design);
  const total = (base?.price ?? 0) + (fabric?.priceAdd ?? 0) + making;
  const layer = layers.find(l => l.id === selected);
  const measured = profile && ['chestIn', 'waistIn', 'hipIn'].every(k => profile[k as 'chestIn'] > 0);
  const wholeSize = size && base?.sizes.includes(size) ? size : [profile?.recommendedSize, 'M', base?.sizes[0]].find(s => s && base?.sizes.includes(s)) ?? '';
  const fail = (e: unknown) => setNote({ text: errorMessage(e), error: true });

  // What was being designed here last time is still here.
  const opened = useRef(false);
  useEffect(() => {
    try {
      const kept = forMen(reopen(JSON.parse(localStorage.getItem(DRAFT) || 'null')));
      if (kept) setDesign(kept);
    } catch { /* a draft that can't be read is no draft */ }
    opened.current = true;
  }, []);
  useEffect(() => {
    if (!opened.current) return;
    const t = setTimeout(() => {
      try { localStorage.setItem(DRAFT, JSON.stringify(design)); } catch { /* device storage is full: the design stays open, only the draft is not kept */ }
    }, 500);
    return () => clearTimeout(t);
  }, [design]);

  useEffect(() => {
    api.getFabrics().then(r => { const here = r.fabrics.filter(f => f.inStock); setFabrics(here); setFabricId(id => id || here[0]?.fabricId || ''); }).catch(fail);
  }, []);
  useEffect(() => {
    if (!ready) return;
    if (!isAuthenticated) return setProfile(null);
    let active = true;
    api.getBodyProfile().then(r => active && setProfile(r.fitProfile)).catch(() => active && setProfile(null));
    return () => { active = false; };
  }, [ready, isAuthenticated]);

  const change = (next: GarmentDesign) => { setPast(p => [...p.slice(-29), design]); setDesign(next); setNote(null); };
  const setPartTo = (key: keyof Parts, id: string) => change({ ...design, parts: fitting({ ...parts, [key]: id }) });
  const setLook = (more: Partial<Look>) => change({ ...design, look: { ...look, ...more } });
  const setLayer = (more: Partial<Layer>) => change({ ...design, layers: layers.map(l => (l.id === selected ? { ...l, ...more } : l)) });
  const undo = () => { const last = past[past.length - 1]; if (last) { setDesign(last); setPast(p => p.slice(0, -1)); } };
  const pick = (id: string) => { const fresh = fromPick(id); change({ ...fresh, layers: layers.length ? layers : [], notes: design.notes }); setPart(fresh.parts.kind === 'top' || fresh.parts.kind === 'dress' ? 'neck' : 'body'); };
  const begin = (id: string, cut: Parts['cut']) => { const fresh = startFrom(id, cut); change({ ...fresh, layers: layers.length ? layers : [], notes: design.notes }); setPart(fresh.parts.kind === 'top' || fresh.parts.kind === 'dress' ? 'neck' : 'body'); };

  const shapeParts = (Object.keys(OPTIONS[parts.kind]) as (keyof Parts)[]).filter(k => !FINISHING.includes(k) && offered(parts, k).length > 1);
  const finishParts = FINISHING.filter(k => offered(parts, k).length > 1);
  const tips = advice(design, profile);
  const open = shapeParts.includes(part) ? part : shapeParts[0];

  const addLayer = (l: Pick<Layer, 'kind' | 'text'> & { image?: string }) => {
    if (layers.length >= 8) return setNote({ text: 'Use up to 8 words and pictures.', error: true });
    const id = newId(), dark = parseInt(look.main.slice(1, 3), 16) * 0.3 + parseInt(look.main.slice(3, 5), 16) * 0.59 + parseInt(look.main.slice(5, 7), 16) * 0.11 < 110;
    change({ ...design, layers: [...layers, { id, side, color: dark ? '#FFFFFF' : '#17181B', font: 'sans-serif', x: 50, y: 22, scale: l.kind === 'text' ? 70 : 55, rotation: 0, ...l }] });
    setSelected(id);
  };
  const take = async (file: File | undefined, use: (data: string) => void, longest: number) => {
    if (!file) return;
    setBusy('picture');
    try { use(await readPicture(file, longest)); } catch (e) { fail(e); } finally { setBusy(''); }
  };

  const order = async () => {
    if (!base || !fabric) return;
    setBusy('bag');
    setNote(null);
    try {
      const { outfit } = await api.saveDesign({ source: 'design', title: design.name, ...design, fabricId: fabric.fabricId, size: wholeSize, colorName: colourName(look.main), picture: await smallPicture(design) });
      await useCartStore.getState().addCustom({ productId: base.id, size: wholeSize, color: colourName(look.main), qty: 1, outfitId: outfit._id });
      setNote({ text: `In your bag at ${inr(outfit.estimatedPrice)}.`, error: false });
    } catch (e) { fail(e); } finally { setBusy(''); }
  };
  const tryOn = async () => {
    if (!isAuthenticated) return openLoginModal('signin');
    setBusy('try');
    setNote(null);
    try {
      const { avatar } = await api.getAvatar();
      if (!avatar) return setNote({ text: 'Make your 3D body from a photo first, then every design can go on it.', error: false, link: { href: '/fit', label: 'Go to My fit' } });
      // Women's clothes never go on a man's body, nor men's on a woman's.
      if ((avatar.cut ?? 'men') !== parts.cut) return setNote({ text: `This is cut for ${parts.cut}, and your 3D body wears ${avatar.cut === 'women' ? 'women’s' : 'men’s'} clothes. Start a ${avatar.cut === 'women' ? 'women’s' : 'men’s'} garment to see it on you.`, error: true });
      const { key } = await api.addAvatarPiece({ file: await pictureFile(design, 'design.png'), kind: wornOn(parts.kind), title: design.name, cut: parts.cut });
      router.push(`/fit?piece=${key}`);
    } catch (e) { fail(e); } finally { setBusy(''); }
  };
  const save = async () => {
    const c = await photograph(design, { side }).catch(() => null);
    if (!c) return setNote({ text: 'The picture could not be made. Please try again.', error: true });
    const a = document.createElement('a');
    a.href = c.toDataURL('image/png');
    a.download = `${design.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${side}.png`;
    a.click();
  };

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-10">
      <div className="space-y-3 lg:sticky lg:top-24 lg:self-start">
        <DesignPreview design={design} side={side} selected={selected} onSelect={id => { setSelected(id); if (id) setTab('print'); }} onMove={(id, x, y) => setDesign(d => ({ ...d, layers: d.layers.map(l => (l.id === id ? { ...l, x, y } : l)) }))} />
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="flex border border-gray-900" role="group" aria-label="Side">
            {(['front', 'back'] as const).map(s => (
              <button key={s} type="button" aria-pressed={side === s} onClick={() => { setSide(s); setSelected(''); }} className={`px-5 py-2.5 text-sm font-semibold capitalize ${side === s ? 'bg-gray-900 text-surface' : 'bg-surface hover:bg-gray-50'}`}>{s}</button>
            ))}
          </div>
          <div className="flex items-center gap-5">
            <button type="button" onClick={undo} disabled={!past.length} className="flex items-center gap-1.5 text-sm font-semibold hover:text-[#e5192b] disabled:text-gray-400"><RotateCcw size={15} /> Undo</button>
            <button type="button" onClick={save} className="flex items-center gap-1.5 text-sm font-semibold hover:text-[#e5192b]"><Download size={15} /> Save picture</button>
          </div>
        </div>
        {isAuthenticated && <Saved onOpen={d => { change(d); setSelected(''); }} />}
      </div>

      <div className="min-w-0">
        <div role="tablist" aria-label="Steps" className="flex gap-5 overflow-x-auto overflow-y-hidden border-b border-gray-200 [scrollbar-width:none]">
          {TABS.map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => { setTab(id); if (id !== 'print') setSelected(''); }} className={`shrink-0 border-b-2 pb-3 text-[15px] font-semibold ${tab === id ? 'border-[#e5192b] text-gray-900' : 'border-transparent text-gray-500 hover:text-gray-900'}`}>{label}</button>
          ))}
        </div>

        <div role="tabpanel" aria-label={TABS.find(t => t[0] === tab)![1]} className="space-y-8 py-6">
          {tab === 'garment' && <Garments key={design.parts.cut} design={design} onPick={begin} onPickDesign={pick} />}

          {tab === 'fabric' && (
            <Row title="Fabric" value={fabric ? `${fabric.name}${fabric.priceAdd ? `, +${inr(fabric.priceAdd)}` : ''}` : undefined}>
              <p className="-mt-1 mb-4 text-[13px] text-gray-600">Your garment is cut from the cloth you choose, in the colour you choose next.</p>
              <div role="radiogroup" aria-label="Fabric" className="grid gap-3 sm:grid-cols-2">
                {fabrics.map(f => (
                  <button key={f.fabricId} type="button" role="radio" aria-checked={f.fabricId === fabricId} onClick={() => setFabricId(f.fabricId)} className={`flex items-start gap-3 border p-3.5 text-left ${f.fabricId === fabricId ? 'border-gray-900 shadow-[inset_0_0_0_1px_#111]' : 'border-gray-200 hover:border-gray-500'}`}>
                    <span aria-hidden className="mt-0.5 h-10 w-10 shrink-0 rounded-full border border-gray-300" style={{ background: f.previewColor || '#eee' }} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] font-semibold leading-tight">{f.name}</span>
                      <span className="mt-0.5 block text-[13px] text-gray-500">{[f.composition, f.gsm, f.origin].filter(Boolean).join(' · ')}</span>
                      <span className="mt-1 block text-[13px] font-semibold tabular-nums">{f.priceAdd ? `+${inr(f.priceAdd)}` : 'Included'}</span>
                    </span>
                  </button>
                ))}
              </div>
              {!fabrics.length && <p className="text-[13px] text-gray-500">Loading the cloth…</p>}
            </Row>
          )}

          {tab === 'finish' && (
            <div className="space-y-8">
              <p className="text-[15px] text-gray-600">The last details: what the buttons, zip and cords are made of, and the thread it is sewn with.</p>
              {finishParts.map(k => (
                <Row key={k} title={PART_NAMES[k]} value={offered(parts, k).find(o => o.id === parts[k])?.name}>
                  <div role="radiogroup" aria-label={PART_NAMES[k]} className="flex flex-wrap gap-2">
                    {offered(parts, k).map(o => {
                      const dot = k === 'button' ? BUTTON_COLOURS[o.id] ?? look.detail : k === 'zipper' ? ZIP_COLOURS[o.id] ?? look.detail : k === 'cord' && o.id !== 'none' ? look.detail : k === 'stitch' && o.id === 'contrast' ? look.detail : '';
                      return (
                        <button key={o.id} type="button" role="radio" aria-checked={parts[k] === o.id} onClick={() => setPartTo(k, o.id)} className={`flex items-center gap-2 border px-3.5 py-2 text-sm ${parts[k] === o.id ? 'border-gray-900 bg-gray-900 text-surface' : 'border-gray-300 hover:border-gray-900'}`}>
                          {dot && <span aria-hidden className="h-4 w-4 rounded-full border border-black/20" style={{ background: dot }} />}
                          {o.name}{priceOf(k, o.id) && <span className={parts[k] === o.id ? 'text-gray-300' : 'text-gray-500'}>{priceOf(k, o.id)}</span>}
                        </button>
                      );
                    })}
                  </div>
                </Row>
              ))}
              {(finishParts.some(k => k !== 'stitch') || parts.stitch === 'contrast') && (
                <Swatches title={parts.stitch === 'contrast' ? 'Colour of the cords, thread and matching buttons' : 'Colour of the cords and matching buttons'} value={look.detail} onPick={detail => setLook({ detail })} />
              )}
            </div>
          )}

          {tab === 'shape' && (
            <div>
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Part of the garment">
                {shapeParts.map(k => (
                  <button key={k} type="button" role="radio" aria-checked={open === k} onClick={() => setPart(k)} className={`border px-3.5 py-2 text-left text-sm ${open === k ? 'border-gray-900 bg-gray-900 text-surface' : 'border-gray-300 hover:border-gray-900'}`}>
                    <span className="font-semibold">{PART_NAMES[k]}</span> <span className={open === k ? 'text-gray-300' : 'text-gray-500'}>{offered(parts, k).find(o => o.id === parts[k])?.name.toLowerCase()}</span>
                  </button>
                ))}
              </div>
              <Drawings label={PART_NAMES[open]} value={parts[open]} options={offered(parts, open).map(o => ({ ...o, extra: priceOf(open, o.id), design: { ...design, parts: fitting({ ...parts, [open]: o.id }), layers: [] } }))} onPick={id => setPartTo(open, id)} closer={open === 'neck'} />
            </div>
          )}

          {tab === 'colour' && <Colours parts={parts} look={look} design={design} busy={busy === 'picture'} onLook={setLook} onTile={f => take(f, tile => setLook({ tile, pattern: 'own' }), 480)} />}

          {tab === 'print' && (
            <div className="space-y-6">
              <p className="text-[15px] text-gray-600">You are on the <b className="text-gray-900">{side}</b>. {inr(PRICES.printedSide)} for each printed side. Drag a word or picture on the garment to move it.</p>
              <div className="flex flex-wrap gap-3">
                <button type="button" onClick={() => addLayer({ kind: 'text', text: 'YOUR WORDS' })} className="cf-btn cf-btn-secondary"><Type size={16} /> Add words</button>
                <button type="button" onClick={() => art.current?.click()} disabled={!!busy} className="cf-btn cf-btn-secondary">{busy === 'picture' ? <Loader2 size={16} className="animate-spin" /> : <ImagePlus size={16} />} Add a picture</button>
                <input ref={art} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" aria-label="Picture to print" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; void take(f, image => addLayer({ kind: 'image', text: f!.name.slice(0, 40), image }), 900); }} />
              </div>
              {!!layers.length && (
                <ul className="divide-y divide-gray-200 border-y border-gray-200">
                  {layers.map(l => (
                    <li key={l.id} className={`flex items-center gap-3 ${l.id === selected ? 'bg-gray-100' : ''}`}>
                      <button type="button" aria-pressed={l.id === selected} onClick={() => { setSelected(l.id); setSide(l.side); }} className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2.5 text-left">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        {l.kind === 'image' ? <img src={l.image} alt="" className="h-8 w-8 object-contain" /> : <span className="grid h-8 w-8 place-items-center border border-gray-300 bg-surface font-bold">T</span>}
                        <span className="min-w-0 flex-1 truncate text-[15px]">{l.text || 'Picture'}</span>
                        <span className="text-[13px] text-gray-500">{l.side}</span>
                      </button>
                      <button type="button" aria-label={`Remove ${l.text || 'picture'}`} onClick={() => { change({ ...design, layers: layers.filter(x => x.id !== l.id) }); setSelected(''); }} className="p-3 text-gray-500 hover:text-[#e5192b]"><Trash2 size={16} /></button>
                    </li>
                  ))}
                </ul>
              )}
              {layer && (
                <div className="space-y-5">
                  {layer.kind === 'text' && (
                    <>
                      <label className="block text-[15px] font-semibold">Words<input value={layer.text} maxLength={40} onChange={e => setLayer({ text: e.target.value })} className="cf-input mt-2 font-normal" /></label>
                      <Row title="Lettering">
                        <div className="flex flex-wrap gap-2">
                          {FONT_NAMES.map(([id, name]) => <button key={id} type="button" aria-pressed={layer.font === id} onClick={() => setLayer({ font: id })} style={{ fontFamily: id }} className={`border px-4 py-2 text-[15px] ${layer.font === id ? 'border-gray-900 bg-gray-900 text-surface' : 'border-gray-300 hover:border-gray-900'}`}>{name}</button>)}
                        </div>
                      </Row>
                      <Swatches title="Colour of the words" value={layer.color} onPick={color => setLayer({ color })} />
                    </>
                  )}
                  <Slider label="Size" value={layer.scale} min={10} max={100} onChange={scale => setLayer({ scale })} />
                  <Slider label="Turn" value={layer.rotation} min={-180} max={180} onChange={rotation => setLayer({ rotation })} />
                  <Slider label="Left to right" value={layer.x} min={0} max={100} onChange={x => setLayer({ x })} />
                  <Slider label="Up and down" value={layer.y} min={0} max={100} onChange={y => setLayer({ y })} />
                </div>
              )}
            </div>
          )}

          {tab === 'size' && (
            <>
              <Row title="Size" value={measured ? 'where we start cutting; your measurements do the rest' : undefined}>
                <div role="radiogroup" aria-label="Size" className="flex flex-wrap gap-2">
                  {(base?.sizes ?? []).map(s => <button key={s} type="button" role="radio" aria-checked={s === wholeSize} onClick={() => setSize(s)} className={`min-w-12 border px-3 py-2.5 text-sm font-semibold ${s === wholeSize ? 'border-gray-900 bg-gray-900 text-surface' : 'border-gray-300 hover:border-gray-900'}`}>{s}</button>)}
                </div>
                <p className="mt-3 flex gap-2 text-[13px] text-gray-600">
                  <Ruler size={16} className="mt-0.5 shrink-0" />
                  {measured ? <span>Cut to your fit: chest {profile!.chestIn} in, waist {profile!.waistIn} in, hips {profile!.hipIn} in. <Link href="/fit?tab=measure" className="cf-link">Change</Link></span> : <span>Sewn to our size chart. <Link href="/fit?tab=measure" className="cf-link">Add your measurements</Link> and we cut it to your body.</span>}
                </p>
              </Row>
              <label className="block text-[15px] font-semibold">
                Anything else we should know?
                <textarea value={design.notes} maxLength={500} rows={3} onChange={e => setDesign(d => ({ ...d, notes: e.target.value }))} placeholder="For example: sleeves 2 cm longer, lining inside" className="cf-input mt-2 font-normal" />
              </label>
            </>
          )}
        </div>

        <section aria-label="Our designer suggests" className="mb-6 border border-gray-200 bg-[#f7f7f8] p-5">
          <h2 className="flex items-center gap-2 text-[15px] font-semibold"><Sparkles size={16} className="text-[#e5192b]" /> Our designer suggests</h2>
          {tips.length ? (
            <ul className="mt-3 space-y-3">
              {tips.map(t => (
                <li key={t.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                  <p className="min-w-0 flex-1 text-[14px] leading-snug text-gray-700">{t.body && <span className="mr-1.5 bg-gray-900 px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-surface">For you</span>}{t.text}</p>
                  <button type="button" onClick={() => change(applyTip(design, t))} className="shrink-0 border border-gray-900 bg-surface px-3 py-1.5 text-[13px] font-semibold hover:bg-gray-900 hover:text-surface">{t.label}</button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-[14px] text-gray-600">This one looks right to us. Change anything you like.</p>
          )}
          {!profile?.heightCm && <p className="mt-3 text-[13px] text-gray-500">{isAuthenticated ? <><Link href="/fit?tab=measure" className="cf-link">Add your height and weight</Link> for advice on your own body.</> : 'Sign in and add your height and weight for advice on your own body.'}</p>}
        </section>

        <section aria-label="Your order" className="border border-gray-900 p-5">
          <div className="flex items-start justify-between gap-4">
            <label className="min-w-0 flex-1">
              <span className="sr-only">Name of your design</span>
              <input value={design.name} maxLength={60} onChange={e => setDesign(d => ({ ...d, name: e.target.value }))} onBlur={() => { if (!design.name.trim()) setDesign(d => ({ ...d, name: 'My design' })); }} className="w-full border-b border-transparent bg-transparent pb-0.5 text-lg font-semibold leading-tight hover:border-gray-400 focus:border-gray-900 focus:outline-none" />
            </label>
            <p className="text-2xl font-semibold tabular-nums">{base && fabric ? inr(total) : '…'}</p>
          </div>
          <p className="mt-1 text-[13px] text-gray-600">{inWords(parts)}{finishWords(parts) ? `, ${finishWords(parts)}` : ''}. {fabric ? `${fabric.name}, ` : ''}{colourName(look.main)}{look.pattern !== 'plain' ? `, ${PATTERNS.find(p => p.id === look.pattern)!.name.toLowerCase()}` : ''}{wholeSize ? `, size ${wholeSize}` : ''}.</p>
          {base && fabric && (
            <details className="mt-3 text-[13px] text-gray-600">
              <summary className="cursor-pointer font-semibold text-gray-900">What the price is made of</summary>
              <dl className="mt-2 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 tabular-nums">
                <dt>Plain garment</dt><dd>{inr(base.price)}</dd>
                <dt>{fabric.name}</dt><dd>{fabric.priceAdd ? inr(fabric.priceAdd) : 'Included'}</dd>
                <dt>Cutting, sewing and finishing</dt><dd>{inr(making - printedSides(layers) * PRICES.printedSide)}</dd>
                {printedSides(layers) > 0 && <><dt>Print, {printedSides(layers) === 2 ? 'both sides' : 'one side'}</dt><dd>{inr(printedSides(layers) * PRICES.printedSide)}</dd></>}
              </dl>
            </details>
          )}
          {shopError && <p role="alert" className="cf-error mt-4">{shopError} <button type="button" className="cf-link" onClick={retry}>Try again</button></p>}
          {!loading && !shopError && !base && <p className="cf-note mt-4">We can’t sew this kind of garment right now. Choose another one to start from.</p>}

          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            {isAuthenticated ? (
              <button type="button" onClick={order} disabled={!!busy || !base || !fabric || !wholeSize} className="cf-btn cf-btn-primary">{busy === 'bag' ? <Loader2 size={16} className="animate-spin" /> : <ShoppingBag size={16} />} Add to bag</button>
            ) : (
              <button type="button" onClick={() => openLoginModal('signin')} className="cf-btn cf-btn-primary">Sign in to order</button>
            )}
            <button type="button" onClick={tryOn} disabled={!!busy} className="cf-btn cf-btn-secondary">{busy === 'try' ? <Loader2 size={16} className="animate-spin" /> : <Box size={16} />} See it on me</button>
          </div>
          <p role="status" className={`text-[13px] ${note ? 'mt-3' : ''} ${note?.error ? 'text-[#c4001f]' : 'text-emerald-700'}`}>{note?.text} {note?.link && <Link href={note.link.href} className="cf-link">{note.link.label}</Link>}</p>
          <p className="mt-3 text-[13px] text-gray-500">Made for you after you order, so it can’t be returned.</p>
        </section>
      </div>
    </div>
  );
}

/** What a choice adds to the price, on its own. */
function priceOf(part: keyof Parts, id: string): string {
  const list = (PRICES as unknown as Record<string, Record<string, number>>)[part];
  const add = list?.[id] ?? 0;
  return add ? `+${inr(add)}` : '';
}

function Garments({ design, onPick, onPickDesign }: { design: GarmentDesign; onPick: (id: string, cut: Parts['cut']) => void; onPickDesign: (id: string) => void }) {
  const [cut, setCut] = useState(design.parts.cut);
  const list = useMemo(() => STARTS.filter(s => s.cuts.includes(cut)).map(s => ({ id: s.id, name: s.name, design: startFrom(s.id, cut) })), [cut]);
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[15px] font-semibold">What are we making?</h2>
        <div className="flex border border-gray-900" role="group" aria-label="Cut for">
          {(['men', 'women'] as const).map(c => <button key={c} type="button" aria-pressed={cut === c} onClick={() => setCut(c)} className={`px-4 py-2 text-sm font-semibold capitalize ${cut === c ? 'bg-gray-900 text-surface' : 'bg-surface hover:bg-gray-50'}`}>{c}</button>)}
        </div>
      </div>
      <p className="mt-1 text-[13px] text-gray-600">Pick the one closest to your idea. Every part of it can be changed in the next steps.</p>
      <Drawings label="Garment" value={design.parts.cut === cut ? STARTS.find(s => s.name === design.name)?.id ?? '' : ''} options={list} onPick={id => onPick(id, cut)} />
      <h2 className="mt-10 flex items-center gap-2 text-[15px] font-semibold"><Sparkles size={16} className="text-[#e5192b]" /> Or start from one of our designer’s picks</h2>
      <p className="mt-1 text-[13px] text-gray-600">Whole designs, down to the buttons. Change anything after.</p>
      <div role="radiogroup" aria-label="Designer picks" className="mt-4 grid gap-3 sm:grid-cols-2">
        {PICKS.filter(p => p.cut === cut).map(p => (
          <button key={p.id} type="button" role="radio" aria-checked={design.name === p.name} onClick={() => onPickDesign(p.id)} className={`flex gap-3 border p-2.5 text-left ${design.name === p.name ? 'border-gray-900 shadow-[inset_0_0_0_1px_#111]' : 'border-gray-200 hover:border-gray-500'}`}>
            <span className="block aspect-[4/5] w-20 shrink-0 overflow-hidden bg-[#eeeeef]"><Small design={fromPick(p.id)} /></span>
            <span className="min-w-0">
              <span className="block text-[14px] font-semibold leading-tight">{p.name}</span>
              <span className="mt-1 block text-[13px] leading-snug text-gray-600">{p.note}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

interface Drawn { id: string; name: string; extra?: string; design: GarmentDesign }
/** Choices, each shown as a small drawing of the garment with that choice. */
function Drawings({ label, value, options, onPick, closer }: { label: string; value: string; options: Drawn[]; onPick: (id: string) => void; closer?: boolean }) {
  return (
    <div role="radiogroup" aria-label={label} className="mt-5 grid grid-cols-3 gap-x-3 gap-y-5 sm:grid-cols-4">
      {options.map(o => (
        <button key={o.id} type="button" role="radio" aria-checked={value === o.id} onClick={() => onPick(o.id)} className="text-left">
          <span className={`block overflow-hidden border bg-[#eeeeef] ${closer ? 'aspect-square' : 'aspect-[4/5]'} ${value === o.id ? 'border-gray-900 outline outline-2 outline-[#e5192b]' : 'border-transparent hover:border-gray-500'}`}><Small design={o.design} closer={closer} /></span>
          <span className="mt-1.5 block text-[13px] leading-tight text-gray-900">{o.name}</span>
          {o.extra && <span className="block text-[12px] text-gray-500">{o.extra}</span>}
        </button>
      ))}
    </div>
  );
}

function Small({ design, closer }: { design: GarmentDesign; closer?: boolean }) {
  const key = JSON.stringify([design.parts, design.look]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const url = useMemo(() => drawingUrl(design, { fine: false, layers: false, zoom: closer ? 'neck' : 'all' }), [key, closer]);
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt="" className="h-full w-full" loading="lazy" />;
}

function Colours({ parts, look, design, busy, onLook, onTile }: { parts: Parts; look: Look; design: GarmentDesign; busy: boolean; onLook: (l: Partial<Look>) => void; onTile: (f?: File) => void }) {
  const file = useRef<HTMLInputElement>(null);
  const upper = parts.kind === 'top' || parts.kind === 'dress';
  return (
    <div className="space-y-8">
      <Swatches title={upper ? 'Body' : 'Cloth'} value={look.main} onPick={c => onLook({ main: c, sleeves: look.sleeves === look.main ? c : look.sleeves, trim: look.trim === look.main ? c : look.trim })} />
      {upper && parts.sleeve !== 'none' && <Swatches title="Sleeves" value={look.sleeves} onPick={sleeves => onLook({ sleeves })} />}
      <Swatches title={upper ? 'Collar, cuffs and edges' : 'Waistband and edges'} value={look.trim} onPick={trim => onLook({ trim })} />
      <Row title="Pattern">
        <Drawings label="Pattern" value={look.pattern} options={PATTERNS.filter(p => p.id !== 'own' || look.tile).map(p => ({ ...p, extra: priceOf('pattern' as keyof Parts, p.id), design: { ...design, look: { ...look, pattern: p.id } } }))} onPick={pattern => onLook({ pattern })} />
        <button type="button" onClick={() => file.current?.click()} disabled={busy} className="cf-btn cf-btn-secondary mt-5">{busy ? <Loader2 size={16} className="animate-spin" /> : <ImagePlus size={16} />} Use your own picture as the cloth</button>
        <p className="mt-2 text-[13px] text-gray-500">It is repeated over the whole garment, +{inr(PRICES.pattern.own)}.</p>
        <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" aria-label="Picture for the cloth" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; onTile(f); }} />
      </Row>
      {!['plain', 'own'].includes(look.pattern) && <Swatches title="Second colour" value={look.second} onPick={second => onLook({ second })} />}
      {!['plain', 'ombre'].includes(look.pattern) && <Slider label={look.pattern === 'block' ? 'Where it changes' : 'Size of the pattern'} value={Math.round(look.scale * 100)} min={50} max={200} onChange={v => onLook({ scale: v / 100 })} />}
    </div>
  );
}

function Swatches({ title, value, onPick }: { title: string; value: string; onPick: (hex: string) => void }) {
  const own = !COLOURS.some(([, hex]) => hex.toLowerCase() === value.toLowerCase());
  return (
    <Row title={title} value={colourName(value)}>
      <div role="radiogroup" aria-label={title} className="flex flex-wrap gap-2.5">
        {COLOURS.map(([name, hex]) => (
          <button key={hex} type="button" role="radio" aria-checked={value.toLowerCase() === hex.toLowerCase()} aria-label={name} title={name} onClick={() => onPick(hex)} className={`h-9 w-9 rounded-full border border-gray-300 ${value.toLowerCase() === hex.toLowerCase() ? 'outline outline-2 outline-offset-[3px] outline-gray-900' : 'hover:border-gray-900'}`} style={{ background: hex }} />
        ))}
        <label title="Any colour" className={`relative grid h-9 w-9 cursor-pointer place-items-center overflow-hidden rounded-full border border-gray-300 text-lg leading-none ${own ? 'outline outline-2 outline-offset-[3px] outline-gray-900' : 'hover:border-gray-900'}`} style={{ background: own ? value : 'conic-gradient(#e33,#ec3,#3b5,#3bd,#33c,#b3b,#e33)' }}>
          <input type="color" value={value} onChange={e => onPick(e.target.value)} aria-label={`${title}: any colour`} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
        </label>
      </div>
    </Row>
  );
}

function Slider({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  return <label className="block text-[15px] font-semibold">{label}<input type="range" min={min} max={max} value={value} onChange={e => onChange(Number(e.target.value))} className="mt-2 block w-full accent-gray-900" /></label>;
}

function Row({ title, value, children }: { title: string; value?: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mb-3 text-[15px] font-semibold">{title}{value && <span className="ml-2 font-normal text-gray-500">{value}</span>}</h2>
      {children}
    </section>
  );
}

interface Kept { _id: string; title: string; source: string; garment?: unknown; previewImage?: string }
/** Designs that were ordered or kept before: open one to go on with it. */
function Saved({ onOpen }: { onOpen: (d: GarmentDesign) => void }) {
  const [list, setList] = useState<Kept[] | null>(null);
  const [message, setMessage] = useState('');
  const load = () => api.getDesigns().then(r => setList((r.outfits as Kept[]).filter(o => o.source === 'design'))).catch(e => setMessage(errorMessage(e)));
  const open = (o: Kept) => { const d = forMen(reopen({ ...(o.garment as object), name: o.title })); if (d) { onOpen(d); setMessage(`Opened “${o.title}”.`); } else setMessage('This design can’t be opened any more.'); };
  const remove = async (o: Kept) => {
    if (!window.confirm(`Delete “${o.title}”?`)) return;
    try { await api.deleteDesign(o._id); setList(l => l && l.filter(x => x._id !== o._id)); } catch (e) { setMessage(errorMessage(e)); }
  };
  return (
    <section aria-label="Your saved designs" className="text-sm">
      {!list && <button type="button" onClick={load} className="cf-link">Open a saved design</button>}
      {list?.length === 0 && <p className="text-gray-500">No saved designs yet. A design is saved when you add it to your bag.</p>}
      {!!list?.length && (
        <ul className="grid grid-cols-4 gap-3">
          {list.map(o => (
            <li key={o._id} className="relative">
              <button type="button" onClick={() => open(o)} className="block w-full text-left">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={o.previewImage || '/images/placeholder.svg'} alt="" className="aspect-[4/5] w-full border border-gray-200 object-cover hover:border-gray-900" />
                <span className="mt-1 line-clamp-1 block text-[12px]">{o.title}</span>
              </button>
              <button type="button" onClick={() => remove(o)} aria-label={`Delete ${o.title}`} className="absolute right-1 top-1 bg-surface/90 p-1 text-gray-600 hover:text-[#e5192b]"><Trash2 size={13} /></button>
            </li>
          ))}
        </ul>
      )}
      {message && <p role="status" className="mt-2 text-[13px] text-gray-600">{message}</p>}
    </section>
  );
}
