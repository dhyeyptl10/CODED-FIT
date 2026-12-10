'use client';
import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

/**
 * Site-wide motion from the storefront design:
 * scroll progress bar, trailing cursor, magnetic buttons, scroll reveals
 * (cards stagger in rows of four, headings rise letter by letter) and
 * headings that size themselves to fill their column.
 * Everything except heading sizing is skipped when reduced motion is requested.
 */
export function Motion() {
  const pathname = usePathname();

  // Headings marked data-fit fill their container's width, whatever font loads.
  useEffect(() => {
    const fit = () => {
      document.querySelectorAll<HTMLElement>('[data-fit]').forEach(el => {
        const share = Number(el.dataset.fit) || 1;
        const max = Number(el.dataset.fitMax) || 260;
        const parent = el.parentElement;
        if (!parent) return;
        const cs = getComputedStyle(parent);
        const avail = (parent.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)) * share;
        const prev = { w: el.style.width, m: el.style.maxWidth };
        el.style.width = 'max-content';
        el.style.maxWidth = 'none';
        el.style.fontSize = '100px';
        const natural = el.getBoundingClientRect().width;
        el.style.width = prev.w;
        el.style.maxWidth = prev.m;
        if (natural) el.style.fontSize = `${Math.max(28, Math.min(max, (100 * (avail - 2)) / natural)).toFixed(1)}px`;
        else el.style.fontSize = '';
      });
    };
    fit();
    const t = setTimeout(fit, 300);
    addEventListener('resize', fit);
    document.fonts?.ready.then(fit);
    return () => { clearTimeout(t); removeEventListener('resize', fit); };
  }, [pathname]);

  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const root = document.documentElement;
    root.classList.add('dyn');

    // 1. Scroll progress bar
    const bar = document.createElement('div');
    bar.className = 'scroll-bar';
    bar.setAttribute('aria-hidden', 'true');
    document.body.append(bar);
    let sp = 0, barTicking = false;
    const barFrame = () => {
      const max = root.scrollHeight - innerHeight;
      const target = max > 0 ? scrollY / max : 0;
      sp += (target - sp) * 0.2;
      bar.style.setProperty('--sp', sp.toFixed(4));
      if (Math.abs(target - sp) > 0.0005) requestAnimationFrame(barFrame); else barTicking = false;
    };
    const onScroll = () => { if (!barTicking) { barTicking = true; requestAnimationFrame(barFrame); } };
    addEventListener('scroll', onScroll, { passive: true });

    // 2. Reveals: cards, headings split into letters, anything marked data-reveal
    const io = new IntersectionObserver(entries => entries.forEach(e => {
      if (!e.isIntersecting) return;
      const el = e.target as HTMLElement;
      el.classList.add(el.classList.contains('split') ? 'go' : 'in');
      io.unobserve(el);
      // After the entrance, hover effects should respond at once.
      if (el.classList.contains('reveal')) setTimeout(() => el.style.setProperty('--d', '0ms'), 1300);
    }), { threshold: 0.12, rootMargin: '0px 0px -4% 0px' });
    const seen = new WeakSet<Element>();
    const scan = () => {
      document.querySelectorAll('.cf-product-card, [data-reveal], .split').forEach(el => {
        if (seen.has(el)) return;
        seen.add(el);
        if (el.classList.contains('cf-product-card')) {
          const i = el.parentElement ? [...el.parentElement.children].indexOf(el) : 0;
          (el as HTMLElement).style.setProperty('--d', `${(i % 4) * 80}ms`);
          el.classList.add('reveal');
        } else if (el.hasAttribute('data-reveal')) {
          el.classList.add('reveal');
          (el as HTMLElement).style.setProperty('--d', `${Number((el as HTMLElement).dataset.reveal) || 0}ms`);
        }
        io.observe(el);
      });
    };
    scan();
    const mo = new MutationObserver(() => scan());
    mo.observe(document.body, { childList: true, subtree: true });

    const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
    const cleanups: (() => void)[] = [];

    if (fine) {
      // 3. Magnetic buttons
      const onMagnet = (e: PointerEvent) => {
        document.querySelectorAll<HTMLElement>('.magnetic').forEach(el => {
          const r = el.getBoundingClientRect();
          const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
          const near = Math.hypot(dx, dy) < Math.max(r.width, r.height) * 0.9;
          el.style.setProperty('--mx', near ? `${(dx * 0.25).toFixed(1)}px` : '0px');
          el.style.setProperty('--my', near ? `${(dy * 0.35).toFixed(1)}px` : '0px');
        });
      };
      document.addEventListener('pointermove', onMagnet, { passive: true });
      cleanups.push(() => document.removeEventListener('pointermove', onMagnet));

      // 4. Cursor: a dot glued to the pointer and a ring that eases after it
      const cursor = document.createElement('div');
      const ring = document.createElement('div');
      const label = document.createElement('span');
      const dot = document.createElement('div');
      cursor.className = 'cursor';
      ring.className = 'cursor-ring';
      dot.className = 'cursor-dot';
      cursor.setAttribute('aria-hidden', 'true');
      ring.append(label);
      cursor.append(ring, dot);
      document.body.append(cursor);
      root.classList.add('has-cursor');
      let x = 0, y = 0, rx = 0, ry = 0, shown = false, running = false, last = 0;
      let lastTarget: EventTarget | null = null;
      const setState = (target: EventTarget | null) => {
        if (target === lastTarget) return;
        lastTarget = target;
        const el = target instanceof Element ? target : null;
        const text = !!el?.closest('input:not([type=radio]):not([type=checkbox]), textarea, select');
        const card = !!el?.closest('.cf-product-card .ed-thumb, .category');
        const zoom = !!el?.closest('.ed-stage');
        const link = !!el?.closest('a, button, summary, label, input, [role=button]');
        cursor.classList.toggle('text', text);
        cursor.classList.toggle('view', card && !text);
        cursor.classList.toggle('zoom', zoom && !card);
        cursor.classList.toggle('link', link && !card && !text && !zoom);
        label.textContent = card && !text ? 'VIEW' : zoom ? 'ZOOM' : '';
      };
      const frame = (now: number) => {
        const dt = Math.min(48, now - last || 16);
        last = now;
        const k = 1 - Math.exp(-dt / 70);
        rx += (x - rx) * k; ry += (y - ry) * k;
        ring.style.transform = `translate3d(${rx.toFixed(2)}px,${ry.toFixed(2)}px,0)`;
        if (Math.abs(x - rx) > 0.1 || Math.abs(y - ry) > 0.1) requestAnimationFrame(frame); else running = false;
      };
      const onMove = (e: PointerEvent) => {
        if (e.pointerType && e.pointerType !== 'mouse') return;
        x = e.clientX; y = e.clientY;
        dot.style.transform = `translate3d(${x}px,${y}px,0)`;
        if (!shown) { shown = true; rx = x; ry = y; ring.style.transform = `translate3d(${x}px,${y}px,0)`; cursor.classList.add('on'); }
        setState(e.target);
        if (!running) { running = true; last = 0; requestAnimationFrame(frame); }
      };
      const down = () => cursor.classList.add('down');
      const up = () => cursor.classList.remove('down');
      const leave = () => cursor.classList.remove('on');
      const enter = () => { if (shown) cursor.classList.add('on'); };
      addEventListener('pointermove', onMove, { passive: true });
      addEventListener('pointerdown', down, { passive: true });
      addEventListener('pointerup', up, { passive: true });
      root.addEventListener('mouseleave', leave);
      root.addEventListener('mouseenter', enter);
      addEventListener('blur', leave);
      cleanups.push(() => {
        removeEventListener('pointermove', onMove);
        removeEventListener('pointerdown', down);
        removeEventListener('pointerup', up);
        root.removeEventListener('mouseleave', leave);
        root.removeEventListener('mouseenter', enter);
        removeEventListener('blur', leave);
        cursor.remove();
        root.classList.remove('has-cursor');
      });
    }

    return () => {
      removeEventListener('scroll', onScroll);
      io.disconnect();
      mo.disconnect();
      bar.remove();
      cleanups.forEach(fn => fn());
      root.classList.remove('dyn');
    };
  }, []);

  return null;
}

/** Text whose letters rise into place one after another when it scrolls into view. */
export function SplitText({ text }: { text: string }) {
  return <>{[...text].map((ch, i) => <i key={i} aria-hidden="true" style={{ ['--i' as string]: i }}>{ch === ' ' ? ' ' : ch}</i>)}</>;
}
