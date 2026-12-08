import React, { useState } from 'react';
import { useRouter } from 'expo-router';
import { AuthLayout } from '../components/AuthLayout';
import { Button, Field, T } from '../components/ui/primitives';
import { api, errorMessage } from '../lib/api';

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError('Enter a valid email address.');
    setBusy(true);
    setError(null);
    try {
      await api.post('/auth/forgot-password', { email: email.trim().toLowerCase() });
      setSent(true);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  if (sent) {
    return (
      <AuthLayout title="Check your email" subtitle={`If an account exists for ${email.trim()}, we've sent a 6-digit reset code. It expires in 15 minutes.`}>
        <Button label="Enter reset code" onPress={() => router.replace({ pathname: '/reset-password', params: { email: email.trim().toLowerCase() } })} />
        <Button label="Back to sign in" kind="ghost" onPress={() => router.replace('/login')} />
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Reset password" subtitle="Enter the email you signed up with and we'll send you a reset code.">
      <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" error={error} />
      <Button label="Send reset code" onPress={submit} loading={busy} />
      <T variant="small">Already have a code?</T>
      <Button label="Enter reset code" kind="secondary" onPress={() => router.push({ pathname: '/reset-password', params: { email } })} />
    </AuthLayout>
  );
}
