'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api, errorMessage, type MyAvatar } from '@/services/api';

const SOON_MS = 5000;
const LATER_MS = 20000;

export const underway = (o: { state: string }) => o.state === 'waiting' || o.state === 'working';

/** The customer's 3D body with its wardrobe, kept up to date while something is being made. */
export function useAvatar() {
  const [avatar, setAvatar] = useState<MyAvatar | null | undefined>(undefined);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    try {
      const { avatar: a } = await api.getAvatar();
      // What is worn, and the sliders, are this page's; only the progress comes from the server.
      setAvatar(old => (a && old ? { ...a, wearing: old.wearing, heightCm: old.heightCm, weightKg: old.weightKg } : a));
    } catch (e) {
      setAvatar(old => old ?? null);
      setError(errorMessage(e));
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  // Ask often for what somebody waits for, now and then for the store's pieces that are made ready on the side.
  const soon = !!avatar && (underway(avatar) || avatar.pieces.some(p => underway(p) && !p.later));
  const later = !!avatar && (avatar.state === 'offline' || avatar.pieces.some(underway));
  const every = soon ? SOON_MS : later ? LATER_MS : 0;
  useEffect(() => {
    if (!every) return;
    const t = setInterval(() => { if (!document.hidden) load(); }, every);
    return () => clearInterval(t);
  }, [every, load]);

  const run = async (what: string, job: () => Promise<{ avatar?: MyAvatar | null } | void>) => {
    setBusy(what);
    setError('');
    try {
      const r = await job();
      if (r && r.avatar !== undefined) setAvatar(r.avatar);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy('');
    }
  };

  const saver = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Height, weight or clothes: shown at once, saved a moment later. */
  const change = (patch: Partial<Pick<MyAvatar, 'heightCm' | 'weightKg' | 'wearing' | 'cut'>>) => {
    setAvatar(old => {
      if (!old) return old;
      const next = { ...old, ...patch };
      // Another cut takes off what was worn: it was chosen for the other one.
      if (patch.cut && patch.cut !== old.cut) next.wearing = { top: '', bottom: '', shoes: '', cap: '' };
      if (saver.current) clearTimeout(saver.current);
      saver.current = setTimeout(() => {
        api.updateAvatar({ heightCm: next.heightCm, weightKg: next.weightKg, cut: next.cut, wearing: next.wearing }).catch(() => {});
      }, 700);
      return next;
    });
  };

  return { avatar, error, busy, run, change };
}

/** Private pictures (you, and pieces on your photo) as URLs, fetched with the sign-in. */
export function usePictures(names: string[]) {
  const [pictures, setPictures] = useState<Record<string, string>>({});
  const asked = useRef(new Set<string>());
  const urls = useRef<string[]>([]);
  useEffect(() => {
    const made = urls.current, seen = asked.current;
    return () => {
      made.forEach(u => URL.revokeObjectURL(u));
      made.length = 0;
      seen.clear();
    };
  }, []);
  const key = names.join(' ');
  useEffect(() => {
    for (const name of key.split(' ').filter(Boolean)) {
      if (asked.current.has(name)) continue;
      asked.current.add(name);
      api
        .avatarPicture(name)
        .then(u => {
          urls.current.push(u);
          setPictures(p => ({ ...p, [name]: u }));
        })
        .catch(() => asked.current.delete(name));
    }
  }, [key]);
  return pictures;
}
