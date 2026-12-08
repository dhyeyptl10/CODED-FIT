/**
 * CODED FIT — Native Device Hub
 * Unified native screen for Expo Location, Camera, Clipboard, Contacts, and Biometric Authentication.
 */
import React, { useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Image,
  Alert,
  TextInput,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CameraView } from 'expo-camera';
import { useLocation } from '../hooks/useLocation';
import { useCamera } from '../hooks/useCamera';
import { useContacts, PhoneContact } from '../hooks/useContacts';
import { useClipboard, useShare } from '../hooks/useShare';
import { useAuth } from '../hooks/useAuth';

export default function NativeHubScreen() {
  // 1. Location
  const {
    location,
    hasPermission: locationPerm,
    isLoading: locationLoading,
    errorMsg: locationError,
    refreshLocation,
  } = useLocation(true);

  // 2. Camera
  const {
    cameraRef,
    isPermissionGranted: cameraPerm,
    permissionError: cameraError,
    requestPermission: requestCameraPerm,
    facing,
    flash,
    isProcessing: cameraProcessing,
    setIsCameraReady,
    capturedPhoto,
    toggleCameraFacing,
    toggleFlash,
    takePhoto,
    openNativeDeviceCamera,
    pickImageFromGallery,
    clearPhoto,
  } = useCamera();
  const [showLiveCamera, setShowLiveCamera] = useState(false);

  // 3. Contacts
  const {
    contacts,
    hasPermission: contactsPerm,
    isLoading: contactsLoading,
    errorMsg: contactsError,
    loadContacts,
  } = useContacts();
  const { shareWithFriend } = useShare();

  // 4. Clipboard
  const { lastCopied, copyToClipboard, readFromClipboard } = useClipboard();
  const [clipboardInput, setClipboardInput] = useState('NOVA10');
  const [clipboardReadValue, setClipboardReadValue] = useState<string>('');

  // 5. Biometric Authentication
  const {
    isSupported: bioSupported,
    isEnrolled: bioEnrolled,
    isLoading: bioLoading,
    isAuthenticated,
    lastError: bioError,
    biometricLabel,
    authenticate,
  } = useAuth();

  const handleCopy = async (text: string) => {
    const ok = await copyToClipboard(text);
    if (ok) {
      Alert.alert('Copied', `"${text}" copied to clipboard.`);
    } else {
      Alert.alert('Clipboard Error', 'Could not copy text to clipboard.');
    }
  };

  const handleReadClipboard = async () => {
    const val = await readFromClipboard();
    setClipboardReadValue(val || '(empty)');
  };

  const handleBiometricAuth = async () => {
    const ok = await authenticate('Verify identity for CODED-FIT VIP Access');
    if (ok) {
      Alert.alert('Verified', `${biometricLabel} authentication succeeded!`);
    } else {
      Alert.alert('Authentication Failed', bioError || 'Biometric verification was cancelled or failed.');
    }
  };

  const handleInviteContact = (contact: PhoneContact) => {
    shareWithFriend(contact.name, 'NOVA10');
  };

  return (
    <SafeAreaView style={styles.safe} edges={['bottom']}>
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={styles.heading}>DEVICE NATIVE HUB</Text>
        <Text style={styles.subheading}>
          Expo Location · Camera · Clipboard · Contacts · Biometric Auth
        </Text>

        {/* 1. EXPO LOCATION */}
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <Text style={styles.cardTitle}>1. LOCATION (GPS & ETA)</Text>
            <View style={[styles.badge, locationPerm ? styles.badgeOk : styles.badgeWarn]}>
              <Text style={styles.badgeText}>
                {locationPerm === null ? 'CHECKING' : locationPerm ? 'GRANTED' : 'DENIED'}
              </Text>
            </View>
          </View>

          {locationLoading ? (
            <ActivityIndicator color="#E5192B" style={{ marginVertical: 12 }} />
          ) : location ? (
            <View style={styles.infoBox}>
              <Text style={styles.infoMain}>
                {location.city}{location.region ? `, ${location.region}` : ''} ({location.country})
              </Text>
              <Text style={styles.infoSub}>
                Lat: {location.coords.latitude.toFixed(4)} · Lng: {location.coords.longitude.toFixed(4)}
                {location.isFallback ? ' (Fallback)' : ' (Live GPS)'}
              </Text>
              <Text style={styles.etaText}>
                [{location.deliveryEstimate.dispatchBadge}] {location.deliveryEstimate.etaText}
              </Text>
            </View>
          ) : null}

          {locationError ? <Text style={styles.errorText}>{locationError}</Text> : null}

          <TouchableOpacity style={styles.primaryBtn} onPress={refreshLocation}>
            <Text style={styles.primaryBtnText}>DETECT / REFRESH LOCATION</Text>
          </TouchableOpacity>
        </View>

        {/* 2. EXPO CAMERA */}
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <Text style={styles.cardTitle}>2. CAMERA & GALLERY</Text>
            <View style={[styles.badge, cameraPerm ? styles.badgeOk : styles.badgeWarn]}>
              <Text style={styles.badgeText}>{cameraPerm ? 'GRANTED' : 'NEEDS PERM'}</Text>
            </View>
          </View>

          {cameraError ? <Text style={styles.errorText}>{cameraError}</Text> : null}

          {showLiveCamera && cameraPerm ? (
            <View style={styles.cameraContainer}>
              <CameraView
                ref={cameraRef}
                style={styles.cameraView}
                facing={facing}
                flash={flash}
                onCameraReady={() => setIsCameraReady(true)}
              />
              <View style={styles.cameraControls}>
                <TouchableOpacity style={styles.smallBtn} onPress={toggleCameraFacing}>
                  <Text style={styles.smallBtnText}>FLIP ({facing.toUpperCase()})</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.smallBtn} onPress={toggleFlash}>
                  <Text style={styles.smallBtnText}>FLASH: {flash.toUpperCase()}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.captureBtn}
                  onPress={async () => {
                    const photo = await takePhoto();
                    if (photo) setShowLiveCamera(false);
                  }}
                  disabled={cameraProcessing}
                >
                  <Text style={styles.primaryBtnText}>
                    {cameraProcessing ? 'CAPTURING...' : 'CAPTURE'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : null}

          {capturedPhoto ? (
            <View style={styles.previewBox}>
              <Image source={{ uri: capturedPhoto.uri }} style={styles.previewImage} resizeMode="cover" />
              <TouchableOpacity style={styles.secondaryBtn} onPress={clearPhoto}>
                <Text style={styles.secondaryBtnText}>CLEAR PHOTO</Text>
              </TouchableOpacity>
            </View>
          ) : null}

          <View style={styles.rowBtns}>
            <TouchableOpacity
              style={[styles.primaryBtn, { flex: 1 }]}
              onPress={async () => {
                if (!cameraPerm) {
                  const ok = await requestCameraPerm();
                  if (!ok) return;
                }
                setShowLiveCamera((v) => !v);
              }}
            >
              <Text style={styles.primaryBtnText}>
                {showLiveCamera ? 'CLOSE LIVE CAM' : 'LIVE CAMERA'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.secondaryBtn, { flex: 1 }]} onPress={openNativeDeviceCamera}>
              <Text style={styles.secondaryBtnText}>NATIVE CAM</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.secondaryBtn, { flex: 1 }]} onPress={pickImageFromGallery}>
              <Text style={styles.secondaryBtnText}>GALLERY</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* 3. EXPO CLIPBOARD */}
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <Text style={styles.cardTitle}>3. CLIPBOARD</Text>
            {lastCopied ? (
              <View style={[styles.badge, styles.badgeOk]}>
                <Text style={styles.badgeText}>COPIED</Text>
              </View>
            ) : null}
          </View>

          <TextInput
            style={styles.input}
            value={clipboardInput}
            onChangeText={setClipboardInput}
            placeholder="Text or promo code to copy"
            placeholderTextColor="#888"
          />

          <View style={styles.rowBtns}>
            <TouchableOpacity
              style={[styles.primaryBtn, { flex: 1 }]}
              onPress={() => handleCopy(clipboardInput)}
            >
              <Text style={styles.primaryBtnText}>COPY TEXT</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.secondaryBtn, { flex: 1 }]}
              onPress={handleReadClipboard}
            >
              <Text style={styles.secondaryBtnText}>PASTE / READ</Text>
            </TouchableOpacity>
          </View>

          {clipboardReadValue ? (
            <Text style={styles.infoSub}>Clipboard Contents: {clipboardReadValue}</Text>
          ) : null}
        </View>

        {/* 4. EXPO CONTACTS */}
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <Text style={styles.cardTitle}>4. CONTACTS ({contacts.length})</Text>
            <View style={[styles.badge, contactsPerm ? styles.badgeOk : styles.badgeWarn]}>
              <Text style={styles.badgeText}>
                {contactsPerm === null ? 'READY' : contactsPerm ? 'GRANTED' : 'DENIED'}
              </Text>
            </View>
          </View>

          {contactsError ? <Text style={styles.errorText}>{contactsError}</Text> : null}

          <TouchableOpacity style={styles.primaryBtn} onPress={loadContacts} disabled={contactsLoading}>
            <Text style={styles.primaryBtnText}>
              {contactsLoading ? 'LOADING CONTACTS...' : 'LOAD PHONE CONTACTS'}
            </Text>
          </TouchableOpacity>

          {contacts.slice(0, 8).map((c) => (
            <View key={c.id} style={styles.contactRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.contactName}>{c.name}</Text>
                <Text style={styles.contactMeta}>{c.phoneNumber || c.email}</Text>
              </View>
              <TouchableOpacity style={styles.smallBtn} onPress={() => handleInviteContact(c)}>
                <Text style={styles.smallBtnText}>INVITE</Text>
              </TouchableOpacity>
            </View>
          ))}
        </View>

        {/* 5. EXPO BIOMETRIC AUTHENTICATION */}
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <Text style={styles.cardTitle}>5. EXPO AUTHENTICATION</Text>
            <View style={[styles.badge, isAuthenticated ? styles.badgeOk : styles.badgeWarn]}>
              <Text style={styles.badgeText}>
                {isAuthenticated ? 'VERIFIED' : bioLoading ? 'CHECKING' : biometricLabel.toUpperCase()}
              </Text>
            </View>
          </View>

          <Text style={styles.infoSub}>
            Hardware: {bioSupported ? 'Supported' : 'Not Supported'} · Enrolled: {bioEnrolled ? 'Yes' : 'No (Device PIN fallback)'}
          </Text>
          {bioError ? <Text style={styles.errorText}>{bioError}</Text> : null}

          <TouchableOpacity style={styles.primaryBtn} onPress={handleBiometricAuth}>
            <Text style={styles.primaryBtnText}>AUTHENTICATE ({biometricLabel.toUpperCase()})</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F7F7F8' },
  container: { padding: 16, gap: 14, paddingBottom: 40 },
  heading: { fontSize: 18, fontWeight: '900', color: '#111', letterSpacing: 1.5 },
  subheading: { fontSize: 11, color: '#666', marginBottom: 4 },
  card: {
    backgroundColor: '#FFF',
    borderRadius: 10,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E5E5E5',
    gap: 10,
  },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardTitle: { fontSize: 12, fontWeight: '800', color: '#111', letterSpacing: 0.8 },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 4 },
  badgeOk: { backgroundColor: '#DCFCE7' },
  badgeWarn: { backgroundColor: '#FEF3C7' },
  badgeText: { fontSize: 10, fontWeight: '800', color: '#111' },
  infoBox: { backgroundColor: '#FAFAFA', padding: 10, borderRadius: 6, gap: 4 },
  infoMain: { fontSize: 14, fontWeight: '700', color: '#111' },
  infoSub: { fontSize: 12, color: '#555' },
  etaText: { fontSize: 11, fontWeight: '700', color: '#E5192B', marginTop: 2 },
  errorText: { fontSize: 12, color: '#DC2626' },
  primaryBtn: {
    backgroundColor: '#E5192B',
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderRadius: 6,
    alignItems: 'center',
  },
  primaryBtnText: { color: '#FFF', fontSize: 11, fontWeight: '800', letterSpacing: 0.8 },
  secondaryBtn: {
    backgroundColor: '#111',
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderRadius: 6,
    alignItems: 'center',
  },
  secondaryBtnText: { color: '#FFF', fontSize: 11, fontWeight: '800', letterSpacing: 0.8 },
  rowBtns: { flexDirection: 'row', gap: 8 },
  cameraContainer: { borderRadius: 8, overflow: 'hidden', backgroundColor: '#000' },
  cameraView: { width: '100%', height: 260 },
  cameraControls: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 8,
    backgroundColor: '#111',
    gap: 8,
  },
  captureBtn: {
    backgroundColor: '#E5192B',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 6,
  },
  smallBtn: {
    backgroundColor: '#222',
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderRadius: 6,
  },
  smallBtnText: { color: '#FFF', fontSize: 10, fontWeight: '800' },
  previewBox: { gap: 8 },
  previewImage: { width: '100%', height: 200, borderRadius: 8 },
  input: {
    borderWidth: 1,
    borderColor: '#DDD',
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    color: '#111',
    backgroundColor: '#FAFAFA',
  },
  contactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: '#F0F0F0',
  },
  contactName: { fontSize: 13, fontWeight: '700', color: '#111' },
  contactMeta: { fontSize: 11, color: '#666' },
});
