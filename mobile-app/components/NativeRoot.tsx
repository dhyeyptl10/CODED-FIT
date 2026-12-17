/**
 * CODED FIT — the app's own native screens: fonts, providers and the stack.
 * Every screen draws its own header (AppHeader / TopBar) so the chrome is consistent.
 * Not shown while app/_layout.tsx shows the website (SHOW_WEBSITE); kept so the app can go back to it.
 */
import React from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useFonts, KronaOne_400Regular } from '@expo-google-fonts/krona-one';
import { Archivo_400Regular, Archivo_500Medium, Archivo_600SemiBold } from '@expo-google-fonts/archivo';
import { SessionProvider } from '../context/SessionContext';
import { CartProvider } from '../context/CartContext';
import { WishlistProvider } from '../context/WishlistContext';
import { ToastProvider } from '../context/ToastContext';
import { COLORS } from '../constants/theme';

export function NativeRoot() {
  const [fontsLoaded] = useFonts({ KronaOne_400Regular, Archivo_400Regular, Archivo_500Medium, Archivo_600SemiBold });

  if (!fontsLoaded) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff' }}>
        <ActivityIndicator color={COLORS.textPrimary} />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <SessionProvider>
        <ToastProvider>
          <CartProvider>
            <WishlistProvider>
              <StatusBar style="dark" />
              <Stack
                screenOptions={{
                  headerShown: false,
                  contentStyle: { backgroundColor: '#fff' },
                  animation: 'slide_from_right',
                }}
              >
                <Stack.Screen name="(tabs)" />
                <Stack.Screen name="login" options={{ animation: 'fade_from_bottom' }} />
                <Stack.Screen name="register" options={{ animation: 'fade_from_bottom' }} />
                <Stack.Screen name="pay" options={{ gestureEnabled: false }} />
                <Stack.Screen name="admin" />
              </Stack>
            </WishlistProvider>
          </CartProvider>
        </ToastProvider>
      </SessionProvider>
    </SafeAreaProvider>
  );
}
