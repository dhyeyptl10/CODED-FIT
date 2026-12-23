/**
 * Runs before first paint, so the page never flashes the wrong theme. It uses the visitor's saved choice,
 * or their system setting. Keep it in sync with ThemeToggle.
 */
const SCRIPT = `(function(){try{var t=localStorage.getItem('cf-theme');if(t!=='light'&&t!=='dark'){t=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';}document.documentElement.dataset.theme=t;}catch(e){}})();`;

export function ThemeScript() {
  return <script dangerouslySetInnerHTML={{ __html: SCRIPT }} />;
}
