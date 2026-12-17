/**
 * CODED FIT — the app shows the website (the same shop, the same features, always up to date).
 * Set SHOW_WEBSITE to false to bring back the app's own native screens (components/NativeRoot.tsx).
 */
import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NativeRoot } from '../components/NativeRoot';
import { SiteShell } from '../components/SiteShell';

const SHOW_WEBSITE = true;

export default function RootLayout() {
  return SHOW_WEBSITE ? (
    <SafeAreaProvider>
      <SiteShell />
    </SafeAreaProvider>
  ) : (
    <NativeRoot />
  );
}
