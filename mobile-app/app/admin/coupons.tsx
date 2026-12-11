import React, { useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { TopBar } from '../../components/AppHeader';
import { Sheet } from '../../components/ui/Sheet';
import { Button, Chip, Field, IconButton, Pill, T } from '../../components/ui/primitives';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { COLORS } from '../../constants/theme';
import { api, errorMessage } from '../../lib/api';
import { inr, shortDate } from '../../lib/format';
import { useApi } from '../../lib/useApi';
import { GUTTER } from '../../lib/layout';
import { useToast } from '../../context/ToastContext';

interface Coupon {
  _id: string;
  code: string;
  description?: string;
  type: 'percent' | 'flat';
  value: number;
  maxDiscount?: number;
  minSubtotal?: number;
  usageLimit?: number;
  usedCount: number;
  expiresAt?: string;
  isActive: boolean;
}

type Draft = { _id?: string; code: string; description: string; type: 'percent' | 'flat'; value: string; maxDiscount: string; minSubtotal: string; usageLimit: string; isActive: boolean };

export default function AdminCoupons() {
  const toast = useToast();
  const list = useApi(() => api.get<{ coupons: Coupon[] }>('/admin/coupons'), []);
  const [d, setD] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const open = (c?: Coupon) =>
    setD(
      c
        ? { _id: c._id, code: c.code, description: c.description ?? '', type: c.type, value: String(c.value), maxDiscount: c.maxDiscount ? String(c.maxDiscount) : '', minSubtotal: c.minSubtotal ? String(c.minSubtotal) : '', usageLimit: c.usageLimit ? String(c.usageLimit) : '', isActive: c.isActive }
        : { code: '', description: '', type: 'percent', value: '', maxDiscount: '', minSubtotal: '', usageLimit: '', isActive: true }
    );

  const save = async () => {
    if (!d) return;
    if (!/^[A-Z0-9]{3,20}$/.test(d.code.trim().toUpperCase())) return setError('Code must be 3–20 letters or numbers.');
    const value = Number(d.value);
    if (!(value > 0) || (d.type === 'percent' && value > 90)) return setError('Enter a value (percent up to 90).');
    setBusy(true);
    setError(null);
    const body = {
      code: d.code.trim().toUpperCase(),
      description: d.description.trim(),
      type: d.type,
      value,
      maxDiscount: d.maxDiscount ? Number(d.maxDiscount) : undefined,
      minSubtotal: d.minSubtotal ? Number(d.minSubtotal) : 0,
      usageLimit: d.usageLimit ? Number(d.usageLimit) : undefined,
      isActive: d.isActive,
    };
    try {
      if (d._id) await api.put(`/admin/coupons/${d._id}`, body);
      else await api.post('/admin/coupons', body);
      toast.show('Coupon saved');
      setD(null);
      list.reload();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }}>
      <TopBar title="Coupons" right={<IconButton icon="plus" label="Add coupon" onPress={() => open()} />} />
      {list.error && !list.data ? (
        <ErrorState message={list.error} onRetry={list.reload} />
      ) : !list.data ? (
        <View style={{ padding: GUTTER }}>
          <Skeleton style={{ height: 160 }} />
        </View>
      ) : (
        <FlatList
          data={list.data.coupons}
          keyExtractor={c => c._id}
          contentContainerStyle={{ padding: GUTTER, maxWidth: 760, width: '100%', alignSelf: 'center' }}
          ListEmptyComponent={<EmptyState icon="percent" title="No coupons" />}
          renderItem={({ item: c }) => (
            <Pressable onPress={() => open(c)} style={s.row} accessibilityRole="button">
              <View style={{ flex: 1, gap: 3 }}>
                <T variant="bodyStrong">{c.code}</T>
                <T variant="small">
                  {c.type === 'percent' ? `${c.value}% off${c.maxDiscount ? ` up to ${inr(c.maxDiscount)}` : ''}` : `${inr(c.value)} off`}
                  {c.minSubtotal ? `, min ${inr(c.minSubtotal)}` : ''}
                </T>
                <T variant="caption">
                  Used {c.usedCount}
                  {c.usageLimit ? ` of ${c.usageLimit}` : ''} times{c.expiresAt ? `, ends ${shortDate(c.expiresAt)}` : ''}
                </T>
              </View>
              <Pill label={c.isActive ? 'Active' : 'Off'} tone={c.isActive ? 'positive' : 'neutral'} />
            </Pressable>
          )}
        />
      )}
      <Sheet visible={!!d} onClose={() => setD(null)} title={d?._id ? 'Edit coupon' : 'New coupon'} footer={<Button label="Save coupon" onPress={save} loading={busy} />}>
        {d && (
          <View style={{ gap: 14, paddingVertical: 14 }}>
            <Field label="Code" value={d.code} onChangeText={v => setD({ ...d, code: v.toUpperCase() })} autoCapitalize="characters" />
            <Field label="Description" value={d.description} onChangeText={v => setD({ ...d, description: v })} />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Chip label="Percent" active={d.type === 'percent'} onPress={() => setD({ ...d, type: 'percent' })} />
              <Chip label="Flat ₹" active={d.type === 'flat'} onPress={() => setD({ ...d, type: 'flat' })} />
            </View>
            <Field label={d.type === 'percent' ? 'Percent off' : 'Amount off (₹)'} value={d.value} onChangeText={v => setD({ ...d, value: v.replace(/[^\d.]/g, '') })} keyboardType="decimal-pad" />
            {d.type === 'percent' && <Field label="Maximum discount (₹, optional)" value={d.maxDiscount} onChangeText={v => setD({ ...d, maxDiscount: v.replace(/\D/g, '') })} keyboardType="number-pad" />}
            <Field label="Minimum order (₹)" value={d.minSubtotal} onChangeText={v => setD({ ...d, minSubtotal: v.replace(/\D/g, '') })} keyboardType="number-pad" />
            <Field label="Total uses allowed (optional)" value={d.usageLimit} onChangeText={v => setD({ ...d, usageLimit: v.replace(/\D/g, '') })} keyboardType="number-pad" />
            <Chip label="Active" active={d.isActive} onPress={() => setD({ ...d, isActive: !d.isActive })} style={{ alignSelf: 'flex-start' }} />
            {error ? (
              <T variant="small" style={{ color: COLORS.error }}>
                {error}
              </T>
            ) : null}
          </View>
        )}
      </Sheet>
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: COLORS.border },
});
