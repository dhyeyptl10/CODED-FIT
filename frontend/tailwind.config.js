/** @type {import('tailwindcss').Config} */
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
          DEFAULT: '#040415',
          light: '#14142a',
          card: '#1f1f33'
        },
        alabaster: {
          DEFAULT: '#FFFFFF',
          card: '#F1F1F1'
        },
        porcelain: '#FFFFFF',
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
          light: '#E2E2E2',
          dark: '#303030'
        }
      },
      fontFamily: {
        headline: ['Archivo', 'Arial Black', 'Helvetica Neue', 'Arial', 'sans-serif'],
        body: ['Archivo', 'Helvetica Neue', 'Arial', 'sans-serif'],
        display: ['Archivo', 'Helvetica Neue', 'Arial', 'sans-serif'],
        mono: ['Archivo', 'Helvetica Neue', 'Arial', 'sans-serif'],
        script: ['Reenie Beanie', 'cursive']
      }
    }
  },
  plugins: []
};

