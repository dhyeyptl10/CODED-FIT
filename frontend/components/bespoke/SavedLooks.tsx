'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Trash2 } from 'lucide-react';
import { useCustomizerStore } from '@/store/customizerStore';
import { useAuthStore } from '@/store/authStore';
import { api, errorMessage } from '@/services/api';

/** Your saved tailoring designs: open one to keep editing it, or delete it. */
export function SavedLooks() {
  const [looks, setLooks] = useState<any[] | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const { isAuthenticated, openLoginModal } = useAuthStore();

  async function load() {
    if (!isAuthenticated) { openLoginModal('signin'); return; }
    setBusy(true);
    try {
      const { outfits } = await api.getDesigns();
      setLooks(outfits.filter(o => o.source === 'tailoring'));
      setMessage('');
    } catch (e) {
      setMessage(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  function open(o: any) {
    const opt = o.options || {};
    useCustomizerStore.setState({
      ...(o.garmentType ? { garmentType: o.garmentType } : {}),
      colorHex: o.colorHex || '#FFFFFF',
      colorName: o.color || 'White',
      fit: o.fit || 'regular',
      collar: opt.collar || 'spread',
      cuff: opt.cuff || 'barrel',
      button: opt.button || 'standard',
      pocket: opt.pocket || 'none',
      fabricName: o.fabricName || '',
      monogramText: o.monogram || '',
      monogramEnabled: !!o.monogram
    });
    setMessage(`Opened “${o.title}”. Choose the fabric again before adding to your bag.`);
  }

  async function remove(id: string) {
    try {
      await api.deleteDesign(id);
      setLooks(l => l?.filter(x => x._id !== id) || null);
    } catch (e) {
      setMessage(errorMessage(e));
    }
  }

  return (
    <section className="p-4 border border-border-light bg-white space-y-3">
      <div className="flex flex-wrap items-center gap-4 text-sm">
        <button className="cf-link" disabled={busy} onClick={load}>{busy ? 'Loading…' : 'My saved designs'}</button>
        <Link href="/try-on" className="cf-link">Try on with a photo</Link>
      </div>
      <p role="status" className="text-xs text-gray-600">
        {message || 'Designs are saved to your account when you add them to your bag.'}
      </p>
      {looks && looks.length === 0 && <p className="text-xs text-gray-500">No saved tailoring designs yet.</p>}
      {looks && looks.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {looks.map(l => (
            <li key={l._id} className="flex items-center border border-border-light">
              <button className="px-3 py-2 text-xs hover:bg-alabaster-card" onClick={() => open(l)}>{l.title}</button>
              <button className="px-2 py-2 text-gray-400 hover:text-vermillion" aria-label={`Delete ${l.title}`} onClick={() => remove(l._id)}><Trash2 size={13} /></button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
