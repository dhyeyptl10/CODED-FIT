import React, { useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { AuthLayout } from '../components/AuthLayout';
import { Button, Field, T } from '../components/ui/primitives';
import { ApiError, errorMessage } from '../lib/api';
import { useSession } from '../context/SessionContext';
import { useToast } from '../context/ToastContext';

type Errors = Partial<Record<'name' | 'email' | 'phone' | 'password' | 'form', string>>;

export default function RegisterScreen() {
  const router = useRouter();
  const { next } = useLocalSearchParams<{ next?: string }>();
  const { register } = useSession();
  const toast = useToast();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Errors>({});

  const validate = (): Errors => {
    const e: Errors = {};
    if (name.trim().length < 2) e.name = 'Enter your full name.';
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) e.email = 'Enter a valid email address.';
    if (phone && !/^[6-9]\d{9}$/.test(phone.replace(/\D/g, '').slice(-10))) e.phone = 'Enter a 10-digit Indian mobile number.';
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) e.password = 'Use at least 8 characters with a letter and a number.';
    return e;
  };

  const submit = async () => {
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      await register({ name: name.trim(), email: email.trim().toLowerCase(), password, phone: phone.replace(/\D/g, '').slice(-10) || undefined });
      toast.show('Account created');
      router.replace((next as any) || '/');
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) setErrors({ email: err.message });
      else setErrors({ form: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout title="Create account" subtitle="One account for your bag, orders, measurements and saved designs.">
      <Field label="Full name" value={name} onChangeText={setName} autoComplete="name" textContentType="name" error={errors.name} />
      <Field
        label="Email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        keyboardType="email-address"
        autoComplete="email"
        error={errors.email}
      />
      <Field label="Mobile (optional)" value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" error={errors.phone} hint="Used only for delivery updates." />
      <Field
        label="Password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
        error={errors.password}
        hint="At least 8 characters with a letter and a number."
      />
      {errors.form ? (
        <T variant="small" style={{ color: '#B3261E' }}>
          {errors.form}
        </T>
      ) : null}
      <Button label="Create account" onPress={submit} loading={busy} />
      <Button label="I already have an account" kind="ghost" onPress={() => router.replace({ pathname: '/login', params: next ? { next } : {} })} />
    </AuthLayout>
  );
}
