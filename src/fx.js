// FX: particles, explosions, shockwaves, score popups, screen shake/flash and the zoom
// controller that gives the game its punch-in/punch-out camera language.

import { Phaser } from './phaser.js';
import { VIEW } from './river.js';
import { clamp, damp, rand } from './util.js';

export class Fx {
  constructor(scene) {
    this.scene = scene;
    const mk = (tex, cfg, depth) => {
      const e = scene.add.particles(0, 0, tex, { emitting: false, ...cfg });
      e.setDepth(depth);
      return e;
    };

    // Fireball sparks — warm arcade explosion.
    this.sparks = mk('spark', {
      speed: { min: 80, max: 430 }, lifespan: { min: 250, max: 650 },
      scale: { start: 1.15, end: 0 }, blendMode: 'ADD',
      tint: [0xfff3a0, 0xffb347, 0xff5a1f, 0xff2d55],
    }, 40);

    // Zone-accent sparks (recreated when the palette changes).
    this.accent = null;

    this.smoke = mk('smoke', {
      speed: { min: 8, max: 60 }, lifespan: { min: 600, max: 1400 },
      scale: { start: 0.5, end: 1.9 }, alpha: { start: 0.4, end: 0 },
      gravityY: -40, tint: 0x9aa0aa,
    }, 39);

    this.splash = mk('spark', {
      speed: { min: 60, max: 260 }, speedY: { min: -260, max: -40 },
      lifespan: { min: 300, max: 700 }, scale: { start: 0.8, end: 0 },
      gravityY: 420, blendMode: 'ADD', tint: [0xbfe8ff, 0x7fc8ff, 0xffffff],
    }, 38);

    // Green sparkles streaming up while refuelling at a depot.
    this.refuel = mk('spark', {
      speed: { min: 20, max: 90 }, speedY: { min: -150, max: -50 },
      lifespan: { min: 200, max: 450 }, scale: { start: 0.8, end: 0 },
      blendMode: 'ADD', tint: [0x39ff9e, 0xd6ffe9],
    }, 38);

    // Engine trail — attached to the player jet.
    this.trail = mk('flame', {
      speedY: { min: 120, max: 220 }, speedX: { min: -18, max: 18 },
      lifespan: { min: 160, max: 320 }, scale: { start: 0.9, end: 0 },
      frequency: 16, blendMode: 'ADD', tint: [0x7fd4ff, 0x37c8ff, 0xffb347],
    }, 24);
    this.trail.stop();

    // Speed lines — screen-space, only while boosting.
    this.lines = scene.add.particles(0, 0, 'streak', {
      x: { min: -40, max: VIEW.w + 40 }, y: -30,
      speedY: { min: 1000, max: 1700 }, lifespan: 480,
      alpha: { start: 0.5, end: 0 }, scaleY: { min: 1, max: 3.4 },
      blendMode: 'ADD', tint: 0x9fe8ff, frequency: 26,
    });
    this.lines.setScrollFactor(0).setDepth(46);
    this.lines.stop();

    // ---- zoom controller ----
    this.zoomBase = 1;      // where the camera wants to settle
    this.zoomTarget = 1;    // dynamic target (boost / canyon / cinematic)
    this.zoomPunch = 0;     // decaying impulse (bomb = out, death = in)
    this.cam = scene.cameras.main;
  }

  setAccent(color) {
    this.accent?.destroy();
    this.accent = this.scene.add.particles(0, 0, 'spark', {
      emitting: false,
      speed: { min: 60, max: 340 }, lifespan: { min: 200, max: 550 },
      scale: { start: 1, end: 0 }, blendMode: 'ADD', tint: color,
    });
    this.accent.setDepth(40);
  }

  attachTrail(sprite) { this.trail.startFollow(sprite); this.trail.start(); }
  detachTrail() { this.trail.stop(); this.trail.startFollow(null); }

  speedLines(on) {
    if (on && !this.lines.emitting) this.lines.start();
    if (!on && this.lines.emitting) this.lines.stop();
  }

  explosion(x, y, { size = 1 } = {}) {
    this.sparks.explode(Math.round(14 * size), x, y);
    this.accent?.explode(Math.round(6 * size), x, y);
    this.smoke.explode(Math.round(4 * size), x, y);
    this.shockwave(x, y, 0xffb347, 0.5 + 0.5 * size);
  }

  shockwave(x, y, color = 0xffffff, scaleTo = 1) {
    const r = this.scene.add.image(x, y, 'ring')
      .setDepth(45).setBlendMode(Phaser.BlendModes.ADD).setTint(color)
      .setScale(0.08).setAlpha(0.9);
    this.scene.tweens.add({
      targets: r, scale: scaleTo * 1.6, alpha: 0, duration: 380,
      ease: 'Cubic.easeOut', onComplete: () => r.destroy(),
    });
  }

  splashAt(x, y) { this.splash.explode(10, x, y); }

  popup(x, y, text, { color = '#ffffff', size = 20 } = {}) {
    const t = this.scene.add.text(x, y, text, {
      fontFamily: '"Arial Black", "Segoe UI", sans-serif',
      fontSize: `${size}px`, color, fontStyle: 'italic',
      stroke: '#05030f', strokeThickness: 4,
    }).setOrigin(0.5).setDepth(50).setScale(0.4);
    this.scene.tweens.add({
      targets: t, scale: 1, y: y - 46, alpha: { from: 1, to: 0 },
      duration: 750, ease: 'Cubic.easeOut', onComplete: () => t.destroy(),
    });
  }

  shake(duration, intensity) { this.cam.shake(duration, intensity); }
  flash(color, duration) { this.cam.flash(duration, (color >> 16) & 255, (color >> 8) & 255, color & 255); }

  // Punch the zoom: negative = zoom out (bomb), positive = zoom in (death cinematic).
  punch(amount) { this.zoomPunch += amount; }

  update(dt) {
    // gentle easing: the zoom should glide (boosts, canyon pinches), while
    // deliberate punches (bombs, death) still land sharp via zoomPunch
    this.zoomBase = damp(this.zoomBase, this.zoomTarget, 1.8, dt);
    this.zoomPunch = damp(this.zoomPunch, 0, 3.4, dt);
    return clamp(this.zoomBase + this.zoomPunch, 0.78, 1.5);
  }
}