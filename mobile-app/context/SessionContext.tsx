import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, onUnauthorized } from '../lib/api';
import { getToken, setToken } from '../lib/storage';
import type { User } from '../lib/types';

interface AuthResponse {
  success: boolean;
  token: string;
  user: User;
}

interface SessionValue {
  user: User | null;
  ready: boolean;
  isAdmin: boolean;
  signIn: (email: string, password: string) => Promise<User>;
  register: (input: { name: string; email: string; password: string; phone?: string }) => Promise<User>;
  signOut: () => Promise<void>;
  refreshUser: () => Promise<void>;
  setUser: (u: User) => void;
}

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  const refreshUser = useCallback(async () => {
    const token = await getToken();
    if (!token) {
      setUser(null);
      return;
    }
    try {
      const res = await api.get<{ user: User }>('/auth/me');
      setUser(res.user);
    } catch (e: any) {
      // A network failure keeps the token so the user stays signed in offline;
      // a 401 is handled by the onUnauthorized listener below.
      if (e?.status === 401) setUser(null);
    }
  }, []);

  useEffect(() => {
    refreshUser().finally(() => setReady(true));
    return onUnauthorized(() => {
      setToken(null);
      setUser(null);
    });
  }, [refreshUser]);

  const signIn = useCallback(async (email: string, password: string) => {
    const res = await api.post<AuthResponse>('/auth/login', { email, password });
    await setToken(res.token);
    setUser(res.user);
    return res.user;
  }, []);

  const register = useCallback(async (input: { name: string; email: string; password: string; phone?: string }) => {
    const res = await api.post<AuthResponse>('/auth/register', input);
    await setToken(res.token);
    setUser(res.user);
    return res.user;
  }, []);

  const signOut = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // Signing out locally must work even when the server is unreachable.
    }
    await setToken(null);
    setUser(null);
  }, []);

  const value = useMemo<SessionValue>(
    () => ({ user, ready, isAdmin: user?.role === 'admin', signIn, register, signOut, refreshUser, setUser }),
    [user, ready, signIn, register, signOut, refreshUser]
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used inside SessionProvider');
  return ctx;
}
