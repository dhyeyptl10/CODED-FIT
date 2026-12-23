'use client';
import { useEffect, useState } from 'react';

/**
 * True while the page is scrolling, false again once it has been still for `idle` ms.
 * Only re-renders on the two transitions (start and stop), not on every scroll event.
 */
export function useScrolling(idle = 200) {
  const [scrolling, setScrolling] = useState(false);
  useEffect(() => {
    let timer = 0;
    let on = false;
    const onScroll = () => {
      if (!on) { on = true; setScrolling(true); }
      clearTimeout(timer);
      timer = window.setTimeout(() => { on = false; setScrolling(false); }, idle);
    };
    addEventListener('scroll', onScroll, { passive: true });
    return () => { clearTimeout(timer); removeEventListener('scroll', onScroll); };
  }, [idle]);
  return scrolling;
}
