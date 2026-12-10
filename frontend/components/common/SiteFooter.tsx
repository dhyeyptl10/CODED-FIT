'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Ruler, Scissors, RotateCcw, Truck } from 'lucide-react';
import { api, errorMessage } from '@/services/api';

const GROUPS: { title: string; links: [string, string][] }[] = [
  { title: 'Shop', links: [['Men', '/shop?gender=men'], ['Women', '/shop?gender=women'], ['T-shirts', '/shop?category=T-Shirts'], ['Hoodies', '/shop?category=Hoodies'], ['Trousers', '/shop?category=Bottoms'], ['All clothing', '/shop']] },
  { title: 'Make it yours', links: [['Design studio', '/studio'], ['Made to measure', '/bespoke?mode=tailoring'], ['Find my size', '/visualizer'], ['Photo try-on', '/try-on']] },
  { title: 'Help', links: [['Track an order', '/account?tab=orders'], ['Returns', '/account?tab=returns'], ['Addresses', '/account?tab=addresses'], ['My account', '/account']] }
];
const PROMISES: [typeof Truck, string][] = [
  [Truck, 'Free delivery over ₹1,999'],
  [RotateCcw, '7-day returns on ready-made pieces'],
  [Scissors, 'Design or tailor your own'],
  [Ruler, 'Sizes from your measurements']
];

export function SiteFooter() {
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const mark = useRef<HTMLParagraphElement>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const el = mark.current;
    if (!el || !('IntersectionObserver' in window)) { setShown(true); return; }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setShown(true); io.disconnect(); } }, { threshold: 0.2 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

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
    <footer className="ed-footer">
      <ul className="ed-promises">
        {PROMISES.map(([Icon, text]) => <li key={text}><Icon size={18} /> {text}</li>)}
      </ul>
      <div className="ed-footer-grid">
        <section aria-labelledby="footer-about">
          <h2 id="footer-about">About Coded Fit</h2>
          <p>Streetwear and tailoring, made to your measurements and your ideas. Relaxed silhouettes, soft layers and everyday essentials.</p>
          <form onSubmit={subscribe} className="ed-news">
            <input required name="email" type="email" autoComplete="email" aria-label="Email address" placeholder="Your email for new drops" />
            <button disabled={busy}>{busy ? '…' : 'Subscribe'}</button>
          </form>
          <p className="ed-news-note">One or two emails a month. Unsubscribe any time.</p>
          {message && <p role="status" style={{ color: message.ok ? '#7ee2ad' : '#ff8a9c', fontSize: 14, marginTop: 8 }}>{message.text}</p>}
        </section>
        {GROUPS.map(group => (
          <nav key={group.title} aria-label={group.title}>
            <h3>{group.title}</h3>
            <ul>{group.links.map(([label, href]) => <li key={label}><Link href={href}>{label}</Link></li>)}</ul>
          </nav>
        ))}
      </div>
      <div className="ed-legal">
        <span>© {new Date().getFullYear()} Coded Fit</span>
        <span>Your fit. Your rules.</span>
      </div>
      <p ref={mark} className="ed-wordmark" aria-hidden="true" style={{ transition: 'translate 1.4s cubic-bezier(.22,1,.36,1), opacity 1s', translate: shown ? '0 0' : '0 40%', opacity: shown ? 1 : 0 }}>Coded Fit</p>
    </footer>
  );
}
