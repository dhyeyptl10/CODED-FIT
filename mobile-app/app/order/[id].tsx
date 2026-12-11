/**
 * Order detail — status, tracking timeline, items, totals, address and the
 * actions the server allows right now (pay, cancel, request a return).
 */
import React, { useState } from 'react';
import { Linking, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { Feather } from '@expo/vector-icons';
import { TopBar } from '../../components/AppHeader';
import { AddressCard } from '../../components/AddressCard';
import { OrderStatusPill } from '../../components/OrderStatusPill';
import { TotalsBlock } from '../../components/TotalsBlock';
import { Sheet } from '../../components/ui/Sheet';
import { Button, Chip, Divider, Field, T } from '../../components/ui/primitives';
import { ErrorState, Skeleton } from '../../components/ui/states';
import { COLORS } from '../../constants/theme';
import { api, errorMessage, mediaUrl } from '../../lib/api';
import { dateTime, inr, statusLabel } from '../../lib/format';
import { useApi } from '../../lib/useApi';
import { GUTTER } from '../../lib/layout';
import { useRequireAuth } from '../../lib/useRequireAuth';
import type { Order } from '../../lib/types';
import { useToast } from '../../context/ToastContext';

const FLOW = ['confirmed', 'processing', 'shipped', 'out_for_delivery', 'delivered'];
const CANCEL_REASONS = ['Ordered by mistake', 'Found a better price', 'Delivery is too slow', 'Want a different size or colour', 'Other'];
const RETURN_REASONS = ['Size does not fit', 'Not as described', 'Damaged or defective', 'Received the wrong item', 'Other'];

export default function OrderDetailScreen() {
  const allowed = useRequireAuth();
  const router = useRouter();
  const toast = useToast();
  const { id, placed } = useLocalSearchParams<{ id: string; placed?: string }>();
  const q = useApi(() => api.get<{ order: Order }>(`/orders/${id}`), [id], { enabled: allowed });
  const [cancelOpen, setCancelOpen] = useState(false);
  const [returnOpen, setReturnOpen] = useState(false);

  if (q.error && !q.data) {
    return (
      <View style={{ flex: 1, backgroundColor: '#fff' }}>
        <TopBar title="Order" />
        <ErrorState message={q.error} onRetry={q.reload} />
      </View>
    );
  }
  const order = q.data?.order;
  if (!order) {
    return (
      <View style={{ flex: 1, backgroundColor: '#fff' }}>
        <TopBar title="Order" />
        <View style={{ padding: GUTTER, gap: 12 }}>
          <Skeleton style={{ height: 80 }} />
          <Skeleton style={{ height: 200 }} />
        </View>
      </View>
    );
  }

  const stepIndex = FLOW.indexOf(order.status);
  const showFlow = stepIndex >= 0;

  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }}>
      <TopBar title={`Order #${order.orderNumber}`} onBack={() => (placed ? router.replace('/orders') : router.back())} />
      <ScrollView
        contentContainerStyle={{ padding: GUTTER, gap: 24, paddingBottom: 48, maxWidth: 720, width: '100%', alignSelf: 'center' }}
        refreshControl={<RefreshControl refreshing={q.loading} onRefresh={q.reload} tintColor={COLORS.textPrimary} />}
      >
        {placed && order.status !== 'pending_payment' && order.status !== 'payment_failed' && (
          <View style={s.banner}>
            <Feather name="check-circle" size={20} color={COLORS.success} />
            <View style={{ flex: 1 }}>
              <T variant="bodyStrong">Order placed</T>
              <T variant="small">Thank you. You can follow its progress on this page.</T>
            </View>
          </View>
        )}

        <View style={{ gap: 6 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <T variant="title">{statusLabel(order.status)}</T>
            <OrderStatusPill status={order.status} />
          </View>
          <T variant="small">
            Placed {dateTime(order.createdAt)}. {order.payment.method === 'cod' ? 'Cash on delivery' : 'Online payment'}:{' '}
            {{ pending: order.payment.method === 'cod' ? 'pay when it arrives' : 'not paid yet', paid: 'paid', failed: 'payment failed', refunded: 'refunded', partially_refunded: 'partly refunded' }[order.payment.status]}.
          </T>
        </View>

        {order.status === 'pending_payment' && (
          <View style={{ gap: 8 }}>
            <T>This order is waiting for payment. Unpaid orders are released after 30 minutes.</T>
            <Button label={`Pay ${inr(order.totals.total)}`} onPress={() => router.push({ pathname: '/pay', params: { orderId: order._id } })} />
          </View>
        )}

        {showFlow && (
          <View style={s.flow} accessibilityLabel={`Progress: ${statusLabel(order.status)}`}>
            {FLOW.map((st, i) => (
              <View key={st} style={{ flex: 1, gap: 6 }}>
                <View style={[s.flowBar, i <= stepIndex && { backgroundColor: COLORS.textPrimary }]} />
                <T variant="caption" style={i <= stepIndex && { color: COLORS.textPrimary }}>
                  {statusLabel(st)}
                </T>
              </View>
            ))}
          </View>
        )}

        {order.tracking?.number ? (
          <Pressable
            onPress={() => order.tracking?.url && Linking.openURL(order.tracking.url)}
            disabled={!order.tracking?.url}
            style={s.tracking}
            accessibilityRole={order.tracking?.url ? 'link' : undefined}
          >
            <Feather name="truck" size={18} color={COLORS.textPrimary} />
            <View style={{ flex: 1 }}>
              <T variant="bodyStrong">{order.tracking.carrier || 'Courier'}</T>
              <T variant="small">Tracking number {order.tracking.number}</T>
            </View>
            {order.tracking.url ? <Feather name="external-link" size={16} color={COLORS.textPrimary} /> : null}
          </Pressable>
        ) : null}

        <View style={{ gap: 12 }}>
          <T variant="heading">Items</T>
          {order.items.map(i => (
            <View key={i._id} style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
              <Image source={mediaUrl(i.custom?.previewImage || i.image)} style={{ width: 56, height: 70, backgroundColor: COLORS.panel }} contentFit="cover" />
              <View style={{ flex: 1 }}>
                <T variant="bodyStrong">{i.name}</T>
                <T variant="small">
                  {i.size}
                  {i.color ? `, ${i.color}` : ''} × {i.qty}
                  {i.kind === 'custom' ? ', made to measure' : ''}
                </T>
              </View>
              <T variant="bodyStrong">{inr(i.lineTotal)}</T>
            </View>
          ))}
        </View>

        <TotalsBlock totals={order.totals} />

        {order.refund && order.refund.status !== 'none' && (
          <View style={s.note}>
            <T variant="bodyStrong">Refund {order.refund.status === 'processed' ? 'processed' : order.refund.status === 'failed' ? 'failed' : 'in progress'}</T>
            <T variant="small">
              {inr(order.refund.amount)}
              {order.refund.status === 'processed' ? ' returned to your original payment method. Banks take 5–7 working days to show it.' : order.refund.status === 'manual' ? ' will be paid by bank transfer or UPI; our team will contact you.' : ''}
            </T>
          </View>
        )}

        {order.returnRequest && (
          <View style={s.note}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <T variant="bodyStrong">Return</T>
              <OrderStatusPill status={order.returnRequest.status} />
            </View>
            <T variant="small">Reason: {order.returnRequest.reason}</T>
            {order.returnRequest.adminNote ? <T variant="small">Note from us: {order.returnRequest.adminNote}</T> : null}
          </View>
        )}

        <View style={{ gap: 10 }}>
          <T variant="heading">Delivery address</T>
          <AddressCard address={order.shippingAddress} />
        </View>

        {!!order.timeline?.length && (
          <View style={{ gap: 10 }}>
            <T variant="heading">History</T>
            {[...order.timeline].reverse().map((t, idx) => (
              <View key={idx} style={{ flexDirection: 'row', gap: 12 }}>
                <View style={[s.dot, idx === 0 && { backgroundColor: COLORS.textPrimary }]} />
                <View style={{ flex: 1 }}>
                  <T variant="label">{statusLabel(t.status)}</T>
                  {t.note ? <T variant="small">{t.note}</T> : null}
                  <T variant="caption">{dateTime(t.at)}</T>
                </View>
              </View>
            ))}
          </View>
        )}

        {(order.canCancel || order.canReturn) && <Divider />}
        {order.canCancel && <Button label="Cancel order" kind="secondary" onPress={() => setCancelOpen(true)} />}
        {order.canReturn && <Button label="Request a return" kind="secondary" onPress={() => setReturnOpen(true)} />}
      </ScrollView>

      <ReasonSheet
        visible={cancelOpen}
        title="Cancel order"
        reasons={CANCEL_REASONS}
        confirm="Cancel order"
        note={order.payment.status === 'paid' ? `${inr(order.totals.total)} will be refunded to your original payment method.` : undefined}
        onClose={() => setCancelOpen(false)}
        onSubmit={async (reason, details) => {
          await api.post(`/orders/${order._id}/cancel`, { reason, details });
          toast.show('Order cancelled');
          setCancelOpen(false);
          q.reload();
        }}
      />
      <ReasonSheet
        visible={returnOpen}
        title="Request a return"
        reasons={RETURN_REASONS}
        confirm="Submit request"
        note="We'll review it within 2 working days and arrange a pickup. Refunds go to your original payment method once the item is received."
        onClose={() => setReturnOpen(false)}
        onSubmit={async (reason, details) => {
          await api.post(`/orders/${order._id}/return`, { reason, details, items: order.items.map(i => ({ orderItem: i._id, qty: i.qty })) });
          toast.show('Return requested');
          setReturnOpen(false);
          q.reload();
        }}
      />
    </View>
  );
}

