import { useWindowDimensions } from 'react-native';

export const MAX_WIDTH = 1180;
export const GUTTER = 16;
export const GAP = 12;

/** Responsive product grid: 2 columns on phones, 3 on tablets, 4 on desktop web. */
export function useGrid() {
  const { width } = useWindowDimensions();
  const content = Math.min(width, MAX_WIDTH);
  const columns = content >= 1000 ? 4 : content >= 680 ? 3 : 2;
  const cardWidth = Math.floor((content - GUTTER * 2 - GAP * (columns - 1)) / columns);
  return { width, content, columns, cardWidth, wide: content >= 680 };
}
