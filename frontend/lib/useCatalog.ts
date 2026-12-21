'use client';
import { useCallback, useEffect, useState } from 'react';
import { api, type StoreProduct } from '@/services/api';

/** Loads products from the store. Pass filters such as { category: 'shirts' } or { customizable: 'true' }. */
export function useCatalog(params: Record<string, string | number> = {}) {
  const key = JSON.stringify(params);
  const [products, setProducts] = useState<StoreProduct[]>([]);
  const [error, setError] = useState('');
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt(n => n + 1), []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    api
      .getProducts(JSON.parse(key))
      .then(data => { if (active) { setProducts(data.products); setTotal(data.total); } })
      .catch(e => active && setError(e.message))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [key, attempt]);

  return { products, total, error, loading, retry };
}
