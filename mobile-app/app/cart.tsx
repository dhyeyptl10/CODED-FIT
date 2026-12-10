import React, { useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TopBar } from '../components/AppHeader';
import { CartLineRow } from '../components/CartLineRow';
import { TotalsBlock } from '../components/TotalsBlock';
import { Button, T } from '../components/ui/primitives';
import { EmptyState, ErrorState, Skeleton } from '../components/ui/states';
import { COLORS, TYPE } from '../constants/theme';
import { errorMessage } from '../lib/api';
import { inr } from '../lib/format';
import { GUTTER } from '../lib/layout';
import { useCart } from '../context/CartContext';
import { useSession } from '../context/SessionContext';
import { useToast } from '../context/ToastContext';

export default function CartScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { cart, loading, error, refresh, update, remove, applyCoupon, removeCoupon } = useCart();
  const { user } = useSession();
  const toast = useToast();
  const [code, setCode] = useState('');
  const [couponBusy, setCouponBusy] = useState(false);
  const [couponError, setCouponError] = useState<string | null>(null);

  const wrap = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
    } catch (e) {
      toast.show(errorMessage(e), { tone: 'error' });
    }
  };

  const onApply = async () => {
    if (!code.trim()) return;
    setCouponBusy(true);
    setCouponError(null);
    try {
      const msg = await applyCoupon(code.trim().toUpperCase());
      toast.show(msg || 'Code applied');
      setCode('');
    } catch (e) {
      setCouponError(errorMessage(e));
    } finally {
      setCouponBusy(false);
    }
  };

  const toCheckout = () => {
    if (!user) router.push({ pathname: '/login', params: { next: '/checkout' } });
    else router.push('/checkout');
  };

  if (loading && !cart) {
    return (
      <View style={{ flex: 1, backgroundColor: '#fff' }}>
        <TopBar title="Bag" />
        <View style={{ padding: GUTTER, gap: 16 }}>
          {[0, 1].map(i => (
            <Skeleton key={i} style={{ height: 110 }} />
          ))}
        </View>
      </View>
    );
  }

  if (error && !cart) {
    return (
      <View style={{ flex: 1, backgroundColor: '#fff' }}>
        <TopBar title="Bag" />
        <ErrorState message={error} onRetry={refresh} />
      </View>
    );
  }

  const items = cart?.items ?? [];
  const totals = cart?.totals;

  if (!items.length || !totals) {
    return (
      <View style={{ flex: 1, backgroundColor: '#fff' }}>
        <TopBar title="Bag" />
        <EmptyState
          icon="shopping-bag"
          title="Your bag is empty"
          body="Browse the collection and add pieces you like."
          action="Start shopping"
          onAction={() => router.navigate('/shop')}
        />
      </View>
    );
  }

  const toFree = Math.max(0, totals.freeShippingThreshold - (totals.subtotal - totals.discount));
  const progress = Math.min(1, (totals.subtotal - totals.discount) / totals.freeShippingThreshold);

  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }}>
      <TopBar title={`Bag (${cart?.itemCount ?? 0})`} />
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: GUTTER, paddingBottom: 140 + insets.bottom, maxWidth: 720, width: '100%', alignSelf: 'center' }}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={refresh} tintColor={COLORS.textPrimary} />}
      >
        <View style={s.ship}>
          <T variant="small" style={{ color: COLORS.textPrimary }}>
            {toFree > 0 ? `Add ${inr(toFree)} more for free shipping` : 'Your order ships free'}
          </T>
          <View style={s.track}>
            <View style={[s.fill, { width: `${progress * 100}%` }]} />
          </View>
        </View>

        {items.map(line => (
          <CartLineRow key={line._id} line={line} onQty={q => wrap(() => update(line._id, q))} onRemove={() => wrap(() => remove(line._id))} />
        ))}

        <View style={{ paddingVertical: 20, gap: 10 }}>
          <T variant="label">Promo code</T>
          {totals.couponCode ? (
            <View style={s.applied}>
              <T variant="bodyStrong">{totals.couponCode}</T>
              <T variant="small" style={{ flex: 1 }}>
                {totals.couponMessage}
              </T>
              <Button label="Remove" kind="ghost" full={false} onPress={() => wrap(removeCoupon)} />
            </View>
          ) : (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TextInput
                value={code}
                onChangeText={t => {
                  setCode(t);
                  setCouponError(null);
                }}
                placeholder="Enter code"
                autoCapitalize="characters"
                placeholderTextColor={COLORS.textLight}
                style={[s.input, !!couponError && { borderColor: COLORS.error }]}
                accessibilityLabel="Promo code"
                onSubmitEditing={onApply}
              />
              <Button label="Apply" kind="secondary" full={false} onPress={onApply} loading={couponBusy} />
            </View>
          )}
          {couponError ? (
            <T variant="small" style={{ color: COLORS.error }}>
              {couponError}
            </T>
          ) : null}
        </View>

        <TotalsBlock totals={totals} />
      </ScrollView>

      <View style={[s.bar, { paddingBottom: insets.bottom + 12 }]}>
        {cart?.hasIssues && (
          <T variant="small" style={{ color: COLORS.error, marginBottom: 8, textAlign: 'center' }}>
            Some items need attention before checkout.
          </T>
        )}
        <Button
          label={user ? `Checkout  ${inr(totals.total)}` : 'Sign in to check out'}
          onPress={toCheckout}
          disabled={cart?.hasIssues}
          style={{ maxWidth: 560, width: '100%', alignSelf: 'center' }}
        />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  ship: { paddingVertical: 14, gap: 8 },
  track: { height: 3, backgroundColor: COLORS.panel },
  fill: { height: 3, backgroundColor: COLORS.textPrimary },
  input: {
    flex: 1,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 14,
    fontFamily: TYPE.body,
    fontSize: 15,
    color: COLORS.textPrimary,
    minHeight: 50,
  },
  applied: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 14, backgroundColor: COLORS.bgSecondary },
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    padding: GUTTER,
    backgroundColor: 'rgba(255,255,255,0.97)',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
  },
});
