'use client';

import React, { useCallback, useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { Camera, Loader2, Pencil, Ruler, ShieldCheck, Trash2, UserRound } from 'lucide-react';
import { useAuthStore } from '@/store/authStore';
import { syncFitStore } from '@/lib/fitProfile';
import { api, errorMessage, type BodyProfile, type StoreProduct } from '@/services/api';
import { BodyFigure, type GarmentOverlay } from '@/components/visualizer/BodyFigure';
import { FitPreview } from '@/components/visualizer/FitPreview';
import { ScanFlow } from '@/components/visualizer/ScanFlow';

const STAGE_HEIGHT = 'h-[60vh] lg:h-[min(78vh,680px)]';
// three.js only runs in the browser, and only once someone opens the 3D tab.
const BodyTwin3D = dynamic(() => import('@/components/visualizer/BodyTwin3D'), {
  ssr: false,
  loading: () => <div className={`cf-body-stage grid ${STAGE_HEIGHT} place-items-center rounded text-white/60`}><Loader2 className="animate-spin" /></div>
});
import { MeasurementsForm, checkMeasures, FIELDS, SHAPES, type Measures } from '@/components/visualizer/MeasurementsForm';

type Mode = 'view' | 'scan' | 'edit';

const DEFAULTS: Measures = {
  heightCm: '', weightKg: '', chestIn: '', waistIn: '', hipIn: '', shoulderIn: '', sleeveIn: '', inseamIn: '',
  bodyShape: 'rectangle', preferredFit: 'regular'
};

const toMeasures = (p: BodyProfile | null): Measures =>
  p
    ? {
        heightCm: p.heightCm, weightKg: p.weightKg, chestIn: p.chestIn, waistIn: p.waistIn, hipIn: p.hipIn,
        shoulderIn: p.shoulderIn, sleeveIn: p.sleeveIn, inseamIn: p.inseamIn, bodyShape: p.bodyShape, preferredFit: p.preferredFit
      }
    : DEFAULTS;

export default function VisualizerPage() {
  const { isAuthenticated, ready, openLoginModal } = useAuthStore();
  const [profile, setProfile] = useState<BodyProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [mode, setMode] = useState<Mode>('view');
  const [cutoutUrl, setCutoutUrl] = useState('');
  const [imageError, setImageError] = useState('');
  const [overlay, setOverlay] = useState<GarmentOverlay | null>(null);
  const [stagePick, setStagePick] = useState<'outline' | '3d' | null>(null);
  const [selection, setSelection] = useState<{ product: StoreProduct; size: string } | null>(null);
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const { fitProfile } = await api.getBodyProfile();
      setProfile(fitProfile);
      syncFitStore(fitProfile);
      // /fit sends people straight to the method they picked.
      const start = new URLSearchParams(window.location.search).get('start');
      setMode(start === 'edit' || start === 'scan' ? start : fitProfile ? 'view' : 'scan');
    } catch (e) {
      setLoadError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (ready && isAuthenticated) load();
    if (ready && !isAuthenticated) {
      setProfile(null);
      setLoading(false);
    }
  }, [ready, isAuthenticated, load]);

  // The cut-out is private: fetched with the sign-in token into a blob URL.
  const hasPhoto = !!profile?.photo?.hasPhoto;
  const photoStamp = profile?.photo?.uploadedAt;
  useEffect(() => {
    if (!hasPhoto) {
      setCutoutUrl('');
      return;
    }
    let url = '';
    let live = true;
    setImageError('');
    api
      .bodyImage('cutout')
      .then(u => {
        url = u;
        if (live) setCutoutUrl(u);
        else URL.revokeObjectURL(u);
      })
      .catch(e => live && setImageError(errorMessage(e)));
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [hasPhoto, photoStamp]);

  const saved = (p: BodyProfile, message: string) => {
    setProfile(p);
    syncFitStore(p);
    setMode('view');
    setNotice(message);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const onOverlay = useCallback((o: GarmentOverlay | null) => setOverlay(o), []);
  const onSelection = useCallback((s: { product: StoreProduct; size: string } | null) => setSelection(s), []);
  // Without a photo the outline has nothing to draw on, so the 3D twin comes first.
  const stage = stagePick ?? (hasPhoto ? 'outline' : '3d');

  if (!ready || (isAuthenticated && loading)) {
    return (
      <Shell>
        <div className="grid min-h-[40vh] place-items-center text-gray-500">
          <Loader2 className="animate-spin" />
        </div>
      </Shell>
    );
  }

  /* ───────── Signed out ───────── */
  if (!isAuthenticated) {
    return (
      <Shell>
        <section className="grid items-center gap-10 lg:grid-cols-2">
          <div className="cf-body-stage grid aspect-[4/5] place-items-center rounded">
            <div className="cf-pose-guide" aria-hidden="true" />
          </div>
          <div>
            <p className="text-sm font-semibold text-[#e5192b]">Body profile</p>
            <h1 className="mt-2 font-headline text-5xl font-black uppercase leading-[0.95] tracking-tight sm:text-6xl">See clothes on your own outline</h1>
            <p className="mt-4 max-w-md text-[15px] leading-relaxed text-gray-600">
              Add one full-length photo and your height. A body model measures your proportions on your device, cuts out your figure, and shows how each size of a piece would sit on you.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <button type="button" onClick={() => openLoginModal('signin')} className="cf-btn cf-btn-primary">Sign in to start</button>
              <button type="button" onClick={() => openLoginModal('register')} className="cf-btn cf-btn-secondary">Create an account</button>
            </div>
            <p className="mt-4 flex items-center gap-2 text-[13px] text-gray-500">
              <ShieldCheck size={15} /> Your photo is private to your account and you can delete it any time.
            </p>
          </div>
        </section>
      </Shell>
    );
  }

  if (loadError) {
    return (
      <Shell>
        <p className="cf-error">{loadError}</p>
        <button type="button" onClick={load} className="cf-btn cf-btn-dark mt-4">Try again</button>
      </Shell>
    );
  }

  /* ───────── New scan or retake ───────── */
  if (mode === 'scan') {
    return (
      <Shell
        title={profile ? 'New photo' : 'Create your body profile'}
        lead={profile ? 'Your current photo stays until you save the new one.' : 'About a minute: a photo, your height and weight, then a check of the numbers.'}
      >
        <ScanFlow
          initial={toMeasures(profile)}
          hadConsent={!!profile?.consent?.photoProcessing}
          onCancel={profile ? () => setMode('view') : undefined}
          onSaved={p => saved(p, 'Your body profile is saved.')}
        />
        {!profile && (
          <p className="mt-10 text-sm text-gray-600">
            Rather not use a photo?{' '}
            <button type="button" onClick={() => setMode('edit')} className="cf-link">Enter your measurements instead</button>
          </p>
        )}
      </Shell>
    );
  }

  if (mode === 'edit') {
    return (
      <Shell title={profile ? 'Edit measurements' : 'Enter your measurements'} lead="Measure over light clothing with a soft tape. Body measurements are in inches.">
        <EditMeasures profile={profile} onCancel={() => setMode(profile ? 'view' : 'scan')} onSaved={p => saved(p, 'Your measurements are saved.')} />
      </Shell>
    );
  }

  /* ───────── Saved profile ───────── */
  if (!profile) return null;
  const scan = profile.scan;
  const cut = hasPhoto && profile.photo?.cutoutWidth ? { width: profile.photo.cutoutWidth, height: profile.photo.cutoutHeight || 1 } : null;
  return (
    <Shell
      title="Your body profile"
      lead={`Updated ${new Date(profile.updatedAt || Date.now()).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}. Suggested size ${profile.recommendedSize}.`}
      actions={
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => { setNotice(''); setMode('scan'); }} className="cf-btn cf-btn-dark"><Camera size={16} /> {hasPhoto ? 'New photo' : 'Add a photo'}</button>
          <button type="button" onClick={() => { setNotice(''); setMode('edit'); }} className="cf-btn cf-btn-secondary"><Pencil size={16} /> Edit measurements</button>
        </div>
      }
    >
      {notice && <p role="status" className="cf-success cf-fade mb-6">{notice}</p>}

      <div className="grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div className="lg:sticky lg:top-24 lg:self-start">
          <div role="tablist" aria-label="How to see the fit" className="mb-3 grid grid-cols-2 gap-2">
            {([['outline', 'Photo outline'], ['3d', '3D twin']] as const).map(([key, label]) => (
              <button key={key} type="button" role="tab" aria-selected={stage === key} onClick={() => setStagePick(key)} className={`cf-option ${stage === key ? 'is-active' : ''}`}>
                {label}
              </button>
            ))}
          </div>
          {stage === '3d' ? (
            <BodyTwin3D profile={profile} product={selection?.product ?? null} size={selection?.size ?? ''} />
          ) : cut && cutoutUrl ? (
            <BodyFigure
              src={cutoutUrl}
              width={cut.width}
              height={cut.height}
              landmarks={scan?.landmarks}
              bodyTop={scan?.bodyTop}
              bodyBottom={scan?.bodyBottom}
              heightCm={profile.heightCm}
              overlay={overlay}
              className={STAGE_HEIGHT}
            />
          ) : hasPhoto && !imageError ? (
            <div className={`cf-body-stage grid ${STAGE_HEIGHT} place-items-center rounded text-white/60`}><Loader2 className="animate-spin" /></div>
          ) : (
            <div className="cf-body-stage flex h-[50vh] lg:h-[min(60vh,560px)] flex-col items-center justify-center gap-4 rounded p-8 text-center text-white">
              <UserRound size={40} className="text-white/40" />
              <p className="max-w-xs text-sm text-white/80">{imageError || 'Add a full-length photo to see pieces sketched on your own outline.'}</p>
              <button type="button" onClick={() => setMode('scan')} className="cf-btn cf-btn-primary">Add a photo</button>
            </div>
          )}
          {stage === 'outline' && overlay && cut && <p className="mt-2 text-center text-[12px] text-gray-500">Fit sketch, not a photo of the garment.</p>}
        </div>

        <div className="space-y-10">
          <FitPreview profile={profile} cutout={cut} onOverlay={onOverlay} onSelection={onSelection} />

          <section aria-labelledby="measures-title">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="measures-title" className="font-headline text-2xl font-black uppercase tracking-tight">Measurements</h2>
              <span className="text-[12px] text-gray-500">{profile.source === 'photo_scan' ? 'From your photo, checked by you' : 'Entered by you'}</span>
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-px overflow-hidden rounded border border-gray-200 bg-gray-200 sm:grid-cols-4">
              {FIELDS.map(f => (
                <div key={f.key} className="bg-white p-3">
                  <dt className="text-[11px] uppercase tracking-wider text-gray-500">{f.label}</dt>
                  <dd className="mt-1 font-headline text-2xl font-bold tabular-nums">
                    {profile[f.key]}
                    <span className="ml-0.5 text-sm font-normal text-gray-500">{f.unit === 'in' ? '″' : ` ${f.unit}`}</span>
                  </dd>
                </div>
              ))}
            </dl>
            <p className="mt-3 text-[13px] text-gray-600">
              Shape: {SHAPES.find(s => s.id === profile.bodyShape)?.label ?? profile.bodyShape} · Preferred fit: <span className="capitalize">{profile.preferredFit}</span>
              {profile.bmi ? ` · BMI ${profile.bmi}` : ''}
            </p>
            {scan && (
              <p className="mt-2 text-[12px] leading-relaxed text-gray-500">
                Photo quality {scan.quality.score}/100. Measurements from a photo are estimates, not medical or guaranteed figures.
              </p>
            )}
          </section>

          <PrivacyPanel
            profile={profile}
            onChanged={p => {
              setOverlay(null);
              if (p) saved(p, 'Your photo and its analysis are deleted.');
              else {
                setProfile(null);
                setMode('scan');
                setNotice('');
              }
            }}
          />
        </div>
      </div>
    </Shell>
  );
}

