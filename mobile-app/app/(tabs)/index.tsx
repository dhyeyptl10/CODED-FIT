/**
 * Home — follows the reference layout: hero panel with a large wide-grotesk
 * headline and a black CTA, two category panels with text lists, then the
 * exclusive collection grid. All product data comes from the API.
 */
import React, { useRef, useState } from 'react';
import { Animated, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { AppHeader } from '../../components/AppHeader';
import { ProductCard } from '../../components/ProductCard';
import { QuickAddSheet } from '../../components/QuickAddSheet';
import { Button, SectionHeader, T } from '../../components/ui/primitives';
import { ErrorState, ProductGridSkeleton } from '../../components/ui/states';
import { COLORS, TYPE } from '../../constants/theme';
import { EDITORIAL } from '../../constants/editorial';
import { api } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { GAP, GUTTER, MAX_WIDTH, useGrid } from '../../lib/layout';
import type { Category, Paged, Product } from '../../lib/types';

export default function HomeScreen() {
  const router = useRouter();
  const { content, columns, cardWidth, wide } = useGrid();
  const [quick, setQuick] = useState<Product | null>(null);
  const scrollY = useRef(new Animated.Value(0)).current;

  const cats = useApi(() => api.get<{ categories: Category[] }>('/categories', undefined, false), []);
  const featured = useApi(() => api.get<Paged<Product>>('/products', { featured: true, limit: columns * 2 }, false), [columns]);
  const fresh = useApi(() => api.get<Paged<Product>>('/products', { sort: 'newest', limit: 8 }, false), []);

  const categories = cats.data?.categories ?? [];
  const half = Math.ceil(categories.length / 2);
  const left = categories.slice(0, half);
  const right = categories.slice(half);
  const heroH = wide ? 560 : 500;

  const refreshing = featured.loading && !!featured.data;
  const reloadAll = () => {
    cats.reload();
    featured.reload();
    fresh.reload();
  };

  const goCategory = (c: Category) => router.navigate({ pathname: '/shop', params: { category: c.slug } });

  return (
    <View style={{ flex: 1, backgroundColor: COLORS.bgSecondary }}>
      <AppHeader />
      <Animated.ScrollView
        contentContainerStyle={{ paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reloadAll} tintColor={COLORS.textPrimary} />}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: true })}
        scrollEventThrottle={16}
      >
        <View style={[s.frame, { maxWidth: MAX_WIDTH }]}>
          {/* Hero */}
          <View style={[s.hero, { height: heroH }]}>
            <Animated.View
              style={[
                StyleSheet.absoluteFill,
                { transform: [{ translateY: scrollY.interpolate({ inputRange: [-200, 0, heroH], outputRange: [-60, 0, heroH * 0.25], extrapolate: 'clamp' }) }] },
              ]}
            >
              <Image
                source={EDITORIAL.hero}
                style={[StyleSheet.absoluteFill, wide && { left: '38%' }]}
                contentFit="cover"
                contentPosition={wide ? 'center' : 'right'}
                transition={400}
                accessibilityLabel="Model in a stone-grey tracksuit"
              />
            </Animated.View>
            <View style={[s.heroCopy, wide && { right: undefined, width: '46%', bottom: 48 }]}>
              <Text style={[s.heroTitle, wide && { fontSize: 72, lineHeight: 72 }]} accessibilityRole="header">
                Coded{'\n'}Fit
              </Text>
              <T style={s.heroSub}>Everyday essentials and made-to-measure pieces, cut from your measurements.</T>
              <Button label="Explore now" onPress={() => router.navigate('/shop')} full={false} style={{ marginTop: 18, alignSelf: 'flex-start' }} />
            </View>
          </View>

          {/* Category panels */}
          <View style={[s.panels, { height: wide ? 520 : 330 }]}>
            <CategoryPanel image={EDITORIAL.panelTops} items={left} align="left" onPick={goCategory} label="Tops" />
            <CategoryPanel image={EDITORIAL.panelLayers} items={right} align="right" onPick={goCategory} label="Layers" />
          </View>

          {/* Exclusive collection */}
          <View style={s.section}>
            <View style={{ paddingHorizontal: GUTTER }}>
              <SectionHeader title="Exclusive collection" action="View all" onAction={() => router.navigate('/shop')} />
            </View>
            {featured.error && !featured.data ? (
              <ErrorState message={featured.error} onRetry={featured.reload} />
            ) : !featured.data ? (
              <ProductGridSkeleton width={cardWidth} count={columns * 2} />
            ) : (
              <View style={s.grid}>
                {featured.data.items.map(p => (
                  <ProductCard key={p._id} product={p} width={cardWidth} onQuickAdd={setQuick} />
                ))}
              </View>
            )}
          </View>

          {/* Studio tools */}
          <View style={[s.section, { paddingHorizontal: GUTTER, gap: 1 }]}>
            <SectionHeader title="Fit tools" />
            <StudioRow
              icon="camera"
              title="Try it on"
              body="Upload a photo and preview a garment on you."
              onPress={() => router.navigate('/tryon')}
            />
            <StudioRow
              icon="scissors"
              title="Customise a piece"
              body="Pick a base, fabric and colour, add a monogram."
              onPress={() => router.navigate('/bespoke')}
            />
            <StudioRow
              icon="edit-3"
              title="Design studio"
              body="Place your own artwork and text on a blank."
              onPress={() => router.push('/design-studio')}
            />
          </View>

          {/* New in */}
          {!!fresh.data?.items.length && (
            <View style={s.section}>
              <View style={{ paddingHorizontal: GUTTER }}>
                <SectionHeader title="New in" action="Shop new" onAction={() => router.navigate({ pathname: '/shop', params: { sort: 'newest' } })} />
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: GUTTER, gap: GAP }}>
                {fresh.data.items.map(p => (
                  <ProductCard key={p._id} product={p} width={Math.min(cardWidth, 200)} onQuickAdd={setQuick} />
                ))}
              </ScrollView>
            </View>
          )}

          <View style={s.promise}>
            <Assurance icon="truck" title="Free shipping" body="On orders over ₹1,999 across India." />
            <Assurance icon="rotate-ccw" title="15-day returns" body="On ready-to-wear pieces in original condition." />
            <Assurance icon="lock" title="Secure payments" body="UPI, cards and netbanking through Razorpay." />
          </View>
        </View>
      </Animated.ScrollView>

      <QuickAddSheet product={quick} onClose={() => setQuick(null)} />
    </View>
  );
}

