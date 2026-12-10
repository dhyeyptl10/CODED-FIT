/**
 * Checkout — address, items, payment method, server-computed totals.
 * The server builds the order from the account cart, so the client never
 * sends prices. Online payments continue on /pay; COD orders are confirmed.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TopBar } from '../components/AppHeader';
import { AddressCard } from '../components/AddressCard';
import { TotalsBlock } from '../components/TotalsBlock';
import { Button, Divider, T } from '../components/ui/primitives';
import { EmptyState, ErrorState, Skeleton } from '../components/ui/states';
import { COLORS } from '../constants/theme';
import { api, errorMessage, mediaUrl } from '../lib/api';
import { inr } from '../lib/format';
import { GUTTER } from '../lib/layout';
import { useRequireAuth } from '../lib/useRequireAuth';
import type { Address, Order, Totals } from '../lib/types';
import { useCart } from '../context/CartContext';

type Method = 'razorpay' | 'cod';

interface Quote {
  totals: Totals;
  codAvailable: boolean;
  codLimit: number;
  onlinePaymentsEnabled: boolean;
}

export default function CheckoutScreen() {
  const allowed = useRequireAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { cart, refresh, clearLocal } = useCart();

  const [addresses, setAddresses] = useState<Address[] | null>(null);
  const [addressId, setAddressId] = useState<string | null>(null);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [method, setMethod] = useState<Method>('razorpay');
  const [error, setError] = useState<string | null>(null);
  const [placing, setPlacing] = useState(false);

  const loadAddresses = useCallback(async () => {
    try {
      const res = await api.get<{ addresses: Address[] }>('/addresses');
      setAddresses(res.addresses);
      setAddressId(prev => prev && res.addresses.some(a => a._id === prev) ? prev : res.addresses.find(a => a.isDefault)?._id ?? res.addresses[0]?._id ?? null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (allowed) {
        loadAddresses();
        refresh();
      }
    }, [allowed, loadAddresses, refresh])
  );

  useEffect(() => {
    if (!allowed) return;
    api
      .post<Quote>('/checkout/quote', { addressId })
      .then(q => {
        setQuote(q);
        if (!q.onlinePaymentsEnabled) setMethod('cod');
      })
      .catch(e => setError(errorMessage(e)));
  }, [allowed, addressId, cart?.totals.total]);

  if (!allowed) return <View style={{ flex: 1, backgroundColor: '#fff' }} />;

  const items = cart?.items ?? [];
  if (cart && !items.length) {
    return (
      <View style={{ flex: 1, backgroundColor: '#fff' }}>
        <TopBar title="Checkout" />
        <EmptyState icon="shopping-bag" title="Your bag is empty" action="Start shopping" onAction={() => router.navigate('/shop')} />
      </View>
    );
  }

  const place = async () => {
    if (!addressId) {
      setError('Add a delivery address to continue.');
      return;
    }
    setPlacing(true);
    setError(null);
    try {
      const res = await api.post<{ order: Order }>('/orders', { addressId, paymentMethod: method });
      clearLocal();
      refresh();
      if (method === 'razorpay') router.replace({ pathname: '/pay', params: { orderId: res.order._id } });
      else router.replace({ pathname: '/order/[id]', params: { id: res.order._id, placed: '1' } });
    } catch (e) {
      setError(errorMessage(e));
      refresh();
    } finally {
      setPlacing(false);
    }
  };

  const totals = quote?.totals ?? cart?.totals;
  const codBlocked = quote ? !quote.codAvailable : false;

  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }}>
      <TopBar title="Checkout" />
      <ScrollView contentContainerStyle={{ padding: GUTTER, paddingBottom: 140 + insets.bottom, gap: 26, maxWidth: 720, width: '100%', alignSelf: 'center' }}>
        <Section title="Delivery address" action={addresses?.length ? 'Add new' : undefined} onAction={() => router.push('/address-form')}>
          {addresses === null ? (
            <Skeleton style={{ height: 96 }} />
          ) : addresses.length === 0 ? (
            <Button label="Add a delivery address" icon="plus" kind="secondary" onPress={() => router.push('/address-form')} />
          ) : (
            <View style={{ gap: 10 }}>
              {addresses.map(a => (
                <AddressCard key={a._id} address={a} selected={a._id === addressId} onPress={() => setAddressId(a._id)} />
              ))}
            </View>
          )}
        </Section>

        <Section title={`Items (${cart?.itemCount ?? 0})`}>
          {items.map(l => (
            <View key={l._id} style={s.item}>
              <Image source={mediaUrl(l.custom?.previewImage || l.product?.images?.[0])} style={s.thumb} contentFit="cover" />
              <View style={{ flex: 1 }}>
                <T variant="bodyStrong" numberOfLines={1}>
                  {l.custom?.title || l.product?.name}
                </T>
                <T variant="small">
                  {l.size}
                  {l.color ? `, ${l.color}` : ''} × {l.qty}
                </T>
                {l.issue ? (
                  <T variant="small" style={{ color: COLORS.error }}>
                    {l.issue}
                  </T>
                ) : null}
              </View>
              <T variant="bodyStrong">{inr(l.lineTotal)}</T>
            </View>
          ))}
        </Section>

        <Section title="Payment">
          <MethodOption
            title="Pay online"
            body={quote && !quote.onlinePaymentsEnabled ? 'Online payment is not set up on this server yet.' : 'UPI, cards, netbanking and wallets via Razorpay.'}
            icon="credit-card"
            selected={method === 'razorpay'}
            disabled={!!quote && !quote.onlinePaymentsEnabled}
            onPress={() => setMethod('razorpay')}
          />
          <MethodOption
            title="Cash on delivery"
            body={codBlocked ? `Available on orders up to ${inr(quote?.codLimit)}.` : 'Pay in cash or UPI when the order arrives.'}
            icon="dollar-sign"
            selected={method === 'cod'}
            disabled={codBlocked}
            onPress={() => setMethod('cod')}
          />
        </Section>

        <Divider />
        {totals ? <TotalsBlock totals={totals} /> : <Skeleton style={{ height: 120 }} />}
        {error ? <ErrorText message={error} /> : null}
      </ScrollView>

      <View style={[s.bar, { paddingBottom: insets.bottom + 12 }]}>
        <Button
          label={method === 'razorpay' ? `Pay ${inr(totals?.total)}` : `Place order  ${inr(totals?.total)}`}
          onPress={place}
          loading={placing}
          disabled={!addressId || cart?.hasIssues || (method === 'cod' && codBlocked) || (method === 'razorpay' && !!quote && !quote.onlinePaymentsEnabled)}
          style={{ maxWidth: 560, width: '100%', alignSelf: 'center' }}
        />
      </View>
    </View>
  );
}

function Section({ title, action, onAction, children }: { title: string; action?: string; onAction?: () => void; children: React.ReactNode }) {
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <T variant="heading">{title}</T>
        {action && (
          <Pressable onPress={onAction} hitSlop={8} accessibilityRole="button">
            <T variant="label" style={{ textDecorationLine: 'underline' }}>
              {action}
            </T>
          </Pressable>
        )}
      </View>
      {children}
    </View>
  );
}

function MethodOption({
  title,
  body,
  icon,
  selected,
  disabled,
  onPress,
}: {
  title: string;
  body: string;
  icon: keyof typeof Feather.glyphMap;
  selected: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={disabled ? undefined : onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected, disabled: !!disabled }}
      style={[s.method, selected && !disabled && { borderColor: COLORS.textPrimary }, disabled && { opacity: 0.5 }]}
    >
      <Feather name={icon} size={18} color={COLORS.textPrimary} />
      <View style={{ flex: 1 }}>
        <T variant="bodyStrong">{title}</T>
        <T variant="small">{body}</T>
      </View>
      <View style={[s.radio, selected && !disabled && s.radioOn]} />
    </Pressable>
  );
}

function ErrorText({ message }: { message: string }) {
  return (
    <View style={{ padding: 12, backgroundColor: COLORS.errorLight }} accessibilityRole="alert">
      <T variant="small" style={{ color: COLORS.error }}>
        {message}
      </T>
    </View>
  );
}

const s = StyleSheet.create({
  item: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  thumb: { width: 52, height: 64, backgroundColor: COLORS.panel },
  method: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14, borderWidth: 1, borderColor: COLORS.border },
  radio: { width: 18, height: 18, borderRadius: 9, borderWidth: 1, borderColor: COLORS.borderDark },
  radioOn: { borderWidth: 6, borderColor: COLORS.textPrimary },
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
