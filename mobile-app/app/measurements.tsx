/**
 * Body measurements — the account's body profile (/api/fit-profile), used by
 * made-to-measure orders and size suggestions. Values are what the user
 * enters; the server derives BMI and a size suggestion from chest.
 */
import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { TopBar } from '../components/AppHeader';
import { Button, Field, T } from '../components/ui/primitives';
import { ErrorState, Skeleton } from '../components/ui/states';
import { COLORS } from '../constants/theme';
import { api, errorMessage } from '../lib/api';
import { shortDate } from '../lib/format';
import { GUTTER } from '../lib/layout';
import { useRequireAuth } from '../lib/useRequireAuth';
import type { FitProfile } from '../lib/types';
import { useToast } from '../context/ToastContext';

const FIELDS: { key: keyof FitProfile; label: string; unit: string; min: number; max: number }[] = [
  { key: 'heightCm', label: 'Height', unit: 'cm', min: 120, max: 230 },
  { key: 'weightKg', label: 'Weight', unit: 'kg', min: 35, max: 200 },
  { key: 'chestIn', label: 'Chest', unit: 'in', min: 25, max: 65 },
  { key: 'waistIn', label: 'Waist', unit: 'in', min: 20, max: 60 },
  { key: 'hipIn', label: 'Hips', unit: 'in', min: 25, max: 65 },
  { key: 'shoulderIn', label: 'Shoulder', unit: 'in', min: 12, max: 26 },
  { key: 'inseamIn', label: 'Inseam', unit: 'in', min: 22, max: 40 },
];

export default function MeasurementsScreen() {
  const allowed = useRequireAuth();
  const toast = useToast();
  const [values, setValues] = useState<Record<string, string>>({});
  const [profile, setProfile] = useState<FitProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await api.get<{ fitProfile: FitProfile | null }>('/fit-profile');
      setProfile(res.fitProfile);
      if (res.fitProfile) {
        const v: Record<string, string> = {};
        FIELDS.forEach(f => {
          const n = res.fitProfile?.[f.key];
          if (n !== undefined && n !== null) v[f.key] = String(n);
        });
        setValues(v);
      }
    } catch (e) {
      setLoadError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (allowed) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allowed]);

  const save = async () => {
    const e: Record<string, string> = {};
    const body: Record<string, number> = {};
    FIELDS.forEach(f => {
      const raw = values[f.key];
      if (!raw) {
        if (['heightCm', 'weightKg', 'chestIn', 'waistIn', 'hipIn'].includes(f.key)) e[f.key] = 'Required';
        return;
      }
      const n = Number(raw);
      if (!Number.isFinite(n) || n < f.min || n > f.max) e[f.key] = `Between ${f.min} and ${f.max} ${f.unit}`;
      else body[f.key] = n;
    });
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      const res = await api.post<{ fitProfile: FitProfile }>('/fit-profile', { ...body, source: 'manual' });
      setProfile(res.fitProfile);
      toast.show('Measurements saved');
    } catch (err) {
      toast.show(errorMessage(err), { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }}>
      <TopBar title="Body measurements" />
      {loadError ? (
        <ErrorState message={loadError} onRetry={load} />
      ) : loading ? (
        <View style={{ padding: GUTTER, gap: 12 }}>
          <Skeleton style={{ height: 60 }} />
          <Skeleton style={{ height: 240 }} />
        </View>
      ) : (
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
          <ScrollView contentContainerStyle={{ padding: GUTTER, gap: 16, paddingBottom: 48, maxWidth: 560, width: '100%', alignSelf: 'center' }} keyboardShouldPersistTaps="handled">
            {profile ? (
              <View style={s.summary}>
                <Stat label="Suggested size" value={profile.recommendedSize ?? '—'} />
                <Stat label="BMI" value={profile.bmi ? profile.bmi.toFixed(1) : '—'} />
                <Stat label="Updated" value={shortDate(profile.updatedAt)} />
              </View>
            ) : (
              <T>Measure over light clothing with a soft tape. These numbers are used for made-to-measure orders and size suggestions.</T>
            )}
            <View style={s.grid}>
              {FIELDS.map(f => (
                <View key={f.key} style={{ width: '47%' }}>
                  <Field
                    label={`${f.label} (${f.unit})`}
                    value={values[f.key] ?? ''}
                    onChangeText={t => {
                      setValues(v => ({ ...v, [f.key]: t.replace(/[^\d.]/g, '') }));
                      setErrors(er => ({ ...er, [f.key]: '' }));
                    }}
                    keyboardType="decimal-pad"
                    error={errors[f.key] || null}
                  />
                </View>
              ))}
            </View>
            <Button label="Save measurements" onPress={save} loading={busy} />
          </ScrollView>
        </KeyboardAvoidingView>
      )}
    </View>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <T variant="caption">{label}</T>
      <T variant="heading">{value}</T>
    </View>
  );
}

const s = StyleSheet.create({
  summary: { flexDirection: 'row', gap: 12, padding: 14, backgroundColor: COLORS.bgSecondary },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, justifyContent: 'space-between' },
});
