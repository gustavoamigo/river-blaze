# 🔥 River Blaze

A modern, neon-soaked take on the classic river-attack arcade game — fly a jet up an
endless winding canyon, blast boats, helicopters, tanks and gunships, refuel at glowing
depots, blow the bridges and survive longer than your fuel tank allows.

Built with [Phaser 3](https://phaser.io) (vendored). **Every visual is drawn with code and
every sound is synthesized live with WebAudio — there are no asset files at all.**

Play it: open `index.html` through a tiny web server (below), or visit the GitHub Pages
site once it is published.

```bash
python3 tools/serve.py 8765     # then open http://localhost:8765/
npm ci && npm run build         # dist/: the game packed for GitHub Pages
```

## Controls

| | Keys | Touch / mouse | Pad |
| --- | --- | --- | --- |
| Steer | ← → or A / D | ◀ ▶ buttons | stick / d-pad |
| Throttle | ↑ / W boost, ↓ / S brake | auto-throttle | stick up/down, triggers |
| Fire | SPACE (hold) | 🔥 button | A / RT |
| Bomb 💥 | B or X | 💣 button | B / RB |
| Pause | P or ESC | ⏸ button | START |
| Sound on/off | M | 🔊 button | — |

## The exciting bits

- **Dynamic zoom camera** — punches out on bombs and boost pads, breathes in when you
  thread a canyon pinch, and slows into a cinematic zoom-in when you get shot down.
- **Screen-shaking bombs** — enemy helicopters and gunships drop bombs that shake the
  whole canyon; your own bomb (💣) clears the screen with a shockwave, flash and a big
  camera kick.
- **Boost pads** on the water, **fuel depots** to hover over, **bridges** you must blow
  up, islands, tanks on the banks, patrolling boats, bombing helicopters, enemy jet
  flybys and a **gunship boss** every zone.
- **The plain is flyable.** It's a jet: leaving the river never kills you, it just burns
  fuel faster in the turbulence — and the tanks on the banks are happy to snipe you.
- **Adaptive screen** — a wide landscape canyon on desktop, a taller portrait one on
  phones, chosen at boot.
- **Zones** — every 1.4 km the canyon repaints itself: Emerald Canyon → Magma Gulch →
  Azure Night → Vaporwave Dusk (and back), with a zone bonus and a fresh gunship.
- **Combo chains** — kill without pausing and your multiplier climbs to x8.
- **Synthwave soundtrack + engine hum** — scheduled live in WebAudio, pitch-tracked to
  your throttle.

## How the code is organised

Plain ES modules that run as they are — no framework, no build step needed to play.
Phaser 3.90 is vendored (`vendor/`, MIT) and loaded as a classic script (its UMD build
doesn't work with `type="module"` imports, so `src/phaser.js` just reads the global).
Sprites are rasterized from `Graphics` at boot (`src/entities.js`), the river is
generated and baked into recyclable chunks (`src/river.js`), and the camera/FX language
lives in `src/fx.js`. The state machine, spawning and collisions are in `src/scene.js`.

| file | what lives there |
| --- | --- |
| `src/main.js` | Phaser boot config |
| `src/scene.js` | game state machine, player, enemies, weapons, fuel, zones, scoring |
| `src/river.js` | themes, the winding river path, chunk baking & recycling |
| `src/entities.js` | code-drawn sprite textures (jet, boats, helis, gunship, …) |
| `src/fx.js` | particles, explosions, shockwaves, popups, shake/flash, zoom controller |
| `src/audio.js` | WebAudio synth: SFX, engine hum, the music loop |
| `src/hud.js` | DOM heads-up display, screens, banners |
| `src/input.js` | keyboard + touch + gamepad merged into one snapshot |
| `src/util.js` | tiny math helpers, seeded RNG |

## Publishing

`npm run build` writes `dist/` (game modules bundled + minified by esbuild, Phaser and
the HTML/CSS copied). `.github/workflows/pages.yml` builds and deploys `dist/` to GitHub
Pages on every push to `main`.