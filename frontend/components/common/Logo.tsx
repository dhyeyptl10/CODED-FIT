/** The Coded Fit script wordmark with its red spark. `tone="light"` is for dark backgrounds. */
export function Logo({ tone = 'dark', className = '' }: { tone?: 'dark' | 'light'; className?: string }) {
  return (
    <img
      src={tone === 'light' ? '/images/brand/coded-fit-logo-white.png' : '/images/brand/coded-fit-logo.png'}
      alt="Coded Fit"
      width={1033}
      height={218}
      className={`cf-logo ${className}`}
      draggable={false}
    />
  );
}
