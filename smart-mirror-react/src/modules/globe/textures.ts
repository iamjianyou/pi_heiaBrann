// The globe's images: loaded once and kept between visits, this month's land
// map, the detail atlases round the two homes, and half-size copies.
import dayUrl from "../../assets/earth/day.jpg";

// Textures: NASA Blue Marble with its clouds taken out (land, ocean and ice)
// and Black Marble 2016 (city lights), both public domain, both 2048x1024
// equirectangular — a power-of-two width so WebGL 1 can wrap them round the
// date line. The clouds come separately and live (lib/liveClouds); the
// bundled clouds.jpg is one day's map, the stand-in until today's arrives.

// The globe is taken down and put up again every few minutes, so the images
// are kept between visits rather than fetched and decoded each time.
const imageCache = new Map<string, Promise<HTMLImageElement>>();
export function loadImage(src: string): Promise<HTMLImageElement> {
  let cached = imageCache.get(src);
  if (!cached) {
    cached = new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error(`failed to load ${src}`));
      img.src = src;
    });
    cached.catch(() => imageCache.delete(src));
    imageCache.set(src, cached);
  }
  return cached;
}

// Sharp land round the two homes, for the zoom of the `focus` list. The
// world map is 4096 wide, about 10 km a pixel: past a zoom of 2 or so it is
// being stretched, and at 5 it is soft. These boxes come from the same NASA
// Blue Marble Next Generation at its full 500 m (public domain; credit "NASA
// Earth Observatory"), packed in one 4096x4096 atlas, detail-homes.jpg —
// Norway on the top half, China below — so they cost one texture unit.
// Sharp to a zoom of about 9 at Bergen and 12 round Wenzhou on the Pi.
//
// The month is August 2004 for both: no snow but the glaciers, so the homes
// are green when the globe leans in, whatever the season on the world map.
//
// By night the boxes come from Black Marble 2016 at 500 m, side by side in a
// 4096x2048 atlas, detail-homes-night.jpg — without it the towns were soft
// blobs, the world's lights map being as coarse as its land.
//
// And the ground's shape, for the mountains in 3D: terrain-homes.png, 2048
// square on the day atlas's layout, so it is read at the same coordinate —
// the slope east and north and the height, 1-2 km a pixel. Cut from the
// Terrain Tiles on AWS Open Data (Mapzen's terrarium, zoom 7; built from
// SRTM, GMTED, ETOPO1 and EU-DEM — see tilezen/joerd's attribution.md).
//
// Each box: `box` its extent (west, south, east, north, degrees) and `rect`
// where it sits in its atlas (u from, u to, v from, v to; v down from the
// top). They are fixed in the images — to cover somewhere else, cut new
// atlases from the 500 m tiles and change them here. (The same images and
// boxes as the Wenzhou mirror's.)
export const INSETS = {
  day: {
    // Norway, the North Sea and the British Isles: 20°W–44°E, 48–72°N.
    a: { box: [-20, 48, 44, 72], rect: [0, 1, 0, 0.5] },
    // The China coast from Guangxi to Kyushu, with Taiwan and Korea:
    // 98–142°E, 16–39°N.
    b: { box: [98, 16, 142, 39], rect: [0, 1, 0.5, 1] },
  },
  night: {
    a: { box: [-20, 48, 44, 72], rect: [0, 2560 / 4096, 0, 1] },
    b: { box: [104, 14, 134, 40], rect: [2560 / 4096, 1, 0, 1] },
  },
};

// The land as it looks each month of the year — NASA's Blue Marble Next
// Generation, cloud-free, 4096x2048, with the Arctic sea ice of the older
// map laid over the pole. Snow comes down over Norway in the autumn and
// goes in the spring. Only the current month is ever loaded.
const MONTH_MAPS = import.meta.glob<string>("../../assets/earth/months/*.jpg", {
  query: "?url",
  import: "default",
});
let monthInHand: string | null = null;
/** This month's map, or the single bundled one if it cannot be had. */
export function loadDayMap(month: number): Promise<HTMLImageElement> {
  const file = `/${String(month).padStart(2, "0")}.jpg`;
  const key = Object.keys(MONTH_MAPS).find((k) => k.endsWith(file));
  if (!key) return loadImage(dayUrl);
  return MONTH_MAPS[key]()
    .then((url) => {
      // Last month's map is of no further use: let it go.
      if (monthInHand && monthInHand !== url) imageCache.delete(monthInHand);
      monthInHand = url;
      return loadImage(url);
    })
    .catch(() => loadImage(dayUrl));
}

// A big map at half size, for a screen (or a GPU) that has no use for the
// full one. Kept per image, so the work is done once.
const halved = new WeakMap<HTMLImageElement, HTMLCanvasElement>();
export function halfSize(img: HTMLImageElement): HTMLCanvasElement {
  let canvas = halved.get(img);
  if (!canvas) {
    canvas = document.createElement("canvas");
    canvas.width = 2048;
    canvas.height = 1024;
    const ctx = canvas.getContext("2d")!;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    halved.set(img, canvas);
  }
  return canvas;
}
