// The game scene: state machine (attract → countdown → play → dying → gameover),
// the player jet, enemies, weapons, fuel, zones, collisions, camera and scoring.

import { Phaser } from './phaser.js';
import { VIEW, WORLD, CHUNK_H, THEMES, RiverPath, ChunkManager } from './river.js';
import { makeTextures, bridgeTexture } from './entities.js';
import { Fx } from './fx.js';
import { Hud } from './hud.js';
import { readInput } from './input.js';
import { audio } from './audio.js';
import { clamp, damp, mulberry32, rand, randInt, pick, chance } from './util.js';

const SCORE = { boat: 30, heli: 60, ejet: 100, tank: 50, gunship: 800 };
const ZONE_LEN = 3600; // px of canyon per zone

export class GameScene extends Phaser.Scene {
  constructor() { super('game'); }

  create() {
    this.nextChunkKey = 0;
    makeTextures(this);
    this.fx = new Fx(this);
    this.hud = new Hud();
    this.hud.bind({
      onPlay: () => this.startRun(),
      onAgain: () => this.startRun(),
      onTitle: () => this.toTitle(),
      onResume: () => this.togglePause(),
      onQuit: () => this.toTitle(),
    });
    this.hud.showGameplay(false);
    this.hud.showScreen('title');
    this.cam = this.cameras.main;
    this.cam.setBackgroundColor('#05030f');

    // camera bounds used by spawn/cull logic (set every frame in applyCamera)
    this.camTop = -VIEW.h; this.camBottom = 0;

    try { this.best = +(localStorage.getItem('riverblaze.best') || 0) || 0; } catch { this.best = 0; }
    this.hud.setHigh(this.best);

    this.rng = mulberry32(this.newSeed());
    this.resetWorld(true);

    document.addEventListener('visibilitychange', () => {
      if (document.hidden && (this.state === 'play' || this.state === 'countdown')) this.togglePause();
    });
    window.addEventListener('blur', () => {
      if (this.state === 'play' || this.state === 'countdown') this.togglePause();
    });
  }

  newSeed() { return ((Date.now() ^ (Math.random() * 0xffffffff)) >>> 0) % 1000000 | 1; }

  // ---------------------------------------------------------------- world setup

  resetWorld(attract) {
    // tear down the previous run
    for (const list of [this.bullets, this.shots, this.ebombs, this.bridges, this.pads, this.depots, this.enemies]) {
      for (const o of list || []) { o.spr?.destroy(); o.rotor?.destroy(); o.glow?.destroy(); }
    }
    this.fx.detachTrail();
    this.jet?.destroy();
    if (this.chunksM) { for (const c of this.chunksM.chunks) this.chunksM.drop(c); }

    this.river = new RiverPath(this.rng);
    this.themeIdx = 0;
    this.chunksM = new ChunkManager(this);
    this.chunksM.reset(this.river, () => THEMES[this.themeIdx % THEMES.length]);
    this.fx.setAccent(THEMES[0].accent);
    this.fx.detachTrail();
    this.fx.speedLines(false);

    this.bullets = []; this.enemies = []; this.shots = []; this.ebombs = [];
    this.bridges = []; this.pads = []; this.depots = [];

    this.score = 0; this.combo = 1; this.comboT = 0; this.kills = 0;
    this.lives = 5; this.bombs = 3; this.fuel = 100;
    this.dist = 0; this.speed = 0; this.boostT = 0;
    this.nextZoneAt = ZONE_LEN; this.zoneCount = 0;
    this.nextBridgeY = -2400;
    this.plainHinted = false;
    this.cineT = 0;
    this.fireCd = 0; this.jetTimer = rand(this.rng, 8, 13); this.ambientT = 1;
    this.lastCountN = 99;
    this.deathT = 0; this.deathCause = '';
    this.countdownT = 0;
    this.attractY = 0;
    this.timeNow = 0;

    this.player = { x: VIEW.w / 2, y: 0, vx: 0, invuln: 0 };
    this.jet = this.add.image(this.player.x, this.player.y, 'jet').setDepth(25).setVisible(!attract);

    this.state = attract ? 'attract' : 'idle';

    this.hud.setScore(0); this.hud.setLives(this.lives); this.hud.setBombs(this.bombs);
    this.hud.setFuel(100); this.hud.setCombo(1); this.hud.setBoss(null);
    this.hud.setZone(THEMES[0].name); this.hud.setDist(0);
  }

  startRun() {
    audio.ensure(); audio.ui();
    this.rng = mulberry32(this.newSeed());
    this.resetWorld(false);
    this.jet.setVisible(true);
    this.fx.attachTrail(this.jet);
    audio.engineStart();
    this.state = 'countdown';
    this.countdownT = 3.0;
    this.hud.showScreen(null);
    this.hud.showGameplay(true);
    this.hud.banner('GET READY', 'refuel at the green depots', 2600);
  }

