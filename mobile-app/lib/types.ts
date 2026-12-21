/** Shapes returned by the CODED FIT API (server/). Keep in sync with server models. */

export type Role = 'customer' | 'manager' | 'admin';

export interface User {
  id: string;
  name: string;
  email: string;
  phone?: string;
  role: Role;
  gender?: string;
  createdAt?: string;
}

export interface Category {
  _id: string;
  name: string;
  slug: string;
  description?: string;
  image?: string;
  sortOrder?: number;
  isActive?: boolean;
  productCount?: number;
}

export interface Variant {
  _id: string;
  sku: string;
  size: string;
  color: string;
  stock: number;
  reserved?: number;
}

export interface ProductColor {
  name: string;
  hex: string;
}

export interface Product {
  _id: string;
  name: string;
  slug: string;
  description: string;
  category: Category | null;
  gender: 'men' | 'women' | 'unisex' | 'kids';
  price: number;
  compareAtPrice: number;
  images: string[];
  videos: string[];
  colors: ProductColor[];
  sizes: string[];
  variants: Variant[];
  totalStock: number;
  badge?: string;
  fabric?: string;
  care?: string;
  tags?: string[];
  status: 'active' | 'draft' | 'archived';
  ratings: { average: number; count: number };
  customizable?: boolean;
  featured?: boolean;
  studioType?: string;
  createdAt?: string;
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

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  pages: number;
}

export interface CartLine {
  _id: string;
  kind: 'standard' | 'custom';
  product: Pick<Product, '_id' | 'name' | 'slug' | 'images' | 'price' | 'compareAtPrice' | 'status'> | null;
  variantId?: string;
  size: string;
  color: string;
  qty: number;
  unitPrice: number;
  lineTotal: number;
  available: number;
  issue?: string | null;
  custom?: CustomSpec | null;
}

export interface CustomSpec {
  outfitId?: string;
  title?: string;
  fabricId?: string;
  fabricName?: string;
  fit?: string;
  monogram?: string;
  notes?: string;
  measurements?: Record<string, number>;
  previewImage?: string;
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

export interface Cart {
  items: CartLine[];
  totals: Totals;
  itemCount: number;
  hasIssues: boolean;
}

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
  | 'pending_payment'
  | 'confirmed'
  | 'processing'
  | 'shipped'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancelled'
  | 'payment_failed'
  | 'returned';

export interface OrderItem {
  _id: string;
  product?: string;
  name: string;
  image?: string;
  size: string;
  color?: string;
  qty: number;
  unitPrice: number;
  lineTotal: number;
  kind: 'standard' | 'custom';
  custom?: CustomSpec | null;
}

export interface TimelineEntry {
  status: string;
  note?: string;
  at: string;
}

export interface Order {
  _id: string;
  orderNumber: string;
  user?: string | { _id: string; name: string; email: string; phone?: string };
  items: OrderItem[];
  shippingAddress: Omit<Address, '_id' | 'isDefault' | 'label'>;
  totals: Totals;
  status: OrderStatus;
  payment: {
    method: 'razorpay' | 'cod';
    status: 'pending' | 'paid' | 'failed' | 'refunded' | 'partially_refunded';
    razorpayOrderId?: string;
    razorpayPaymentId?: string;
    paidAt?: string;
  };
  tracking?: { carrier?: string; number?: string; url?: string };
  timeline: TimelineEntry[];
  cancellation?: { reason?: string; at?: string; by?: string };
  refund?: { status: 'none' | 'pending' | 'processed' | 'failed' | 'manual'; amount?: number; reference?: string };
  returnRequest?: ReturnRequest | null;
  canCancel?: boolean;
  canReturn?: boolean;
  createdAt: string;
}

export interface ReturnRequest {
  _id: string;
  order: string | Order;
  user?: string | { _id: string; name: string; email: string };
  items: { orderItem: string; qty: number }[];
  reason: string;
  details?: string;
  status: 'requested' | 'approved' | 'rejected' | 'received' | 'refunded';
  adminNote?: string;
  refundAmount?: number;
  createdAt: string;
}

export interface FitProfile {
  heightCm: number;
  weightKg: number;
  chestIn: number;
  waistIn: number;
  hipIn: number;
  shoulderIn?: number;
  inseamIn?: number;
  bmi?: number;
  recommendedSize?: string;
  updatedAt?: string;
}

export interface Review {
  _id: string;
  rating: number;
  title: string;
  comment: string;
  fitFeedback?: string;
  sizePurchased?: string;
  user?: { name: string };
  createdAt: string;
}
