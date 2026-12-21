'use client';

import React, { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { X, ArrowRight, Shield } from 'lucide-react';
import { useAuthStore } from '@/store/authStore';
import { api, errorMessage, type StaffChallenge } from '@/services/api';
import { Logo } from '@/components/common/Logo';

const field = 'cf-input';

export const LoginModal: React.FC = () => {
  const { isLoginModalOpen, loginMode, closeLoginModal, setAuth, openLoginModal } = useAuthStore();
  const router = useRouter();
  const path = usePathname();
  const [challenge, setChallenge] = useState<StaffChallenge | null>(null);
  const [identifier, setIdentifier] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [resetDone, setResetDone] = useState('');

  useEffect(() => {
    setError('');
    setNotice('');
    if (loginMode !== 'signin') setResetDone('');
    if (!isLoginModalOpen) { setChallenge(null); setPassword(''); setCode(''); setCodeSent(false); setResetDone(''); }
  }, [loginMode, isLoginModalOpen]);

  useEffect(() => {
    if (!isLoginModalOpen) return;
    const close = (e: KeyboardEvent) => e.key === 'Escape' && closeLoginModal();
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [isLoginModalOpen, closeLoginModal]);

  if (!isLoginModalOpen) return null;

  const run = async (fn: () => Promise<void>) => {
    setError('');
    setNotice('');
    setLoading(true);
    try {
      await fn();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  };

  const signIn = (e: React.FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const res = challenge ? await api.verifyStaff(challenge.challenge, code.trim()) : await api.login(identifier.trim(), password);
      if (!('user' in res)) {
        setPassword('');
        setCode('');
        setChallenge(res);
        return;
      }
      setChallenge(null);
      setAuth(res.user);
      if (res.user.role === 'admin') router.replace('/admin');
      else if (res.user.role === 'manager') router.replace('/manager');
      else if (path === '/admin' || path === '/manager') router.replace('/account');
      setPassword('');
    });
  };

  const register = (e: React.FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const res = await api.register({ name: name.trim(), email: email.trim(), phone: phone.trim() || undefined, password });
      setAuth(res.user);
      if (path === '/admin' || path === '/manager') router.replace('/account');
      setPassword('');
    });
  };

  const forgot = (e: React.FormEvent) => {
    e.preventDefault();
    void run(async () => {
      if (!codeSent) {
        const res = await api.forgotPassword(email.trim());
        setCodeSent(true);
        setNotice(res.message || 'If an account exists for this email, we have sent a 6-digit code.');
        return;
      }
      const res = await api.resetPassword(email.trim(), code.trim(), password);
      setIdentifier(email.trim());
      openLoginModal('signin');
      setResetDone(res.message);
      setCodeSent(false);
      setCode('');
      setPassword('');
    });
  };

  const tabs: ['signin' | 'register', string][] = [
    ['signin', 'Sign in'],
    ['register', 'Create account']
  ];

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="login-title">
      <div className="absolute inset-0 bg-black/70 cf-fade" onClick={closeLoginModal} />

      <div className="relative w-full max-w-md max-h-[92vh] overflow-y-auto bg-white border border-neutral-200 shadow-2xl cf-pop">
        <div className="bg-[#111] text-white px-6 py-5 flex justify-between items-center">
          <div className="flex items-center gap-4">
            <Logo tone="light" className="cf-logo-modal" />
            <p id="login-title" className="font-headline text-lg font-bold tracking-wide">
              {challenge ? 'STAFF VERIFICATION' : loginMode === 'forgot' ? 'RESET PASSWORD' : loginMode === 'register' ? 'JOIN CODED FIT' : 'WELCOME BACK'}
            </p>
          </div>
          <button onClick={closeLoginModal} aria-label="Close" className="text-neutral-400 hover:text-white p-1 transition-colors">
            <X size={20} />
          </button>
        </div>

        {!challenge && loginMode !== 'forgot' && (
          <div className="flex border-b border-neutral-200" role="tablist">
            {tabs.map(([mode, label]) => (
              <button
                key={mode}
                role="tab"
                aria-selected={loginMode === mode}
                type="button"
                onClick={() => openLoginModal(mode)}
                className={`flex-1 py-3 font-headline text-[15px] font-bold tracking-wide transition-colors ${
                  loginMode === mode ? 'text-black border-b-2 border-vermillion' : 'text-neutral-500 hover:text-black'
                }`}
              >
                {label.toUpperCase()}
              </button>
            ))}
          </div>
        )}

        <div className="p-6">
          {error && (
            <p role="alert" className="mb-4 p-3 bg-red-50 border border-red-200 text-[#b3001b] text-sm">
              {error}
            </p>
          )}
          {(notice || (resetDone && loginMode === 'signin')) && (
            <p role="status" className="mb-4 p-3 bg-neutral-100 border border-neutral-200 text-neutral-800 text-sm">
              {notice || resetDone}
            </p>
          )}

          {challenge && (
            <form onSubmit={signIn} className="space-y-4">
              {challenge.stage === 'setup' ? <>
                <p>In your authenticator app, add a time-based account for CODED FIT using this setup key.</p>
                <code className="block break-all p-3 bg-neutral-100 select-all">{challenge.secret}</code>
                <p>Save these single-use recovery codes in your password manager. They are shown only once.</p>
                <pre className="p-3 bg-neutral-100 text-sm select-all">{challenge.recovery?.join('\n')}</pre>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" required/> I saved the recovery codes</label>
              </> : <p>{challenge.stage === 'invite' ? 'Enter the code from your manager invitation. It expires in 15 minutes.'
                : challenge.stage === 'email' ? 'Enter the setup code sent to your account email. It expires in 5 minutes.'
                : 'Enter a fresh code from your authenticator app or a saved recovery code.'}</p>}
              <label className="cf-label">
                {challenge.stage === 'setup' ? 'Authenticator code' : 'Verification code'}
                <input className={field} autoComplete="one-time-code" autoCapitalize="none" spellCheck={false}
                  inputMode={challenge.stage === 'verify' ? 'text' : 'numeric'} required maxLength={challenge.stage === 'verify' ? 16 : 6}
                  value={code} onChange={e => setCode(e.target.value)} />
              </label>
              <button type="submit" disabled={loading} className="cf-btn cf-btn-primary w-full">{loading ? 'Checking…' : 'Verify'}</button>
              <button type="button" disabled={loading} className="text-sm underline" onClick={() => { setChallenge(null); setCode(''); setError(''); }}>Back to sign in</button>
            </form>
          )}
          {!challenge && loginMode === 'signin' && (
            <form onSubmit={signIn} className="space-y-4">
              <label className="cf-label">
                Email or mobile number
                <input className={field} type="text" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={120} value={identifier} onChange={e => setIdentifier(e.target.value)} required />
              </label>
              <label className="cf-label">
                Password
                <input className={field} type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required />
              </label>
              <button type="button" onClick={() => { setEmail(identifier.includes('@') ? identifier : ''); setPassword(''); openLoginModal('forgot'); }} className="text-sm text-neutral-600 underline underline-offset-4 hover:text-black">
                Forgot your password?
              </button>
              <button type="submit" disabled={loading} className="cf-btn cf-btn-primary w-full">
                {loading ? 'Signing in…' : 'Sign in'} <ArrowRight size={16} />
              </button>
            </form>
          )}

          {loginMode === 'register' && (
            <form onSubmit={register} className="space-y-4">
              <label className="cf-label">
                Full name
                <input className={field} autoComplete="name" value={name} onChange={e => setName(e.target.value)} required minLength={2} />
              </label>
              <label className="cf-label">
                Email
                <input className={field} type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} required />
              </label>
              <label className="cf-label">
                Mobile number <span className="text-neutral-400 font-normal">(optional)</span>
                <input className={field} type="tel" autoComplete="tel" inputMode="numeric" value={phone} onChange={e => setPhone(e.target.value.replace(/[^0-9+ ]/g, ''))} />
              </label>
              <label className="cf-label">
                Password
                <input className={field} type="password" autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} required minLength={8} />
                <span className="text-xs text-neutral-500 font-normal">At least 8 characters, with a letter and a number.</span>
              </label>
              <button type="submit" disabled={loading} className="cf-btn cf-btn-primary w-full">
                {loading ? 'Creating account…' : 'Create account'} <ArrowRight size={16} />
              </button>
            </form>
          )}

          {loginMode === 'forgot' && (
            <form onSubmit={forgot} className="space-y-4">
              <p className="text-sm text-neutral-600">
                {codeSent ? 'Enter the 6-digit code from your email and choose a new password.' : 'Enter your account email and we’ll send you a 6-digit code.'}
              </p>
              <label className="cf-label">
                Email
                <input className={field} type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} required disabled={codeSent} />
              </label>
              {codeSent && (
                <>
                  <label className="cf-label">
                    6-digit code
                    <input className={`${field} tracking-[.4em] text-center text-lg`} inputMode="numeric" maxLength={6} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} required />
                  </label>
                  <label className="cf-label">
                    New password
                    <input className={field} type="password" autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} required minLength={8} />
                  </label>
                </>
              )}
              <button type="submit" disabled={loading} className="cf-btn cf-btn-primary w-full">
                {loading ? 'Please wait…' : codeSent ? 'Set new password' : 'Send code'} <ArrowRight size={16} />
              </button>
              <button
                type="button"
                onClick={() => {
                  setCodeSent(false);
                  openLoginModal('signin');
                }}
                className="w-full text-sm text-neutral-600 underline underline-offset-4 hover:text-black"
              >
                Back to sign in
              </button>
            </form>
          )}

          <div className="mt-6 pt-4 border-t border-neutral-200 flex items-center justify-center gap-2 text-xs text-neutral-500">
            <Shield size={13} />
            <span>Your bag, orders and measurements stay with your account.</span>
          </div>
        </div>
      </div>
    </div>
  );
};