  toTitle() {
    audio.musicStop();
    audio.engineStop();
    this.rng = mulberry32(this.newSeed());
    this.resetWorld(true);
    this.hud.showGameplay(false);
    this.hud.showScreen('title');
    this.hud.countdown(null);
    this.hud.hideBanner();
  }

  togglePause() {
    if (this.state === 'play' || this.state === 'countdown') {
      this.pausedFrom = this.state;
      this.state = 'pause';
      audio.musicStop();
      this.fx.speedLines(false);
      this.hud.showScreen('pause');
    } else if (this.state === 'pause') {
      this.state = this.pausedFrom || 'play';
      audio.musicStart();
      this.hud.showScreen(null);
    }
  }

  // ---------------------------------------------------------------- main loop

  update(time, rawDelta) {
    const dtReal = Math.min(rawDelta / 1000, 0.05);
    this.timeNow = time;
    const cmd = readInput();
    if (cmd.mute) this.hud.setMutedIcon(audio.toggleMute());
    audio.pump();
    if (cmd.pause) this.togglePause();

    // slow motion while dying / after the final explosion
    const dt = (this.state === 'dying' || this.state === 'gameover') ? dtReal * 0.5 : dtReal;

    switch (this.state) {
      case 'attract': this.updateAttract(dt); break;
      case 'countdown': this.updateCountdown(dt); break;
      case 'play': this.updatePlay(dt, cmd); break;
      case 'dying': this.updateDying(dt); break;
      case 'gameover': this.updateGameover(dt); break;
      default: break; // 'pause' and 'idle' freeze the world
    }

    const z = this.fx.update(dtReal);
    this.applyCamera(z);

    if (this.state === 'play' || this.state === 'dying' || this.state === 'countdown') {
      this.hud.setFuel(this.fuel);
      this.hud.setDist(this.dist);
    }
  }

  applyCamera(z) {
    const cam = this.cam;
    cam.setZoom(z);
    const visW = VIEW.w / z, visH = VIEW.h / z;
    let fx0, fy0, frac;
    if (this.state === 'attract') {
      fx0 = VIEW.w / 2 + Math.sin(this.attractY * 0.002) * 70;
      fy0 = this.attractY;
      frac = 0.5;
    } else {
      fx0 = this.player.x + this.player.vx * 0.12;
      fy0 = this.player.y;
      // landscape gives height to spare: push the jet lower for more look-ahead
      frac = VIEW.w > VIEW.h ? 0.8 : 0.72;
    }
    const sx = clamp(fx0 - visW / 2, WORLD.x0, WORLD.x0 + WORLD.w - visW);
    const sy = fy0 - visH * frac;
    cam.setScroll(sx, sy);
    this.camTop = sy; this.camBottom = sy + visH;
    this.camLeft = sx; this.camRight = sx + visW;
  }

  ensureWorld() {
    this.river.extend(this.camTop - 3000);
    this.chunksM.ensure(this.camTop - 1500, (chunk) => this.spawnChunkContent(chunk));
    this.chunksM.recycle(this.camBottom + 800);
    this.chunksM.verify(); // rebuild anything whose textures went missing mid-flight
  }

  // ---------------------------------------------------------------- attract mode

  updateAttract(dt) {
    this.attractY -= 135 * dt;
    this.ensureWorld();
    this.ambientT -= dt;
    if (this.ambientT <= 0) {
      this.ambientT = rand(this.rng, 2.5, 5);
      this.spawnEnemy(pick(this.rng, ['boat', 'boat', 'heli']), this.camTop - 80);
    }
    this.updateEnemies(dt);
    this.fx.zoomTarget = 1.03 + Math.sin(this.attractY * 0.004) * 0.05;
  }

  // ---------------------------------------------------------------- countdown

  updateCountdown(dt) {
    this.ensureWorld();
    this.updateEnemies(dt);
    this.countdownT -= dt;
    const n = Math.ceil(this.countdownT);
    if (n !== this.lastCountN && n > 0) {
      this.lastCountN = n;
      this.hud.countdown(String(n));
      audio.ui();
    }
    this.jet.setPosition(this.player.x, this.player.y);
    if (this.countdownT <= 0) {
      this.hud.countdown(null);
      this.state = 'play';
      this.hud.banner('GO!', '', 700);
      audio.musicStart();
    }
  }

  // ---------------------------------------------------------------- gameplay

