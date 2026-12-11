import React, { useCallback } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { Feather } from '@expo/vector-icons';
import { TopBar } from '../components/AppHeader';
import { OrderStatusPill } from '../components/OrderStatusPill';
import { T } from '../components/ui/primitives';
import { EmptyState, ErrorState, Skeleton } from '../components/ui/states';
import { COLORS } from '../constants/theme';
import { api, mediaUrl } from '../lib/api';
import { inr, shortDate } from '../lib/format';
import { useApi } from '../lib/useApi';
import { GUTTER } from '../lib/layout';
import { useRequireAuth } from '../lib/useRequireAuth';
import type { Order } from '../lib/types';

export default function OrdersScreen() {
  const allowed = useRequireAuth();
  const router = useRouter();
  const list = useApi(() => api.get<{ orders: Order[] }>('/orders'), [], { enabled: allowed });

  useFocusEffect(
    useCallback(() => {
      if (allowed) list.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [allowed])
  );

  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }}>
      <TopBar title="Orders" />
      {list.error && !list.data ? (
        <ErrorState message={list.error} onRetry={list.reload} />
      ) : !list.data ? (
        <View style={{ padding: GUTTER, gap: 12 }}>
          {[0, 1, 2].map(i => (
            <Skeleton key={i} style={{ height: 92 }} />
          ))}
        </View>
      ) : (
        <FlatList
          data={list.data.orders}
          keyExtractor={o => o._id}
          contentContainerStyle={{ padding: GUTTER, gap: 12, maxWidth: 720, width: '100%', alignSelf: 'center' }}
          refreshControl={<RefreshControl refreshing={list.loading} onRefresh={list.reload} tintColor={COLORS.textPrimary} />}
          ListEmptyComponent={
            <EmptyState icon="package" title="No orders yet" body="When you place an order it will show up here with live status." action="Start shopping" onAction={() => router.navigate('/shop')} />
          }
          renderItem={({ item: o }) => (
            <Pressable
              onPress={() => router.push({ pathname: '/order/[id]', params: { id: o._id } })}
              style={({ pressed }) => [s.card, pressed && { backgroundColor: COLORS.bgSecondary }]}
              accessibilityRole="button"
              accessibilityLabel={`Order ${o.orderNumber}`}
            >
              <View style={s.thumbs}>
                {o.items.slice(0, 2).map(i => (
                  <Image key={i._id} source={mediaUrl(i.image)} style={s.thumb} contentFit="cover" />
                ))}
              </View>
              <View style={{ flex: 1, gap: 4 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <T variant="bodyStrong">#{o.orderNumber}</T>
                  <OrderStatusPill status={o.status} />
                </View>
                <T variant="small">
                  {shortDate(o.createdAt)}, {o.items.reduce((n, i) => n + i.qty, 0)} items
                </T>
                <T variant="bodyStrong">{inr(o.totals.total)}</T>
              </View>
              <Feather name="chevron-right" size={18} color={COLORS.textLight} />
            </Pressable>
          )}
        />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderWidth: 1, borderColor: COLORS.border },
  thumbs: { flexDirection: 'row' },
  thumb: { width: 48, height: 60, backgroundColor: COLORS.panel, marginRight: -14, borderWidth: 2, borderColor: '#fff' },
});
