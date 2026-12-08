import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { TopBar } from '../components/AppHeader';
import { Button, Divider, Field, T } from '../components/ui/primitives';
import { setToken } from '../lib/storage';
import { api, errorMessage } from '../lib/api';
import { GUTTER } from '../lib/layout';
import { useRequireAuth } from '../lib/useRequireAuth';
import type { User } from '../lib/types';
import { useSession } from '../context/SessionContext';
import { useToast } from '../context/ToastContext';

export default function AccountEditScreen() {
  const allowed = useRequireAuth();
  const { user, setUser } = useSession();
  const toast = useToast();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [pwBusy, setPwBusy] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      setName(user.name);
      setPhone(user.phone ?? '');
    }
  }, [user]);

  if (!allowed || !user) return <View style={{ flex: 1, backgroundColor: '#fff' }} />;

  const save = async () => {
    if (name.trim().length < 2) return setError('Enter your full name.');
    const digits = phone.replace(/\D/g, '').slice(-10);
    if (phone && !/^[6-9]\d{9}$/.test(digits)) return setError('Enter a 10-digit mobile number.');
    setBusy(true);
    setError(null);
    try {
      const res = await api.put<{ user: User }>('/auth/me', { name: name.trim(), phone: digits });
      setUser(res.user);
      toast.show('Profile saved');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const changePassword = async () => {
    if (next.length < 8 || !/[A-Za-z]/.test(next) || !/\d/.test(next)) return setPwError('Use at least 8 characters with a letter and a number.');
    setPwBusy(true);
    setPwError(null);
    try {
      const res = await api.post<{ token: string }>('/auth/change-password', { currentPassword: current, newPassword: next });
      // The server signs out every other session; keep this one with the fresh token.
      await setToken(res.token);
      setCurrent('');
      setNext('');
      toast.show('Password changed. Other devices have been signed out.');
    } catch (e) {
      setPwError(errorMessage(e));
    } finally {
      setPwBusy(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }}>
      <TopBar title="Profile & password" />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ padding: GUTTER, gap: 16, paddingBottom: 48, maxWidth: 560, width: '100%', alignSelf: 'center' }} keyboardShouldPersistTaps="handled">
          <Field label="Email" value={user.email} editable={false} hint="Contact support to change your email." />
          <Field label="Full name" value={name} onChangeText={setName} autoComplete="name" />
          <Field label="Mobile number" value={phone} onChangeText={setPhone} keyboardType="phone-pad" error={error} />
          <Button label="Save profile" onPress={save} loading={busy} />

          <Divider style={{ marginVertical: 12 }} />
          <T variant="heading">Change password</T>
          <Field label="Current password" value={current} onChangeText={setCurrent} secureTextEntry autoComplete="password" />
          <Field label="New password" value={next} onChangeText={setNext} secureTextEntry autoComplete="new-password" error={pwError} />
          <Button label="Change password" kind="secondary" onPress={changePassword} loading={pwBusy} />
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
