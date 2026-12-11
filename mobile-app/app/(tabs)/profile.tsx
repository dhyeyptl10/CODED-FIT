/**
 * Account tab — signed-out invitation, or the account hub with links to
 * orders, wishlist, addresses, measurements, profile and (for admins) the
 * admin dashboard. Nothing here is demo data.
 */
import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppHeader } from '../../components/AppHeader';
import { Button, Divider, Row, T } from '../../components/ui/primitives';
import { COLORS, TYPE } from '../../constants/theme';
import { confirmAction } from '../../lib/confirm';
import { useSession } from '../../context/SessionContext';
import { useWishlist } from '../../context/WishlistContext';
import { useToast } from '../../context/ToastContext';

export default function AccountScreen() {
  const router = useRouter();
  const { user, ready, isAdmin, signOut } = useSession();
  const { items } = useWishlist();
  const toast = useToast();

  if (!ready) return <View style={{ flex: 1, backgroundColor: '#fff' }} />;

  if (!user) {
    return (
      <View style={{ flex: 1, backgroundColor: COLORS.bgSecondary }}>
        <AppHeader />
        <ScrollView contentContainerStyle={s.wrap}>
          <View style={s.hero}>
            <Text style={s.big}>Your{'\n'}account</Text>
            <T>Sign in to track orders, keep a wishlist, save addresses and store your measurements for made-to-measure pieces.</T>
            <Button label="Sign in" onPress={() => router.push('/login')} />
            <Button label="Create an account" kind="secondary" onPress={() => router.push('/register')} />
          </View>
          <View style={s.group}>
            <Row icon="help-circle" label="Shipping & returns" onPress={() => router.push('/help')} />
          </View>
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: COLORS.bgSecondary }}>
      <AppHeader />
      <ScrollView contentContainerStyle={s.wrap}>
        <View style={s.hero}>
          <View style={s.avatar}>
            <Text style={s.initials}>
              {user.name
                .split(' ')
                .map(w => w[0])
                .slice(0, 2)
                .join('')
                .toUpperCase()}
            </Text>
          </View>
          <View>
            <T variant="display">{user.name}</T>
            <T variant="small">{user.email}</T>
          </View>
        </View>

        <View style={s.group}>
          <Row icon="package" label="Orders" onPress={() => router.push('/orders')} />
          <Divider style={{ marginLeft: 52 }} />
          <Row icon="heart" label="Wishlist" value={items.length ? String(items.length) : undefined} onPress={() => router.push('/wishlist')} />
          <Divider style={{ marginLeft: 52 }} />
          <Row icon="map-pin" label="Addresses" onPress={() => router.push('/addresses')} />
          <Divider style={{ marginLeft: 52 }} />
          <Row icon="activity" label="Body measurements" onPress={() => router.push('/measurements')} />
          <Divider style={{ marginLeft: 52 }} />
          <Row icon="layers" label="Saved designs" onPress={() => router.push('/designs')} />
        </View>

        <View style={s.group}>
          <Row icon="user" label="Profile & password" onPress={() => router.push('/account-edit')} />
          <Divider style={{ marginLeft: 52 }} />
          <Row icon="help-circle" label="Shipping & returns" onPress={() => router.push('/help')} />
        </View>

        {isAdmin && (
          <View style={s.group}>
            <Row icon="sliders" label="Admin dashboard" onPress={() => router.push('/admin')} />
          </View>
        )}

        <View style={s.group}>
          <Row
            icon="log-out"
            label="Sign out"
            danger
            onPress={() =>
              confirmAction('Sign out?', 'Your bag and wishlist stay saved to your account.', 'Sign out', async () => {
                await signOut();
                toast.show('Signed out');
              })
            }
          />
        </View>
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { paddingBottom: 40, gap: 12, maxWidth: 720, width: '100%', alignSelf: 'center' },
  hero: { backgroundColor: '#fff', padding: 20, gap: 14 },
  big: { fontFamily: TYPE.display, fontSize: 40, lineHeight: 42, letterSpacing: -1.4, color: COLORS.textPrimary },
  avatar: { width: 56, height: 56, backgroundColor: COLORS.textPrimary, alignItems: 'center', justifyContent: 'center' },
  initials: { fontFamily: TYPE.display, fontSize: 18, color: '#fff' },
  group: { backgroundColor: '#fff' },
});
