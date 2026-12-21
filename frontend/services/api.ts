/**
 * CODED FIT — API client for the store backend (backend/, served at /api).
 * Every price, total and stock figure shown in the store comes from these calls.
 */
import type { Product } from '@coded-fit/shared';
import type { GarmentDesign } from '@/lib/designer/parts';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || '/api';
// Only a non-secret marker is readable by JS. The cookie carries the signed session.
export const SESSION_KEY = 'coded_web_session';
const webHeaders = { 'X-Coded-Fit': 'web' };
function currentSession() {
  return typeof window === 'undefined' ? null : localStorage.getItem(SESSION_KEY);
}
function checkSession(res: Response, marker: string | null) {
  if (res.status === 401 && marker && marker === currentSession()) window.dispatchEvent(new Event('codedfit:signed-out'));
}

export class ApiError extends Error {
  status: number;
  data: any;
  constructor(message: string, status: number, data: any) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const marker = currentSession();
  const headers: Record<string, string> = { ...webHeaders, 'Content-Type': 'application/json', ...(options.headers as Record<string, string>) };
  let res: Response;
  try {
    // Sign-in responses can establish the first HttpOnly cookie before a session marker exists.
    const establishesSession = ['/auth/login', '/auth/register', '/auth/staff-verify'].includes(endpoint);
    const credentials = marker || establishesSession ? 'include' : 'omit';
    res = await fetch(`${API_BASE}${endpoint}`, { ...options, headers, credentials, cache: 'no-store' });
  } catch {
    throw new ApiError('We couldn’t reach the store. Check your connection and try again.', 0, null);
  }
  const data = await res.json().catch(() => ({}));
  checkSession(res, marker);
  if (!res.ok) throw new ApiError(data.message || `Something went wrong (${res.status}).`, res.status, data);
  return data as T;
}

const get = <T>(url: string) => request<T>(url);

/** Multipart upload with the session cookie (the browser sets the content type). */
async function upload<T>(endpoint: string, form: FormData): Promise<T> {
  const marker = currentSession();
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${endpoint}`, { method: 'POST', body: form, headers: webHeaders, credentials: marker ? 'include' : 'omit' });
  } catch {
    throw new ApiError('We couldn’t reach the store. Check your connection and try again.', 0, null);
  }
  const data = await res.json().catch(() => ({}));
  checkSession(res, marker);
  if (!res.ok) throw new ApiError(data.message || `Something went wrong (${res.status}).`, res.status, data);
  return data as T;
}

/** Fetches a private file with the session cookie. */
async function privateFile(endpoint: string, what: string): Promise<Response> {
  const marker = currentSession();
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${endpoint}`, { headers: webHeaders, credentials: marker ? 'include' : 'omit', cache: 'no-store' });
  } catch {
    throw new ApiError('We couldn’t reach the store. Check your connection and try again.', 0, null);
  }
  checkSession(res, marker);
  if (!res.ok) throw new ApiError(`${what} could not be loaded.`, res.status, null);
  return res;
}

/** A private image as a blob: URL (revoke it when done). */
async function privateImage(endpoint: string): Promise<string> {
  return URL.createObjectURL(await (await privateFile(endpoint, 'Your photo')).blob());
}
const send = <T>(method: string, url: string, body?: unknown) =>
  request<T>(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });

/* ───────── Shapes returned by the backend ───────── */

/** Men's or women's clothes. */
export type Cut = 'men' | 'women';
/** Whether a piece of this cut can go on a body that wears `body` clothes. */
export const suitsCut = (body: Cut | undefined, piece: string | undefined) => !piece || piece === 'unisex' || piece === (body ?? 'men');

export type StaffChallenge = {
  stage: 'invite' | 'email' | 'setup' | 'verify'; challenge: string; secret?: string; recovery?: string[];
};
type LoginResult = { user: ApiUser } | StaffChallenge;
export interface ApiUser {
  id: string;
  name: string;
  email: string;
  phone?: string;
  role: 'customer' | 'manager' | 'admin';
  /** Whose clothes the shop shows first: '' when not said. */
  gender?: '' | 'men' | 'women' | 'other';
  createdAt?: string;
}

