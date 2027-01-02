/* =====================================================================
 * 断层行动 2.4 Beta 2 · 拍照模式 + 室内训练场（自包含，可选模块）
 * v26-b2-extra: 不改引擎文件；只通过 __V26_INTERNALS / GAME 操作
 * ===================================================================== */
(function () {
  'use strict';
  const V = window.V26, G = window.GAME, I = window.__V26_INTERNALS, T = window.THREE;
  if (!V || !G || !I || !T) { console.warn('[B2 extra] missing deps'); return; }
  const id = s => document.getElementById(s);
  const SKEY = 'v26_b2_extra_v1';
  let state = { photo: false, filter: 'none', zoom: 1, yaw: 0, pitch: .12, dist: 4.2, training: false };
  try { Object.assign(state, JSON.parse(localStorage.getItem(SKEY) || '{}')); } catch (e) { }
  state.photo = false; state.training = false;
  const save = () => { try { localStorage.setItem(SKEY, JSON.stringify({ filter: state.filter, zoom: state.zoom })); } catch (e) { } };
  const FILTERS = { none: ['原图', 'none'], warm: ['暖阳', 'sepia(.25) saturate(1.25) contrast(1.05) brightness(1.05)'], film: ['胶片', 'sepia(.45) contrast(1.12) saturate(.88)'], neon: ['霓虹', 'saturate(1.6) contrast(1.12) hue-rotate(8deg)'], bwx: ['黑白', 'grayscale(1) contrast(1.18)'] };

  function registerTrainingMap() {
    if (I.MAPS && I.MAPS.custom_b2_training) return 'custom_b2_training';
    try {
      const obstacles = [
        { x: 0, z: 0, w: 5.2, d: 5.2, h: 2.2, color: 0x3d5664, kind: 'metal' },
        { x: -9, z: 4, w: 1.2, d: 7, h: 2.4, color: 0x516776, kind: 'wall' },
        { x: 9, z: 4, w: 1.2, d: 7, h: 2.4, color: 0x516776, kind: 'wall' },
        { x: -4.5, z: 11, w: 2.2, d: 1.2, h: 1.25, color: 0x62747f, kind: 'metal' },
        { x: 0, z: 11.5, w: 2.2, d: 1.2, h: 1.6, color: 0xd97732, kind: 'metal' },
        { x: 4.5, z: 11, w: 2.2, d: 1.2, h: 1.25, color: 0x62747f, kind: 'metal' },
        { x: -9, z: -10, w: 2.6, d: 2.2, h: 1.1, color: 0x536b72, kind: 'metal' },
        { x: 9, z: -10, w: 2.6, d: 2.2, h: 1.1, color: 0x536b72, kind: 'metal' }
      ];
      I.MAPS.custom_b2_training = {
        id: 'custom_b2_training', name: '室内训练场', en: 'INDOOR RANGE', desc: 'Beta 2 训练场：轻松 AI、无敌、无限弹药',
        size: 17, ground: 0x29323b, sky: 0x1a2635, fog: 0x18212c, sun: 0xbfe5ff, ambient: 0x7fa4c4, skyBottom: 0x1a2533,
        sunPower: 2.2, hemiPower: 2.0, fogDensity: .0045, acesExposure: 1.1, weather: 'clear', zones: [], spawns: [[0, -14], [0, 14]],
        features: ['室内靶场', '轻松 AI', '无敌/无限弹药'], winScore: 999,
        custom: { obstacles }
      };
    } catch (e) { console.warn('[B2 extra] training map', e); }
    return 'custom_b2_training';
  }

  function ensureUI() {
    if (id('v26-b2-extra-css')) { } // CSS injected separately by build
    if (!id('v26-b2-photo-btn')) {
      const b = document.createElement('button'); b.id = 'v26-b2-photo-btn'; b.type = 'button'; b.title = '拍照模式 F9'; b.textContent = '📷 拍照'; b.addEventListener('click', () => openPhoto()); document.body.appendChild(b);
    }
    if (!id('v26-b2-photo-ui')) {
      const el = document.createElement('div'); el.id = 'v26-b2-photo-ui'; el.className = 'v26-b2-photo-ui';
      el.innerHTML = `<div class="b2p-top"><span>📷 拍照模式</span><small>拖动鼠标环绕 · 滚轮变焦 · F9 退出</small></div><div class="b2p-bottom"><label>滤镜 <select id="v26-b2-photo-filter">${Object.keys(FILTERS).map(k => `<option value="${k}">${FILTERS[k][0]}</option>`).join('')}</select></label><label>变焦 <input id="v26-b2-photo-zoom" type="range" min="0.6" max="1.8" step="0.05" value="${state.zoom}"></label><span class="b2p-spacer"></span><button type="button" class="b2p-btn" id="v26-b2-photo-save">保存 PNG</button><button type="button" class="b2p-btn primary" id="v26-b2-photo-exit">退出拍照</button></div>`;
      document.body.appendChild(el);
      id('v26-b2-photo-filter').value = state.filter;
      id('v26-b2-photo-filter').addEventListener('change', e => { state.filter = e.target.value; applyPhotoFilter(); save(); });
      id('v26-b2-photo-zoom').addEventListener('input', e => { state.zoom = +e.target.value; save(); });
      id('v26-b2-photo-save').addEventListener('click', savePhoto);
      id('v26-b2-photo-exit').addEventListener('click', closePhoto);
    }
    if (!id('v26-b2-training-hud')) {
      const h = document.createElement('div'); h.id = 'v26-b2-training-hud'; h.className = 'v26-b2-training-hud'; h.innerHTML = '<span>🎯 室内训练场 · 无敌 · 无限弹药</span><button type="button" id="v26-b2-training-exit">离开训练场</button>'; document.body.appendChild(h);
      id('v26-b2-training-exit').addEventListener('click', () => { state.training = false; try { I.returnLobby(); } catch (e) { } syncBody(); });
    }
  }

  function applyPhotoFilter() {
    const cv = I.renderer && I.renderer.domElement; if (!cv) return;
    if (!state.photo) return;
    cv.style.filter = FILTERS[state.filter] ? FILTERS[state.filter][1] : 'none';
  }
  function syncBody() {
    document.body.classList.toggle('v26-b2-photo', !!state.photo);
    document.body.classList.toggle('v26-b2-training', !!state.training);
  }
  function openPhoto() {
    if (G.state !== 'PLAYING') return;
    try { if (V.S) V.S.perspective = '3p'; if (V.switchPerspective && V.S && V.S.perspective !== '3p') V.switchPerspective('3p'); } catch (e) { }
    state.photo = true; state.yaw = (I.yaw || 0) + Math.PI; state.pitch = .16; state.dist = 4.2; syncBody();
    const sel = id('v26-b2-photo-filter'); if (sel) sel.value = state.filter; applyPhotoFilter();
  }
  function closePhoto() {
    state.photo = false; syncBody();
    const cv = I.renderer && I.renderer.domElement;
    if (cv) { cv.style.filter = 'none'; }
    try { V.applySettings && V.applySettings(); } catch (e) { }
  }
  function savePhoto() {
    try {
      const cv = I.renderer.domElement; I.renderer.render(I.scene, I.camera);
      const w = cv.width, h = cv.height; const out = document.createElement('canvas'); out.width = w; out.height = h; const ctx = out.getContext('2d');
      ctx.filter = (FILTERS[state.filter] && FILTERS[state.filter][1]) || 'none';
      ctx.drawImage(cv, 0, 0, w, h); ctx.filter = 'none';
      const pad = Math.round(w * .022); ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = Math.max(2, Math.round(w / 500)); ctx.strokeRect(pad, pad, w - pad * 2, h - pad * 2);
      ctx.fillStyle = 'rgba(255,255,255,.8)'; ctx.font = `${Math.max(12, Math.round(w / 70))}px sans-serif`; ctx.fillText('断层行动 2.4 Beta 2 · 拍照模式', pad + 14, h - pad - 14);
      const a = document.createElement('a'); a.download = 'duanceng-beta2-photo-' + Date.now() + '.png'; a.href = out.toDataURL('image/png'); a.click();
      V.toast && V.toast('照片已保存（PNG 已开始下载）');
    } catch (e) { V.toast && V.toast('保存照片失败：' + e.message, true); }
  }
  function enterPhotoFromHome() { if (G.state === 'LOBBY') { V.toast && V.toast('先进一局游戏，再按 F9 或点“拍照”按钮'); } }
  function startTraining(opts) {
    opts = opts || {}; ensureUI(); registerTrainingMap(); state.training = true;
    try {
      const ok = I.startConfigured({ map: 'custom_b2_training', mode: 'tdm', primary: opts.primary || 'm4', secondary: opts.secondary || 'pistol', operator: (I.OPERATORS && I.OPERATORS.mech) ? 'mech' : 'zhabei', difficulty: 'easy', botCount: 6 });
      if (!ok) { state.training = false; V.toast && V.toast('训练场启动失败', true); }
      else { syncBody(); V.toast && V.toast('室内训练场：轻松 AI · 无敌 · 无限弹药'); }
    } catch (e) { state.training = false; V.toast && V.toast('训练场启动失败：' + e.message, true); }
    return state.training;
  }
  // key and pointer handling for photo orbit
  window.addEventListener('keydown', e => {
    if (e.code === 'F9') { e.preventDefault(); if (state.photo) closePhoto(); else if (G.state === 'PLAYING') openPhoto(); }
    if (e.code === 'Escape' && state.photo) closePhoto();
    if (state.photo && ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'KeyC', 'KeyZ'].includes(e.code)) { /* 拍照时仍允许引擎按键，仅作提示 */ }
  }, true);
  let dragging = false, lx = 0, ly = 0;
  window.addEventListener('pointerdown', e => { if (state.photo && e.target && e.target.id === 'game-canvas') { dragging = true; lx = e.clientX; ly = e.clientY; } }, true);
  window.addEventListener('pointermove', e => { if (!dragging || !state.photo) return; const dx = e.clientX - lx, dy = e.clientY - ly; lx = e.clientX; ly = e.clientY; state.yaw += dx * .008; state.pitch = Math.max(-.45, Math.min(.9, state.pitch + dy * .005)); }, true);
  window.addEventListener('pointerup', () => { dragging = false; }, true);
  window.addEventListener('wheel', e => { if (state.photo) { state.dist = Math.max(2.0, Math.min(9.0, state.dist + Math.sign(e.deltaY) * .35)); const z = id('v26-b2-photo-zoom'); if (z) z.value = String(state.zoom); } }, { passive: true });

  // wrapper: after ui's beforeRender, override camera in photo mode; top up training
  const prevBefore = V.beforeRender;
  V.beforeRender = function (dt, st) {
    try { if (prevBefore) prevBefore(dt, st); } catch (e) { }
    try {
      if (id('v26-b2-photo-btn')) id('v26-b2-photo-btn').style.display = (st === 'PLAYING' && !state.photo) ? 'flex' : 'none';
      const th = id('v26-b2-training-hud'); if (th) th.style.display = (state.training && st === 'PLAYING') ? 'flex' : 'none';
      if (state.photo && st !== 'PLAYING') { closePhoto(); }
      if (state.photo && st === 'PLAYING' && I.player && I.camera) {
        const p = I.player.position, c = I.camera, cy = Math.cos(state.pitch), sy = Math.sin(state.pitch), cp = Math.cos(state.yaw), sp = Math.sin(state.yaw);
        const cx = p.x + sp * cy * state.dist, cz = p.z + cp * cy * state.dist, yy = p.y + 1.25 + sy * state.dist;
        c.position.set(cx, Math.max(.3, yy), cz); c.lookAt(p.x, p.y + 1.05, p.z); c.fov = 74 / Math.max(.5, Number(state.zoom) || 1); c.updateProjectionMatrix(); c.updateMatrixWorld();
        const cv = I.renderer && I.renderer.domElement; if (cv) { const f = (FILTERS[state.filter] && FILTERS[state.filter][1]) || 'none'; if (cv.style.filter !== f) cv.style.filter = f; }
      }
      if (state.training && st === 'PLAYING' && I.player) {
        const p = I.player; if (p.alive) { p.debugGod = true; p.hp = 100; p.armor = Math.max(p.armor || 0, 100); p.grenades = 9; p.flashbangs = 9; p.smokes = 9; p.medkits = 9; }
        if (p.weapon && p.weapon.id !== 'knife') { p.weapon.reserve = 999; try { p.weapon.ammo = Math.max(p.weapon.ammo || 0, 1); } catch (e) { } }
        if (window.__V26_EQUIP && window.__V26_EQUIP.inventory) { try { Object.assign(window.__V26_EQUIP.inventory, { sticky: 9, molotov: 9, tomahawk: 9 }); } catch (e) { } }
      }
      if (!state.training && st === 'PLAYING') { /* 离开训练场状态由 returnLobby 处理 */ }
    } catch (e) { }
  };

  // public API for home integration
  V.BETA2_EXTRA = {
    startTraining, openPhoto, closePhoto, registerTrainingMap,
    get photo() { return state.photo; }, get training() { return state.training; }
  };
  // F9/photo hint button; add home training/photo entry buttons when home exists
  function bindHomeEntries() {
    const home = id('v26-b2-home'); if (!home || home.dataset.b2extra) return; home.dataset.b2extra = '1';
    const bar = document.createElement('div'); bar.id = 'v26-b2-extra-nav';
    bar.innerHTML = '<button type="button" data-b2extra="training">🎯 训练场</button><button type="button" data-b2extra="photo">📷 拍照模式</button>';
    // 优先找 home 的导航容器；找不到就放在 home 右下角的固定玻璃条
    const nav = home.querySelector('.b2-nav') || home.querySelector('nav') || home;
    if (nav === home) bar.classList.add('b2-extra-fixed'); else bar.classList.add('b2-extra-inline');
    nav.appendChild(bar);
    bar.addEventListener('click', e => { const b = e.target.closest('[data-b2extra]'); if (!b) return; if (b.dataset.b2extra === 'training') startTraining(); else if (G.state === 'LOBBY') { V.toast && V.toast('先进一局游戏，再点右上角“📷 拍照”或按 F9'); } else openPhoto(); });
  }
  const iv = setInterval(() => { try { ensureUI(); bindHomeEntries(); } catch (e) { } }, 700);
  if (document.readyState !== 'loading') { try { ensureUI(); bindHomeEntries(); } catch (e) { } } else document.addEventListener('DOMContentLoaded', () => { try { ensureUI(); bindHomeEntries(); } catch (e) { } });
})();
