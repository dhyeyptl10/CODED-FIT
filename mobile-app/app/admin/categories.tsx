import React, { useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { TopBar } from '../../components/AppHeader';
import { Sheet } from '../../components/ui/Sheet';
import { Button, Chip, Field, IconButton, Pill, T } from '../../components/ui/primitives';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { COLORS } from '../../constants/theme';
import { api, errorMessage } from '../../lib/api';
import { confirmAction } from '../../lib/confirm';
import { useApi } from '../../lib/useApi';
import { GUTTER } from '../../lib/layout';
import type { Category } from '../../lib/types';
import { useToast } from '../../context/ToastContext';

export default function AdminCategories() {
  const toast = useToast();
  const list = useApi(() => api.get<{ categories: Category[] }>('/admin/categories'), []);
  const [editing, setEditing] = useState<Partial<Category> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    if (!editing?.name || editing.name.trim().length < 2) return setError('Enter a name.');
    setBusy(true);
    setError(null);
    const body = { name: editing.name.trim(), description: editing.description ?? '', image: editing.image ?? '', sortOrder: Number(editing.sortOrder) || 0, isActive: editing.isActive ?? true };
    try {
      if (editing._id) await api.put(`/admin/categories/${editing._id}`, body);
      else await api.post('/admin/categories', body);
      toast.show('Category saved');
      setEditing(null);
      list.reload();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const remove = (c: Category) =>
    confirmAction('Delete category?', c.name, 'Delete', async () => {
      try {
        await api.del(`/admin/categories/${c._id}`);
        toast.show('Category deleted');
        list.reload();
      } catch (e) {
        toast.show(errorMessage(e), { tone: 'error' });
      }
    });

  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }}>
      <TopBar title="Categories" right={<IconButton icon="plus" label="Add category" onPress={() => setEditing({ isActive: true, sortOrder: 0 })} />} />
      {list.error && !list.data ? (
        <ErrorState message={list.error} onRetry={list.reload} />
      ) : !list.data ? (
        <View style={{ padding: GUTTER }}>
          <Skeleton style={{ height: 200 }} />
        </View>
      ) : (
        <FlatList
          data={list.data.categories}
          keyExtractor={c => c._id}
          contentContainerStyle={{ padding: GUTTER, maxWidth: 760, width: '100%', alignSelf: 'center' }}
          ListEmptyComponent={<EmptyState icon="folder" title="No categories" />}
          renderItem={({ item: c }) => (
            <View style={s.row}>
              <View style={{ flex: 1, gap: 3 }}>
                <T variant="bodyStrong">{c.name}</T>
                <T variant="small">
                  /{c.slug}, {c.productCount ?? 0} products, order {c.sortOrder ?? 0}
                </T>
              </View>
              {!c.isActive && <Pill label="Hidden" tone="caution" />}
              <Pressable onPress={() => setEditing(c)} hitSlop={8} accessibilityRole="button">
                <T variant="label" style={{ textDecorationLine: 'underline' }}>
                  Edit
                </T>
              </Pressable>
              <Pressable onPress={() => remove(c)} hitSlop={8} accessibilityRole="button">
                <T variant="label" style={{ textDecorationLine: 'underline', color: COLORS.error }}>
                  Delete
                </T>
              </Pressable>
            </View>
          )}
        />
      )}
      <Sheet visible={!!editing} onClose={() => setEditing(null)} title={editing?._id ? 'Edit category' : 'New category'} footer={<Button label="Save" onPress={save} loading={busy} />}>
        {editing && (
          <View style={{ gap: 14, paddingVertical: 14 }}>
            <Field label="Name" value={editing.name ?? ''} onChangeText={v => setEditing({ ...editing, name: v })} />
            <Field label="Description" value={editing.description ?? ''} onChangeText={v => setEditing({ ...editing, description: v })} multiline />
            <Field label="Image URL (optional)" value={editing.image ?? ''} onChangeText={v => setEditing({ ...editing, image: v })} autoCapitalize="none" />
            <Field label="Sort order" value={String(editing.sortOrder ?? 0)} onChangeText={v => setEditing({ ...editing, sortOrder: Number(v.replace(/\D/g, '')) || 0 })} keyboardType="number-pad" />
            <Chip label="Visible in the shop" active={editing.isActive ?? true} onPress={() => setEditing({ ...editing, isActive: !(editing.isActive ?? true) })} style={{ alignSelf: 'flex-start' }} />
            {error ? (
              <T variant="small" style={{ color: COLORS.error }}>
                {error}
              </T>
            ) : null}
          </View>
        )}
      </Sheet>
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: COLORS.border },
});
