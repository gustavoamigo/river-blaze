// Tiny math helpers shared by every module.

export const TAU = Math.PI * 2;

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;

// Frame-rate independent exponential approach toward a target.
export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));

// Deterministic seedable PRNG (mulberry32) — every run gets its own river.
export function mulberry32(seed) {
  let s = seed >>> 0;
  return function () {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const rand = (rng, a = 1, b) => (b === undefined ? rng() * a : a + rng() * (b - a));
export const randInt = (rng, a, b) => Math.floor(rand(rng, a, b + 1));
export const pick = (rng, arr) => arr[Math.min(arr.length - 1, Math.floor(rng() * arr.length))];
export const chance = (rng, p) => rng() < p;

// Smooth 0→1 easing between two values (used for interpolating the river path).
export const cosineInterp = (a, b, t) => a + (b - a) * (0.5 - 0.5 * Math.cos(Math.PI * t));

// Phaser's Graphics.fillPoints/strokePoints want {x,y} objects, not [x,y] arrays —
// this converts so polygons actually draw.
export const poly = (pts) => pts.map(([x, y]) => ({ x, y }));

// Blend two 0xRRGGBB colors — used to bake vertical gradients as solid color bands
// (fillGradientStyle does not survive Graphics.generateTexture).
export const lerpColor = (a, b, t) => {
  const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
  const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
  const r = Math.round(ar + (br - ar) * t);
  const g = Math.round(ag + (bg - ag) * t);
  const bl = Math.round(ab + (bb - ab) * t);
  return (r << 16) | (g << 8) | bl;
};

export const pad6 = (n) => String(Math.max(0, Math.floor(n))).padStart(6, '0');
export const km = (px) => (px / 2500).toFixed(1); // 2500 px of canyon ≈ 1 km