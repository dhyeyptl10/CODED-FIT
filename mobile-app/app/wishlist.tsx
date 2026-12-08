import React, { useState } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';
import { useRouter } from 'expo-router';
import { TopBar } from '../components/AppHeader';
import { ProductCard } from '../components/ProductCard';
import { QuickAddSheet } from '../components/QuickAddSheet';
import { EmptyState, ProductGridSkeleton } from '../components/ui/states';
import { COLORS } from '../constants/theme';
import { GAP, GUTTER, MAX_WIDTH, useGrid } from '../lib/layout';
import type { Product } from '../lib/types';
import { useSession } from '../context/SessionContext';
import { useWishlist } from '../context/WishlistContext';

export default function WishlistScreen() {
  const router = useRouter();
  const { user, ready } = useSession();
  const { items, loading, refresh } = useWishlist();
  const { cardWidth, columns } = useGrid();
  const [quick, setQuick] = useState<Product | null>(null);

  if (ready && !user) {
    return (
      <View style={{ flex: 1, backgroundColor: '#fff' }}>
        <TopBar title="Wishlist" />
        <EmptyState
          icon="heart"
          title="Save pieces you love"
          body="Sign in to keep a wishlist across your devices."
          action="Sign in"
          onAction={() => router.push({ pathname: '/login', params: { next: '/wishlist' } })}
        />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }}>
      <TopBar title={`Wishlist${items.length ? ` (${items.length})` : ''}`} />
      {loading && !items.length ? (
        <View style={{ paddingTop: GUTTER }}>
          <ProductGridSkeleton width={cardWidth} count={columns * 2} />
        </View>
      ) : (
        <FlatList
          key={columns}
          data={items}
          numColumns={columns}
          keyExtractor={p => p._id}
          columnWrapperStyle={{ gap: GAP, paddingHorizontal: GUTTER }}
          contentContainerStyle={{ paddingVertical: GUTTER, rowGap: 22, maxWidth: MAX_WIDTH, width: '100%', alignSelf: 'center' }}
          refreshControl={<RefreshControl refreshing={loading} onRefresh={refresh} tintColor={COLORS.textPrimary} />}
          renderItem={({ item }) => <ProductCard product={item} width={cardWidth} onQuickAdd={setQuick} />}
          ListEmptyComponent={
            <EmptyState icon="heart" title="Nothing saved yet" body="Tap the heart on any product to save it here." action="Browse the shop" onAction={() => router.navigate('/shop')} />
          }
        />
      )}
      <QuickAddSheet product={quick} onClose={() => setQuick(null)} />
    </View>
  );
}
