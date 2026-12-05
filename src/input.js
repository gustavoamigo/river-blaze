// Input: keyboard, touch buttons and gamepad, merged into one snapshot per frame.
// Every gesture also wakes the AudioContext (browsers require a user gesture for sound).

import { audio } from './audio.js';

export const held = { left: false, right: false, up: false, down: false, fire: false };

let bombQueued = false;
let pauseQueued = false;
let muteQueued = false;

const KEYMAP = {
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
  ArrowUp: 'up', KeyW: 'up',
  ArrowDown: 'down', KeyS: 'down',
  Space: 'fire',
};

const PREVENT = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space']);

window.addEventListener('keydown', (e) => {
  audio.ensure();
  const k = KEYMAP[e.code];
  if (k) { held[k] = true; if (PREVENT.has(e.code)) e.preventDefault(); }
  if (e.code === 'KeyB' || e.code === 'KeyX') bombQueued = true;
  if (e.code === 'KeyP' || e.code === 'Escape') pauseQueued = true;
  if (e.code === 'KeyM') muteQueued = true;
});
window.addEventListener('keyup', (e) => {
  const k = KEYMAP[e.code];
  if (k) held[k] = false;
});
window.addEventListener('blur', () => { for (const k in held) held[k] = false; });
window.addEventListener('pointerdown', () => audio.ensure());

// ---- touch buttons ----
function bindHold(id, prop) {
  const el = document.getElementById(id);
  if (!el) return;
  const on = (e) => { e.preventDefault(); audio.ensure(); held[prop] = true; el.classList.add('held'); };
  const off = (e) => { e.preventDefault(); held[prop] = false; el.classList.remove('held'); };
  el.addEventListener('pointerdown', on);
  el.addEventListener('pointerup', off);
  el.addEventListener('pointercancel', off);
  el.addEventListener('pointerleave', off);
}
bindHold('t-left', 'left');
bindHold('t-right', 'right');
bindHold('t-fire', 'fire');
{
  const el = document.getElementById('t-bomb');
  if (el) el.addEventListener('pointerdown', (e) => { e.preventDefault(); audio.ensure(); bombQueued = true; });
}

// Show touch controls on coarse pointers (phones/tablets), hide them on desktop.
if (window.matchMedia('(pointer: coarse)').matches) {
  document.getElementById('touch')?.classList.remove('hidden');
}

// ---- gamepad ----
const gp = { left: false, right: false, up: false, down: false, fire: false };
let gpBombPrev = false, gpPausePrev = false;
let gpBombEdge = false, gpPauseEdge = false;

function pollGamepad() {
  gpBombEdge = false; gpPauseEdge = false;
  if (!navigator.getGamepads) return;
  for (const p of navigator.getGamepads()) {
    if (!p || !p.connected) continue;
    const ax = p.axes[0] || 0;
    const ay = p.axes[1] || 0;
    gp.left = ax < -0.35 || !!p.buttons[14]?.pressed;
    gp.right = ax > 0.35 || !!p.buttons[15]?.pressed;
    gp.up = ay < -0.5 || !!p.buttons[12]?.pressed;
    gp.down = ay > 0.5 || !!p.buttons[13]?.pressed;
    gp.fire = !!p.buttons[0]?.pressed || !!p.buttons[2]?.pressed || !!p.buttons[7]?.pressed;
    const bomb = !!p.buttons[1]?.pressed || !!p.buttons[5]?.pressed;
    const pause = !!p.buttons[9]?.pressed;
    if (bomb && !gpBombPrev) gpBombEdge = true;
    if (pause && !gpPausePrev) gpPauseEdge = true;
    gpBombPrev = bomb; gpPausePrev = pause;
    if (gp.left || gp.right || gp.fire || bomb || pause) audio.ensure();
  }
}

// Call once per frame from the scene; returns the merged command snapshot.
export function readInput() {
  pollGamepad();
  const bomb = bombQueued || gpBombEdge;
  const pause = pauseQueued || gpPauseEdge;
  const mute = muteQueued;
  bombQueued = false; pauseQueued = false; muteQueued = false;
  return {
    left: held.left || gp.left,
    right: held.right || gp.right,
    up: held.up || gp.up,
    down: held.down || gp.down,
    fire: held.fire || gp.fire,
    bomb, pause, mute,
  };
}