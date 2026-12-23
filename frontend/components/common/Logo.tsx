/**
 * The Coded Fit script wordmark with its red spark. `tone="light"` is for dark backgrounds.
 * `adaptive` shows the dark-ink logo in light mode and the light one in dark mode (both are in the page;
 * CSS shows one), for places that sit on the theme's own background.
 */
export function Logo({ tone = 'dark', adaptive = false, className = '' }: { tone?: 'dark' | 'light'; adaptive?: boolean; className?: string }) {
  const INK = '/images/brand/coded-fit-logo.png';
  const PAPER = '/images/brand/coded-fit-logo-white.png';
  if (adaptive) {
    return (
      <>
        <img src={INK} alt="Coded Fit" width={1033} height={218} className={`cf-logo cf-logo-ink ${className}`} draggable={false} />
        <img src={PAPER} alt="" aria-hidden="true" width={1033} height={218} className={`cf-logo cf-logo-paper ${className}`} draggable={false} />
      </>
    );
  }
  return (
    <img
      src={tone === 'light' ? PAPER : INK}
      alt="Coded Fit"
      width={1033}
      height={218}
      className={`cf-logo ${className}`}
      draggable={false}
    />
  );
}
