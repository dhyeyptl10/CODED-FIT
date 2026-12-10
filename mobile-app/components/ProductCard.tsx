/**
 * Product card.
 * - Hover (web) or press-and-hold (touch) reveals the product's video if it
 *   has one, otherwise its second photo; release fades back to the cover.
 * - Tap opens the product. Heart saves it. "+" opens quick add.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { useVideoPlayer, VideoView } from 'expo-video';
import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { COLORS, TYPE } from '../constants/theme';
import { mediaUrl } from '../lib/api';
import { inr, discountPct } from '../lib/format';
import type { Product } from '../lib/types';
import { useWishlist } from '../context/WishlistContext';
import { useToast } from '../context/ToastContext';

function HoverVideo({ uri, active }: { uri: string; active: boolean }) {
  const player = useVideoPlayer(uri, p => {
    p.loop = true;
    p.muted = true;
  });
  useEffect(() => {
    if (active) player.play();
    else {
      player.pause();
      player.currentTime = 0;
    }
  }, [active, player]);
  return (
    <VideoView
      player={player}
      style={StyleSheet.absoluteFill}
      contentFit="cover"
      nativeControls={false}
      allowsPictureInPicture={false}
    />
  );
}

export function ProductCard({
  product,
  width,
  onQuickAdd,
}: {
  product: Product;
  width: number;
  onQuickAdd?: (p: Product) => void;
}) {
  const router = useRouter();
  const { ids, toggle } = useWishlist();
  const toast = useToast();
  const [active, setActive] = useState(false);
  const fade = useRef(new Animated.Value(0)).current;

  const cover = mediaUrl(product.images[0]);
  const alt = mediaUrl(product.images[1]);
  const video = mediaUrl(product.videos?.[0]);
  const hasPreview = !!(video || alt);
  const saved = ids.has(product._id);
  const soldOut = product.totalStock <= 0;
  const lowStock = !soldOut && product.totalStock <= 5;
  const off = discountPct(product.price, product.compareAtPrice);

  useEffect(() => {
    Animated.timing(fade, { toValue: active ? 1 : 0, duration: active ? 260 : 320, useNativeDriver: true }).start();
  }, [active, fade]);

  const open = () => router.push({ pathname: '/product/[id]', params: { id: product.slug } });

  const onHeart = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    try {
      const now = await toggle(product);
      toast.show(now ? 'Saved to your wishlist' : 'Removed from your wishlist', {
        action: now ? { label: 'View', onPress: () => router.push('/wishlist') } : undefined,
      });
    } catch (e: any) {
      if (e?.message === 'AUTH_REQUIRED') {
        toast.show('Sign in to save items', { action: { label: 'Sign in', onPress: () => router.push('/login') } });
      } else toast.show("Couldn't update your wishlist. Try again.", { tone: 'error' });
    }
  };

  return (
    <View style={{ width }}>
      <Pressable
        onPress={open}
        onHoverIn={() => hasPreview && setActive(true)}
        onHoverOut={() => setActive(false)}
        onLongPress={() => {
          if (!hasPreview) return;
          Haptics.selectionAsync().catch(() => {});
          setActive(true);
        }}
        delayLongPress={220}
        onPressOut={() => Platform.OS !== 'web' && setActive(false)}
        accessibilityRole="link"
        accessibilityLabel={`${product.name}, ${inr(product.price)}`}
        accessibilityHint={hasPreview ? 'Press and hold to preview' : undefined}
        style={[s.media, { width, height: width * 1.25 }]}
      >
        <Image source={cover} style={StyleSheet.absoluteFill} contentFit="cover" transition={250} recyclingKey={product._id} />
        {hasPreview && (
          <Animated.View style={[StyleSheet.absoluteFill, { opacity: fade }]} pointerEvents="none">
            {video ? (
              <HoverVideo uri={video} active={active} />
            ) : (
              <Image source={alt} style={StyleSheet.absoluteFill} contentFit="cover" />
            )}
          </Animated.View>
        )}

        <View style={s.topRow} pointerEvents="box-none">
          {soldOut ? (
            <Tag label="Sold out" dark />
          ) : product.badge ? (
            <Tag label={product.badge} />
          ) : off > 0 ? (
            <Tag label={`${off}% off`} />
          ) : (
            <View />
          )}
          <Pressable
            onPress={onHeart}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={saved ? `Remove ${product.name} from wishlist` : `Save ${product.name}`}
            style={s.iconChip}
          >
            <Feather name="heart" size={15} color={saved ? COLORS.error : COLORS.textPrimary} />
          </Pressable>
        </View>

        {onQuickAdd && !soldOut && (
          <Pressable
            onPress={() => onQuickAdd(product)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={`Quick add ${product.name}`}
            style={s.quickAdd}
          >
            <Feather name="plus" size={18} color="#fff" />
          </Pressable>
        )}
        {video && !active && (
          <View style={s.videoHint} pointerEvents="none">
            <Feather name="play" size={10} color={COLORS.textPrimary} />
          </View>
        )}
      </Pressable>

      <Pressable onPress={open} style={s.meta} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Text style={s.name} numberOfLines={1}>
          {product.name}
        </Text>
        <Text style={s.price}>{inr(product.price)}</Text>
      </Pressable>
      <View style={s.subRow}>
        <View style={{ flexDirection: 'row', gap: 4 }}>
          {product.colors.slice(0, 4).map(c => (
            <View key={c.name} style={[s.swatch, { backgroundColor: c.hex }]} accessibilityLabel={c.name} />
          ))}
        </View>
        <Text style={s.sub}>{lowStock ? `Only ${product.totalStock} left` : `${product.sizes.length} sizes`}</Text>
      </View>
    </View>
  );
}

function Tag({ label, dark }: { label: string; dark?: boolean }) {
  return (
    <View style={[s.tag, dark && { backgroundColor: COLORS.textPrimary }]}>
      <Text style={[s.tagText, dark && { color: '#fff' }]}>{label}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  media: { backgroundColor: COLORS.panel, overflow: 'hidden' },
  topRow: { position: 'absolute', top: 8, left: 8, right: 8, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  iconChip: { width: 32, height: 32, backgroundColor: 'rgba(255,255,255,0.92)', alignItems: 'center', justifyContent: 'center' },
  quickAdd: {
    position: 'absolute',
    right: 8,
    bottom: 8,
    width: 34,
    height: 34,
    backgroundColor: COLORS.textPrimary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  videoHint: {
    position: 'absolute',
    left: 8,
    bottom: 8,
    width: 22,
    height: 22,
    backgroundColor: 'rgba(255,255,255,0.9)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tag: { backgroundColor: 'rgba(255,255,255,0.92)', paddingHorizontal: 7, paddingVertical: 4 },
  tagText: { fontFamily: TYPE.bodyMedium, fontSize: 10.5, color: COLORS.textPrimary },
  meta: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, marginTop: 8 },
  name: { flex: 1, fontFamily: TYPE.body, fontSize: 13, color: COLORS.textPrimary },
  price: { fontFamily: TYPE.bodySemi, fontSize: 13, color: COLORS.textPrimary },
  subRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 5 },
  swatch: { width: 10, height: 10, borderWidth: StyleSheet.hairlineWidth, borderColor: COLORS.borderDark },
  sub: { fontFamily: TYPE.body, fontSize: 11.5, color: COLORS.textMuted },
});
