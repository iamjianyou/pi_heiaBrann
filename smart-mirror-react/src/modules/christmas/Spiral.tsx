/**
 * The spiral look of the Christmas greeting: "God Jul" in gold script over a
 * tree of light — a gold ribbon spiralling down an unseen cone, a string of
 * warm lights along it, and a gold star on top.
 *
 * Kind to the Pi 3: the tree is one still SVG, drawn once. Only the lights
 * on the front of the spiral go off and on, as four thin layers that each
 * switch at their own pace (opacity only, which the compositor does without
 * repainting), and the star's glow breathes the same way. The geometry is
 * worked out once, when the module loads.
 */
export default function Spiral({ greeting }: { greeting: string }) {
  return (
    <>
      <div className="xmas-greeting">{greeting}</div>
      <div className="xmas-divider" aria-hidden="true">
        <span />✦<span />
      </div>
      <div className="xmas-tree" aria-hidden="true">
        <div className="xmas-star-glow" />
        <Tree />
        {BLINK_GROUPS.map((g) => (
          <svg
            key={g}
            className={`xmas-twinkle xmas-twinkle-${g}`}
            viewBox={`0 0 ${W} ${H}`}
          >
            {FRONT_LIGHTS.filter((l) => l.group === g).map((l, i) => (
              <g key={i}>
                <circle cx={l.x} cy={l.y} r={6.5} fill="url(#xmas-light-glow)" />
                <circle cx={l.x} cy={l.y} r={1.9} fill="#fffaf0" />
              </g>
            ))}
          </svg>
        ))}
      </div>
    </>
  );
}

// ----- The drawing --------------------------------------------------------
// In the SVG's own units: a 240 × 420 box, the star on the centre line.

const W = 240;
const H = 420;
const CX = W / 2;

/** The spiral: from just under the star, widening as it winds down. */
const SPIRAL = {
  top: 50,
  height: 326,
  /** Its radius at the top and at the foot. */
  r0: 6,
  r1: 110,
  turns: 5.2,
  /** Where round the cone it starts, in radians. */
  phase: 0.6,
  /** How far each ring tilts towards the viewer: a flat circle seen a
   *  little from above. */
  tilt: 0.16,
};

/** Distance between the lights along the ribbon. */
const LIGHT_SPACING = 13;

interface SpiralPt {
  x: number;
  y: number;
  /** On the side facing the viewer, not behind the cone. */
  front: boolean;
}

const POINTS: readonly SpiralPt[] = Array.from({ length: 900 }, (_, i) => {
  const t = i / 899;
  const a = 2 * Math.PI * SPIRAL.turns * t + SPIRAL.phase;
  const r = SPIRAL.r0 + t * (SPIRAL.r1 - SPIRAL.r0);
  return {
    x: CX + r * Math.sin(a),
    y: SPIRAL.top + t * SPIRAL.height + r * SPIRAL.tilt * Math.cos(a),
    front: Math.cos(a) > 0,
  };
});

/** The ribbon in two paths: the front, in bright gold, and the back, seen
 *  faintly through the cone. */
function ribbon(front: boolean): string {
  let d = "";
  for (let i = 1; i < POINTS.length; i++) {
    const p = POINTS[i - 1];
    const q = POINTS[i];
    if (q.front !== front) continue;
    d += `M${p.x.toFixed(1)} ${p.y.toFixed(1)}L${q.x.toFixed(1)} ${q.y.toFixed(1)}`;
  }
  return d;
}
const RIBBON_FRONT = ribbon(true);
const RIBBON_BACK = ribbon(false);

/** The lights, evenly along the ribbon. The front ones go off and on, each
 *  in one of four groups, mixed so neighbours seldom switch together and no
 *  group runs in a pattern along the string. */
const LIGHTS: readonly SpiralPt[] = (() => {
  const out: SpiralPt[] = [];
  let run = 0;
  for (let i = 1; i < POINTS.length; i++) {
    const p = POINTS[i - 1];
    const q = POINTS[i];
    run += Math.hypot(q.x - p.x, q.y - p.y);
    if (run >= LIGHT_SPACING) {
      run = 0;
      out.push(q);
    }
  }
  return out;
})();
const BLINK_GROUPS = [0, 1, 2, 3];
const FRONT_LIGHTS = LIGHTS.filter((l) => l.front).map((l, i) => ({
  ...l,
  group: (i * 5 + Math.floor(i / 4)) % BLINK_GROUPS.length,
}));
const BACK_LIGHTS = LIGHTS.filter((l) => !l.front);

/** A five-pointed star centred on (cx, cy). */
function starPoints(cx: number, cy: number, outer: number, inner: number): string {
  return Array.from({ length: 10 }, (_, i) => {
    const rad = i % 2 === 0 ? outer : inner;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    return `${(cx + rad * Math.cos(a)).toFixed(2)},${(cy + rad * Math.sin(a)).toFixed(2)}`;
  }).join(" ");
}

const STAR = starPoints(CX, 30, 17, 7);

/** The still tree: everything but the twinkle. Its <defs> also serve the
 *  twinkle layers (the light glow). */
function Tree() {
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="xmas-tree-art">
      <defs>
        <linearGradient id="xmas-gold" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#fbefb8" />
          <stop offset="0.5" stopColor="#dcae48" />
          <stop offset="1" stopColor="#a67822" />
        </linearGradient>
        {/* Brightest where the ribbon faces the viewer, darker where it
            turns away round the sides: it reads as wrapped round a cone. */}
        <linearGradient
          id="xmas-ribbon"
          gradientUnits="userSpaceOnUse"
          x1={CX - SPIRAL.r1}
          x2={CX + SPIRAL.r1}
          y1="0"
          y2="0"
        >
          <stop offset="0" stopColor="#9c7224" />
          <stop offset="0.5" stopColor="#f8e6a4" />
          <stop offset="1" stopColor="#9c7224" />
        </linearGradient>
        <radialGradient id="xmas-light-glow">
          <stop offset="0" stopColor="#fff6d8" stopOpacity="1" />
          <stop offset="0.35" stopColor="#ffd98a" stopOpacity="0.55" />
          <stop offset="1" stopColor="#ffc35c" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="xmas-floor">
          <stop offset="0" stopColor="#ffd98a" stopOpacity="0.3" />
          <stop offset="1" stopColor="#ffd98a" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* The warm light on the floor under the tree */}
      <ellipse cx={CX} cy={SPIRAL.top + SPIRAL.height + 26} rx={112} ry={12} fill="url(#xmas-floor)" />

      {/* The back of the spiral, faint, then its lights */}
      <path d={RIBBON_BACK} fill="none" stroke="#c9a14a" strokeOpacity={0.28} strokeWidth={1} />
      {BACK_LIGHTS.map((l, i) => (
        <circle key={i} cx={l.x} cy={l.y} r={1.2} fill="#ffe2a0" opacity={0.35} />
      ))}

      {/* The front: the gold ribbon and its string of bulbs, unlit (the
          blink layers light them) */}
      <path
        d={RIBBON_FRONT}
        fill="none"
        stroke="url(#xmas-ribbon)"
        strokeWidth={1.7}
        strokeLinecap="round"
      />
      {FRONT_LIGHTS.map((l, i) => (
        <circle key={i} cx={l.x} cy={l.y} r={1.5} fill="#e8c98a" opacity={0.4} />
      ))}

      {/* The star */}
      <polygon
        points={STAR}
        fill="url(#xmas-gold)"
        stroke="#fff3c4"
        strokeWidth={0.8}
        strokeLinejoin="round"
      />
    </svg>
  );
}
