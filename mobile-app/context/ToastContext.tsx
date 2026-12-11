import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import { Animated, StyleSheet, Text, View, Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS, TYPE } from '../constants/theme';

type Tone = 'neutral' | 'success' | 'error';
interface ToastState {
  id: number;
  message: string;
  tone: Tone;
  action?: { label: string; onPress: () => void };
}

interface ToastValue {
  show: (message: string, opts?: { tone?: Tone; action?: ToastState['action'] }) => void;
}

const ToastContext = createContext<ToastValue>({ show: () => {} });

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toast, setToast] = useState<ToastState | null>(null);
  const anim = useRef(new Animated.Value(0)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const insets = useSafeAreaInsets();

  const hide = useCallback(() => {
    Animated.timing(anim, { toValue: 0, duration: 180, useNativeDriver: true }).start(() => setToast(null));
  }, [anim]);

  const show = useCallback<ToastValue['show']>(
    (message, opts) => {
      if (timer.current) clearTimeout(timer.current);
      setToast({ id: Date.now(), message, tone: opts?.tone ?? 'neutral', action: opts?.action });
      anim.setValue(0);
      Animated.spring(anim, { toValue: 1, useNativeDriver: true, speed: 18, bounciness: 4 }).start();
      timer.current = setTimeout(hide, opts?.action ? 4200 : 2600);
    },
    [anim, hide]
  );

  return (
    <ToastContext.Provider value={{ show }}>
      {children}
      {toast && (
        <Animated.View
          pointerEvents="box-none"
          style={[
            styles.wrap,
            { bottom: insets.bottom + 88 },
            { opacity: anim, transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }] },
          ]}
        >
          <View style={[styles.toast, toast.tone === 'error' && styles.error]} accessibilityLiveRegion="polite">
            <Text style={styles.text}>{toast.message}</Text>
            {toast.action && (
              <Pressable
                onPress={() => {
                  toast.action?.onPress();
                  hide();
                }}
                hitSlop={8}
              >
                <Text style={styles.action}>{toast.action.label}</Text>
              </Pressable>
            )}
          </View>
        </Animated.View>
      )}
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 16, right: 16, alignItems: 'center' },
  toast: {
    backgroundColor: COLORS.textPrimary,
    paddingVertical: 13,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    maxWidth: 520,
    width: '100%',
  },
  error: { backgroundColor: COLORS.error },
  text: { color: '#fff', fontFamily: TYPE.body, fontSize: 14, flex: 1 },
  action: { color: '#fff', fontFamily: TYPE.bodySemi, fontSize: 14, textDecorationLine: 'underline' },
});
