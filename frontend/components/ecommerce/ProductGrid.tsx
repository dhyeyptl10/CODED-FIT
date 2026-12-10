'use client';

import React from 'react';
import { Product } from '@coded-fit/shared';
import { ProductCard } from './ProductCard';

interface Props {
  products: Product[];
  columns?: 2 | 3 | 4;
}

export const ProductGrid: React.FC<Props> = ({ products, columns = 4 }) => {
  const colClasses = {
    2: 'grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6',
    3: 'grid-cols-2 lg:grid-cols-3 gap-x-2.5 sm:gap-x-5 gap-y-10 sm:gap-y-14',
    4: 'grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-x-2 sm:gap-x-2.5 gap-y-8 sm:gap-y-10'
  };

  if (!products || products.length === 0) {
    return (
      <div className="py-16 text-center text-gray-600 text-sm">
        Nothing matches these filters yet. Try clearing a filter or searching for something else.
      </div>
    );
  }

  return (
    <div className={`grid ${colClasses[columns]}`}>
      {products.map((product) => (
        <ProductCard key={product.id} product={product} />
      ))}
    </div>
  );
};
