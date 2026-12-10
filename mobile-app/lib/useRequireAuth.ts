import { useEffect } from 'react';
import { usePathname, useRouter } from 'expo-router';
import { useSession } from '../context/SessionContext';

/** Sends signed-out users to sign in, then back here. Returns true when the screen may render. */
export function useRequireAuth(opts: { admin?: boolean } = {}) {
  const { user, ready } = useSession();
  const router = useRouter();
  const path = usePathname();

  useEffect(() => {
    if (!ready) return;
    if (!user) router.replace({ pathname: '/login', params: { next: path } });
    else if (opts.admin && user.role !== 'admin') router.replace('/');
  }, [ready, user, opts.admin, path, router]);

  return ready && !!user && (!opts.admin || user.role === 'admin');
}
