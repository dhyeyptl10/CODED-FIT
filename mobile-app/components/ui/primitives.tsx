/**
 * CODED FIT UI primitives. Every screen builds from these so spacing,
 * type and interaction feedback stay consistent.
 */
import React, { forwardRef, useRef } from 'react';
import {
  ActivityIndicator,
  Animated,
  Pressable,
  PressableProps,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  TextProps,
  TextStyle,
  View,
  ViewStyle,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { COLORS, TYPE } from '../../constants/theme';
import { inr, discountPct } from '../../lib/format';

/* ── Type ───────────────────────────────────────────────── */

type Variant = 'hero' | 'display' | 'title' | 'heading' | 'body' | 'bodyStrong' | 'small' | 'caption' | 'label';

const typeStyles: Record<Variant, TextStyle> = {
  hero: { fontFamily: TYPE.display, fontSize: 44, lineHeight: 46, letterSpacing: -1.6, color: COLORS.textPrimary },
  display: { fontFamily: TYPE.display, fontSize: 26, lineHeight: 30, letterSpacing: -0.8, color: COLORS.textPrimary },
  title: { fontFamily: TYPE.display, fontSize: 18, lineHeight: 24, letterSpacing: -0.4, color: COLORS.textPrimary },
  heading: { fontFamily: TYPE.bodySemi, fontSize: 17, lineHeight: 22, color: COLORS.textPrimary },
  body: { fontFamily: TYPE.body, fontSize: 15, lineHeight: 22, color: COLORS.textSecondary },
  bodyStrong: { fontFamily: TYPE.bodyMedium, fontSize: 15, lineHeight: 22, color: COLORS.textPrimary },
  small: { fontFamily: TYPE.body, fontSize: 13, lineHeight: 18, color: COLORS.textMuted },
  caption: { fontFamily: TYPE.body, fontSize: 11.5, lineHeight: 15, color: COLORS.textMuted },
  label: { fontFamily: TYPE.bodyMedium, fontSize: 13, lineHeight: 18, color: COLORS.textPrimary },
};

export function T({ variant = 'body', style, ...rest }: TextProps & { variant?: Variant }) {
  return <Text {...rest} style={[typeStyles[variant], style]} />;
}

/* ── Pressable with a subtle press scale ───────────────── */

export function Tap({
  style,
  children,
  haptic = true,
  scaleTo = 0.97,
  onPress,
  ...rest
}: PressableProps & { style?: StyleProp<ViewStyle>; haptic?: boolean; scaleTo?: number; children: React.ReactNode }) {
  const scale = useRef(new Animated.Value(1)).current;
  const to = (v: number) => Animated.spring(scale, { toValue: v, useNativeDriver: true, speed: 40, bounciness: 0 }).start();
  return (
    <Pressable
      {...rest}
      onPressIn={e => {
        to(scaleTo);
        rest.onPressIn?.(e);
      }}
      onPressOut={e => {
        to(1);
        rest.onPressOut?.(e);
      }}
      onPress={e => {
        if (haptic) Haptics.selectionAsync().catch(() => {});
        onPress?.(e);
      }}
    >
      <Animated.View style={[style, { transform: [{ scale }] }]}>{children}</Animated.View>
    </Pressable>
  );
}

/* ── Buttons ───────────────────────────────────────────── */

type ButtonKind = 'primary' | 'secondary' | 'ghost' | 'danger';

export function Button({
  label,
  onPress,
  kind = 'primary',
  loading,
  disabled,
  icon,
  style,
  full = true,
  accessibilityLabel,
}: {
  label: string;
  onPress?: () => void;
  kind?: ButtonKind;
  loading?: boolean;
  disabled?: boolean;
  icon?: keyof typeof Feather.glyphMap;
  style?: StyleProp<ViewStyle>;
  full?: boolean;
  accessibilityLabel?: string;
}) {
  const inactive = disabled || loading;
  const fg = kind === 'primary' || kind === 'danger' ? '#fff' : COLORS.textPrimary;
  return (
    <Tap
      onPress={inactive ? undefined : onPress}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      style={[
        btn.base,
        full && { alignSelf: 'stretch' },
        kind === 'primary' && btn.primary,
        kind === 'secondary' && btn.secondary,
        kind === 'ghost' && btn.ghost,
        kind === 'danger' && btn.danger,
        inactive && { opacity: 0.45 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg} size="small" />
      ) : (
        <View style={btn.row}>
          {icon && <Feather name={icon} size={16} color={fg} />}
          <Text style={[btn.label, { color: fg }]}>{label}</Text>
        </View>
      )}
    </Tap>
  );
}

const btn = StyleSheet.create({
  base: { minHeight: 50, paddingHorizontal: 22, alignItems: 'center', justifyContent: 'center' },
  primary: { backgroundColor: COLORS.textPrimary },
  secondary: { backgroundColor: '#fff', borderWidth: 1, borderColor: COLORS.textPrimary },
  ghost: { backgroundColor: 'transparent' },
  danger: { backgroundColor: COLORS.error },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  label: { fontFamily: TYPE.bodyMedium, fontSize: 15, letterSpacing: 0.2 },
});

export function IconButton({
  icon,
  onPress,
  label,
  dark,
  size = 44,
  badge,
  style,
}: {
  icon: keyof typeof Feather.glyphMap;
  onPress?: () => void;
  label: string;
  dark?: boolean;
  size?: number;
  badge?: number;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Tap
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      style={[
        { width: size, height: size, alignItems: 'center', justifyContent: 'center' },
        dark && { backgroundColor: COLORS.textPrimary },
        style,
      ]}
    >
      <Feather name={icon} size={19} color={dark ? '#fff' : COLORS.textPrimary} />
      {!!badge && badge > 0 && (
        <View style={ib.badge}>
          <Text style={ib.badgeText}>{badge > 99 ? '99+' : badge}</Text>
        </View>
      )}
    </Tap>
  );
}

const ib = StyleSheet.create({
  badge: {
    position: 'absolute',
    top: 6,
    right: 5,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 4,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontFamily: TYPE.bodySemi, fontSize: 10, color: COLORS.textPrimary },
});

/* ── Text field ────────────────────────────────────────── */

export const Field = forwardRef<React.ComponentRef<typeof TextInput>, TextInputProps & { label: string; error?: string | null; hint?: string }>(
  function Field({ label, error, hint, style, ...rest }, ref) {
    return (
      <View style={{ gap: 6 }}>
        <T variant="label">{label}</T>
        <TextInput
          ref={ref}
          placeholderTextColor={COLORS.textLight}
          {...rest}
          accessibilityLabel={label}
          style={[fld.input, !!error && { borderColor: COLORS.error }, rest.multiline && { minHeight: 96, textAlignVertical: 'top' }, style]}
        />
        {error ? (
          <T variant="small" style={{ color: COLORS.error }}>
            {error}
          </T>
        ) : hint ? (
          <T variant="small">{hint}</T>
        ) : null}
      </View>
    );
  }
);

const fld = StyleSheet.create({
  input: {
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: '#fff',
    paddingHorizontal: 14,
    paddingVertical: 13,
    fontFamily: TYPE.body,
    fontSize: 15,
    color: COLORS.textPrimary,
  },
});

/* ── Chip ──────────────────────────────────────────────── */

export function Chip({
  label,
  active,
  onPress,
  disabled,
  style,
}: {
  label: string;
  active?: boolean;
  onPress?: () => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Tap
      onPress={disabled ? undefined : onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!active, disabled: !!disabled }}
      style={[chip.base, active && chip.active, disabled && chip.disabled, style]}
    >
      <Text style={[chip.text, active && { color: '#fff' }, disabled && chip.disabledText]}>{label}</Text>
    </Tap>
  );
}

