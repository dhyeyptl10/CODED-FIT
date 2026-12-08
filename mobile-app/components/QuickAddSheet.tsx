import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { COLORS } from '../constants/theme';
import { mediaUrl, errorMessage } from '../lib/api';
import type { Product } from '../lib/types';
import { useCart } from '../context/CartContext';
import { useToast } from '../context/ToastContext';
import { Sheet } from './ui/Sheet';
import { Button, Price, T } from './ui/primitives';
import { Selection, VariantPicker, findVariant } from './VariantPicker';

export function QuickAddSheet({ product, onClose }: { product: Product | null; onClose: () => void }) {
  const router = useRouter();
  const { add } = useCart();
  const toast = useToast();
  const [sel, setSel] = useState<Selection>({ color: null, size: null });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setSel({ color: null, size: null });
    setError(null);
  }, [product?._id]);

  if (!product) return null;

  const submit = async () => {
    const v = findVariant(product, sel);
    if (!sel.size || !v) {
      setError('Choose a size first.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await add(product._id, v._id, 1);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      onClose();
      toast.show(`Added to bag — ${sel.size}, ${sel.color}`, { action: { label: 'View bag', onPress: () => router.push('/cart') } });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      visible={!!product}
      onClose={onClose}
      title="Add to bag"
      footer={<Button label="Add to bag" icon="shopping-bag" onPress={submit} loading={busy} />}
    >
      <View style={{ flexDirection: 'row', gap: 14, paddingVertical: 16 }}>
        <Image source={mediaUrl(product.images[0])} style={{ width: 72, height: 90, backgroundColor: COLORS.panel }} contentFit="cover" />
        <View style={{ flex: 1, gap: 6, justifyContent: 'center' }}>
          <T variant="bodyStrong">{product.name}</T>
          <Price price={product.price} compareAt={product.compareAtPrice} size="sm" />
        </View>
      </View>
      <VariantPicker
        product={product}
        value={sel}
        onChange={v => {
          setSel(v);
          setError(null);
        }}
        error={error}
      />
    </Sheet>
  );
}
