'use client';
import { Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import PrintStudio from '@/components/design-studio/PrintStudio';
import TailoringStudio from '@/components/bespoke/TailoringStudio';

function Studio() {
  const params = useSearchParams();
  const isTailoring = params.get('mode') === 'tailoring';

  return (
    <div>
      {/* Dual Customizer Mode Switcher */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6">
        <div className="inline-flex flex-wrap gap-2 p-1.5 bg-[#f2f2f4] border border-black/10 rounded-xl">
          <Link
            href="/bespoke"
            className={`px-4 py-2 rounded-lg text-xs font-mono font-bold uppercase tracking-wider transition-all ${
              !isTailoring
                ? 'bg-[#111111] text-white shadow-sm'
                : 'text-gray-600 hover:text-black'
            }`}
          >
            ✦ Real Garment &amp; Print Studio
          </Link>
          <Link
            href="/bespoke?mode=tailoring"
            className={`px-4 py-2 rounded-lg text-xs font-mono font-bold uppercase tracking-wider transition-all ${
              isTailoring
                ? 'bg-[#e5192b] text-white shadow-sm'
                : 'text-gray-600 hover:text-black'
            }`}
          >
            ✂ Full 3D Bespoke Tailoring (Collar · Cuff · Monogram)
          </Link>
        </div>
      </div>

      {isTailoring ? <TailoringStudio /> : <PrintStudio />}
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<p className="p-8" role="status">Opening your studio…</p>}>
      <Studio />
    </Suspense>
  );
}
