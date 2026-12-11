import React from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { COLORS, TYPE } from '../constants/theme';
import { TopBar } from './AppHeader';
import { T } from './ui/primitives';

export function AuthLayout({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }}>
      <TopBar />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
          <Text style={s.mark}>CodedFit</Text>
          <T variant="display" accessibilityRole="header">
            {title}
          </T>
          {subtitle ? <T style={{ marginTop: 8 }}>{subtitle}</T> : null}
          <View style={{ marginTop: 28, gap: 16 }}>{children}</View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const s = StyleSheet.create({
  body: { padding: 24, paddingBottom: 48, maxWidth: 480, width: '100%', alignSelf: 'center' },
  mark: { fontFamily: TYPE.display, fontSize: 14, color: COLORS.textMuted, marginBottom: 20, letterSpacing: -0.4 },
});
