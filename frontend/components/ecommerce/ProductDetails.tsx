'use client';

import React, { useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Camera, PersonStanding, Ruler, Sparkles, Star } from 'lucide-react';
import { useCartStore } from '@/store/cartStore';
import { useAuthStore } from '@/store/authStore';
import { useFitStore } from '@/store/fitStore';
import { errorMessage, findVariant, sizeStock, type Review, type StoreProduct } from '@/services/api';
import { flyToBag } from '@/lib/motion';
import { inr } from '@/lib/collections';

const GUIDE: [string, string][] = [['XS', '82–87'], ['S', '88–93'], ['M', '94–99'], ['L', '100–105'], ['XL', '106–111'], ['XXL', '112–117']];

/** The buying column of a product page: name, price, styles, size, Buy now / Add to bag and details. */
export function ProductDetails({ product, styles, reviews, photo }: {
  product: StoreProduct;
  styles: StoreProduct[];
  reviews: Review[];
  photo: React.RefObject<HTMLImageElement | null>;
}) {
  const router = useRouter();
  const colour = product.colors[0];
  const stockFor = (size: string) => sizeStock(product, size, colour?.name);
  const firstInStock = product.sizes.includes('M') && stockFor('M') > 0 ? 'M' : product.sizes.find(s => stockFor(s) > 0) || '';
  const [size, setSize] = useState(firstInStock);
  const [busy, setBusy] = useState<'' | 'bag' | 'buy'>('');
  const [added, setAdded] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const addItem = useCartStore(s => s.addItem);
  const openDrawer = useCartStore(s => s.openDrawer);
  const { user, toggleWishlist, openLoginModal } = useAuthStore();
  const { recommendedSize, verifiedByUser } = useFitStore();
  const saved = user?.wishlist?.includes(product.id) || false;
  const soldOut = product.inventory.available <= 0;
  const rating = product.ratings;

  const add = async (mode: 'bag' | 'buy') => {
    setError('');
    if (!size) { setError('Choose a size.'); return; }
    const variant = findVariant(product, size, colour?.name);
    if (!variant || variant.stock <= 0) { setError('That size is sold out. Choose another size.'); return; }
    setBusy(mode);
    try {
      await addItem({ productId: product.id, variantId: variant._id, size, colorName: variant.color, qty: 1, openDrawer: false });
      if (mode === 'buy') { router.push('/checkout'); return; }
      flyToBag(photo.current);
      setAdded(true);
      setStatus(`${product.name} · ${size} added to your bag.`);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setAdded(false), 1500);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy('');
    }
  };

  const favourite = async () => {
    if (!user) { openLoginModal('signin'); return; }
    try { await toggleWishlist(product.id); } catch (e) { setError(errorMessage(e)); }
  };

  const guide = GUIDE.filter(([s]) => product.sizes.includes(s));

  return (
    <section className="details" aria-labelledby="product-name">
      <div className="title-row">
        <h1 id="product-name" tabIndex={-1}>{product.name}</h1>
        <label className="favourite" title={saved ? 'Remove from wishlist' : 'Save to wishlist'}>
          <input type="checkbox" checked={saved} onChange={favourite} aria-label="Favourite this item" />
          <span aria-hidden="true" />
        </label>
      </div>
      <p className="price">{inr(product.price)}{product.compareAtPrice ? <s>{inr(product.compareAtPrice)}</s> : null}</p>
      {rating?.count ? (
        <a href="#reviews" className="rating-link"><Star size={14} fill="currentColor" /> {rating.average.toFixed(1)} · {rating.count} review{rating.count === 1 ? '' : 's'}</a>
      ) : null}

      <div className="style-picker">
        <div className="style-label"><p><b>Colour</b> · <span>{colour?.name || 'One colour'}</span></p><span>Browse styles</span></div>
        <nav className="thumbnails" aria-label="Browse clothing styles">
          {styles.map(s => (
            <Link key={s.id} href={`/product/${s.slug}`} title={s.name} aria-current={s.id === product.id ? 'page' : undefined}>
              <img src={s.images[0]} alt={s.name} />
            </Link>
          ))}
        </nav>
      </div>

      <form onSubmit={e => { e.preventDefault(); void add('bag'); }}>
        <fieldset>
          <legend>Size{verifiedByUser && recommendedSize ? <span className="size-tip"> · Your size: {recommendedSize}</span> : null}</legend>
          <div className="sizes" style={{ gridTemplateColumns: `repeat(${Math.max(product.sizes.length, 1)}, 1fr)` }}>
            {product.sizes.map(s => {
              const out = stockFor(s) <= 0;
              return (
                <React.Fragment key={s}>
                  <input type="radio" name="size" value={s} id={`size-${s}`} checked={size === s} disabled={out} onChange={() => setSize(s)} />
                  <label htmlFor={`size-${s}`} className={out ? 'out' : ''} title={out ? `${s} is sold out` : undefined}>{s}</label>
                </React.Fragment>
              );
            })}
          </div>
        </fieldset>

        {guide.length > 0 && (
          <details className="size-guide">
            <summary>Size guide</summary>
            <p>Body chest measurements in centimetres. Measure around the fullest part of your chest, or <Link href="/fit?tab=size">find your size from a photo</Link>.</p>
            <table aria-label="Chest measurements in centimetres">
              <thead><tr>{guide.map(([s]) => <th key={s}>{s}</th>)}</tr></thead>
              <tbody><tr>{guide.map(([s, cm]) => <td key={s}>{cm}</td>)}</tr></tbody>
            </table>
          </details>
        )}
        {product.fit && <p className="fit-note"><b>Fit</b> · <span>{product.fit}</span></p>}

        <div className="buy-actions">
          <button className="buy-now" type="button" disabled={soldOut || !!busy} onClick={() => add('buy')}>
            <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M13 3 5 13.5h6L10 21l8-10.5h-6z" /></svg>
            <span className="btn-label">{soldOut ? 'Sold out' : busy === 'buy' ? 'One moment…' : 'Buy now'}</span>
          </button>
          <button className="bag-button" type="submit" disabled={soldOut || !!busy}>
            <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5.5 8.5h13l-1 11.5h-11z" /><path d="M9 8.5V7a3 3 0 0 1 6 0v1.5" /></svg>
            <span className="btn-label">{busy === 'bag' ? 'Adding…' : added ? 'Added ✓' : 'Add to bag'}</span>
          </button>
        </div>
      </form>
      <div className="add-feedback">
        <p role="status">{status}</p>
        {status && <button type="button" className="view-bag" onClick={openDrawer}>View bag →</button>}
      </div>
      {error && <p role="alert" className="cf-error">{error}</p>}

      <div className="pdp-tools">
        <Link href={`/fit?wear=${product.id}`}><PersonStanding size={15} /> See it on you in 3D</Link>
        <Link href={`/try-on?productId=${product.id}`}><Camera size={15} /> Try it on with a photo</Link>
        <Link href="/fit?tab=size"><Ruler size={15} /> Find my size</Link>
        {product.customizable && <Link href={`/bespoke?productId=${product.id}`}><Sparkles size={15} /> Customise this piece</Link>}
      </div>

      <details className="info-row">
        <summary>Description &amp; fit</summary>
        <p>{product.description}{product.fit ? ` ${product.fit}` : ''}</p>
      </details>
      <details className="info-row">
        <summary>Delivery &amp; returns</summary>
        <p>Free standard delivery on orders over ₹1,999. Cash on delivery or online payment. Return ready-made pieces within 15 days of delivery.</p>
      </details>
      <details className="info-row" id="reviews">
        <summary>Reviews ({rating?.count || reviews.length})</summary>
        {reviews.length === 0 ? <p>No reviews yet.</p> : (
          <ul className="review-list">
            {reviews.map(r => (
              <li key={r._id}>
                <span aria-label={`${r.rating} out of 5`}>{'★'.repeat(r.rating)}{'☆'.repeat(5 - r.rating)}</span>
                {r.title && <b>{r.title}</b>}
                {r.comment && <p>{r.comment}</p>}
                <small>{r.user.name}{r.verifiedPurchase ? ' · Verified buyer' : ''}</small>
              </li>
            ))}
          </ul>
        )}
      </details>
    </section>
  );
}
