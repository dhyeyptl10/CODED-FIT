/**
 * Unit 4 Native Features: 3.Contacts Hook
 * Implements phone contacts integration using expo-contacts
 * Lets users share custom try-on outfits or invite friends with VIP promo credits
 */

import { useState, useCallback } from 'react';
import { Alert, Linking } from 'react-native';
import * as Contacts from 'expo-contacts';
import * as Haptics from 'expo-haptics';

export interface PhoneContact {
  id: string;
  name: string;
  phoneNumber?: string;
  email?: string;
}

export function useContacts() {
  const [contacts, setContacts] = useState<PhoneContact[]>([]);
  const [hasPermission, setHasPermission] = useState<boolean | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadContacts = useCallback(async (): Promise<PhoneContact[]> => {
    try {
      setIsLoading(true);
      setErrorMsg(null);
      try {
        await Haptics.selectionAsync();
      } catch (_) {}

      const { status, canAskAgain } = await Contacts.requestPermissionsAsync();
      const granted = status === 'granted';
      setHasPermission(granted);

      if (!granted) {
        setErrorMsg('Contacts permission was denied.');
        if (!canAskAgain) {
          Alert.alert(
            'Contacts Permission Required',
            'Please enable Contacts access in your device settings to invite friends.',
            [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Open Settings', onPress: () => Linking.openSettings() },
            ]
          );
        }
        return [];
      }

      const { data } = await Contacts.getContactsAsync({
        fields: [Contacts.Fields.Name, Contacts.Fields.PhoneNumbers, Contacts.Fields.Emails],
        sort: Contacts.SortTypes.FirstName,
      });

      const formatted: PhoneContact[] = (data || [])
        .filter((c) => c.name && (c.phoneNumbers?.length || c.emails?.length))
        .slice(0, 50)
        .map((c, idx) => ({
          id: c.id || `contact-${idx}`,
          name: c.name || 'Friend',
          phoneNumber: c.phoneNumbers?.[0]?.number || undefined,
          email: c.emails?.[0]?.email || undefined,
        }));

      setContacts(formatted);
      if (formatted.length === 0) {
        setErrorMsg('No contacts with a phone number or email were found on this device.');
      }
      return formatted;
    } catch (e: any) {
      console.error('[useContacts] Error loading contacts:', e);
      setErrorMsg(e?.message || 'Failed to load contacts');
      return [];
    } finally {
      setIsLoading(false);
    }
  }, []);

  return {
    contacts,
    hasPermission,
    isLoading,
    errorMsg,
    loadContacts,
  };
}
