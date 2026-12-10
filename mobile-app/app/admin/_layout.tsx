import React from 'react';
import { View } from 'react-native';
import { Stack } from 'expo-router';
import { useRequireAuth } from '../../lib/useRequireAuth';

/** Admin area. The server enforces the admin role on every /api/admin call; this guard only keeps the UI tidy. */
export default function AdminLayout() {
  const allowed = useRequireAuth({ admin: true });
  if (!allowed) return <View style={{ flex: 1, backgroundColor: '#fff' }} />;
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#fff' } }} />;
}
