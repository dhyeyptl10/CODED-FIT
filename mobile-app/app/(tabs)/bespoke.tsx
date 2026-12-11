/**
 * Customise — made-to-measure flow backed by the API.
 * Piece (customisable products) → Fabric (/fabrics) → Colour & fit →
 * Measurements (the account's body profile) → Review → add to bag.
 * The server prices the line (product price + fabric surcharge + monogram);
 * the figure shown here is an estimate from the same inputs.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { AppHeader } from '../../components/AppHeader';
import { Button, Chip, Field, T, Tap } from '../../components/ui/primitives';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { COLORS, TYPE } from '../../constants/theme';
import { api, errorMessage, mediaUrl } from '../../lib/api';
import { inr } from '../../lib/format';
import { GUTTER, MAX_WIDTH } from '../../lib/layout';
import { useApi } from '../../lib/useApi';
import type { Fabric, FitProfile, Paged, Product } from '../../lib/types';
import { useSession } from '../../context/SessionContext';
import { useCart } from '../../context/CartContext';
import { useToast } from '../../context/ToastContext';

const STEPS = ['Piece', 'Fabric', 'Colour and fit', 'Measurements', 'Review'];
const FITS = [
  { id: 'slim', name: 'Slim', desc: 'Close through chest and waist' },
  { id: 'regular', name: 'Regular', desc: 'Balanced, true to size' },
  { id: 'relaxed', name: 'Relaxed', desc: 'Room to move, soft drape' },
  { id: 'oversized', name: 'Oversized', desc: 'Dropped shoulder, boxy' },
];
const MONOGRAM_PRICE = 299;
const MEASURES: { key: keyof FitProfile; label: string; unit: string; min: number; max: number }[] = [
  { key: 'heightCm', label: 'Height', unit: 'cm', min: 120, max: 230 },
  { key: 'weightKg', label: 'Weight', unit: 'kg', min: 35, max: 200 },
  { key: 'chestIn', label: 'Chest', unit: 'in', min: 25, max: 65 },
  { key: 'waistIn', label: 'Waist', unit: 'in', min: 20, max: 60 },
  { key: 'hipIn', label: 'Hips', unit: 'in', min: 25, max: 65 },
];

export default function CustomiseScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ productId?: string }>();
  const { user } = useSession();
  const { addCustom } = useCart();
  const toast = useToast();

  const products = useApi(() => api.get<Paged<Product>>('/products', { customizable: true, limit: 24 }), []);
  const fabrics = useApi(() => api.get<{ fabrics: Fabric[] }>('/fabrics'), []);

  const [step, setStep] = useState(0);
  const [productId, setProductId] = useState<string | null>(params.productId ?? null);
  const [fabricId, setFabricId] = useState<string | null>(null);
  const [color, setColor] = useState<string | null>(null);
  const [fit, setFit] = useState('regular');
  const [size, setSize] = useState<string | null>(null);
  const [monogram, setMonogram] = useState('');
  const [notes, setNotes] = useState('');
  const [measures, setMeasures] = useState<Record<string, string>>({});
  const [measureErrors, setMeasureErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const list = products.data?.items ?? [];
  const product = list.find(p => p._id === productId) ?? null;
  const fabricList = fabrics.data?.fabrics ?? [];
  const fabric = fabricList.find(f => f._id === fabricId) ?? null;

  // Default the first piece and fabric once data arrives.
  useEffect(() => {
    if (!productId && list.length) setProductId(list[0]._id);
  }, [list, productId]);
  useEffect(() => {
    const first = fabricList.find(f => f.inStock);
    if (!fabricId && first) setFabricId(first._id);
  }, [fabricList, fabricId]);
  useEffect(() => {
    if (product) {
      setColor(c => (c && product.colors.some(x => x.name === c) ? c : product.colors[0]?.name ?? null));
      setSize(s => (s && product.sizes.includes(s) ? s : null));
    }
  }, [product]);

  // Prefill measurements from the saved body profile.
  useEffect(() => {
    if (!user) return;
    api
      .get<{ fitProfile: FitProfile | null }>('/fit-profile')
      .then(res => {
        const fp = res.fitProfile;
        if (!fp) return;
        const v: Record<string, string> = {};
        MEASURES.forEach(m => {
          const n = fp[m.key];
          if (n !== undefined && n !== null) v[m.key] = String(n);
        });
        setMeasures(prev => ({ ...v, ...prev }));
        if (fp.recommendedSize) setSize(s => s ?? fp.recommendedSize ?? null);
      })
      .catch(() => {});
  }, [user]);

  const estimate = useMemo(() => {
    if (!product) return 0;
    return product.price + (fabric?.priceAdd ?? 0) + (monogram.trim() ? MONOGRAM_PRICE : 0);
  }, [product, fabric, monogram]);

  const validateMeasures = () => {
    const e: Record<string, string> = {};
    MEASURES.forEach(m => {
      const n = Number(measures[m.key]);
      if (!measures[m.key]) e[m.key] = 'Required';
      else if (!Number.isFinite(n) || n < m.min || n > m.max) e[m.key] = `Between ${m.min} and ${m.max} ${m.unit}`;
    });
    setMeasureErrors(e);
    return Object.keys(e).length === 0;
  };

  const canNext =
    (step === 0 && !!product) ||
    (step === 1 && !!fabric) ||
    (step === 2 && !!color && !!size) ||
    step === 3;

  const next = async () => {
    if (step === 3) {
      if (!validateMeasures()) return;
      if (user) {
        // Keep the account's body profile in step with what was entered here.
        const body: Record<string, number> = {};
        MEASURES.forEach(m => (body[m.key] = Number(measures[m.key])));
        api.post('/fit-profile', body).catch(() => {});
      }
    }
    setStep(s => Math.min(STEPS.length - 1, s + 1));
  };

  const addToBag = async () => {
    if (!product || !fabric || !size) return;
    if (!user) {
      router.push({ pathname: '/login', params: { next: '/bespoke' } });
      return;
    }
    setBusy(true);
    try {
      const measurements: Record<string, number> = {};
      MEASURES.forEach(m => (measurements[m.key] = Number(measures[m.key])));
      await addCustom({
        productId: product._id,
        size,
        color: color ?? undefined,
        custom: {
          title: `Made to measure ${product.name}`,
          fabricId: fabric._id,
          fabricName: fabric.name,
          fit,
          monogram: monogram.trim() || undefined,
          notes: notes.trim() || undefined,
          measurements,
          previewImage: product.images[0],
        },
      });
      toast.show('Added to your bag', { action: { label: 'View bag', onPress: () => router.push('/cart') } });
    } catch (e) {
      toast.show(errorMessage(e), { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const saveDesign = async () => {
    if (!product || !fabric || !size) return;
    if (!user) {
      router.push({ pathname: '/login', params: { next: '/bespoke' } });
      return;
    }
    setBusy(true);
    try {
      const measurements: Record<string, number> = {};
      MEASURES.forEach(m => (measurements[m.key] = Number(measures[m.key])));
      await api.post('/outfits', {
        source: 'bespoke',
        productId: product._id,
        title: `Made to measure ${product.name}`,
        size,
        color: color ?? undefined,
        fabricId: fabric._id,
        fit,
        monogram: monogram.trim() || undefined,
        notes: notes.trim() || undefined,
        measurements,
      });
      toast.show('Design saved', { action: { label: 'My designs', onPress: () => router.push('/designs') } });
    } catch (e) {
      toast.show(errorMessage(e), { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const loading = products.loading || fabrics.loading;
  const loadError = products.error || fabrics.error;

  return (
    <SafeAreaView style={s.safe} edges={['top']}>
      <AppHeader />
      <ScrollView contentContainerStyle={s.scroll}>
        <View style={s.wrap}>
          <T variant="display" style={{ marginTop: 8 }}>Made to measure</T>
          <T variant="body" style={s.lead}>
            Choose a piece, a cloth and your fit. We cut it to your measurements.
          </T>

          <View style={s.progress}>
            {STEPS.map((label, i) => (
              <Tap key={label} haptic={false} onPress={() => i < step && setStep(i)} style={s.progressItem} accessibilityLabel={`Step ${i + 1}: ${label}`}>
                <View style={[s.bar, i <= step && s.barOn]} />
                <T variant="caption" style={[s.progressLabel, i === step && s.progressLabelOn]} numberOfLines={1}>
                  {label}
                </T>
              </Tap>
            ))}
          </View>

          {loading ? (
            <View style={{ gap: 12 }}>
              <Skeleton style={{ height: 96 }} />
              <Skeleton style={{ height: 96 }} />
              <Skeleton style={{ height: 96 }} />
            </View>
          ) : loadError ? (
            <ErrorState message={loadError} onRetry={() => { products.reload(); fabrics.reload(); }} />
          ) : list.length === 0 ? (
            <EmptyState icon="scissors" title="No pieces to customise yet" body="Check back soon, or browse the shop." action="Go to shop" onAction={() => router.push('/shop')} />
          ) : (
            <>
              {step === 0 && (
                <View style={{ gap: 10 }}>
                  {list.map(p => (
                    <OptionRow key={p._id} selected={p._id === productId} onPress={() => setProductId(p._id)}>
                      <Image source={{ uri: mediaUrl(p.images[0]) }} style={s.thumb} contentFit="cover" />
                      <View style={{ flex: 1 }}>
                        <T variant="bodyStrong">{p.name}</T>
                        <T variant="small" style={{ color: COLORS.textSecondary }} numberOfLines={2}>{p.description}</T>
                        <T variant="small" style={{ marginTop: 4 }}>From {inr(p.price)}</T>
                      </View>
                    </OptionRow>
                  ))}
                </View>
              )}

              {step === 1 && (
                <View style={{ gap: 10 }}>
                  {fabricList.map(f => (
                    <OptionRow key={f._id} selected={f._id === fabricId} disabled={!f.inStock} onPress={() => setFabricId(f._id)}>
                      <View style={[s.swatch, { backgroundColor: f.previewColor }]} />
                      <View style={{ flex: 1 }}>
                        <T variant="bodyStrong">{f.name}</T>
                        <T variant="small" style={{ color: COLORS.textSecondary }}>
                          {[f.composition, f.gsm, f.origin].filter(Boolean).join(', ')}
                        </T>
                        {!f.inStock && <T variant="small" style={{ color: COLORS.error }}>Out of stock</T>}
                      </View>
                      <T variant="small">{f.priceAdd ? `+${inr(f.priceAdd)}` : 'Included'}</T>
                    </OptionRow>
                  ))}
                </View>
              )}

              {step === 2 && product && (
                <View style={{ gap: 20 }}>
                  <View>
                    <T variant="label" style={s.groupLabel}>Colour</T>
                    <View style={s.chips}>
                      {product.colors.map(c => (
                        <Chip key={c.name} label={c.name} active={c.name === color} onPress={() => setColor(c.name)} />
                      ))}
                    </View>
                  </View>
                  <View>
                    <T variant="label" style={s.groupLabel}>Base size</T>
                    <T variant="small" style={s.hint}>We adjust the pattern from this size using your measurements.</T>
                    <View style={s.chips}>
                      {product.sizes.map(sz => (
                        <Chip key={sz} label={sz} active={sz === size} onPress={() => setSize(sz)} />
                      ))}
                    </View>
                  </View>
                  <View>
                    <T variant="label" style={s.groupLabel}>Fit</T>
                    <View style={{ gap: 8 }}>
                      {FITS.map(f => (
                        <OptionRow key={f.id} selected={f.id === fit} onPress={() => setFit(f.id)}>
                          <View style={{ flex: 1 }}>
                            <T variant="bodyStrong">{f.name}</T>
                            <T variant="small" style={{ color: COLORS.textSecondary }}>{f.desc}</T>
                          </View>
                        </OptionRow>
                      ))}
                    </View>
                  </View>
                </View>
              )}

              {step === 3 && (
                <View style={{ gap: 4 }}>
                  <T variant="small" style={[s.hint, { marginBottom: 8 }]}>
                    {user ? 'Saved to your body profile when you continue.' : 'Sign in to save these to your body profile.'}
                  </T>
                  {MEASURES.map(m => (
                    <Field
                      key={m.key}
                      label={`${m.label} (${m.unit})`}
                      keyboardType="decimal-pad"
                      value={measures[m.key] ?? ''}
                      onChangeText={t => setMeasures(v => ({ ...v, [m.key]: t.replace(/[^0-9.]/g, '') }))}
                      error={measureErrors[m.key]}
                    />
                  ))}
                  <Field label="Monogram (optional)" hint={`Up to 3 letters, adds ${inr(MONOGRAM_PRICE)}`} maxLength={3} autoCapitalize="characters" value={monogram} onChangeText={t => setMonogram(t.replace(/[^A-Za-z]/g, '').toUpperCase())} />
                  <Field label="Notes for the tailor (optional)" multiline maxLength={300} value={notes} onChangeText={setNotes} />
                </View>
              )}

              {step === 4 && product && fabric && (
                <View style={{ gap: 16 }}>
                  <Image source={{ uri: mediaUrl(product.images[0]) }} style={s.preview} contentFit="cover" />
                  <View style={s.spec}>
                    <Spec k="Piece" v={product.name} />
                    <Spec k="Fabric" v={fabric.name} />
                    <Spec k="Colour" v={color ?? '-'} />
                    <Spec k="Base size and fit" v={`${size}, ${FITS.find(f => f.id === fit)?.name}`} />
                    <Spec k="Chest, waist, hips" v={`${measures.chestIn}, ${measures.waistIn}, ${measures.hipIn} in`} />
                    {!!monogram.trim() && <Spec k="Monogram" v={monogram.trim()} />}
                  </View>
                  <T variant="small" style={s.hint}>
                    Made-to-measure pieces are cut after payment and ship in 7 to 10 days. They can't be returned for size.
                  </T>
                  <Button label={user ? `Add to bag, ${inr(estimate)}` : 'Sign in to add to bag'} loading={busy} onPress={addToBag} />
                  {user && <Button kind="secondary" label="Save design for later" disabled={busy} onPress={saveDesign} />}
                  {product.images[0] && (
                    <Button kind="secondary" label="Try it on with a photo" icon="camera" onPress={() => router.push({ pathname: '/tryon', params: { productId: product._id } })} />
                  )}
                </View>
              )}
            </>
          )}
        </View>
      </ScrollView>

      {!loading && !loadError && list.length > 0 && (
        <View style={s.bottom}>
          <View style={s.bottomInner}>
            {step > 0 ? (
              <Button kind="secondary" full={false} label="Back" onPress={() => setStep(x => x - 1)} style={{ minWidth: 96 }} />
            ) : (
              <View style={{ minWidth: 96 }} />
            )}
            <View style={{ flex: 1, alignItems: 'center' }}>
              <T variant="caption" style={{ color: COLORS.textSecondary }}>Estimate</T>
              <T variant="bodyStrong">{inr(estimate)}</T>
            </View>
            {step < STEPS.length - 1 ? (
              <Button full={false} label="Continue" disabled={!canNext} onPress={next} style={{ minWidth: 120 }} />
            ) : (
              <Button full={false} kind="secondary" label="View bag" onPress={() => router.push('/cart')} style={{ minWidth: 120 }} />
            )}
          </View>
        </View>
      )}
    </SafeAreaView>
  );
}

function OptionRow({
  selected,
  disabled,
  onPress,
  children,
}: {
  selected: boolean;
  disabled?: boolean;
  onPress: () => void;
  children: React.ReactNode;
}) {
  return (
    <Tap
      onPress={disabled ? undefined : onPress}
      disabled={disabled}
      accessibilityRole="radio"
      accessibilityState={{ selected, disabled: !!disabled }}
      style={[s.option, selected && s.optionOn, disabled && { opacity: 0.5 }]}
    >
      {children}
      <View style={[s.radio, selected && s.radioOn]} />
    </Tap>
  );
}

function Spec({ k, v }: { k: string; v: string }) {
  return (
    <View style={s.specRow}>
      <T variant="small" style={{ color: COLORS.textSecondary }}>{k}</T>
      <T variant="small" style={{ fontFamily: TYPE.bodyMedium, flexShrink: 1, textAlign: 'right' }}>{v}</T>
    </View>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { paddingBottom: 140 },
  wrap: { width: '100%', maxWidth: 760, alignSelf: 'center', paddingHorizontal: GUTTER },
  lead: { color: COLORS.textSecondary, marginTop: 8, marginBottom: 20 },
  progress: { flexDirection: 'row', gap: 6, marginBottom: 20 },
  progressItem: { flex: 1, gap: 6 },
  bar: { height: 3, backgroundColor: COLORS.border },
  barOn: { backgroundColor: COLORS.textPrimary },
  progressLabel: { color: COLORS.textLight },
  progressLabelOn: { color: COLORS.textPrimary },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: '#fff',
  },
  optionOn: { borderColor: COLORS.textPrimary },
  radio: { width: 18, height: 18, borderRadius: 9, borderWidth: 1.5, borderColor: COLORS.border },
  radioOn: { borderColor: COLORS.textPrimary, borderWidth: 6 },
  thumb: { width: 72, height: 88, backgroundColor: COLORS.bgSecondary },
  swatch: { width: 44, height: 44, borderWidth: 1, borderColor: COLORS.border },
  groupLabel: { marginBottom: 8 },
  hint: { color: COLORS.textSecondary, marginBottom: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  preview: { width: '100%', aspectRatio: 4 / 5, backgroundColor: COLORS.bgSecondary },
  spec: { borderTopWidth: 1, borderColor: COLORS.border },
  specRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderColor: COLORS.border },
  bottom: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: '#fff',
  },
  bottomInner: {
    width: '100%',
    maxWidth: MAX_WIDTH,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
  },
});
