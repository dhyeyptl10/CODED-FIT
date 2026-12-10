'use client';

import React, { Suspense } from 'react';
import { TryOnViewer } from '@/components/tryon/TryOnViewer';

export default function TryOnPage() {
  return (
    <div className="py-8 space-y-6">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center max-w-2xl space-y-2">
        <p className="cf-kicker">Try before you buy</p>
        <h1 className="font-headline font-black text-4xl sm:text-5xl text-obsidian tracking-tight uppercase">
          Photo try-on
        </h1>
        <p className="text-sm font-body text-gray-600 leading-relaxed">
          Upload a photo of yourself and preview how a piece from the shop looks on you.
        </p>
      </div>

      <Suspense fallback={<p className="text-center text-gray-500">Loading…</p>}><TryOnViewer /></Suspense>
    </div>
  );
}
