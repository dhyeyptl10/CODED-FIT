import React, { useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { TopBar } from '../../components/AppHeader';
import { Pill, T } from '../../components/ui/primitives';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { COLORS, TYPE } from '../../constants/theme';
import { api } from '../../lib/api';
import { inr, shortDate } from '../../lib/format';
import { useApi } from '../../lib/useApi';
import { GUTTER } from '../../lib/layout';
import type { Paged } from '../../lib/types';

export interface CustomerRow {
  _id: string;
  name: string;
  email: string;
  phone?: string;
  role: string;
  isActive: boolean;
  createdAt: string;
  orderCount: number;
  totalSpent: number;
}

export default function AdminCustomers() {
  const router = useRouter();
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setDebounced(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);
  const list = useApi(() => api.get<Paged<CustomerRow>>('/admin/customers', { search: debounced, limit: 100 }), [debounced]);

  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }}>
      <TopBar title="Customers" />
      <TextInput value={q} onChangeText={setQ} placeholder="Name, email or phone" placeholderTextColor={COLORS.textLight} style={s.search} accessibilityLabel="Search customers" />
      {list.error && !list.data ? (
        <ErrorState message={list.error} onRetry={list.reload} />
      ) : !list.data ? (
        <View style={{ padding: GUTTER }}>
          <Skeleton style={{ height: 200 }} />
        </View>
      ) : (
        <FlatList
          data={list.data.items}
          keyExtractor={c => c._id}
          contentContainerStyle={{ paddingHorizontal: GUTTER, paddingBottom: 40, maxWidth: 860, width: '100%', alignSelf: 'center' }}
          ListEmptyComponent={<EmptyState icon="users" title="No customers found" />}
          renderItem={({ item: c }) => (
            <Pressable onPress={() => router.push({ pathname: '/admin/customer/[id]', params: { id: c._id } })} style={({ pressed }) => [s.row, pressed && { backgroundColor: COLORS.bgSecondary }]} accessibilityRole="button">
              <View style={{ flex: 1, gap: 3 }}>
                <T variant="bodyStrong">{c.name}</T>
                <T variant="small">{c.email}</T>
                <T variant="caption">Joined {shortDate(c.createdAt)}</T>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 4 }}>
                <T variant="label">{inr(c.totalSpent)}</T>
                <T variant="caption">{c.orderCount} orders</T>
                {c.role === 'admin' && <Pill label="Admin" tone="dark" />}
                {!c.isActive && <Pill label="Blocked" tone="negative" />}
              </View>
            </Pressable>
          )}
        />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  search: { margin: GUTTER, borderWidth: 1, borderColor: COLORS.border, paddingHorizontal: 14, paddingVertical: 12, fontFamily: TYPE.body, fontSize: 15, color: COLORS.textPrimary },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: COLORS.border },
});
