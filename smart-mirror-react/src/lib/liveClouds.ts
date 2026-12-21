/**
 * Today's clouds, for the globe.
 *
 * The day texture is cloud-free, and the cloud cover is laid over it from
 * clouds.matteason.co.uk — a whole-Earth cloud map stitched from the weather
 * satellites (EUMETSAT's geostationary ring), refreshed every few hours, as
 * an equirectangular greyscale (2048x1024, or 4096x2048 at "ultra" detail): white where there is cloud. So the
 * globe wears the weather of the moment rather than the clouds of one day in
 * 2004, and they have moved on from one visit to the next.
 *
 * Fetched through the Vite proxy (/clouds-live) like the news feeds, once per
 * two-hour bucket — the map's own refresh rate. Nothing here decides what the
 * globe shows when the fetch fails: the caller keeps the bundled map
 * (src/assets/earth/clouds.jpg) or the last one that arrived.
 */

/** The same map is published at several sizes; the globe asks for the one
 *  that matches the rest of its textures. */
const url = (big: boolean) =>
  `/clouds-live/images/${big ? "4096x2048" : "2048x1024"}/clouds.jpg`;
/** The map updates every ~2 h; the server says max-age 7200. */
export const LIVE_CLOUDS_MAX_AGE_MS = 2 * 60 * 60 * 1000;

let current: { image: HTMLImageElement; bucket: number; big: boolean } | null =
  null;
let inflight: Promise<HTMLImageElement> | null = null;

/** The latest map: fetched afresh once the two-hour bucket has moved on,
 *  otherwise the one already in hand. Rejects when it cannot be fetched. */
export function fetchLiveClouds(big = false): Promise<HTMLImageElement> {
  const bucket = Math.floor(Date.now() / LIVE_CLOUDS_MAX_AGE_MS);
  if (current && current.bucket === bucket && current.big === big) {
    return Promise.resolve(current.image);
  }
  if (inflight) return inflight;
  inflight = new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      current = { image: img, bucket, big };
      resolve(img);
    };
    img.onerror = () => reject(new Error("live cloud map failed to load"));
    // The bucket is the cache-buster: one fetch per two hours, and the
    // browser's copy serves any repeat inside the same bucket.
    img.src = `${url(big)}?t=${bucket}`;
  }).finally(() => {
    inflight = null;
  });
  return inflight;
}
