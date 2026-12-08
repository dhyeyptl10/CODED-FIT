/** Saved custom outfits (/api/outfits) — from Customise and the Design studio. */
import React, { useCallback } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { useFocusEffect, useRouter } from 'expo-router';
import { TopBar } from '../components/AppHeader';
import { Button, T } from '../components/ui/primitives';
import { EmptyState, ErrorState, Skeleton } from '../components/ui/states';
import { COLORS } from '../constants/theme';
import { api, errorMessage, mediaUrl } from '../lib/api';
import { confirmAction } from '../lib/confirm';
import { inr, shortDate } from '../lib/format';
import { useApi } from '../lib/useApi';
import { GUTTER } from '../lib/layout';
import { useRequireAuth } from '../lib/useRequireAuth';
import { useCart } from '../context/CartContext';
import { useToast } from '../context/ToastContext';

export interface Outfit {
  _id: string;
  title: string;
  source: 'bespoke' | 'design-studio';
  baseProduct?: { _id: string; name: string; slug: string; images: string[] } | null;
  size?: string;
  color?: string;
  fabricId?: string;
  fabricName?: string;
  monogram?: string;
  previewImage?: string;
  estimatedPrice?: number;
  createdAt: string;
}

export default function DesignsScreen() {
  const allowed = useRequireAuth();
  const router = useRouter();
  const toast = useToast();
  const { addCustom } = useCart();
  const list = useApi(() => api.get<{ outfits: Outfit[] }>('/outfits'), [], { enabled: allowed });

  useFocusEffect(
    useCallback(() => {
      if (allowed) list.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [allowed])
  );

  const toBag = async (o: Outfit) => {
    if (!o.baseProduct) return toast.show('The base product for this design is no longer available.', { tone: 'error' });
    try {
      await addCustom({ productId: o.baseProduct._id, size: o.size || 'Custom fit', color: o.color, custom: { outfitId: o._id } });
      toast.show('Added to bag', { action: { label: 'View bag', onPress: () => router.push('/cart') } });
    } catch (e) {
      toast.show(errorMessage(e), { tone: 'error' });
    }
  };

  const remove = (o: Outfit) =>
    confirmAction('Delete design?', o.title, 'Delete', async () => {
      try {
        await api.del(`/outfits/${o._id}`);
        list.reload();
      } catch (e) {
        toast.show(errorMessage(e), { tone: 'error' });
      }
    });

  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }}>
      <TopBar title="Saved designs" />
      {list.error && !list.data ? (
        <ErrorState message={list.error} onRetry={list.reload} />
      ) : !list.data ? (
        <View style={{ padding: GUTTER }}>
          <Skeleton style={{ height: 120 }} />
        </View>
      ) : (
        <FlatList
          data={list.data.outfits}
          keyExtractor={o => o._id}
          contentContainerStyle={{ padding: GUTTER, gap: 14, maxWidth: 720, width: '100%', alignSelf: 'center' }}
          ListEmptyComponent={
            <EmptyState icon="layers" title="No saved designs" body="Designs you save in Customise or the Design studio appear here." action="Customise a piece" onAction={() => router.navigate('/bespoke')} />
          }
          renderItem={({ item: o }) => (
            <View style={s.card}>
              <Image source={mediaUrl(o.previewImage || o.baseProduct?.images?.[0])} style={s.img} contentFit="cover" />
              <View style={{ flex: 1, gap: 4 }}>
                <T variant="bodyStrong">{o.title}</T>
                <T variant="small">
                  {[o.size, o.color, o.fabricName].filter(Boolean).join(', ')}
                </T>
                {o.monogram ? <T variant="caption">Monogram: {o.monogram}</T> : null}
                <T variant="caption">Saved {shortDate(o.createdAt)}</T>
                {o.estimatedPrice ? <T variant="bodyStrong">{inr(o.estimatedPrice)}</T> : null}
                <View style={{ flexDirection: 'row', gap: 16, marginTop: 6, alignItems: 'center' }}>
                  <Button label="Add to bag" full={false} onPress={() => toBag(o)} style={{ minHeight: 40 }} />
                  <Pressable onPress={() => remove(o)} hitSlop={8} accessibilityRole="button">
                    <T variant="label" style={{ textDecorationLine: 'underline' }}>
                      Delete
                    </T>
                  </Pressable>
                </View>
              </View>
            </View>
          )}
        />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  card: { flexDirection: 'row', gap: 14, padding: 12, borderWidth: 1, borderColor: COLORS.border },
  img: { width: 96, height: 120, backgroundColor: COLORS.panel },
});
