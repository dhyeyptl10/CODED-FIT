/** The app's web build shows the same website, full window (react-native-webview has no web version). */
import React from 'react';
import { View } from 'react-native';
import { SITE } from '../lib/site';

export function SiteShell() {
  return (
    <View style={{ flex: 1, backgroundColor: '#FFFFFF' }}>
      <iframe src={SITE} title="CODED FIT" style={{ border: 0, width: '100%', height: '100%' }} allow="camera; clipboard-write; payment" />
    </View>
  );
}
