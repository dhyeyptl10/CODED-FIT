'use client';

import { Suspense } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import PrintStudio from '@/components/design-studio/PrintStudio';

const Opening = () => <p className="py-16 text-center text-gray-500" role="status">Opening the studio…</p>;
const DesignStudio = dynamic(() => import('@/components/designer/DesignStudio'), { ssr: false, loading: Opening });
const TailoringStudio = dynamic(() => import('@/components/bespoke/TailoringStudio'), { ssr: false, loading: Opening });

const WAYS = [
  { id: 'print', label: 'Print your own', href: '/studio', text: 'Pick a garment and put your own words, art or photo on it, front and back.' },
  { id: 'design', label: 'Design from scratch', href: '/studio?mode=design', text: 'A shirt, kurta, hoodie, jacket or trousers: choose the collar, sleeves, cuffs, length, pockets, colours and pattern. We sew it for you.' },
  { id: 'tailoring', label: 'Made to measure', href: '/studio?mode=tailoring', text: 'Pick the garment, cloth and colour. We cut it to the measurements saved in My fit.' }
] as const;

/** Customize: print your own, design a garment from scratch, or have a piece made to measure. Served at /studio and /bespoke. */
function Customize() {
  const way = WAYS.find(w => w.id === useSearchParams().get('mode')) ?? WAYS[0];
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
      <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4 border-b border-gray-200">
        <h1 className="pb-4 font-headline text-4xl font-black uppercase leading-none tracking-tight sm:text-5xl">Customize</h1>
        <nav aria-label="Ways to customize" className="flex gap-6 overflow-x-auto overflow-y-hidden">
          {WAYS.map(w => (
            <Link key={w.id} href={w.href} scroll={false} aria-current={w === way ? 'page' : undefined} className={`shrink-0 border-b-2 pb-4 text-[15px] font-semibold ${w === way ? 'border-[#e5192b] text-gray-900' : 'border-transparent text-gray-500 hover:text-gray-900'}`}>
              {w.label}
            </Link>
          ))}
        </nav>
      </header>
      <p className="mt-5 max-w-2xl text-[15px] leading-relaxed text-gray-600">{way.text}</p>
      <div className="mt-7">{way.id === 'tailoring' ? <TailoringStudio /> : way.id === 'design' ? <DesignStudio /> : <PrintStudio />}</div>
    </div>
  );
}

export default function Page() {
  return <Suspense fallback={<Opening />}><Customize /></Suspense>;
}
