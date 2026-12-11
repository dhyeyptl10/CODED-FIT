import React, { useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { TopBar } from '../../components/AppHeader';
import { OrderStatusPill } from '../../components/OrderStatusPill';
import { Sheet } from '../../components/ui/Sheet';
import { Button, Chip, Field, T } from '../../components/ui/primitives';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { COLORS } from '../../constants/theme';
import { api, errorMessage } from '../../lib/api';
import { inr, shortDate } from '../../lib/format';
import { useApi } from '../../lib/useApi';
import { GUTTER } from '../../lib/layout';
import type { Order, ReturnRequest } from '../../lib/types';
import { useToast } from '../../context/ToastContext';

const ACTIONS: Record<string, { to: string; label: string; kind?: 'danger' | 'secondary' }[]> = {
  requested: [
    { to: 'approved', label: 'Approve and arrange pickup' },
    { to: 'rejected', label: 'Decline', kind: 'secondary' },
  ],
  approved: [{ to: 'received', label: 'Mark item received' }],
  received: [{ to: 'refunded', label: 'Refund customer', kind: 'danger' }],
};

export default function AdminReturns() {
  const router = useRouter();
  const toast = useToast();
  const [status, setStatus] = useState('requested');
  const list = useApi(() => api.get<{ returns: ReturnRequest[] }>('/admin/returns', { status }), [status]);
  const [active, setActive] = useState<ReturnRequest | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const act = async (to: string) => {
    if (!active) return;
    if (to === 'rejected' && note.trim().length < 5) return toast.show('Add a note explaining why it was declined', { tone: 'error' });
    setBusy(to);
    try {
      await api.patch(`/admin/returns/${active._id}`, { status: to, adminNote: note.trim() });
      toast.show('Return updated');
      setActive(null);
      setNote('');
      list.reload();
    } catch (e) {
      toast.show(errorMessage(e), { tone: 'error' });
    } finally {
      setBusy(null);
    }
  };

  const order = active && typeof active.order === 'object' ? (active.order as Order) : null;

  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }}>
      <TopBar title="Returns" />
      <View style={{ flexDirection: 'row', gap: 8, padding: GUTTER, flexWrap: 'wrap' }}>
        {['requested', 'approved', 'received', 'refunded', 'rejected', ''].map(st => (
          <Chip key={st || 'all'} label={st ? st[0].toUpperCase() + st.slice(1) : 'All'} active={status === st} onPress={() => setStatus(st)} />
        ))}
      </View>
      {list.error && !list.data ? (
        <ErrorState message={list.error} onRetry={list.reload} />
      ) : !list.data ? (
        <View style={{ padding: GUTTER }}>
          <Skeleton style={{ height: 160 }} />
        </View>
      ) : (
        <FlatList
          data={list.data.returns}
          keyExtractor={r => r._id}
          contentContainerStyle={{ paddingHorizontal: GUTTER, paddingBottom: 40, maxWidth: 860, width: '100%', alignSelf: 'center' }}
          ListEmptyComponent={<EmptyState icon="rotate-ccw" title="No returns" />}
          renderItem={({ item: r }) => {
            const o = typeof r.order === 'object' ? (r.order as Order) : null;
            const u = typeof r.user === 'object' ? r.user : null;
            return (
              <View style={s.row}>
                <View style={{ flex: 1, gap: 3 }}>
                  <T variant="bodyStrong">#{o?.orderNumber}</T>
                  <T variant="small">
                    {u?.name}, {shortDate(r.createdAt)}
                  </T>
                  <T variant="small">Reason: {r.reason}</T>
                  {r.details ? <T variant="caption">{r.details}</T> : null}
                </View>
                <View style={{ alignItems: 'flex-end', gap: 6 }}>
                  <OrderStatusPill status={r.status} />
                  {ACTIONS[r.status] && (
                    <Button
                      label="Review"
                      kind="secondary"
                      full={false}
                      style={{ minHeight: 38 }}
                      onPress={() => {
                        setActive(r);
                        setNote(r.adminNote ?? '');
                      }}
                    />
                  )}
                </View>
              </View>
            );
          }}
        />
      )}
      <Sheet visible={!!active} onClose={() => setActive(null)} title="Review return">
        {active && (
          <View style={{ gap: 12, paddingVertical: 14 }}>
            {order && (
              <>
                <T variant="bodyStrong">
                  Order #{order.orderNumber}, {inr(order.totals.total)}
                </T>
                {order.items.map(i => (
                  <T key={i._id} variant="small">
                    {i.name} ({i.size}) × {i.qty}
                  </T>
                ))}
                <Button label="Open order" kind="ghost" onPress={() => router.push({ pathname: '/admin/order/[id]', params: { id: order._id } })} />
              </>
            )}
            <T>Reason: {active.reason}</T>
            {active.details ? <T variant="small">{active.details}</T> : null}
            <Field label="Note to customer" value={note} onChangeText={setNote} multiline />
            {(ACTIONS[active.status] ?? []).map(a => (
              <Button key={a.to} label={a.label} kind={a.kind ?? 'primary'} loading={busy === a.to} onPress={() => act(a.to)} />
            ))}
            {active.status === 'received' && (
              <T variant="small" style={{ color: COLORS.textMuted }}>
                Online payments are refunded through Razorpay. Cash-on-delivery refunds are recorded as manual and paid by bank transfer or UPI.
              </T>
            )}
          </View>
        )}
      </Sheet>
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: COLORS.border },
});