function CategoryPanel({
  image,
  items,
  align,
  onPick,
  label,
}: {
  image: string;
  items: Category[];
  align: 'left' | 'right';
  onPick: (c: Category) => void;
  label: string;
}) {
  return (
    <View style={s.panel}>
      <Image source={image} style={StyleSheet.absoluteFill} contentFit="cover" transition={400} accessibilityLabel={label} />
      <View style={[s.panelList, align === 'right' ? { right: 14, alignItems: 'flex-end' } : { left: 14 }]}>
        {items.map(c => (
          <Pressable key={c._id} onPress={() => onPick(c)} hitSlop={4} accessibilityRole="link">
            {({ pressed }) => <Text style={[s.panelItem, pressed && { textDecorationLine: 'underline' }]}>{c.name}</Text>}
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function StudioRow({ icon, title, body, onPress }: { icon: keyof typeof Feather.glyphMap; title: string; body: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [s.studio, pressed && { backgroundColor: COLORS.panel }]}>
      <View style={s.studioIcon}>
        <Feather name={icon} size={18} color="#fff" />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <T variant="heading">{title}</T>
        <T variant="small">{body}</T>
      </View>
      <Feather name="arrow-right" size={18} color={COLORS.textPrimary} />
    </Pressable>
  );
}

function Assurance({ icon, title, body }: { icon: keyof typeof Feather.glyphMap; title: string; body: string }) {
  return (
    <View style={s.promiseItem}>
      <Feather name={icon} size={18} color={COLORS.textPrimary} />
      <T variant="bodyStrong">{title}</T>
      <T variant="small">{body}</T>
    </View>
  );
}

const s = StyleSheet.create({
  frame: { width: '100%', alignSelf: 'center', backgroundColor: '#fff' },
  hero: { backgroundColor: '#D9D6CF', overflow: 'hidden' },
  heroCopy: { position: 'absolute', left: GUTTER, right: GUTTER, bottom: 26 },
  heroTitle: { fontFamily: TYPE.display, fontSize: 50, lineHeight: 50, letterSpacing: -2, color: COLORS.textPrimary },
  heroSub: { marginTop: 12, maxWidth: 300, color: COLORS.textPrimary, fontSize: 13.5, lineHeight: 19 },
  panels: { flexDirection: 'row' },
  panel: { flex: 1, backgroundColor: COLORS.panel, overflow: 'hidden' },
  // White card behind the list so it stays readable on any photo.
  panelList: { position: 'absolute', top: 14, gap: 2, backgroundColor: 'rgba(255,255,255,0.94)', paddingHorizontal: 12, paddingVertical: 10 },
  panelItem: { fontFamily: TYPE.body, fontSize: 13, color: COLORS.textPrimary, paddingVertical: 2 },
  section: { paddingTop: 34 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP, rowGap: 22, paddingHorizontal: GUTTER },
  studio: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, backgroundColor: COLORS.bgSecondary },
  studioIcon: { width: 40, height: 40, backgroundColor: COLORS.textPrimary, alignItems: 'center', justifyContent: 'center' },
  promise: { flexDirection: 'row', flexWrap: 'wrap', gap: 20, padding: GUTTER, paddingTop: 40, paddingBottom: 28 },
  promiseItem: { flexGrow: 1, flexBasis: 220, gap: 4 },
});
