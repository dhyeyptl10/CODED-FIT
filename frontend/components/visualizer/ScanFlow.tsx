'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Camera, Check, ImageUp, Loader2, ShieldCheck, X } from 'lucide-react';
import { api, errorMessage, type BodyProfile } from '@/services/api';
import { scanBody, warmUpScanner, ScanError, type ScanResult, type ScanStage } from '@/lib/bodyScan';
import { BodyFigure } from './BodyFigure';
import { MeasurementsForm, checkMeasures, type Measures } from './MeasurementsForm';

const STAGES: { id: ScanStage; label: string }[] = [
  { id: 'preparing', label: 'Preparing your photo' },
  { id: 'loading-model', label: 'Loading the body model' },
  { id: 'detecting', label: 'Finding your pose and outline' },
  { id: 'measuring', label: 'Estimating measurements' },
  { id: 'cutting-out', label: 'Cutting out your figure' }
];

const TIPS = [
  'Your whole body, head to feet, facing the camera',
  'Fitted clothes, so the outline follows your body',
  'Arms a little away from your sides',
  'A plain wall behind you and even light',
  'Camera at waist height, 2–3 metres away'
];

interface Props {
  initial: Measures;
  hadConsent: boolean;
  onCancel?: () => void;
  onSaved: (p: BodyProfile) => void;
}

type Step = 'consent' | 'photo' | 'processing' | 'review';

