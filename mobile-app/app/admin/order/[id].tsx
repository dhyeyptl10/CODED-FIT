import React, { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { TopBar } from '../../../components/AppHeader';
import { AddressCard } from '../../../components/AddressCard';
import { OrderStatusPill } from '../../../components/OrderStatusPill';
import { TotalsBlock } from '../../../components/TotalsBlock';
import { Button, Divider, Field, Pill, T } from '../../../components/ui/primitives';
import { ErrorState, Skeleton } from '../../../components/ui/states';
import { COLORS } from '../../../constants/theme';
import { api, errorMessage } from '../../../lib/api';
import { confirmAction } from '../../../lib/confirm';
import { dateTime, inr, statusLabel } from '../../../lib/format';
import { useApi } from '../../../lib/useApi';
import { GUTTER } from '../../../lib/layout';
import type { Order } from '../../../lib/types';
import { useToast } from '../../../context/ToastContext';

/** Allowed forward moves; the server enforces the same table. */
const NEXT: Record<string, string[]> = {
  confirmed: ['processing'],
  processing: ['shipped'],
  shipped: ['out_for_delivery', 'delivered'],
  out_for_delivery: ['delivered'],
};

export default function AdminOrderDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const toast = useToast();
  const q = useApi(() => api.get<{ order: Order }>(`/admin/orders/${id}`), [id]);
  const [carrier, setCarrier] = useState('');
  const [number, setNumber] = useState('');
  const [url, setUrl] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const order = q.data?.order;
  useEffect(() => {
    if (order) {
      setCarrier(order.tracking?.carrier ?? '');
      setNumber(order.tracking?.number ?? '');
      setUrl(order.tracking?.url ?? '');
    }
  }, [order?._id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (q.error && !order)
    return (
      <View style={{ flex: 1, backgroundColor: '#fff' }}>
        <TopBar title="Order" />
        <ErrorState message={q.error} onRetry={q.reload} />
      </View>
    );
  if (!order)
    return (
      <View style={{ flex: 1, backgroundColor: '#fff' }}>
        <TopBar title="Order" />
        <View style={{ padding: GUTTER }}>
          <Skeleton style={{ height: 300 }} />
        </View>
      </View>
    );

  const act = async (key: string, fn: () => Promise<unknown>, done: string) => {
    setBusy(key);
    try {
      await fn();
      toast.show(done);
      setNote('');
      q.reload();
    } catch (e) {
      toast.show(errorMessage(e), { tone: 'error' });
    } finally {
      setBusy(null);
    }
  };

  const customer = typeof order.user === 'object' ? order.user : null;
  const next = NEXT[order.status] ?? [];
  const cancellable = ['pending_payment', 'confirmed', 'processing'].includes(order.status);
  const refundable = order.payment.status === 'paid' && (order.status === 'cancelled' || order.status === 'returned') && (!order.refund || ['none', 'failed'].includes(order.refund.status));

  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }}>
      <TopBar title={`#${order.orderNumber}`} />
      <ScrollView contentContainerStyle={{ padding: GUTTER, gap: 20, paddingBottom: 60, maxWidth: 760, width: '100%', alignSelf: 'center' }}>
        <View style={{ gap: 6 }}>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <OrderStatusPill status={order.status} />
            <Pill label={`${order.payment.method.toUpperCase()} ${order.payment.status}`} tone={order.payment.status === 'paid' ? 'positive' : 'neutral'} />
            {order.refund && order.refund.status !== 'none' && <Pill label={`Refund ${order.refund.status} ${inr(order.refund.amount)}`} tone="caution" />}
          </View>
          <T variant="small">Placed {dateTime(order.createdAt)}</T>
          {customer && (
            <T variant="small">
              {customer.name}, {customer.email}
              {customer.phone ? `, ${customer.phone}` : ''}
            </T>
          )}
          {order.payment.razorpayPaymentId ? <T variant="caption">Razorpay payment {order.payment.razorpayPaymentId}</T> : null}
        </View>

        <View style={{ gap: 8 }}>
          {order.items.map(i => (
            <View key={i._id} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
              <T style={{ flex: 1 }}>
                {i.name} ({i.size}
                {i.color ? `, ${i.color}` : ''}) × {i.qty}
                {i.kind === 'custom' ? ' — made to measure' : ''}
              </T>
              <T variant="bodyStrong">{inr(i.lineTotal)}</T>
            </View>
          ))}
        </View>
        <TotalsBlock totals={order.totals} />
        <AddressCard address={order.shippingAddress} />

        <Divider />
        <T variant="heading">Fulfilment</T>
        <Field label="Note for this update (optional)" value={note} onChangeText={setNote} />
        {next.includes('shipped') && (
          <>
            <Field label="Courier" value={carrier} onChangeText={setCarrier} placeholder="Delhivery, Blue Dart…" />
            <Field label="Tracking number" value={number} onChangeText={setNumber} />
            <Field label="Tracking link (optional)" value={url} onChangeText={setUrl} autoCapitalize="none" />
          </>
        )}
        {next.map(st => (
          <Button
            key={st}
            label={`Mark ${statusLabel(st).toLowerCase()}`}
            loading={busy === st}
            onPress={() => {
              if (st === 'shipped' && !number.trim()) return toast.show('Add a tracking number before shipping', { tone: 'error' });
              act(st, () => api.patch(`/admin/orders/${order._id}/status`, { status: st, note, tracking: st === 'shipped' ? { carrier, number, url } : undefined }), `Marked ${statusLabel(st).toLowerCase()}`);
            }}
          />
        ))}
        {!next.length && !cancellable && <T variant="small">No further fulfilment steps for this order.</T>}

        {cancellable && (
          <Button
            label="Cancel order"
            kind="secondary"
            loading={busy === 'cancel'}
            onPress={() =>
              confirmAction('Cancel this order?', order.payment.status === 'paid' ? 'Stock is released and a refund is started.' : 'Stock is released.', 'Cancel order', () =>
                act('cancel', () => api.post(`/admin/orders/${order._id}/cancel`, { reason: note || 'Cancelled by store' }), 'Order cancelled')
              )
            }
          />
        )}
        {refundable && (
          <Button
            label={`Refund ${inr(order.totals.total)}`}
            kind="danger"
            loading={busy === 'refund'}
            onPress={() =>
              confirmAction('Issue refund?', `${inr(order.totals.total)} to the original payment method.`, 'Refund', () =>
                act('refund', () => api.post(`/admin/orders/${order._id}/refund`, { note }), 'Refund started')
              )
            }
          />
        )}
        {order.refund?.status === 'manual' && (
          <Button
            label="Mark manual refund paid"
            kind="secondary"
            loading={busy === 'manual'}
            onPress={() => act('manual', () => api.post(`/admin/orders/${order._id}/refund/complete`, { reference: note }), 'Refund marked as paid')}
          />
        )}

        <Divider />
        <T variant="heading">History</T>
        {[...order.timeline].reverse().map((t, i) => (
          <View key={i}>
            <T variant="label">{statusLabel(t.status)}</T>
            {t.note ? <T variant="small">{t.note}</T> : null}
            <T variant="caption" style={{ color: COLORS.textMuted }}>
              {dateTime(t.at)}
            </T>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}
