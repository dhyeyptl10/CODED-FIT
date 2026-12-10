import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { COLORS, TYPE } from '../constants/theme';
import { useCart } from '../context/CartContext';
import { IconButton, T } from './ui/primitives';

/** Brand header used on top-level tabs: wordmark, search, black bag button. */
export function AppHeader({ onSearch }: { onSearch?: () => void }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { count } = useCart();
  return (
    <View style={[s.bar, { paddingTop: insets.top }]}>
      <Pressable onPress={() => router.navigate('/')} accessibilityRole="link" accessibilityLabel="CODED FIT home">
        <Image source={require('../assets/brand-logo.png')} style={s.logo} contentFit="contain" accessibilityLabel="Coded Fit" />
      </Pressable>
      <View style={s.right}>
        <IconButton
          icon="search"
          label="Search products"
          onPress={onSearch ?? (() => router.navigate({ pathname: '/shop', params: { focus: 'search' } }))}
        />
        <IconButton icon="heart" label="Saved items" onPress={() => router.push('/wishlist')} />
        <IconButton icon="shopping-bag" label={`Bag, ${count} items`} dark size={56} badge={count} onPress={() => router.push('/cart')} />
      </View>
    </View>
  );
}

/** Stack screen bar: back arrow, title, optional right action. */
export function TopBar({ title, right, onBack }: { title?: string; right?: React.ReactNode; onBack?: () => void }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  return (
    <View style={[s.bar, { paddingTop: insets.top, paddingLeft: 4 }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
        <IconButton
          icon="arrow-left"
          label="Back"
          onPress={onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/')))}
        />
        {title ? (
          <T variant="heading" numberOfLines={1} style={{ flex: 1 }}>
            {title}
          </T>
        ) : null}
      </View>
      {right}
    </View>
  );
}

const s = StyleSheet.create({
  bar: {
    backgroundColor: '#fff',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: 18,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.border,
    minHeight: 56,
  },
  logo: { width: 116, height: 25 },
  right: { flexDirection: 'row', alignItems: 'center' },
});