export interface Variant { _id: string; sku: string; size: string; color: string; stock: number }

export interface ApiProduct {
  _id: string;
  name: string;
  slug: string;
  description: string;
  category: { _id: string; name: string; slug: string } | null;
  gender: 'men' | 'women' | 'unisex' | 'kids';
  price: number;
  compareAtPrice: number;
  images: string[];
  videos: string[];
  colors: { name: string; hex: string }[];
  sizes: string[];
  variants: Variant[];
  totalStock: number;
  badge?: string;
  fabric?: string;
  care?: string;
  fit?: string;
  imageAlt?: string;
  tags?: string[];
  status: 'active' | 'draft' | 'archived';
  ratings: { average: number; count: number };
  customizable?: boolean;
  featured?: boolean;
  studioType?: string;
  createdAt?: string;
}

/** The store's product shape plus the real variants and stock behind it. */
export type StoreProduct = Product & {
  variants: Variant[];
  categorySlug: string;
  videos: string[];
  customizable: boolean;
  care?: string;
  tags: string[];
  /** How it fits, in a sentence. */
  fit: string;
  /** Describes the main photo for screen readers. */
  imageAlt: string;
  /** Set on the studio's plain garments (tee, hoodie…), which are bases for custom work. */
  studioType?: string;
  /** Every collection the piece belongs to (category slugs). */
  categories: string[];
};

/** One piece in the wardrobe of "My 3D". `photo` is its picture on your photo, `files` its 3D. */
export interface AvatarPiece {
  key: string;
  kind: 'top' | 'bottom' | 'shoes' | 'cap';
  title: string;
  image: string;
  productId: string;
  slug: string;
  state: 'waiting' | 'working' | 'done' | 'failed';
  say: string;
  step: string;
  minutes: number | null;
  photo: string | null;
  files: Record<string, string>;
  /** A product of the store, not your own picture. */
  store: boolean;
  /** Made ready on the side; nobody waits for it. */
  later: boolean;
}
export interface MyAvatar {
  state: 'waiting' | 'working' | 'done' | 'failed' | 'offline';
  say: string;
  step: string;
  minutes: number | null;
  hasPhoto: boolean;
  files: Record<string, string>;
  /** The numbers of the day the photo was taken; the sliders move away from them. */
  photoHeightCm: number;
  photoWeightKg: number;
  /** Whose clothes this body wears. Unisex pieces suit both; the other cut never goes on it. */
  cut: Cut;
  heightCm: number;
  weightKg: number;
  wearing: Record<'top' | 'bottom' | 'shoes' | 'cap', string>;
  pieces: AvatarPiece[];
}

export type BodyShape = 'athletic' | 'hourglass' | 'rectangle' | 'pear' | 'inverted_triangle' | 'plus';
export type Landmark = [number, number, number, number];

export interface BodyProfile {
  _id: string;
  heightCm: number;
  weightKg: number;
  chestIn: number;
  waistIn: number;
  hipIn: number;
  shoulderIn: number;
  sleeveIn: number;
  inseamIn: number;
  neckIn: number;
  bodyShape: BodyShape;
  preferredFit: 'slim' | 'regular' | 'relaxed' | 'oversized';
  bmi?: number;
  recommendedSize: string;
  source: string;
  referenceGarment?: { chestIn: number; waistIn?: number; shoulderIn: number; sleeveIn: number; lengthIn: number; collarIn?: number; measuredAt?: string };
  consent?: { photoProcessing: boolean; acceptedAt?: string; version?: string };
  photo?: { hasPhoto: boolean; width?: number; height?: number; cutoutWidth?: number; cutoutHeight?: number; uploadedAt?: string };
  scan?: {
    model: string;
    landmarks: Landmark[];
    bodyTop?: number;
    bodyBottom?: number;
    quality: { score: number; warnings: string[] };
    estimates: Partial<Record<'chestIn' | 'waistIn' | 'hipIn' | 'shoulderIn' | 'sleeveIn' | 'inseamIn', number>>;
    analyzedAt: string;
  };
  updatedAt?: string;
}

