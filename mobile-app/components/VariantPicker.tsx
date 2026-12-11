import React, { useEffect, useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { COLORS } from '../constants/theme';
import type { Product, Variant } from '../lib/types';
import { Chip, T } from './ui/primitives';

export interface Selection {
  color: string | null;
  size: string | null;
}

export function findVariant(product: Product, sel: Selection): Variant | undefined {
  return product.variants.find(v => v.color === sel.color && v.size === sel.size);
}

export function availableOf(v?: Variant) {
  if (!v) return 0;
  return Math.max(0, v.stock - (v.reserved ?? 0));
}

/** Colour swatches + size chips. Sizes without stock in the chosen colour are disabled. */
export function VariantPicker({
  product,
  value,
  onChange,
  error,
}: {
  product: Product;
  value: Selection;
  onChange: (s: Selection) => void;
  error?: string | null;
}) {
  const colors = product.colors.length ? product.colors : [{ name: product.variants[0]?.color ?? 'Default', hex: '#999' }];

  // Default to the first colour that has stock.
  useEffect(() => {
    if (value.color) return;
    const withStock = colors.find(c => product.variants.some(v => v.color === c.name && availableOf(v) > 0));
    onChange({ ...value, color: (withStock ?? colors[0]).name });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product._id]);

  const sizeState = useMemo(
    () =>
      product.sizes.map(size => {
        const v = product.variants.find(x => x.size === size && x.color === value.color);
        return { size, stock: availableOf(v) };
      }),
    [product, value.color]
  );
  const chosen = findVariant(product, value);
  const left = availableOf(chosen);

  return (
    <View style={{ gap: 18 }}>
      <View style={{ gap: 10 }}>
        <T variant="label">
          Colour <T variant="small">{value.color ?? ''}</T>
        </T>
        <View style={s.swatches}>
          {colors.map(c => {
            const selected = c.name === value.color;
            return (
              <Pressable
                key={c.name}
                onPress={() => onChange({ color: c.name, size: value.size })}
                accessibilityRole="radio"
                accessibilityLabel={c.name}
                accessibilityState={{ selected }}
                style={[s.swatchRing, selected && { borderColor: COLORS.textPrimary }]}
              >
                <View style={[s.swatch, { backgroundColor: c.hex }]} />
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={{ gap: 10 }}>
        <T variant="label">Size</T>
        <View style={s.sizes}>
          {sizeState.map(({ size, stock }) => (
            <Chip
              key={size}
              label={size}
              active={value.size === size}
              disabled={stock <= 0}
              onPress={() => onChange({ color: value.color, size })}
              style={{ minWidth: 52 }}
            />
          ))}
        </View>
        {error ? (
          <T variant="small" style={{ color: COLORS.error }}>
            {error}
          </T>
        ) : chosen && left > 0 && left <= 5 ? (
          <T variant="small" style={{ color: COLORS.warning }}>
            Only {left} left in this size
          </T>
        ) : null}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  swatches: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
  swatchRing: { padding: 3, borderWidth: 1, borderColor: 'transparent' },
  swatch: { width: 28, height: 28, borderWidth: StyleSheet.hairlineWidth, borderColor: COLORS.borderDark },
  sizes: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