function Shell({ title, lead, actions, children }: { title?: string; lead?: string; actions?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
      {title && (
        <header className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-gray-200 pb-6">
          <div>
            <p className="flex items-center gap-2 text-sm font-semibold text-[#e5192b]"><Ruler size={15} /> Body profile</p>
            <h1 className="mt-2 font-headline text-4xl font-black uppercase leading-none tracking-tight sm:text-5xl">{title}</h1>
            {lead && <p className="mt-3 max-w-xl text-[15px] text-gray-600">{lead}</p>}
          </div>
          {actions}
        </header>
      )}
      {children}
    </div>
  );
}

function EditMeasures({ profile, onCancel, onSaved }: { profile: BodyProfile | null; onCancel: () => void; onSaved: (p: BodyProfile) => void }) {
  const [values, setValues] = useState<Measures>(toMeasures(profile));
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const problem = checkMeasures(values);
    if (problem) return setError(problem);
    setSaving(true);
    setError('');
    try {
      const { fitProfile } = await api.saveFitProfile({ ...values, source: profile?.source === 'photo_scan' ? 'photo_scan' : 'manual' });
      onSaved(fitProfile);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };
  return (
    <form onSubmit={submit} className="max-w-2xl space-y-6">
      <MeasurementsForm value={values} onChange={setValues} />
      {error && <p role="alert" className="cf-error">{error}</p>}
      <div className="flex flex-wrap gap-3">
        <button type="submit" disabled={saving} className="cf-btn cf-btn-primary">{saving ? 'Saving…' : 'Save measurements'}</button>
        <button type="button" onClick={onCancel} className="cf-btn cf-btn-secondary">Cancel</button>
      </div>
    </form>
  );
}

