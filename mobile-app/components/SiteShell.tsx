/**
 * The app is the website: the whole CODED FIT site, full screen, on the phone.
 * Back (Android) goes back in the site; links to other places open in the phone's own apps
 * (browser, phone, WhatsApp, UPI); a spinner while it loads, and a retry when it cannot be reached.
 */
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import WebView from 'react-native-webview';
import { SITE, SITE_ORIGIN } from '../lib/site';
import { destination } from '../lib/navigation';

export function SiteShell() {
  const view = useRef<WebView<object>>(null);
  const back = useRef(false);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  // Android's back button goes back in the site, and leaves the app only from the first page.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!back.current) return false;
      view.current?.goBack();
      return true;
    });
    return () => sub.remove();
  }, []);

  return (
    <SafeAreaView style={s.page} edges={['top', 'bottom']}>
      <StatusBar style="dark" />
      {!failed && (
        <WebView<object>
          ref={view}
          source={{ uri: SITE }}
          style={s.page}
          applicationNameForUserAgent="CodedFitApp/1.0"
          javaScriptEnabled
          domStorageEnabled
          sharedCookiesEnabled
          allowsInlineMediaPlayback
          mediaPlaybackRequiresUserAction={false}
          allowsBackForwardNavigationGestures
          allowFileAccess={false}
          allowFileAccessFromFileURLs={false}
          allowUniversalAccessFromFileURLs={false}
          mixedContentMode="never"
          webviewDebuggingEnabled={__DEV__}
          javaScriptCanOpenWindowsAutomatically={false}
          setSupportMultipleWindows
          onOpenWindow={({ nativeEvent: { targetUrl } }) => {
            const route = destination(targetUrl, SITE_ORIGIN);
            if (route === 'external') Linking.openURL(targetUrl).catch(() => {});
            else if (route === 'internal' && /^https?:/.test(targetUrl)) {
              view.current?.injectJavaScript('window.location.assign(' + JSON.stringify(targetUrl) + '); true;');
            }
          }}
          pullToRefreshEnabled
          // Unmatched whitelist entries are otherwise opened by the OS before our handler runs.
          originWhitelist={['*']}
          onNavigationStateChange={n => { back.current = n.canGoBack; }}
          onShouldStartLoadWithRequest={r => {
            const route = destination(r.url, SITE_ORIGIN, r.isTopFrame !== false);
            if (route === 'external') Linking.openURL(r.url).catch(() => {});
            return route === 'internal';
          }}
          onLoadEnd={() => setLoading(false)}
          onError={() => setFailed(true)}
          onHttpError={e => { if (e.nativeEvent.statusCode >= 500 && !e.nativeEvent.url.includes('/api/')) setFailed(true); }}
        />
      )}
      {loading && !failed && (
        <View style={s.cover} pointerEvents="none">
          <Image source={require('../assets/brand-logo-square.png')} style={s.logo} resizeMode="contain" />
          <ActivityIndicator color="#040415" />
        </View>
      )}
      {failed && (
        <View style={s.cover}>
          <Image source={require('../assets/brand-logo-square.png')} style={s.logo} resizeMode="contain" />
          <Text style={s.title}>Can’t reach CODED FIT</Text>
          <Text style={s.body}>Check your internet connection and try again.</Text>
          <Pressable onPress={() => { setFailed(false); setLoading(true); }} style={s.button} accessibilityRole="button">
            <Text style={s.buttonText}>Try again</Text>
          </Pressable>
        </View>
      )}
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#FFFFFF' },
  cover: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center', gap: 14, backgroundColor: '#FFFFFF', padding: 24 },
  logo: { width: 120, height: 120 },
  title: { fontSize: 18, fontWeight: '700', color: '#040415' },
  body: { fontSize: 14, color: '#6B6B67', textAlign: 'center' },
  button: { marginTop: 6, backgroundColor: '#040415', paddingHorizontal: 22, paddingVertical: 12 },
  buttonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '600' },
});
