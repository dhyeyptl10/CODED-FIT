'use client';

import React, { useCallback, useState } from 'react';
import type { BodyProfile, StoreProduct } from '@/services/api';
import BodyTwin3D from './BodyTwin3D';
import { FitPreview } from './FitPreview';

/** A plain figure with your measurements, and how each size of a piece sits on it. Works without a photo. */
export default function SizeCheck({ profile }: { profile: BodyProfile }) {
  const [selection, setSelection] = useState<{ product: StoreProduct; size: string } | null>(null);
  const onSelection = useCallback((s: { product: StoreProduct; size: string } | null) => setSelection(s), []);
  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <div className="lg:sticky lg:top-24 lg:self-start">
        <BodyTwin3D profile={profile} product={selection?.product ?? null} size={selection?.size ?? ''} />
      </div>
      <FitPreview profile={profile} onSelection={onSelection} />
    </div>
  );
}