export interface OutfitBrief {
  _id: string;
  source: string;
  title: string;
  garmentType?: string;
  colorName?: string;
  colorHex?: string;
  fit?: string;
  fabricName?: string;
  monogram?: string;
  options?: { collar?: string; cuff?: string; button?: string; pocket?: string };
  printLayers: { id: string; kind: string; side: string; text: string; image?: string }[];
  /** A garment designed from scratch, without its pictures. */
  garment?: GarmentDesign;
}

export interface CartLine {
  _id: string;
  kind: 'standard' | 'custom';
  product: { _id: string; name: string; slug: string; images: string[]; price: number; compareAtPrice?: number; status: string } | null;
  variantId?: string;
  size: string;
  color: string;
  qty: number;
  unitPrice: number;
  lineTotal: number;
  available: number;
  issue?: string | null;
  custom?: { outfitId?: string; title?: string; fabricName?: string; fit?: string; monogram?: string; previewImage?: string; garment?: GarmentDesign } | null;
  outfit?: OutfitBrief | null;
}

export interface Totals {
  subtotal: number;
  discount: number;
  shipping: number;
  tax: number;
  total: number;
  couponCode?: string | null;
  couponMessage?: string | null;
  freeShippingThreshold: number;
}

export interface ServerCart { items: CartLine[]; totals: Totals; itemCount: number; hasIssues: boolean }

export interface Address {
  _id: string;
  label?: string;
  fullName: string;
  phone: string;
  line1: string;
  line2?: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
  isDefault: boolean;
}

export type OrderStatus =
  | 'pending_payment' | 'confirmed' | 'processing' | 'shipped' | 'out_for_delivery'
  | 'delivered' | 'cancelled' | 'payment_failed' | 'returned';

export interface ApiOrder {
  _id: string;
  orderNumber: string;
  user?: { _id: string; name: string; email: string; phone?: string } | string;
  items: { _id: string; product?: string; name: string; image?: string; size: string; color?: string; qty: number; unitPrice: number; lineTotal: number; kind: string; custom?: any }[];
  shippingAddress: Omit<Address, '_id' | 'isDefault' | 'label'>;
  totals: Totals;
  status: OrderStatus;
  payment: { method: 'razorpay' | 'cod'; status: 'pending' | 'paid' | 'failed' | 'refunded' | 'partially_refunded'; awaitingCapture?: boolean; paidAt?: string };
  tracking?: { carrier?: string; number?: string; url?: string };
  timeline: { status: string; note?: string; at: string }[];
  cancellation?: { reason?: string; at?: string; by?: string };
  refund?: { status: string; amount?: number; reference?: string };
  returnRequest?: { _id?: string; status: string; reason?: string; createdAt?: string } | null;
  expiresAt?: string;
  canCancel?: boolean;
  /** Administrators only: the store may still cancel this order. */
  storeCanCancel?: boolean;
  canReturn?: boolean;
  createdAt: string;
}

export interface Fabric {
  _id: string;
  fabricId: string;
  name: string;
  origin?: string;
  gsm?: string;
  composition?: string;
  priceAdd: number;
  previewColor: string;
  inStock: boolean;
}

export interface Review {
  _id: string;
  rating: number;
  title?: string;
  comment?: string;
  fitFeedback?: string;
  sizePurchased?: string;
  verifiedPurchase?: boolean;
  user: { name: string };
  createdAt: string;
}

/* ───────── Product adapter ───────── */

const STORE_CATEGORY: Record<string, string> = {
  't-shirts': 'T-Shirts',
  shirts: 'Shirts',
  hoodies: 'Hoodies',
  jackets: 'Jackets',
  'trousers-denim': 'Bottoms',
  tailoring: 'Tailoring',
  accessories: 'Accessories'
};

