/**
 * How high the sun stands over a place right now, for the sun burst on each
 * side of the mirror (modules/weatherEffect/sunLook.ts). Worked out here from
 * the sun's place in the sky (lib/sky.ts, the globe's own sums), so it needs
 * no feed and is the same answer for Bergen and for Wenzhou whatever the
 * mirror's own clock zone.
 */
import { gmst, skyPositions } from "./sky";

const DEG = Math.PI / 180;

export interface SunHeight {
  /** The sun's height as a share of its highest today, at noon: 0 on the
   *  horizon (and under it), 1 at noon. Measured against today's noon and
   *  not against the zenith, so every day has a low sun at each end and a
   *  high one in the middle: in Bergen in December the real sun never
   *  climbs past 7°, which on a scale to 90° would stay a sunrise all day. */
  share: number;
  /** Before noon: the sun is climbing (a sunrise, not a sunset). */
  rising: boolean;
}

export function sunHeight(lat: number, lon: number, at = new Date()): SunHeight {
  const sun = skyPositions(at).find((b) => b.body === "sun")!;
  const phi = lat * DEG;
  // The hour angle: how far the sky has turned the sun past this place's
  // meridian, folded into -π..π, so it is negative before noon.
  const turned = gmst(at) + lon * DEG - sun.ra;
  const hour = Math.atan2(Math.sin(turned), Math.cos(turned));
  const height = Math.asin(
    Math.sin(phi) * Math.sin(sun.dec) + Math.cos(phi) * Math.cos(sun.dec) * Math.cos(hour),
  );
  // At noon the hour angle is 0, and the height comes to 90° less the gap
  // between the latitude and the sun's declination.
  const noon = Math.PI / 2 - Math.abs(phi - sun.dec);
  const share = noon > 0 ? Math.min(1, Math.max(0, height / noon)) : 0;
  return { share, rising: hour < 0 };
}
