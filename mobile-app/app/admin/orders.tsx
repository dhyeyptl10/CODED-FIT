import React, { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { TopBar } from '../../components/AppHeader';
import { OrderStatusPill } from '../../components/OrderStatusPill';
import { Chip, Pill, T } from '../../components/ui/primitives';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { COLORS, TYPE } from '../../constants/theme';
import { api } from '../../lib/api';
import { inr, shortDate } from '../../lib/format';
import { useApi } from '../../lib/useApi';
import { GUTTER } from '../../lib/layout';
import type { Order, Paged } from '../../lib/types';

const FILTERS = [
  ['', 'All'],
  ['pending_payment', 'Awaiting payment'],
  ['confirmed', 'Confirmed'],
  ['processing', 'Packing'],
  ['shipped', 'Shipped'],
  ['out_for_delivery', 'Out for delivery'],
  ['delivered', 'Delivered'],
  ['cancelled', 'Cancelled'],
  ['returned', 'Returned'],
  ['refunds', 'Refunds'],
];

export default function AdminOrders() {
  const router = useRouter();
  const params = useLocalSearchParams<{ status?: string }>();
  const [status, setStatus] = useState(params.status ?? '');
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setDebounced(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);

  const list = useApi(() => api.get<Paged<Order>>('/admin/orders', { status, search: debounced, limit: 100 }), [status, debounced]);
  useFocusEffect(
    useCallback(() => {
      list.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])
  );

  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }}>
      <TopBar title="Orders" />
      <View style={{ paddingTop: GUTTER, gap: 10 }}>
        <TextInput value={q} onChangeText={setQ} placeholder="Order number, name or email" placeholderTextColor={COLORS.textLight} style={s.search} accessibilityLabel="Search orders" />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: GUTTER }}>
          {FILTERS.map(([id, label]) => (
            <Chip key={id || 'all'} label={label} active={status === id} onPress={() => setStatus(id)} />
          ))}
        </ScrollView>
      </View>
      {list.error && !list.data ? (
        <ErrorState message={list.error} onRetry={list.reload} />
      ) : !list.data ? (
        <View style={{ padding: GUTTER }}>
          <Skeleton style={{ height: 200 }} />
        </View>
      ) : (
        <FlatList
          data={list.data.items}
          keyExtractor={o => o._id}
          contentContainerStyle={{ padding: GUTTER, maxWidth: 900, width: '100%', alignSelf: 'center' }}
          ListHeaderComponent={<T variant="small">{list.data.total} orders</T>}
          ListEmptyComponent={<EmptyState icon="package" title="No orders here" />}
          renderItem={({ item: o }) => {
            const customer = typeof o.user === 'object' ? o.user : null;
            return (
              <Pressable
                onPress={() => router.push({ pathname: '/admin/order/[id]', params: { id: o._id } })}
                style={({ pressed }) => [s.row, pressed && { backgroundColor: COLORS.bgSecondary }]}
                accessibilityRole="button"
              >
                <View style={{ flex: 1, gap: 3 }}>
                  <T variant="bodyStrong">#{o.orderNumber}</T>
                  <T variant="small">
                    {customer?.name ?? o.shippingAddress.fullName}, {shortDate(o.createdAt)}
                  </T>
                  <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                    <OrderStatusPill status={o.status} />
                    <Pill label={`${o.payment.method.toUpperCase()} ${o.payment.status}`} tone={o.payment.status === 'paid' ? 'positive' : 'neutral'} />
                    {o.refund && o.refund.status !== 'none' && <Pill label={`Refund ${o.refund.status}`} tone="caution" />}
                  </View>
                </View>
                <T variant="bodyStrong">{inr(o.totals.total)}</T>
              </Pressable>
            );
          }}
        />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  search: { marginHorizontal: GUTTER, borderWidth: 1, borderColor: COLORS.border, paddingHorizontal: 14, paddingVertical: 12, fontFamily: TYPE.body, fontSize: 15, color: COLORS.textPrimary },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: COLORS.border },
});
