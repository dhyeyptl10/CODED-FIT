import { create } from 'zustand';
import { api, SESSION_KEY, type ApiUser } from '@/services/api';
import { useCartStore } from './cartStore';

export type SessionUser = ApiUser & { wishlist: string[] };

interface AuthState {
  user: SessionUser | null;
  isAuthenticated: boolean;
  /** False until the saved session has been checked with the server. */
  ready: boolean;
  isLoginModalOpen: boolean;
  loginMode: 'signin' | 'register' | 'forgot';
  setAuth: (user: ApiUser, restoring?: boolean) => void;
  setReady: () => void;
  logout: () => Promise<void>;
  clearSession: () => void;
  openLoginModal: (mode?: 'signin' | 'register' | 'forgot' | 'email' | 'otp') => void;
  closeLoginModal: () => void;
  loadWishlist: () => Promise<void>;
  toggleWishlist: (productId: string) => Promise<void>;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  isAuthenticated: false,
  ready: false,
  isLoginModalOpen: false,
  loginMode: 'signin',

  setAuth: (user, restoring = false) => {
    if (!restoring) localStorage.setItem(SESSION_KEY, String(Date.now()));
    const wishlist = get().user?.id === user.id ? get().user!.wishlist : [];
    set({ user: { ...user, wishlist }, isAuthenticated: true, isLoginModalOpen: false, ready: true });
    void useCartStore.getState().sync(true);
    void get().loadWishlist();
  },

  setReady: () => set({ ready: true }),

  clearSession: () => {
    if (typeof window !== 'undefined') localStorage.removeItem(SESSION_KEY);
    set({ user: null, isAuthenticated: false, ready: true });
    void useCartStore.getState().sync(false);
  },

  logout: async () => {
    // Ends the session on the server too, so the token can't be reused.
    await api.logout().catch(() => undefined);
    get().clearSession();
  },

  openLoginModal: (mode = 'signin') =>
    set({ isLoginModalOpen: true, loginMode: mode === 'register' || mode === 'forgot' ? mode : 'signin' }),
  closeLoginModal: () => set({ isLoginModalOpen: false }),

  loadWishlist: async () => {
    if (!get().user) return;
    try {
      const { items } = await api.getWishlist();
      const user = get().user;
      if (user) set({ user: { ...user, wishlist: items.map(p => p._id) } });
    } catch {
      /* The wishlist icon simply shows as empty until the next load. */
    }
  },

  toggleWishlist: async productId => {
    const user = get().user;
    if (!user) {
      get().openLoginModal('signin');
      return;
    }
    const saved = user.wishlist.includes(productId);
    // Update the heart straight away, then confirm with the server.
    set({ user: { ...user, wishlist: saved ? user.wishlist.filter(id => id !== productId) : [...user.wishlist, productId] } });
    try {
      const { items } = saved ? await api.removeFromWishlist(productId) : await api.addToWishlist(productId);
      const current = get().user;
      if (current) set({ user: { ...current, wishlist: items.map(p => p._id) } });
    } catch {
      const current = get().user;
      if (current) set({ user: { ...current, wishlist: user.wishlist } });
    }
  }
}));
