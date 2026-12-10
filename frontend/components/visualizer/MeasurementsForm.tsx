'use client';

import React from 'react';
import type { BodyShape } from '@/services/api';

export type MeasureKey = 'heightCm' | 'weightKg' | 'chestIn' | 'waistIn' | 'hipIn' | 'shoulderIn' | 'sleeveIn' | 'inseamIn';
export type Measures = Record<MeasureKey, number | ''> & { bodyShape: BodyShape; preferredFit: 'slim' | 'regular' | 'relaxed' | 'oversized' };

export const FIELDS: { key: MeasureKey; label: string; unit: 'cm' | 'kg' | 'in'; min: number; max: number; step: number; hint?: string }[] = [
  { key: 'heightCm', label: 'Height', unit: 'cm', min: 120, max: 230, step: 1, hint: 'Without shoes' },
  { key: 'weightKg', label: 'Weight', unit: 'kg', min: 35, max: 200, step: 0.5 },
  { key: 'chestIn', label: 'Chest', unit: 'in', min: 25, max: 65, step: 0.5, hint: 'Fullest part, under the arms' },
  { key: 'waistIn', label: 'Waist', unit: 'in', min: 20, max: 60, step: 0.5, hint: 'Narrowest part' },
  { key: 'hipIn', label: 'Hips', unit: 'in', min: 25, max: 65, step: 0.5, hint: 'Fullest part of the seat' },
  { key: 'shoulderIn', label: 'Shoulders', unit: 'in', min: 12, max: 30, step: 0.5, hint: 'Point to point, across the back' },
  { key: 'sleeveIn', label: 'Sleeve', unit: 'in', min: 15, max: 40, step: 0.5, hint: 'Shoulder point to wrist' },
  { key: 'inseamIn', label: 'Inseam', unit: 'in', min: 20, max: 42, step: 0.5, hint: 'Crotch to ankle' }
];

export const SHAPES: { id: BodyShape; label: string }[] = [
  { id: 'athletic', label: 'Athletic' },
  { id: 'rectangle', label: 'Straight' },
  { id: 'inverted_triangle', label: 'Broad shoulders' },
  { id: 'hourglass', label: 'Balanced curves' },
  { id: 'pear', label: 'Fuller hips' },
  { id: 'plus', label: 'Fuller figure' }
];

export const FIT_PREFS = ['slim', 'regular', 'relaxed', 'oversized'] as const;

/** Returns the first problem with the values, or ''. */
export function checkMeasures(m: Measures): string {
  for (const f of FIELDS) {
    const v = m[f.key];
    if (v === '' || !Number.isFinite(v)) return `Add your ${f.label.toLowerCase()}.`;
    if (v < f.min || v > f.max) return `${f.label} must be between ${f.min} and ${f.max} ${f.unit === 'in' ? 'inches' : f.unit}.`;
  }
  return '';
}

interface Props {
  value: Measures;
  onChange: (m: Measures) => void;
  /** Keys that came from the photo, marked so the person knows to check them. */
  estimated?: Partial<Record<MeasureKey, number>>;
  /** Label for an unedited estimate, per key. Defaults to “From photo”. */
  sourceLabel?: Partial<Record<MeasureKey, string>>;
  only?: MeasureKey[];
}

export function MeasurementsForm({ value, onChange, estimated, sourceLabel, only }: Props) {
  const set = (k: MeasureKey, raw: string) => onChange({ ...value, [k]: raw === '' ? '' : Number(raw) });
  const fields = only ? FIELDS.filter(f => only.includes(f.key)) : FIELDS;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-x-4 gap-y-4">
        {fields.map(f => {
          const est = estimated?.[f.key];
          const v = value[f.key];
          return (
            <label key={f.key} className="cf-field">
              <span className="cf-label flex items-center justify-between gap-2">
                <span>{f.label}</span>
                {est !== undefined && (
                  <span className={`text-[10px] font-semibold normal-case tracking-normal ${v === est ? 'text-[#e5192b]' : 'text-gray-500'}`}>
                    {v === est ? sourceLabel?.[f.key] ?? 'From photo' : 'Edited'}
                  </span>
                )}
              </span>
              <span className="relative block">
                <input
                  type="number"
                  inputMode="decimal"
                  min={f.min}
                  max={f.max}
                  step={f.step}
                  value={v}
                  onChange={e => set(f.key, e.target.value)}
                  className="cf-input pr-10 tabular-nums"
                  aria-describedby={f.hint ? `hint-${f.key}` : undefined}
                />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-gray-400">{f.unit}</span>
              </span>
              {f.hint && (
                <span id={`hint-${f.key}`} className="mt-1 block text-[11px] text-gray-500">
                  {f.hint}
                  {f.unit === 'in' && typeof v === 'number' && Number.isFinite(v) ? ` · ${Math.round(v * 2.54)} cm` : ''}
                </span>
              )}
            </label>
          );
        })}
      </div>

      {!only && (
        <>
          <fieldset>
            <legend className="cf-label mb-2">Body shape</legend>
            <div className="flex flex-wrap gap-2">
              {SHAPES.map(s => (
                <button key={s.id} type="button" onClick={() => onChange({ ...value, bodyShape: s.id })} className={`cf-option ${value.bodyShape === s.id ? 'is-active' : ''}`} aria-pressed={value.bodyShape === s.id}>
                  {s.label}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend className="cf-label mb-2">How you like clothes to fit</legend>
            <div className="flex flex-wrap gap-2">
              {FIT_PREFS.map(p => (
                <button key={p} type="button" onClick={() => onChange({ ...value, preferredFit: p })} className={`cf-option capitalize ${value.preferredFit === p ? 'is-active' : ''}`} aria-pressed={value.preferredFit === p}>
                  {p}
                </button>
              ))}
            </div>
          </fieldset>
        </>
      )}
    </div>
  );
}
