/**
 * Online payment via Razorpay Standard Checkout.
 * - Native: a WebView loads the server-hosted checkout page for a one-time
 *   payment session; the page reports back through postMessage.
 * - Web: Razorpay's checkout.js is loaded directly.
 * Either way the server verifies the signature before the order is marked
 * paid. Nothing here can mark an order paid on its own.
 */
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { TopBar } from '../components/AppHeader';
import { Button, T } from '../components/ui/primitives';
import { EmptyState } from '../components/ui/states';
import { COLORS } from '../constants/theme';
import { api, errorMessage, API_ORIGIN } from '../lib/api';
import { useRequireAuth } from '../lib/useRequireAuth';

interface Session {
  keyId: string;
  razorpayOrderId: string;
  amount: number;
  currency: string;
  orderNumber: string;
  sessionToken: string;
  checkoutUrl: string;
  prefill: { name?: string; email?: string; contact?: string };
}

type Phase = 'loading' | 'ready' | 'verifying' | 'failed' | 'unavailable';

export default function PayScreen() {
  const allowed = useRequireAuth();
  const router = useRouter();
  const { orderId } = useLocalSearchParams<{ orderId: string }>();
  const [session, setSession] = useState<Session | null>(null);
  const [phase, setPhase] = useState<Phase>('loading');
  const [message, setMessage] = useState<string>('');

  const toOrder = () => router.replace({ pathname: '/order/[id]', params: { id: orderId } });

  const start = async () => {
    setPhase('loading');
    try {
      const s = await api.post<Session>('/payments/razorpay/session', { orderId });
      setSession(s);
      setPhase('ready');
    } catch (e: any) {
      setMessage(errorMessage(e));
      setPhase(e?.status === 503 ? 'unavailable' : 'failed');
    }
  };

  useEffect(() => {
    if (allowed && orderId) start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allowed, orderId]);

  const verify = async (payload: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) => {
    setPhase('verifying');
    try {
      await api.post('/payments/razorpay/verify', { orderId, ...payload });
      router.replace({ pathname: '/order/[id]', params: { id: orderId, placed: '1' } });
    } catch (e) {
      setMessage(errorMessage(e));
      setPhase('failed');
    }
  };

  const onResult = (data: any) => {
    if (data?.status === 'success') verify(data.response);
    else if (data?.status === 'dismissed') {
      setMessage('Payment was cancelled. Your order is saved; you can pay from the order page.');
      setPhase('failed');
    } else {
      setMessage(data?.error || 'The payment did not go through. No money was taken for a failed payment.');
      setPhase('failed');
    }
  };

  // Web: load checkout.js and open it directly.
  useEffect(() => {
    if (Platform.OS !== 'web' || phase !== 'ready' || !session) return;
    const open = () => {
      const Rzp = (window as any).Razorpay;
      if (!Rzp) {
        setMessage("Couldn't load Razorpay. Check your connection and try again.");
        setPhase('failed');
        return;
      }
      const rzp = new Rzp({
        key: session.keyId,
        amount: session.amount,
        currency: session.currency,
        order_id: session.razorpayOrderId,
        name: 'CODED FIT',
        description: `Order ${session.orderNumber}`,
        prefill: session.prefill,
        theme: { color: '#1C1C1C' },
        handler: (response: any) => onResult({ status: 'success', response }),
        modal: { ondismiss: () => onResult({ status: 'dismissed' }) },
      });
      rzp.on('payment.failed', (r: any) => onResult({ status: 'failed', error: r?.error?.description }));
      rzp.open();
    };
    if ((window as any).Razorpay) open();
    else {
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.onload = open;
      script.onerror = () => onResult({ status: 'failed', error: "Couldn't load Razorpay checkout." });
      document.body.appendChild(script);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, session]);

  if (!allowed) return <View style={{ flex: 1, backgroundColor: '#fff' }} />;

  if (phase === 'unavailable') {
    return (
      <View style={{ flex: 1, backgroundColor: '#fff' }}>
        <TopBar title="Payment" onBack={toOrder} />
        <EmptyState icon="credit-card" title="Online payment is unavailable" body={message} action="View order" onAction={toOrder} />
      </View>
    );
  }

  if (phase === 'failed') {
    return (
      <View style={{ flex: 1, backgroundColor: '#fff' }}>
        <TopBar title="Payment" onBack={toOrder} />
        <EmptyState icon="alert-circle" title="Payment not completed" body={message} />
        <View style={{ paddingHorizontal: 24, gap: 10, maxWidth: 480, width: '100%', alignSelf: 'center' }}>
          <Button label="Try again" onPress={start} />
          <Button label="View order" kind="secondary" onPress={toOrder} />
        </View>
      </View>
    );
  }

  if (phase === 'ready' && session && Platform.OS !== 'web') {
    return (
      <View style={{ flex: 1, backgroundColor: '#fff' }}>
        <TopBar title="Secure payment" onBack={() => onResult({ status: 'dismissed' })} />
        <WebView
          source={{ uri: session.checkoutUrl.startsWith('http') ? session.checkoutUrl : `${API_ORIGIN}${session.checkoutUrl}` }}
          onMessage={e => {
            try {
              onResult(JSON.parse(e.nativeEvent.data));
            } catch {
              onResult({ status: 'failed' });
            }
          }}
          startInLoadingState
          renderLoading={() => <ActivityIndicator style={{ marginTop: 40 }} color={COLORS.textPrimary} />}
        />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }}>
      <TopBar title="Payment" onBack={toOrder} />
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14 }}>
        <ActivityIndicator color={COLORS.textPrimary} />
        <T>{phase === 'verifying' ? 'Confirming your payment…' : 'Opening secure checkout…'}</T>
      </View>
    </View>
  );
}
