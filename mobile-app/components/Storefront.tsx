import React, { useState, useCallback, useRef } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  View,
  Text,
  Pressable,
  Platform,
  ActivityIndicator,
  BackHandler,
  StyleSheet,
  Image,
} from 'react-native';
import { WebView } from 'react-native-webview';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocation } from '../hooks/useLocation';
import { useCamera } from '../hooks/useCamera';
import { useContacts } from '../hooks/useContacts';
import { useClipboard } from '../hooks/useShare';
import { useAuth } from '../hooks/useAuth';

const SITE =
  process.env.EXPO_PUBLIC_WEB_URL ||
  (Platform.OS === 'android' ? 'http://10.0.2.2:3000' : 'http://localhost:3000');

export default function Storefront({ path = '/shop' }: { path?: string }) {
  const router = useRouter();
  const webRef = useRef<any>(null);
  const canGoBack = useRef(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  // Native Expo hooks wired for both top bar & WebView bridge
  const { location, isLoading: locLoading, refreshLocation } = useLocation(true);
  const { openNativeDeviceCamera } = useCamera();
  const { loadContacts } = useContacts();
  const { copyToClipboard, readFromClipboard } = useClipboard();
  const { authenticate } = useAuth();

  useFocusEffect(
    useCallback(() => {
      webRef.current?.injectJavaScript("window.dispatchEvent(new Event('codedfit:resume')); true;");
      const listener = BackHandler.addEventListener('hardwareBackPress', () => {
        if (canGoBack.current) {
          webRef.current?.goBack();
          return true;
        }
        return false;
      });
      return () => listener.remove();
    }, [])
  );

  const sendToWeb = (type: string, payload: unknown) => {
    const js = `window.dispatchEvent(new CustomEvent('codedfit:native', { detail: ${JSON.stringify({
      type,
      payload,
    })} })); true;`;
    webRef.current?.injectJavaScript(js);
  };

  const handleWebMessage = async (event: any) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data || '{}');
      switch (msg.type) {
        case 'LOCATION': {
          const res = await refreshLocation();
          sendToWeb('LOCATION', res || location);
          break;
        }
        case 'CAMERA': {
          const photo = await openNativeDeviceCamera();
          sendToWeb('CAMERA', photo);
          break;
        }
        case 'CONTACTS': {
          const list = await loadContacts();
          sendToWeb('CONTACTS', list);
          break;
        }
        case 'CLIPBOARD_COPY': {
          const ok = await copyToClipboard(String(msg.text || ''));
          sendToWeb('CLIPBOARD_COPY', { ok });
          break;
        }
        case 'CLIPBOARD_READ': {
          const text = await readFromClipboard();
          sendToWeb('CLIPBOARD_READ', { text });
          break;
        }
        case 'BIOMETRIC_AUTH': {
          const ok = await authenticate(msg.prompt || 'Verify identity for CODED-FIT');
          sendToWeb('BIOMETRIC_AUTH', { ok });
          break;
        }
        case 'OPEN_NATIVE_HUB': {
          router.push('/native-hub' as any);
          break;
        }
      }
    } catch (e) {
      console.warn('[Storefront] WebView message parse error:', e);
    }
  };

  const url = SITE.replace(/\/$/, '') + path;

  if (Platform.OS === 'web') {
    return (
      <View style={{ flex: 1 }}>
        {React.createElement('iframe', {
          src: url,
          title: 'CODED FIT store',
          style: { width: '100%', height: '100%', border: 0, background: '#fff' },
        })}
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.shell} edges={['top']}>
      {/* Compact Native Status & Tools Strip */}
      <View style={styles.nativeBar}>
        <Pressable style={styles.locPill} onPress={refreshLocation}>
          <Text style={styles.locText} numberOfLines={1}>
            {locLoading
              ? '📍 Detecting GPS...'
              : location
              ? `📍 ${location.city} · ${location.deliveryEstimate.dispatchBadge}`
              : '📍 Tap for GPS'}
          </Text>
        </Pressable>
        <Pressable style={styles.hubPill} onPress={() => router.push('/native-hub' as any)}>
          <Text style={styles.hubText}>⚡ NATIVE TOOLS</Text>
        </Pressable>
      </View>

      {error ? (
        <View style={styles.error}>
          <Image
            source={require('../assets/coded-fit-logo.png')}
            style={{ width: 240, height: 120 }}
            resizeMode="contain"
            accessibilityLabel="CODED FIT"
          />
          <Text style={styles.title}>LET’S RECONNECT.</Text>
          <Text style={styles.body}>{error}</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setError('');
              setAttempt((v) => v + 1);
            }}
            style={styles.retry}
          >
            <Text style={styles.retryText}>TRY AGAIN →</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push('/native-hub' as any)}
            style={[styles.retry, { backgroundColor: '#111' }]}
          >
            <Text style={styles.retryText}>OPEN NATIVE TOOLS (CAM · GPS · AUTH) →</Text>
          </Pressable>
          {__DEV__ && (
            <Text style={styles.body}>
              Storefront URL: {url}. Ensure frontend & backend are running on your LAN IP.
            </Text>
          )}
        </View>
      ) : (
        <WebView
          ref={webRef}
          key={attempt}
          source={{ uri: url }}
          style={styles.shell}
          javaScriptEnabled
          domStorageEnabled
          sharedCookiesEnabled
          startInLoadingState
          onMessage={handleWebMessage}
          renderLoading={() => (
            <View style={styles.loading}>
              <ActivityIndicator color="#E5192B" size="large" />
              <Text style={styles.body}>Finding your next fit…</Text>
            </View>
          )}
          onNavigationStateChange={(state: any) => {
            canGoBack.current = state.canGoBack;
          }}
          onError={() => setError('We couldn’t reach the store. Check your connection and try again.')}
          onHttpError={(e: any) => {
            if (e.nativeEvent.url === url && e.nativeEvent.statusCode >= 400) {
              setError('The store is temporarily unavailable. Please try again shortly.');
            }
          }}
          allowsInlineMediaPlayback
          mediaPlaybackRequiresUserAction={false}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  shell: { flex: 1, backgroundColor: '#fff' },
  nativeBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: '#FAFAFA',
    borderBottomWidth: 1,
    borderBottomColor: '#EAEAEA',
    gap: 8,
  },
  locPill: {
    flex: 1,
    paddingVertical: 4,
    paddingHorizontal: 8,
    backgroundColor: '#F0F0F2',
    borderRadius: 4,
  },
  locText: { fontSize: 11, fontWeight: '700', color: '#111' },
  hubPill: {
    paddingVertical: 4,
    paddingHorizontal: 10,
    backgroundColor: '#111',
    borderRadius: 4,
  },
  hubText: { fontSize: 10, fontWeight: '800', color: '#FFF', letterSpacing: 0.6 },
  error: { flex: 1, justifyContent: 'center', padding: 28, gap: 16 },
  title: { fontSize: 24, fontWeight: '800', color: '#111' },
  body: { fontSize: 13, lineHeight: 21, color: '#666' },
  retry: { backgroundColor: '#E5192B', padding: 16, alignItems: 'center' },
  retryText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  loading: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 18,
  },
});
