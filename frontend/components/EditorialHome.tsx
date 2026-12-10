'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { useCatalog } from '@/lib/useCatalog';
import { ProductGrid } from '@/components/ecommerce/ProductGrid';

const LEFT: [string, string][] = [
  ['T-shirts', '/shop?category=T-Shirts'],
  ['Shirts', '/shop?category=Shirts'],
  ['Hoodies', '/shop?category=Hoodies'],
  ['Jackets', '/shop?category=Jackets'],
  ['Trousers', '/shop?category=Bottoms'],
  ['All clothing', '/shop']
];
const RIGHT: [string, string][] = [
  ['Women', '/shop?gender=women'],
  ['Men', '/shop?gender=men'],
  ['Oversized', '/shop?search=oversized'],
  ['Tailoring', '/shop?category=Tailoring'],
  ['Accessories', '/shop?category=Accessories'],
  ['Design your own', '/studio']
];
const CHIPS: [string, string][] = [['All', 'All pieces'], ['T-Shirts', 'T-shirts'], ['Hoodies', 'Hoodies'], ['Jackets', 'Jackets'], ['Bottoms', 'Trousers'], ['Shirts', 'Shirts']];
const TOOLS: { title: string; body: string; href: string }[] = [
  { title: 'Design studio', body: 'Put your own text and artwork on a real garment, front and back, and order it.', href: '/studio' },
  { title: 'Made to measure', body: 'Choose fabric, collar, cuffs and a monogram. Cut to your measurements.', href: '/bespoke?mode=tailoring' },
  { title: 'Find my size', body: 'Build a private body profile from one photo and get a size for every piece.', href: '/visualizer' },
  { title: 'Photo try-on', body: 'Preview a piece on your own photo before you buy.', href: '/try-on' }
];

/** Splits a word into letters that rise in one after another. */
function Letters({ word, from = 0 }: { word: string; from?: number }) {
  return <>{word.split('').map((c, i) => <i key={i} style={{ ['--i' as string]: from + i }}>{c}</i>)}</>;
}

/** Adds `in` to an element once it scrolls into view. */
function useReveal<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (!('IntersectionObserver' in window)) { el.classList.add('in'); return; }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { el.classList.add('in'); io.disconnect(); } }, { threshold: 0.18 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return ref;
}

export default function EditorialHome() {
  const { products, loading, error, retry } = useCatalog();
  const [chip, setChip] = useState('All');
  const root = useRef<HTMLDivElement>(null);
  const banner = useReveal<HTMLElement>();
  const catA = useReveal<HTMLDivElement>();
  const catB = useReveal<HTMLDivElement>();

  // Scroll reveals only run when JavaScript is on; without it everything is simply visible.
  useEffect(() => { root.current?.classList.add('ed-js'); }, []);

  const featured = products
    .filter(p => chip === 'All' || p.category === chip)
    .sort((a, b) => Number(a.slug.startsWith('cf-studio-')) - Number(b.slug.startsWith('cf-studio-')))
    .slice(0, 8);

  return (
    <div className="ed-home" ref={root}>
      <section className="hero2" aria-labelledby="home-title">
        <h1 id="home-title" className="mega" aria-label="Coded Fit"><span aria-hidden="true"><Letters word="Coded" /></span><span aria-hidden="true"><Letters word="Fit" from={5} /></span></h1>
        <img className="hero-chip" src="/images/editorial/graphic-tee.jpg" alt="Black tee with a green swoosh print" />
        <div className="meta-row"><span>CF</span><span>Streetwear</span><span>Made to measure</span><span>EP. 01</span></div>
        <div className="hero-lower">
          <p className="script" aria-hidden="true">street<br />style</p>
          <img className="hero-main" src="/images/editorial/knit-look.jpg" alt="Model in a taupe knit with a matching shoulder bag" />
          <p className="season" aria-hidden="true"><span>A/W</span><span>26</span></p>
        </div>
        <div className="hero-foot">
          <span>Vol. 01</span>
          <p>Relaxed silhouettes, soft layers and everyday essentials. Streetwear that reads like a statement and wears like a favourite.</p>
          <a className="ed-cta" href="#collection">Explore now <b>→</b></a>
          <span>A/W 2026</span>
        </div>
      </section>

      <div className="big-marquee" aria-hidden="true"><div>
        {[0, 1].map(n => <p key={n}><span>Street style</span><span>✶</span><span>Coded fit</span><span>✶</span><span>A/W 26</span><span>✶</span></p>)}
      </div></div>

      <section className="banner" ref={banner} aria-label="New beginning">
        <img src="/images/editorial/hero.jpg" alt="Model wearing a stone-grey tracksuit" />
        <p className="banner-title"><span>New</span><span>Beginning</span></p>
        <Link className="banner-cta" href="/shop">Shop the look <b>→</b></Link>
      </section>

      <section className="categories" id="looks" aria-label="Clothing categories">
        <div className="category" ref={catA}>
          <img src="/images/editorial/tshirt-look.jpg" alt="Back view of a printed white tee with beige trousers" loading="lazy" />
          <ul className="category-list">{LEFT.map(([l, h]) => <li key={l}><Link href={h}>{l}</Link></li>)}</ul>
        </div>
        <div className="category" ref={catB}>
          <img src="/images/editorial/knit-look.jpg" alt="Model in a taupe knit with a matching shoulder bag" loading="lazy" />
          <ul className="category-list right">{RIGHT.map(([l, h]) => <li key={l}><Link href={h}>{l}</Link></li>)}</ul>
        </div>
      </section>

      <section className="collection" id="collection" aria-labelledby="collection-title">
        <div className="section-heading">
          <h2 id="collection-title">Collections</h2>
          <Link className="ed-underline" href="/shop">View all</Link>
        </div>
        <div className="ed-chips" role="group" aria-label="Filter the collection">
          {CHIPS.map(([value, label]) => <button key={value} type="button" aria-pressed={chip === value} onClick={() => setChip(value)}>{label}</button>)}
        </div>
        {loading ? (
          <div className="ed-skeletons" role="status" aria-label="Loading the collection">{Array.from({ length: 4 }, (_, i) => <div key={i} />)}</div>
        ) : error ? (
          <div className="ed-message" role="alert"><h3>The collection didn’t load</h3><p>We couldn’t reach the shop. Check your connection and try again.</p><button className="cf-btn cf-btn-dark" onClick={retry}>Try again</button></div>
        ) : (
          <ProductGrid products={featured} columns={4} />
        )}
      </section>

      <section className="ed-tools-sec" aria-labelledby="tools-title">
        <div className="section-heading">
          <h2 id="tools-title">Make it yours</h2>
        </div>
        <div className="ed-tool-list">
          {TOOLS.map(t => <Link key={t.title} href={t.href}><strong>{t.title}</strong><span>{t.body}</span><em aria-hidden="true"><ArrowUpRight size={22} /></em></Link>)}
        </div>
      </section>
    </div>
  );
}
