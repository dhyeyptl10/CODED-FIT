import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { api } from './api';

/** Pick an image or video from the library and upload it to /api/admin/uploads. Returns the stored URL. */
export async function pickAndUpload(kind: 'image' | 'video'): Promise<string | null> {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) throw new Error('Allow photo library access to upload media.');
  const res = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: kind === 'image' ? ['images'] : ['videos'],
    quality: 0.9,
    allowsMultipleSelection: false,
  });
  if (res.canceled || !res.assets?.length) return null;
  const asset = res.assets[0];
  const mime = asset.mimeType || (kind === 'image' ? 'image/jpeg' : 'video/mp4');
  const name = asset.fileName || `upload.${mime.split('/')[1] || (kind === 'image' ? 'jpg' : 'mp4')}`;

  const form = new FormData();
  if (Platform.OS === 'web') {
    const blob = await (await fetch(asset.uri)).blob();
    form.append('file', new File([blob], name, { type: mime }));
  } else {
    form.append('file', { uri: asset.uri, name, type: mime } as any);
  }
  const out = await api.upload<{ url: string }>('/admin/uploads', form);
  return out.url;
}
