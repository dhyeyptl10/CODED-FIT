'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Loader2, ShieldCheck, Trash2 } from 'lucide-react';
import { api, type BodyProfile } from '@/services/api';
import { useAvatar, usePictures } from '@/lib/avatar/useAvatar';
import { AvatarStart } from './AvatarStart';
import { AvatarView, STAGE, type View } from './AvatarView';

const COLUMNS = 'grid gap-10 lg:grid-cols-2';

interface Props {
  profile: BodyProfile;
  hasPhoto: boolean;
  onNewPhoto: () => void;
  /** The rest of the right-hand column: measurements and privacy. */
  children: React.ReactNode;
}

/** My profile: only you, as on your photo, in 3D. Clothes to try and buy are in My Fit. */
export default function My3D({ profile, hasPhoto, onNewPhoto, children }: Props) {
  const { avatar, error, busy, run, change } = useAvatar();
  const [view, setView] = useState<View>('3d');
  const [again, setAgain] = useState(false);
  const [sure, setSure] = useState(false);
  const pictures = usePictures(avatar?.hasPhoto ? ['photo.jpg'] : []);

  if (avatar === undefined) return <div className={`${STAGE} grid place-items-center text-gray-500`}><Loader2 className="animate-spin" /></div>;
  if (!avatar || avatar.state === 'failed' || again) {
    return (
      <div className={COLUMNS}>
        <AvatarStart
          say={avatar?.state === 'failed' ? avatar.say : ''}
          replaces={!!avatar && avatar.state !== 'failed'}
          hasPhoto={hasPhoto}
          profile={profile}
          busy={busy === 'make'}
          error={error}
          onNewPhoto={onNewPhoto}
          onBack={again ? () => setAgain(false) : undefined}
          onMake={cut => run('make', async () => { const r = await api.createAvatar({ heightCm: profile.heightCm, weightKg: profile.weightKg, cut }); setAgain(false); return r; })}
        />
        <div className="space-y-10">{children}</div>
      </div>
    );
  }
  return (
    <div className={COLUMNS}>
      <div className="lg:sticky lg:top-24 lg:self-start">
        <AvatarView
          avatar={avatar}
          outfit={avatar.files}
          picture={{ url: pictures['photo.jpg'] || '', alt: 'You, cut out of your photo' }}
          view={view}
          onView={setView}
          onChange={change}
          meanwhile="You can close this page and come back, or already try pieces on your photo in My Fit."
        />
      </div>
      <div className="space-y-10">
        {error && <p role="alert" className="cf-error">{error}</p>}
        <section aria-labelledby="my3d-next" className="bg-gray-900 p-6 text-surface">
          <h2 id="my3d-next" className="font-headline text-2xl font-black uppercase leading-none tracking-tight">Dress it in My Fit</h2>
          <p className="mt-2 max-w-md text-[15px] leading-relaxed text-white/80">Every piece of the store, on this body, in your size.</p>
          <Link href="/fit" className="cf-btn cf-btn-primary mt-5">Try on clothes <ArrowRight size={16} /></Link>
        </section>
        {children}
        <section aria-labelledby="my3d-data" className="border border-gray-200 p-5">
          <h2 id="my3d-data" className="flex items-center gap-2 font-semibold"><ShieldCheck size={17} /> Your 3D body</h2>
          <p className="mt-2 text-[13px] leading-relaxed text-gray-600">
            Made on our own computer and opened only for you. Deleting removes the 3D body, the cut-out it was made from and everything tried on it.
          </p>
          {sure ? (
            <div role="alertdialog" aria-label="Delete your 3D body?" className="cf-fade mt-4 bg-gray-50 p-4">
              <p className="text-sm">Delete your 3D body and everything tried on it? This can’t be undone.</p>
              <div className="mt-3 flex gap-2">
                <button type="button" disabled={busy === 'delete'} onClick={() => run('delete', async () => { await api.deleteAvatar(); setSure(false); return { avatar: null }; })} className="cf-btn cf-btn-primary">{busy === 'delete' ? 'Deleting…' : 'Delete'}</button>
                <button type="button" onClick={() => setSure(false)} className="cf-btn cf-btn-secondary">Keep it</button>
              </div>
            </div>
          ) : (
            <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm">
              <button type="button" onClick={() => setAgain(true)} className="text-gray-700 hover:text-gray-900">Make it again</button>
              <button type="button" onClick={() => setSure(true)} className="inline-flex items-center gap-1.5 text-gray-700 hover:text-[#e5192b]"><Trash2 size={14} /> Delete my 3D body</button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
