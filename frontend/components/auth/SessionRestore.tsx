'use client';
import { useEffect } from 'react';
import { api, ApiError, SESSION_KEY } from '@/services/api';
import { useAuthStore } from '@/store/authStore';
import { useCartStore } from '@/store/cartStore';

/** Restores the saved session on load and keeps tabs (and the app shell) in step. */
export function SessionRestore() {
  useEffect(() => {
    let active = true;
    localStorage.removeItem('coded_token'); // Retire browser-readable bearer tokens.
    const restore = () => {
      const marker = localStorage.getItem(SESSION_KEY);
      if (!marker) {
        useAuthStore.setState({ user: null, isAuthenticated: false, ready: true });
        void useCartStore.getState().sync(false);
        return;
      }
      api
        .getMe()
        .then(({ user }) => {
          if (active && localStorage.getItem(SESSION_KEY) === marker) useAuthStore.getState().setAuth(user, true);
        })
        .catch(e => {
          if (!active || localStorage.getItem(SESSION_KEY) !== marker) return;
          // Only an expired or revoked session signs you out; a dropped connection does not.
          if (e instanceof ApiError && e.status === 401) useAuthStore.getState().clearSession();
          else useAuthStore.getState().setReady();
        });
    };
    const signedOut = () => {
      if (useAuthStore.getState().isAuthenticated) useAuthStore.getState().clearSession();
    };
    const storage = (event: StorageEvent) => {
      if (event.key === SESSION_KEY) restore();
      else if (event.key === 'coded-fit-guest-bag-v3' && !useAuthStore.getState().isAuthenticated) void useCartStore.getState().sync(false);
    };
    restore();
    window.addEventListener('storage', storage);
    window.addEventListener('codedfit:resume', restore);
    window.addEventListener('codedfit:signed-out', signedOut);
    return () => {
      active = false;
      window.removeEventListener('storage', storage);
      window.removeEventListener('codedfit:resume', restore);
      window.removeEventListener('codedfit:signed-out', signedOut);
    };
  }, []);
  return null;
}
