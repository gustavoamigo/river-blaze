// The endless canyon: a winding river generated as it is needed, rendered in recyclable
// chunks, plus the zone themes that repaint the world as you fly deeper.

import { Phaser } from './phaser.js';
import { clamp, rand, pick, chance, cosineInterp, mulberry32, poly, lerpColor, TAU } from './util.js';

// View size is chosen once at boot (see main.js): a wide landscape canyon on desktop,
// a taller portrait one on phones. Everything reads it through this object.
export const VIEW = { w: 640, h: 960 };

// Chunks are wider than the view so zoom-out never shows the void.
export const WORLD = { w: 830, x0: -95 };

export function configureView(w, h) {
  VIEW.w = w;
  VIEW.h = h;
  WORLD.w = Math.ceil(w / 0.78) + 48; // covers the camera's max zoom-out (0.78)
  WORLD.x0 = Math.round((w - VIEW.w) / 2);
}

export const CHUNK_H = 1024;

// Zone palettes, cycled as you fly. Each zone is a whole new canyon.
export const THEMES = [
  {
    name: 'EMERALD CANYON', land: 0x123a22, landDark: 0x0d2c1a,
    waterA: 0x0a3d5c, waterB: 0x12808f, shore: 0x9ff5c8,
    accent: 0x39ff9e, accent2: 0x1fbf7a, deco: 0x2bd97c,
  },
  {
    name: 'MAGMA GULCH', land: 0x2a120c, landDark: 0x3a1a0e,
    waterA: 0x5c1608, waterB: 0xff5a1f, shore: 0xffb347,
    accent: 0xffa63d, accent2: 0xff5a1f, deco: 0xff7a29,
  },
  {
    name: 'AZURE NIGHT', land: 0x141034, landDark: 0x1b1547,
    waterA: 0x0a1e5e, waterB: 0x2a6ad8, shore: 0x9fc4ff,
    accent: 0x37c8ff, accent2: 0x2a86ff, deco: 0x6f7dff,
  },
  {
    name: 'VAPORWAVE DUSK', land: 0x2c1038, landDark: 0x3d1550,
    waterA: 0x4a1052, waterB: 0xc04ae0, shore: 0xff9fe8,
    accent: 0xff4fd8, accent2: 0xb036d8, deco: 0xff86e0,
  },
];

// The river's centre line and half-width, sampled at any world y (y decreases as you fly up).
export class RiverPath {
  constructor(rng) {
    this.rng = rng;
    this.step = 460;
    this.points = [];
    // A wide, straight launch corridor so nobody dies right after takeoff.
    this.points.push({ y: 1400, cx: VIEW.w / 2, hw: 260 });
    this.points.push({ y: 800, cx: VIEW.w / 2, hw: 240 });
    this.points.push({ y: 300, cx: VIEW.w / 2, hw: 190 });
    this.lastY = 300;
    this.extend(-4000);
  }

  // Generate control points upward until `untilY` is covered.
  extend(untilY) {
    while (this.lastY > untilY) {
      const y = this.lastY - this.step;
      const prev = this.points[this.points.length - 1];
      const grow = clamp(-y / 14000, 0, 1);           // the further you fly, the wilder it winds
      const maxOff = 46 + 128 * grow;
      let cx = prev.cx + rand(this.rng, -maxOff, maxOff);
      let hw = clamp(prev.hw + rand(this.rng, -34, 34), 72, 165);
      if (chance(this.rng, 0.16)) hw = rand(this.rng, 62, 86); // sudden canyon pinch
      const margin = hw + 70;
      cx = clamp(cx, margin, VIEW.w - margin);
      this.points.push({ y, cx, hw });
      this.lastY = y;
    }
  }

  sample(y) {
    const pts = this.points;
    if (y >= pts[0].y) return { cx: pts[0].cx, hw: pts[0].hw };
    const n = pts.length;
    if (y <= pts[n - 1].y) {
      // Beyond the generated end: extrapolate along the last tangent.
      const a = pts[n - 2], b = pts[n - 1];
      const t = (a.y - y) / (a.y - b.y);
      return { cx: a.cx + (b.cx - a.cx) * t, hw: b.hw };
    }
    let i = clamp(Math.floor((pts[0].y - y) / this.step), 0, n - 2);
    while (i > 0 && pts[i].y < y) i--;
    while (i < n - 2 && pts[i + 1].y >= y) i++;
    const a = pts[i], b = pts[i + 1];
    const t = (a.y - y) / (a.y - b.y);
    return { cx: cosineInterp(a.cx, b.cx, t), hw: cosineInterp(a.hw, b.hw, t) };
  }
}

