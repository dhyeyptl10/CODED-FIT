/**
 * Photo try-on. The user picks a product from the catalogue and a photo of
 * themselves; the server forwards both to the configured try-on provider.
 * If no provider is configured the server answers 503 and this screen says
 * so — it never shows the garment photo as if it were a result.
 * Signed-in users see their recent fittings (/try-on/history).
 */
import React, { useEffect, useState } from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { AppHeader } from '../../components/AppHeader';
import { Button, T, Tap } from '../../components/ui/primitives';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { COLORS } from '../../constants/theme';
import { api, ApiError, errorMessage, mediaUrl } from '../../lib/api';
import { inr, shortDate } from '../../lib/format';
import { GUTTER } from '../../lib/layout';
import { useApi } from '../../lib/useApi';
import type { Paged, Product } from '../../lib/types';
import { useSession } from '../../context/SessionContext';

interface TryOnResult {
  resultImageUrl: string;
  fitScore: number | null;
  message?: string;
}

interface TryOnHistoryItem {
  _id: string;
  product?: { _id: string; name: string; images: string[] } | null;
  resultImageUrl: string;
  createdAt: string;
}

type Outcome =
  | { kind: 'idle' }
  | { kind: 'working' }
  | { kind: 'done'; result: TryOnResult }
  | { kind: 'unavailable' }
  | { kind: 'error'; message: string };

