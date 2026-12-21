// The globe's GLSL: the vertex pass and the one full-screen fragment pass
// that draws the stars, the halo and the lit Earth.

export const VERTEX = `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

// One full-screen pass: stars and the atmosphere's halo outside the disc,
// the lit Earth inside it. The sphere is traced per pixel, so the globe is
// crisp at any size with no geometry at all.
const FRAGMENT_BODY = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 uCenter;      // px, GL coordinates (y up)
uniform float uRadius;     // px
uniform vec3 uEast, uNorth, uFwd; // camera basis in Earth-fixed axes
uniform vec3 uSkyEast, uSkyNorth, uSkyFwd; // level sky camera, in J2000 axes
uniform vec3 uSun;         // unit vector to the sun, Earth-fixed
uniform vec3 uSkyFocal;    // px: across, above and below (skyLens.ts)
uniform float uDpr;        // device pixels per CSS pixel
uniform float uSkyN;       // the sky's lens: 1 = ordinary, 3 = wide
uniform float uFullSky;    // moves the sky lens from perspective to cylindrical
uniform float uSkyGain;    // 1 = the stars in full; 0 once the flight has left them behind
#ifdef STAR_MAP
uniform sampler2D uStarMap;
uniform bool uStarMapOn;
#endif
uniform sampler2D uDay, uNight;
uniform sampler2D uCloudA, uCloudB; // cloud cover: the map on show, the next
uniform sampler2D uRelief; // terrain as a tangent-space normal map
uniform sampler2D uWater;  // white where there is sea or lake
uniform float uCloudMix;   // 0 = A, 1 = B; a fresh map fades in over the old
uniform float uTime;       // seconds, for the city lights' breathing
uniform float uShimmer;    // 1 lets the lights breathe, 0 holds them still
uniform vec3 uMoonDir;     // unit vector to the Moon, Earth-fixed
uniform float uMoonK;      // its light on the land: full-moon level x phase
uniform float uDayBias;    // mip bias for the day map (sharpens the big one)
uniform float uReliefK;    // how strongly the terrain catches the light
uniform float uGlint;      // 1 = the sun glints off the sea
uniform float uShadow;     // 1 = clouds cast shadows and take depth

uniform float uCloudCut;   // cloud thinner than this is not drawn at all
uniform float uCloudAmt;   // how opaque what is left is

uniform sampler2D uInset;  // the detail atlas: sharp land round the homes
uniform sampler2D uInsetNight; // the same two boxes' city lights, as sharp
uniform float uInsetK;     // 0 = world map only, 1 = the atlas in full
// Each atlas's two boxes (see INSETS): the extent in degrees (west, south,
// east, north), and where the box sits in the atlas (u0, u1, v0, v1).
uniform vec4 uInsetBoxA, uInsetBoxB, uInsetRectA, uInsetRectB; // day
uniform vec4 uNightBoxA, uNightBoxB, uNightRectA, uNightRectB; // night
// The homes' terrain, on the day atlas's layout: the slope east and north
// (rg, as sign * sqrt, 0.5 = flat) and the height (b, as sqrt of h / 6000 m).
// No mipmaps, so it can be read inside a branch.
uniform sampler2D uTerrain;
uniform float uTerrainK;   // 0 = not used, 1 = in full (eased in with the zoom)
uniform float uTerrainX;   // how many times the mountains are drawn taller
uniform float uZoom;       // how much bigger than its own size the Earth is drawn

// Where this point falls in one box of a detail atlas: the atlas coordinate
// (xy), and the weight (z) — 1 well inside the box, fading to 0 over the
// outer twentieth so no edge shows, 0 outside. No branch: the atlases have
// mipmaps, and a texture read inside an if would lose its derivatives.
vec3 insetAt(vec4 box, vec4 rect, float latD, float lonD) {
  vec2 q = clamp(vec2(
    (lonD - box.x) / (box.z - box.x),
    (box.w - latD) / (box.w - box.y)
  ), -1.0, 2.0);
  vec2 e = smoothstep(0.0, 0.05, q) * smoothstep(0.0, 0.05, 1.0 - q);
  vec2 c = clamp(q, 0.0, 1.0);
  return vec3(mix(rect.x, rect.y, c.x), mix(rect.z, rect.w, c.y), e.x * e.y);
}

// How much cloud to draw for a reading of the map: the thin haze and broken
// cover drop out first, the solid weather systems stay.
float cover(float c) {
  return smoothstep(uCloudCut, 1.0, c) * uCloudAmt;
}

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}

vec3 starsAt(vec3 d, float focal, float n, float th) {
  float slat = asin(clamp(d.z, -1.0, 1.0));
  float ra = atan(d.y, d.x);
#ifdef STAR_MAP
  if (uStarMapOn) {
    // NASA's celestial map has 0h in the middle and increasing RA to the
    // left. V = 0 is the north pole because the upload is not flipped.
    vec2 uv = vec2(0.5 - ra / 6.28318531, 0.5 - slat / 3.14159265);
    // Keep the black of space black and expose the Milky Way's dust lanes.
    return clamp((texture2D(uStarMap, uv).rgb - 0.035) * 1.12, 0.0, 1.0);
  }
#endif
  // For WebGL devices without a spare sampler, or if the map cannot load.
  vec2 g = vec2(ra, slat) * (240.0 / 3.14159265);
  vec2 c = floor(g);
  vec3 space = vec3(0.0);
  if (hash(c) > 0.88) {  // sparse: the field is ~110° wide
    vec2 at = c + 0.2 + 0.6 * vec2(hash(c + 1.3), hash(c + 2.7));
    vec2 off = g - at;
    off.x *= cos(slat);
    // The lens magnifies toward the edge; the star is sized to match.
    float cs = cos(th / n);
    float mag = 1.0 + (n - 1.0) * (1.0 / (cs * cs) - 1.0);
    float px = length(off) * (3.14159265 / 240.0) * focal * mag / uDpr;
    space = vec3(0.3 + 0.7 * hash(c + 5.1)) * exp(-px * px / 0.9);
  }

  return space;
}

vec3 skyColor() {
  // Inverse of projectSky() in skyLens.ts. The widest setting shows one
  // complete turn across the screen, with no repeated slices at the edges.
  // One ray per pixel throughout the zoom, so there is no second sky or rim.
  vec2 q = gl_FragCoord.xy - uCenter;
  if (uSkyN == 1.0) {
    vec2 p = q / uSkyFocal.x;
    vec3 ray = p.x * uSkyEast + p.y * uSkyNorth - uSkyFwd;
    return starsAt(normalize(ray), uSkyFocal.x, 1.0, 0.0);
  }
  float yaw = atan(q.x / (uSkyN * uSkyFocal.x));
  float lon = uSkyN * yaw;
  float pitchScale = mix(cos(yaw), 1.0, uFullSky);
  float focalY = q.y >= 0.0 ? uSkyFocal.y : uSkyFocal.z;
  float lat = uSkyN * atan(q.y * pitchScale / (uSkyN * focalY));
  vec3 dir = cos(lat) * (sin(lon) * uSkyEast - cos(lon) * uSkyFwd) + sin(lat) * uSkyNorth;
  return starsAt(dir, uSkyFocal.x, uSkyN, abs(lon));
}

void main() {
  vec2 p = (gl_FragCoord.xy - uCenter) / uRadius;
  float r2 = dot(p, p);
  float r = sqrt(r2);
  // The surface occludes the sky, including on the night side. Leave only
  // a narrow antialias strip at the limb where both contribute.
  float edge = 1.0 - smoothstep(1.0 - 1.5 / uRadius, 1.0, r);
  vec3 space = vec3(0.0);
  if (edge < 1.0) space = skyColor() * uSkyGain;
  // The bright blue line is the air seen edge-on; a much fainter outer
  // falloff gives it depth without lighting up the whole sky.
  if (edge < 1.0 && r < 1.4) {
    vec3 L = normalize(p.x * uEast + p.y * uNorth); // the limb under this ray
    float sL = dot(L, uSun);
    float up = max(r - 1.0, 0.0);
    float glow = exp(-up * 95.0) * 0.72 + exp(-up * 24.0) * 0.19
      + exp(-up * 12.0) * 0.035;
    float sunlit = 0.035 + 0.965 * smoothstep(-0.25, 0.3, sL);
    float sunset = sL / 0.18;
    vec3 limbAir = mix(
      vec3(0.3, 0.58, 1.0),
      vec3(1.0, 0.5, 0.24),
      exp(-sunset * sunset) * 0.7
    );
    space += limbAir * glow * sunlit;
  }
  if (r2 >= 1.0) { gl_FragColor = vec4(space, 1.0); return; }

  float z = sqrt(1.0 - r2);
  vec3 P = normalize(p.x * uEast + p.y * uNorth + z * uFwd);
  float lat = asin(clamp(P.z, -1.0, 1.0));
  float lon = atan(P.y, P.x);
  vec2 uv = vec2(lon / 6.28318531 + 0.5, 0.5 - lat / 3.14159265);
#ifdef SEAMFIX
  // With mipmaps the jump from 1 to 0 at the date line would pick the
  // smallest level there and draw a hairline. The same coordinate cut on the
  // far meridian has no jump there, so it takes over for those few pixels.
  if (fwidth(uv.x) > 0.5) uv.x = fract(uv.x + 0.5) - 0.5;
#endif

  vec3 day = texture2D(uDay, uv, uDayBias).rgb;
  // Zoomed in on a home, the world map is stretched far past its own
  // detail; inside the atlas boxes the 500 m map takes over instead, eased
  // in with the zoom (uInsetK).
  float latD = lat * 57.2957795;
  float lonD = lon * 57.2957795;
  vec3 insA = insetAt(uInsetBoxA, uInsetRectA, latD, lonD);
  vec3 insB = insetAt(uInsetBoxB, uInsetRectB, latD, lonD);
  // The two boxes are half a world apart, so a point is in one of them at
  // most: one read of the atlas, at that box's coordinate. Where the choice
  // flips, both weights are 0, so the jump there never shows.
  bool inA = insA.z > 0.0;
  vec2 dayAt = inA ? insA.xy : insB.xy;
  float inset = (insA.z + insB.z) * uInsetK;
  vec3 dayIn = texture2D(uInset, dayAt, uDayBias).rgb;
  day = mix(day, dayIn, inset);
  // And by night the city lights: the world's lights map is as coarse as
  // its land, so towns were soft blobs; here they are points again.
  vec3 ngtA = insetAt(uNightBoxA, uNightRectA, latD, lonD);
  vec3 ngtB = insetAt(uNightBoxB, uNightRectB, latD, lonD);
  vec2 ngtAt = ngtA.z > 0.0 ? ngtA.xy : ngtB.xy;
  float insetN = (ngtA.z + ngtB.z) * uInsetK;
  vec3 night = mix(
    texture2D(uNight, uv).rgb, texture2D(uInsetNight, ngtAt).rgb, insetN);
  // And the glow the air lays round a city: the same lights read blurred,
  // a few mip levels down — about the same reach on the world's map (2048)
  // and the homes' 500 m one.
  float haloRaw = mix(texture2D(uNight, uv, 2.0).r,
    texture2D(uInsetNight, ngtAt, 3.0).r, insetN);
  float cloud = cover(
    mix(texture2D(uCloudA, uv).r, texture2D(uCloudB, uv).r, uCloudMix));
  float water = texture2D(uWater, uv).r;
  float s = dot(P, uSun);

  // The ground's own compass at this point, and the sun's direction along
  // the ground — which way the shadows fall, and how long.
  vec2 e2 = vec2(-P.y, P.x);
  vec3 E = vec3(e2 / max(length(e2), 0.0001), 0.0);
  vec3 N = cross(P, E);
  vec2 sunG = vec2(dot(uSun, E), dot(uSun, N));

  // Terrain: slopes facing the sun brighten and those facing away darken, so
  // the mountains stand up — most of all near the terminator, where the sun
  // is low. Land only; the sea is flat.
  vec2 slope = texture2D(uRelief, uv).rg * 2.0 - 1.0;
  slope.y = -slope.y; // the map's green channel points south
  // The relief map is 2048 wide: zoomed in it would lay soft blotches of
  // light and shade over the sharp atlas, which has the mountains shaded in
  // already — so it mostly stands back there.
  float relief = clamp(
    1.0 + dot(slope, sunG) * 2.2 * uReliefK * (1.0 - water)
      * (1.0 - 0.7 * inset), 0.35, 1.7);

  // Round the homes, zoomed in, their own terrain takes over: 1-2 km a
  // pixel, the mountains drawn uTerrainX times taller, lit by the real sun.
  // The slopes facing it brighten and those facing away go into shade, and
  // when the sun is low the peaks throw shadows across the valleys and
  // fjords. Morning light comes from the east, evening from the west, and a
  // winter's day in Bergen is long shadows from start to end. The sun's
  // height is held between 7 and 37 degrees for the shading (not the
  // shadows), so the land still stands up at noon, and does not burn out
  // as the sun goes down.
  float tw = (insA.z + insB.z) * uTerrainK;
  if (tw > 0.0) {
    vec3 t = texture2D(uTerrain, dayAt).rgb;
    vec2 e = (t.rg * 255.0 - 128.0) / 127.0;
    vec2 sl = sign(e) * e * e * uTerrainX; // east, north: drawn taller
    vec3 n = normalize(vec3(-sl, 1.0));
    float flatSun = length(sunG);
    vec2 az = sunG / max(flatSun, 0.0001);
    float sinE = clamp(s, 0.12, 0.6);
    vec3 Lr = vec3(az * sqrt(1.0 - sinE * sinE), sinE);
    float terr = 0.28 + 0.72 * min(max(dot(n, Lr), 0.0) / sinE, 2.0);

    // The shadows: a walk from here toward the sun over the terrain map,
    // the ray climbing at the sun's real height against the land drawn
    // taller. Wherever the land rises above it, this spot is in shadow, and
    // the nearer the miss the softer the edge, as under the sun's real disc.
    // Only with the sun below about 30 degrees: higher, the shadows are short
    // and fall where the shading above has the slope dark already — and the
    // walk is the dearest part of the picture for the Pi, so it is spared
    // through the middle of a Wenzhou day. (Bergen's winter sun never gets
    // that high.) It fades out over a few degrees, so nothing pops.
    float tanE = s / max(flatSun, 0.0001);
    float sh = 1.0;
    if (s > 0.0 && tanE < 0.6) {
      vec4 tb = inA ? uInsetBoxA : uInsetBoxB;
      vec4 tr = inA ? uInsetRectA : uInsetRectB;
      vec2 perM = vec2( // atlas units per metre, east and north
        (tr.y - tr.x) / ((tb.z - tb.x) * 111320.0 * max(cos(lat), 0.05)),
        -(tr.w - tr.z) / ((tb.w - tb.y) * 110950.0));
      vec2 stepAt = az * perM;
      float h0 = t.b * t.b * 6000.0;
      float rise = tanE / uTerrainX;
      float reach = clamp(2500.0 / rise, 3000.0, 45000.0);
      float jit = hash(gl_FragCoord.xy) * 0.5;
      for (int i = 0; i < 8; i++) {
        float f = (float(i) + 0.5 + jit) / 8.5;
        float d = reach * f * f + 400.0;
        float hb = texture2D(uTerrain, dayAt + stepAt * d).b;
        float clear = h0 + d * rise - hb * hb * 6000.0;
        sh = min(sh, smoothstep(-1.0, 1.0, clear / (20.0 + d * 0.012)));
        if (sh < 0.02) break; // in full shadow: no need to look further
      }
      sh = mix(sh, 1.0, smoothstep(0.45, 0.6, tanE));
    }
    terr *= 0.45 + 0.55 * sh; // the sky still lights what is in shadow
    relief = mix(relief, terr, tw);
  }

  // Cloud depth: the same map read a little way toward the sun. Cloud there
  // means this spot is in its shadow; less cloud there than here means this
  // is the sunward edge of a bank, which catches the light.
  vec2 toSun = vec2(
    sunG.x / max(cos(lat), 0.2) / 6.28318531,
    -sunG.y / 3.14159265
  ) * 0.012;
  float cloudSun = cover(mix(
    texture2D(uCloudA, uv + toSun).r,
    texture2D(uCloudB, uv + toSun).r,
    uCloudMix
  ));
  float shadow = cloudSun * (1.0 - cloud * 0.7) * 0.5 * uShadow;
  float cloudLit = clamp(1.0 + (cloud - cloudSun) * 0.9 * uShadow, 0.6, 1.25);

  // The lights map is NASA's Black Marble: city light over land that is
  // itself faintly lit, violet-blue. Only the light is wanted — the land gets
  // its own moonlight below — so it is read as the warm excess over that
  // base, in the red channel. The faint end (countryside, which summed up
  // reads as a smear across India and China) goes down hard and the bright
  // end stays, so towns are points of light on dark land. The homes' 500 m
  // map has a darker base than the world's, so its cut is lower: at the
  // world's, its small towns went out.
  float base = mix(0.19, 0.08, insetN);
  float li = max(night.r - base, 0.0) / (1.0 - base);
  // Less gain on the sharp map: its cores are bright already, and at the
  // world's gain the Yangtze delta burned out to one white mass.
  li *= smoothstep(0.0, 0.35, li) * mix(1.6, 0.9, insetN);
  // Sodium orange where it is dim, warm white in the bright cores: a city
  // seen from orbit, standing in its soft amber haze.
  vec3 lightCol = mix(
    vec3(1.0, 0.5, 0.18), vec3(1.0, 0.86, 0.64), smoothstep(0.15, 1.0, li));
  float halo = max(haloRaw - base, 0.0) / (1.0 - base);
  vec3 cityLight =
    li * lightCol + vec3(1.0, 0.55, 0.25) * halo * mix(0.7, 0.35, insetN);

  // The city lights breathe (shimmer): a slow pulse per 4x4-texel patch of
  // the map, each patch on a phase of its own, a quarter either way. Held
  // still in the deep zoom: there a patch is a square half a degree across,
  // and its breathing showed as blocks over the sharp lights.
  float ph = hash(floor(vec2(fract(uv.x), uv.y) * vec2(512.0, 256.0))) * 6.2832;
  cityLight *= 1.0 + uShimmer * (1.0 - insetN) * 0.25 * sin(uTime * 1.6 + ph);

  // Coastlines: a fine line round every shore and the big lakes, so the
  // land keeps its shape when the night side is dark. It runs where the
  // water mask crosses half-way; how fast the mask changes over one pixel
  // says how many pixels this point is from that crossing, so the line is
  // about a pixel wide at any zoom, however soft the mask is drawn.
  float px1 = uDpr / uRadius; // a pixel, in radians, mid-disc
  vec2 duv = vec2(px1 / (6.28318531 * max(cos(lat), 0.05)), px1 / 3.14159265);
  float perPx = length(vec2(
    texture2D(uWater, uv + vec2(duv.x, 0.0)).r - water,
    texture2D(uWater, uv + vec2(0.0, duv.y)).r - water));
  float fromShore = abs(water - 0.5) / max(perPx, 0.0001);
  // As the view leans in past a zoom of about 3 the 2048 mask is stretched
  // so far that its line no longer follows the real shore, so it fades out;
  // round the homes the sharp shore below takes over.
  float coast = (1.0 - smoothstep(0.25, 0.85, fromShore))
    * smoothstep(0.01, 0.04, perPx) * (1.0 - smoothstep(2.5, 4.0, uZoom));
#ifdef SEAMFIX
  // There the shore is read from the sharp day atlas itself — sea is where
  // the blue stands well clear of the red and green — and drawn a pixel wide
  // wherever that changes. Only near a shore of the water mask: out at sea
  // the atlas's shaded sea floor crosses the same line along its depth
  // contours, and drew them as faint squiggles.
  float seaIn = smoothstep(0.04, 0.14, dayIn.b - max(dayIn.r, dayIn.g));
  float nearShore = smoothstep(0.0, 0.12, water) * smoothstep(0.0, 0.12, 1.0 - water);
  coast = mix(coast, clamp(fwidth(seaIn) * 1.2, 0.0, 1.0) * nearShore, inset);
#endif

  // Soft terminator; the lit side shades toward it. The dark side is lit by
  // the real Moon (below), outlined at the coast, with the city lights on
  // it. Today's clouds are white in the sun, warming to orange where the sun is
  // setting on them; over the night side they are a lid on the lights
  // beneath, thinner over the land, with a faint sheen.
  float lit = smoothstep(-0.10, 0.10, s);
  float shade = 0.55 + 0.45 * clamp(s * 1.6, 0.0, 1.0);

  // The sun on the sea: a bright glint where the water mirrors it toward us,
  // inside a wide soft sheen. Open water only — not ice, not under cloud.
  vec3 halfway = normalize(uSun + uFwd);
  float nh = max(dot(P, halfway), 0.0);
  float open = water * (1.0 - smoothstep(0.45, 0.75, dot(day, vec3(0.3333))));
  float glint = (pow(nh, 90.0) * 0.9 + pow(nh, 14.0) * 0.18)
    * open * (1.0 - cloud) * (1.0 - shadow) * uGlint;

  vec3 surface = day * 1.1 * relief * (1.0 - shadow)
    + vec3(1.0, 0.93, 0.8) * glint;
  vec3 cloudCol =
    mix(vec3(1.0, 0.7, 0.5), vec3(1.0), smoothstep(-0.02, 0.2, s)) * cloudLit;
  vec3 dayCol = mix(surface, cloudCol, cloud * 0.95) * shade;
  // The night side by the real Moon: its light falls where it is up, as
  // strong as its phase allows — a crescent, or a Moon over the far side,
  // leaves the land all but black, as it really is. Under it the land is
  // blue-grey, the colour drained out as the eye sees by moonlight, and snow
  // and ice throw it back brightest. A faint floor of starlight and airglow
  // keeps the continents just there on a moonless night.
  float snow = smoothstep(0.55, 0.85, dot(day, vec3(0.3333)));
  float moonLight = 0.035 + uMoonK * max(dot(P, uMoonDir), 0.0);
  float lum = dot(day, vec3(0.3, 0.59, 0.11));
  vec3 moonlit = mix(vec3(lum), day, 0.35) * vec3(0.78, 0.87, 1.15)
    * moonLight * (1.0 + snow * 1.3);
  // The Moon on the sea, as the Sun glints by day.
  float mh = max(dot(P, normalize(uMoonDir + uFwd)), 0.0);
  float moonGlint = (pow(mh, 90.0) * 0.9 + pow(mh, 14.0) * 0.15)
    * open * (1.0 - cloud) * uMoonK * 1.5;
  // The lights come on as the sun goes down, not before, and cloud is a lid
  // on them.
  float dusk = 1.0 - smoothstep(-0.08, 0.03, s);
  vec3 lights = cityLight * dusk * (1.0 - cloud * 0.85);
  vec3 nightCol = moonlit * (1.0 - cloud * 0.5)
    + vec3(0.8, 0.86, 0.95) * moonGlint
    + lights
    + vec3(0.82, 0.87, 0.95) * cloud * moonLight * 2.0
    + vec3(0.5, 0.62, 0.8) * coast * 0.32 * (1.0 - cloud * 0.7);

  vec3 col = mix(nightCol, dayCol, lit);

  // Dusk: a faint warm band along the terminator.
  float duskBand = s / 0.07;
  col += vec3(1.0, 0.45, 0.15) * exp(-duskBand * duskBand) * 0.12;
  // Atmosphere: we look through more air toward the limb, so the surface
  // fades into it there — blue by day, orange along the sunset, nearly
  // nothing at night — and a breath of haze lies over the whole day side.
  float rim = pow(1.0 - z, 2.5);
  float sunset = s / 0.16;
  vec3 air = mix(
    vec3(0.36, 0.62, 1.0),
    vec3(1.0, 0.52, 0.26),
    exp(-sunset * sunset) * 0.75
  );
  col = mix(col, air, rim * (0.08 + 0.64 * smoothstep(-0.18, 0.25, s)));
  col = mix(col, vec3(0.5, 0.7, 1.0), 0.05 * lit);

  gl_FragColor = vec4(mix(space, col, edge), 1.0);
}
`;

/** The fragment shader, with the mipmap seam fix switched on when the big
 *  day map is in use (it needs the derivatives extension). */
export const fragmentSrc = (seamFix: boolean, starMap: boolean) =>
  (seamFix
    ? "#extension GL_OES_standard_derivatives : enable\n#define SEAMFIX\n"
    : "") + (starMap ? "#define STAR_MAP\n" : "") + FRAGMENT_BODY;

export function compile(gl: WebGLRenderingContext, type: number, src: string) {
  const sh = gl.createShader(type)!;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(sh) ?? "shader failed to compile");
  }
  return sh;
}
