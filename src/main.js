// River Blaze — boot the Phaser game. All the gameplay lives in scene.js; the HUD and
// screens are DOM (hud.js). Phaser itself is loaded by index.html as a classic script.

import { Phaser } from './phaser.js';
import { GameScene } from './scene.js';
import { GAME_W, GAME_H } from './river.js';

const config = {
  type: Phaser.AUTO,
  parent: 'game',
  width: GAME_W,
  height: GAME_H,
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