  updatePlay(dt, cmd) {
    const p = this.player;
    this.ensureWorld();

    // ---- steering ----
    const ax = (cmd.right ? 1 : 0) - (cmd.left ? 1 : 0);
    p.vx = damp(p.vx, ax * 340, ax !== 0 ? 9 : 5.5, dt);
    p.x += p.vx * dt;

    // ---- throttle: a gentler ramp than an arcade cabinet from 1982 ----
    let speed = 160 + clamp(this.dist * 0.006, 0, 90);
    let boosting = false;
    if (cmd.up && this.fuel > 0) boosting = true;
    if (this.boostT > 0) { this.boostT -= dt; boosting = true; }
    if (cmd.down) speed *= 0.55;
    if (boosting) speed *= 1.4;
    this.speed = speed;
    p.y -= speed * dt;
    this.dist = Math.max(this.dist, -p.y);

    // ---- feel: tilt, trail, camera zoom ----
    this.jet.setPosition(p.x, p.y);
    this.jet.setRotation(damp(this.jet.rotation, clamp(p.vx / 340, -1, 1) * 0.42, 12, dt));
    this.fx.trail.setFrequency(boosting ? 8 : 16);

    // ---- fuel: the tank lasts a good long while ----
    this.fuel = clamp(this.fuel - (2.2 + (boosting ? 1.6 : 0)) * dt, 0, 100);
    if (this.fuel <= 0) { this.die('fuel'); return; }
    if (this.fuel < 25) audio.alarm();

    // ---- invulnerability blink ----
    if (p.invuln > 0) {
      p.invuln -= dt;
      this.jet.setAlpha(Math.sin(this.timeNow * 0.03) > 0 ? 0.35 : 1);
    } else this.jet.setAlpha(1);

    // ---- weapons ----
    this.fireCd -= dt;
    if (cmd.fire && this.fireCd <= 0) this.fire();
    if (cmd.bomb) this.useBomb();

    // ---- combo decay ----
    if (this.comboT > 0) {
      this.comboT -= dt;
      if (this.comboT <= 0 && this.combo > 1) { this.combo = 1; this.hud.setCombo(1); }
    }

    // ---- world interactions ----
    const s = this.river.sample(p.y);

    // canyon pinch: zoom in for a breathless feel when threading narrow water
    let zoomTarget = 1;
    if (s.hw < 95 && Math.abs(p.x - s.cx) < s.hw - 12) zoomTarget = 1.07;
    if (boosting) zoomTarget = Math.min(zoomTarget, 0.9);
    // zone-transition breath: a slow eased pull-out, never a snap
    if (this.cineT > 0) { this.cineT -= dt; zoomTarget = Math.min(zoomTarget, 0.94); }
    this.fx.zoomTarget = zoomTarget;
    this.fx.speedLines(boosting || this.boostT > 0);

    // The plain beyond the banks is flyable — it's a jet, not a boat. Terrain flight
    // costs extra fuel (turbulence) and kicks up dust, but it doesn't kill you.
    // Targets, depots and pads all live on the river, so staying over water pays.
    if (Math.abs(p.x - s.cx) > s.hw - 6) {
      this.fuel = clamp(this.fuel - 1.5 * dt, 0, 100);
      if (chance(this.rng, dt * 8)) this.fx.smoke.explode(1, p.x + rand(this.rng, -14, 14), p.y + 18);
      if (!this.plainHinted) {
        this.plainHinted = true;
        this.hud.banner('TERRAIN FLIGHT', 'the plain is safe — but fuel burns faster and targets live on the river', 2800);
      }
    }
    // hard world edge (the canyon ends somewhere!)
    p.x = clamp(p.x, WORLD.x0 + 26, WORLD.x0 + WORLD.w - 26);

    // islands and bridges are solid — except while respawning invulnerable,
    // otherwise a respawn on top of one would death-loop with no way to deviate
    if (p.invuln <= 0) {
      for (const isl of this.chunksM.islandsIn(p.y - 70, p.y + 70)) {
        const dx = p.x - isl.x, dy = p.y - isl.y;
        if (dx * dx + dy * dy < (isl.r + 8) * (isl.r + 8)) { this.crash('island'); return; }
      }

      for (const br of this.bridges) {
        if (br.hp > 0 && Math.abs(p.y - br.y) < 20 && Math.abs(p.x - br.x) < br.w / 2 + 8) {
          this.crash('bridge'); return;
        }
      }
    }

    // boost pads
    for (const pad of this.pads) {
      if (!pad.used && Math.abs(p.x - pad.x) < 28 && Math.abs(p.y - pad.y) < 40) {
        pad.used = true;
        pad.spr.setAlpha(0.25);
        this.boostT = 1.7;
        audio.whoosh();
        this.fx.splashAt(pad.x, pad.y);
        this.addScore(20, pad.x, pad.y);
      }
    }

    // fuel depots: hover over one to refill
    let refuelling = false;
    for (const d of this.depots) {
      if (Math.abs(p.x - d.x) < 46 && Math.abs(p.y - d.y) < 24) {
        refuelling = true;
        this.fuel = clamp(this.fuel + 34 * dt, 0, 100);
        audio.refuelTick();
        this.fx.refuel.explode(2, p.x + rand(this.rng, -18, 18), p.y + 14);
      }
    }

    this.updateBullets(dt);
    this.updateEnemies(dt);
    this.updateShots(dt);
    this.updateEbombs(dt);
    this.cullStatics();

    // enemy contact
    if (p.invuln <= 0) {
      for (const e of this.enemies) {
        const dx = p.x - e.x, dy = p.y - e.y;
        const r = e.r + 10;
        if (dx * dx + dy * dy < r * r) {
          this.killEnemy(e, false);
          this.crash('enemy');
          return;
        }
      }
    }

    // timed enemy-jet flybys keep the sky busy
    this.jetTimer -= dt;
    if (this.jetTimer <= 0) {
      const diff = clamp(this.dist / 20000, 0, 1);
      this.jetTimer = rand(this.rng, 8, 13) - diff * 2;
      this.spawnCrossJet();
    }

    // zone progression
    if (this.dist > this.nextZoneAt) this.nextZone();
  }

