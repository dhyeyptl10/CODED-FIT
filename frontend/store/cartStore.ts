/**
 * The shopping bag.
 * - Signed in: the bag lives on the server (/api/cart).
 * - Guest: only product, size and quantity are kept on this device; prices, stock
 *   and totals always come from POST /api/cart/quote. The guest bag is moved into
 *   the account bag at sign-in.
 */
import { create } from 'zustand';
import { api, errorMessage, findVariant, type CartLine, type OutfitBrief, type ServerCart, type Totals } from '@/services/api';

const GUEST_KEY = 'coded-fit-guest-bag-v3';

type GuestLine = { productId: string; variantId: string; qty: number };
type GuestBag = { lines: GuestLine[]; couponCode?: string | null };

export interface BagItem {
  id: string;
  productId: string;
  slug?: string;
  name: string;
  price: number;
  originalPrice?: number;
  qty: number;
  size: string;
  image: string;
  colorName?: string;
  colorHex?: string;
  type: 'ready-to-wear' | 'made-to-measure';
  available: number;
  issue?: string | null;
  outfit?: OutfitBrief | null;
}

export interface BagTotals {
  subtotal: number;
  shipping: number;
  discount: number;
  tax: number;
  total: number;
  freeShippingThreshold: number;
  couponMessage?: string | null;
  appliedCoupon?: { code: string; discountAmount: number };
}

export interface AddItemInput {
  /** Open the bag drawer afterwards (default). Pages with their own added feedback pass false. */
  openDrawer?: boolean;
  productId: string;
  variantId?: string;
  size: string;
  colorName?: string;
  qty: number;
  [key: string]: unknown;
}

interface CartStore {
  items: BagItem[];
  totals: BagTotals;
  hasIssues: boolean;
  isDrawerOpen: boolean;
  signedIn: boolean;
  loading: boolean;
  error: string;
  /** Load the right bag for the current session; merges the guest bag after sign-in. */
  sync: (signedIn: boolean) => Promise<void>;
  refresh: () => Promise<void>;
  addItem: (item: AddItemInput) => Promise<void>;
  addCustom: (body: { productId: string; size: string; color?: string; qty: number; outfitId: string }) => Promise<void>;
  removeItem: (id: string) => Promise<void>;
  updateQty: (id: string, qty: number) => Promise<void>;
  clearCart: () => Promise<void>;
  openDrawer: () => void;
  closeDrawer: () => void;
  applyCoupon: (code: string) => Promise<{ success: boolean; message: string }>;
  removeCoupon: () => Promise<void>;
}

const emptyTotals = (): BagTotals => ({ subtotal: 0, shipping: 0, discount: 0, tax: 0, total: 0, freeShippingThreshold: 1999 });

function readGuest(): GuestBag {
  if (typeof window === 'undefined') return { lines: [] };
  try {
    const bag = JSON.parse(localStorage.getItem(GUEST_KEY) || 'null');
    return bag && Array.isArray(bag.lines) ? bag : { lines: [] };
  } catch {
    return { lines: [] };
  }
}

function writeGuest(bag: GuestBag) {
  try {
    localStorage.setItem(GUEST_KEY, JSON.stringify(bag));
  } catch {
    /* Storage full or blocked: the bag still works for this visit. */
  }
}

const guestLineId = (variantId: string) => `g_${variantId}`;

function toItem(l: CartLine): BagItem {
  const custom = l.kind === 'custom';
  return {
    id: l._id,
    productId: l.product?._id || '',
    slug: l.product?.slug,
    name: custom ? l.outfit?.title || l.custom?.title || l.product?.name || 'Custom piece' : l.product?.name || 'Unavailable piece',
    price: l.unitPrice,
    originalPrice: !custom && l.product?.compareAtPrice && l.product.compareAtPrice > l.unitPrice ? l.product.compareAtPrice : undefined,
    qty: l.qty,
    size: l.size,
    image: l.custom?.previewImage || l.product?.images?.[0] || '/images/placeholder.svg',
    colorName: custom ? l.outfit?.colorName || l.color : l.color,
    colorHex: l.outfit?.colorHex,
    type: custom ? 'made-to-measure' : 'ready-to-wear',
    available: l.available,
    issue: l.issue,
    outfit: l.outfit
  };
}

function toTotals(t: Totals): BagTotals {
  return {
    subtotal: t.subtotal,
    shipping: t.shipping,
    discount: t.discount,
    tax: t.tax,
    total: t.total,
    freeShippingThreshold: t.freeShippingThreshold,
    couponMessage: t.couponMessage,
    appliedCoupon: t.couponCode ? { code: t.couponCode, discountAmount: t.discount } : undefined
  };
}

