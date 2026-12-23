import type { Metadata } from 'next';
import './globals.css';
import './reference-theme.css';
import './studio.css';
import './ui.css';
import './codedfit-theme.css';
import {SessionRestore} from '@/components/auth/SessionRestore';
import { StoreLayout } from '@/components/StoreLayout';
import { LoginModal } from '@/components/auth/LoginModal';
import { ThemeScript } from '@/components/common/ThemeScript';

export const metadata: Metadata = {
  metadataBase: new URL(process.env.SITE_URL || 'http://localhost:3000'),
  title: 'Coded Fit — Streetwear, made yours',
  description: "Discover clothing, personalize your wardrobe, and explore 3D and photo try-on with CODED FIT.",
  icons: {
    icon: [
      { url: '/favicon.png', type: 'image/png' },
      { url: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [
      { url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' },
    ],
    shortcut: '/favicon.png',
  },
  openGraph: {
    title: 'CODED FIT — Wear Your Own Code',
    description: 'Precision Engineered For The Connected Self.',
    images: [{ url: '/favicon.png' }],
    siteName: 'CODED FIT',
    type: 'website',
  },
  twitter: {
    card: 'summary',
    title: 'CODED FIT',
    description: 'Precision Engineered For The Connected Self.',
    images: ['/favicon.png'],
  },
};


export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <ThemeScript />
        {/* Archivo, in every width and weight the site uses, and the hand-written accent on the homepage. */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,100..900&family=Reenie+Beanie&display=swap" />
      </head>
      <body className="min-h-screen flex flex-col bg-surface text-obsidian antialiased">
        <SessionRestore />
        <StoreLayout>{children}</StoreLayout>
        <LoginModal />
      </body>
    </html>
  );
}

