// Every sprite in River Blaze is drawn with code at boot: simple shapes rasterized into
// textures, then tinted at runtime. No image files anywhere.

import { poly } from './util.js';

// Paint a white/light-grey base so runtime tinting works nicely.
export function makeTextures(scene) {
  const g = scene.add.graphics();
  const done = (key, w, h) => { g.generateTexture(key, w, h); g.clear(); };

  // ---- player jet (46×58): a sleek white dart with a cyan cockpit ----
  const jetShape = [[23, 2], [29, 22], [43, 42], [30, 38], [27, 52], [23, 47], [19, 52], [16, 38], [3, 42], [17, 22]];
  g.fillStyle(0xf2f6ff, 1);
  g.fillPoints(poly(jetShape), true);
  g.lineStyle(2, 0x0a0a14, 0.75);
  g.strokePoints(poly(jetShape), true);
  g.fillStyle(0x7fd4ff, 1);
  g.fillEllipse(23, 20, 8, 14);
  g.fillStyle(0xffb347, 1);
  g.fillRect(19, 45, 8, 7);
  done('jet', 46, 58);

  // ---- bullet: glowing capsule ----
  g.fillStyle(0xffffff, 0.35);
  g.fillRoundedRect(0, 0, 8, 18, 4);
  g.fillStyle(0xffffff, 1);
  g.fillRoundedRect(2, 1, 4, 16, 2);
  done('bullet', 8, 18);

  // ---- patrol boat (48×22) ----
  g.fillStyle(0xe8e2d0, 1);
  g.fillPoints(poly([[3, 7], [45, 7], [39, 19], [9, 19]]), true);
  g.fillStyle(0xcfc9b8, 1);
  g.fillRoundedRect(17, 1, 13, 7, 2);
  g.fillStyle(0x8a8578, 1);
  g.fillCircle(23.5, 4.5, 3.4);
  done('boat', 48, 22);

  // ---- helicopter (44×24, facing right) + separate spinning rotor ----
  g.fillStyle(0xb9c2cf, 1);
  g.fillRect(2, 10, 22, 4);
  g.fillStyle(0xd7deea, 1);
  g.fillEllipse(30, 12, 22, 16);
  g.fillStyle(0x7fd4ff, 1);
  g.fillEllipse(34, 10, 9, 8);
  g.fillStyle(0x8a90a8, 1);
  g.fillRect(22, 20, 16, 2);
  done('heli', 44, 24);
  g.fillStyle(0xdfe6f2, 0.9);
  g.fillRect(0, 1, 60, 2);
  done('rotor', 60, 4);

  // ---- enemy jet (38×30) ----
  const ejetShape = [[19, 1], [37, 27], [19, 21], [1, 27]];
  g.fillStyle(0xffffff, 1);
  g.fillPoints(poly(ejetShape), true);
  g.lineStyle(2, 0x0a0a14, 0.6);
  g.strokePoints(poly(ejetShape), true);
  done('ejet', 38, 30);

  // ---- tank (36×30), barrel up ----
  g.fillStyle(0xcfd6c8, 1);
  g.fillRoundedRect(4, 10, 28, 16, 4);
  g.fillStyle(0x8a9080, 1);
  g.fillRect(2, 22, 32, 6);
  g.fillStyle(0xaeb6a8, 1);
  g.fillRect(16, 0, 4, 14);
  g.fillCircle(18, 14, 6);
  done('tank', 36, 30);

  // ---- gunship boss (120×50) ----
  const hull = [[60, 2], [104, 18], [112, 34], [84, 46], [36, 46], [8, 34], [16, 18]];
  g.fillStyle(0xdfe4ee, 1);
  g.fillPoints(poly(hull), true);
  g.lineStyle(2, 0x0a0a14, 0.6);
  g.strokePoints(poly(hull), true);
  g.fillStyle(0xff8f6e, 1);
  g.fillEllipse(60, 14, 16, 10);
  g.fillStyle(0x9aa2b2, 1);
  g.fillCircle(34, 36, 7);
  g.fillCircle(86, 36, 7);
  g.fillStyle(0xff2d55, 0.9);
  g.fillRect(46, 26, 28, 4);
  done('gunship', 120, 50);

  // ---- shell (enemy projectile) ----
  g.fillStyle(0xffcf6e, 0.4);
  g.fillCircle(5, 5, 5);
  g.fillStyle(0xffcf6e, 1);
  g.fillCircle(5, 5, 3);
  done('shell', 10, 10);

  // ---- air-to-ground bomb (14×20) ----
  g.fillStyle(0x3a3f4d, 1);
  g.fillEllipse(7, 12, 11, 15);
  g.fillPoints(poly([[7, 0], [12, 6], [2, 6]]), true);
  g.fillStyle(0xff4d4d, 1);
  g.fillCircle(7, 4, 2.5);
  done('bomb', 14, 20);

  // ---- fuel depot (80×30): green pad with a bolt ----
  g.fillStyle(0x0d3320, 1);
  g.fillRoundedRect(0, 6, 80, 20, 4);
  g.fillStyle(0x39ff9e, 0.85);
  for (let x = 4; x < 76; x += 12) g.fillRect(x, 8, 6, 3);
  g.fillStyle(0xd6ffe9, 1);
  g.fillPoints(poly([[44, 9], [34, 18], [40, 18], [36, 26], [48, 15], [41, 15]]), true);
  done('depot', 80, 30);

  // ---- boost pad (48×72): three cyan chevrons ----
  for (let i = 0; i < 3; i++) {
    g.fillStyle(0x7fffe0, 0.55 + i * 0.15);
    const y = 4 + i * 22;
    g.fillPoints(poly([[4, y + 16], [24, y], [44, y + 16], [24, y + 8]]), true);
  }
  done('pad', 48, 72);

  // ---- bridge girder: generated per width at runtime (see scene.js) ----

  // ---- particles & fx bits ----
  g.fillStyle(0xffffff, 1);
  g.fillCircle(6, 6, 5);
  done('spark', 12, 12);

  g.fillStyle(0x9aa0aa, 0.5);
  g.fillCircle(14, 14, 13);
  done('smoke', 28, 28);

  g.fillStyle(0xffffff, 1);
  g.fillRect(0, 0, 4, 30);
  done('streak', 4, 30);

  g.lineStyle(8, 0xffffff, 1);
  g.strokeCircle(100, 100, 94);
  done('ring', 200, 200);

  g.fillStyle(0xffffff, 1);
  g.fillPoints(poly([[6, 0], [11, 10], [6, 18], [1, 10]]), true);
  done('flame', 12, 18);

  // soft radial glow (behind depots, lamps, the gunship)
  for (const [r, a] of [[32, 0.05], [24, 0.09], [16, 0.16], [9, 0.3]]) {
    g.fillStyle(0xffffff, a);
    g.fillCircle(32, 32, r);
  }
  done('glow', 64, 64);

  // ---- bank decorations ----
  g.fillStyle(0xb08d57, 1);
  g.fillRect(12, 24, 4, 12);
  g.fillStyle(0xffffff, 1);
  g.fillPoints(poly([[14, 0], [26, 16], [2, 16]]), true);
  g.fillPoints(poly([[14, 8], [28, 26], [0, 26]]), true);
  done('deco_tree', 28, 38);

  g.fillStyle(0xffffff, 1);
  g.fillPoints(poly([[2, 16], [8, 6], [16, 2], [24, 8], [28, 16]]), true);
  done('deco_rock', 30, 18);

  g.fillStyle(0xffffff, 1);
  g.fillPoints(poly([[8, 0], [15, 12], [8, 30], [1, 12]]), true);
  done('deco_crystal', 16, 30);

  g.destroy();
}

// Bridges vary with the river width at their y, so each one rasterizes its own texture.
// Cached by rounded width; returns the texture key.
export function bridgeTexture(scene, w) {
  const key = `bridge_${Math.round(w / 8) * 8}`;
  if (scene.textures.exists(key)) return key;
  const W = Math.round(w) + 24, H = 30;
  const g = scene.add.graphics();
  g.fillStyle(0x403a5c, 1);
  g.fillRect(12, 6, W - 24, 16);
  g.fillStyle(0x5a5278, 1);
  g.fillRect(12, 6, W - 24, 4);
  // girder cross-bracing
  g.lineStyle(3, 0x9a92b8, 0.9);
  for (let x = 14; x < W - 20; x += 16) {
    g.lineBetween(x, 8, x + 8, 20);
    g.lineBetween(x + 8, 8, x, 20);
  }
  // hazard stripes on the deck
  g.fillStyle(0xffd23e, 0.9);
  for (let x = 12; x < W - 24; x += 18) g.fillRect(x, 4, 9, 3);
  // piers
  g.fillStyle(0x1a1626, 1);
  g.fillRect(12, 20, 8, 10);
  g.fillRect(W - 20, 20, 8, 10);
  g.generateTexture(key, W, H);
  g.destroy();
  return key;
}