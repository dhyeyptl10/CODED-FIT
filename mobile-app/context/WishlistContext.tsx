import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import type { Product } from '../lib/types';
import { useSession } from './SessionContext';

interface WishlistValue {
  items: Product[];
  ids: Set<string>;
  loading: boolean;
  /** Returns the new saved state. Throws 'AUTH_REQUIRED' when signed out. */
  toggle: (product: Product) => Promise<boolean>;
  refresh: () => Promise<void>;
}

const WishlistContext = createContext<WishlistValue | null>(null);

export function WishlistProvider({ children }: { children: React.ReactNode }) {
  const { user } = useSession();
  const [items, setItems] = useState<Product[]>([]);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    if (!user) {
      setItems([]);
      return;
    }
    setLoading(true);
    try {
      const res = await api.get<{ items: Product[] }>('/wishlist');
      setItems(res.items);
    } catch {
      // Keep the last known list; screens show their own error state.
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const ids = useMemo(() => new Set(items.map(p => p._id)), [items]);

  const toggle = useCallback(
    async (product: Product) => {
      if (!user) throw new Error('AUTH_REQUIRED');
      const saved = ids.has(product._id);
      // Optimistic update, rolled back if the request fails.
      setItems(prev => (saved ? prev.filter(p => p._id !== product._id) : [product, ...prev]));
      try {
        if (saved) await api.del(`/wishlist/${product._id}`);
        else await api.post(`/wishlist/${product._id}`);
        return !saved;
      } catch (e) {
        setItems(prev => (saved ? [product, ...prev] : prev.filter(p => p._id !== product._id)));
        throw e;
      }
    },
    [user, ids]
  );

  const value = useMemo(() => ({ items, ids, loading, toggle, refresh }), [items, ids, loading, toggle, refresh]);
  return <WishlistContext.Provider value={value}>{children}</WishlistContext.Provider>;
}

export function useWishlist() {
  const ctx = useContext(WishlistContext);
  if (!ctx) throw new Error('useWishlist must be used inside WishlistProvider');
  return ctx;
}
