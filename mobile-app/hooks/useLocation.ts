/**
 * Unit 4 Native Features: 2.Location Hook
 * Implements GPS location detection with expo-location and Ahmedabad Hub shipping ETA calculation
 */

import { useState, useEffect, useCallback } from 'react';
import { Alert, Linking } from 'react-native';
import * as Location from 'expo-location';

export interface LocationData {
  city: string;
  region: string;
  country: string;
  postalCode?: string;
  isFallback?: boolean;
  coords: {
    latitude: number;
    longitude: number;
  };
  deliveryEstimate: {
    etaText: string;
    isHyperlocal: boolean;
    dispatchBadge: string;
  };
}

function calculateDeliveryETA(city: string, _region: string) {
  const c = (city || '').toLowerCase();

  if (c.includes('ahmedabad') || c.includes('gandhinagar')) {
    return {
      etaText: 'Same-Day Dispatch · Delivery in 24 Hours (Ahmedabad Mill Hub)',
      isHyperlocal: true,
      dispatchBadge: '24H DELIVERY',
    };
  } else if (
    c.includes('mumbai') ||
    c.includes('delhi') ||
    c.includes('bangalore') ||
    c.includes('bengaluru') ||
    c.includes('pune') ||
    c.includes('hyderabad') ||
    c.includes('surat') ||
    c.includes('vadodara')
  ) {
    return {
      etaText: 'Express Air Dispatch · Delivery in 1-2 Days',
      isHyperlocal: false,
      dispatchBadge: '48H EXPRESS',
    };
  } else {
    return {
      etaText: 'Priority Surface Dispatch · Delivery in 3-4 Days',
      isHyperlocal: false,
      dispatchBadge: 'STANDARD FAST',
    };
  }
}

export function useLocation(autoDetect: boolean = true) {
  const [location, setLocation] = useState<LocationData | null>(null);
  const [hasPermission, setHasPermission] = useState<boolean | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const detectLocation = useCallback(async (promptSettingsOnDeny: boolean = false) => {
    try {
      setIsLoading(true);
      setErrorMsg(null);

      const { status, canAskAgain } = await Location.requestForegroundPermissionsAsync();
      const granted = status === 'granted';
      setHasPermission(granted);

      if (!granted) {
        setErrorMsg('Location permission denied. Showing Ahmedabad HQ default.');
        if (promptSettingsOnDeny && !canAskAgain) {
          Alert.alert(
            'Location Permission Required',
            'Please enable Location access in device settings for accurate delivery ETA.',
            [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Open Settings', onPress: () => Linking.openSettings() },
            ]
          );
        }
        setLocation({
          city: 'Ahmedabad',
          region: 'Gujarat',
          country: 'India',
          isFallback: true,
          coords: { latitude: 23.0225, longitude: 72.5714 },
          deliveryEstimate: calculateDeliveryETA('Ahmedabad', 'Gujarat'),
        });
        return null;
      }

      const servicesEnabled = await Location.hasServicesEnabledAsync().catch(() => true);
      if (!servicesEnabled) {
        setErrorMsg('Device GPS / Location Services are turned off.');
        setLocation({
          city: 'Ahmedabad',
          region: 'Gujarat',
          country: 'India',
          isFallback: true,
          coords: { latitude: 23.0225, longitude: 72.5714 },
          deliveryEstimate: calculateDeliveryETA('Ahmedabad', 'Gujarat'),
        });
        return null;
      }

      // Race getCurrentPositionAsync with a 10s timeout; fall back to lastKnownPosition
      let currentPosition = await Promise.race([
        Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        }),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 10000)),
      ]);

      if (!currentPosition) {
        currentPosition = await Location.getLastKnownPositionAsync({ maxAge: 300000 });
      }

      if (!currentPosition) {
        throw new Error('Could not acquire GPS fix. Check that Location/GPS is enabled.');
      }

      let city = 'Current Location';
      let region = '';
      let country = 'India';
      let postalCode: string | undefined;

      try {
        const results = await Location.reverseGeocodeAsync({
          latitude: currentPosition.coords.latitude,
          longitude: currentPosition.coords.longitude,
        });
        const geocode = results?.[0];
        if (geocode) {
          city = geocode.city || geocode.subregion || geocode.district || 'Current Location';
          region = geocode.region || '';
          country = geocode.country || 'India';
          postalCode = geocode.postalCode || undefined;
        }
      } catch (geoErr) {
        console.warn('[useLocation] Reverse geocode failed, keeping raw GPS coords:', geoErr);
      }

      const resolved: LocationData = {
        city,
        region,
        country,
        postalCode,
        isFallback: false,
        coords: {
          latitude: currentPosition.coords.latitude,
          longitude: currentPosition.coords.longitude,
        },
        deliveryEstimate: calculateDeliveryETA(city, region),
      };

      setLocation(resolved);
      return resolved;
    } catch (e: any) {
      setErrorMsg(e?.message || 'Failed to get location');
      const fallback: LocationData = {
        city: 'Ahmedabad',
        region: 'Gujarat',
        country: 'India',
        isFallback: true,
        coords: { latitude: 23.0225, longitude: 72.5714 },
        deliveryEstimate: calculateDeliveryETA('Ahmedabad', 'Gujarat'),
      };
      setLocation(fallback);
      return null;
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (autoDetect) {
      detectLocation(false);
    }
  }, [autoDetect, detectLocation]);

  return {
    location,
    hasPermission,
    isLoading,
    errorMsg,
    refreshLocation: () => detectLocation(true),
  };
}
