// River Blaze — boot the Phaser game. All the gameplay lives in scene.js; the HUD and
// screens are DOM (hud.js). Phaser itself is loaded by index.html as a classic script.

import { Phaser } from './phaser.js';
import { GameScene } from './scene.js';
import { VIEW, configureView } from './river.js';

// Pick the playfield once at boot: a wide landscape canyon on desktop/tablet-landscape,
// a taller portrait one on phones. configureView() also sizes the world chunks so the
// camera's zoom-out never shows the void.
const landscape = window.innerWidth >= window.innerHeight * 1.05;
configureView(landscape ? 1024 : 640, landscape ? 768 : 960);

const config = {
  type: Phaser.AUTO,
  parent: 'game',
  width: VIEW.w,
  height: VIEW.h,
  backgroundColor: '#05030f',
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  render: { roundPixels: true },
  scene: [GameScene],
};

const game = new Phaser.Game(config);
window.__riverBlaze = game; // handy for debugging in the console