export function toStoreProduct(p: ApiProduct): StoreProduct {
  const slug = p.category?.slug || '';
  const available = Math.max(0, p.totalStock || 0);
  return {
    id: p._id,
    name: p.name,
    slug: p.slug,
    description: p.description,
    category: (STORE_CATEGORY[slug] || p.category?.name || 'Other') as Product['category'],
    categorySlug: slug,
    gender: p.gender,
    price: p.price,
    compareAtPrice: p.compareAtPrice || undefined,
    images: p.images,
    videos: p.videos || [],
    fabric: p.fabric || '',
    colors: p.colors || [],
    sizes: p.sizes || [],
    variants: p.variants || [],
    inventory: { stock: available, reserved: 0, available, isLowStock: available > 0 && available <= 5 },
    type: p.customizable ? 'hybrid' : 'ready-to-wear',
    status: p.status,
    badge: p.badge || undefined,
    ratings: p.ratings,
    customizable: !!p.customizable,
    studioType: p.studioType,
    care: p.care,
    tags: p.tags || [],
    fit: p.fit || '',
    imageAlt: p.imageAlt || p.name,
    categories: [...new Set([slug, ...(p.tags || []).filter(t => /^[a-z-]+$/.test(t) && t !== 'zip-catalog')].filter(Boolean))]
  };
}

/** The variant for a size + colour, if that combination exists. */
export function findVariant(p: { variants: Variant[] }, size: string, color?: string) {
  return p.variants.find(v => v.size === size && (!color || v.color === color));
}

/** Stock left for one size (and colour, when given). */
export function sizeStock(p: { variants: Variant[] }, size: string, color?: string) {
  return p.variants.filter(v => v.size === size && (!color || v.color === color)).reduce((n, v) => n + v.stock, 0);
}

/* ───────── Endpoints ───────── */

type GuestLine = { productId: string; variantId: string; qty: number };

export type StaffMetrics = {
  awaitingFulfilment: number; inTransit: number; lowStockVariants: number; openReturns: number;
  stages: { status: string; count: number }[];
  recentOrders: { _id: string; orderNumber: string; status: string; createdAt: string; shippingAddress: { fullName: string }; items: { qty: number }[] }[];
  bestSellers: { _id: string; name: string; image: string; sold: number; stock: number; low: string[]; daysLeft: number }[];
  revenue?: number; revenue30d?: number; orders?: number; orders30d?: number;
  customers?: number; products?: number; pendingRefunds?: number;
};
export type StaffAccount = Pick<ApiUser, 'name' | 'email' | 'phone' | 'role'> & {
  _id: string; isActive: boolean; invited?: boolean; orderCount: number; totalSpent: number;
};
export type StaffCoupon = {
  _id: string; code: string; description: string; type: 'percent' | 'flat'; value: number; maxDiscount?: number;
  minSubtotal: number; usageLimit?: number; usedCount: number; expiresAt?: string; isActive: boolean;
};
export type StaffReturn = {
  _id: string; order?: Pick<ApiOrder, 'orderNumber' | 'items' | 'refund'>; user?: { name: string }; createdAt: string;
  reason: string; details: string; status: string; items: { orderItem: string; qty: number }[];
};
type Page<T> = { items: T[]; total: number; page: number; pages: number };

