'use client';

import React, { useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { BodyProfile, Cut } from '@/services/api';
import { useAuthStore } from '@/store/authStore';

interface Props {
  /** Why the last one did not work. */
  say: string;
  /** There is a 3D body already, and this replaces it. */
  replaces: boolean;
  hasPhoto: boolean;
  profile: BodyProfile;
  busy: boolean;
  error: string;
  onNewPhoto: () => void;
  onMake: (cut: Cut) => void;
  onBack?: () => void;
}

/** Before there is a 3D body: what it is, how long it takes, and the agreement to make it. */
export function AvatarStart({ say, replaces, hasPhoto, profile, busy, error, onNewPhoto, onMake, onBack }: Props) {
  const [agree, setAgree] = useState(false);
  const gender = useAuthStore(s => s.user?.gender);
  const [cut, setCut] = useState<Cut>(gender === 'women' ? 'women' : 'men');
  return (
    <section className="self-start border border-gray-200 p-6 sm:p-8">
      <h2 className="font-headline text-3xl font-black uppercase leading-none tracking-tight">{replaces ? 'Make it again' : 'Make your 3D body'}</h2>
      <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-gray-700">
        From your photo we build your own body in 3D: your face, your build, your pose. In My Fit you then change its clothes like in a game, look from every side, and buy what you like.
      </p>
      <dl className="mt-5 space-y-3 text-sm">
        <div className="flex gap-3">
          <dt className="w-28 shrink-0 font-semibold">In a few minutes</dt>
          <dd className="text-gray-700">You can already see pieces on your photo.</dd>
        </div>
        <div className="flex gap-3">
          <dt className="w-28 shrink-0 font-semibold">In 1 to 2 hours</dt>
          <dd className="text-gray-700">Your 3D body is ready, often sooner. You can close the page meanwhile.</dd>
        </div>
      </dl>
      {say && <p role="alert" className="cf-error mt-5">{say}</p>}
      {hasPhoto ? (
        <>
          <fieldset className="mt-6">
            <legend className="text-sm font-semibold">Your 3D body wears</legend>
            <div className="mt-2 flex w-max border border-gray-900" role="group" aria-label="Your 3D body wears">
              {(['men', 'women'] as const).map(c => (
                <button key={c} type="button" aria-pressed={cut === c} onClick={() => setCut(c)} className={`px-4 py-2 text-sm font-semibold ${cut === c ? 'bg-gray-900 text-surface' : 'bg-surface hover:bg-gray-50'}`}>
                  {c === 'men' ? 'Men’s clothes' : 'Women’s clothes'}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-[13px] text-gray-500">Only pieces cut for {cut}, and unisex pieces, go on it.</p>
          </fieldset>
          <label className="mt-6 flex max-w-xl items-start gap-3 text-sm leading-relaxed text-gray-800">
            <input type="checkbox" checked={agree} onChange={e => setAgree(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-[#e5192b]" />
            This is a photo of me, and I agree that CODED FIT makes a 3D model of my body and face from it. It is made on our own computer, only I can open it, and I can delete it any time.
          </label>
          {replaces && <p className="cf-note mt-4">This uses the photo saved in your profile and replaces your 3D body and everything tried on it.</p>}
          <div className="mt-5 flex flex-wrap gap-3">
            <button type="button" onClick={() => onMake(cut)} disabled={!agree || busy} className="cf-btn cf-btn-primary">
              {busy && <Loader2 size={16} className="animate-spin" />} Make my 3D body
            </button>
            <button type="button" onClick={onNewPhoto} className="cf-btn cf-btn-secondary">Use another photo</button>
            {onBack && <button type="button" onClick={onBack} className="cf-btn cf-btn-secondary">Back</button>}
          </div>
          <p className="mt-3 text-[13px] text-gray-500">
            Made for {profile.heightCm} cm and {profile.weightKg} kg. Best with your whole body in the picture, good light, and arms a little away from the body.
          </p>
        </>
      ) : (
        <button type="button" onClick={onNewPhoto} className="cf-btn cf-btn-primary mt-6">Add a full-length photo</button>
      )}
      {error && <p role="alert" className="cf-error mt-4">{error}</p>}
    </section>
  );
}
