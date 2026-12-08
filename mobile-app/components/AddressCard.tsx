import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { COLORS } from '../constants/theme';
import type { Address } from '../lib/types';
import { Pill, T } from './ui/primitives';

export function AddressCard({
  address,
  selected,
  onPress,
  right,
}: {
  address: Omit<Address, '_id' | 'isDefault'> & { _id?: string; isDefault?: boolean };
  selected?: boolean;
  onPress?: () => void;
  right?: React.ReactNode;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'radio' : undefined}
      accessibilityState={onPress ? { selected: !!selected } : undefined}
      style={[s.card, selected && { borderColor: COLORS.textPrimary }]}
    >
      {onPress && (
        <View style={[s.radio, selected && s.radioOn]}>{selected && <Feather name="check" size={12} color="#fff" />}</View>
      )}
      <View style={{ flex: 1, gap: 3 }}>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <T variant="bodyStrong">{address.fullName}</T>
          {address.label ? <Pill label={address.label} /> : null}
          {address.isDefault ? <Pill label="Default" tone="dark" /> : null}
        </View>
        <T variant="small" style={{ color: COLORS.textSecondary }}>
          {[address.line1, address.line2].filter(Boolean).join(', ')}
        </T>
        <T variant="small" style={{ color: COLORS.textSecondary }}>
          {address.city}, {address.state} {address.postalCode}
        </T>
        <T variant="small">Phone {address.phone}</T>
      </View>
      {right}
    </Pressable>
  );
}

const s = StyleSheet.create({
  card: { flexDirection: 'row', gap: 12, padding: 14, borderWidth: 1, borderColor: COLORS.border, backgroundColor: '#fff' },
  radio: { width: 20, height: 20, borderWidth: 1, borderColor: COLORS.borderDark, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  radioOn: { backgroundColor: COLORS.textPrimary, borderColor: COLORS.textPrimary },
});
