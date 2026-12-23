'use client';
import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';

type Theme = 'light' | 'dark';
const KEY = 'cf-theme';

/** Sets the theme. The change spreads out from `from`, a point on screen (the toggle), unless motion is reduced. */
function applyTheme(next: Theme, from: { x: number; y: number }) {
  const root = document.documentElement;
  const set = () => { root.dataset.theme = next; };
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { set(); return; }

  const doc = document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void> } };
  if (!doc.startViewTransition) {
    // Fallback: a short colour fade where the View Transitions API isn't available.
    root.classList.add('theme-fade');
    setTimeout(() => root.classList.remove('theme-fade'), 450);
    set();
    return;
  }

  // Circular reveal from the clicked point, out to the far corner of the screen.
  const radius = Math.hypot(Math.max(from.x, innerWidth - from.x), Math.max(from.y, innerHeight - from.y));
  const circle = (r: number) => `circle(${r}px at ${from.x}px ${from.y}px)`;
  doc.startViewTransition(set).ready.then(() => {
    root.animate(
      { clipPath: [circle(0), circle(radius)] },
      { duration: 650, easing: 'cubic-bezier(.22,1,.36,1)', pseudoElement: '::view-transition-new(root)' }
    );
  }).catch(() => { /* the change still applies without the animation */ });
}

/** Switches light and dark. The choice is saved on this device; until one is made, the system setting applies. */
export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>('light');

  useEffect(() => {
    setTheme(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
    // Follow the system setting live, while the visitor hasn't chosen one.
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const onSystem = (e: MediaQueryListEvent) => {
      let saved: string | null = null;
      try { saved = localStorage.getItem(KEY); } catch { /* ignore */ }
      if (saved === 'light' || saved === 'dark') return;
      const next: Theme = e.matches ? 'dark' : 'light';
      applyTheme(next, { x: innerWidth / 2, y: innerHeight / 2 });
      setTheme(next);
    };
    mq.addEventListener('change', onSystem);
    return () => mq.removeEventListener('change', onSystem);
  }, []);

  const toggle = (e: React.MouseEvent<HTMLButtonElement>) => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark';
    const r = e.currentTarget.getBoundingClientRect();
    applyTheme(next, { x: r.left + r.width / 2, y: r.top + r.height / 2 });
    try { localStorage.setItem(KEY, next); } catch { /* private mode: the choice lasts this visit */ }
    setTheme(next);
  };

  const dark = theme === 'dark';
  return (
    <button type="button" className="ed-icon" onClick={toggle} aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'} aria-pressed={dark}>
      <span key={theme} className="theme-icon" aria-hidden="true">
        {dark ? <Sun size={21} strokeWidth={1.6} /> : <Moon size={21} strokeWidth={1.6} />}
      </span>
    </button>
  );
}
