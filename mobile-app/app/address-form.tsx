import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { TopBar } from '../components/AppHeader';
import { Button, Chip, Field, T } from '../components/ui/primitives';
import { api, errorMessage } from '../lib/api';
import { GUTTER } from '../lib/layout';
import { useRequireAuth } from '../lib/useRequireAuth';
import type { Address } from '../lib/types';
import { useToast } from '../context/ToastContext';
import { useSession } from '../context/SessionContext';

const EMPTY = { label: 'Home', fullName: '', phone: '', line1: '', line2: '', city: '', state: '', postalCode: '', isDefault: false };
type Form = typeof EMPTY;
type Errors = Partial<Record<keyof Form | 'form', string>>;

export default function AddressFormScreen() {
  const allowed = useRequireAuth();
  const router = useRouter();
  const toast = useToast();
  const { user } = useSession();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const [form, setForm] = useState<Form>({ ...EMPTY, fullName: user?.name ?? '', phone: user?.phone ?? '' });
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!allowed || !id) return;
    api
      .get<{ addresses: Address[] }>('/addresses')
      .then(res => {
        const a = res.addresses.find(x => x._id === id);
        if (a) setForm({ label: a.label ?? 'Home', fullName: a.fullName, phone: a.phone, line1: a.line1, line2: a.line2 ?? '', city: a.city, state: a.state, postalCode: a.postalCode, isDefault: a.isDefault });
      })
      .catch(e => setErrors({ form: errorMessage(e) }));
  }, [allowed, id]);

  const set = (k: keyof Form) => (v: string) => {
    setForm(f => ({ ...f, [k]: v }));
    setErrors(e => ({ ...e, [k]: undefined }));
  };

  const validate = () => {
    const e: Errors = {};
    if (form.fullName.trim().length < 2) e.fullName = 'Enter the recipient name.';
    if (!/^[6-9]\d{9}$/.test(form.phone.replace(/\D/g, '').slice(-10))) e.phone = 'Enter a 10-digit mobile number.';
    if (form.line1.trim().length < 4) e.line1 = 'Enter house number and street.';
    if (form.city.trim().length < 2) e.city = 'Enter a city.';
    if (form.state.trim().length < 2) e.state = 'Enter a state.';
    if (!/^[1-9]\d{5}$/.test(form.postalCode.trim())) e.postalCode = 'Enter a 6-digit PIN code.';
    return e;
  };

  const save = async () => {
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    const body = { ...form, phone: form.phone.replace(/\D/g, '').slice(-10), postalCode: form.postalCode.trim(), country: 'India' };
    try {
      if (id) await api.put(`/addresses/${id}`, body);
      else await api.post('/addresses', body);
      toast.show(id ? 'Address updated' : 'Address saved');
      router.back();
    } catch (err) {
      setErrors({ form: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  if (!allowed) return <View style={{ flex: 1, backgroundColor: '#fff' }} />;

  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }}>
      <TopBar title={id ? 'Edit address' : 'New address'} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ padding: GUTTER, gap: 16, paddingBottom: 48, maxWidth: 560, width: '100%', alignSelf: 'center' }} keyboardShouldPersistTaps="handled">
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {['Home', 'Work', 'Other'].map(l => (
              <Chip key={l} label={l} active={form.label === l} onPress={() => setForm(f => ({ ...f, label: l }))} />
            ))}
          </View>
          <Field label="Full name" value={form.fullName} onChangeText={set('fullName')} autoComplete="name" error={errors.fullName} />
          <Field label="Mobile number" value={form.phone} onChangeText={set('phone')} keyboardType="phone-pad" autoComplete="tel" error={errors.phone} />
          <Field label="House no., building, street" value={form.line1} onChangeText={set('line1')} autoComplete="street-address" error={errors.line1} />
          <Field label="Area, landmark (optional)" value={form.line2} onChangeText={set('line2')} />
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <View style={{ flex: 1 }}>
              <Field label="PIN code" value={form.postalCode} onChangeText={set('postalCode')} keyboardType="number-pad" maxLength={6} autoComplete="postal-code" error={errors.postalCode} />
            </View>
            <View style={{ flex: 1 }}>
              <Field label="City" value={form.city} onChangeText={set('city')} error={errors.city} />
            </View>
          </View>
          <Field label="State" value={form.state} onChangeText={set('state')} error={errors.state} />
          <Chip label="Use as default address" active={form.isDefault} onPress={() => setForm(f => ({ ...f, isDefault: !f.isDefault }))} style={{ alignSelf: 'flex-start' }} />
          {errors.form ? (
            <T variant="small" style={{ color: '#B3261E' }}>
              {errors.form}
            </T>
          ) : null}
          <Button label={id ? 'Save changes' : 'Save address'} onPress={save} loading={busy} />
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
