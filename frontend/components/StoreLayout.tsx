'use client';

import { usePathname } from 'next/navigation';
import { Header } from '@/components/common/Header';
import { Footer } from '@/components/common/Footer';
import { CartDrawer } from '@/components/ecommerce/CartDrawer';
import { AIChat } from '@/components/ai/AIChat';
import { Motion } from '@/components/Motion';

export function StoreLayout({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const staff = path === '/admin' || path === '/manager';
  return <>
    {!staff && <Header />}
    <main id="main-content" className="flex-1">{children}</main>
    {!staff && <><Footer /><CartDrawer /><AIChat /><Motion /></>}
  </>;
}
