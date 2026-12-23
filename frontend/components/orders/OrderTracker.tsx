'use client';

import React from 'react';
import { Check } from 'lucide-react';
import type { ApiOrder } from '@/services/api';
import { ORDER_STEPS, STATUS_LABEL, dateTime } from './orderStatus';

/** Delivery progress for an order, built from its real status history. */
export const OrderTracker: React.FC<{ order: ApiOrder }> = ({ order }) => {
  if (['cancelled', 'payment_failed', 'pending_payment'].includes(order.status)) return null;
  const current = order.status === 'returned' ? ORDER_STEPS.length - 1 : ORDER_STEPS.indexOf(order.status);
  const when = (s: string) => order.timeline.find(t => t.status === s)?.at;

  return (
    <ol className="grid grid-cols-5 gap-1" aria-label="Delivery progress">
      {ORDER_STEPS.map((step, i) => {
        const done = i <= current;
        const at = when(step);
        return (
          <li key={step} className="flex flex-col items-start gap-2 min-w-0">
            <div className="w-full flex items-center">
              <span className={`w-6 h-6 rounded-full shrink-0 flex items-center justify-center text-[11px] font-bold ${done ? 'bg-obsidian text-white' : 'bg-surface border border-gray-300 text-gray-400'} ${i === current ? 'ring-4 ring-red-100 !bg-vermillion' : ''}`}>
                {done ? <Check size={13} /> : i + 1}
              </span>
              {i < ORDER_STEPS.length - 1 && <span className={`h-0.5 flex-1 ${i < current ? 'bg-obsidian' : 'bg-gray-200'}`} />}
            </div>
            <span className={`text-[11px] sm:text-xs leading-tight ${done ? 'text-obsidian font-semibold' : 'text-gray-400'}`}>{STATUS_LABEL[step]}</span>
            {at && <span className="hidden sm:block text-[11px] text-gray-500">{dateTime(at)}</span>}
          </li>
        );
      })}
    </ol>
  );
};
