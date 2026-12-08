import React, { useCallback } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { confirmAction } from '../lib/confirm';
import { useFocusEffect, useRouter } from 'expo-router';
import { TopBar } from '../components/AppHeader';
import { AddressCard } from '../components/AddressCard';
import { Button, T } from '../components/ui/primitives';
import { EmptyState, ErrorState, Skeleton } from '../components/ui/states';
import { api, errorMessage } from '../lib/api';
import { useApi } from '../lib/useApi';
import { GUTTER } from '../lib/layout';
import { useRequireAuth } from '../lib/useRequireAuth';
import type { Address } from '../lib/types';
import { useToast } from '../context/ToastContext';

export default function AddressesScreen() {
  const allowed = useRequireAuth();
  const router = useRouter();
  const toast = useToast();
  const list = useApi(() => api.get<{ addresses: Address[] }>('/addresses'), [], { enabled: allowed });

  useFocusEffect(
    useCallback(() => {
      if (allowed) list.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [allowed])
  );

  const setDefault = async (a: Address) => {
    try {
      await api.patch(`/addresses/${a._id}`, { isDefault: true });
      list.reload();
    } catch (e) {
      toast.show(errorMessage(e), { tone: 'error' });
    }
  };

  const remove = (a: Address) =>
    confirmAction('Delete address?', `${a.line1}, ${a.city}`, 'Delete', async () => {
      try {
        await api.del(`/addresses/${a._id}`);
        toast.show('Address deleted');
        list.reload();
      } catch (e) {
        toast.show(errorMessage(e), { tone: 'error' });
      }
    });

  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }}>
      <TopBar title="Addresses" />
      <ScrollView contentContainerStyle={{ padding: GUTTER, gap: 12, maxWidth: 720, width: '100%', alignSelf: 'center' }}>
        {list.error ? (
          <ErrorState message={list.error} onRetry={list.reload} />
        ) : !list.data ? (
          <Skeleton style={{ height: 110 }} />
        ) : list.data.addresses.length === 0 ? (
          <EmptyState icon="map-pin" title="No saved addresses" body="Add one now to check out faster." />
        ) : (
          list.data.addresses.map(a => (
            <View key={a._id} style={{ gap: 6 }}>
              <AddressCard address={a} />
              <View style={{ flexDirection: 'row', gap: 18, paddingHorizontal: 4 }}>
                <Link label="Edit" onPress={() => router.push({ pathname: '/address-form', params: { id: a._id } })} />
                {!a.isDefault && <Link label="Make default" onPress={() => setDefault(a)} />}
                <Link label="Delete" onPress={() => remove(a)} />
              </View>
            </View>
          ))
        )}
        <Button label="Add address" icon="plus" onPress={() => router.push('/address-form')} style={{ marginTop: 8 }} />
      </ScrollView>
    </View>
  );
}

function Link({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={8} accessibilityRole="button">
      <T variant="label" style={{ textDecorationLine: 'underline' }}>
        {label}
      </T>
    </Pressable>
  );
}
