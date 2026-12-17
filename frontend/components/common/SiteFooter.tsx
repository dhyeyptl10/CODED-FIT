'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Ruler, Scissors, RotateCcw, Truck } from 'lucide-react';
import { api, errorMessage } from '@/services/api';

const GROUPS: { title: string; links: [string, string][] }[] = [
  { title: 'Shop', links: [['T-shirts', '/shop?category=t-shirts'], ['Hoodies', '/shop?category=hoodies'], ['Sweatshirts', '/shop?category=sweatshirts'], ['Jackets', '/shop?category=jackets'], ['Long Sleeve', '/shop?category=long-sleeve'], ['All clothing', '/shop']] },
  { title: 'Make it yours', links: [['Print your own', '/studio'], ['Design from scratch', '/studio?mode=design'], ['Made to measure', '/studio?mode=tailoring'], ['Try on in 3D', '/fit'], ['Find my size', '/fit?tab=size'], ['My 3D body', '/visualizer'], ['Photo try-on', '/try-on']] },
  { title: 'Help', links: [['Track an order', '/account?tab=orders'], ['Returns', '/account?tab=returns'], ['Addresses', '/account?tab=addresses'], ['My account', '/account']] }
];
const FAQ: [string, string][] = [
  ['Where can I see all the styles?', 'Browse every style in All clothing, or choose a collection from the menu or beside the two models on the home page.'],
  ['How do I find my size?', 'Each product has a size guide with chest measurements. For a personal recommendation, save your measurements once and open My fit, then Find my size.'],
  ['Do you have a discount code?', 'Use CODED10 at checkout for 10% off your order.'],
  ['How much is delivery?', 'Standard delivery is free on orders over ₹1,999. Below that, a flat delivery fee is shown in your bag before you pay.'],
  ['Can I return something?', 'Ready-made pieces can be returned within 15 days of delivery from your orders page. Custom and made-to-measure pieces are made for you and can’t be returned.']
];
const PROMISES: [typeof Truck, string][] = [
  [Truck, 'Free delivery over ₹1,999'],
  [RotateCcw, '15-day returns on ready-made pieces'],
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
        <section id="about" aria-labelledby="footer-about">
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
      <section id="faq" className="ed-faq" aria-labelledby="footer-faq">
        <h2 id="footer-faq">FAQ</h2>
        <div>
          {FAQ.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
        </div>
      </section>
      <div className="ed-legal">
        <span>© {new Date().getFullYear()} Coded Fit</span>
        <span>Your fit. Your rules.</span>
      </div>
      <p ref={mark} className={`ed-wordmark ${shown ? 'in' : ''}`} data-fit="1" data-fit-max="360" aria-hidden="true">Coded Fit</p>
    </footer>
  );
}
