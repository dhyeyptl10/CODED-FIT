import React, { useState } from 'react';
import { FlatList, StyleSheet, TextInput, View } from 'react-native';
import { TopBar } from '../../components/AppHeader';
import { Button, Chip, Pill, T } from '../../components/ui/primitives';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { COLORS, TYPE } from '../../constants/theme';
import { api, errorMessage } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { GUTTER } from '../../lib/layout';
import { useToast } from '../../context/ToastContext';

interface InvRow {
  productId: string;
  productName: string;
  variantId: string;
  sku: string;
  size: string;
  color: string;
  stock: number;
  reserved: number;
  available: number;
}

export default function AdminInventory() {
  const toast = useToast();
  const [filter, setFilter] = useState<'low' | 'out' | 'all'>('low');
  const list = useApi(() => api.get<{ rows: InvRow[] }>('/admin/inventory', { filter }), [filter]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState<string | null>(null);

  const save = async (r: InvRow) => {
    const raw = drafts[r.variantId];
    const stock = parseInt(raw ?? '', 10);
    if (!Number.isFinite(stock) || stock < 0) return toast.show('Enter a stock level of 0 or more', { tone: 'error' });
    setSaving(r.variantId);
    try {
      await api.patch(`/admin/inventory/${r.productId}/${r.variantId}`, { stock });
      toast.show(`${r.sku} set to ${stock}`);
      setDrafts(d => {
        const n = { ...d };
        delete n[r.variantId];
        return n;
      });
      list.reload();
    } catch (e) {
      toast.show(errorMessage(e), { tone: 'error' });
    } finally {
      setSaving(null);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }}>
      <TopBar title="Inventory" />
      <View style={{ flexDirection: 'row', gap: 8, padding: GUTTER }}>
        <Chip label="Low stock" active={filter === 'low'} onPress={() => setFilter('low')} />
        <Chip label="Sold out" active={filter === 'out'} onPress={() => setFilter('out')} />
        <Chip label="All" active={filter === 'all'} onPress={() => setFilter('all')} />
      </View>
      {list.error && !list.data ? (
        <ErrorState message={list.error} onRetry={list.reload} />
      ) : !list.data ? (
        <View style={{ padding: GUTTER }}>
          <Skeleton style={{ height: 200 }} />
        </View>
      ) : (
        <FlatList
          data={list.data.rows}
          keyExtractor={r => r.variantId}
          contentContainerStyle={{ paddingHorizontal: GUTTER, paddingBottom: 40, maxWidth: 860, width: '100%', alignSelf: 'center' }}
          ListEmptyComponent={<EmptyState icon="box" title="Nothing here" body={filter === 'low' ? 'No sizes are running low.' : 'No sizes are sold out.'} />}
          renderItem={({ item: r }) => (
            <View style={s.row}>
              <View style={{ flex: 1, gap: 3 }}>
                <T variant="bodyStrong" numberOfLines={1}>
                  {r.productName}
                </T>
                <T variant="small">
                  {r.sku}, {r.color}, {r.size}
                </T>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  <Pill label={`${r.available} available`} tone={r.available === 0 ? 'negative' : r.available <= 5 ? 'caution' : 'neutral'} />
                  {r.reserved > 0 && <Pill label={`${r.reserved} reserved`} />}
                </View>
              </View>
              <TextInput
                value={drafts[r.variantId] ?? String(r.stock)}
                onChangeText={v => setDrafts(d => ({ ...d, [r.variantId]: v.replace(/\D/g, '') }))}
                keyboardType="number-pad"
                style={s.input}
                accessibilityLabel={`Stock for ${r.sku}`}
              />
              <Button label="Save" kind="secondary" full={false} onPress={() => save(r)} loading={saving === r.variantId} disabled={drafts[r.variantId] === undefined} style={{ minHeight: 42, paddingHorizontal: 14 }} />
            </View>
          )}
        />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: COLORS.border },
  input: { width: 64, borderWidth: 1, borderColor: COLORS.border, paddingVertical: 9, textAlign: 'center', fontFamily: TYPE.body, fontSize: 15, color: COLORS.textPrimary },
});
