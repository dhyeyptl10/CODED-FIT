/**
 * Editorial (non-product) imagery for the home screen. These are layout
 * assets, not catalogue data — product photos come from the API.
 * Each was checked by eye to show what it is used for. Unsplash licence.
 * Replace with CODED FIT's own shoot when it lands (see assets/REQUIRED.md).
 */
const u = (id: string, w = 1200) => `https://images.unsplash.com/${id}?w=${w}&q=80&auto=format&fit=crop`;

export const EDITORIAL = {
  // Man in a tan blazer seated on a stool against a neutral wall.
  hero: u('photo-1552374196-1ab2a1c593e8', 1400),
  // Man from behind in a white back-print tee — leads into tops.
  panelTops: u('photo-1564859228273-274232fdb516'),
  // Man in a sand fleece hoodie — leads into layers and outerwear.
  panelLayers: u('photo-1564557287817-3785e38ec1f5'),
};
