/**
 * The Nordic look of the Christmas greeting: "G O D  J U L" in light, wide
 * capitals over a tree of thin ivory lines (a stem, level branches, a few
 * red baubles, an outlined star), among stars that sparkle, big and small.
 *
 * Kind to the Pi 3, as the spiral is: one still SVG, drawn once, and the
 * sparkle as three thin layers that only fade in and out (opacity, done by
 * the compositor without repainting), each at its own pace.
 */
export default function Nordic({ greeting }: { greeting: string }) {
  return (
    <>
      <div className="xmasn-greeting">{greeting}</div>
      <div className="xmasn-rule" aria-hidden="true" />
      <div className="xmas-tree" aria-hidden="true">
        <div className="xmasn-star-glow" />
        <Tree />
        {[0, 1, 2].map((g) => (
          <svg
            key={g}
            className={`xmas-sparkle xmas-sparkle-${g}`}
            viewBox={`0 0 ${W} ${H}`}
          >
            {SPARKLES.filter((s) => s.group === g).map((s, i) => (
              <g key={i}>
                {s.r >= 7 && (
                  <circle cx={s.x} cy={s.y} r={s.r * 1.9} fill="url(#xmasn-glow)" />
                )}
                <path d={sparkle(s.x, s.y, s.r)} fill="#fffdf4" />
              </g>
            ))}
            {LIGHTS.filter((l) => l.group === g).map((l, i) => (
              <g key={`l${i}`}>
                <circle cx={l.x} cy={l.y} r={6} fill="url(#xmasn-glow)" />
                <circle cx={l.x} cy={l.y} r={2} fill="#ffe7a8" />
              </g>
            ))}
          </svg>
        ))}
      </div>
    </>
  );
}

// ----- The drawing --------------------------------------------------------
// In the SVG's own units: a 240 × 420 box, the stem on the centre line.

const W = 240;
const H = 420;
const CX = W / 2;

const IVORY = "#efe9dc";
const RED = "#c8102e";

/** The branches, top to bottom: each level, and half its width. */
const BRANCHES = Array.from({ length: 13 }, (_, i) => ({
  y: 92 + i * 22.5,
  w: 12 + i * 7.4,
  i,
}));

/** Red baubles hanging under every third branch, on alternate sides. */
const BAUBLES = BRANCHES.filter((b) => b.i % 3 === 1).map((b) => ({
  x: CX + (b.i % 2 ? -1 : 1) * (b.w - 4),
  y: b.y + 7,
}));

/** Warm little bulbs, which go off and on with the stars. */
const LIGHTS = BRANCHES.filter((b) => b.i % 4 === 2).map((b, k) => ({
  x: CX + (b.i % 2 ? 1 : -1) * b.w * 0.45,
  y: b.y + 6,
  group: k % 3,
}));

/** The stars round the tree: four big ones with a halo, and small ones
 *  between, kept off the branches. Each in one of the three layers. */
const SPARKLES: readonly { x: number; y: number; r: number; group: number }[] = [
  // big
  { x: 36, y: 66, r: 10, group: 0 },
  { x: 208, y: 112, r: 12, group: 1 },
  { x: 24, y: 214, r: 8, group: 2 },
  { x: 222, y: 270, r: 9, group: 0 },
  // a glint on the star's upper right point
  { x: 133, y: 40, r: 7, group: 2 },
  // small
  { x: 80, y: 22, r: 4, group: 1 },
  { x: 170, y: 30, r: 4.5, group: 2 },
  { x: 198, y: 64, r: 3, group: 0 },
  { x: 54, y: 122, r: 3.5, group: 1 },
  { x: 14, y: 150, r: 3, group: 0 },
  { x: 228, y: 182, r: 3.5, group: 2 },
  { x: 188, y: 204, r: 2.6, group: 1 },
  { x: 30, y: 280, r: 3, group: 1 },
  { x: 14, y: 334, r: 4, group: 2 },
  { x: 230, y: 350, r: 3, group: 1 },
  { x: 98, y: 40, r: 2.6, group: 0 },
  { x: 146, y: 12, r: 3, group: 1 },
];

/** A four-pointed sparkle centred on (cx, cy), its sides curving in. */
function sparkle(cx: number, cy: number, r: number): string {
  return (
    `M ${cx} ${cy - r} Q ${cx} ${cy} ${cx + r} ${cy} Q ${cx} ${cy} ${cx} ${cy + r} ` +
    `Q ${cx} ${cy} ${cx - r} ${cy} Q ${cx} ${cy} ${cx} ${cy - r} Z`
  );
}

/** A five-pointed star centred on (cx, cy). */
function starPoints(cx: number, cy: number, outer: number, inner: number): string {
  return Array.from({ length: 10 }, (_, i) => {
    const rad = i % 2 === 0 ? outer : inner;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    return `${(cx + rad * Math.cos(a)).toFixed(2)},${(cy + rad * Math.sin(a)).toFixed(2)}`;
  }).join(" ");
}

const STAR = starPoints(CX, 52, 15, 6.2);

/** The still tree: everything but the sparkle, which only shows faintly
 *  here. Its <defs> also serve the sparkle layers (the halo). */
function Tree() {
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="xmasn-art">
      <defs>
        <radialGradient id="xmasn-glow">
          <stop offset="0" stopColor="#fffaf0" stopOpacity="0.95" />
          <stop offset="0.3" stopColor="#fff1cf" stopOpacity="0.45" />
          <stop offset="1" stopColor="#ffe6a8" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* The stem, the branches and the stand */}
      <line x1={CX} y1={70} x2={CX} y2={392} stroke={IVORY} strokeWidth={1.6} />
      {BRANCHES.map((b) => (
        <line
          key={b.i}
          x1={CX - b.w}
          y1={b.y}
          x2={CX + b.w}
          y2={b.y}
          stroke={IVORY}
          strokeWidth={2}
          strokeLinecap="round"
          opacity={0.92 - b.i * 0.012}
        />
      ))}
      <rect x={106} y={392} width={28} height={4} fill={RED} />

      {BAUBLES.map((b, i) => (
        <circle key={i} cx={b.x} cy={b.y} r={3.6} fill={RED} />
      ))}
      {LIGHTS.map((l, i) => (
        <circle key={i} cx={l.x} cy={l.y} r={1.6} fill="#e8c98a" opacity={0.4} />
      ))}

      {/* The stars, faint: the sparkle layers light them in turn */}
      {SPARKLES.map((s, i) => (
        <path key={i} d={sparkle(s.x, s.y, s.r)} fill="#fffdf4" opacity={0.18} />
      ))}

      {/* The star on top, outlined */}
      <polygon
        points={STAR}
        fill="none"
        stroke={IVORY}
        strokeWidth={1.6}
        strokeLinejoin="round"
      />
    </svg>
  );
}
