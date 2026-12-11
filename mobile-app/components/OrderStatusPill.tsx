import React from 'react';
import { statusLabel } from '../lib/format';
import { Pill } from './ui/primitives';

export function OrderStatusPill({ status }: { status: string }) {
  const tone =
    status === 'delivered' || status === 'refunded'
      ? 'positive'
      : status === 'cancelled' || status === 'payment_failed' || status === 'rejected'
        ? 'negative'
        : status === 'pending_payment' || status === 'requested'
          ? 'caution'
          : 'neutral';
  return <Pill label={statusLabel(status)} tone={tone} />;
}
