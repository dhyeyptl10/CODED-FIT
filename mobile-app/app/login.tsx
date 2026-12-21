/**
 * Sign in — real authentication against /api/auth/login (bcrypt + JWT).
 * Admin accounts sign in here too; their role comes from the server.
 */
import React, { useRef, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { AuthLayout } from '../components/AuthLayout';
import { Button, Field, T } from '../components/ui/primitives';
import { COLORS } from '../constants/theme';
import { errorMessage } from '../lib/api';
import { useSession } from '../context/SessionContext';
import { useToast } from '../context/ToastContext';

export default function LoginScreen() {
  const router = useRouter();
  const { next } = useLocalSearchParams<{ next?: string }>();
  const { signIn } = useSession();
  const toast = useToast();
  const pwRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError('Enter a valid email address.');
    if (!password) return setError('Enter your password.');
    setBusy(true);
    setError(null);
    try {
      const user = await signIn(email.trim().toLowerCase(), password);
      toast.show(`Welcome back, ${user.name.split(' ')[0]}`);
      if (next) router.replace(next as any);
      else if (router.canGoBack()) router.back();
      else router.replace('/');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout title="Sign in" subtitle="Track orders, save your measurements and check out faster.">
      <Field
        label="Email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        keyboardType="email-address"
        autoComplete="email"
        textContentType="emailAddress"
        returnKeyType="next"
        onSubmitEditing={() => pwRef.current?.focus()}
        placeholder="you@example.com"
      />
      <View>
        <Field
          ref={pwRef}
          label="Password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry={!show}
          autoComplete="password"
          textContentType="password"
          returnKeyType="go"
          onSubmitEditing={submit}
          error={error}
        />
        <Pressable onPress={() => setShow(v => !v)} style={{ position: 'absolute', right: 12, top: 36 }} hitSlop={10} accessibilityRole="button">
          <T variant="small" style={{ color: COLORS.textPrimary }}>
            {show ? 'Hide' : 'Show'}
          </T>
        </Pressable>
      </View>
      <Pressable onPress={() => router.push('/forgot-password')} style={{ alignSelf: 'flex-start' }} hitSlop={8} accessibilityRole="link">
        <T variant="label" style={{ textDecorationLine: 'underline' }}>
          Forgot password?
        </T>
      </Pressable>
      <Button label="Sign in" onPress={submit} loading={busy} />
      <Button label="Create an account" kind="secondary" onPress={() => router.replace({ pathname: '/register', params: next ? { next } : {} })} />
      <Button label="Continue browsing" kind="ghost" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
    </AuthLayout>
  );
}