const chip = StyleSheet.create({
  base: {
    minHeight: 38,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  active: { backgroundColor: COLORS.textPrimary, borderColor: COLORS.textPrimary },
  disabled: { backgroundColor: COLORS.bgSecondary, borderColor: COLORS.borderLight },
  text: { fontFamily: TYPE.bodyMedium, fontSize: 13.5, color: COLORS.textPrimary },
  disabledText: { color: COLORS.textLight, textDecorationLine: 'line-through' },
});

/* ── Price ─────────────────────────────────────────────── */

export function Price({ price, compareAt, size = 'md' }: { price: number; compareAt?: number; size?: 'sm' | 'md' | 'lg' }) {
  const off = discountPct(price, compareAt);
  const fs = size === 'lg' ? 20 : size === 'sm' ? 13 : 15;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
      <Text style={{ fontFamily: TYPE.bodySemi, fontSize: fs, color: COLORS.textPrimary }}>{inr(price)}</Text>
      {off > 0 && (
        <>
          <Text style={{ fontFamily: TYPE.body, fontSize: fs - 2, color: COLORS.textLight, textDecorationLine: 'line-through' }}>
            {inr(compareAt)}
          </Text>
          <Text style={{ fontFamily: TYPE.bodyMedium, fontSize: fs - 2, color: COLORS.success }}>{off}% off</Text>
        </>
      )}
    </View>
  );
}