export default function TryOnScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ productId?: string }>();
  const { user } = useSession();

  const products = useApi(() => api.get<Paged<Product>>('/products', { limit: 24, sort: 'featured' }), []);
  const history = useApi(
    () => api.get<{ items: TryOnHistoryItem[] }>('/try-on/history'),
    [user?.id],
    { enabled: !!user }
  );

  const [productId, setProductId] = useState<string | null>(params.productId ?? null);
  const [photo, setPhoto] = useState<{ uri: string; data: string } | null>(null);
  const [outcome, setOutcome] = useState<Outcome>({ kind: 'idle' });

  const list = products.data?.items ?? [];
  // A product passed in by link may not be in the first page; fetch it on its own.
  const linked = useApi(
    () => api.get<{ product: Product }>(`/products/${params.productId}`),
    [params.productId],
    { enabled: !!params.productId }
  );
  const options = linked.data?.product && !list.some(p => p._id === linked.data!.product._id) ? [linked.data.product, ...list] : list;
  const product = options.find(p => p._id === productId) ?? null;

  useEffect(() => {
    if (!productId && list.length) setProductId(list[0]._id);
  }, [list, productId]);

  const pick = async (source: 'camera' | 'library') => {
    const perm =
      source === 'camera'
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setOutcome({ kind: 'error', message: `Allow ${source === 'camera' ? 'camera' : 'photo'} access in your settings to add a photo.` });
      return;
    }
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.6, base64: true, allowsEditing: false };
    const res = source === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    if (res.canceled || !res.assets?.length) return;
    const a = res.assets[0];
    const data = a.base64
      ? `data:${a.mimeType ?? 'image/jpeg'};base64,${a.base64}`
      : a.uri.startsWith('data:')
        ? a.uri
        : null;
    if (!data) {
      setOutcome({ kind: 'error', message: 'That photo could not be read. Try a JPG or PNG.' });
      return;
    }
    setPhoto({ uri: a.uri, data });
    setOutcome({ kind: 'idle' });
  };

  const run = async () => {
    if (!product || !photo) return;
    setOutcome({ kind: 'working' });
    try {
      const res = await api.post<TryOnResult & { success: boolean }>('/try-on', {
        productId: product._id,
        modelImageBase64: photo.data,
      });
      setOutcome({ kind: 'done', result: res });
      if (user) history.reload();
    } catch (e) {
      if (e instanceof ApiError && e.status === 503 && (e.details as any)?.unavailable) setOutcome({ kind: 'unavailable' });
      else setOutcome({ kind: 'error', message: errorMessage(e) });
    }
  };

  return (
    <SafeAreaView style={s.safe} edges={['top']}>
      <AppHeader />
      <ScrollView contentContainerStyle={s.scroll}>
        <View style={s.wrap}>
          <T variant="display" style={{ marginTop: 8 }}>Try it on</T>
          <T variant="body" style={s.lead}>
            Add a clear, front-facing photo and pick a piece. Your photo is sent to our try-on provider for this fitting and isn't stored.
          </T>

          <T variant="label" style={s.groupLabel}>1. Choose a piece</T>
          {products.loading ? (
            <View style={s.strip}>
              {[0, 1, 2, 3].map(i => <Skeleton key={i} style={s.pieceSkel} />)}
            </View>
          ) : products.error ? (
            <ErrorState message={products.error} onRetry={products.reload} />
          ) : (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.strip}>
              {options.map(p => (
                <Tap
                  key={p._id}
                  onPress={() => { setProductId(p._id); setOutcome({ kind: 'idle' }); }}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: p._id === productId }}
                  accessibilityLabel={p.name}
                  style={[s.piece, p._id === productId && s.pieceOn]}
                >
                  <Image source={{ uri: mediaUrl(p.images[0]) }} style={s.pieceImg} contentFit="cover" />
                  <T variant="caption" numberOfLines={1} style={{ padding: 6 }}>{p.name}</T>
                </Tap>
              ))}
            </ScrollView>
          )}

          <T variant="label" style={[s.groupLabel, { marginTop: 24 }]}>2. Add your photo</T>
          <View style={s.pair}>
            <View style={s.frame}>
              {photo ? (
                <Image source={{ uri: photo.uri }} style={s.fill} contentFit="cover" />
              ) : (
                <T variant="small" style={s.frameHint}>Your photo</T>
              )}
            </View>
            <View style={s.frame}>
              {outcome.kind === 'done' ? (
                <Image source={{ uri: mediaUrl(outcome.result.resultImageUrl) }} style={s.fill} contentFit="cover" />
              ) : product ? (
                <Image source={{ uri: mediaUrl(product.images[0]) }} style={[s.fill, { opacity: 0.9 }]} contentFit="cover" />
              ) : (
                <T variant="small" style={s.frameHint}>Piece</T>
              )}
            </View>
          </View>
          <View style={s.actions}>
            {Platform.OS !== 'web' && (
              <Button kind="secondary" full={false} icon="camera" label="Take photo" onPress={() => pick('camera')} style={{ flex: 1 }} />
            )}
            <Button kind="secondary" full={false} icon="image" label={photo ? 'Change photo' : 'Upload photo'} onPress={() => pick('library')} style={{ flex: 1 }} />
          </View>

          <Button
            label={outcome.kind === 'working' ? 'Fitting…' : 'See it on me'}
            loading={outcome.kind === 'working'}
            disabled={!photo || !product}
            onPress={run}
            style={{ marginTop: 16 }}
          />

          {outcome.kind === 'unavailable' && (
            <View style={s.notice} accessibilityRole="alert">
              <T variant="bodyStrong">Photo try-on isn't switched on yet</T>
              <T variant="small" style={{ color: COLORS.textSecondary, marginTop: 4 }}>
                The try-on provider hasn't been connected for this store, so no fitting was made. Use the size guide on the product page in the meantime.
              </T>
            </View>
          )}
          {outcome.kind === 'error' && (
            <View style={s.notice} accessibilityRole="alert">
              <T variant="bodyStrong">The fitting didn't go through</T>
              <T variant="small" style={{ color: COLORS.textSecondary, marginTop: 4 }}>{outcome.message}</T>
            </View>
          )}
          {outcome.kind === 'done' && (
            <View style={s.notice}>
              <T variant="bodyStrong">Your fitting is ready</T>
              {outcome.result.fitScore !== null && (
                <T variant="small" style={{ color: COLORS.textSecondary, marginTop: 4 }}>Provider fit score: {outcome.result.fitScore}%</T>
              )}
            </View>
          )}

          {product && (
            <Tap onPress={() => router.push(`/product/${product._id}`)} style={s.productRow} accessibilityRole="link">
              <View style={{ flex: 1 }}>
                <T variant="bodyStrong">{product.name}</T>
                <T variant="small" style={{ color: COLORS.textSecondary }}>{inr(product.price)}</T>
              </View>
              <T variant="small">View piece</T>
            </Tap>
          )}

          {user && (
            <>
              <T variant="label" style={[s.groupLabel, { marginTop: 28 }]}>Recent fittings</T>
              {history.loading ? (
                <Skeleton style={{ height: 120 }} />
              ) : history.error ? (
                <ErrorState message={history.error} onRetry={history.reload} />
              ) : !history.data?.items.length ? (
                <EmptyState icon="image" title="No fittings yet" body="Fittings you make while signed in appear here." />
              ) : (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.strip}>
                  {history.data.items.map(h => (
                    <View key={h._id} style={s.piece}>
                      <Image source={{ uri: mediaUrl(h.resultImageUrl) }} style={s.pieceImg} contentFit="cover" />
                      <T variant="caption" numberOfLines={1} style={{ padding: 6 }}>
                        {h.product?.name ?? 'Piece'} · {shortDate(h.createdAt)}
                      </T>
                    </View>
                  ))}
                </ScrollView>
              )}
            </>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { paddingBottom: 48 },
  wrap: { width: '100%', maxWidth: 760, alignSelf: 'center', paddingHorizontal: GUTTER },
  lead: { color: COLORS.textSecondary, marginTop: 8, marginBottom: 20 },
  groupLabel: { marginBottom: 10 },
  strip: { flexDirection: 'row', gap: 10, paddingRight: GUTTER },
  piece: { width: 112, borderWidth: 1, borderColor: COLORS.border, backgroundColor: '#fff' },
  pieceOn: { borderColor: COLORS.textPrimary, borderWidth: 2 },
  pieceImg: { width: '100%', aspectRatio: 4 / 5, backgroundColor: COLORS.bgSecondary },
  pieceSkel: { width: 112, height: 170 },
  pair: { flexDirection: 'row', gap: 10 },
  frame: {
    flex: 1,
    aspectRatio: 3 / 4,
    backgroundColor: COLORS.bgSecondary,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  fill: { width: '100%', height: '100%' },
  frameHint: { color: COLORS.textLight },
  actions: { flexDirection: 'row', gap: 10, marginTop: 10 },
  notice: { marginTop: 16, padding: 14, borderWidth: 1, borderColor: COLORS.border, backgroundColor: '#fff' },
  productRow: {
    marginTop: 16,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: COLORS.border,
  },
});
