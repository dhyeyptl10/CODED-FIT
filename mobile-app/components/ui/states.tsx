import React, { useEffect, useRef } from 'react';
import { Animated, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { COLORS } from '../../constants/theme';
import { Button, T } from './primitives';

export function Skeleton({ style }: { style?: StyleProp<ViewStyle> }) {
  const pulse = useRef(new Animated.Value(0.5)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.5, duration: 700, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);
  return <Animated.View style={[{ backgroundColor: COLORS.panel, opacity: pulse }, style]} />;
}

export function ProductGridSkeleton({ count = 4, width }: { count?: number; width: number }) {
  return (
    <View style={s.grid}>
      {Array.from({ length: count }).map((_, i) => (
        <View key={i} style={{ width, gap: 8 }}>
          <Skeleton style={{ width, height: width * 1.25 }} />
          <Skeleton style={{ width: width * 0.7, height: 12 }} />
          <Skeleton style={{ width: width * 0.35, height: 12 }} />
        </View>
      ))}
    </View>
  );
}

export function EmptyState({
  icon = 'inbox',
  title,
  body,
  action,
  onAction,
}: {
  icon?: keyof typeof Feather.glyphMap;
  title: string;
  body?: string;
  action?: string;
  onAction?: () => void;
}) {
  return (
    <View style={s.center}>
      <View style={s.iconBox}>
        <Feather name={icon} size={22} color={COLORS.textPrimary} />
      </View>
      <T variant="title" style={{ textAlign: 'center' }}>
        {title}
      </T>
      {body && <T style={{ textAlign: 'center', maxWidth: 320 }}>{body}</T>}
      {action && onAction && <Button label={action} onPress={onAction} full={false} style={{ marginTop: 8 }} />}
    </View>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <View style={s.center} accessibilityRole="alert">
      <View style={[s.iconBox, { backgroundColor: COLORS.errorLight }]}>
        <Feather name="wifi-off" size={22} color={COLORS.error} />
      </View>
      <T variant="heading" style={{ textAlign: 'center' }}>
        Couldn't load this
      </T>
      <T style={{ textAlign: 'center', maxWidth: 320 }}>{message}</T>
      {onRetry && <Button label="Try again" kind="secondary" onPress={onRetry} full={false} style={{ marginTop: 8 }} />}
    </View>
  );
}

const s = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, paddingHorizontal: 16 },
  center: { alignItems: 'center', justifyContent: 'center', paddingVertical: 56, paddingHorizontal: 28, gap: 10 },
  iconBox: {
    width: 52,
    height: 52,
    backgroundColor: COLORS.panel,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
});