export function ScanFlow({ initial, hadConsent, onCancel, onSaved }: Props) {
  const [step, setStep] = useState<Step>(hadConsent ? 'photo' : 'consent');
  const [consent, setConsent] = useState(hadConsent);
  const [person, setPerson] = useState({ heightCm: initial.heightCm, weightKg: initial.weightKg });
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  const [stage, setStage] = useState<ScanStage>('preparing');
  const [result, setResult] = useState<ScanResult | null>(null);
  const [values, setValues] = useState<Measures>(initial);
  const [showPoints, setShowPoints] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);
  useEffect(() => () => {
    if (result) URL.revokeObjectURL(result.cutoutUrl);
  }, [result]);
  useEffect(() => {
    if (consent) warmUpScanner();
  }, [consent]);

  const pick = (f?: File | null) => {
    setError('');
    if (!f) return;
    if (!f.type.startsWith('image/') && !/\.(heic|heif)$/i.test(f.name)) {
      setError('Choose a photo (JPG, PNG or HEIC).');
      return;
    }
    setFile(f);
    setPreview(URL.createObjectURL(f));
  };

  const analyse = async () => {
    setError('');
    const h = Number(person.heightCm);
    const w = Number(person.weightKg);
    if (!(h >= 120 && h <= 230)) return setError('Add your height between 120 and 230 cm. It sets the scale for the photo.');
    if (!(w >= 35 && w <= 200)) return setError('Add your weight between 35 and 200 kg.');
    if (!file) return setError('Choose a photo first.');
    setStep('processing');
    try {
      const r = await scanBody(file, { heightCm: h, weightKg: w }, setStage);
      setResult(r);
      setValues({ ...values, heightCm: h, weightKg: w, ...r.estimates, bodyShape: r.bodyShape });
      setStep('review');
    } catch (e) {
      setError(e instanceof ScanError ? e.message : `The photo could not be processed. ${errorMessage(e)}`);
      setStep('photo');
    }
  };

  const save = async () => {
    if (!result) return;
    const problem = checkMeasures(values);
    if (problem) return setError(problem);
    setSaving(true);
    setError('');
    try {
      const form = new FormData();
      form.append('consent', 'true');
      form.append('photo', result.photo, 'photo.jpg');
      form.append('cutout', result.cutout, result.cutout.type === 'image/webp' ? 'cutout.webp' : 'cutout.png');
      form.append('scan', JSON.stringify({
        model: result.model,
        landmarks: result.landmarks,
        bodyTop: result.bodyTop,
        bodyBottom: result.bodyBottom,
        quality: result.quality,
        estimates: result.estimates
      }));
      form.append('profile', JSON.stringify(values));
      const { fitProfile } = await api.saveBodyScan(form);
      onSaved(fitProfile);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  /* ───────── Consent ───────── */
  if (step === 'consent') {
    return (
      <section className="cf-panel cf-fade mx-auto max-w-2xl">
        <ShieldCheck className="text-[#e5192b]" size={28} />
        <h2 className="mt-4 font-headline text-3xl font-black uppercase tracking-tight">Before you add a photo</h2>
        <ul className="mt-5 space-y-3 text-[15px] leading-relaxed text-gray-700">
          <li>Your photo is analysed <strong>on this device</strong>, in your browser, by Google’s MediaPipe body model. It is not sent to any AI company.</li>
          <li>If you save, the photo and your cut-out figure are stored on CODED FIT’s server. Only you can open them, after signing in. They have no public link.</li>
          <li>We use them only to show your outline and estimate your size. We don’t share them or use them to train models.</li>
          <li>Measurements from a photo are estimates. Check them with a tape measure; they are not medical or guaranteed figures.</li>
          <li>You can delete the photo, or your whole body profile, at any time.</li>
        </ul>
        <label className="mt-6 flex cursor-pointer items-start gap-3 rounded border border-gray-200 p-4">
          <input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} className="mt-0.5 h-5 w-5 accent-[#e5192b]" />
          <span className="text-sm text-gray-800">I agree to CODED FIT processing and storing my body photo as described above.</span>
        </label>
        <div className="mt-6 flex flex-wrap gap-3">
          <button type="button" disabled={!consent} onClick={() => setStep('photo')} className="cf-btn cf-btn-primary">
            Continue
          </button>
          {onCancel && (
            <button type="button" onClick={onCancel} className="cf-btn cf-btn-secondary">
              Cancel
            </button>
          )}
        </div>
      </section>
    );
  }

  /* ───────── Processing ───────── */
  if (step === 'processing') {
    const at = STAGES.findIndex(s => s.id === stage);
    return (
      <section className="cf-panel cf-fade mx-auto max-w-xl" aria-live="polite">
        <h2 className="font-headline text-3xl font-black uppercase tracking-tight">Reading your photo</h2>
        <p className="mt-2 text-sm text-gray-600">This runs on your device. The first time, the body model (about 9 MB) has to download.</p>
        <ol className="mt-6 space-y-3">
          {STAGES.map((s, i) => (
            <li key={s.id} className={`flex items-center gap-3 text-[15px] ${i > at ? 'text-gray-400' : 'text-gray-900'}`}>
              <span className={`grid h-6 w-6 place-items-center rounded-full border ${i < at ? 'border-[#111] bg-[#111] text-white' : i === at ? 'border-[#e5192b] text-[#e5192b]' : 'border-gray-300'}`}>
                {i < at ? <Check size={13} /> : i === at ? <Loader2 size={13} className="animate-spin" /> : null}
              </span>
              {s.label}
            </li>
          ))}
        </ol>
      </section>
    );
  }

  /* ───────── Review ───────── */
  if (step === 'review' && result) {
    const q = result.quality;
    return (
      <section className="cf-fade grid gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div>
          <BodyFigure
            src={result.cutoutUrl}
            width={result.cutoutWidth}
            height={result.cutoutHeight}
            landmarks={result.landmarks}
            bodyTop={result.bodyTop}
            bodyBottom={result.bodyBottom}
            heightCm={Number(values.heightCm) || Number(person.heightCm)}
            showPoints={showPoints}
            className="h-[min(72vh,640px)]"
          />
          <label className="mt-3 flex items-center gap-2 text-sm text-gray-700">
            <input type="checkbox" checked={showPoints} onChange={e => setShowPoints(e.target.checked)} className="accent-[#e5192b]" />
            Show the points the model found
          </label>
        </div>

        <div className="space-y-6">
          <div>
            <h2 className="font-headline text-3xl font-black uppercase tracking-tight">Check your measurements</h2>
            <p className="mt-2 text-sm text-gray-600">
              These are estimated from your photo and height. Correct anything you know from a tape measure, then save.
            </p>
          </div>

          <div className="rounded border border-gray-200 p-4">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold">Photo quality</span>
              <span className="font-mono text-sm tabular-nums">{q.score}/100</span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-gray-100">
              <div className="h-full rounded-full" style={{ width: `${q.score}%`, background: q.score >= 75 ? '#111' : q.score >= 50 ? '#b7791f' : '#e5192b' }} />
            </div>
            {q.warnings.length > 0 ? (
              <ul className="mt-3 space-y-1.5 text-[13px] text-gray-700">
                {q.warnings.map(w => (
                  <li key={w} className="flex gap-2"><span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#e5192b]" />{w}</li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-[13px] text-gray-700">Clear photo: the whole body, facing the camera, with a clean outline.</p>
            )}
          </div>

          <MeasurementsForm
            value={values}
            onChange={setValues}
            estimated={result.estimates}
            sourceLabel={Object.fromEntries(Object.entries(result.sources).map(([k, v]) => [k, v === 'photo' ? 'From photo' : 'From height & weight']))}
          />

          {error && <p role="alert" className="cf-error">{error}</p>}
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={save} disabled={saving} className="cf-btn cf-btn-primary">
              {saving ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
              {saving ? 'Saving…' : 'Save body profile'}
            </button>
            <button type="button" onClick={() => { setResult(null); setStep('photo'); }} disabled={saving} className="cf-btn cf-btn-secondary">
              Use another photo
            </button>
          </div>
        </div>
      </section>
    );
  }

  /* ───────── Photo ───────── */
  return (
    <section className="cf-fade grid gap-8 lg:grid-cols-2">
      <div>
        <div className="cf-body-stage relative grid aspect-[3/4] max-h-[50vh] w-full sm:max-h-[62vh] place-items-center overflow-hidden rounded">
          {preview ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={preview} alt="The photo you chose" className="h-full w-full object-contain" />
              <button type="button" onClick={() => { setFile(null); setPreview(''); }} className="absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-full bg-surface/90 text-gray-900" aria-label="Remove photo">
                <X size={16} />
              </button>
            </>
          ) : (
            <div className="cf-pose-guide" aria-hidden="true" />
          )}
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <button type="button" onClick={() => cameraRef.current?.click()} className="cf-btn cf-btn-dark">
            <Camera size={16} /> Take a photo
          </button>
          <button type="button" onClick={() => galleryRef.current?.click()} className="cf-btn cf-btn-secondary">
            <ImageUp size={16} /> Choose a photo
          </button>
          <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={e => { pick(e.target.files?.[0]); e.target.value = ''; }} />
          <input ref={galleryRef} type="file" accept="image/*,.heic,.heif" className="hidden" onChange={e => { pick(e.target.files?.[0]); e.target.value = ''; }} />
        </div>
      </div>

      <div className="space-y-6">
        <div>
          <h2 className="font-headline text-3xl font-black uppercase tracking-tight">Add a full-length photo</h2>
          <p className="mt-2 text-sm text-gray-600">Ask someone to take it, or use a timer. For the best result:</p>
          <ul className="mt-4 space-y-2 text-[15px] text-gray-800">
            {TIPS.map(t => (
              <li key={t} className="flex gap-3"><Check size={16} className="mt-1 shrink-0 text-[#e5192b]" />{t}</li>
            ))}
          </ul>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <label className="cf-field">
            <span className="cf-label">Height</span>
            <span className="relative block">
              <input type="number" inputMode="numeric" min={120} max={230} value={person.heightCm} onChange={e => setPerson({ ...person, heightCm: e.target.value === '' ? '' : Number(e.target.value) })} className="cf-input pr-10" />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-gray-400">cm</span>
            </span>
            <span className="mt-1 block text-[11px] text-gray-500">Sets the scale for every measurement</span>
          </label>
          <label className="cf-field">
            <span className="cf-label">Weight</span>
            <span className="relative block">
              <input type="number" inputMode="decimal" min={35} max={200} value={person.weightKg} onChange={e => setPerson({ ...person, weightKg: e.target.value === '' ? '' : Number(e.target.value) })} className="cf-input pr-10" />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-gray-400">kg</span>
            </span>
          </label>
        </div>

        {error && <p role="alert" className="cf-error">{error}</p>}
        <div className="flex flex-wrap gap-3">
          <button type="button" onClick={analyse} disabled={!file} className="cf-btn cf-btn-primary">
            Measure from photo
          </button>
          {onCancel && (
            <button type="button" onClick={onCancel} className="cf-btn cf-btn-secondary">
              Cancel
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
