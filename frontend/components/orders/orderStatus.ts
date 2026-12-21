import type { OrderStatus } from '@/services/api';

export const STATUS_LABEL: Record<string, string> = {
  pending_payment: 'Waiting for payment',
  confirmed: 'Confirmed',
  processing: 'Being packed',
  shipped: 'Shipped',
  out_for_delivery: 'Out for delivery',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
  payment_failed: 'Payment failed',
  returned: 'Returned',
  return_requested: 'Return requested'
};

export const STATUS_TONE: Record<string, 'good' | 'warn' | 'bad' | 'info' | undefined> = {
  pending_payment: 'warn',
  confirmed: 'info',
  processing: 'info',
  shipped: 'info',
  out_for_delivery: 'info',
  delivered: 'good',
  cancelled: 'bad',
  payment_failed: 'bad',
  returned: undefined
};

export const RETURN_LABEL: Record<string, string> = {
  requested: 'Return requested',
  approved: 'Return approved',
  rejected: 'Return declined',
  received: 'Return received',
  // This closes the physical return. Only order.refund.status confirms payout.
  refunded: 'Return closed'
};

/** The normal path an order takes, in order. */
export const ORDER_STEPS: OrderStatus[] = ['confirmed', 'processing', 'shipped', 'out_for_delivery', 'delivered'];

export const inr = (n: number) => `₹${Math.round(n || 0).toLocaleString('en-IN')}`;
export const shortDate = (d: string | Date) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
export const dateTime = (d: string | Date) =>
  new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
