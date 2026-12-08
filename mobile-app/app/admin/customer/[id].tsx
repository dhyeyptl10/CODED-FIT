import React, { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { TopBar } from '../../../components/AppHeader';
import { OrderStatusPill } from '../../../components/OrderStatusPill';
import { Button, Divider, T } from '../../../components/ui/primitives';
import { ErrorState, Skeleton } from '../../../components/ui/states';
import { api, errorMessage } from '../../../lib/api';
import { confirmAction } from '../../../lib/confirm';
import { inr, shortDate } from '../../../lib/format';
import { useApi } from '../../../lib/useApi';
import { GUTTER } from '../../../lib/layout';
import type { Address, Order } from '../../../lib/types';
import { useToast } from '../../../context/ToastContext';
import { useSession } from '../../../context/SessionContext';
import type { CustomerRow } from '../customers';

export default function AdminCustomerDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const { user } = useSession();
  const q = useApi(() => api.get<{ customer: CustomerRow; orders: Order[]; addresses: Address[] }>(`/admin/customers/${id}`), [id]);
  const [busy, setBusy] = useState(false);

  if (q.error && !q.data)
    return (
      <View style={{ flex: 1, backgroundColor: '#fff' }}>
        <TopBar title="Customer" />
        <ErrorState message={q.error} onRetry={q.reload} />
      </View>
    );
  if (!q.data)
    return (
      <View style={{ flex: 1, backgroundColor: '#fff' }}>
        <TopBar title="Customer" />
        <View style={{ padding: GUTTER }}>
          <Skeleton style={{ height: 200 }} />
        </View>
      </View>
    );

  const { customer: c, orders, addresses } = q.data;
  const self = user?.id === c._id;

  const toggleBlock = () =>
    confirmAction(c.isActive ? 'Block customer?' : 'Unblock customer?', c.isActive ? 'They will be signed out and unable to sign in.' : 'They will be able to sign in again.', c.isActive ? 'Block' : 'Unblock', async () => {
      setBusy(true);
      try {
        await api.patch(`/admin/customers/${c._id}`, { isActive: !c.isActive });
        toast.show(c.isActive ? 'Customer blocked' : 'Customer unblocked');
        q.reload();
      } catch (e) {
        toast.show(errorMessage(e), { tone: 'error' });
      } finally {
        setBusy(false);
      }
    });

  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }}>
      <TopBar title={c.name} />
      <ScrollView contentContainerStyle={{ padding: GUTTER, gap: 16, paddingBottom: 48, maxWidth: 760, width: '100%', alignSelf: 'center' }}>
        <View style={{ gap: 4 }}>
          <T variant="bodyStrong">{c.email}</T>
          {c.phone ? <T>{c.phone}</T> : null}
          <T variant="small">
            Joined {shortDate(c.createdAt)}, {c.orderCount} orders, {inr(c.totalSpent)} spent
          </T>
        </View>
        {!self && <Button label={c.isActive ? 'Block customer' : 'Unblock customer'} kind="secondary" onPress={toggleBlock} loading={busy} />}

        <Divider />
        <T variant="heading">Orders</T>
        {orders.length === 0 ? (
          <T variant="small">No orders yet.</T>
        ) : (
          orders.map(o => (
            <Pressable key={o._id} onPress={() => router.push({ pathname: '/admin/order/[id]', params: { id: o._id } })} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 }} accessibilityRole="button">
              <T variant="label" style={{ flex: 1 }}>
                #{o.orderNumber}, {shortDate(o.createdAt)}
              </T>
              <OrderStatusPill status={o.status} />
              <T variant="label">{inr(o.totals.total)}</T>
            </Pressable>
          ))
        )}

        <Divider />
        <T variant="heading">Addresses</T>
        {addresses.length === 0 ? (
          <T variant="small">No saved addresses.</T>
        ) : (
          addresses.map(a => (
            <T key={a._id} variant="small">
              {a.fullName}, {a.line1}, {a.city} {a.postalCode}
            </T>
          ))
        )}
      </ScrollView>
    </View>
  );
}