// Rasterize one chunk of canyon into a texture (fast: static images, no per-frame polygon work).
// Returns { image, deco, islands, texKey } — deco/islands are live objects the caller must recycle.
export function drawChunk(scene, top, river, theme, rng, withIslands) {
  const W = WORLD.w, H = CHUNK_H;
  const key = `chunk_${scene.nextChunkKey++}`;

  // All the raster work, isolated so it can be retried on a blank raster.
  const paint = (g) => {
    // Land base + mottled patches.
    g.fillStyle(theme.land, 1);
    g.fillRect(0, 0, W, H);
    for (let i = 0; i < 26; i++) {
      g.fillStyle(pick(rng, [theme.landDark, theme.landDark, theme.accent]), 0.05 + rng() * 0.09);
      g.fillEllipse(rand(rng, 0, W), rand(rng, 0, H), rand(rng, 50, 170), rand(rng, 36, 110));
    }

    // Water, sampled down the chunk. Filled as overlapping solid bands blended from
    // waterA→waterB: fillGradientStyle does not survive Graphics.generateTexture.
    // The blend phase is a smooth function of world y, so the shading flows
    // continuously across chunk boundaries instead of resetting per chunk.
    const BAND = 24;
    for (let y0 = 0; y0 < H; y0 += BAND) {
      const y1 = Math.min(H, y0 + BAND + 1); // 1px overlap hides band seams
      const s0 = river.sample(top + y0), s1 = river.sample(top + y1);
      const t = 0.5 - 0.5 * Math.cos(((top + y0 + BAND / 2) * TAU) / 1600);
      g.fillStyle(lerpColor(theme.waterA, theme.waterB, t), 1);
      g.fillPoints(poly([
        [s0.cx - s0.hw - WORLD.x0, y0],
        [s0.cx + s0.hw - WORLD.x0, y0],
        [s1.cx + s1.hw - WORLD.x0, y1],
        [s1.cx - s1.hw - WORLD.x0, y1],
      ]), true);
    }

    // Bank outlines, sampled finer than the bands.
    const left = [], right = [];
    for (let ly = 0; ly <= H; ly += 12) {
      const s = river.sample(top + ly);
      left.push([s.cx - s.hw - WORLD.x0, ly]);
      right.push([s.cx + s.hw - WORLD.x0, ly]);
    }

    // Shimmer dashes drifting on the water.
    g.lineStyle(2, 0xffffff, 0.07);
    for (let i = 0; i < 55; i++) {
      const ly = rand(rng, 10, H - 10);
      const s = river.sample(top + ly);
      const x = s.cx - s.hw + rand(rng, 12, Math.max(13, s.hw * 2 - 12)) - WORLD.x0;
      const len = rand(rng, 8, 26);
      g.lineBetween(x, ly, x + len, ly);
    }

    // Neon banks: soft outer glow + crisp edge line + inner shore tint.
    for (const [width, alpha] of [[11, 0.10], [4, 0.85]]) {
      g.lineStyle(width, theme.accent, alpha);
      g.strokePoints(poly(left), false);
      g.strokePoints(poly(right), false);
    }
    g.lineStyle(2, theme.shore, 0.3);
    g.strokePoints(poly(left.map(([x, y]) => [x + 7, y])), false);
    g.strokePoints(poly(right.map(([x, y]) => [x - 7, y])), false);
  };

  let g = scene.add.graphics();
  paint(g);
  g.generateTexture(key, W, H);
  g.destroy();

  // Under memory pressure a browser can hand back an empty canvas; a blank chunk
  // texture would render as a black hole in the world. Check and retry once.
  if (chunkBlank(scene, key)) {
    console.warn('[river-blaze] chunk raster came back blank — retrying', top);
    g = scene.add.graphics();
    paint(g);
    g.generateTexture(key, W, H);
    g.destroy();
  }

  const image = scene.add.image(WORLD.x0, top, key).setOrigin(0, 0).setDepth(0);

  // Decorations on the banks: tinted trees, rocks and crystals.
  const deco = [];
  const kinds = ['deco_tree', 'deco_rock', 'deco_crystal'];
  for (let i = 0; i < 16; i++) {
    const ly = rand(rng, 20, H - 20);
    const s = river.sample(top + ly);
    const side = chance(rng, 0.5) ? -1 : 1;
    const wx = s.cx + side * (s.hw + rand(rng, 18, 130));
    if (wx < WORLD.x0 + 10 || wx > WORLD.x0 + WORLD.w - 10) continue;
    const kind = pick(rng, kinds);
    const spr = scene.add.image(wx, top + ly, kind)
      .setTint(kind === 'deco_rock' ? 0x8a90a8 : theme.deco)
      .setScale(rand(rng, 0.7, 1.5))
      .setDepth(5)
      .setAlpha(kind === 'deco_crystal' ? 0.95 : 1);
    deco.push(spr);
  }

  // Islands in the river (solid obstacles — also returned for collision).
  const islands = [];
  if (withIslands && chance(rng, 0.55)) {
    const count = randInt(rng, 1, 2);
    for (let i = 0; i < count; i++) {
      const ly = rand(rng, 120, H - 120);
      const s = river.sample(top + ly);
      const r = rand(rng, 26, 42);
      if (r > s.hw * 0.55) continue;
      const wx = s.cx + rand(rng, -0.5, 0.5) * (s.hw - r);
      // Paint the island into a mini texture so it sits above the chunk image.
      const ig = scene.add.graphics();
      const pad = 14;
      ig.fillStyle(theme.land, 1);
      ig.fillEllipse(pad + r, pad + r * 0.7, r * 2 + 8, r * 1.4 + 8);
      ig.lineStyle(3, theme.accent, 0.8);
      ig.strokeEllipse(pad + r, pad + r * 0.7, r * 2 + 8, r * 1.4 + 8);
      ig.fillStyle(theme.shore, 0.5);
      ig.fillEllipse(pad + r, pad + r * 0.7, r * 1.2, r * 0.7);
      const ikey = `isl_${scene.nextChunkKey}`;
      scene.nextChunkKey++;
      ig.generateTexture(ikey, pad * 2 + r * 2, pad * 2 + r * 1.4);
      ig.destroy();
      const img = scene.add.image(wx, top + ly, ikey).setDepth(6);
      const tree = scene.add.image(wx, top + ly - r * 0.35, 'deco_tree')
        .setTint(theme.deco).setScale(0.9).setDepth(7);
      islands.push({ x: wx, y: top + ly, r: r * 0.85, imgs: [img, tree], tex: ikey });
      deco.push(img, tree);
    }
  }

  return { image, deco, islands, texKey: key };
}

