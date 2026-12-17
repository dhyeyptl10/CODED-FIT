'use client';

import React, { useEffect, useState } from 'react';
import { api, type BodyProfile } from '@/services/api';
import { syncFitStore } from '@/lib/fitProfile';
import { useAuthStore } from '@/store/authStore';
import { CustomizerPanel } from './CustomizerPanel';
import { SavedLooks } from './SavedLooks';
import { WardrobeScene } from './WardrobeScene';

/** Made to measure: the piece on a figure of your build, and every choice beside it. */
export default function TailoringStudio() {
  const { isAuthenticated, ready } = useAuthStore();
  const [profile, setProfile] = useState<BodyProfile | null | undefined>(undefined);

  useEffect(() => {
    if (!ready) return;
    if (!isAuthenticated) return setProfile(null);
    let active = true;
    api.getBodyProfile()
      .then(({ fitProfile }) => { if (active) { setProfile(fitProfile); syncFitStore(fitProfile); } })
      .catch(() => active && setProfile(null));
    return () => { active = false; };
  }, [ready, isAuthenticated]);

  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <div className="space-y-4 lg:sticky lg:top-24 lg:self-start">
        <WardrobeScene />
        {isAuthenticated && <SavedLooks />}
      </div>
      <CustomizerPanel profile={profile} />
    </div>
  );
}
