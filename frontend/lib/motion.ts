'use client';
/* Small motion helpers shared by pages: add-to-bag flight, confetti, reduced-motion check. */

export const reduceMotion = () => typeof window === 'undefined' || window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Bounces the bag count in the header. */
export function bumpBag() {
  const count = document.querySelector<HTMLElement>('[data-bag-count]');
  if (!count) return;
  count.classList.remove('bump');
  void count.offsetWidth;
  count.classList.add('bump');
}

/** Sends a small copy of a product photo into the bag icon, then bumps the count. */
export function flyToBag(photo: HTMLImageElement | null | undefined) {
  const bag = document.querySelector<HTMLElement>('[data-bag-target]');
  const target = bag?.getBoundingClientRect();
  if (!photo || !target || reduceMotion() || !target.width) { bumpBag(); return; }
  const box = photo.getBoundingClientRect();
  const top = Math.max(box.top, 0), bottom = Math.min(box.bottom, innerHeight);
  const startX = box.left + box.width / 2 - 60, startY = (top + bottom) / 2 - 75;
  const clone = document.createElement('img');
  clone.src = photo.currentSrc || photo.src;
  clone.className = 'fly';
  clone.setAttribute('aria-hidden', 'true');
  clone.style.cssText = `left:${startX}px;top:${startY}px`;
  document.body.append(clone);
  const dx = target.left + target.width / 2 - (startX + 60), dy = target.top + target.height / 2 - (startY + 75);
  const move = clone.animate(
    [{ transform: 'none', opacity: 1 }, { transform: `translate(${dx}px,${dy}px) scale(.12)`, opacity: 0.5 }],
    { duration: 750, easing: 'cubic-bezier(.5,0,.8,.4)' }
  );
  move.onfinish = () => { clone.remove(); bumpBag(); };
}

/** A short burst of confetti for a confirmed order. */
export function confetti() {
  if (reduceMotion()) return;
  const box = document.createElement('div');
  box.className = 'confetti';
  box.setAttribute('aria-hidden', 'true');
  const colours = ['#040415', '#d80027', '#d9d9d9', '#b5593a', '#9bab8c'];
  for (let i = 0; i < 56; i++) {
    const piece = document.createElement('span');
    piece.style.cssText = `left:${Math.random() * 100}%;background:${colours[i % 5]};--dx:${(Math.random() - 0.5) * 220}px;--r:${Math.random() * 720}deg;animation-delay:${Math.random() * 0.4}s;animation-duration:${1.8 + Math.random() * 1.4}s`;
    box.append(piece);
  }
  document.body.append(box);
  setTimeout(() => box.remove(), 3800);
}
