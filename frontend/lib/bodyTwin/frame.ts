/**
 * Where the 3D twin's camera stands so the figure(s) fit the stage: the whole height in the
 * middle 64% (clear of the legend on top and the control bar below), and the whole width.
 */

/** Share of the frame below the feet (the control bar, up to three rows on a phone). */
const BELOW_FEET = 0.24;
/** Most of the frame's height a figure may take (leaves 12% above the head for the legend). */
const FIGURE_SHARE = 0.64;
/** Most of the frame's width the figures may take. */
const WIDTH_SHARE = 0.9;

export function frameCamera({ stature, width, aspect, fovDeg }: { stature: number; width: number; aspect: number; fovDeg: number }): { distance: number; targetY: number } {
  const a = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
  const h = Math.max(stature / FIGURE_SHARE, width / WIDTH_SHARE / a);
  const distance = h / 2 / Math.tan((fovDeg * Math.PI) / 360);
  return { distance, targetY: h / 2 - BELOW_FEET * h };
}