export const useCartStore = create<CartStore>((set, get) => {
  const apply = (cart: ServerCart, extra: Partial<CartStore> = {}) =>
    set({ items: cart.items.map(toItem), totals: toTotals(cart.totals), hasIssues: cart.hasIssues, error: '', ...extra });

  const quoteGuest = async (bag: GuestBag) => {
    if (!bag.lines.length) {
      set({ items: [], totals: emptyTotals(), hasIssues: false, error: '' });
      return null;
    }
    const { cart } = await api.quoteCart(bag.lines, bag.couponCode);
    apply(cart);
    return cart;
  };

  return {
    items: [],
    totals: emptyTotals(),
    hasIssues: false,
    isDrawerOpen: false,
    signedIn: false,
    loading: true,
    error: '',

    sync: async signedIn => {
      set({ signedIn, loading: true });
      try {
        if (signedIn) {
          const guest = readGuest();
          if (guest.lines.length) {
            try {
              await api.mergeCart(guest.lines);
              if (guest.couponCode) await api.applyCoupon(guest.couponCode).catch(() => undefined);
              writeGuest({ lines: [] });
            } catch {
              /* Keep the guest lines so nothing is lost. */
            }
          }
          apply((await api.getCart()).cart);
        } else {
          await quoteGuest(readGuest());
        }
      } catch (e) {
        set({ error: errorMessage(e) });
      } finally {
        set({ loading: false });
      }
    },

    refresh: async () => get().sync(get().signedIn),

    addItem: async input => {
      let variantId = input.variantId;
      if (!variantId) {
        const product = await api.getProduct(input.productId);
        variantId = (findVariant(product, input.size, input.colorName) || findVariant(product, input.size))?._id;
      }
      if (!variantId) throw new Error('That size is not available.');
      const qty = Math.max(1, input.qty || 1);
      if (get().signedIn) {
        apply((await api.addToCart(input.productId, variantId, qty)).cart, { isDrawerOpen: input.openDrawer !== false });
        return;
      }
      const bag = readGuest();
      const existing = bag.lines.find(l => l.variantId === variantId);
      if (existing) existing.qty += qty;
      else bag.lines.unshift({ productId: input.productId, variantId, qty });
      // Check price and stock before saving, so an unavailable size is refused now.
      const { cart } = await api.quoteCart(bag.lines, bag.couponCode);
      const line = cart.items.find(l => l.variantId === variantId);
      if (line?.issue) throw new Error(line.issue);
      writeGuest(bag);
      apply(cart, { isDrawerOpen: input.openDrawer !== false });
    },

    addCustom: async ({ outfitId, ...body }) => {
      if (!get().signedIn) throw new Error('Sign in to add a custom piece to your bag.');
      apply((await api.addCustomToCart({ ...body, custom: { outfitId } })).cart, { isDrawerOpen: true });
    },

    removeItem: async id => {
      if (get().signedIn) {
        apply((await api.removeCartLine(id)).cart);
        return;
      }
      const bag = readGuest();
      bag.lines = bag.lines.filter(l => guestLineId(l.variantId) !== id);
      writeGuest(bag);
      await quoteGuest(bag);
    },

    updateQty: async (id, qty) => {
      if (qty <= 0) return get().removeItem(id);
      if (get().signedIn) {
        apply((await api.updateCartLine(id, qty)).cart);
        return;
      }
      const bag = readGuest();
      bag.lines = bag.lines.map(l => (guestLineId(l.variantId) === id ? { ...l, qty } : l));
      const { cart } = await api.quoteCart(bag.lines, bag.couponCode);
      const line = cart.items.find(l => l._id === id);
      if (line?.issue && qty > line.available) throw new Error(line.issue);
      writeGuest(bag);
      apply(cart);
    },

    clearCart: async () => {
      if (get().signedIn) {
        let cart: ServerCart | null = null;
        for (const item of get().items) cart = (await api.removeCartLine(item.id)).cart;
        if (cart) apply(cart);
        else set({ items: [], totals: emptyTotals(), hasIssues: false });
        return;
      }
      writeGuest({ lines: [] });
      set({ items: [], totals: emptyTotals(), hasIssues: false });
    },

    openDrawer: () => set({ isDrawerOpen: true }),
    closeDrawer: () => set({ isDrawerOpen: false }),

    applyCoupon: async code => {
      const clean = code.trim().toUpperCase();
      if (!clean) return { success: false, message: 'Enter a code.' };
      try {
        if (get().signedIn) {
          const { cart } = await api.applyCoupon(clean);
          apply(cart);
          return { success: true, message: cart.totals.couponMessage || `${clean} applied.` };
        }
        const bag = readGuest();
        const { cart } = await api.quoteCart(bag.lines, clean);
        if (!cart.totals.couponCode) return { success: false, message: cart.totals.couponMessage || 'This code isn’t valid.' };
        writeGuest({ ...bag, couponCode: cart.totals.couponCode });
        apply(cart);
        return { success: true, message: cart.totals.couponMessage || `${clean} applied.` };
      } catch (e) {
        return { success: false, message: errorMessage(e) };
      }
    },

    removeCoupon: async () => {
      if (get().signedIn) {
        apply((await api.removeCoupon()).cart);
        return;
      }
      const bag = { ...readGuest(), couponCode: null };
      writeGuest(bag);
      await quoteGuest(bag);
    }
  };
});