function ReasonSheet({
  visible,
  title,
  reasons,
  confirm,
  note,
  onClose,
  onSubmit,
}: {
  visible: boolean;
  title: string;
  reasons: string[];
  confirm: string;
  note?: string;
  onClose: () => void;
  onSubmit: (reason: string, details: string) => Promise<void>;
}) {
  const [reason, setReason] = useState<string | null>(null);
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!reason) return setError('Choose a reason.');
    setBusy(true);
    setError(null);
    try {
      await onSubmit(reason, details.trim());
      setReason(null);
      setDetails('');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet visible={visible} onClose={onClose} title={title} footer={<Button label={confirm} kind="danger" onPress={submit} loading={busy} />}>
      <View style={{ gap: 14, paddingVertical: 14 }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {reasons.map(r => (
            <Chip key={r} label={r} active={reason === r} onPress={() => setReason(r)} />
          ))}
        </View>
        <Field label="Anything else? (optional)" value={details} onChangeText={setDetails} multiline maxLength={500} error={error} />
        {note ? <T variant="small">{note}</T> : null}
      </View>
    </Sheet>
  );
}

const s = StyleSheet.create({
  banner: { flexDirection: 'row', gap: 12, alignItems: 'center', padding: 14, backgroundColor: COLORS.successLight },
  flow: { flexDirection: 'row', gap: 6 },
  flowBar: { height: 3, backgroundColor: COLORS.panel },
  tracking: { flexDirection: 'row', gap: 12, alignItems: 'center', padding: 14, backgroundColor: COLORS.bgSecondary },
  note: { gap: 4, padding: 14, backgroundColor: COLORS.bgSecondary },
  dot: { width: 9, height: 9, marginTop: 5, backgroundColor: COLORS.borderDark },
});
