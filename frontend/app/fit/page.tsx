'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, Camera, CheckCircle2, Loader2, Ruler, Shirt } from 'lucide-react';
import { useAuthStore } from '@/store/authStore';
import { api, errorMessage, type BodyProfile } from '@/services/api';
import {
  SHIRT_FIELDS, SOURCE_LABEL, checkShirt, shirtToProfile, syncFitStore,
  type ShirtFit, type ShirtMeasures
} from '@/lib/fitProfile';

type Step = 'summary' | 'choose' | 'shirt';

const EMPTY: ShirtMeasures = { chestFlat: '', waistFlat: '', shoulderIn: '', sleeveIn: '', lengthIn: '', collarIn: '' };
const FITS: { id: ShirtFit; label: string; note: string }[] = [
  { id: 'slim', label: 'Slim', note: 'Close to the body' },
  { id: 'regular', label: 'Regular', note: 'Easy, classic room' },
  { id: 'relaxed', label: 'Relaxed', note: 'Loose and roomy' }
];
const STEPS = ['Measure once', 'Save your fit', 'Customize', 'Order', 'Reorder'];

const num = (v: string): number | '' => (v === '' ? '' : Number(v));

export default function FitPage() {
  const { isAuthenticated, ready, openLoginModal } = useAuthStore();
  const [profile, setProfile] = useState<BodyProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [step, setStep] = useState<Step>('choose');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const { fitProfile } = await api.getBodyProfile();
      setProfile(fitProfile);
      syncFitStore(fitProfile);
      setStep(fitProfile ? 'summary' : 'choose');
    } catch (e) {
      setLoadError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (ready && isAuthenticated) load();
    if (ready && !isAuthenticated) setLoading(false);
  }, [ready, isAuthenticated, load]);

  if (!ready || (isAuthenticated && loading)) {
    return <Shell><div className="grid min-h-[40vh] place-items-center text-gray-500"><Loader2 className="animate-spin" /></div></Shell>;
  }

  if (!isAuthenticated) {
    return (
      <Shell>
        <Intro />
        <div className="mt-8 flex flex-wrap gap-3">
          <button type="button" onClick={() => openLoginModal('register')} className="cf-btn cf-btn-primary">Create an account to start</button>
          <button type="button" onClick={() => openLoginModal('signin')} className="cf-btn cf-btn-secondary">Sign in</button>
        </div>
        <p className="mt-4 text-[13px] text-gray-500">Your fit is saved to your account, so you only measure once.</p>
      </Shell>
    );
  }

  if (loadError) {
    return (
      <Shell>
        <div className="cf-error" role="alert">{loadError}</div>
        <button type="button" className="cf-btn cf-btn-dark mt-4" onClick={load}>Try again</button>
      </Shell>
    );
  }

  return (
    <Shell>
      {notice && <div className="cf-success mb-6" role="status">{notice}</div>}
      {step === 'summary' && profile && <Summary profile={profile} onUpdate={() => { setNotice(''); setStep('choose'); }} />}
      {step === 'choose' && <Choose hasProfile={!!profile} onShirt={() => setStep('shirt')} onBack={profile ? () => setStep('summary') : undefined} />}
      {step === 'shirt' && (
        <ShirtForm
          profile={profile}
          onCancel={() => setStep(profile ? 'summary' : 'choose')}
          onSaved={p => {
            setProfile(p);
            syncFitStore(p);
            setStep('summary');
            setNotice('Your fit is saved. Every order from now on starts from it.');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        />
      )}
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">{children}</div>;
}

function Intro() {
  return (
    <>
      <p className="cf-kicker">Your fit profile</p>
      <h1 className="mt-2 font-headline text-5xl font-black uppercase leading-[0.95] tracking-tight sm:text-6xl">Measure once.<br />Fit every time.</h1>
      <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-gray-600">
        Save your fit one time. Every shirt you customize is then cut from it, and reordering takes one click.
      </p>
      <ol className="mt-6 flex flex-wrap gap-2 text-[12px] font-semibold uppercase tracking-wider">
        {STEPS.map((s, i) => (
          <li key={s} className="flex items-center gap-2 border border-black/15 px-3 py-2"><span className="text-[#e5192b]">{i + 1}</span>{s}</li>
        ))}
      </ol>
    </>
  );
}

function Summary({ profile, onUpdate }: { profile: BodyProfile; onUpdate: () => void }) {
  const g = profile.source === 'reference_garment' ? profile.referenceGarment : undefined;
  const rows: [string, string][] = g
    ? [
        ['Chest (shirt)', `${g.chestIn}″`], ['Shoulder', `${g.shoulderIn}″`], ['Sleeve', `${g.sleeveIn}″`], ['Length', `${g.lengthIn}″`],
        ...(g.waistIn ? [['Waist (shirt)', `${g.waistIn}″`] as [string, string]] : []),
        ...(g.collarIn ? [['Collar', `${g.collarIn}″`] as [string, string]] : [])
      ]
    : [['Chest', `${profile.chestIn}″`], ['Waist', `${profile.waistIn}″`], ['Shoulder', `${profile.shoulderIn}″`], ['Sleeve', `${profile.sleeveIn}″`]];
  const updated = profile.updatedAt ? new Date(profile.updatedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '';

  return (
    <section className="cf-panel">
      <div className="flex items-start gap-3">
        <CheckCircle2 className="mt-1 shrink-0 text-emerald-600" size={28} />
        <div>
          <h1 className="font-headline text-3xl font-black uppercase tracking-tight sm:text-4xl">Your fit is saved</h1>
          <p className="mt-1 text-sm text-gray-600">
            {SOURCE_LABEL[profile.source] || 'Saved measurements'} · {profile.preferredFit} fit{updated ? ` · updated ${updated}` : ''}
          </p>
        </div>
      </div>
      <dl className="mt-6 grid grid-cols-2 gap-px overflow-hidden border border-black/10 bg-black/10 sm:grid-cols-3">
        {rows.map(([k, v]) => (
          <div key={k} className="bg-white p-4"><dt className="text-xs uppercase tracking-wider text-gray-500">{k}</dt><dd className="mt-1 text-2xl font-black">{v}</dd></div>
        ))}
      </dl>
      <div className="mt-6 flex flex-wrap gap-3">
        <Link href="/bespoke?mode=tailoring" className="cf-btn cf-btn-primary">Design my shirt <ArrowRight size={16} /></Link>
        <button type="button" onClick={onUpdate} className="cf-btn cf-btn-secondary">Update my fit</button>
      </div>
    </section>
  );
}

function Choose({ hasProfile, onShirt, onBack }: { hasProfile: boolean; onShirt: () => void; onBack?: () => void }) {
  const cards = [
    {
      icon: Shirt, title: 'Measure your best shirt', tag: 'Recommended · most accurate',
      body: 'Lay a shirt that already fits you well on a table and measure it with a tape. Takes about 5 minutes.',
      action: <button type="button" onClick={onShirt} className="cf-btn cf-btn-primary w-full">Start <ArrowRight size={16} /></button>
    },
    {
      icon: Ruler, title: 'Enter body measurements', tag: 'If you know them',
      body: 'Type your chest, waist, shoulder and sleeve. Best if a tailor measured you recently.',
      action: <Link href="/visualizer?start=edit" className="cf-btn cf-btn-secondary w-full">Enter measurements</Link>
    },
    {
      icon: Camera, title: 'Photo scan', tag: 'Beta',
      body: 'One full-length photo and your height. Quick, but less precise than a tape: check the numbers it suggests.',
      action: <Link href="/visualizer?start=scan" className="cf-btn cf-btn-secondary w-full">Try the scan</Link>
    }
  ];
  return (
    <>
      {hasProfile ? (
        <>
          <p className="cf-kicker">Update your fit</p>
          <h1 className="mt-2 font-headline text-4xl font-black uppercase tracking-tight sm:text-5xl">How do you want to measure?</h1>
        </>
      ) : <Intro />}
      <div className="mt-8 grid gap-4 md:grid-cols-3">
        {cards.map(c => (
          <article key={c.title} className="cf-panel flex flex-col">
            <c.icon size={26} />
            <p className={`mt-4 text-[11px] font-bold uppercase tracking-widest ${c.tag === 'Beta' ? 'text-gray-500' : 'text-[#e5192b]'}`}>{c.tag}</p>
            <h2 className="mt-1 text-xl font-black uppercase leading-tight">{c.title}</h2>
            <p className="mt-2 flex-1 text-sm leading-relaxed text-gray-600">{c.body}</p>
            <div className="mt-5">{c.action}</div>
          </article>
        ))}
      </div>
      {onBack && <button type="button" onClick={onBack} className="cf-link mt-6 text-sm underline">Keep my saved fit</button>}
    </>
  );
}

function ShirtForm({ profile, onCancel, onSaved }: { profile: BodyProfile | null; onCancel: () => void; onSaved: (p: BodyProfile) => void }) {
  const g = profile?.referenceGarment;
  const [m, setM] = useState<ShirtMeasures>(
    g ? { chestFlat: g.chestIn / 2, waistFlat: g.waistIn ? g.waistIn / 2 : '', shoulderIn: g.shoulderIn, sleeveIn: g.sleeveIn, lengthIn: g.lengthIn, collarIn: g.collarIn ?? '' } : EMPTY
  );
  const [fit, setFit] = useState<ShirtFit>(profile && profile.preferredFit !== 'oversized' ? profile.preferredFit : 'regular');
  const [height, setHeight] = useState<number | ''>(profile?.heightCm ?? '');
  const [weight, setWeight] = useState<number | ''>(profile?.weightKg ?? '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const problem = checkShirt(m)
      || (!profile && (height === '' || height < 120 || height > 230) ? 'Add your height (120–230 cm).' : '')
      || (!profile && (weight === '' || weight < 35 || weight > 200) ? 'Add your weight (35–200 kg).' : '');
    if (problem) { setError(problem); return; }
    setError('');
    setSaving(true);
    try {
      const { body, referenceGarment } = shirtToProfile(m, fit);
      const payload: Record<string, unknown> = { ...body, source: 'reference_garment', referenceGarment };
      if (height !== '') payload.heightCm = height;
      if (weight !== '') payload.weightKg = weight;
      const { fitProfile } = await api.saveFitProfile(payload);
      onSaved(fitProfile);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate>
      <p className="cf-kicker">Measure your best shirt</p>
      <h1 className="mt-2 font-headline text-4xl font-black uppercase tracking-tight sm:text-5xl">Your favourite shirt, in numbers</h1>
      <div className="cf-note mt-5">
        Pick the shirt that fits you best. Button it, lay it flat on a table, smooth it out, and measure in inches.
        We save the shirt’s own numbers, so your shirts can be cut from a fit you already know works.
      </div>

      <fieldset className="mt-8">
        <legend className="cf-label mb-3">How does this shirt fit you?</legend>
        <div className="grid gap-3 sm:grid-cols-3">
          {FITS.map(f => (
            <label key={f.id} className={`cf-option ${fit === f.id ? 'is-active' : ''}`}>
              <input type="radio" name="fit" value={f.id} checked={fit === f.id} onChange={() => setFit(f.id)} className="mt-1" />
              <span><strong className="block text-sm">{f.label}</strong><span className="text-xs text-gray-500">{f.note}</span></span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="mt-8 grid gap-5 sm:grid-cols-2">
        {SHIRT_FIELDS.map(f => (
          <label key={f.key} className="cf-field">
            <span className="cf-label">{f.label} (inches){f.optional ? ' · optional' : ''}</span>
            <input
              className="cf-input" type="number" inputMode="decimal" step="0.25" min={f.min} max={f.max}
              value={m[f.key]} onChange={e => setM({ ...m, [f.key]: num(e.target.value) })}
            />
            <span className="text-xs leading-snug text-gray-500">{f.hint}</span>
          </label>
        ))}
      </div>

      {!profile && (
        <div className="mt-8 grid gap-5 sm:grid-cols-2">
          <label className="cf-field">
            <span className="cf-label">Your height (cm)</span>
            <input className="cf-input" type="number" inputMode="numeric" value={height} onChange={e => setHeight(num(e.target.value))} />
          </label>
          <label className="cf-field">
            <span className="cf-label">Your weight (kg)</span>
            <input className="cf-input" type="number" inputMode="numeric" value={weight} onChange={e => setWeight(num(e.target.value))} />
          </label>
        </div>
      )}

      {error && <div className="cf-error mt-6" role="alert">{error}</div>}
      <div className="mt-8 flex flex-wrap gap-3">
        <button type="submit" className="cf-btn cf-btn-primary" disabled={saving}>{saving ? <Loader2 className="animate-spin" size={16} /> : null} Save my fit</button>
        <button type="button" className="cf-btn cf-btn-secondary" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
