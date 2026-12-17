'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Ruler, Scissors, RotateCcw, Truck } from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { api, errorMessage } from '@/services/api';

const GROUPS: { title: string; links: [string, string][] }[] = [
  { title: 'Shop', links: [['Men', '/shop?gender=men'], ['Women', '/shop?gender=women'], ['T-shirts', '/shop?category=T-Shirts'], ['Shirts', '/shop?category=Shirts'], ['Trousers', '/shop?category=Bottoms'], ['All pieces', '/shop']] },
  { title: 'Make it yours', links: [['Print your own', '/studio'], ['Design from scratch', '/studio?mode=design'], ['Made to measure', '/studio?mode=tailoring'], ['Find my size', '/fit?tab=size'], ['Photo try-on', '/try-on']] },
  { title: 'Help', links: [['Track an order', '/account?tab=orders'], ['Returns', '/account?tab=returns'], ['Addresses', '/account?tab=addresses'], ['My account', '/account']] }
];

const PROMISES: [typeof Truck, string][] = [
  [Truck, 'Free delivery over ₹1,999'],
  [RotateCcw, '15-day returns on ready-made pieces'],
  [Scissors, 'Design or tailor your own'],
  [Ruler, 'Sizes from your measurements']
];

export function ReferenceFooter() {
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  const subscribe = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const email = String(new FormData(form).get('email') || '');
    setBusy(true);
    setMessage(null);
    try {
      const r = await api.subscribe(email);
      setMessage({ text: r.message || 'You’re subscribed.', ok: true });
      form.reset();
    } catch (err) {
      setMessage({ text: errorMessage(err), ok: false });
    } finally {
      setBusy(false);
    }
  };

  return (
    <footer className="bg-white border-t border-neutral-200 mt-16">
      <ul className="grid grid-cols-2 md:grid-cols-4 bg-[#f4f4f4]">
        {PROMISES.map(([Icon, text]) => (
          <li key={text} className="flex items-center gap-3 px-5 sm:px-8 py-5 font-headline font-bold text-[15px] sm:text-base uppercase text-obsidian">
            <Icon size={18} className="text-vermillion shrink-0" /> {text}
          </li>
        ))}
      </ul>

      <div className="max-w-7xl mx-auto px-6 py-14 grid gap-10 sm:grid-cols-2 lg:grid-cols-[1.6fr_1fr_1fr_1fr]">
        <div>
          <Link href="/" className="inline-block" aria-label="CODED FIT home"><BrandLogo className="cf-brand-footer" /></Link>
          <p className="text-sm text-gray-600 leading-relaxed mt-4 max-w-xs">Streetwear and tailoring, made to your measurements and your ideas.</p>
          <h3 className="font-headline font-extrabold text-xl uppercase mt-7">Get new drops first</h3>
          <form onSubmit={subscribe} className="flex mt-3 max-w-sm">
            <input className="cf-input !rounded-r-none min-w-0" required name="email" type="email" autoComplete="email" aria-label="Email address" placeholder="Your email" />
            <button disabled={busy} className="cf-btn cf-btn-primary !rounded-l-none shrink-0">{busy ? '…' : 'Subscribe'}</button>
          </form>
          <p className="text-[11px] text-gray-500 mt-2">One or two emails a month. Unsubscribe any time.</p>
          {message && <p role="status" className={`text-sm mt-2 ${message.ok ? 'text-emerald-700' : 'text-vermillion'}`}>{message.text}</p>}
        </div>
        {GROUPS.map(group => (
          <nav key={group.title} aria-label={group.title}>
            <h3 className="font-headline font-extrabold text-xl uppercase mb-4">{group.title}</h3>
            <ul className="flex flex-col gap-2.5 text-sm text-gray-600">
              {group.links.map(([label, href]) => (
                <li key={label}><Link href={href} className="hover:text-obsidian hover:underline underline-offset-4">{label}</Link></li>
              ))}
            </ul>
          </nav>
        ))}
      </div>

      <div className="max-w-7xl mx-auto px-6 py-6 border-t border-neutral-200 flex flex-wrap justify-between gap-3 text-xs text-gray-500">
        <span>© {new Date().getFullYear()} CODED FIT</span>
        <span className="font-mono uppercase tracking-[0.12em]">Your fit. Your rules.</span>
      </div>
    </footer>
  );
}
