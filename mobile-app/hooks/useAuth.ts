/**
 * Unit 4 Native Features: 7.Authentication Hook
 * Implements Biometric Security (Face ID, Touch ID, Fingerprint) using expo-local-authentication
 * Secures 1-touch high-value checkout and personalized sizing profiles
 */

import { useState, useEffect, useCallback } from 'react';
import * as LocalAuthentication from 'expo-local-authentication';
import * as Haptics from 'expo-haptics';

export function useAuth() {
  const [isSupported, setIsSupported] = useState<boolean>(false);
  const [isEnrolled, setIsEnrolled] = useState<boolean>(false);
  const [biometricTypes, setBiometricTypes] = useState<LocalAuthentication.AuthenticationType[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [lastError, setLastError] = useState<string | null>(null);

  const checkBiometricSupport = useCallback(async () => {
    try {
      setIsLoading(true);
      const hasHardware = await LocalAuthentication.hasHardwareAsync();
      const enrolled = await LocalAuthentication.isEnrolledAsync();
      const types = await LocalAuthentication.supportedAuthenticationTypesAsync();

      setIsSupported(hasHardware);
      setIsEnrolled(enrolled);
      setBiometricTypes(types);
      return { hasHardware, enrolled, types };
    } catch (e: any) {
      console.error('[useAuth] Error checking biometrics:', e);
      setIsSupported(false);
      setIsEnrolled(false);
      setLastError(e?.message || 'Biometric check failed');
      return { hasHardware: false, enrolled: false, types: [] };
    } finally {
      setIsLoading(false);
    }
  }, []);

  /**
   * Prompt Biometric Face ID / Fingerprint / Device Passcode Auth
   */
  const authenticate = useCallback(
    async (promptMessage: string = 'Verify identity for CODED-FIT Checkout'): Promise<boolean> => {
      try {
        setLastError(null);
        try {
          await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        } catch (_) {}

        const hasHardware = await LocalAuthentication.hasHardwareAsync();
        const enrolled = await LocalAuthentication.isEnrolledAsync();
        setIsSupported(hasHardware);
        setIsEnrolled(enrolled);

        if (!hasHardware) {
          setLastError('This device does not have biometric hardware.');
          return false;
        }

        const result = await LocalAuthentication.authenticateAsync({
          promptMessage,
          cancelLabel: 'Cancel',
          fallbackLabel: 'Use Device PIN',
          disableDeviceFallback: false,
        });

        if (result.success) {
          setIsAuthenticated(true);
          try {
            await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          } catch (_) {}
          return true;
        } else {
          setIsAuthenticated(false);
          setLastError(result.error || 'Authentication cancelled or failed');
          try {
            await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
          } catch (_) {}
          return false;
        }
      } catch (e: any) {
        console.error('[useAuth] Authentication error:', e);
        setIsAuthenticated(false);
        setLastError(e?.message || 'Authentication error');
        return false;
      }
    },
    []
  );

  const getBiometricLabel = (): string => {
    if (biometricTypes.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION)) {
      return 'Face ID';
    } else if (biometricTypes.includes(LocalAuthentication.AuthenticationType.FINGERPRINT)) {
      return 'Fingerprint';
    } else if (biometricTypes.includes(LocalAuthentication.AuthenticationType.IRIS)) {
      return 'Iris Scanner';
    }
    return 'Biometric / PIN';
  };

  useEffect(() => {
    checkBiometricSupport();
  }, [checkBiometricSupport]);

  return {
    isSupported,
    isEnrolled,
    biometricTypes,
    isLoading,
    isAuthenticated,
    lastError,
    biometricLabel: getBiometricLabel(),
    authenticate,
    checkBiometricSupport,
  };
}
