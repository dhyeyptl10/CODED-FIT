import React, { useCallback } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { TopBar } from '../../components/AppHeader';
import { OrderStatusPill } from '../../components/OrderStatusPill';
import { Divider, Row, T } from '../../components/ui/primitives';
import { ErrorState, Skeleton } from '../../components/ui/states';
import { COLORS } from '../../constants/theme';
import { api } from '../../lib/api';
import { inr, shortDate } from '../../lib/format';
import { useApi } from '../../lib/useApi';
import { GUTTER } from '../../lib/layout';
import type { Order } from '../../lib/types';

interface Metrics {
  revenue: number;
  revenue30d: number;
  orders: number;
  orders30d: number;
  awaitingFulfilment: number;
  customers: number;
  products: number;
  lowStockVariants: number;
  openReturns: number;
  pendingRefunds: number;
  recentOrders: Order[];
}

export default function AdminHome() {
  const router = useRouter();
  const m = useApi(() => api.get<{ metrics: Metrics }>('/admin/metrics'), []);
  useFocusEffect(
    useCallback(() => {
      m.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])
  );
  const d = m.data?.metrics;

  return (
    <View style={{ flex: 1, backgroundColor: COLORS.bgSecondary }}>
      <TopBar title="Admin" />
      <ScrollView
        contentContainerStyle={{ paddingBottom: 40, gap: 12, maxWidth: 900, width: '100%', alignSelf: 'center' }}
        refreshControl={<RefreshControl refreshing={m.loading} onRefresh={m.reload} tintColor={COLORS.textPrimary} />}
      >
        {m.error && !d ? (
          <ErrorState message={m.error} onRetry={m.reload} />
        ) : !d ? (
          <View style={{ padding: GUTTER, gap: 10 }}>
            <Skeleton style={{ height: 160 }} />
          </View>
        ) : (
          <View style={s.stats}>
            <Stat label="Paid revenue, 30 days" value={inr(d.revenue30d)} sub={`${inr(d.revenue)} all time`} />
            <Stat label="Orders, 30 days" value={String(d.orders30d)} sub={`${d.orders} all time`} />
            <Stat label="To fulfil" value={String(d.awaitingFulfilment)} sub="Confirmed or packing" onPress={() => router.push({ pathname: '/admin/orders', params: { status: 'confirmed' } })} />
            <Stat label="Low-stock sizes" value={String(d.lowStockVariants)} sub="5 or fewer left" onPress={() => router.push('/admin/inventory')} />
            <Stat label="Open returns" value={String(d.openReturns)} sub="Requested or approved" onPress={() => router.push('/admin/returns')} />
            <Stat label="Refunds pending" value={String(d.pendingRefunds)} sub="Need action" onPress={() => router.push({ pathname: '/admin/orders', params: { status: 'refunds' } })} />
          </View>
        )}

        <View style={{ backgroundColor: '#fff' }}>
          <Row icon="tag" label="Products" value={d ? String(d.products) : undefined} onPress={() => router.push('/admin/products')} />
          <Divider style={{ marginLeft: 52 }} />
          <Row icon="folder" label="Categories" onPress={() => router.push('/admin/categories')} />
          <Divider style={{ marginLeft: 52 }} />
          <Row icon="box" label="Inventory" onPress={() => router.push('/admin/inventory')} />
          <Divider style={{ marginLeft: 52 }} />
          <Row icon="package" label="Orders" onPress={() => router.push('/admin/orders')} />
          <Divider style={{ marginLeft: 52 }} />
          <Row icon="x-octagon" label="Cancellations" onPress={() => router.push({ pathname: '/admin/orders', params: { status: 'cancelled' } })} />
          <Divider style={{ marginLeft: 52 }} />
          <Row icon="rotate-ccw" label="Returns" onPress={() => router.push('/admin/returns')} />
          <Divider style={{ marginLeft: 52 }} />
          <Row icon="credit-card" label="Refunds" onPress={() => router.push({ pathname: '/admin/orders', params: { status: 'refunds' } })} />
          <Divider style={{ marginLeft: 52 }} />
          <Row icon="users" label="Customers" value={d ? String(d.customers) : undefined} onPress={() => router.push('/admin/customers')} />
          <Divider style={{ marginLeft: 52 }} />
          <Row icon="percent" label="Coupons" onPress={() => router.push('/admin/coupons')} />
        </View>

        {!!d?.recentOrders.length && (
          <View style={{ backgroundColor: '#fff', padding: GUTTER, gap: 10 }}>
            <T variant="heading">Recent orders</T>
            {d.recentOrders.map(o => (
              <View key={o._id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <T variant="label" style={{ flex: 1 }} onPress={() => router.push({ pathname: '/admin/order/[id]', params: { id: o._id } })}>
                  #{o.orderNumber}
                </T>
                <T variant="small">{shortDate(o.createdAt)}</T>
                <OrderStatusPill status={o.status} />
                <T variant="label">{inr(o.totals.total)}</T>
              </View>
            ))}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

function Stat({ label, value, sub, onPress }: { label: string; value: string; sub?: string; onPress?: () => void }) {
  return (
    <View style={s.stat} onTouchEnd={onPress} accessibilityRole={onPress ? 'button' : undefined}>
      <T variant="caption">{label}</T>
      <T variant="display" style={{ fontSize: 22 }}>
        {value}
      </T>
      {sub ? <T variant="caption">{sub}</T> : null}
    </View>
  );
}

const s = StyleSheet.create({
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 1, backgroundColor: COLORS.border },
  stat: { flexGrow: 1, flexBasis: '45%', backgroundColor: '#fff', padding: 16, gap: 4 },
});
