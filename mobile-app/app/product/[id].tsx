/**
 * Product detail — gallery (photos + video), variant choice with live stock,
 * add to bag, save, try-on / customise hand-offs, details, reviews, related.
 */
import React, { useMemo, useRef, useState } from 'react';
import { FlatList, NativeScrollEvent, NativeSyntheticEvent, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { TopBar } from '../../components/AppHeader';
import { ProductCard } from '../../components/ProductCard';
import { QuickAddSheet } from '../../components/QuickAddSheet';
import { Selection, VariantPicker, availableOf, findVariant } from '../../components/VariantPicker';
import { Sheet } from '../../components/ui/Sheet';
import { Button, Divider, Field, IconButton, Pill, Price, T } from '../../components/ui/primitives';
import { ErrorState, Skeleton } from '../../components/ui/states';
import { COLORS } from '../../constants/theme';
import { api, errorMessage, mediaUrl } from '../../lib/api';
import { shortDate } from '../../lib/format';
import { useApi } from '../../lib/useApi';
import { GAP, GUTTER, MAX_WIDTH, useGrid } from '../../lib/layout';
import type { Paged, Product, Review } from '../../lib/types';
import { useCart } from '../../context/CartContext';
import { useWishlist } from '../../context/WishlistContext';
import { useToast } from '../../context/ToastContext';
import { useSession } from '../../context/SessionContext';

type Media = { type: 'image' | 'video'; uri: string };

function GalleryVideo({ uri, width, height }: { uri: string; width: number; height: number }) {
  const player = useVideoPlayer(uri, p => {
    p.loop = true;
    p.muted = true;
    p.play();
  });
  return <VideoView player={player} style={{ width, height }} contentFit="cover" nativeControls />;
}

export default function ProductScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { cardWidth, wide } = useGrid();
  const { add, count } = useCart();
  const { ids, toggle } = useWishlist();
  const { user } = useSession();
  const toast = useToast();

  const [sel, setSel] = useState<Selection>({ color: null, size: null });
  const [selError, setSelError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [slide, setSlide] = useState(0);
  const [guide, setGuide] = useState(false);
  const [quick, setQuick] = useState<Product | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  const prod = useApi(() => api.get<{ product: Product }>(`/products/${id}`, undefined, false), [id]);
  const product = prod.data?.product;
  const reviews = useApi(() => api.get<{ reviews: Review[] }>(`/products/${product!._id}/reviews`, undefined, false), [product?._id], {
    enabled: !!product,
  });
  const related = useApi(
    () => api.get<Paged<Product>>('/products', { category: product!.category?.slug, limit: 7 }, false),
    [product?._id],
    { enabled: !!product?.category }
  );

  const galleryW = wide ? Math.min(width, MAX_WIDTH) * 0.55 : Math.min(width, MAX_WIDTH);
  const galleryH = galleryW * 1.25;

  const media: Media[] = useMemo(() => {
    if (!product) return [];
    const imgs = product.images.map(u => ({ type: 'image' as const, uri: mediaUrl(u)! }));
    const vids = (product.videos ?? []).map(u => ({ type: 'video' as const, uri: mediaUrl(u)! }));
    return imgs.length ? [imgs[0], ...vids, ...imgs.slice(1)] : vids;
  }, [product]);

  if (prod.error) {
    return (
      <View style={{ flex: 1, backgroundColor: '#fff' }}>
        <TopBar />
        <ErrorState message={prod.error} onRetry={prod.reload} />
      </View>
    );
  }

  if (!product) {
    return (
      <View style={{ flex: 1, backgroundColor: '#fff' }}>
        <TopBar />
        <Skeleton style={{ width: '100%', height: galleryH }} />
        <View style={{ padding: GUTTER, gap: 10 }}>
          <Skeleton style={{ width: '70%', height: 22 }} />
          <Skeleton style={{ width: '30%', height: 18 }} />
        </View>
      </View>
    );
  }

  const variant = findVariant(product, sel);
  const left = availableOf(variant);
  const soldOut = product.totalStock <= 0;
  const saved = ids.has(product._id);

  const addToBag = async () => {
    if (!sel.size || !variant) {
      setSelError('Choose a size to continue.');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      return;
    }
    if (left <= 0) {
      setSelError('This size is sold out in this colour.');
      return;
    }
    setAdding(true);
    try {
      await add(product._id, variant._id, 1);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      toast.show(`Added to bag — ${sel.size}, ${sel.color}`, { action: { label: 'View bag', onPress: () => router.push('/cart') } });
    } catch (e) {
      setSelError(errorMessage(e));
    } finally {
      setAdding(false);
    }
  };

  const onSave = async () => {
    try {
      const now = await toggle(product);
      toast.show(now ? 'Saved to your wishlist' : 'Removed from your wishlist');
    } catch (e: any) {
      if (e?.message === 'AUTH_REQUIRED') toast.show('Sign in to save items', { action: { label: 'Sign in', onPress: () => router.push('/login') } });
      else toast.show("Couldn't update your wishlist.", { tone: 'error' });
    }
  };

  const onScrollGallery = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    setSlide(Math.round(e.nativeEvent.contentOffset.x / galleryW));
  };

  const gallery = (
    <View style={{ width: galleryW, height: galleryH, backgroundColor: COLORS.panel }}>
      <FlatList
        data={media}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        keyExtractor={(m, i) => `${m.type}-${i}`}
        onMomentumScrollEnd={onScrollGallery}
        onScroll={onScrollGallery}
        scrollEventThrottle={64}
        renderItem={({ item }) =>
          item.type === 'video' ? (
            <GalleryVideo uri={item.uri} width={galleryW} height={galleryH} />
          ) : (
            <Image source={item.uri} style={{ width: galleryW, height: galleryH }} contentFit="cover" transition={300} />
          )
        }
      />
      {media.length > 1 && (
        <View style={s.dots} pointerEvents="none">
          {media.map((m, i) => (
            <View key={i} style={[s.dot, i === slide && s.dotActive]} />
          ))}
        </View>
      )}
    </View>
  );

  const details = (
    <View style={{ padding: GUTTER, gap: 18, flex: 1 }}>
      <View style={{ gap: 8 }}>
        <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
          {product.category && <Pill label={product.category.name} />}
          {product.badge ? <Pill label={product.badge} tone="dark" /> : null}
          {soldOut && <Pill label="Sold out" tone="negative" />}
        </View>
        <T variant="display">{product.name}</T>
        <Price price={product.price} compareAt={product.compareAtPrice} size="lg" />
        <T variant="small">Inclusive of all taxes</T>
        {product.ratings.count > 0 && (
          <Pressable onPress={() => scrollRef.current?.scrollToEnd({ animated: true })} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Feather name="star" size={14} color={COLORS.textPrimary} />
            <T variant="label">
              {product.ratings.average.toFixed(1)} <T variant="small">({product.ratings.count} reviews)</T>
            </T>
          </Pressable>
        )}
      </View>

      {!soldOut && (
        <VariantPicker
          product={product}
          value={sel}
          onChange={v => {
            setSel(v);
            setSelError(null);
          }}
          error={selError}
        />
      )}

      <Pressable onPress={() => setGuide(true)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start' }} accessibilityRole="button">
        <Feather name="maximize" size={14} color={COLORS.textPrimary} />
        <T variant="label" style={{ textDecorationLine: 'underline' }}>
          Size guide
        </T>
      </Pressable>

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button
          label="Try it on"
          kind="secondary"
          icon="camera"
          style={{ flex: 1 }}
          onPress={() => router.navigate({ pathname: '/tryon', params: { productId: product._id, garmentImage: product.images[0] } })}
        />
        {product.customizable && (
          <Button
            label="Customise"
            kind="secondary"
            icon="scissors"
            style={{ flex: 1 }}
            onPress={() => router.navigate({ pathname: '/bespoke', params: { productId: product._id } })}
          />
        )}
      </View>

      <Divider />
      <View style={{ gap: 8 }}>
        <T variant="heading">Details</T>
        <T>{product.description}</T>
        {product.fabric ? <Spec label="Fabric" value={product.fabric} /> : null}
        {product.care ? <Spec label="Care" value={product.care} /> : null}
        <Spec label="Delivery" value="Ships in 1–2 days. Free over ₹1,999." />
        <Spec label="Returns" value="15-day returns on ready-to-wear." />
      </View>

      <Divider />
      <View style={{ gap: 12 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <T variant="heading">Reviews</T>
          {user && (
            <Pressable onPress={() => setReviewOpen(true)} hitSlop={8} accessibilityRole="button">
              <T variant="label" style={{ textDecorationLine: 'underline' }}>
                Write a review
              </T>
            </Pressable>
          )}
        </View>
        {reviews.loading ? (
          <Skeleton style={{ height: 60 }} />
        ) : reviews.data?.reviews.length ? (
          reviews.data.reviews.slice(0, 5).map(r => (
            <View key={r._id} style={{ gap: 4, paddingVertical: 6 }}>
              <T variant="label">
                {'★'.repeat(r.rating)}
                {'☆'.repeat(5 - r.rating)}  {r.title}
              </T>
              <T>{r.comment}</T>
              <T variant="caption">
                {r.user?.name ?? 'Customer'}, {shortDate(r.createdAt)}
                {r.sizePurchased ? `, bought ${r.sizePurchased}` : ''}
              </T>
            </View>
          ))
        ) : (
          <T variant="small">No reviews yet. Reviews come from customers who bought this piece.</T>
        )}
      </View>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }}>
      <TopBar
        right={
          <View style={{ flexDirection: 'row' }}>
            <IconButton icon="heart" label={saved ? 'Remove from wishlist' : 'Save'} onPress={onSave} />
            <IconButton icon="shopping-bag" label={count ? `Bag, ${count} items` : 'Bag'} badge={count} onPress={() => router.push('/cart')} />
          </View>
        }
      />
      <ScrollView ref={scrollRef} contentContainerStyle={{ paddingBottom: 120 + insets.bottom }}>
        <View style={{ width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center' }}>
          {wide ? (
            <View style={{ flexDirection: 'row' }}>
              {gallery}
              {details}
            </View>
          ) : (
            <>
              {gallery}
              {details}
            </>
          )}

          {!!related.data?.items.filter(p => p._id !== product._id).length && (
            <View style={{ paddingTop: 24 }}>
              <T variant="title" style={{ paddingHorizontal: GUTTER, marginBottom: 14 }}>
                You may also like
              </T>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: GAP, paddingHorizontal: GUTTER }}>
                {related.data.items
                  .filter(p => p._id !== product._id)
                  .slice(0, 6)
                  .map(p => (
                    <ProductCard key={p._id} product={p} width={Math.min(cardWidth, 190)} onQuickAdd={setQuick} />
                  ))}
              </ScrollView>
            </View>
          )}
        </View>
      </ScrollView>

      <View style={[s.bottomBar, { paddingBottom: insets.bottom + 12 }]}>
        <View style={{ width: '100%', maxWidth: 560, alignSelf: 'center', flexDirection: 'row', gap: 10 }}>
          <Button
            label={soldOut ? 'Sold out' : variant && left <= 0 ? 'Size sold out' : 'Add to bag'}
            icon="shopping-bag"
            onPress={addToBag}
            loading={adding}
            disabled={soldOut}
            style={{ flex: 1 }}
          />
        </View>
      </View>

      <Sheet visible={guide} onClose={() => setGuide(false)} title="Size guide">
        <SizeGuide />
      </Sheet>
      <ReviewSheet
        visible={reviewOpen}
        productId={product._id}
        onClose={() => setReviewOpen(false)}
        onDone={() => {
          setReviewOpen(false);
          reviews.reload();
          prod.reload();
        }}
      />
      <QuickAddSheet product={quick} onClose={() => setQuick(null)} />
    </View>
  );
}

function Spec({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: 12 }}>
      <T variant="label" style={{ width: 76 }}>
        {label}
      </T>
      <T variant="small" style={{ flex: 1, color: COLORS.textSecondary }}>
        {value}
      </T>
    </View>
  );
}

