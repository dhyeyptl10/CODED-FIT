import React, { useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { AuthLayout } from '../components/AuthLayout';
import { Button, Field } from '../components/ui/primitives';
import { api, errorMessage } from '../lib/api';
import { useToast } from '../context/ToastContext';

export default function ResetPasswordScreen() {
  const router = useRouter();
  const toast = useToast();
  const params = useLocalSearchParams<{ email?: string }>();
  const [email, setEmail] = useState(params.email ?? '');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!/^\d{6}$/.test(code.trim())) return setError('Enter the 6-digit code from the email.');
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) return setError('Use at least 8 characters with a letter and a number.');
    setBusy(true);
    setError(null);
    try {
      await api.post('/auth/reset-password', { email: email.trim().toLowerCase(), code: code.trim(), password });
      toast.show('Password updated. Sign in with your new password.');
      router.replace('/login');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout title="Choose a new password">
      <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />
      <Field label="Reset code" value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={6} autoComplete="one-time-code" />
      <Field label="New password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" error={error} />
      <Button label="Update password" onPress={submit} loading={busy} />
    </AuthLayout>
  );
}
