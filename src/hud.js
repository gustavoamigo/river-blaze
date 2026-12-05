// The HUD and all screens live in the DOM (crisp text, easy buttons); the scene pushes
// state into them each frame.

import { audio } from './audio.js';
import { pad6, km } from './util.js';

const qs = (s) => document.querySelector(s);

export class Hud {
  constructor() {
    this.el = {
      hud: qs('#hud'), score: qs('#score'), high: qs('#high'),
      zone: qs('#zone-name'), fuelWrap: qs('#fuel-wrap'), fuelFill: qs('#fuel-fill'),
      lives: qs('#lives'), bombs: qs('#bombs'), dist: qs('#dist-pill'),
      combo: qs('#combo'), bossBar: qs('#boss-bar'), bossFill: qs('#boss-fill'),
      banner: qs('#banner'), bannerMain: qs('#banner-main'), bannerSub: qs('#banner-sub'),
      count: qs('#count'), mute: qs('#btn-mute'), pauseBtn: qs('#btn-pause'),
      screens: { title: qs('#screen-title'), over: qs('#screen-over'), pause: qs('#screen-pause') },
      titleHigh: qs('#title-high'), overScore: qs('#over-score'), overDist: qs('#over-dist'),
      overHigh: qs('#over-high'), newRecord: qs('#new-record'), overTitle: qs('#over-title'),
    };
    this.bannerTimer = null;
    this.setMutedIcon(audio.muted);
  }

  bind({ onPlay, onAgain, onTitle, onResume, onQuit }) {
    const tap = (el, fn) => el && el.addEventListener('click', () => { audio.ensure(); audio.ui(); fn(); });
    tap(qs('#btn-play'), onPlay);
    tap(qs('#btn-again'), onAgain);
    tap(qs('#btn-title'), onTitle);
    tap(qs('#btn-resume'), onResume);
    tap(qs('#btn-quit'), onQuit);
    this.el.mute?.addEventListener('click', () => {
      audio.ensure();
      this.setMutedIcon(audio.toggleMute());
    });
    this.el.pauseBtn?.addEventListener('click', () => onResume?.());
  }

  showGameplay(on) {
    this.el.hud.classList.toggle('hidden', !on);
    this.el.pauseBtn?.classList.toggle('hidden', !on);
  }

  showScreen(name) {
    for (const [k, el] of Object.entries(this.el.screens)) el.classList.toggle('hidden', k !== name);
  }

  setScore(n) { this.el.score.textContent = pad6(n); }
  setHigh(n) {
    this.el.high.textContent = pad6(n);
    this.el.titleHigh.textContent = pad6(n);
    this.el.overHigh.textContent = pad6(n);
  }
  setZone(name) { this.el.zone.textContent = name; }
  setDist(px) { this.el.dist.textContent = `${km(px)} km`; }

  setFuel(pct) {
    this.el.fuelFill.style.height = `${Math.max(0, Math.min(100, pct))}%`;
    this.el.fuelWrap.classList.toggle('low', pct < 25);
  }

  setLives(n) { this.el.lives.textContent = '🛩'.repeat(Math.max(0, n)) || '—'; }

  setBombs(n) { this.el.bombs.textContent = n; }

  setCombo(n) {
    const show = n >= 2;
    this.el.combo.classList.toggle('hidden', !show);
    if (show) {
      this.el.combo.textContent = `x${n}`;
      this.el.combo.classList.remove('pulse');
      void this.el.combo.offsetWidth; // restart the css animation
      this.el.combo.classList.add('pulse');
    }
  }

  setBoss(hp01) {
    const show = hp01 !== null && hp01 !== undefined;
    this.el.bossBar.classList.toggle('hidden', !show);
    if (show) this.el.bossFill.style.width = `${Math.max(0, hp01 * 100)}%`;
  }

  banner(main, sub = '', ms = 1800) {
    this.el.bannerMain.textContent = main;
    this.el.bannerSub.textContent = sub;
    this.el.banner.classList.remove('hidden');
    clearTimeout(this.bannerTimer);
    if (ms > 0) this.bannerTimer = setTimeout(() => this.el.banner.classList.add('hidden'), ms);
  }
  hideBanner() { clearTimeout(this.bannerTimer); this.el.banner.classList.add('hidden'); }

  countdown(txt) {
    if (txt === null) { this.el.count.classList.add('hidden'); return; }
    this.el.count.textContent = txt;
    this.el.count.classList.remove('hidden', 'pop');
    void this.el.count.offsetWidth;
    this.el.count.classList.add('pop');
  }

  gameOver({ score, dist, best, record }) {
    this.el.overScore.textContent = pad6(score);
    this.el.overDist.textContent = `${km(dist)} km`;
    this.el.newRecord.classList.toggle('hidden', !record);
    this.showScreen('over');
  }

  setMutedIcon(m) { if (this.el.mute) this.el.mute.textContent = m ? '🔇' : '🔊'; }
}