export const api = {
  // Account access
  login: (identifier: string, password: string) => send<LoginResult>('POST', '/auth/login', { identifier, password }),
  verifyStaff: (challenge: string, code: string) => send<LoginResult>('POST', '/auth/staff-verify', { challenge, code }),
  register: (body: { name: string; email: string; phone?: string; password: string }) =>
    send<{ user: ApiUser }>('POST', '/auth/register', body),
  logout: () => send<{ success: boolean }>('POST', '/auth/logout'),
  getMe: () => get<{ user: ApiUser }>('/auth/me'),
  updateMe: (body: { name?: string; phone?: string }) => send<{ user: ApiUser }>('PUT', '/auth/me', body),
  changePassword: (currentPassword: string, newPassword: string) =>
    send<{ user: ApiUser }>('POST', '/auth/change-password', { currentPassword, newPassword }),
  forgotPassword: (email: string) => send<{ message: string }>('POST', '/auth/forgot-password', { email }),
  resetPassword: (email: string, code: string, password: string) =>
    send<{ message: string }>('POST', '/auth/reset-password', { email, code, password }),

  // Catalogue
  getProducts: async (params: Record<string, string | number> = {}) => {
    const qs = new URLSearchParams({ limit: '60', ...Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])) }).toString();
    const data = await get<{ items: ApiProduct[]; total: number; pages: number }>(`/products?${qs}`);
    // The server gives one page at a time; ask on until there are as many as wanted.
    for (let page = 2; !params.page && page <= data.pages && data.items.length < Number(params.limit ?? 60); page++) {
      data.items.push(...(await get<{ items: ApiProduct[] }>(`/products?${qs}&page=${page}`)).items);
    }
    return { products: data.items.map(toStoreProduct), total: data.total };
  },
  getProduct: async (idOrSlug: string) => {
    const data = await get<{ product: ApiProduct }>(`/products/${encodeURIComponent(idOrSlug)}`);
    return toStoreProduct(data.product);
  },
  getReviews: (productId: string) => get<{ reviews: Review[] }>(`/products/${productId}/reviews`),
  getCategories: () => get<{ categories: { _id: string; name: string; slug: string; productCount?: number }[] }>('/categories'),
  getFabrics: () => get<{ fabrics: Fabric[] }>('/fabrics'),
  getCustomizationOptions: () => get<{ options: { fabrics: Fabric[] } }>('/customization/options'),

  // Bag
  quoteCart: (items: GuestLine[], couponCode?: string | null) => send<{ cart: ServerCart }>('POST', '/cart/quote', { items, couponCode }),
  getCart: () => get<{ cart: ServerCart }>('/cart'),
  addToCart: (productId: string, variantId: string, qty: number) => send<{ cart: ServerCart }>('POST', '/cart/items', { productId, variantId, qty }),
  addCustomToCart: (body: { productId: string; size: string; color?: string; qty: number; custom: { outfitId: string } }) =>
    send<{ cart: ServerCart }>('POST', '/cart/custom', body),
  updateCartLine: (lineId: string, qty: number) => send<{ cart: ServerCart }>('PATCH', `/cart/items/${lineId}`, { qty }),
  removeCartLine: (lineId: string) => send<{ cart: ServerCart }>('DELETE', `/cart/items/${lineId}`),
  applyCoupon: (code: string) => send<{ cart: ServerCart }>('PUT', '/cart/coupon', { code }),
  removeCoupon: () => send<{ cart: ServerCart }>('DELETE', '/cart/coupon'),
  mergeCart: (items: GuestLine[]) => send<{ cart: ServerCart }>('POST', '/cart/merge', { items }),

  // Checkout and payment
  checkoutQuote: () =>
    send<{ totals: Totals; codAvailable: boolean; codLimit: number; onlinePaymentsEnabled: boolean; hasIssues: boolean }>('POST', '/checkout/quote'),
  createOrder: (addressId: string, paymentMethod: 'cod' | 'razorpay') => send<{ order: ApiOrder }>('POST', '/orders', { addressId, paymentMethod }),
  createPaymentSession: (orderId: string) =>
    send<{ keyId: string; razorpayOrderId: string; amount: number; currency: string; orderNumber: string; prefill: { name?: string; email?: string; contact?: string } }>(
      'POST',
      '/payments/razorpay/session',
      { orderId }
    ),
  verifyPayment: (body: { orderId: string; razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) =>
    send<{ order: ApiOrder }>('POST', '/payments/razorpay/verify', body),

  // Orders
  getMyOrders: () => get<{ orders: ApiOrder[] }>('/orders'),
  getOrder: (id: string) => get<{ order: ApiOrder }>(`/orders/${id}`),
  cancelOrder: (id: string, reason: string) => send<{ order: ApiOrder }>('POST', `/orders/${id}/cancel`, { reason }),
  requestReturn: (id: string, reason: string, details?: string) => send<{ order: ApiOrder }>('POST', `/orders/${id}/return`, { reason, details }),

  // Addresses and wishlist
  getAddresses: () => get<{ addresses: Address[] }>('/addresses'),
  addAddress: (a: Omit<Address, '_id' | 'isDefault'> & { isDefault?: boolean }) => send<{ address: Address; addresses: Address[] }>('POST', '/addresses', a),
  updateAddress: (id: string, a: Partial<Address>) => send<{ address: Address; addresses: Address[] }>('PUT', `/addresses/${id}`, a),
  setDefaultAddress: (id: string) => send<{ addresses: Address[] }>('PATCH', `/addresses/${id}`, { isDefault: true }),
  removeAddress: (id: string) => send<{ addresses: Address[] }>('DELETE', `/addresses/${id}`),
  getWishlist: () => get<{ items: ApiProduct[] }>('/wishlist'),
  addToWishlist: (productId: string) => send<{ items: ApiProduct[] }>('POST', `/wishlist/${productId}`),
  removeFromWishlist: (productId: string) => send<{ items: ApiProduct[] }>('DELETE', `/wishlist/${productId}`),

  // Saved designs (print studio and tailoring)
  getDesigns: () => get<{ outfits: any[] }>('/outfits'),
  saveDesign: (body: Record<string, unknown>) => send<{ outfit: any }>('POST', '/outfits', body),
  deleteDesign: (id: string) => send<{ success: boolean }>('DELETE', `/outfits/${id}`),

  // Fit profile
  getFitProfile: () => get<{ fitProfile: any }>('/fit-profile'),
  saveFitProfile: (profile: Record<string, unknown>) => send<{ fitProfile: BodyProfile }>('POST', '/fit-profile', profile),
  getBodyProfile: () => get<{ fitProfile: BodyProfile | null }>('/fit-profile'),
  deleteBodyProfile: () => send<{ message: string }>('DELETE', '/fit-profile'),
  saveBodyScan: (form: FormData) => upload<{ fitProfile: BodyProfile }>('/fit-profile/body-scan', form),
  deleteBodyScan: () => send<{ fitProfile: BodyProfile }>('DELETE', '/fit-profile/body-scan'),
  bodyImage: (kind: 'photo' | 'cutout') => privateImage(`/fit-profile/body-scan/${kind}`),

  // My 3D: your own body and its wardrobe
  getAvatar: () => get<{ avatar: MyAvatar | null }>('/avatar'),
  createAvatar: (body: { heightCm: number; weightKg: number; cut?: Cut }) => {
    const form = new FormData();
    form.append('consent', 'true');
    if (body.cut) form.append('cut', body.cut);
    form.append('heightCm', String(body.heightCm));
    form.append('weightKg', String(body.weightKg));
    return upload<{ avatar: MyAvatar }>('/avatar', form);
  },
  updateAvatar: (body: Partial<Pick<MyAvatar, 'heightCm' | 'weightKg' | 'wearing' | 'cut'>>) => send<{ success: boolean }>('PATCH', '/avatar', body),
  deleteAvatar: () => send<{ message: string }>('DELETE', '/avatar'),
  addAvatarPiece: (piece: { productId: string } | { file: File; kind: string; title?: string; cut?: Cut }) => {
    const form = new FormData();
    if ('file' in piece) {
      form.append('kind', piece.kind);
      if (piece.cut) form.append('cut', piece.cut);
      if (piece.title) form.append('title', piece.title);
      form.append('garment', piece.file);
    } else form.append('productId', piece.productId);
    return upload<{ key: string; avatar: MyAvatar }>('/avatar/pieces', form);
  },
  removeAvatarPiece: (key: string) => send<{ avatar: MyAvatar }>('DELETE', `/avatar/pieces/${key}`),
  avatarFile: async (name: string) => (await privateFile(`/avatar/files/${name}`, 'A part of your 3D body')).arrayBuffer(),
  avatarPicture: (name: string) => privateImage(`/avatar/files/${name}`),

  // Photo try-on
  createTryOnTask: (productId: string, modelImageBase64: string) =>
    send<{ taskId?: string; status?: string; resultImageUrl?: string; message?: string }>('POST', '/try-on', { productId, modelImageBase64 }),
  getTryOnStatus: (taskId: string) => get<{ task: { status: string; resultImageUrl?: string; error?: string } }>(`/try-on/${taskId}`),

  // Style assistant
  chat: (message: string, history: { role: string; content: string }[] = []) =>
    send<{ response: string; products?: any[] }>('POST', '/ai/chat', { message, history }),

  // Newsletter
  subscribe: (email: string) => send<{ message: string }>('POST', '/newsletter', { email, consent: true }),

  // Store admin
  admin: {
    metrics: () => get<{ metrics: StaffMetrics }>('/admin/metrics'),
    orders: (q = '') => get<Page<ApiOrder>>(`/admin/orders?limit=20${q}`),
    order: (id: string) => get<{ order: ApiOrder }>(`/admin/orders/${id}`),
    setOrderStatus: (id: string, body: { status: string; note?: string; tracking?: { carrier?: string; number?: string; url?: string } }) =>
      send<{ order: ApiOrder }>('PATCH', `/admin/orders/${id}/status`, body),
    /** One custom design with its artwork in full, for the workshop. */
    design: (id: string) => get<{ outfit: any }>(`/admin/designs/${id}`),
    cancelOrder: (id: string, reason: string) => send<{ order: ApiOrder }>('POST', `/admin/orders/${id}/cancel`, { reason }),
    completeRefund: (id: string, reference: string) => send<{ order: ApiOrder }>('POST', `/admin/orders/${id}/refund/complete`, { reference }),
    products: (q = '') => get<Page<ApiProduct>>(`/admin/products?limit=20${q}`),
    coupons: () => get<{ coupons: StaffCoupon[] }>('/admin/coupons'),
    createCoupon: (body: Partial<StaffCoupon>) => send('POST', '/admin/coupons', body),
    updateCoupon: (id: string, body: Partial<StaffCoupon>) => send('PUT', `/admin/coupons/${id}`, body),
    editListing: (id: string, body: Pick<ApiProduct, 'price' | 'status' | 'featured'>) => send('PATCH', `/admin/products/${id}`, body),
    categories: () => get<{ categories: { _id: string; name: string; isActive: boolean }[] }>('/admin/categories'),
    upload: (form: FormData) => upload<{ url: string }>('/admin/uploads', form),
    createProduct: (body: Record<string, unknown>) => send('POST', '/admin/products', body),
    updateProduct: (id: string, body: Record<string, unknown>) => send<{ product: ApiProduct }>('PUT', `/admin/products/${id}`, body),
    setStock: (productId: string, variantId: string, stock: number, previous: number) =>
      send<{ success: boolean }>('PATCH', `/admin/inventory/${productId}/${variantId}`, { stock, previous }),
    inventory: (q: string) =>
      get<{ pages: number; rows: { productId: string; productName: string; variantId: string; sku: string; size: string; color: string; stock: number; reserved: number }[] }>(`/admin/inventory?limit=30&${q}`),
    returns: (q = '') => get<{ returns: StaffReturn[]; pages: number }>(`/admin/returns?limit=20${q}`),
    updateReturn: (id: string, body: { status: string; adminNote?: string }) => send<{ return: any }>('PATCH', `/admin/returns/${id}`, body),
    customers: (q = '') => get<Page<StaffAccount>>(`/admin/customers?limit=20${q}`),
    changeRole: (id: string, role: 'customer' | 'manager', password: string) => send<{ invited?: boolean }>('PATCH', `/admin/customers/${id}/role`, { role, password }),
    setActive: (id: string, isActive: boolean) => send('PATCH', `/admin/customers/${id}`, { isActive }),
    activity: () => get<{ items: { _id: string; actor?: { name: string }; role: string; action: string; target?: string; at: string }[] }>('/admin/activity')
  }
};

export const errorMessage = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong. Please try again.');