// Did the raster actually get any pixels? (A land fill covers every pixel, so a
// transparent sample means the 2D context handed back an empty canvas.)
function chunkBlank(scene, key) {
  try {
    const cv = scene.textures.get(key)?.getCanvas?.();
    if (!cv) return true;
    return cv.getContext('2d').getImageData(2, 2, 1, 1).data[3] === 0;
  } catch {
    return false;
  }
}

function randInt(rng, a, b) { return Math.floor(rand(rng, a, b + 0.999)); }

// Owns the strip of chunks around the camera: builds new ones above, recycles old ones below.
export class ChunkManager {
  constructor(scene) {
    this.scene = scene;
    this.chunks = [];
    this.topEdge = undefined; // top y of the highest chunk built so far
  }

  reset(river, themeFn) {
    for (const c of this.chunks) this.drop(c);
    this.chunks = [];
    this.topEdge = undefined;
    this.river = river;
    this.themeFn = themeFn; // () => theme, so freshly built chunks pick up the current zone
  }

  // Build chunks until the area above `untilTopY` is covered. Calls onChunk(chunk) for each.
  // A chunk that fails to build becomes a logged gap, never a frozen world loop.
  ensure(untilTopY, onChunk) {
    if (this.topEdge === undefined) this.topEdge = 1600;
    while (this.topEdge > untilTopY) {
      this.topEdge -= CHUNK_H;
      const chunk = this.buildChunk(this.topEdge);
      this.chunks.push(chunk);
      if (onChunk && !chunk.empty) onChunk(chunk);
    }
  }

  buildChunk(top) {
    const rng = mulberry32((top * 2654435761) >>> 0 ^ 0x5f3759df);
    let built = null;
    try {
      built = drawChunk(this.scene, top, this.river, this.themeFn(), rng, -top > 2200);
    } catch (err) {
      console.warn('[river-blaze] chunk build failed — gap here', top, err);
    }
    return built
      ? { top, ...built }
      : { top, empty: true, image: null, deco: [], islands: [] };
  }

  // Self-heal: chunks whose images or textures went missing (context loss, memory
  // pressure, a swallowed exception) get their visuals rebuilt in place.
  verify() {
    for (let i = 0; i < this.chunks.length; i++) {
      const c = this.chunks[i];
      if (c.empty) continue;
      const bad = !c.image?.active || !this.scene.textures.exists(c.texKey)
        || c.deco.some((d) => !d.active);
      if (!bad) continue;
      console.warn('[river-blaze] rebuilding broken chunk', c.top);
      this.drop(c);
      this.chunks[i] = this.buildChunk(c.top);
    }
  }

  // Recycle chunks that have scrolled well below the camera.
  recycle(belowY) {
    for (let i = this.chunks.length - 1; i >= 0; i--) {
      const c = this.chunks[i];
      if (c.top > belowY) {
        this.drop(c);
        this.chunks.splice(i, 1);
      }
    }
  }

  drop(c) {
    c.image?.destroy();
    if (c.texKey) {
      const t = this.scene.textures.get(c.texKey);
      if (t) t.destroy();
    }
    for (const d of c.deco || []) d.destroy();
    for (const isl of c.islands || []) {
      for (const im of isl.imgs) im.destroy();
      const t = this.scene.textures.get(isl.tex);
      if (t) t.destroy();
    }
  }

  // All islands from live chunks (for collision).
  islandsIn(y0, y1) {
    const out = [];
    for (const c of this.chunks) {
      if (c.top + CHUNK_H < y0 || c.top > y1) continue;
      for (const isl of c.islands) out.push(isl);
    }
    return out;
  }
}