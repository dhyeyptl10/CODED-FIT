import React from 'react';
import { Tabs } from 'expo-router';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { COLORS, TYPE } from '../../constants/theme';

function TabIcon({ icon, label, focused }: { icon: keyof typeof Feather.glyphMap; label: string; focused: boolean }) {
  return (
    <View style={s.item}>
      <Feather name={icon} size={20} color={focused ? COLORS.textPrimary : COLORS.textLight} />
      <Text style={[s.label, focused && s.labelActive]} numberOfLines={1}>
        {label}
      </Text>
      <View style={[s.bar, focused && { backgroundColor: COLORS.textPrimary }]} />
    </View>
  );
}

// Sign-in lives in the root stack (app/login.tsx), not in the tab bar.
export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarShowLabel: false,
        tabBarStyle: s.tabBar,
        tabBarItemStyle: { paddingTop: 8 },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: ({ focused }) => <TabIcon icon="home" label="Home" focused={focused} /> }} />
      <Tabs.Screen name="shop" options={{ title: 'Shop', tabBarIcon: ({ focused }) => <TabIcon icon="grid" label="Shop" focused={focused} /> }} />
      <Tabs.Screen
        name="bespoke"
        options={{ title: 'Customise', tabBarIcon: ({ focused }) => <TabIcon icon="scissors" label="Customise" focused={focused} /> }}
      />
      <Tabs.Screen name="tryon" options={{ title: 'Try on', tabBarIcon: ({ focused }) => <TabIcon icon="camera" label="Try on" focused={focused} /> }} />
      <Tabs.Screen name="profile" options={{ title: 'Account', tabBarIcon: ({ focused }) => <TabIcon icon="user" label="Account" focused={focused} /> }} />
    </Tabs>
  );
}

const s = StyleSheet.create({
  tabBar: {
    backgroundColor: '#fff',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
    height: Platform.OS === 'ios' ? 84 : 66,
    elevation: 0,
    shadowOpacity: 0,
  },
  item: { alignItems: 'center', justifyContent: 'center', width: 72, gap: 4 },
  label: { fontFamily: TYPE.body, fontSize: 10.5, color: COLORS.textLight },
  labelActive: { color: COLORS.textPrimary, fontFamily: TYPE.bodyMedium },
  bar: { width: 18, height: 2, marginTop: 2, backgroundColor: 'transparent' },
});
