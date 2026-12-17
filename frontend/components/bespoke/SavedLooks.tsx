'use client';

import React, { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { useCustomizerStore } from '@/store/customizerStore';
import { api, errorMessage } from '@/services/api';

/** Your earlier made-to-measure designs: open one to change it, or delete it. */
export function SavedLooks() {
  const [looks, setLooks] = useState<any[] | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const change = useCustomizerStore(s => s.change);

  async function load() {
    setBusy(true);
    setMessage('');
    try {
      const { outfits } = await api.getDesigns();
      setLooks(outfits.filter(o => o.source === 'tailoring'));
    } catch (e) {
      setMessage(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function open(o: any) {
    const opt = o.options || {};
    const { fabrics } = await api.getFabrics().catch(() => ({ fabrics: [] }));
    const fabric = fabrics.find(f => f.inStock && f._id === String(o.fabric));
    change({
      ...(o.garmentType ? { garmentType: o.garmentType } : {}),
      ...(fabric ? { fabricId: fabric.fabricId } : {}),
      colorHex: o.colorHex || '#FFFFFF', colorName: o.color || 'White', fit: o.fit || 'regular',
      collar: opt.collar || 'spread', cuff: opt.cuff || 'barrel', button: opt.button && opt.button !== 'standard' ? opt.button : 'matte-obsidian',
      monogram: o.monogram || ''
    });
    setMessage(fabric ? `Opened “${o.title}”.` : `Opened “${o.title}”. Its cloth is out of stock, so choose another one.`);
  }

  async function remove(o: any) {
    if (!window.confirm(`Delete “${o.title}”?`)) return;
    try {
      await api.deleteDesign(o._id);
      setLooks(l => l?.filter(x => x._id !== o._id) || null);
    } catch (e) {
      setMessage(errorMessage(e));
    }
  }

  return (
    <section aria-label="Your saved designs" className="text-sm">
      {!looks && <button type="button" className="cf-link" disabled={busy} onClick={load}>{busy ? 'Loading…' : 'Open a saved design'}</button>}
      {looks?.length === 0 && <p className="text-gray-500">No saved designs yet. A design is saved when you add it to your bag.</p>}
      {!!looks?.length && (
        <ul className="divide-y divide-gray-200 border-y border-gray-200">
          {looks.map(l => (
            <li key={l._id} className="flex items-center justify-between gap-3">
              <button type="button" className="min-w-0 flex-1 truncate py-2.5 text-left hover:underline" onClick={() => open(l)}>{l.title}</button>
              <button type="button" className="p-2 text-gray-500 hover:text-[#e5192b]" aria-label={`Delete ${l.title}`} onClick={() => remove(l)}><Trash2 size={15} /></button>
            </li>
          ))}
        </ul>
      )}
      {message && <p role="status" className="mt-2 text-[13px] text-gray-600">{message}</p>}
    </section>
  );
}
