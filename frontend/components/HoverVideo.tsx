'use client';
import { useRef, useState } from 'react';

/**
 * A photo that plays a muted film while the pointer is over it.
 * The film only downloads on the first hover, and never plays for touch
 * screens or people who ask for reduced motion.
 * The playing state is toggled on the element directly so React never
 * rewrites its class list (scroll reveals add classes to it too).
 */
export function HoverVideo({ src, start = 0, className = '', children }: { src: string; start?: number; className?: string; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const inside = useRef(false);
  const [loaded, setLoaded] = useState(false);

  const allowed = () => matchMedia('(hover: hover) and (pointer: fine)').matches && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  const play = () => {
    const v = video.current;
    if (!v || !inside.current) return;
    if (v.currentTime < start) v.currentTime = start;
    v.play().then(() => { if (inside.current) box.current?.classList.add('is-playing'); else v.pause(); }).catch(() => {});
  };
  const enter = () => {
    if (!allowed()) return;
    inside.current = true;
    if (loaded) play(); else setLoaded(true);
  };
  const leave = () => {
    inside.current = false;
    video.current?.pause();
    box.current?.classList.remove('is-playing');
  };

  return (
    <div ref={box} className={`hover-video ${className}`} onPointerEnter={enter} onPointerLeave={leave}>
      {children}
      {loaded && <video ref={video} src={src} muted loop playsInline preload="auto" aria-hidden="true" tabIndex={-1} onLoadedData={play} />}
    </div>
  );
}
