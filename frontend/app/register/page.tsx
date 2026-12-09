'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '@/store/authStore';

/** Old sign-up link: opens the create-account panel and continues to the account page. */
export default function Register() {
  const router = useRouter();
  const { ready, isAuthenticated, openLoginModal } = useAuthStore();
  useEffect(() => {
    if (!ready) return;
    if (isAuthenticated) router.replace('/account');
    else openLoginModal('register');
  }, [ready, isAuthenticated, openLoginModal, router]);
  return (
    <div className="max-w-md mx-auto px-4 py-24 text-center space-y-4">
      <h1 className="font-headline font-black text-4xl uppercase">Create your account</h1>
      <button className="cf-btn cf-btn-primary" onClick={() => openLoginModal('register')}>Create account</button>
    </div>
  );
}