  // ---------------------------------------------------------------- weapons

  fire() {
    const p = this.player;
    this.fireCd = 0.115;
    this.bullets.push({
      x: p.x, y: p.y - 26, vy: -(760 + this.speed * 0.5),
      spr: this.add.image(p.x, p.y - 26, 'bullet').setDepth(22).setTint(0x9fe8ff),
    });
    audio.shoot();
    this.fx.accent?.explode(2, p.x, p.y - 30);
  }

  useBomb() {
    if (this.bombs <= 0) {
      this.fx.popup(this.player.x, this.player.y - 50, 'NO BOMBS!', { color: '#ff2d55', size: 16 });
      audio.hitmark();
      return;
    }
    this.bombs--;
    this.hud.setBombs(this.bombs);
    audio.bombBig();
    this.fx.flash(0xffffff, 150);
    this.fx.shake(650, 0.032);          // the whole canyon shakes
    this.fx.punch(-0.22);              // dramatic zoom-out
    this.fx.shockwave(this.player.x, this.player.y, 0xffd23e, 3.4);
    this.fx.shockwave(this.player.x, this.player.y, 0xff5a1f, 2.2);

    // everything enemy on screen goes up
    for (const e of [...this.enemies]) this.killEnemy(e, true);
    for (const sh of this.shots) { this.fx.explosion(sh.x, sh.y, { size: 0.4 }); sh.spr.destroy(); }
    this.shots.length = 0;
    for (const b of this.ebombs) { b.spr.destroy(); }
    this.ebombs.length = 0;
    for (const br of [...this.bridges]) {
      if (br.hp > 0 && br.y > this.camTop - 200 && br.y < this.camBottom + 200) this.blowBridge(br);
    }
  }

  fireShot(x, y, tx, ty, speed) {
    const dx = tx - x, dy = ty - y;
    const d = Math.max(1, Math.hypot(dx, dy));
    this.shots.push({
      x, y, vx: (dx / d) * speed, vy: (dy / d) * speed, life: 4,
      spr: this.add.image(x, y, 'shell').setDepth(21).setBlendMode(Phaser.BlendModes.ADD),
    });
    audio.hitmark();
  }

  dropBomb(e) {
    this.ebombs.push({
      x: e.x, y: e.y + 12, vy: 90,
      targetY: this.player.y - 120,
      spr: this.add.image(e.x, e.y + 12, 'bomb').setDepth(21),
    });
    audio.bombWhistle();
  }