function PrivacyPanel({ profile, onChanged }: { profile: BodyProfile; onChanged: (p: BodyProfile | null) => void }) {
  const [confirm, setConfirm] = useState<'' | 'photo' | 'all'>('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const hasPhoto = !!profile.photo?.hasPhoto;

  const run = async () => {
    setBusy(true);
    setError('');
    try {
      if (confirm === 'photo') onChanged((await api.deleteBodyScan()).fitProfile);
      else {
        await api.deleteBodyProfile();
        onChanged(null);
      }
      setConfirm('');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="privacy-title" className="rounded border border-gray-200 p-5">
      <h2 id="privacy-title" className="flex items-center gap-2 font-semibold"><ShieldCheck size={17} /> Your photo and data</h2>
      <p className="mt-2 text-[13px] leading-relaxed text-gray-600">
        {hasPhoto
          ? `Your photo and cut-out are stored privately and open only when you are signed in. You agreed to photo processing on ${new Date(profile.consent?.acceptedAt || profile.photo?.uploadedAt || Date.now()).toLocaleDateString('en-IN')}.`
          : 'No photo is stored. Your measurements are saved to your account.'}
      </p>
      {confirm ? (
        <div className="cf-fade mt-4 rounded bg-gray-50 p-4">
          <p className="text-sm text-gray-900">
            {confirm === 'photo'
              ? 'Delete your photo, cut-out and pose data? Your measurements stay. This can’t be undone.'
              : 'Delete your whole body profile, photo included? This can’t be undone.'}
          </p>
          <div className="mt-3 flex gap-2">
            <button type="button" onClick={run} disabled={busy} className="cf-btn cf-btn-primary">{busy ? 'Deleting…' : 'Delete'}</button>
            <button type="button" onClick={() => setConfirm('')} disabled={busy} className="cf-btn cf-btn-secondary">Keep it</button>
          </div>
        </div>
      ) : (
        <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm">
          {hasPhoto && (
            <button type="button" onClick={() => setConfirm('photo')} className="inline-flex items-center gap-1.5 text-gray-700 hover:text-[#e5192b]"><Trash2 size={14} /> Delete photo</button>
          )}
          <button type="button" onClick={() => setConfirm('all')} className="inline-flex items-center gap-1.5 text-gray-700 hover:text-[#e5192b]"><Trash2 size={14} /> Delete body profile</button>
        </div>
      )}
      {error && <p role="alert" className="cf-error mt-3">{error}</p>}
    </section>
  );
}
