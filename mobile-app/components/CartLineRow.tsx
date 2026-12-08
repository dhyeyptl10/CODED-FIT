import React, { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { COLORS, TYPE } from '../constants/theme';
import { mediaUrl } from '../lib/api';
import { inr } from '../lib/format';
import type { CartLine } from '../lib/types';
import { T } from './ui/primitives';

export function CartLineRow({
  line,
  onQty,
  onRemove,
}: {
  line: CartLine;
  onQty: (qty: number) => Promise<void>;
  onRemove: () => Promise<void>;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };
  const img = mediaUrl(line.custom?.previewImage || line.product?.images?.[0]);
  const maxed = line.kind === 'standard' && line.qty >= line.available;
  const title = line.custom?.title || line.product?.name || 'Unavailable item';

  return (
    <View style={[s.row, busy && { opacity: 0.6 }]}>
      <Pressable
        onPress={() => line.product && router.push({ pathname: '/product/[id]', params: { id: line.product.slug } })}
        accessibilityRole="link"
        accessibilityLabel={title}
      >
        <Image source={img} style={s.img} contentFit="cover" transition={200} />
      </Pressable>
      <View style={{ flex: 1, gap: 4 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
          <Text style={s.name} numberOfLines={2}>
            {title}
          </Text>
          <Text style={s.price}>{inr(line.lineTotal)}</Text>
        </View>
        <T variant="small">
          {line.size}
          {line.color ? `, ${line.color}` : ''}
          {line.kind === 'custom' ? ', made to measure' : ''}
        </T>
        {line.custom?.fabricName ? <T variant="caption">Fabric: {line.custom.fabricName}</T> : null}
        {line.custom?.monogram ? <T variant="caption">Monogram: {line.custom.monogram}</T> : null}
        {line.issue ? (
          <T variant="small" style={{ color: COLORS.error }}>
            {line.issue}
          </T>
        ) : null}

        <View style={s.actions}>
          <View style={s.stepper}>
            <Pressable
              onPress={() => run(() => (line.qty <= 1 ? onRemove() : onQty(line.qty - 1)))}
              style={s.stepBtn}
              accessibilityLabel={line.qty <= 1 ? `Remove ${title}` : 'Decrease quantity'}
              hitSlop={4}
            >
              <Feather name={line.qty <= 1 ? 'trash-2' : 'minus'} size={15} color={COLORS.textPrimary} />
            </Pressable>
            <View style={s.qty}>{busy ? <ActivityIndicator size="small" color={COLORS.textPrimary} /> : <Text style={s.qtyText}>{line.qty}</Text>}</View>
            <Pressable
              onPress={() => !maxed && line.kind === 'standard' && run(() => onQty(line.qty + 1))}
              style={[s.stepBtn, (maxed || line.kind !== 'standard') && { opacity: 0.3 }]}
              accessibilityLabel="Increase quantity"
              accessibilityState={{ disabled: maxed || line.kind !== 'standard' }}
              hitSlop={4}
            >
              <Feather name="plus" size={15} color={COLORS.textPrimary} />
            </Pressable>
          </View>
          <Pressable onPress={() => run(onRemove)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Remove ${title}`}>
            <Text style={s.remove}>Remove</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', gap: 14, paddingVertical: 16, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: COLORS.border },
  img: { width: 88, height: 110, backgroundColor: COLORS.panel },
  name: { flex: 1, fontFamily: TYPE.bodyMedium, fontSize: 14.5, color: COLORS.textPrimary },
  price: { fontFamily: TYPE.bodySemi, fontSize: 14.5, color: COLORS.textPrimary },
  actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 },
  stepper: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: COLORS.border },
  stepBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  qty: { width: 34, alignItems: 'center' },
  qtyText: { fontFamily: TYPE.bodySemi, fontSize: 14, color: COLORS.textPrimary },
  remove: { fontFamily: TYPE.body, fontSize: 13, color: COLORS.textMuted, textDecorationLine: 'underline' },
});
