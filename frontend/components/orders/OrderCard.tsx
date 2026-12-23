'use client';

import React from 'react';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import type { ApiOrder } from '@/services/api';
import { RETURN_LABEL, STATUS_LABEL, STATUS_TONE, inr, shortDate } from './orderStatus';

/** One order in the order list; the whole card opens the order. */
export const OrderCard: React.FC<{ order: ApiOrder }> = ({ order }) => {
  const count = order.items.reduce((n, i) => n + i.qty, 0);
  const label = order.returnRequest ? RETURN_LABEL[order.returnRequest.status] : STATUS_LABEL[order.status] || order.status;
  return (
    <Link href={`/account/orders/${order._id}`} className="group block bg-surface border border-border-light hover:border-obsidian transition-colors">
      <div className="p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 border-b border-border-light">
        <div>
          <p className="font-semibold text-obsidian">Order {order.orderNumber}</p>
          <p className="text-xs text-gray-500 mt-0.5">Placed {shortDate(order.createdAt)} · {count} item{count === 1 ? '' : 's'} · {inr(order.totals.total)}</p>
        </div>
        <div className="flex items-center gap-3">
          <span className="cf-status" data-tone={order.returnRequest ? 'warn' : STATUS_TONE[order.status]}>{label}</span>
          <ChevronRight size={18} className="text-gray-400 group-hover:text-obsidian" />
        </div>
      </div>
      <div className="p-4 sm:p-5 flex gap-3 overflow-x-auto">
        {order.items.slice(0, 5).map(i => (
          <div key={i._id} className="shrink-0 w-16">
            <img src={i.image || '/images/placeholder.svg'} alt={i.name} className="w-16 h-20 object-cover bg-alabaster-card" />
          </div>
        ))}
        {order.items.length > 5 && <span className="self-center text-sm text-gray-500">+{order.items.length - 5} more</span>}
        {order.status === 'pending_payment' && (
          <span className="self-center ml-auto text-sm font-semibold text-vermillion whitespace-nowrap">Complete payment →</span>
        )}
      </div>
    </Link>
  );
};