const GUIDE = [
  ['XS', '34–36', '28–30'],
  ['S', '36–38', '30–32'],
  ['M', '38–40', '32–34'],
  ['L', '40–42', '34–36'],
  ['XL', '42–44', '36–38'],
  ['XXL', '44–46', '38–40'],
];

function SizeGuide() {
  return (
    <View style={{ paddingVertical: 12, gap: 12 }}>
      <T>Body measurements in inches. Between sizes? Size up for a relaxed fit, or save your measurements in Customise for a made-to-measure piece.</T>
      <View>
        {[['Size', 'Chest', 'Waist'], ...GUIDE].map((row, i) => (
          <View key={row[0]} style={[s.guideRow, i === 0 && { backgroundColor: COLORS.bgSecondary }]}>
            {row.map(c => (
              <T key={c} variant={i === 0 ? 'label' : 'body'} style={{ flex: 1 }}>
                {c}
              </T>
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}

function ReviewSheet({ visible, productId, onClose, onDone }: { visible: boolean; productId: string; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [rating, setRating] = useState(5);
  const [title, setTitle] = useState('');
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (title.trim().length < 3 || comment.trim().length < 10) {
      setError('Add a short title and at least 10 characters of feedback.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.post(`/products/${productId}/reviews`, { rating, title: title.trim(), comment: comment.trim() });
      toast.show('Review posted. Thank you.');
      setTitle('');
      setComment('');
      onDone();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet visible={visible} onClose={onClose} title="Write a review" footer={<Button label="Post review" onPress={submit} loading={busy} />}>
      <View style={{ gap: 16, paddingVertical: 12 }}>
        <View style={{ flexDirection: 'row', gap: 6 }} accessibilityRole="adjustable" accessibilityLabel={`Rating ${rating} of 5`}>
          {[1, 2, 3, 4, 5].map(n => (
            <Pressable key={n} onPress={() => setRating(n)} hitSlop={6} accessibilityLabel={`${n} stars`}>
              <Feather name="star" size={26} color={n <= rating ? COLORS.textPrimary : COLORS.textDim} />
            </Pressable>
          ))}
        </View>
        <Field label="Title" value={title} onChangeText={setTitle} placeholder="Great everyday fit" maxLength={80} />
        <Field label="Your review" value={comment} onChangeText={setComment} multiline maxLength={1000} placeholder="How does it fit and feel?" error={error} />
        <T variant="small">Only customers with a delivered order of this product can post a review.</T>
      </View>
    </Sheet>
  );
}

const s = StyleSheet.create({
  dots: { position: 'absolute', bottom: 12, left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', gap: 6 },
  dot: { width: 6, height: 6, backgroundColor: 'rgba(28,28,28,0.25)' },
  dotActive: { backgroundColor: COLORS.textPrimary, width: 18 },
  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: GUTTER,
    paddingTop: 12,
    backgroundColor: 'rgba(255,255,255,0.97)',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
  },
  guideRow: { flexDirection: 'row', paddingVertical: 10, paddingHorizontal: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: COLORS.border },
});
