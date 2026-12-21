import type { Metadata } from 'next';
import './globals.css';
import './reference-theme.css';
import './studio.css';
import './ui.css';
import './codedfit-theme.css';
import {SessionRestore} from '@/components/auth/SessionRestore';
import { StoreLayout } from '@/components/StoreLayout';
import { LoginModal } from '@/components/auth/LoginModal';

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
    <html lang="en">
      <body className="min-h-screen flex flex-col bg-[#fefefe] text-obsidian antialiased">
        <SessionRestore />
        <StoreLayout>{children}</StoreLayout>
        <LoginModal />
      </body>
    </html>
  );
}

