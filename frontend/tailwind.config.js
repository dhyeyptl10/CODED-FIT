/** @type {import('tailwindcss').Config} */
// Neutrals read the colour tokens in app/globals.css, so they follow the light or dark theme.
const v = name => `rgb(var(--${name}) / <alpha-value>)`;
const gray = { 50: v('c-g50'), 100: v('c-g100'), 200: v('c-g200'), 300: v('c-g300'), 400: v('c-g400'), 500: v('c-g500'), 600: v('c-g600'), 700: v('c-g700'), 800: v('c-g800'), 900: v('c-g900'), 950: v('c-g950') };
module.exports = {
  content: [
    './app/**/*.{js,ts,jsx,tsx,mdx}',
    './pages/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    './shared/src/**/*.{js,ts,jsx,tsx}'
  ],
  theme: {
    extend: {
      colors: {
        obsidian: {
          DEFAULT: v('c-obsidian'),
          light: '#14142a',
          card: '#1f1f33'
        },
        alabaster: {
          DEFAULT: v('c-alabaster'),
          card: v('c-alabaster-card')
        },
        porcelain: v('c-porcelain'),
        surface: v('c-surface'),
        gray,
        gold: {
          DEFAULT: '#D80027',
          light: '#F14462',
          dark: '#A8001F'
        },
        vermillion: {
          DEFAULT: '#D80027',
          glow: '#FF3355'
        },
        border: {
          light: v('c-border-light'),
          dark: v('c-border-dark')
        }
      },
      fontFamily: {
        headline: ['Archivo', 'Helvetica Neue', 'Arial', 'sans-serif'],
        body: ['Archivo', 'Helvetica Neue', 'Arial', 'sans-serif'],
        display: ['Archivo', 'Helvetica Neue', 'Arial', 'sans-serif'],
        mono: ['Archivo', 'Helvetica Neue', 'Arial', 'sans-serif'],
        script: ['Reenie Beanie', 'cursive']
      }
    }
  },
  plugins: []
};
