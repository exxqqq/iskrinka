/* ============================================================
   «Искринка — Ночь в Фонарном лесу»
   2D-аркада на HTML5 Canvas + Web Audio API.
   Учебный проект: собственная концепция, графика и звук —
   процедурные (без внешних ассетов).
   ============================================================ */
(function () {
  'use strict';

  /* ------------------------- Константы ------------------------- */

  const TAU = Math.PI * 2;
  const W = 960;
  const H = 600;
  // Игровое поле (с отступами под HUD)
  const FIELD = { x0: 28, y0: 98, x1: W - 28, y1: 530 };

  const CONFIG = {
    timeLimit: 75,
    sparksToWin: 16,
    startHearts: 3,
    player: {
      radius: 15,
      maxSpeed: 258,
      accel: 2100,
      friction: 9,
      dashSpeed: 720,
      dashTime: 0.16,
      dashCooldown: 2.4,
      dashInvulnerability: 0.3
    },
    hit: { invulnerability: 1.7, knockback: 340, shake: 16 },
    spark: { radius: 11, onField: 6, score: 10 },
    combo: { window: 2.8, max: 5 },
    shadow: {
      radius: 17,
      start: 2,
      cap: 8,
      everySparks: 4,
      baseSpeed: 88,
      speedPerSpark: 7,
      maxSpeed: 196,
      spawnTime: 0.8
    },
    shield: { firstAt: 9, interval: 15, lifetime: 7, duration: 5, destroyScore: 25 },
    storageKey: 'iskrinka-best-score'
  };

  // Пни — неподвижные препятствия на поляне
  const STUMPS = [
    { x: 200, y: 210, r: 30 },
    { x: 765, y: 200, r: 26 },
    { x: 480, y: 320, r: 34 },
    { x: 190, y: 440, r: 26 },
    { x: 775, y: 435, r: 30 },
    { x: 480, y: 150, r: 24 },
    { x: 480, y: 470, r: 22 }
  ];

  // Декоративные искры и тени для фона главного меню
  const MENU_SPARKS = [
    { x: 104, y: 150, phase: 0.4 }, { x: 858, y: 128, phase: 1.9 },
    { x: 92, y: 470, phase: 3.1 }, { x: 870, y: 492, phase: 4.6 },
    { x: 196, y: 64, phase: 2.4 }, { x: 772, y: 60, phase: 5.3 },
    { x: 250, y: 556, phase: 0.8 }, { x: 716, y: 560, phase: 3.8 }
  ];
  const MENU_SHADOWS = [
    { cx: 108, cy: 312, rx: 30, ry: 118, speed: 0.25, phase: 0 },
    { cx: 852, cy: 300, rx: 34, ry: 108, speed: 0.2, phase: 2.4 }
  ];

  /* ------------------------- Утилиты ------------------------- */

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function randInt(a, b) { return Math.floor(rand(a, b + 1)); }
  function dist(x1, y1, x2, y2) { return Math.hypot(x2 - x1, y2 - y1); }

  function fmtTime(sec) {
    const s = Math.max(0, Math.ceil(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return (m < 10 ? '0' : '') + m + ':' + (r < 10 ? '0' : '') + r;
  }

  function formatNumber(n) {
    return Math.round(n).toLocaleString('ru-RU');
  }

  // Детерминированный генератор случайных чисел для фона
  function mulberry32(seed) {
    return function () {
      seed |= 0;
      seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ------------------------- DOM ------------------------- */

  const $ = function (id) { return document.getElementById(id); };

  const stageEl = $('stage');
  const canvas = $('game');
  const ctx = canvas.getContext('2d');
  const hudEl = $('hud');
  const heartsEl = $('hearts');
  const scoreEl = $('score');
  const lightFillEl = $('lightFill');
  const lightTextEl = $('lightText');
  const timerBoxEl = $('timerBox');
  const timerTextEl = $('timerText');
  const timerFillEl = $('timerFill');
  const dashBoxEl = $('dashBox');
  const dashFillEl = $('dashFill');
  const comboBadgeEl = $('comboBadge');
  const hintEl = $('hint');
  const screenMenuEl = $('screen-menu');
  const screenPauseEl = $('screen-pause');
  const screenOverEl = $('screen-over');
  const overDialogEl = $('overDialog');
  const overEyebrowEl = $('overEyebrow');
  const overTitleEl = $('overTitle');
  const overTextEl = $('overText');
  const statScoreEl = $('statScore');
  const statSparksEl = $('statSparks');
  const statTimeEl = $('statTime');
  const statHeartsEl = $('statHearts');
  const overBonusEl = $('overBonus');
  const overBestEl = $('overBest');
  const recordBadgeEl = $('recordBadge');
  const menuBestEl = $('menuBest');
  const btnPlayEl = $('btnPlay');
  const btnResumeEl = $('btnResume');
  const btnRestartPauseEl = $('btnRestartPause');
  const btnMenuPauseEl = $('btnMenuPause');
  const btnAgainEl = $('btnAgain');
  const btnMenuOverEl = $('btnMenuOver');
  const btnSoundEl = $('btnSound');
  const btnPauseEl = $('btnPause');

  /* ------------------------- Аудио (Web Audio API) ------------------------- */

  const audio = { ctx: null, master: null, noiseBuf: null };

  function ensureAudio() {
    if (!audio.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        audio.ctx = new AC();
        audio.master = audio.ctx.createGain();
        audio.master.gain.value = 0.55;
        audio.master.connect(audio.ctx.destination);
        const len = Math.floor(audio.ctx.sampleRate * 1.2);
        const buf = audio.ctx.createBuffer(1, len, audio.ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
        audio.noiseBuf = buf;
      } catch (err) {
        audio.ctx = null;
        return;
      }
    }
    if (audio.ctx.state === 'suspended') {
      audio.ctx.resume().catch(function () {});
    }
  }

  function canPlay() {
    return !!audio.ctx && !state.muted && audio.ctx.state === 'running';
  }

  // Короткий тон с огибающей; to — конечная частота для «слайда»
  function tone(freq, opts) {
    if (!canPlay()) return;
    opts = opts || {};
    const to = opts.to || 0;
    const dur = opts.dur || 0.15;
    const type = opts.type || 'sine';
    const vol = opts.vol || 0.18;
    const delay = opts.delay || 0;
    const t0 = audio.ctx.currentTime + delay;
    const osc = audio.ctx.createOscillator();
    const gain = audio.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), t0);
    if (to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + dur);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(audio.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  // «Шумовой» свист через полосовой фильтр
  function whoosh(fromFreq, toFreq, dur, vol) {
    if (!canPlay() || !audio.noiseBuf) return;
    const t0 = audio.ctx.currentTime;
    const src = audio.ctx.createBufferSource();
    src.buffer = audio.noiseBuf;
    const filter = audio.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.1;
    filter.frequency.setValueAtTime(fromFreq, t0);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, toFreq), t0 + dur);
    const gain = audio.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter).connect(gain).connect(audio.master);
    src.start(t0);
    src.stop(t0 + dur + 0.05);
  }

  function soundStart() {
    tone(392, { dur: 0.14, type: 'triangle', vol: 0.12 });
    tone(523.25, { dur: 0.16, type: 'triangle', vol: 0.12, delay: 0.09 });
    tone(783.99, { dur: 0.22, type: 'triangle', vol: 0.12, delay: 0.18 });
  }
  function soundClick() { tone(560, { dur: 0.06, type: 'square', vol: 0.045 }); }
  function soundCollect(combo) {
    const base = 560 * Math.pow(1.09, Math.max(0, combo - 1));
    tone(base, { to: base * 1.5, dur: 0.14, type: 'triangle', vol: 0.16 });
    tone(base * 2, { dur: 0.1, type: 'sine', vol: 0.07, delay: 0.035 });
  }
  function soundDash() { whoosh(500, 2400, 0.22, 0.18); }
  function soundHit() {
    tone(200, { to: 70, dur: 0.34, type: 'sawtooth', vol: 0.2 });
    whoosh(900, 200, 0.25, 0.16);
  }
  function soundShield() {
    [659.25, 880, 1318.5].forEach(function (f, i) {
      tone(f, { dur: 0.16, type: 'triangle', vol: 0.12, delay: i * 0.07 });
    });
  }
  function soundShadowDie() {
    tone(520, { to: 140, dur: 0.22, type: 'triangle', vol: 0.13 });
    whoosh(1800, 500, 0.18, 0.1);
  }
  function soundShadowSpawn() { tone(98, { to: 70, dur: 0.42, type: 'sine', vol: 0.13 }); }
  function soundWin() {
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach(function (f, i) {
      tone(f, { dur: 0.28, type: 'triangle', vol: 0.13, delay: i * 0.12 });
      tone(f / 2, { dur: 0.32, type: 'sine', vol: 0.07, delay: i * 0.12 });
    });
  }
  function soundLose() {
    [392, 329.63, 261.63, 196].forEach(function (f, i) {
      tone(f, { dur: 0.36, type: 'sawtooth', vol: 0.085, delay: i * 0.16 });
    });
  }

  /* ------------------------- Состояние игры ------------------------- */

  const state = {
    mode: 'menu',        // menu | playing | paused | over
    result: null,        // win | lose
    reason: '',          // sparks | time | hearts
    score: 0,
    sparksCollected: 0,
    hearts: CONFIG.startHearts,
    time: CONFIG.timeLimit,
    light: 0,
    combo: 0,
    comboTimer: 0,
    elapsed: 0,
    shake: 0,
    muted: false,
    best: loadBest(),
    nextShieldAt: CONFIG.shield.firstAt,
    bonus: 0,
    record: false
  };

  function loadBest() {
    try {
      const v = parseInt(window.localStorage.getItem(CONFIG.storageKey) || '0', 10);
      return isFinite(v) && v > 0 ? v : 0;
    } catch (err) { return 0; }
  }

  function saveBest(v) {
    try { window.localStorage.setItem(CONFIG.storageKey, String(v)); } catch (err) { /* хранилище недоступно */ }
  }

  /* ------------------------- Игровые сущности ------------------------- */

  const player = {
    x: W / 2, y: 400, vx: 0, vy: 0, r: CONFIG.player.radius,
    invuln: 0, dash: 0, dashCd: 0, dashDirX: 1, dashDirY: 0,
    shield: 0, faceX: 0, faceY: -1, trailAcc: 0
  };

  const sparks = [];
  const shadows = [];
  const pickups = [];
  const particles = [];
  const floaters = [];
  const keys = new Set();
  let dashRequested = false;
  let hintTimer = 0;

  // Светлячки-фонарики фона
  const fireflies = [];
  (function createFireflies() {
    for (let i = 0; i < 34; i++) {
      const palette = ['#ffe28a', '#b7f7c9', '#9ff3ff', '#ffe9a8'];
      fireflies.push({
        x: rand(16, W - 16), y: rand(24, H - 16),
        phase: rand(0, TAU), speed: rand(0.5, 1.4),
        ampX: rand(8, 26), ampY: rand(6, 18),
        size: rand(1, 2.3), color: palette[randInt(0, palette.length - 1)]
      });
    }
  })();

  /* ------------------------- Спрайт-независимые помощники ------------------------- */

  function makeSpark(x, y, phase) {
    return { x: x, y: y, r: CONFIG.spark.radius, phase: phase || rand(0, TAU) };
  }

  function makeShadow(x, y, spawnT) {
    return {
      x: x, y: y, vx: 0, vy: 0, r: CONFIG.shadow.radius,
      phase: rand(0, TAU), wobble: rand(2.2, 3.4), spawnT: spawnT || 0,
      lookX: 0, lookY: 0, orbitSeed: rand(0, TAU)
    };
  }

  function positionIsFree(x, y, radius, minFromPlayer) {
    if (STUMPS.some(function (s) { return dist(x, y, s.x, s.y) < s.r + radius + 12; })) return false;
    if (minFromPlayer && dist(x, y, player.x, player.y) < minFromPlayer) return false;
    if (sparks.some(function (s) { return dist(x, y, s.x, s.y) < 74; })) return false;
    if (shadows.some(function (s) { return dist(x, y, s.x, s.y) < 96; })) return false;
    if (pickups.some(function (p) { return dist(x, y, p.x, p.y) < 70; })) return false;
    return true;
  }

  function randomFreePos(radius, minFromPlayer) {
    for (let i = 0; i < 80; i++) {
      const x = rand(FIELD.x0 + radius + 12, FIELD.x1 - radius - 12);
      const y = rand(FIELD.y0 + radius + 12, FIELD.y1 - radius - 12);
      if (positionIsFree(x, y, radius, minFromPlayer)) return { x: x, y: y };
    }
    return {
      x: rand(FIELD.x0 + radius + 20, FIELD.x1 - radius - 20),
      y: rand(FIELD.y0 + radius + 20, FIELD.y1 - radius - 20)
    };
  }

  function spawnSpark() {
    const pos = randomFreePos(CONFIG.spark.radius, 70);
    sparks.push(makeSpark(pos.x, pos.y));
  }

  function spawnShadow() {
    let x = FIELD.x0 + 40, y = FIELD.y0 + 40;
    for (let i = 0; i < 80; i++) {
      const edge = randInt(0, 3);
      if (edge === 0) { x = rand(FIELD.x0 + 50, FIELD.x1 - 50); y = FIELD.y0 + 24; }
      else if (edge === 1) { x = FIELD.x1 - 24; y = rand(FIELD.y0 + 50, FIELD.y1 - 50); }
      else if (edge === 2) { x = rand(FIELD.x0 + 50, FIELD.x1 - 50); y = FIELD.y1 - 24; }
      else { x = FIELD.x0 + 24; y = rand(FIELD.y0 + 50, FIELD.y1 - 50); }
      if (dist(x, y, player.x, player.y) < 230) continue;
      if (STUMPS.some(function (s) { return dist(x, y, s.x, s.y) < s.r + CONFIG.shadow.radius + 8; })) continue;
      break;
    }
    shadows.push(makeShadow(x, y, CONFIG.shadow.spawnTime));
    soundShadowSpawn();
  }

  /* ------------------------- Частицы и всплывающий текст ------------------------- */

  function addParticle(p) {
    if (particles.length > 420) particles.shift();
    p.maxLife = p.maxLife || p.life;
    particles.push(p);
  }

  function burst(x, y, count, opts) {
    opts = opts || {};
    const speed = opts.speed || 160;
    const life = opts.life || 0.5;
    const size = opts.size || 3;
    const color = opts.color || '#ffd76a';
    const dir = opts.dir != null ? opts.dir : null;
    const spread = opts.spread != null ? opts.spread : TAU;
    const drag = opts.drag != null ? opts.drag : 2.6;
    for (let i = 0; i < count; i++) {
      const a = dir != null ? dir + (Math.random() - 0.5) * spread : Math.random() * TAU;
      const sp = speed * (0.25 + Math.random() * 0.85);
      const l = life * (0.55 + Math.random() * 0.6);
      addParticle({
        x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: l, maxLife: l, size: size * (0.6 + Math.random() * 0.8),
        color: color, drag: drag
      });
    }
  }

  function spawnTrailParticle() {
    const p = player;
    const dashing = p.dash > 0;
    const life = dashing ? 0.4 : 0.32;
    addParticle({
      x: p.x + rand(-4, 4), y: p.y + rand(-4, 4),
      vx: rand(-14, 14) - p.vx * 0.06, vy: rand(-14, 14) - p.vy * 0.06,
      life: life, maxLife: life,
      size: dashing ? 4.6 : 3.2,
      color: dashing ? '#9ff3ff' : '#ffcf6a',
      drag: 2.2
    });
  }

  function floatText(x, y, text, color, size) {
    if (floaters.length > 30) floaters.shift();
    floaters.push({
      x: x, y: y, text: text, color: color || '#ffe9b0', size: size || 15,
      life: 1.05, maxLife: 1.05
    });
  }

  function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const pt = particles[i];
      pt.life -= dt;
      if (pt.life <= 0) { particles.splice(i, 1); continue; }
      const damp = Math.exp(-pt.drag * dt);
      pt.vx *= damp;
      pt.vy *= damp;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
    }
  }

  function updateFloaters(dt) {
    for (let i = floaters.length - 1; i >= 0; i--) {
      const f = floaters[i];
      f.life -= dt;
      f.y -= 42 * dt;
      if (f.life <= 0) floaters.splice(i, 1);
    }
  }

  /* ------------------------- Управление ------------------------- */

  function inputVector() {
    let x = 0, y = 0;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) x -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) x += 1;
    if (keys.has('KeyW') || keys.has('ArrowUp')) y -= 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) y += 1;
    if (x && y) { x *= Math.SQRT1_2; y *= Math.SQRT1_2; }
    return { x: x, y: y };
  }

  /* ------------------------- Логика игры ------------------------- */

  function resetWorld() {
    state.score = 0;
    state.sparksCollected = 0;
    state.hearts = CONFIG.startHearts;
    state.time = CONFIG.timeLimit;
    state.light = 0;
    state.combo = 0;
    state.comboTimer = 0;
    state.elapsed = 0;
    state.shake = 0;
    state.nextShieldAt = CONFIG.shield.firstAt;
    state.bonus = 0;
    state.record = false;
    state.result = null;
    state.reason = '';

    sparks.length = 0;
    shadows.length = 0;
    pickups.length = 0;
    particles.length = 0;
    floaters.length = 0;

    player.x = W / 2;
    player.y = 400;
    player.vx = 0;
    player.vy = 0;
    player.invuln = 0;
    player.dash = 0;
    player.dashCd = 0;
    player.shield = 0;
    player.faceX = 0;
    player.faceY = -1;
    player.trailAcc = 0;

    dashRequested = false;
    keys.clear();
    hintTimer = 10;

    for (let i = 0; i < CONFIG.spark.onField; i++) spawnSpark();
    for (let i = 0; i < CONFIG.shadow.start; i++) shadows.push(makeShadow(
      // стартовые тени появляются по углам поля подальше от игрока
      [80, W - 80, 80, W - 80][i],
      [FIELD.y0 + 50, FIELD.y0 + 50, FIELD.y1 - 50, FIELD.y1 - 50][i],
      CONFIG.shadow.spawnTime + i * 0.35
    ));
  }

  function startGame() {
    ensureAudio();
    resetWorld();
    state.mode = 'playing';
    showScreen(null);
    updateHud(true);
    soundStart();
  }

  function pauseGame() {
    if (state.mode !== 'playing') return;
    state.mode = 'paused';
    keys.clear();
    showScreen('pause');
    soundClick();
  }

  function resumeGame() {
    if (state.mode !== 'paused') return;
    state.mode = 'playing';
    showScreen(null);
    soundClick();
  }

  function enterMenu() {
    state.mode = 'menu';
    state.result = null;
    sparks.length = 0;
    shadows.length = 0;
    pickups.length = 0;
    particles.length = 0;
    floaters.length = 0;
    keys.clear();
    updateMenuBest();
    showScreen('menu');
  }

  function toggleMute() {
    state.muted = !state.muted;
    btnSoundEl.classList.toggle('is-muted', state.muted);
    btnSoundEl.setAttribute('aria-pressed', String(state.muted));
    btnSoundEl.title = state.muted ? 'Звук выключен (M)' : 'Звук включён (M)';
    if (!state.muted) { ensureAudio(); soundClick(); }
  }

  function updateMenuBest() {
    menuBestEl.textContent = state.best > 0 ? formatNumber(state.best) : '—';
  }

  function showScreen(name) {
    screenMenuEl.classList.toggle('is-hidden', name !== 'menu');
    screenPauseEl.classList.toggle('is-hidden', name !== 'pause');
    screenOverEl.classList.toggle('is-hidden', name !== 'over');
    // В главном меню HUD полностью скрыт, в игре и на паузе — виден
    hudEl.classList.toggle('is-hidden', name === 'menu');
    hudEl.classList.toggle('is-off', name === 'menu');
  }

  /* ------------------------- Обновление мира ------------------------- */

  function updatePlaying(dt) {
    state.elapsed += dt;
    state.time -= dt;
    if (state.time <= 0) {
      state.time = 0;
      endGame('lose', 'time');
      return;
    }
    updatePlayer(dt);
    updateSparks(dt);
    if (state.mode !== 'playing') return;
    updatePickups(dt);
    updateShadows(dt);
    if (state.mode !== 'playing') return;
    updateCombo(dt);
    if (state.shake > 0) state.shake = Math.max(0, state.shake - 48 * dt);
    if (hintTimer > 0) hintTimer -= dt;
  }

  function updatePlayer(dt) {
    const p = player;
    const C = CONFIG.player;

    if (p.invuln > 0) p.invuln = Math.max(0, p.invuln - dt);
    if (p.dashCd > 0) p.dashCd = Math.max(0, p.dashCd - dt);
    if (p.shield > 0) p.shield = Math.max(0, p.shield - dt);

    const dir = inputVector();
    if (dir.x || dir.y) {
      const k = 1 - Math.exp(-14 * dt);
      p.faceX = lerp(p.faceX, dir.x, k);
      p.faceY = lerp(p.faceY, dir.y, k);
      const fl = Math.hypot(p.faceX, p.faceY) || 1;
      p.faceX /= fl;
      p.faceY /= fl;
    }

    // Рывок
    if (dashRequested) {
      dashRequested = false;
      if (p.dashCd <= 0 && p.dash <= 0) {
        let dx = dir.x, dy = dir.y;
        if (!dx && !dy) { dx = p.faceX; dy = p.faceY; }
        p.dash = C.dashTime;
        p.dashDirX = dx;
        p.dashDirY = dy;
        p.dashCd = C.dashCooldown;
        p.invuln = Math.max(p.invuln, C.dashInvulnerability);
        state.shake = Math.max(state.shake, 4);
        burst(p.x, p.y, 14, { color: '#9ff3ff', speed: 190, life: 0.42, size: 3, dir: Math.atan2(-dy, -dx), spread: 1.6 });
        soundDash();
      }
    }

    if (p.dash > 0) {
      p.dash -= dt;
      p.vx = p.dashDirX * C.dashSpeed;
      p.vy = p.dashDirY * C.dashSpeed;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.dash <= 0) {
        p.vx *= 0.32;
        p.vy *= 0.32;
      }
    } else {
      p.vx += dir.x * C.accel * dt;
      p.vy += dir.y * C.accel * dt;
      if (!dir.x && !dir.y) {
        const damp = Math.exp(-C.friction * dt);
        p.vx *= damp;
        p.vy *= damp;
      } else {
        if (!dir.x) p.vx *= Math.exp(-7 * dt);
        if (!dir.y) p.vy *= Math.exp(-7 * dt);
      }
      const sp = Math.hypot(p.vx, p.vy);
      if (sp > C.maxSpeed) {
        p.vx = p.vx / sp * C.maxSpeed;
        p.vy = p.vy / sp * C.maxSpeed;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }

    // След из частиц
    const speedNow = Math.hypot(p.vx, p.vy);
    if (speedNow > 50) {
      p.trailAcc += dt;
      const interval = p.dash > 0 ? 0.014 : 0.045;
      let guard = 0;
      while (p.trailAcc > interval && guard < 20) {
        p.trailAcc -= interval;
        guard++;
        spawnTrailParticle();
      }
    } else {
      p.trailAcc = 0;
    }

    // Границы поля
    if (p.x < FIELD.x0 + p.r) { p.x = FIELD.x0 + p.r; if (p.vx < 0) p.vx = 0; }
    if (p.x > FIELD.x1 - p.r) { p.x = FIELD.x1 - p.r; if (p.vx > 0) p.vx = 0; }
    if (p.y < FIELD.y0 + p.r) { p.y = FIELD.y0 + p.r; if (p.vy < 0) p.vy = 0; }
    if (p.y > FIELD.y1 - p.r) { p.y = FIELD.y1 - p.r; if (p.vy > 0) p.vy = 0; }

    // Столкновение с пнями
    for (let i = 0; i < STUMPS.length; i++) {
      const s = STUMPS[i];
      const dx = p.x - s.x, dy = p.y - s.y;
      const d = Math.hypot(dx, dy);
      const min = s.r + p.r;
      if (d > 0.001 && d < min) {
        const nx = dx / d, ny = dy / d;
        p.x = s.x + nx * min;
        p.y = s.y + ny * min;
        const vn = p.vx * nx + p.vy * ny;
        if (vn < 0) { p.vx -= vn * nx; p.vy -= vn * ny; }
      }
    }
  }

  function updateSparks(dt) {
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i];
      s.phase += dt * 0.7;
      if (dist(s.x, s.y, player.x, player.y) < player.r + s.r + 4) {
        collectSpark(i);
        if (state.mode !== 'playing') return;
      }
    }
  }

  function collectSpark(index) {
    const spark = sparks[index];
    sparks.splice(index, 1);

    state.combo = state.comboTimer > 0 ? Math.min(state.combo + 1, CONFIG.combo.max) : 1;
    state.comboTimer = CONFIG.combo.window;
    const points = CONFIG.spark.score * state.combo;
    state.score += points;
    state.sparksCollected += 1;
    state.light = Math.min(1, state.sparksCollected / CONFIG.sparksToWin);

    floatText(spark.x, spark.y - 10, '+' + points, state.combo > 1 ? '#ffe27a' : '#fff6d0', 16 + state.combo * 2);
    if (state.combo > 1) floatText(spark.x, spark.y - 34, '×' + state.combo + ' комбо', '#9ff3ff', 13);
    burst(spark.x, spark.y, 16, { color: '#ffd76a', speed: 200, life: 0.5, size: 3.2 });
    burst(spark.x, spark.y, 8, { color: '#fff6d0', speed: 120, life: 0.42, size: 2.4 });
    soundCollect(state.combo);

    // «Запас» искр на поляне поддерживается постоянным
    spawnSpark();

    // Сложность растёт: каждые 4 искры появляется новая тень
    if (state.sparksCollected % CONFIG.shadow.everySparks === 0 && shadows.length < CONFIG.shadow.cap) {
      spawnShadow();
    }

    if (state.sparksCollected >= CONFIG.sparksToWin) {
      endGame('win', 'sparks');
    }
  }

  function updatePickups(dt) {
    if (state.elapsed >= state.nextShieldAt && pickups.length === 0) {
      const pos = randomFreePos(20, 130);
      pickups.push({ type: 'shield', x: pos.x, y: pos.y, life: CONFIG.shield.lifetime, phase: rand(0, TAU) });
      state.nextShieldAt = state.elapsed + CONFIG.shield.interval;
    }
    for (let i = pickups.length - 1; i >= 0; i--) {
      const pk = pickups[i];
      pk.life -= dt;
      if (pk.life <= 0) { pickups.splice(i, 1); continue; }
      if (dist(pk.x, pk.y, player.x, player.y) < player.r + 22) {
        pickups.splice(i, 1);
        player.shield = CONFIG.shield.duration;
        floatText(pk.x, pk.y - 18, 'Светлячок-хранитель!', '#9ff3ff', 15);
        burst(pk.x, pk.y, 22, { color: '#9ff3ff', speed: 230, life: 0.6, size: 3.4 });
        soundShield();
      }
    }
  }

  function updateShadows(dt) {
    const p = player;
    for (let i = shadows.length - 1; i >= 0; i--) {
      const s = shadows[i];
      s.phase += dt * s.wobble;
      if (s.spawnT > 0) { s.spawnT = Math.max(0, s.spawnT - dt); continue; }

      const dx = p.x - s.x, dy = p.y - s.y;
      const d = Math.hypot(dx, dy) || 1;
      const chase = Math.atan2(dy, dx) + Math.sin(s.phase * 1.7 + s.orbitSeed) * 0.35;
      const speed = Math.min(
        CONFIG.shadow.baseSpeed + state.sparksCollected * CONFIG.shadow.speedPerSpark,
        CONFIG.shadow.maxSpeed
      );
      const k = 1 - Math.exp(-2.4 * dt);
      s.vx += (Math.cos(chase) * speed - s.vx) * k;
      s.vy += (Math.sin(chase) * speed - s.vy) * k;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.lookX = lerp(s.lookX, dx / d, 1 - Math.exp(-6 * dt));
      s.lookY = lerp(s.lookY, dy / d, 1 - Math.exp(-6 * dt));

      // Границы и пни
      const r = s.r;
      if (s.x < FIELD.x0 + r) { s.x = FIELD.x0 + r; s.vx = Math.abs(s.vx) * 0.4; }
      if (s.x > FIELD.x1 - r) { s.x = FIELD.x1 - r; s.vx = -Math.abs(s.vx) * 0.4; }
      if (s.y < FIELD.y0 + r) { s.y = FIELD.y0 + r; s.vy = Math.abs(s.vy) * 0.4; }
      if (s.y > FIELD.y1 - r) { s.y = FIELD.y1 - r; s.vy = -Math.abs(s.vy) * 0.4; }
      for (let j = 0; j < STUMPS.length; j++) {
        const st = STUMPS[j];
        const sx = s.x - st.x, sy = s.y - st.y;
        const sd = Math.hypot(sx, sy);
        const smin = st.r + r;
        if (sd > 0.001 && sd < smin) {
          const nx = sx / sd, ny = sy / sd;
          s.x = st.x + nx * smin;
          s.y = st.y + ny * smin;
        }
      }

      // Контакт с игроком
      if (dist(s.x, s.y, p.x, p.y) < p.r + r - 2) {
        if (p.shield > 0) {
          shadows.splice(i, 1);
          state.score += CONFIG.shield.destroyScore;
          floatText(s.x, s.y - 14, '+' + CONFIG.shield.destroyScore, '#9ff3ff', 15);
          burst(s.x, s.y, 20, { color: '#b47bff', speed: 220, life: 0.6, size: 3.4 });
          soundShadowDie();
          continue;
        }
        if (p.invuln <= 0) {
          hitPlayer(s);
        }
      }
    }
  }

  function hitPlayer(source) {
    const p = player;
    state.hearts -= 1;
    p.invuln = CONFIG.hit.invulnerability;
    p.dash = 0;
    const dx = p.x - source.x, dy = p.y - source.y;
    const d = Math.hypot(dx, dy) || 1;
    p.vx = dx / d * CONFIG.hit.knockback;
    p.vy = dy / d * CONFIG.hit.knockback;
    state.shake = CONFIG.hit.shake;
    state.combo = 0;
    state.comboTimer = 0;
    floatText(p.x, p.y - 28, '−1', '#ff7a8a', 19);
    burst(p.x, p.y, 18, { color: '#ff6b81', speed: 250, life: 0.5, size: 3 });
    soundHit();
    if (state.hearts <= 0) {
      state.hearts = 0;
      endGame('lose', 'hearts');
    }
  }

  function updateCombo(dt) {
    if (state.comboTimer > 0) {
      state.comboTimer -= dt;
      if (state.comboTimer <= 0) {
        state.comboTimer = 0;
        state.combo = 0;
      }
    }
  }

  function endGame(result, reason) {
    if (state.mode !== 'playing') return;
    state.mode = 'over';
    state.result = result;
    state.reason = reason || '';
    state.bonus = 0;
    if (result === 'win') {
      const timeBonus = Math.round(state.time) * 2;
      const heartBonus = state.hearts * 50;
      state.bonus = timeBonus + heartBonus;
      state.score += state.bonus;
      for (let i = 0; i < 4; i++) {
        burst(player.x, player.y, 26, {
          color: i % 2 ? '#ffd76a' : '#9ff3ff', speed: 340, life: 1.3, size: 4, drag: 1.8
        });
      }
    }
    state.record = state.score > state.best && state.score > 0;
    if (state.record) {
      state.best = state.score;
      saveBest(state.best);
    }
    fillOverScreen();
    showScreen('over');
    updateHud(true);
    if (result === 'win') soundWin(); else soundLose();
  }

  function fillOverScreen() {
    const win = state.result === 'win';
    overDialogEl.classList.toggle('is-win', win);
    overDialogEl.classList.toggle('is-lose', !win);

    if (win) {
      overEyebrowEl.textContent = 'Рассвет над лесом';
      overTitleEl.textContent = 'Лес зажжён!';
      overTextEl.textContent = 'Искринка собрала все искры — тени отступили, и над Фонарным лесом поднимается тёплый рассвет.';
    } else if (state.reason === 'time') {
      overEyebrowEl.textContent = 'Ночь закончилась';
      overTitleEl.textContent = 'Света не хватило';
      overTextEl.textContent = 'До рассвета не хватило нескольких искр. Собирай их быстрее, держи серию и не бойся рывка — в следующий раз получится.';
    } else {
      overEyebrowEl.textContent = 'Тени победили';
      overTitleEl.textContent = 'Огонёк погас';
      overTextEl.textContent = 'Тени окружили Искринку. Рывок сквозь них и «светлячок-хранитель» помогут продержаться дольше.';
    }

    statScoreEl.textContent = formatNumber(state.score);
    statSparksEl.textContent = state.sparksCollected + ' / ' + CONFIG.sparksToWin;
    statTimeEl.textContent = Math.ceil(state.time) + ' с';
    statHeartsEl.textContent = state.hearts + ' / ' + CONFIG.startHearts;

    overBonusEl.classList.toggle('is-hidden', !(win && state.bonus > 0));
    overBonusEl.textContent = win ? 'Бонус за рассвет: +' + formatNumber(state.bonus) + ' очков (время и сохранённые сердца)' : '';

    overBestEl.textContent = formatNumber(state.best);
    recordBadgeEl.classList.toggle('is-hidden', !state.record);
  }

  /* ------------------------- HUD ------------------------- */

  const hudCache = { score: -1, hearts: -1, light: -1, time: -1, danger: false, dash: -1, combo: -1 };

  function updateHud(force) {
    if (!force && state.mode !== 'playing') return;

    const score = Math.round(state.score);
    if (force || score !== hudCache.score) {
      scoreEl.textContent = formatNumber(score);
      hudCache.score = score;
    }

    if (force || state.hearts !== hudCache.hearts) {
      const children = heartsEl.children;
      for (let i = 0; i < children.length; i++) {
        children[i].classList.toggle('is-lost', i >= state.hearts);
      }
      hudCache.hearts = state.hearts;
    }

    const lightPct = Math.round(state.light * 100);
    if (force || lightPct !== hudCache.light) {
      lightFillEl.style.width = lightPct + '%';
      lightTextEl.textContent = Math.min(state.sparksCollected, CONFIG.sparksToWin) + ' / ' + CONFIG.sparksToWin;
      hudCache.light = lightPct;
    }

    const secs = Math.max(0, Math.ceil(state.time));
    if (force || secs !== hudCache.time) {
      timerTextEl.textContent = fmtTime(secs);
      timerFillEl.style.width = clamp(state.time / CONFIG.timeLimit * 100, 0, 100) + '%';
      const danger = state.mode === 'playing' && secs <= 15;
      if (danger !== hudCache.danger) {
        timerBoxEl.classList.toggle('is-danger', danger);
        hudCache.danger = danger;
      }
      hudCache.time = secs;
    }

    const dashPct = Math.round(clamp(1 - player.dashCd / CONFIG.player.dashCooldown, 0, 1) * 100);
    if (force || dashPct !== hudCache.dash) {
      dashFillEl.style.width = dashPct + '%';
      dashBoxEl.classList.toggle('is-ready', dashPct >= 100);
      dashBoxEl.classList.toggle('is-shield', player.shield > 0);
      hudCache.dash = dashPct;
    }

    const combo = state.combo >= 2 && state.comboTimer > 0 ? state.combo : 0;
    if (force || combo !== hudCache.combo) {
      comboBadgeEl.classList.toggle('is-visible', combo > 0);
      if (combo > 0) comboBadgeEl.textContent = '×' + combo;
      hudCache.combo = combo;
    }

    hintEl.style.opacity = hintTimer > 0 ? '1' : '0';
  }

  /* ------------------------- Графика ------------------------- */

  let dpr = 1;
  let bgCanvas = null;

  function setupCanvas() {
    dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.imageSmoothingEnabled = true;
    bgCanvas = buildBackground();
  }

  function layout() {
    const rect = stageEl.getBoundingClientRect();
    if (rect.width > 0) stageEl.style.fontSize = (rect.width / 960 * 16) + 'px';
  }

  // Ночной лес: фон рисуется один раз в offscreen-канвас
  function buildBackground() {
    const c = document.createElement('canvas');
    c.width = Math.round(W * dpr);
    c.height = Math.round(H * dpr);
    const b = c.getContext('2d');
    b.setTransform(dpr, 0, 0, dpr, 0, 0);
    const rng = mulberry32(20261217);

    // Базовый градиент
    const base = b.createRadialGradient(W * 0.5, H * 0.52, 60, W * 0.5, H * 0.52, 640);
    base.addColorStop(0, '#12373b');
    base.addColorStop(0.45, '#0c262d');
    base.addColorStop(1, '#051218');
    b.fillStyle = base;
    b.fillRect(0, 0, W, H);

    // Мягкие пятна травы и земли
    for (let i = 0; i < 80; i++) {
      const x = rng() * W, y = rng() * H, r = 30 + rng() * 90;
      const g = b.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, rng() > 0.5 ? 'rgba(60,130,120,0.08)' : 'rgba(0,0,0,0.13)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      b.fillStyle = g;
      b.beginPath(); b.arc(x, y, r, 0, TAU); b.fill();
    }

    // Полосы тумана
    for (let i = 0; i < 5; i++) {
      const y = 70 + i * 112 + rng() * 40;
      const g = b.createLinearGradient(0, 0, W, 0);
      g.addColorStop(0, 'rgba(140,220,215,0)');
      g.addColorStop(0.5, 'rgba(140,220,215,' + (0.03 + rng() * 0.035) + ')');
      g.addColorStop(1, 'rgba(140,220,215,0)');
      b.fillStyle = g;
      b.fillRect(0, y, W, 24 + rng() * 30);
    }

    // Кроны деревьев по верхнему краю
    for (let i = 0; i < 26; i++) {
      const x = rng() * W, y = -24 + rng() * 44, r = 26 + rng() * 34;
      b.fillStyle = 'rgba(4,22,20,0.85)';
      b.beginPath(); b.arc(x, y, r, 0, TAU); b.fill();
    }

    // Деревья по бокам: стволы у самой кромки и кроны, нависающие над поляной
    for (let side = 0; side < 2; side++) {
      for (let i = 0; i < 5; i++) {
        const tx = side === 0 ? 8 + rng() * 8 : W - 8 - rng() * 8;
        b.fillStyle = 'rgba(3,14,14,0.92)';
        b.fillRect(tx - 9, 0, 18, H);
        for (let k = 0; k < 4; k++) {
          const cx = side === 0 ? -12 + rng() * 34 : W + 12 - rng() * 34;
          const cy = 40 + i * 118 + rng() * 70 - 20;
          b.fillStyle = 'rgba(5,26,24,0.9)';
          b.beginPath(); b.arc(cx, cy, 28 + rng() * 28, 0, TAU); b.fill();
        }
      }
    }

    // Трава у нижнего края
    for (let i = 0; i < 110; i++) {
      const x = rng() * W, y = H - rng() * 26;
      const h = 8 + rng() * 18, bend = (rng() - 0.5) * 9;
      b.strokeStyle = 'rgba(8,42,36,0.9)';
      b.lineWidth = 2;
      b.lineCap = 'round';
      b.beginPath();
      b.moveTo(x, y);
      b.quadraticCurveTo(x + bend * 0.4, y - h * 0.6, x + bend, y - h);
      b.stroke();
    }

    // Трава по бокам
    for (let i = 0; i < 40; i++) {
      const left = rng() > 0.5;
      const x = left ? 14 + rng() * 10 : W - 14 - rng() * 10;
      const y = 20 + rng() * (H - 40);
      b.strokeStyle = 'rgba(8,42,36,0.75)';
      b.lineWidth = 2;
      b.beginPath();
      b.moveTo(x, y);
      b.lineTo(x + (left ? 7 : -7) + (rng() - 0.5) * 4, y - 10 - rng() * 8);
      b.stroke();
    }

    // Едва заметная рамка поляны
    b.strokeStyle = 'rgba(120,200,190,0.07)';
    b.lineWidth = 2;
    b.strokeRect(FIELD.x0 - 6, FIELD.y0 - 6, FIELD.x1 - FIELD.x0 + 12, FIELD.y1 - FIELD.y0 + 12);

    // Светящиеся точки-букашки за пределами поляны
    for (let i = 0; i < 26; i++) {
      const x = rng() * W, y = rng() * H;
      const inside = x > FIELD.x0 + 14 && x < FIELD.x1 - 14 && y > FIELD.y0 + 14 && y < FIELD.y1 - 14;
      if (inside) continue;
      b.fillStyle = 'rgba(150,220,200,' + (0.08 + rng() * 0.1) + ')';
      b.beginPath(); b.arc(x, y, 1 + rng() * 1.6, 0, TAU); b.fill();
    }

    return c;
  }

  function drawAmbientFireflies(t) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < fireflies.length; i++) {
      const f = fireflies[i];
      const x = f.x + Math.sin(t * f.speed + f.phase) * f.ampX;
      const y = f.y + Math.cos(t * f.speed * 0.8 + f.phase * 1.7) * f.ampY;
      const a = 0.18 + 0.5 * (0.5 + 0.5 * Math.sin(t * 1.5 + f.phase * 3));
      ctx.globalAlpha = a;
      ctx.fillStyle = f.color;
      ctx.beginPath(); ctx.arc(x, y, f.size, 0, TAU); ctx.fill();
      ctx.globalAlpha = a * 0.25;
      ctx.beginPath(); ctx.arc(x, y, f.size * 3.2, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  function drawStumps() {
    for (let i = 0; i < STUMPS.length; i++) {
      const s = STUMPS[i];
      const rx = s.r, ry = s.r * 0.55;
      const topY = s.y - s.r * 0.2;
      const botY = s.y + s.r * 0.4;

      ctx.save();
      // Тень на земле
      ctx.fillStyle = 'rgba(0,0,0,0.32)';
      ctx.beginPath();
      ctx.ellipse(s.x + 5, botY + ry * 0.55, rx * 1.1, ry * 0.75, 0, 0, TAU);
      ctx.fill();

      // Боковина пня
      const side = ctx.createLinearGradient(s.x - rx, 0, s.x + rx, 0);
      side.addColorStop(0, '#33200f');
      side.addColorStop(0.45, '#5e3d24');
      side.addColorStop(1, '#2a1809');
      ctx.fillStyle = side;
      ctx.beginPath();
      ctx.rect(s.x - rx, topY, rx * 2, botY - topY);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(s.x, botY, rx, ry, 0, 0, Math.PI);
      ctx.fill();

      // Верхний срез
      ctx.fillStyle = '#8f6038';
      ctx.beginPath();
      ctx.ellipse(s.x, topY, rx, ry, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(52,30,12,0.85)';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Годовые кольца
      ctx.strokeStyle = 'rgba(60,34,16,0.55)';
      ctx.lineWidth = 1.6;
      for (let k = 1; k <= 3; k++) {
        const kk = k / 4;
        ctx.beginPath();
        ctx.ellipse(s.x, topY, rx * kk, ry * kk, 0, 0, TAU);
        ctx.stroke();
      }

      // Мох на краю
      ctx.fillStyle = 'rgba(96,160,110,0.5)';
      ctx.beginPath();
      ctx.ellipse(s.x - rx * 0.45, topY + ry * 0.35, rx * 0.34, ry * 0.3, 0.3, 0, TAU);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(s.x + rx * 0.55, topY + ry * 0.1, rx * 0.2, ry * 0.22, -0.2, 0, TAU);
      ctx.fill();

      ctx.restore();
    }
  }

  function drawSparkAt(x, y, t, phase) {
    const pulse = 0.86 + 0.14 * Math.sin(t * 4 + phase);
    const R = 30 * pulse;

    const g = ctx.createRadialGradient(x, y, 1, x, y, R);
    g.addColorStop(0, 'rgba(255,240,180,0.7)');
    g.addColorStop(0.4, 'rgba(255,205,90,0.26)');
    g.addColorStop(1, 'rgba(255,180,60,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, R, 0, TAU);
    ctx.fill();

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(t * 1.2 + phase);
    ctx.fillStyle = '#fff4c9';
    ctx.shadowColor = '#ffcf5a';
    ctx.shadowBlur = 12;
    ctx.beginPath();
    const outer = 11 * pulse, inner = 4.2 * pulse;
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4;
      const rr = i % 2 ? inner : outer;
      const px = Math.cos(a) * rr, py = Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawPickups(t) {
    for (let i = 0; i < pickups.length; i++) {
      const pk = pickups[i];
      const bob = Math.sin(t * 3 + pk.phase) * 4;
      const x = pk.x, y = pk.y + bob;
      const expiring = pk.life < 1.6 && Math.sin(t * 18) > 0;

      ctx.save();
      ctx.globalAlpha = expiring ? 0.45 : 1;

      // Ореол
      const g = ctx.createRadialGradient(x, y, 2, x, y, 36);
      g.addColorStop(0, 'rgba(190,246,255,0.6)');
      g.addColorStop(0.45, 'rgba(123,224,255,0.22)');
      g.addColorStop(1, 'rgba(123,224,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, 36, 0, TAU); ctx.fill();

      // Крылышки
      ctx.fillStyle = 'rgba(190,240,255,0.55)';
      for (let s = -1; s <= 1; s += 2) {
        ctx.save();
        ctx.translate(x + s * 8, y - 8);
        ctx.rotate(s * (0.55 + Math.sin(t * 11 + pk.phase) * 0.22));
        ctx.beginPath();
        ctx.ellipse(s * 7, -3, 11, 5.5, s * 0.3, 0, TAU);
        ctx.fill();
        ctx.restore();
      }

      // Тело светлячка
      ctx.fillStyle = '#eafcff';
      ctx.shadowColor = '#7be0ff';
      ctx.shadowBlur = 16;
      ctx.beginPath(); ctx.arc(x, y, 9, 0, TAU); ctx.fill();
      ctx.shadowBlur = 0;

      // Глазки и улыбка
      ctx.fillStyle = '#26768f';
      ctx.beginPath(); ctx.arc(x - 3.2, y - 1.5, 1.5, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(x + 3.2, y - 1.5, 1.5, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#26768f';
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(x, y + 2, 3, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();

      // Кольцо оставшегося времени
      ctx.strokeStyle = 'rgba(159,243,255,0.8)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, 20, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(pk.life / CONFIG.shield.lifetime, 0, 1));
      ctx.stroke();

      ctx.restore();
    }
  }

  function drawShadowShape(x, y, r, t, lookX, lookY, scale, alpha) {
    if (scale <= 0.01) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.scale(scale, scale);

    // Аура
    const g = ctx.createRadialGradient(0, 0, r * 0.3, 0, 0, r * 2.2);
    g.addColorStop(0, 'rgba(120,60,190,0.35)');
    g.addColorStop(1, 'rgba(70,20,120,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, 0, r * 2.2, 0, TAU); ctx.fill();

    // Клякса
    ctx.beginPath();
    const N = 14;
    for (let i = 0; i <= N; i++) {
      const a = i / N * TAU;
      const rr = r * (1 + 0.13 * Math.sin(a * 3 + t * 5) + 0.07 * Math.sin(a * 5 - t * 3.4));
      const px = Math.cos(a) * rr, py = Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    const bg = ctx.createRadialGradient(-r * 0.3, -r * 0.35, 2, 0, 0, r * 1.2);
    bg.addColorStop(0, '#3a2160');
    bg.addColorStop(0.55, '#22123c');
    bg.addColorStop(1, '#120a22');
    ctx.fillStyle = bg;
    ctx.shadowColor = 'rgba(150,80,255,0.55)';
    ctx.shadowBlur = 16;
    ctx.fill();
    ctx.shadowBlur = 0;

    // Глаза смотрят на игрока
    const ex = lookX * 4.5, ey = lookY * 4.5;
    ctx.fillStyle = '#ffd7e0';
    ctx.shadowColor = '#ff6b8f';
    ctx.shadowBlur = 8;
    ctx.beginPath(); ctx.ellipse(-5.5 + ex, -2 + ey, 3.1, 4, 0, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.ellipse(5.5 + ex, -2 + ey, 3.1, 4, 0, 0, TAU); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#5a1030';
    ctx.beginPath(); ctx.arc(-5.5 + ex * 1.5, -1.6 + ey * 1.5, 1.4, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(5.5 + ex * 1.5, -1.6 + ey * 1.5, 1.4, 0, TAU); ctx.fill();

    ctx.restore();
  }

  function drawShadows(t) {
    for (let i = 0; i < shadows.length; i++) {
      const s = shadows[i];
      let scale = 1, alpha = 1;
      if (s.spawnT > 0) {
        const k = 1 - s.spawnT / CONFIG.shadow.spawnTime;
        scale = 0.2 + 0.8 * k;
        alpha = k;
      }
      drawShadowShape(s.x, s.y, s.r, t + s.phase, s.lookX, s.lookY, scale, alpha);
    }
  }

  function drawIskra(x, y, fx, fy, t, alpha, shieldLeft) {
    const r = CONFIG.player.radius;
    const bob = Math.sin(t * 2.4) * 1.5;

    ctx.save();
    ctx.globalAlpha = alpha;

    // Внешнее свечение
    const glowR = 44 + Math.sin(t * 3.1) * 3;
    const g = ctx.createRadialGradient(x, y, 2, x, y, glowR);
    g.addColorStop(0, 'rgba(255,236,170,0.6)');
    g.addColorStop(0.4, 'rgba(255,196,90,0.22)');
    g.addColorStop(1, 'rgba(255,170,60,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, glowR, 0, TAU); ctx.fill();

    // Тело
    ctx.save();
    ctx.shadowColor = 'rgba(255,205,100,0.9)';
    ctx.shadowBlur = 18;
    const body = ctx.createRadialGradient(x - 4, y - 5 + bob, 1, x, y + bob, r);
    body.addColorStop(0, '#fffdf0');
    body.addColorStop(0.55, '#ffe08a');
    body.addColorStop(1, '#f2a23c');
    ctx.fillStyle = body;
    ctx.beginPath(); ctx.arc(x, y + bob, r, 0, TAU); ctx.fill();
    ctx.restore();

    // Усик-огонёк
    ctx.strokeStyle = 'rgba(255,233,170,0.9)';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y + bob - r + 3);
    ctx.quadraticCurveTo(x + 2, y + bob - r - 5, x + 5, y + bob - r - 8);
    ctx.stroke();
    ctx.fillStyle = '#fff4c9';
    ctx.shadowColor = '#ffd76a';
    ctx.shadowBlur = 10;
    ctx.beginPath(); ctx.arc(x + 5, y + bob - r - 8, 2.4 + Math.sin(t * 6) * 0.5, 0, TAU); ctx.fill();
    ctx.shadowBlur = 0;

    // Глаза
    const fl = Math.hypot(fx, fy) || 1;
    const dx = fx / fl, dy = fy / fl;
    const ex = x + dx * 5, ey = y + bob + dy * 5;
    const px = -dy, py = dx;
    for (let s = -1; s <= 1; s += 2) {
      const cx = ex + px * 4.4 * s, cy = ey + py * 4.4 * s;
      ctx.fillStyle = '#fffdf5';
      ctx.beginPath(); ctx.arc(cx, cy, 3.2, 0, TAU); ctx.fill();
      ctx.fillStyle = '#3a2306';
      ctx.beginPath(); ctx.arc(cx + dx * 1.1, cy + dy * 1.1, 1.7, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.beginPath(); ctx.arc(cx + dx * 1.1 - 0.7, cy + dy * 1.1 - 0.7, 0.55, 0, TAU); ctx.fill();
    }

    // Щит «светлячок-хранитель»
    if (shieldLeft > 0) {
      const rr = r + 12 + Math.sin(t * 5) * 1.5;
      ctx.strokeStyle = 'rgba(159,243,255,0.9)';
      ctx.shadowColor = '#7be0ff';
      ctx.shadowBlur = 14;
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(x, y, rr, 0, TAU); ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.globalAlpha = alpha * 0.22;
      ctx.fillStyle = '#7be0ff';
      ctx.beginPath(); ctx.arc(x, y, rr, 0, TAU); ctx.fill();
    }

    ctx.restore();
  }

  function drawPlayer(t) {
    let alpha = 1;
    const p = player;
    if (state.mode === 'playing' && p.invuln > 0 && p.shield <= 0 && p.dash <= 0) {
      alpha = Math.sin(t * 34) > 0 ? 0.35 : 1;
    }
    drawIskra(p.x, p.y, p.faceX, p.faceY, t, alpha, p.shield);
  }

  function drawParticlesLayer() {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < particles.length; i++) {
      const pt = particles[i];
      const a = clamp(pt.life / pt.maxLife, 0, 1);
      ctx.globalAlpha = a * 0.9;
      ctx.fillStyle = pt.color;
      ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.size * (0.4 + 0.6 * a), 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  function drawFloaters() {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < floaters.length; i++) {
      const f = floaters[i];
      const a = clamp(f.life / f.maxLife, 0, 1);
      ctx.globalAlpha = Math.min(1, a * 1.6);
      ctx.font = '700 ' + f.size + 'px "Segoe UI", "Trebuchet MS", sans-serif';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(4,14,18,0.85)';
      ctx.strokeText(f.text, f.x, f.y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.restore();
  }

  function drawVignette() {
    const g = ctx.createRadialGradient(W / 2, H / 2, H * 0.38, W / 2, H / 2, H * 0.98);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,0.55)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  function drawWorld(t) {
    drawStumps();
    for (let i = 0; i < sparks.length; i++) {
      drawSparkAt(sparks[i].x, sparks[i].y, t, sparks[i].phase);
    }
    drawPickups(t);
    drawShadows(t);
    drawParticlesLayer();
    drawPlayer(t);
    drawFloaters();
  }

  function drawMenuScene(t) {
    drawStumps();
    for (let i = 0; i < MENU_SPARKS.length; i++) {
      const s = MENU_SPARKS[i];
      const x = s.x + Math.sin(t * 0.5 + s.phase) * 22;
      const y = s.y + Math.cos(t * 0.42 + s.phase * 1.3) * 16;
      drawSparkAt(x, y, t, s.phase);
    }
    for (let i = 0; i < MENU_SHADOWS.length; i++) {
      const s = MENU_SHADOWS[i];
      const x = s.cx + Math.cos(t * s.speed + s.phase) * s.rx;
      const y = s.cy + Math.sin(t * s.speed * 1.3 + s.phase * 2) * s.ry;
      drawShadowShape(x, y, 17, t + s.phase, 0, 0, 1, 0.9);
    }
  }

  function render(now) {
    const t = now;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(bgCanvas, 0, 0, W, H);

    ctx.save();
    if (state.shake > 0 && (state.mode === 'playing' || state.mode === 'over')) {
      const s = state.shake;
      ctx.translate(rand(-s, s) * 0.55, rand(-s, s) * 0.55);
    }
    drawAmbientFireflies(t);
    if (state.mode === 'menu') drawMenuScene(t); else drawWorld(t);
    ctx.restore();

    drawVignette();
  }

  /* ------------------------- Главный цикл ------------------------- */

  function update(dt) {
    if (state.mode === 'playing') {
      updatePlaying(dt);
    }
    if (state.mode !== 'paused') {
      updateParticles(dt);
      updateFloaters(dt);
      if (state.mode === 'over' && state.shake > 0) {
        state.shake = Math.max(0, state.shake - 48 * dt);
      }
    }
  }

  let lastTs = 0;
  let testClock = 0;
  function frame(ts) {
    requestAnimationFrame(frame);
    if (!lastTs) lastTs = ts;
    let dt = (ts - lastTs) / 1000;
    lastTs = ts;
    if (dt > 0.05) dt = 0.05;
    if (dt < 0) dt = 0;
    update(dt);
    render(ts / 1000);
    updateHud(false);
  }

  /* ------------------------- Ввод ------------------------- */

  const HANDLED = new Set([
    'KeyW', 'KeyA', 'KeyS', 'KeyD',
    'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
    'Space', 'ShiftLeft', 'ShiftRight', 'KeyP', 'Escape', 'KeyM', 'Enter'
  ]);

  window.addEventListener('keydown', function (e) {
    if (HANDLED.has(e.code)) e.preventDefault();
    if (e.repeat) return;

    switch (e.code) {
      case 'Space':
      case 'ShiftLeft':
      case 'ShiftRight':
      case 'Enter':
        if (state.mode === 'menu' || state.mode === 'over') { startGame(); return; }
        if (state.mode === 'paused') { resumeGame(); return; }
        if (state.mode === 'playing' && e.code !== 'Enter') dashRequested = true;
        return;
      case 'KeyP':
      case 'Escape':
        if (state.mode === 'playing') pauseGame();
        else if (state.mode === 'paused') resumeGame();
        return;
      case 'KeyM':
        toggleMute();
        return;
      default:
        keys.add(e.code);
    }
  });

  window.addEventListener('keyup', function (e) {
    keys.delete(e.code);
  });

  window.addEventListener('blur', function () {
    keys.clear();
  });

  document.addEventListener('visibilitychange', function () {
    if (document.hidden && state.mode === 'playing') pauseGame();
  });

  window.addEventListener('resize', layout);

  /* ------------------------- Кнопки ------------------------- */

  function bindUi() {
    function on(el, fn) {
      el.addEventListener('click', function (e) {
        e.preventDefault();
        el.blur();
        ensureAudio();
        fn();
      });
    }
    on(btnPlayEl, startGame);
    on(btnResumeEl, resumeGame);
    on(btnRestartPauseEl, startGame);
    on(btnMenuPauseEl, enterMenu);
    on(btnAgainEl, startGame);
    on(btnMenuOverEl, enterMenu);
    on(btnSoundEl, toggleMute);
    on(btnPauseEl, function () {
      if (state.mode === 'playing') pauseGame();
      else if (state.mode === 'paused') resumeGame();
    });
  }

  /* ------------------------- Публичный API и отладочные хуки ------------------------- */

  window.Iskrinka = {
    version: '1.0.0',
    getState: function () {
      return {
        mode: state.mode,
        result: state.result,
        reason: state.reason,
        score: state.score,
        sparks: state.sparksCollected,
        goal: CONFIG.sparksToWin,
        hearts: state.hearts,
        time: Math.round(state.time * 10) / 10,
        light: state.light,
        combo: state.combo,
        comboTimer: Math.round(state.comboTimer * 100) / 100,
        dashCooldown: Math.round(player.dashCd * 100) / 100,
        dashing: player.dash > 0,
        invulnerable: player.invuln > 0,
        shield: player.shield,
        sparksOnField: sparks.length,
        shadows: shadows.length,
        shadowsActive: shadows.filter(function (s) { return s.spawnT <= 0; }).length,
        pickups: pickups.length,
        muted: state.muted,
        best: state.best,
        player: { x: Math.round(player.x), y: Math.round(player.y) },
        sparkPositions: sparks.map(function (s) { return { x: Math.round(s.x), y: Math.round(s.y) }; }),
        shadowPositions: shadows.map(function (s) { return { x: Math.round(s.x), y: Math.round(s.y) }; })
      };
    },
    start: startGame,
    pause: pauseGame,
    resume: resumeGame,
    toMenu: enterMenu,
    // Хуки только для автотестов и отладки в консоли
    _test: {
      placeSpark: function (x, y) {
        if (sparks.length) { sparks[0].x = x; sparks[0].y = y; }
        else sparks.push(makeSpark(x, y));
      },
      setSparks: function (n) {
        state.sparksCollected = n;
        state.light = Math.min(1, n / CONFIG.sparksToWin);
        updateHud(true);
      },
      setTime: function (sec) { state.time = sec; },
      setHearts: function (n) { state.hearts = n; updateHud(true); },
      spawnShadow: function (x, y) { shadows.push(makeShadow(x, y, 0)); },
      clearShadows: function () { shadows.length = 0; },
      spawnShield: function (x, y) { pickups.push({ type: 'shield', x: x, y: y, life: CONFIG.shield.lifetime, phase: 0 }); },
      setPlayer: function (x, y) { player.x = x; player.y = y; player.vx = 0; player.vy = 0; },
      hurt: function () { hitPlayer({ x: player.x + 20, y: player.y }); },
      // Продвинуть симуляцию вручную (не зависит от requestAnimationFrame)
      step: function (frames, dt) {
        dt = dt || 1 / 60;
        frames = Math.max(0, Math.floor(frames == null ? 1 : frames));
        for (let i = 0; i < frames; i++) {
          update(dt);
          testClock += dt;
          render(testClock);
          updateHud(false);
        }
        return window.Iskrinka.getState();
      }
    }
  };

  /* ------------------------- Запуск ------------------------- */

  function init() {
    setupCanvas();
    layout();
    bindUi();
    updateMenuBest();
    showScreen('menu');
    requestAnimationFrame(frame);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