  updateBullets(dt) {
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      b.y += b.vy * dt;
      b.spr.setPosition(b.x, b.y);
      let dead = b.y < this.camTop - 120;

      if (!dead) {
        for (const e of this.enemies) {
          const dx = b.x - e.x, dy = b.y - e.y;
          const r = e.r + 7;
          if (dx * dx + dy * dy < r * r) {
            e.hp--;
            dead = true;
            this.fx.accent?.explode(4, b.x, b.y);
            audio.hitmark();
            if (e.hp <= 0) this.killEnemy(e, false);
            else {
              // white hit-flash, then back to the enemy's base tint
              e.spr.setTintFill(0xffffff);
              this.time.delayedCall(70, () => {
                if (e.spr?.active) e.spr.setTint(e.baseTint ?? 0xffffff);
              });
            }
            break;
          }
        }
      }
      if (!dead) {
        for (const br of this.bridges) {
          if (br.hp > 0 && Math.abs(b.y - br.y) < 16 && Math.abs(b.x - br.x) < br.w / 2 + 10) {
            br.hp--;
            dead = true;
            this.fx.accent?.explode(4, b.x, b.y);
            audio.hitmark();
            if (br.hp <= 0) this.blowBridge(br);
            break;
          }
        }
      }
      if (dead) { b.spr.destroy(); this.bullets.splice(i, 1); }
    }
  }

  updateShots(dt) {
    const p = this.player;
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const sh = this.shots[i];
      sh.life -= dt;
      sh.x += sh.vx * dt;
      sh.y += sh.vy * dt;
      sh.spr.setPosition(sh.x, sh.y);
      let dead = sh.life <= 0 || sh.y > this.camBottom + 150 || sh.x < -150 || sh.x > VIEW.w + 150;
      if (!dead && p.invuln <= 0) {
        const dx = p.x - sh.x, dy = p.y - sh.y;
        if (dx * dx + dy * dy < 14 * 14) { this.crash('shot'); dead = true; }
      }
      if (dead) {
        if (sh.life <= 0) this.fx.splashAt(sh.x, sh.y);
        sh.spr.destroy();
        this.shots.splice(i, 1);
      }
    }
  }

  updateEbombs(dt) {
    const p = this.player;
    for (let i = this.ebombs.length - 1; i >= 0; i--) {
      const b = this.ebombs[i];
      b.vy += 300 * dt;
      b.y += b.vy * dt;
      b.x = damp(b.x, p.x, 0.35, dt); // lazy guidance — juke it!
      b.spr.setPosition(b.x, b.y).setRotation(Math.sin(this.timeNow * 0.02) * 0.2);
      let dead = false;
      if (p.invuln <= 0) {
        const dx = p.x - b.x, dy = p.y - b.y;
        if (dx * dx + dy * dy < 20 * 20) { dead = true; this.explodeBomb(b); this.crash('bomb'); }
      }
      if (!dead && b.y >= b.targetY) { dead = true; this.explodeBomb(b); }
      if (dead) { b.spr.destroy(); this.ebombs.splice(i, 1); }
    }
  }

  explodeBomb(b) {
    audio.explosion(1.1);
    this.fx.explosion(b.x, b.y, { size: 1.2 });
    this.fx.shake(240, 0.016);  // enemy bombs shake the screen too
    this.fx.punch(-0.05);
    const s = this.river.sample(b.y);
    if (Math.abs(b.x - s.cx) < s.hw) this.fx.splashAt(b.x, b.y);
    // splash damage to the player
    const p = this.player;
    if (this.state === 'play' && p.invuln <= 0) {
      const dx = p.x - b.x, dy = p.y - b.y;
      if (dx * dx + dy * dy < 56 * 56) this.crash('bomb');
    }
  }

  // ---------------------------------------------------------------- enemies

  spawnChunkContent(chunk) {
    const top = chunk.top, bottom = top + CHUNK_H;
    const dist = -top;
    const diff = clamp(dist / 20000, 0, 1);
    if (dist < 1400) return; // a calm stretch to learn the controls

    if (chance(this.rng, 0.5)) this.addPad(rand(this.rng, top + 100, bottom - 100));
    if (chance(this.rng, 0.15 + diff * 0.12)) this.addPad(rand(this.rng, top + 100, bottom - 100));

    const depotP = 0.55 + (this.fuel < 45 ? 0.3 : 0);
    if (chance(this.rng, depotP)) this.addDepot(rand(this.rng, top + 150, bottom - 150));

    if (this.nextBridgeY > top && this.nextBridgeY <= bottom && dist > 1600) {
      this.addBridge(this.nextBridgeY);
      this.nextBridgeY -= rand(this.rng, 3200, 5000);
    }

    const count = randInt(this.rng, 2, 2 + Math.round(diff * 3));
    for (let i = 0; i < count; i++) {
      this.spawnEnemy(this.pickEnemyKind(dist), rand(this.rng, top + 60, bottom - 60));
    }
  }

  pickEnemyKind(dist) {
    const r = this.rng();
    if (dist < 1800) return 'boat';
    if (dist < 3200) return r < 0.65 ? 'boat' : 'heli';
    if (dist < 6000) return r < 0.55 ? 'boat' : 'heli'; // no snipers until you're warmed up
    return r < 0.35 ? 'boat' : r < 0.6 ? 'heli' : r < 0.8 ? 'tank' : 'boat';
  }

  spawnEnemy(kind, y) {
    const s = this.river.sample(y);
    const diff = clamp(this.dist / 20000, 0, 1);
    let e;
    if (kind === 'boat') {
      const x = s.cx + rand(this.rng, -0.6, 0.6) * (s.hw - 26);
      e = { kind, x, y, vx: pick(this.rng, [-1, 1]) * rand(this.rng, 55, 115) * (1 + diff * 0.5), hp: 1, r: 20, cd: rand(this.rng, 2.5, 4.5) };
      e.spr = this.add.image(x, y, 'boat').setDepth(20);
    } else if (kind === 'heli') {
      const x = s.cx + rand(this.rng, -0.5, 0.5) * (s.hw - 30);
      e = { kind, x, y, baseY: y, seed: rand(this.rng, 0, 9), hp: 2, r: 20, cd: rand(this.rng, 3, 5) };
      e.spr = this.add.image(x, y, 'heli').setDepth(20);
      e.rotor = this.add.image(x, y - 12, 'rotor').setDepth(21).setAlpha(0.9);
    } else if (kind === 'tank') {
      const side = pick(this.rng, [-1, 1]);
      const x = s.cx + side * (s.hw + rand(this.rng, 46, 95));
      e = { kind, x, y, hp: 2, r: 18, cd: rand(this.rng, 2, 4) };
      e.spr = this.add.image(x, y, 'tank').setDepth(20);
    } else return;
    this.enemies.push(e);
  }

  spawnCrossJet() {
    const dir = chance(this.rng, 0.5) ? 1 : -1;
    const y = this.camTop - 60;
    const e = {
      kind: 'ejet', x: dir > 0 ? -60 : VIEW.w + 60, y,
      vx: dir * rand(this.rng, 330, 470), hp: 1, r: 18, cd: 99,
    };
    e.spr = this.add.image(e.x, y, 'ejet').setDepth(20).setTint(0xffb347)
      .setRotation(dir > 0 ? Math.PI / 2 : -Math.PI / 2);
    e.baseTint = 0xffb347;
    this.enemies.push(e);
  }

  spawnGunship() {
    const y = this.player.y - 1500;
    const s = this.river.sample(y);
    const hp = 8 + this.zoneCount * 3;
    const e = {
      kind: 'gunship', x: s.cx, y, hp, maxHp: hp, r: 42,
      cd: 2.2, bombCd: 3, entering: true,
    };
    e.spr = this.add.image(e.x, y, 'gunship').setDepth(20).setTint(0xdfe4ee);
    e.glow = this.add.image(e.x, y, 'glow').setDepth(19).setTint(0xff2d55)
      .setScale(3).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.5);
    this.enemies.push(e);
    this.hud.banner('⚠ GUNSHIP INBOUND', 'take it down for +800', 1800);
  }

  updateEnemies(dt) {
    const p = this.player;
    const playing = this.state === 'play';
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      const s = this.river.sample(e.y);

      switch (e.kind) {
        case 'boat': {
          e.x += e.vx * dt;
          const lo = s.cx - s.hw + 24, hi = s.cx + s.hw - 24;
          if (e.x < lo) { e.x = lo; e.vx = Math.abs(e.vx); }
          if (e.x > hi) { e.x = hi; e.vx = -Math.abs(e.vx); }
          if (chance(this.rng, dt * 3)) this.fx.splash.explode(1, e.x - Math.sign(e.vx) * 20, e.y + 6);
          if (playing && p.y - e.y > -60 && p.y - e.y < 480) {
            e.cd -= dt;
            if (e.cd <= 0) {
              e.cd = rand(this.rng, 3.2, 5.2);
              this.fireShot(e.x, e.y - 8, p.x, p.y, 190);
            }
          }
          break;
        }
        case 'heli': {
          e.x = damp(e.x, clamp(p.x + Math.sin(this.timeNow * 0.0016 + e.seed) * 50, s.cx - s.hw + 26, s.cx + s.hw - 26), 1.1, dt);
          e.y = e.baseY + Math.sin(this.timeNow * 0.003 + e.seed) * 7;
          e.rotor.setPosition(e.x, e.y - 12);
          e.rotor.rotation += 26 * dt;
          if (playing && p.y - e.y > 40 && p.y - e.y < 480) {
            e.cd -= dt;
            if (e.cd <= 0) {
              e.cd = rand(this.rng, 2.8, 4.4);
              this.dropBomb(e);
            }
          }
          break;
        }
        case 'tank': {
          if (playing) {
            const dy = p.y - e.y;
            if (dy > -240 && dy < 640 && Math.abs(p.x - e.x) < 480) {
              e.spr.setRotation(Math.atan2(dy, p.x - e.x) + Math.PI / 2);
              e.cd -= dt;
              if (e.cd <= 0) {
                e.cd = rand(this.rng, 3.0, 4.6);
                this.fireShot(e.x, e.y - 12, p.x, p.y, 210);
              }
            }
          }
          break;
        }
        case 'ejet': {
          e.x += e.vx * dt;
          if (chance(this.rng, dt * 8)) this.fx.sparks.explode(1, e.x - Math.sign(e.vx) * 20, e.y);
          break;
        }
        case 'gunship': {
          if (e.entering) {
            e.y = damp(e.y, p.y - 540, 1.4, dt);
            if (Math.abs(e.y - (p.y - 540)) < 30) e.entering = false;
          } else {
            e.y = damp(e.y, p.y - 520, 2, dt);
            e.x = damp(e.x, clamp(p.x + Math.sin(this.timeNow * 0.001) * 150, 80, VIEW.w - 80), 1.4, dt);
            if (playing) {
              e.cd -= dt;
              if (e.cd <= 0) {
                e.cd = rand(this.rng, 2.0, 2.8);
                for (const spread of [-0.22, 0, 0.22]) {
                  const dx = p.x - e.x, dy = p.y - e.y;
                  const a = Math.atan2(dy, dx) + spread;
                  this.shots.push({
                    x: e.x, y: e.y + 20, vx: Math.cos(a) * 230, vy: Math.sin(a) * 230, life: 4,
                    spr: this.add.image(e.x, e.y + 20, 'shell').setDepth(21)
                      .setTint(0xff8f6e).setBlendMode(Phaser.BlendModes.ADD),
                  });
                }
                audio.hitmark();
              }
              e.bombCd -= dt;
              if (e.bombCd <= 0) { e.bombCd = rand(this.rng, 3.4, 4.8); this.dropBomb(e); }
            }
          }
          e.glow.setPosition(e.x, e.y).setAlpha(0.4 + Math.sin(this.timeNow * 0.008) * 0.15);
          break;
        }
      }

      e.spr.setPosition(e.x, e.y);
      if (e.kind === 'gunship') e.spr.setRotation(Math.sin(this.timeNow * 0.002) * 0.05);

      // cull far below the camera (or off-screen side to side for flybys)
      if (e.y > this.camBottom + 500 || (e.kind === 'ejet' && (e.x < -140 || e.x > VIEW.w + 140))) {
        if (e.kind === 'gunship') this.hud.setBoss(null);
        this.destroyEnemy(i);
      }
    }

    // boss health bar
    const boss = this.enemies.find((e) => e.kind === 'gunship');
    this.hud.setBoss(boss ? boss.hp / boss.maxHp : null);
  }

  killEnemy(e, byBomb) {
    const idx = this.enemies.indexOf(e);
    if (idx < 0) return;
    const base = SCORE[e.kind] || 50;
    const gained = base * this.combo;
    this.addScore(gained, e.x, e.y);
    this.kills++;

    const size = e.kind === 'gunship' ? 2.6 : e.kind === 'heli' ? 1.1 : 0.9;
    audio.explosion(size);
    this.fx.explosion(e.x, e.y, { size });
    if (e.kind === 'gunship') {
      this.fx.shake(450, 0.025);
      this.fx.punch(0.1);
      this.hud.banner('GUNSHIP DOWN! +800', '', 1400);
      this.bombs = Math.min(5, this.bombs + 1);
      this.hud.setBombs(this.bombs);
      audio.bombGain();
    }
    if (this.kills > 0 && this.kills % 10 === 0) {
      this.bombs = Math.min(5, this.bombs + 1);
      this.hud.setBombs(this.bombs);
      this.fx.popup(e.x, e.y - 30, 'BOMB +1 💣', { color: '#ffd23e', size: 16 });
      audio.bombGain();
    }

    // combo chain
    this.comboT = 3.5;
    if (this.combo < 8) { this.combo++; this.hud.setCombo(this.combo); }

    if (e.kind === 'gunship') this.hud.setBoss(null);
    this.destroyEnemy(idx);
  }

  destroyEnemy(idx) {
    const e = this.enemies[idx];
    e.spr.destroy();
    e.rotor?.destroy();
    e.glow?.destroy();
    this.enemies.splice(idx, 1);
  }

  blowBridge(br) {
    br.hp = 0;
    audio.explosion(1.4);
    this.fx.explosion(br.x, br.y, { size: 1.8 });
    this.fx.shake(380, 0.02);
    this.fx.punch(-0.08);
    this.addScore(150 * this.combo, br.x, br.y);
    br.spr.setTint(0x553322).setAlpha(0.6);
    this.time.delayedCall(600, () => {
      this.tweens.add({ targets: br.spr, alpha: 0, duration: 400, onComplete: () => br.spr.destroy() });
    });
  }

  // ---------------------------------------------------------------- statics (pads/depots/bridges)

  addPad(y) {
    const s = this.river.sample(y);
    const x = s.cx + rand(this.rng, -0.5, 0.5) * (s.hw - 30);
    const spr = this.add.image(x, y, 'pad').setDepth(8).setAlpha(0.9);
    this.tweens.add({ targets: spr, alpha: { from: 0.55, to: 0.95 }, duration: 500, yoyo: true, repeat: -1 });
    this.pads.push({ x, y, spr, used: false });
  }

  addDepot(y) {
    const s = this.river.sample(y);
    const x = s.cx + rand(this.rng, -0.4, 0.4) * (s.hw - 44);
    const glow = this.add.image(x, y, 'glow').setDepth(7).setTint(0x39ff9e)
      .setScale(2.4).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.55);
    this.tweens.add({ targets: glow, alpha: 0.25, scale: 2.9, duration: 700, yoyo: true, repeat: -1 });
    const spr = this.add.image(x, y, 'depot').setDepth(8);
    this.depots.push({ x, y, spr, glow });
  }

  addBridge(y) {
      const s = this.river.sample(y);
      const w = s.hw * 2;
      const spr = this.add.image(s.cx, y, bridgeTexture(this, w)).setDepth(10);
      this.bridges.push({ x: s.cx, y, w, hp: 2, spr });
  }

  cullStatics() {
    const y = this.camBottom + 600;
    for (let i = this.pads.length - 1; i >= 0; i--) {
      if (this.pads[i].y > y) { this.pads[i].spr.destroy(); this.pads.splice(i, 1); }
    }
    for (let i = this.depots.length - 1; i >= 0; i--) {
      if (this.depots[i].y > y) {
        this.depots[i].spr.destroy(); this.depots[i].glow.destroy();
        this.depots.splice(i, 1);
      }
    }
    for (let i = this.bridges.length - 1; i >= 0; i--) {
      if (this.bridges[i].y > y) { this.bridges[i].spr.destroy(); this.bridges.splice(i, 1); }
    }
  }

  // ---------------------------------------------------------------- death & zones

  crash(cause) { this.die(cause); }

  die(cause) {
    if (this.state !== 'play') return;
    this.state = 'dying';
    this.deathT = 1.25;
    this.deathCause = cause;
    this.lives--;
    this.hud.setLives(this.lives);
    this.combo = 1; this.hud.setCombo(1);
    audio.explosion(1.6);
    audio.engineStop(0.3);
    this.fx.detachTrail();
    this.fx.speedLines(false);
    const p = this.player;
    this.fx.explosion(p.x, p.y, { size: 2.2 });
    this.fx.shake(550, 0.03);
    this.fx.flash(0xff5a1f, 170);
    this.fx.punch(0.32); // slow cinematic zoom-in on the wreck
    if (cause === 'fuel') {
      // engine out: spiral down in smoke
      this.jet.setAlpha(1);
    } else {
      this.jet.setVisible(false);
    }
  }

  updateDying(dt) {
    this.ensureWorld();
    this.updateEnemies(dt);
    this.deathT -= dt;
    if (this.deathCause === 'fuel') {
      const j = this.jet;
      j.y += 160 * dt;
      j.x += Math.sin(this.deathT * 9) * 60 * dt;
      j.rotation += 7 * dt;
      this.fx.smoke.explode(2, j.x, j.y);
      if (chance(this.rng, dt * 6)) this.fx.sparks.explode(2, j.x, j.y);
    }
    if (this.deathT <= 0) {
      if (this.lives > 0) this.respawn();
      else this.finish();
    }
  }

  respawn() {
    const p = this.player;
    // Find a safe patch of river: no island, bridge or enemy anywhere near,
    // so respawning never drops you back into the thing that killed you.
    let y = this.camBottom - 140;
    const topLimit = this.camTop + 150;
    for (let tries = 0; tries < 30 && y > topLimit; tries++) {
      const s = this.river.sample(y);
      const islandBad = this.chunksM.islandsIn(y - 170, y + 170)
        .some((i) => Math.hypot(i.x - s.cx, i.y - y) < i.r + 80);
      const bridgeBad = this.bridges.some((b) => b.hp > 0 && Math.abs(b.y - y) < 100);
      const enemyBad = this.enemies.some((e) => Math.hypot(e.x - s.cx, e.y - y) < 190);
      if (!islandBad && !bridgeBad && !enemyBad) break;
      y -= 110; // scan further up-canyon until something is clear
    }
    p.y = y;
    p.x = this.river.sample(p.y).cx;
    p.vx = 0;
    p.invuln = 3.5;
    this.fuel = Math.max(this.fuel, 50); // mercy fuel, so nobody respawns into a dead tank
    this.jet.setVisible(true).setPosition(p.x, p.y).setRotation(0).setAlpha(1);
    this.fx.attachTrail(this.jet);
    audio.engineStart();
    this.state = 'play';
    this.hud.banner('BACK IN THE FIGHT', `${this.lives} jet${this.lives === 1 ? '' : 's'} left`, 1300);
  }

  finish() {
    this.state = 'gameover';
    audio.musicStop();
    audio.gameOver();
    this.hud.showGameplay(false);
    const record = this.score > this.best;
    if (record) {
      this.best = this.score;
      try { localStorage.setItem('riverblaze.best', String(this.best)); } catch { /* ignore */ }
    }
    this.hud.setHigh(this.best);
    this.hud.gameOver({ score: this.score, dist: this.dist, best: this.best, record });
  }

  updateGameover(dt) {
    // let the canyon keep drifting past behind the results screen
    this.player.y -= 55 * dt;
    this.ensureWorld();
    this.updateEnemies(dt);
  }

  nextZone() {
    this.zoneCount++;
    this.themeIdx = this.zoneCount % THEMES.length;
    const th = THEMES[this.themeIdx];
    this.nextZoneAt += ZONE_LEN;
    this.fx.setAccent(th.accent);
    this.addScore(250, this.player.x, this.player.y - 60);
    this.bombs = Math.min(5, this.bombs + 1);
    this.hud.setBombs(this.bombs);
    this.hud.setZone(th.name);
    this.hud.banner(th.name, 'zone bonus +250 · bomb +1 💣', 1900);
    audio.zone();
    this.fx.flash(th.accent, 220);
    this.cineT = 1.6; // gentle breath-wide pull-out as the world changes colour
    // the first zone stays gunship-free so new pilots learn the ropes
    if (this.zoneCount >= 2) this.spawnGunship();
  }

  // ---------------------------------------------------------------- score

  addScore(n, x, y) {
    this.score += n;
    this.hud.setScore(this.score);
    if (x !== undefined) {
      this.fx.popup(x, y, `+${n}`, { color: n >= 150 ? '#ffd23e' : '#ffffff', size: n >= 150 ? 24 : 18 });
    }
  }
}