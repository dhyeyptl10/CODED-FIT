/**
 * Cart state.
 * - Signed in: the server cart is the source of truth (/api/cart).
 * - Guest: product/variant/qty refs live in AsyncStorage and are priced by
 *   POST /api/cart/quote, so prices and stock always come from the server.
 *   The guest cart is merged into the account cart at sign-in.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { api, errorMessage } from '../lib/api';
import type { Cart, CustomSpec } from '../lib/types';
import { useSession } from './SessionContext';

const GUEST_KEY = '@CF_GUEST_CART_V2';

interface GuestLine {
  productId: string;
  variantId: string;
  qty: number;
}

interface GuestState {
  lines: GuestLine[];
  couponCode?: string | null;
}

interface CartValue {
  cart: Cart | null;
  loading: boolean;
  error: string | null;
  count: number;
  refresh: () => Promise<void>;
  add: (productId: string, variantId: string, qty?: number) => Promise<void>;
  addCustom: (input: { productId: string; size: string; color?: string; qty?: number; custom: CustomSpec }) => Promise<void>;
  update: (lineId: string, qty: number) => Promise<void>;
  remove: (lineId: string) => Promise<void>;
  applyCoupon: (code: string) => Promise<string | null>;
  removeCoupon: () => Promise<void>;
  clearLocal: () => void;
}

const CartContext = createContext<CartValue | null>(null);

async function readGuest(): Promise<GuestState> {
  try {
    const raw = await AsyncStorage.getItem(GUEST_KEY);
    return raw ? JSON.parse(raw) : { lines: [] };
  } catch {
    return { lines: [] };
  }
}

async function writeGuest(state: GuestState) {
  await AsyncStorage.setItem(GUEST_KEY, JSON.stringify(state));
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const { user, ready } = useSession();
  const [cart, setCart] = useState<Cart | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const lastUserId = useRef<string | null>(null);

  const refresh = useCallback(async () => {
    setError(null);
    try {
      if (user) {
        const res = await api.get<{ cart: Cart }>('/cart');
        setCart(res.cart);
      } else {
        const guest = await readGuest();
        if (guest.lines.length === 0) {
          setCart({ items: [], totals: emptyTotals(), itemCount: 0, hasIssues: false });
        } else {
          const res = await api.post<{ cart: Cart }>('/cart/quote', { items: guest.lines, couponCode: guest.couponCode });
          setCart(res.cart);
        }
      }
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }, [user]);

  // Merge the guest bag into the account bag right after sign-in.
  useEffect(() => {
    if (!ready) return;
    const uid = user?.id ?? null;
    (async () => {
      if (uid && lastUserId.current !== uid) {
        const guest = await readGuest();
        if (guest.lines.length) {
          try {
            await api.post('/cart/merge', { items: guest.lines });
            // Carry a code entered as a guest; a code that no longer applies is simply dropped.
            if (guest.couponCode) await api.put('/cart/coupon', { code: guest.couponCode }).catch(() => {});
            await writeGuest({ lines: [] });
          } catch {
            // Keep the guest lines so nothing is lost; refresh shows the server cart.
          }
        }
      }
      lastUserId.current = uid;
      await refresh();
    })();
  }, [user, ready, refresh]);

  const add = useCallback(
    async (productId: string, variantId: string, qty = 1) => {
      if (user) {
        const res = await api.post<{ cart: Cart }>('/cart/items', { productId, variantId, qty });
        setCart(res.cart);
        return;
      }
      const guest = await readGuest();
      const existing = guest.lines.find(l => l.variantId === variantId);
      if (existing) existing.qty += qty;
      else guest.lines.unshift({ productId, variantId, qty });
      // Price/stock check before persisting, so an unavailable size is rejected now.
      const res = await api.post<{ cart: Cart }>('/cart/quote', { items: guest.lines, couponCode: guest.couponCode });
      const line = res.cart.items.find(i => i.variantId === variantId);
      if (line?.issue) throw new Error(line.issue);
      await writeGuest(guest);
      setCart(res.cart);
    },
    [user]
  );

  const addCustom = useCallback<CartValue['addCustom']>(
    async input => {
      if (!user) throw new Error('Sign in to save a custom piece to your bag.');
      const res = await api.post<{ cart: Cart }>('/cart/custom', input);
      setCart(res.cart);
    },
    [user]
  );

  const update = useCallback(
    async (lineId: string, qty: number) => {
      if (user) {
        const res = await api.patch<{ cart: Cart }>(`/cart/items/${lineId}`, { qty });
        setCart(res.cart);
        return;
      }
      const guest = await readGuest();
      guest.lines = guest.lines
        .map(l => (guestLineId(l) === lineId ? { ...l, qty } : l))
        .filter(l => l.qty > 0);
      await writeGuest(guest);
      await refresh();
    },
    [user, refresh]
  );

  const remove = useCallback(
    async (lineId: string) => {
      if (user) {
        const res = await api.del<{ cart: Cart }>(`/cart/items/${lineId}`);
        setCart(res.cart);
        return;
      }
      const guest = await readGuest();
      guest.lines = guest.lines.filter(l => guestLineId(l) !== lineId);
      await writeGuest(guest);
      await refresh();
    },
    [user, refresh]
  );

  const applyCoupon = useCallback(
    async (code: string) => {
      if (user) {
        const res = await api.put<{ cart: Cart }>('/cart/coupon', { code });
        setCart(res.cart);
        return res.cart.totals.couponMessage ?? null;
      }
      const guest = await readGuest();
      const res = await api.post<{ cart: Cart }>('/cart/quote', { items: guest.lines, couponCode: code });
      if (!res.cart.totals.couponCode) throw new Error(res.cart.totals.couponMessage || 'This code is not valid.');
      guest.couponCode = res.cart.totals.couponCode;
      await writeGuest(guest);
      setCart(res.cart);
      return res.cart.totals.couponMessage ?? null;
    },
    [user]
  );

  const removeCoupon = useCallback(async () => {
    if (user) {
      const res = await api.del<{ cart: Cart }>('/cart/coupon');
      setCart(res.cart);
      return;
    }
    const guest = await readGuest();
    guest.couponCode = null;
    await writeGuest(guest);
    await refresh();
  }, [user, refresh]);

  const clearLocal = useCallback(() => {
    setCart({ items: [], totals: emptyTotals(), itemCount: 0, hasIssues: false });
  }, []);

  const value = useMemo<CartValue>(
    () => ({
      cart,
      loading,
      error,
      count: cart?.itemCount ?? 0,
      refresh,
      add,
      addCustom,
      update,
      remove,
      applyCoupon,
      removeCoupon,
      clearLocal,
    }),
    [cart, loading, error, refresh, add, addCustom, update, remove, applyCoupon, removeCoupon, clearLocal]
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function guestLineId(l: { variantId: string }) {
  return `g_${l.variantId}`;
}

function emptyTotals() {
  return { subtotal: 0, discount: 0, shipping: 0, tax: 0, total: 0, couponCode: null, couponMessage: null, freeShippingThreshold: 1999 };
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used inside CartProvider');
  return ctx;
}
