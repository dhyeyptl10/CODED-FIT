/**
 * Admin product editor — create or update a product, its media, colours,
 * sizes and per-variant stock. Server validates everything again.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { TopBar } from '../../../components/AppHeader';
import { Button, Chip, Divider, Field, T } from '../../../components/ui/primitives';
import { ErrorState, Skeleton } from '../../../components/ui/states';
import { COLORS, TYPE } from '../../../constants/theme';
import { api, errorMessage, mediaUrl } from '../../../lib/api';
import { confirmAction } from '../../../lib/confirm';
import { pickAndUpload } from '../../../lib/upload';
import { GUTTER } from '../../../lib/layout';
import type { Category, Product, ProductColor } from '../../../lib/types';
import { useToast } from '../../../context/ToastContext';

interface Form {
  name: string;
  description: string;
  category: string;
  gender: string;
  price: string;
  compareAtPrice: string;
  fabric: string;
  care: string;
  badge: string;
  status: 'active' | 'draft' | 'archived';
  featured: boolean;
  customizable: boolean;
  images: string[];
  videos: string[];
  colors: ProductColor[];
  sizes: string;
  stock: Record<string, string>; // key `${color}|${size}`
}

const EMPTY: Form = {
  name: '',
  description: '',
  category: '',
  gender: 'unisex',
  price: '',
  compareAtPrice: '',
  fabric: '',
  care: '',
  badge: '',
  status: 'draft',
  featured: false,
  customizable: false,
  images: [],
  videos: [],
  colors: [{ name: 'Black', hex: '#1C1C1C' }],
  sizes: 'S, M, L, XL',
  stock: {},
};

export default function AdminProductEditor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const isNew = id === 'new';
  const router = useRouter();
  const toast = useToast();
  const [form, setForm] = useState<Form>(EMPTY);
  const [cats, setCats] = useState<Category[]>([]);
  const [loading, setLoading] = useState(!isNew);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState<'image' | 'video' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [urlDraft, setUrlDraft] = useState('');
  const [colorDraft, setColorDraft] = useState({ name: '', hex: '' });

  useEffect(() => {
    api.get<{ categories: Category[] }>('/admin/categories').then(r => setCats(r.categories)).catch(() => {});
    if (isNew) return;
    api
      .get<{ product: Product }>(`/admin/products/${id}`)
      .then(({ product: p }) => {
        const stock: Record<string, string> = {};
        p.variants.forEach(v => (stock[`${v.color}|${v.size}`] = String(v.stock)));
        setForm({
          name: p.name,
          description: p.description,
          category: p.category?._id ?? '',
          gender: p.gender,
          price: String(p.price),
          compareAtPrice: p.compareAtPrice ? String(p.compareAtPrice) : '',
          fabric: p.fabric ?? '',
          care: p.care ?? '',
          badge: p.badge ?? '',
          status: p.status,
          featured: !!(p as any).featured,
          customizable: !!p.customizable,
          images: p.images,
          videos: p.videos ?? [],
          colors: p.colors,
          sizes: p.sizes.join(', '),
          stock,
        });
      })
      .catch(e => setLoadError(errorMessage(e)))
      .finally(() => setLoading(false));
  }, [id, isNew]);

  const sizes = useMemo(
    () =>
      form.sizes
        .split(',')
        .map(s => s.trim())
        .filter(Boolean),
    [form.sizes]
  );

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm(f => ({ ...f, [k]: v }));

  const upload = async (kind: 'image' | 'video') => {
    setUploading(kind);
    try {
      const url = await pickAndUpload(kind);
      if (url) set(kind === 'image' ? 'images' : 'videos', [...(kind === 'image' ? form.images : form.videos), url]);
    } catch (e) {
      toast.show(errorMessage(e), { tone: 'error' });
    } finally {
      setUploading(null);
    }
  };

  const save = async () => {
    setError(null);
    if (form.name.trim().length < 3) return setError('Name must be at least 3 characters.');
    if (!form.category) return setError('Choose a category.');
    if (!(Number(form.price) > 0)) return setError('Enter a price above zero.');
    if (!form.images.length) return setError('Add at least one product image.');
    if (!sizes.length || !form.colors.length) return setError('Add at least one size and one colour.');

    const variants = form.colors.flatMap(c =>
      sizes.map(size => ({ color: c.name, size, stock: Math.max(0, parseInt(form.stock[`${c.name}|${size}`] || '0', 10) || 0) }))
    );
    const body = {
      name: form.name.trim(),
      description: form.description.trim(),
      category: form.category,
      gender: form.gender,
      price: Number(form.price),
      compareAtPrice: form.compareAtPrice ? Number(form.compareAtPrice) : 0,
      fabric: form.fabric.trim(),
      care: form.care.trim(),
      badge: form.badge.trim(),
      status: form.status,
      featured: form.featured,
      customizable: form.customizable,
      images: form.images,
      videos: form.videos,
      colors: form.colors,
      sizes,
      variants,
    };
    setBusy(true);
    try {
      if (isNew) await api.post('/admin/products', body);
      else await api.put(`/admin/products/${id}`, body);
      toast.show(isNew ? 'Product created' : 'Product saved');
      router.back();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const remove = () =>
    confirmAction('Delete product?', 'Products with orders are archived instead, so order history stays intact.', 'Delete', async () => {
      try {
        const res = await api.del<{ message: string }>(`/admin/products/${id}`);
        toast.show(res.message || 'Product deleted');
        router.back();
      } catch (e) {
        toast.show(errorMessage(e), { tone: 'error' });
      }
    });

  if (loadError)
    return (
      <View style={{ flex: 1, backgroundColor: '#fff' }}>
        <TopBar title="Product" />
        <ErrorState message={loadError} />
      </View>
    );

  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }}>
      <TopBar title={isNew ? 'New product' : 'Edit product'} />
      {loading ? (
        <View style={{ padding: GUTTER }}>
          <Skeleton style={{ height: 300 }} />
        </View>
      ) : (
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
          <ScrollView contentContainerStyle={{ padding: GUTTER, gap: 16, paddingBottom: 60, maxWidth: 760, width: '100%', alignSelf: 'center' }} keyboardShouldPersistTaps="handled">
            <Field label="Name" value={form.name} onChangeText={v => set('name', v)} />
            <Field label="Description" value={form.description} onChangeText={v => set('description', v)} multiline />

            <T variant="label">Category</T>
            <View style={s.wrap}>
              {cats.map(c => (
                <Chip key={c._id} label={c.name} active={form.category === c._id} onPress={() => set('category', c._id)} />
              ))}
            </View>
            <T variant="label">For</T>
            <View style={s.wrap}>
              {['men', 'women', 'unisex', 'kids'].map(g => (
                <Chip key={g} label={g} active={form.gender === g} onPress={() => set('gender', g)} />
              ))}
            </View>

            <View style={{ flexDirection: 'row', gap: 12 }}>
              <View style={{ flex: 1 }}>
                <Field label="Price (₹)" value={form.price} onChangeText={v => set('price', v.replace(/[^\d.]/g, ''))} keyboardType="decimal-pad" />
              </View>
              <View style={{ flex: 1 }}>
                <Field label="Compare-at price (₹)" value={form.compareAtPrice} onChangeText={v => set('compareAtPrice', v.replace(/[^\d.]/g, ''))} keyboardType="decimal-pad" hint="Optional, shows a discount" />
              </View>
            </View>
            <Field label="Fabric" value={form.fabric} onChangeText={v => set('fabric', v)} />
            <Field label="Care" value={form.care} onChangeText={v => set('care', v)} />
            <Field label="Badge" value={form.badge} onChangeText={v => set('badge', v)} hint="Short label like New or Bestseller" maxLength={20} />

            <T variant="label">Status</T>
            <View style={s.wrap}>
              {(['active', 'draft', 'archived'] as const).map(st => (
                <Chip key={st} label={st} active={form.status === st} onPress={() => set('status', st)} />
              ))}
              <Chip label="Featured on home" active={form.featured} onPress={() => set('featured', !form.featured)} />
              <Chip label="Customisable" active={form.customizable} onPress={() => set('customizable', !form.customizable)} />
            </View>

            <Divider />
            <T variant="heading">Media</T>
            <View style={s.wrap}>
              {form.images.map((u, i) => (
                <MediaTile key={u + i} uri={u} onRemove={() => set('images', form.images.filter((_, j) => j !== i))} first={i === 0} />
              ))}
              {form.videos.map((u, i) => (
                <MediaTile key={u + i} uri={u} video onRemove={() => set('videos', form.videos.filter((_, j) => j !== i))} />
              ))}
            </View>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Button label="Upload image" icon="image" kind="secondary" style={{ flex: 1 }} loading={uploading === 'image'} onPress={() => upload('image')} />
              <Button label="Upload video" icon="film" kind="secondary" style={{ flex: 1 }} loading={uploading === 'video'} onPress={() => upload('video')} />
            </View>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
              <View style={{ flex: 1 }}>
                <Field label="Or add by URL (https)" value={urlDraft} onChangeText={setUrlDraft} autoCapitalize="none" placeholder="https://…" />
              </View>
              <Button
                label="Add"
                kind="secondary"
                full={false}
                onPress={() => {
                  const u = urlDraft.trim();
                  if (!/^https:\/\/\S+$/.test(u)) return toast.show('Enter a full https:// URL', { tone: 'error' });
                  if (/\.(mp4|webm|mov)(\?|$)/i.test(u)) set('videos', [...form.videos, u]);
                  else set('images', [...form.images, u]);
                  setUrlDraft('');
                }}
              />
            </View>
            <T variant="caption">The first image is the cover. Only use photos and videos of this exact product.</T>

            <Divider />
            <T variant="heading">Colours & sizes</T>
            <View style={s.wrap}>
              {form.colors.map(c => (
                <Pressable key={c.name} onPress={() => set('colors', form.colors.filter(x => x.name !== c.name))} style={s.colorTag} accessibilityLabel={`Remove colour ${c.name}`}>
                  <View style={{ width: 14, height: 14, backgroundColor: c.hex, borderWidth: StyleSheet.hairlineWidth }} />
                  <T variant="label">{c.name}</T>
                  <Feather name="x" size={13} color={COLORS.textMuted} />
                </Pressable>
              ))}
            </View>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
              <View style={{ flex: 2 }}>
                <Field label="Colour name" value={colorDraft.name} onChangeText={v => setColorDraft(d => ({ ...d, name: v }))} />
              </View>
              <View style={{ flex: 1 }}>
                <Field label="Hex" value={colorDraft.hex} onChangeText={v => setColorDraft(d => ({ ...d, hex: v }))} autoCapitalize="none" placeholder="#1C1C1C" />
              </View>
              <Button
                label="Add"
                kind="secondary"
                full={false}
                onPress={() => {
                  if (!colorDraft.name.trim() || !/^#[0-9a-f]{6}$/i.test(colorDraft.hex.trim())) return toast.show('Enter a name and a hex like #1C1C1C', { tone: 'error' });
                  if (form.colors.some(c => c.name === colorDraft.name.trim())) return;
                  set('colors', [...form.colors, { name: colorDraft.name.trim(), hex: colorDraft.hex.trim() }]);
                  setColorDraft({ name: '', hex: '' });
                }}
              />
            </View>
            <Field label="Sizes (comma separated)" value={form.sizes} onChangeText={v => set('sizes', v)} autoCapitalize="characters" />

            <T variant="heading">Stock per variant</T>
            {form.colors.map(c => (
              <View key={c.name} style={{ gap: 8 }}>
                <T variant="label">{c.name}</T>
                <View style={s.wrap}>
                  {sizes.map(sz => {
                    const key = `${c.name}|${sz}`;
                    return (
                      <View key={key} style={s.stockCell}>
                        <T variant="caption">{sz}</T>
                        <TextInput
                          value={form.stock[key] ?? ''}
                          onChangeText={v => set('stock', { ...form.stock, [key]: v.replace(/\D/g, '') })}
                          keyboardType="number-pad"
                          placeholder="0"
                          placeholderTextColor={COLORS.textLight}
                          style={s.stockInput}
                          accessibilityLabel={`Stock for ${c.name} ${sz}`}
                        />
                      </View>
                    );
                  })}
                </View>
              </View>
            ))}

            {error ? (
              <View style={{ padding: 12, backgroundColor: COLORS.errorLight }}>
                <T variant="small" style={{ color: COLORS.error }}>
                  {error}
                </T>
              </View>
            ) : null}
            <Button label={isNew ? 'Create product' : 'Save product'} onPress={save} loading={busy} />
            {!isNew && <Button label="Delete product" kind="ghost" onPress={remove} />}
          </ScrollView>
        </KeyboardAvoidingView>
      )}
    </View>
  );
}

function MediaTile({ uri, video, first, onRemove }: { uri: string; video?: boolean; first?: boolean; onRemove: () => void }) {
  return (
    <View style={s.tile}>
      {video ? (
        <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.panelDeep }]}>
          <Feather name="film" size={20} color={COLORS.textPrimary} />
        </View>
      ) : (
        <Image source={mediaUrl(uri)} style={StyleSheet.absoluteFill} contentFit="cover" />
      )}
      {first && (
        <View style={s.cover}>
          <T variant="caption" style={{ color: '#fff' }}>
            Cover
          </T>
        </View>
      )}
      <Pressable onPress={onRemove} style={s.remove} accessibilityLabel="Remove media" hitSlop={6}>
        <Feather name="x" size={12} color="#fff" />
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: { width: 80, height: 100, backgroundColor: COLORS.panel, overflow: 'hidden' },
  cover: { position: 'absolute', left: 0, bottom: 0, right: 0, backgroundColor: 'rgba(28,28,28,0.75)', paddingVertical: 2, alignItems: 'center' },
  remove: { position: 'absolute', top: 4, right: 4, width: 20, height: 20, backgroundColor: COLORS.textPrimary, alignItems: 'center', justifyContent: 'center' },
  colorTag: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 8, borderWidth: 1, borderColor: COLORS.border },
  stockCell: { width: 64, gap: 4 },
  stockInput: { borderWidth: 1, borderColor: COLORS.border, paddingHorizontal: 8, paddingVertical: 8, fontFamily: TYPE.body, fontSize: 14, color: COLORS.textPrimary, textAlign: 'center' },
});
