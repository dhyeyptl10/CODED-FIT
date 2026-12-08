import React from 'react';
import { StyleSheet, View } from 'react-native';
import { COLORS } from '../constants/theme';
import { inr } from '../lib/format';
import type { Totals } from '../lib/types';
import { Divider, T } from './ui/primitives';

export function TotalsBlock({ totals }: { totals: Totals }) {
  return (
    <View style={{ gap: 10 }}>
      <Line label="Subtotal" value={inr(totals.subtotal)} />
      {totals.discount > 0 && <Line label={`Discount${totals.couponCode ? ` (${totals.couponCode})` : ''}`} value={`− ${inr(totals.discount)}`} positive />}
      <Line label="Shipping" value={totals.shipping === 0 ? 'Free' : inr(totals.shipping)} />
      <Divider style={{ marginVertical: 4 }} />
      <View style={s.row}>
        <T variant="heading">Total</T>
        <T variant="heading">{inr(totals.total)}</T>
      </View>
      <T variant="caption">Prices include GST{totals.tax ? ` (${inr(totals.tax)})` : ''}.</T>
    </View>
  );
}

function Line({ label, value, positive }: { label: string; value: string; positive?: boolean }) {
  return (
    <View style={s.row}>
      <T>{label}</T>
      <T variant="bodyStrong" style={positive && { color: COLORS.success }}>
        {value}
      </T>
    </View>
  );
}

const s = StyleSheet.create({ row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' } });
