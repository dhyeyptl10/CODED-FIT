'use client';
import { useEffect, useState, useCallback } from 'react';
import { Product } from '@coded-fit/shared';
import { api } from '@/services/api';

const FALLBACK_CATALOG: Product[] = [
  {
    id: 'cf-fallback-1',
    name: 'Aether Oversized Drop-Shoulder Tee',
    slug: 'aether-oversized-drop-shoulder-tee',
    category: 'T-Shirts',
    price: 1499,
    compareAtPrice: 2499,
    badge: 'BESTSELLER',
    fabric: '280 GSM Ahmedabad GOTS Organic Cotton',
    gender: 'men',
    type: 'ready-to-wear',
    dispatchTime: 'Ships in 24 Hours',
    description: 'Heavyweight 280 GSM luxury combed GOTS organic cotton with dropped shoulders and structured neckline.',
    images: ['https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?w=1000&q=80'],
    colors: [{ name: 'Washed Off-White', hex: '#F5F2E7' }, { name: 'Onyx Black', hex: '#18181B' }],
    sizes: ['S', 'M', 'L', 'XL', 'XXL'],
    inventory: { stock: 45, reserved: 5, available: 40, isLowStock: false },
    status: 'active',
  },
  {
    id: 'cf-fallback-2',
    name: 'Noir Heavyweight Boxy Hoodie',
    slug: 'noir-heavyweight-boxy-hoodie',
    category: 'Hoodies',
    price: 2699,
    compareAtPrice: 3699,
    badge: 'SIGNATURE',
    fabric: '450 GSM French Terry Fleece',
    gender: 'unisex',
    type: 'ready-to-wear',
    dispatchTime: 'Ships in 24 Hours',
    description: 'Double-lined hood, dropped shoulders, and 450 GSM brushed French terry.',
    images: ['https://images.unsplash.com/photo-1556821840-3a63f95609a7?w=1000&q=80'],
    colors: [{ name: 'Jet Black', hex: '#171717' }, { name: 'Heather Stone', hex: '#D6D2CA' }],
    sizes: ['S', 'M', 'L', 'XL'],
    inventory: { stock: 28, reserved: 2, available: 26, isLowStock: false },
    status: 'active',
  },
  {
    id: 'cf-fallback-3',
    name: 'Obsidian Moto Leather & Twill Jacket',
    slug: 'obsidian-moto-jacket',
    category: 'Jackets',
    price: 4499,
    compareAtPrice: 6299,
    badge: 'LIMITED DROP',
    fabric: '340 GSM Waxed Twill',
    gender: 'unisex',
    type: 'ready-to-wear',
    dispatchTime: 'Ships in 24 Hours',
    description: 'Structured boxy silhouette with matte gunmetal hardware and articulated sleeves.',
    images: ['https://images.unsplash.com/photo-1551028719-00167b16eac5?w=1000&q=80'],
    colors: [{ name: 'Obsidian', hex: '#171717' }],
    sizes: ['S', 'M', 'L', 'XL'],
    inventory: { stock: 16, reserved: 1, available: 15, isLowStock: false },
    status: 'active',
  },
  {
    id: 'cf-fallback-4',
    name: 'Crisp Tailored Poplin Overshirt',
    slug: 'crisp-tailored-poplin-overshirt',
    category: 'Shirts',
    price: 1999,
    compareAtPrice: 2899,
    badge: 'ATELIER',
    fabric: '100% Organic Cotton Poplin',
    gender: 'men',
    type: 'hybrid',
    dispatchTime: 'Ships in 24 Hours',
    description: 'Sharp architectural collar with concealed placket and breathable organic weave.',
    images: ['https://images.unsplash.com/photo-1596755094514-f87e34085b2c?w=1000&q=80'],
    colors: [{ name: 'Ivory White', hex: '#FFFFFF' }, { name: 'Midnight Navy', hex: '#17243D' }],
    sizes: ['S', 'M', 'L', 'XL', 'XXL'],
    inventory: { stock: 22, reserved: 2, available: 20, isLowStock: false },
    status: 'active',
  },
  {
    id: 'cf-fallback-5',
    name: 'Tactical Cargo Utility Trousers',
    slug: 'tactical-cargo-utility-trousers',
    category: 'Bottoms',
    price: 2899,
    compareAtPrice: 3999,
    badge: 'SIGNATURE',
    fabric: '320 GSM Ripstop Cotton Twill',
    gender: 'men',
    type: 'ready-to-wear',
    dispatchTime: 'Ships in 24 Hours',
    description: 'Multi-pocket technical cargo trousers with ergonomic tapered fit.',
    images: ['https://images.unsplash.com/photo-1624378439575-d8705ad7ae80?w=1000&q=80'],
    colors: [{ name: 'Charcoal Slate', hex: '#27272A' }],
    sizes: ['28', '30', '32', '34', '36'],
    inventory: { stock: 30, reserved: 4, available: 26, isLowStock: false },
    status: 'active',
  },
  {
    id: 'cf-fallback-6',
    name: 'Crimson Street Graphic Crew Tee',
    slug: 'crimson-street-graphic-crew-tee',
    category: 'T-Shirts',
    price: 1299,
    compareAtPrice: 1899,
    badge: 'NEW ARRIVAL',
    fabric: '260 GSM Combed Jersey',
    gender: 'unisex',
    type: 'hybrid',
    dispatchTime: 'Ships in 24 Hours',
    description: 'Vibrant heavyweight jersey cut with a relaxed drape for everyday street styling.',
    images: ['https://images.unsplash.com/photo-1576566588028-4147f3842f27?w=1000&q=80'],
    colors: [{ name: 'Signal Red', hex: '#E5192B' }, { name: 'Onyx Black', hex: '#171717' }],
    sizes: ['XS', 'S', 'M', 'L', 'XL'],
    inventory: { stock: 25, reserved: 0, available: 25, isLowStock: false },
    status: 'active',
  },
];

export function useCatalog() {
  const [products, setProducts] = useState<Product[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    api
      .getProducts()
      .then((data) => {
        if (!active) return;
        const list = (data.products || []).map((p) => ({ ...p, id: p._id || p.id }));
        setProducts(list.length > 0 ? list : FALLBACK_CATALOG);
      })
      .catch(() => {
        if (!active) return;
        setProducts(FALLBACK_CATALOG);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [attempt]);

  return { products, error, loading, retry };
}
