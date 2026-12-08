// Studio customizable catalog: six real-world silhouettes in three core colourways with real apparel photography.
const STUDIO_IMAGES = {
  'tshirt-black': 'https://images.unsplash.com/photo-1583743814966-8936f5b7be1a?w=1000&q=80',
  'tshirt-white': 'https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?w=1000&q=80',
  'tshirt-red': 'https://images.unsplash.com/photo-1576566588028-4147f3842f27?w=1000&q=80',
  'oversized-tee-black': 'https://images.unsplash.com/photo-1503341504253-dff4815485f1?w=1000&q=80',
  'oversized-tee-white': 'https://images.unsplash.com/photo-1622445275576-721325763afe?w=1000&q=80',
  'oversized-tee-red': 'https://images.unsplash.com/photo-1562157873-818bc0726f68?w=1000&q=80',
  'hoodie-black': 'https://images.unsplash.com/photo-1556821840-3a63f95609a7?w=1000&q=80',
  'hoodie-white': 'https://images.unsplash.com/photo-1578768079052-aa76e52ff62e?w=1000&q=80',
  'hoodie-red': 'https://images.unsplash.com/photo-1620799140408-edc6dcb6d633?w=1000&q=80',
  'shirt-black': 'https://images.unsplash.com/photo-1602810318383-e386cc2a3ccf?w=1000&q=80',
  'shirt-white': 'https://images.unsplash.com/photo-1596755094514-f87e34085b2c?w=1000&q=80',
  'shirt-red': 'https://images.unsplash.com/photo-1598033129183-c4f50c736f10?w=1000&q=80',
  'jacket-black': 'https://images.unsplash.com/photo-1551028719-00167b16eac5?w=1000&q=80',
  'jacket-white': 'https://images.unsplash.com/photo-1591047139829-d91aecb6caea?w=1000&q=80',
  'jacket-red': 'https://images.unsplash.com/photo-1544923246-77307dd654cb?w=1000&q=80',
  'pants-black': 'https://images.unsplash.com/photo-1624378439575-d8705ad7ae80?w=1000&q=80',
  'pants-white': 'https://images.unsplash.com/photo-1594633312681-425c7b97ccd1?w=1000&q=80',
  'pants-red': 'https://images.unsplash.com/photo-1542272604-787c3835535d?w=1000&q=80',
};

const categories = [
  ['tshirt', 'Everyday Print Tee', 'T-Shirts', 999, '240 GSM Combed Cotton Jersey'],
  ['oversized-tee', 'Oversized Studio Tee', 'T-Shirts', 1299, '280 GSM Heavyweight Jersey'],
  ['hoodie', 'Pullover Studio Hoodie', 'Hoodies', 2199, '450 GSM French Terry Fleece'],
  ['shirt', 'Everyday Studio Shirt', 'Shirts', 1799, '100% Organic Cotton Poplin'],
  ['jacket', 'Utility Studio Jacket', 'Jackets', 2499, '340 GSM Brushed Cotton Twill'],
  ['pants', 'Relaxed Studio Trousers', 'Bottoms', 1599, '320 GSM Ripstop Cotton Twill'],
];

const colors = [
  ['black', 'Black', '#171717'],
  ['white', 'White', '#ffffff'],
  ['red', 'Signal Red', '#e5192b'],
];

module.exports = categories.flatMap(([type, name, category, price, fabric]) =>
  colors.map(([id, colorName, hex]) => ({
    name: `${colorName} ${name}`,
    slug: `cf-studio-${type}-${id}`,
    description: `${name} in ${colorName.toLowerCase()}. Crafted in ${fabric} — ready for custom chest/back prints, monograms, and bespoke sizing.`,
    category,
    gender: 'unisex',
    price,
    fabric,
    images: [STUDIO_IMAGES[`${type}-${id}`]],
    colors: colors.map(([, cName, cHex]) => ({ name: cName, hex: cHex })),
    sizes: ['XS', 'S', 'M', 'L', 'XL', 'XXL'],
    inventory: { stock: 20, reserved: 0, available: 20 },
    type: 'hybrid',
    status: 'active',
    badge: 'STUDIO EDITION',
    dispatchTime: 'Made after order confirmation',
    studioType: type,
    illustrationColor: hex,
  }))
);
