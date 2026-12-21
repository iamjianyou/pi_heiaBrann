/** A perspective lens at n=1, opening into a cylindrical panorama. The
 *  inverse lives in skyColor() in shader.ts; both use the same camera. */
export const LABEL_HALF_FRACTION = 0.265; // space between the mirror's weather columns
const TAU = 2 * Math.PI;
/** The ordinary lens: its focal length as a fraction of the screen's
 *  height. globe/flightPath.ts flies out through the same lens, so the stars
 *  do not swell or shrink as the flight takes the sky over. */
export const SKY_FOCAL = 0.6;

export interface SkyLens {
  n: number;
  across: number;
  above: number;
  below: number;
  panorama: number;
  labelHalfWidth: number;
}

export interface PanoramaFrame {
  /** Right ascension of the left/right join, in radians. */
  seam: number;
  n: number;
}

/** Put the join in the widest gap among today's bodies. Fit their bearings
 *  between the side columns with as little horizontal distortion as possible. */
export function framePanorama(positions: readonly { ra: number }[]): PanoramaFrame {
  if (positions.length === 0) return { seam: 0, n: 8 };
  const sorted = positions.map(({ ra }) => ((ra % TAU) + TAU) % TAU).sort((a, b) => a - b);
  let gap = 0;
  let seam = 0;
  for (let i = 0; i < sorted.length; i++) {
    const start = sorted[i];
    const end = sorted[i + 1] ?? sorted[0] + TAU;
    if (end - start > gap) {
      gap = end - start;
      seam = (start + end) / 2;
    }
  }
  const halfField = Math.PI - gap / 2 + Math.PI / 30; // enough room for names
  let lo = 2.15;
  let hi = 8;
  for (let i = 0; i < 16; i++) {
    const n = (lo + hi) / 2;
    const clearAngle = n * Math.atan(2 * LABEL_HALF_FRACTION * Math.tan(Math.PI / n));
    if (clearAngle >= halfField) lo = n;
    else hi = n;
  }
  return { seam: seam % TAU, n: lo };
}

export function makeSkyLens(
  w: number, h: number, cy: number, wide: number, panorama: number, panoramaN = 8,
): SkyLens {
  const normalN = Math.min(3, Math.max(1, wide));
  const n = normalN + (panoramaN - normalN) * panorama;
  const focal = (h * SKY_FOCAL) / wide;
  const maxAngle = Math.min(n * 1.35, 2.45);
  const across = Math.max(focal, w / (2 * n * Math.tan(maxAngle / n)));
  // The two edges meet at ±180°, never beyond it. Use a larger n for the
  // target when n <= 2 (that lens cannot yet fit a full turn at any focal).
  const spanN = Math.max(2.15, n);
  const panoramaFocal = w / (2 * spanN * Math.tan(Math.PI / spanN));
  const mix = (a: number, b: number) => a + (b - a) * panorama;
  const vertical = (room: number) => {
    const minFocal = room / (n * Math.tan(Math.PI / (2 * n)));
    return Math.max(minFocal, mix(across, minFocal));
  };
  return {
    n,
    across: mix(across, panoramaFocal),
    above: vertical(cy),
    below: vertical(h - cy),
    panorama,
    labelHalfWidth: w * LABEL_HALF_FRACTION,
  };
}

/** CSS-pixel offsets from the centre, with y up. Null outside the lens. */
export function projectSky(lon: number, lat: number, lens: SkyLens) {
  const { n, across, above, below, panorama } = lens;
  const angle = lon / n;
  if (Math.abs(angle) >= Math.PI / 2) return null;
  const pitchScale = Math.cos(angle) * (1 - panorama) + panorama;
  return {
    x: n * across * Math.tan(angle),
    y: (n * (lat >= 0 ? above : below) * Math.tan(lat / n)) / pitchScale,
  };
}