/* ── Layout helpers ────────────────────────────────────── */

export function Divider({ style }: { style?: StyleProp<ViewStyle> }) {
  return <View style={[{ height: StyleSheet.hairlineWidth, backgroundColor: COLORS.border }, style]} />;
}

export function SectionHeader({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginBottom: 14 }}>
      <T variant="title">{title}</T>
      {action && (
        <Pressable onPress={onAction} hitSlop={10} accessibilityRole="link">
          <Text style={{ fontFamily: TYPE.bodyMedium, fontSize: 13, color: COLORS.textPrimary, textDecorationLine: 'underline' }}>
            {action}
          </Text>
        </Pressable>
      )}
    </View>
  );
}

export function Row({
  icon,
  label,
  value,
  onPress,
  danger,
}: {
  icon?: keyof typeof Feather.glyphMap;
  label: string;
  value?: string;
  onPress?: () => void;
  danger?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [rowS.row, pressed && { backgroundColor: COLORS.bgSecondary }]}
    >
      {icon && <Feather name={icon} size={18} color={danger ? COLORS.error : COLORS.textPrimary} />}
      <Text style={[rowS.label, danger && { color: COLORS.error }]}>{label}</Text>
      {value ? <Text style={rowS.value}>{value}</Text> : null}
      {onPress && <Feather name="chevron-right" size={18} color={COLORS.textLight} />}
    </Pressable>
  );
}

const rowS = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 16, paddingHorizontal: 20, backgroundColor: '#fff' },
  label: { flex: 1, fontFamily: TYPE.bodyMedium, fontSize: 15, color: COLORS.textPrimary },
  value: { fontFamily: TYPE.body, fontSize: 14, color: COLORS.textMuted },
});

export function Pill({ label, tone = 'neutral' }: { label: string; tone?: 'neutral' | 'positive' | 'caution' | 'negative' | 'dark' }) {
  const map = {
    neutral: { bg: COLORS.panel, fg: COLORS.textPrimary },
    positive: { bg: COLORS.successLight, fg: COLORS.success },
    caution: { bg: COLORS.warningLight, fg: COLORS.warning },
    negative: { bg: COLORS.errorLight, fg: COLORS.error },
    dark: { bg: COLORS.textPrimary, fg: '#fff' },
  }[tone];
  return (
    <View style={{ backgroundColor: map.bg, paddingHorizontal: 8, paddingVertical: 4, alignSelf: 'flex-start' }}>
      <Text style={{ fontFamily: TYPE.bodyMedium, fontSize: 11.5, color: map.fg }}>{label}</Text>
    </View>
  );
}
