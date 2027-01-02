/* =====================================================================
 * 断层行动 2.4 Beta 2 · 玩家层（V26）
 * 视角切换 / 设置 / 外观工坊 / 键位 / 触控 CODM / 部署动画 / MVP 兔子舞
 * ===================================================================== */
(function () {
  'use strict';
  if (window.V26) return;
  const T = window.THREE, G = window.GAME, I = window.__V26_INTERNALS, R = window.V26_RIG;
  const $ = s => document.querySelector(s), $$ = s => Array.from(document.querySelectorAll(s));
  const $$id = id => document.getElementById(id);
  if (!T || !G || !I || !R) { console.error('[V26] init failed', !!T, !!G, !!I, !!R); return; }
  const V26 = window.V26 = { version: '2.4 Beta 2', ready: false };
  const SKEY = 'v26_settings_v1', KKEY = 'v26_keys_v1', IKEY = 'v26_input_mode_effective';
  const DEFAULTS = {
    brightness: 100, contrast: 100, saturation: 100, fov: 74,
    ssr: 1, ssao: 1, rtStrength: 45, aoStrength: 72,
    superRes: 'quality', sharpen: 60,
    antiFlicker: 1, showFps: 0, reduceFlash: 0,
    glassBlur: 26, perspective: '1p',
    touchScheme: 'codm', touchScale: 100, touchAlpha: 100, inputMode: 'auto'
  };
  const S = Object.assign({}, DEFAULTS);
  try { Object.assign(S, JSON.parse(localStorage.getItem(SKEY) || '{}')); } catch (e) { }
  if (S.perspective === '2p') S.perspective = '3p';
  const saveS = () => { try { localStorage.setItem(SKEY, JSON.stringify(S)); } catch (e) { } };
  const defKeys = {
    interact: 'KeyE', drop: 'KeyQ', frag: 'KeyG', sticky: 'Digit5', molotov: 'Digit6', tomahawk: 'Digit7',
    flash: 'Digit8', smoke: 'Digit9', operatorSkill: 'KeyH', perspective: 'KeyU'
  };
  const KEY_LABELS = {
    interact: ['交互 / 战术技能', '靠近目标时交互；否则释放战术技能（E）'],
    drop: ['丢弃当前枪械', '丢掉手里的主/副武器，切到下一把'],
    frag: ['破片手雷', '现有破片手雷，直接投出'],
    sticky: ['粘弹手雷', '粘雷（高抛、落地引爆）'],
    molotov: ['燃烧瓶', '区域封锁 / 持续灼烧'],
    tomahawk: ['战术飞斧', '可回收飞斧（命中即杀）'],
    flash: ['闪光弹', '致盲敌人'],
    smoke: ['烟雾弹', '制造烟幕'],
    operatorSkill: ['战术技能', '与 H 相同；E 无交互时也会释放'],
    perspective: ['切换视角', '第一 / 第三 / 第二人称循环']
  };
  let KM = Object.assign({}, defKeys);
  try { Object.assign(KM, JSON.parse(localStorage.getItem(KKEY) || '{}')); } catch (e) { }
  const saveKM = () => { try { localStorage.setItem(KKEY, JSON.stringify(KM)); } catch (e) { } };
  const keyName = c => String(c || '').replace('Key', '').replace('Digit', '').toUpperCase();
  let listeningKey = null;
  let playerRig = null, prevState = 'LOBBY', prevTime = performance.now();
  let fpsAcc = 0, fpsFrames = 0, fpsLast = 0;
  let animStage = null, mvp = null, deploy = null;
  let effectiveInput = 'kbm';
  const isCoarse = () => window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  const hasTouch = () => (navigator.maxTouchPoints || 0) > 0 || isCoarse();

  V26.S = S; V26.KM = KM;

  // ---------------- 小工具 ----------------
  function toast(msg, bad) {
    let el = $$id('v26-toastline');
    if (!el) { el = document.createElement('div'); el.id = 'v26-toastline'; document.body.appendChild(el); }
    el.textContent = msg; el.style.borderColor = bad ? 'rgba(255,120,120,.6)' : 'rgba(108,231,255,.35)';
    el.classList.add('show'); clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('show'), 2200);
  }
  V26.toast = toast;
  function keyLabel(code) {
    if (!code) return '—';
    if (code.startsWith('Key')) return code.slice(3);
    if (code.startsWith('Digit')) return code.slice(5);
    if (/^F\d+$/.test(code)) return code;
    const m = { Space: '空格', ShiftLeft: '左Shift', ShiftRight: '右Shift', ControlLeft: '左Ctrl', ControlRight: '右Ctrl', AltLeft: '左Alt', AltRight: '右Alt', Backquote: '`', Tab: 'Tab', Enter: '回车', Escape: 'Esc', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' };
    return m[code] || code;
  }

  // ---------------- 设置实际生效 ----------------
  const SR_SCALES = { off: 1, quality: .85, balanced: .72, performance: .60 };
  function rtIntensity() { return Math.max(0, Math.min(1.2, Number(S.rtStrength || 45) / 100 * .85)); }
  function aoIntensity() { return Math.max(0, Math.min(1, Number(S.aoStrength == null ? 72 : S.aoStrength) / 100)); }
  function ensureSRFilter() {
    if ($$id('v26-sr-sharpen')) return;
    try {
      const NS = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(NS, 'svg'); svg.id = 'v26-svg-defs'; svg.setAttribute('width', '0'); svg.setAttribute('height', '0'); svg.setAttribute('aria-hidden', 'true'); svg.style.cssText = 'position:absolute;left:-9999px;top:-9999px;pointer-events:none';
      const defs = document.createElementNS(NS, 'defs'); const filter = document.createElementNS(NS, 'filter'); filter.id = 'v26-sr-sharpen'; filter.setAttribute('x', '-2%'); filter.setAttribute('y', '-2%'); filter.setAttribute('width', '104%'); filter.setAttribute('height', '104%'); filter.setAttribute('color-interpolation-filters', 'sRGB');
      const conv = document.createElementNS(NS, 'feConvolveMatrix'); conv.id = 'v26-sr-conv'; conv.setAttribute('order', '3'); conv.setAttribute('preserveAlpha', 'true'); conv.setAttribute('edgeMode', 'duplicate'); conv.setAttribute('kernelMatrix', '0 -0.12 0 -0.12 1.48 -0.12 0 -0.12 0');
      filter.appendChild(conv); defs.appendChild(filter); svg.appendChild(defs); document.body.appendChild(svg);
    } catch (e) { console.warn('[V26] SR filter', e); }
  }
  function applyCanvasFilter() {
    const canvas = I.renderer && I.renderer.domElement; if (!canvas) return;
    const parts = [];
    if ((S.superRes || 'off') !== 'off' && Number(S.sharpen) > 0) {
      ensureSRFilter(); const conv = $$id('v26-sr-conv');
      if (conv) { const k = Math.max(0, Math.min(.22, Number(S.sharpen) / 100 * .20)); conv.setAttribute('kernelMatrix', `0 ${-k} 0 ${-k} ${1 + 4 * k} ${-k} 0 ${-k} 0`); parts.push('url(#v26-sr-sharpen)'); }
    }
    if (Number(S.brightness) !== 100 || Number(S.contrast) !== 100 || Number(S.saturation) !== 100) parts.push(`brightness(${S.brightness}%) contrast(${S.contrast}%) saturate(${S.saturation}%)`);
    canvas.style.filter = parts.length ? parts.join(' ') : 'none';
  }
  function applySR(force, updateFilter) {
    try {
      const r = I.renderer; if (!r) return;
      if (V26._srBasePR == null) V26._srBasePR = r.getPixelRatio() || 1;
      const want = (V26._srBasePR || 1) * (SR_SCALES[S.superRes] || 1);
      const key = want.toFixed(3) + '|' + window.innerWidth + 'x' + window.innerHeight;
      if (force || V26._srKey !== key || Math.abs(r.getPixelRatio() - want) > .002) {
        r.setPixelRatio(want); r.setSize(window.innerWidth, window.innerHeight, false); V26._srKey = key;
      }
    } catch (e) { }
    if (updateFilter !== false) applyCanvasFilter();
  }
  V26._applySR = applySR;
  function applySettings() {
    const b = document.body;
    b.classList.add('v26-glass-ui');
    b.classList.toggle('v26-reduce-flash', !!S.reduceFlash);
    b.classList.toggle('v26-touch-codm', S.touchScheme === 'codm');
    b.classList.toggle('v26-touch-classic', S.touchScheme === 'classic');
    document.documentElement.style.setProperty('--v26-touch-scale', (Number(S.touchScale) / 100).toFixed(2));
    document.documentElement.style.setProperty('--v26-touch-alpha', (Number(S.touchAlpha) / 100).toFixed(2));
    document.documentElement.style.setProperty('--v26-blur', Number(S.glassBlur) + 'px');
    applySR(true);
    try {
      if (window.__SSR) window.__SSR.enabled = !!S.ssr;
      if (window.__SSAO) window.__SSAO.enabled = !!S.ssao;
      try { if (window.__SSR && 'intensity' in window.__SSR) window.__SSR.intensity = rtIntensity(); } catch (e) { }
      try { if (window.__SSAO && 'intensity' in window.__SSAO) window.__SSAO.intensity = aoIntensity(); } catch (e) { }
      localStorage.setItem('fdc-ssr', S.ssr ? '1' : '0');
      localStorage.setItem('fdc-ssao', S.ssao ? '1' : '0');
    } catch (e) { }
    try {
      if (I.camera && G.state === 'PLAYING' && I.adsBlend < .05) { I.camera.fov = Number(S.fov); I.camera.updateProjectionMatrix(); }
    } catch (e) { }
    try {
      const fps = $$id('v26-fps'); if (fps) fps.style.display = S.showFps ? 'block' : 'none';
    } catch (e) { }
    applyInputClasses();
    const pill = $$id('v26-viewpill'); if (pill) pill.innerHTML = `视角 <b>${perspectiveLabel(S.perspective)}</b><span>·</span><span>${effectiveInput === 'touch' ? (S.touchScheme === 'codm' ? 'CODM 触控' : '经典触控') : '键鼠'}</span><span>·</span><span>U 切换</span>`;
    refreshSettingsUI();
    saveS();
  }
  V26.applySettings = applySettings;
  function perspectiveLabel(p) { return p === '3p' ? '第三人称' : p === '2p' ? '第二人称' : '第一人称'; }
  function refreshSettingsUI() {
    $$('[data-set]').forEach(el => {
      const k = el.dataset.set, v = S[k];
      if (el.type === 'range') { el.value = v; const o = el.parentElement && el.parentElement.querySelector('output'); if (o) o.textContent = el.dataset.unit === 'deg' ? v + '°' : (el.dataset.unit === 'px' ? v + 'px' : v + '%'); }
      if (el.classList.contains('v26-switch')) el.classList.toggle('on', !!v);
    });
    $$('[data-setseg]').forEach(box => {
      const k = box.dataset.setseg;
      box.querySelectorAll('button').forEach(b => b.classList.toggle('on', String(b.dataset.val) === String(S[k])));
    });
  }

  // ---------------- 视角 / 玩家骨架 ----------------
  function ensurePlayerRig(force) {
    if (!G.scene) return null;
    if (playerRig && !force) return playerRig;
    if (playerRig) { try { G.scene.remove(playerRig); } catch (e) { } }
    try { playerRig = R.createPlayerRig(); G.scene.add(playerRig); } catch (e) { console.warn('[V26] player rig', e); playerRig = null; }
    return playerRig;
  }
  V26.rebuildPlayerRig = () => ensurePlayerRig(true);
  V26.playerPose = function () {
    const p = I.player; if (!p) return 'idle';
    if (p.prone) return 'prone';
    if (I.keys && I.keys.KeyC) return 'crouch';
    if (!I.onGround) return 'jump';
    const k = I.keys || {};
    const mv = k.KeyW || k.KeyS || k.KeyA || k.KeyD || k.ArrowUp || k.ArrowDown || k.ArrowLeft || k.ArrowRight;
    if (mv) return (k.ShiftLeft || k.ShiftRight) ? 'run' : 'walk';
    return 'idle';
  };
  function switchPerspective(next) {
    const order = ['1p', '3p'];
    S.perspective = order.includes(next) ? next : order[(order.indexOf(S.perspective) + 1) % 3];
    if (S.perspective === '1p' && G.gunRig) { try { G.gunRig.visible = true; } catch (e) { } }
    applySettings(); toast('视角：' + perspectiveLabel(S.perspective));
  }
  V26.switchPerspective = switchPerspective;

  // ---------------- 键位 / 鼠标键盘 ----------------
  function typingTarget(e) {
    const t = e.target, tag = t && t.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable);
  }
  function modalOpen() { return !!document.querySelector('.v26-modal:not(.v26-hidden)'); }
  function dropCurrentGun() {
    if (G.state !== 'PLAYING' || !I.player || !I.player.alive) return;
    const p = I.player, slot = I.currentSlot;
    if (slot === 2) { toast('手里只有近战武器，没有枪可丢'); return; }
    const w = I.currentWeapon(); const id = w && w.id; const cfg = I.WEAPONS[id] || {};
    if (!id || id === 'knife') { toast('没有枪可丢了'); return; }
    try {
      const mesh = I.createWeaponModel(id); mesh.scale.setScalar(.95);
      const fx = -Math.sin(I.yaw), fz = -Math.cos(I.yaw);
      mesh.position.set(p.position.x + fx * .95, .28, p.position.z + fz * .95);
      mesh.rotation.set(0, I.yaw + Math.PI / 2, Math.PI / 2);
      G.scene.add(mesh);
      (V26._dropped = V26._dropped || []).push(mesh);
    } catch (e) { }
    try { p.loadout[slot] = I.makeWeapon('knife'); } catch (e) { }
    try { I.switchSlot(slot === 0 ? 1 : 0); } catch (e) { }
    toast('已丢弃 ' + (cfg.name || '枪械') + ' · ' + keyLabel(KM.drop));
  }
  function useEquipType(type) {
    if (G.state !== 'PLAYING') return;
    if (type === 'frag') { I.throwGrenade('frag'); return; }
    if (type === 'flash') { I.throwGrenade('flash'); return; }
    if (type === 'smoke') { I.throwGrenade('smoke'); return; }
    if (window.__V26_EQUIP) window.__V26_EQUIP.chooseEquip(type);
    else toast('战术装备模块未就绪', true);
  }
  function cyclePerspectiveKey() { switchPerspective(); }
  function handleKeyDown(e) {
    if (typingTarget(e)) return;
    if (listeningKey) {
      e.preventDefault(); e.stopImmediatePropagation();
      if (e.code === 'Escape') { listeningKey = null; refreshKeyUI(); return; }
      if (e.code === 'Tab') return;
      const old = Object.keys(KM).find(k => KM[k] === e.code && k !== listeningKey) || null;
      // 允许重复键：交换，避免冲突
      if (old) KM[old] = KM[listeningKey];
      KM[listeningKey] = e.code; listeningKey = null; saveKM(); refreshKeyUI(); toast('已绑定 ' + keyLabel(e.code)); return;
    }
    if (modalOpen()) return;
    if (e.code === KM.perspective && !e.repeat) { e.preventDefault(); e.stopImmediatePropagation(); cyclePerspectiveKey(); return; }
    if (G.state !== 'PLAYING') return;
    if (e.repeat) return;
    // 第二人称是观察视角：不拦截普通射击
    for (const act of ['drop', 'frag', 'sticky', 'molotov', 'tomahawk', 'flash', 'smoke', 'operatorSkill']) {
      if (e.code === KM[act]) {
        e.preventDefault(); e.stopImmediatePropagation();
        if (act === 'drop') dropCurrentGun();
        else if (act === 'operatorSkill') I.activateOperatorSkill();
        else useEquipType(act);
        return;
      }
    }
    if (e.code === KM.interact) {
      if (I.selectedMode === 'snd') return; // SND 的装包 / 拆包由长按 E 扩展处理
      if (e.preventDefault) { e.preventDefault(); e.stopImmediatePropagation(); }
      const it = I.interactionCandidate();
      if (it) I.interact();
      else I.activateOperatorSkill();
    }
  }
  window.addEventListener('keydown', handleKeyDown, true);

  // ---------------- 输入模式（触屏 / 键鼠自动切换） ----------------
  function applyInputClasses() {
    const b = document.body;
    b.classList.toggle('v26-input-touch', effectiveInput === 'touch');
    b.classList.toggle('v26-input-kbm', effectiveInput !== 'touch');
  }
  function ensureTouchBound() {
    if (window.__V26_FORCE_TOUCH_BOUND) return;
    if (document.body.classList.contains('is-mobile')) { window.__V26_FORCE_TOUCH_BOUND = true; return; }
    try {
      if (I.initTouchControls) { I.initTouchControls(true); window.__V26_FORCE_TOUCH_BOUND = true; }
    } catch (e) { console.warn('[V26] late touch bind', e); }
  }
  function chooseEffectiveInput() {
    if (S.inputMode === 'touch') effectiveInput = 'touch';
    else if (S.inputMode === 'kbm') effectiveInput = 'kbm';
    else {
      const urlTouch = /[?&]touch=1/.test(location.search);
      effectiveInput = urlTouch || bIsTouch() ? 'touch' : 'kbm';
    }
    applyInputClasses();
    if (effectiveInput === 'touch') ensureTouchBound();
  }
  function bIsTouch() {
    if (/[?&]touch=1/.test(location.search)) return true;
    if (/[?&]kbm=1/.test(location.search)) return false;
    // 注意：部分桌面 Chrome / 远程桌面也会报告 maxTouchPoints>0，但 primary pointer 是细指针；不能据此直接判触屏。
    return isCoarse() || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
  }
  function setEffectiveInput(kind, fromAuto) {
    if (S.inputMode !== 'auto' && fromAuto) return;
    if (effectiveInput === kind) return;
    effectiveInput = kind; applyInputClasses();
    if (kind === 'touch') ensureTouchBound();
    if (!fromAuto) chooseEffectiveInput();
    toast(kind === 'touch' ? '已切换到触屏方案' : '已切换到键鼠方案');
  }
  function initInputDetection() {
    chooseEffectiveInput();
    window.addEventListener('pointerdown', e => {
      if (e.pointerType === 'touch') setEffectiveInput('touch', true);
      else if (e.pointerType === 'mouse' && S.inputMode === 'auto') setEffectiveInput('kbm', true);
    }, true);
    window.addEventListener('keydown', e => { if (!e.repeat && !typingTarget(e) && e.code !== 'Tab') setEffectiveInput('kbm', true); }, true);
    window.addEventListener('mousemove', e => { if (Math.abs(e.movementX || 0) + Math.abs(e.movementY || 0) > 3) setEffectiveInput('kbm', true); }, { passive: true });
    // iPad + 妙控键盘/鼠标：键鼠事件会把 body 切到 v26-input-kbm；触摸再切回触屏
    window.__V26_SET_INPUT = (k) => { S.inputMode = k; saveS(); applySettings(); };
  }
  V26.setInputMode = function (k) { S.inputMode = k; applySettings(); chooseEffectiveInput(); };
  V26.getEffectiveInput = () => effectiveInput;

  // ---------------- 触控 CODM 新方案 ----------------
  const TBTN = [
    ['fire', '开火</br><small>长按连发</small>'], ['ads', '瞄准'], ['jump', '跳跃'], ['crouch', '蹲/滑铲'], ['reload', '换弹'], ['swap', '切枪'],
    ['skill', '技能'], ['equip', '装备'], ['camera', '视角'], ['pause', 'Ⅱ'], ['score', '战绩'], ['interact', '交互']
  ];
  const TEQ = [
    ['frag', '破片手雷', '手雷'], ['sticky', '粘弹手雷', '黏弹'], ['molotov', '燃烧瓶', '燃烧'], ['tomahawk', '战术飞斧', '飞斧'],
    ['flash', '闪光弹', '闪光'], ['smoke', '烟雾弹', '烟雾'], ['medkit', '急救针', '急救'], ['interact', '交互 / 技能', '交互']
  ];
  function initTouchUI() {
    if ($$id('v26-touch-ui')) return;
    const wrap = document.createElement('div'); wrap.id = 'v26-touch-ui';
    wrap.innerHTML = TBTN.map(([k, t]) => `<button type="button" class="v26-tbtn ${k}" data-v26btn="${k}" aria-label="${t.replace(/<[^>]+>/g, '')}">${t}</button>`).join('') +
      `<div id="v26-touch-equip">${TEQ.map(([k, name, short]) => `<button type="button" class="v26-teq" data-v26eq="${k}"><span>${short}</span><small>${k === 'medkit' ? '' : k === 'interact' ? '' : '×0'}</small></button>`).join('')}</div>`;
    document.body.appendChild(wrap);
    const original = id => $$id(id);
    function synthPointer(el, type, pid) {
      if (!el) return;
      try { el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: pid, pointerType: 'touch', isPrimary: true, clientX: 10, clientY: 10, button: 0, buttons: type === 'pointerup' ? 0 : 1 })); } catch (e) { }
    }
    function sendDown(id, pid) { synthPointer(original(id), 'pointerdown', pid); }
    function sendUp(id, pid) { synthPointer(original(id), 'pointerup', pid); }
    let pidSeq = 7100;
    wrap.addEventListener('pointerdown', e => {
      const btn = e.target.closest('[data-v26btn]'); if (!btn) return;
      e.preventDefault(); e.stopPropagation();
      if (G.state !== 'PLAYING') return;
      const k = btn.dataset.v26btn;
      if (k === 'fire') { btn._pid = ++pidSeq; btn.classList.add('active'); sendDown('touch-fire', btn._pid); return; }
      if (k === 'ads') { sendDown('touch-ads', ++pidSeq); return; }
      if (k === 'jump') { sendDown('touch-jump', ++pidSeq); return; }
      if (k === 'crouch') { sendDown('touch-crouch', ++pidSeq); return; }
      if (k === 'reload') { I.startReload(); return; }
      if (k === 'swap') { sendDown('touch-weapon', ++pidSeq); return; }
      if (k === 'skill') { I.activateOperatorSkill(); return; }
      if (k === 'equip') { $$id('v26-touch-equip').classList.toggle('open'); syncTouchEquipCounts(); return; }
      if (k === 'camera') { switchPerspective(); return; }
      if (k === 'pause') { sendDown('touch-pause', ++pidSeq); return; }
      if (k === 'score') { btn._pid = ++pidSeq; sendDown('touch-score', btn._pid); return; }
      if (k === 'interact') { if (I.interactionCandidate()) I.interact(); else I.activateOperatorSkill(); return; }
    }, true);
    wrap.addEventListener('pointerup', e => {
      const btn = e.target.closest('[data-v26btn]'); if (!btn) return;
      e.preventDefault(); e.stopPropagation();
      const k = btn.dataset.v26btn;
      if (k === 'fire') { btn.classList.remove('active'); if (btn._pid) sendUp('touch-fire', btn._pid); }
      if (k === 'score') { if (btn._pid) sendUp('touch-score', btn._pid); }
    }, true);
    wrap.addEventListener('pointercancel', e => {
      const btn = e.target.closest('[data-v26btn]'); if (!btn) return;
      if (btn.dataset.v26btn === 'fire' && btn._pid) { btn.classList.remove('active'); sendUp('touch-fire', btn._pid); }
      if (btn.dataset.v26btn === 'score' && btn._pid) sendUp('touch-score', btn._pid);
    }, true);
    $$id('v26-touch-equip').addEventListener('pointerdown', e => {
      const btn = e.target.closest('[data-v26eq]'); if (!btn) return;
      e.preventDefault(); e.stopPropagation();
      const k = btn.dataset.v26eq;
      if (k === 'interact') { if (I.interactionCandidate()) I.interact(); else I.activateOperatorSkill(); }
      else if (k === 'medkit') I.useMedkit();
      else useEquipType(k);
      $$id('v26-touch-equip').classList.remove('open');
    }, true);
  }
  function syncTouchEquipCounts() {
    const box = $$id('v26-touch-equip'); if (!box || !I.player) return;
    const p = I.player, inv = window.__V26_EQUIP && window.__V26_EQUIP.inventory || {};
    const counts = { frag: p.grenades, sticky: inv.sticky, molotov: inv.molotov, tomahawk: inv.tomahawk, flash: p.flashbangs, smoke: p.smokes, medkit: p.medkits, interact: '' };
    box.querySelectorAll('.v26-teq').forEach(b => { const k = b.dataset.v26eq; const s = b.querySelector('small'); if (s) s.textContent = k === 'medkit' ? ('×' + (counts[k] || 0)) : k === 'interact' ? '' : (counts[k] == null ? '×0' : '×' + counts[k]); });
  }

  // ---------------- 部署动画（开局） ----------------
  function startDeploy() {
    if (!deploy) {
      const el = document.createElement('div'); el.id = 'v26-deploy'; el.className = 'v26-hidden';
      el.innerHTML = `<canvas id="v26-deploy-canvas"></canvas><div class="v26-deploy-scan"></div><div class="v26-deploy-ui"><div class="v26-deploy-kicker">BETA 2 · LOCAL BATTLEFIELD</div><div class="v26-deploy-title">小队正在部署</div><div class="v26-deploy-sub">SQUAD INSERTION · 进入本地战场</div><div class="v26-deploy-bar"><i></i></div></div>`;
      document.body.appendChild(el);
      deploy = { el, canvas: el.querySelector('canvas'), active: false, t: 0, dur: 2.35, started: 0, renderer: null, scene: null, camera: null, rigs: [], raf: 0 };
      try {
        const r = deploy.renderer = new T.WebGLRenderer({ canvas: deploy.canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
        r.setPixelRatio(Math.min(1.5, window.devicePixelRatio || 1)); r.setClearColor(0x000000, 0);
        deploy.scene = new T.Scene();
        deploy.camera = new T.PerspectiveCamera(33, 1, .1, 80); deploy.camera.position.set(0, 2.15, 7.4); deploy.camera.lookAt(0, 1.05, 0);
        deploy.scene.add(new T.HemisphereLight(0x9adfff, 0x0b0e18, 1.5));
        const dl = new T.DirectionalLight(0xffdfb0, 2.2); dl.position.set(-3, 5, 4); deploy.scene.add(dl);
        const fl = new T.PointLight(0x5adfff, 16, 15); fl.position.set(2.5, 2.5, 2); deploy.scene.add(fl);
        const disk = new T.Mesh(new T.CylinderGeometry(4.5, 4.5, .08, 48), new T.MeshStandardMaterial({ color: 0x0d1a2b, roughness: .35, metalness: .55 })); disk.position.y = -.06; deploy.scene.add(disk);
        const ring = new T.Mesh(new T.TorusGeometry(2.1, .025, 8, 64), new T.MeshStandardMaterial({ color: 0x6ce7ff, emissive: 0x2cc8ff, emissiveIntensity: 1.5, roughness: .3 })); ring.rotation.x = Math.PI / 2; ring.position.y = .02; deploy.scene.add(ring);
        for (let i = 0; i < 3; i++) {
          const rig = R.buildRig({ team: 0, variant: i === 1 ? 1 : i === 2 ? 2 : 0, danceOnly: true, skinId: [R.activeSkinId, 'bronze', 'obsidian'][i] });
          rig.position.set((i - 1) * 1.25, 0, i === 1 ? .25 : -.05); rig.rotation.y = i === 0 ? .25 : i === 2 ? -.25 : 0; rig.scale.setScalar(i === 1 ? 1.08 : 1.0);
          rig.userData.marker.visible = false; R.playAction(rig.userData.v26Rig, 'run', 0); deploy.rigs.push(rig); deploy.scene.add(rig);
        }
      } catch (e) { console.warn('[V26] deploy stage', e); }
    }
    const d = deploy; d.dur = Number(V26._deployDur) || 2.35; d.active = true; d.started = performance.now(); d.el.classList.remove('v26-hidden'); d.el.style.opacity = '1'; d.el.style.transition = 'none'; document.body.classList.add('v26-deploying');
    const loop = () => {
      if (!d.active) return;
      const now = performance.now(); const t = Math.min(d.dur, (now - d.started) / 1000); d.t = t;
      const bar = d.el.querySelector('.v26-deploy-bar i'); if (bar) bar.style.width = Math.min(100, t / d.dur * 100).toFixed(0) + '%';
      if (d.renderer && d.scene && d.camera) {
        const w = d.canvas.clientWidth || window.innerWidth, h = d.canvas.clientHeight || window.innerHeight;
        if (d.canvas.width !== Math.floor(w * d.renderer.getPixelRatio()) || d.canvas.height !== Math.floor(h * d.renderer.getPixelRatio())) { d.renderer.setSize(w, h, false); d.camera.aspect = w / h; d.camera.updateProjectionMatrix(); }
        const dt = 1 / 60; for (const rig of d.rigs) rig.userData.v26Rig.mixer.update(dt);
        for (const rig of d.rigs) rig.position.z = -.05 + Math.sin(t * 2 + rig.position.x) * .08;
        d.camera.position.x = Math.sin(t * .8) * .35; d.camera.lookAt(0, 1.05, 0); d.renderer.render(d.scene, d.camera);
      }
      if (t >= d.dur) { d.el.style.opacity = '0'; d.el.style.transition = 'opacity .35s ease'; setTimeout(() => { d.el.classList.add('v26-hidden'); d.active = false; document.body.classList.remove('v26-deploying'); }, 390); return; }
      d.raf = requestAnimationFrame(loop);
    };
    d.raf = requestAnimationFrame(loop);
  }
  V26.replayDeploy = startDeploy;

  // ---------------- MVP 结算 ----------------
  function initMVP() {
    if (mvp) return mvp;
    const el = document.createElement('div'); el.id = 'v26-mvp'; el.className = 'v26-hidden';
    el.innerHTML = `<canvas id="v26-mvp-canvas"></canvas><div class="v26-mvp-glow"></div>
      <div class="v26-mvp-top"><div class="line"></div><div class="v26-mvp-title"><small>MATCH SUMMARY · 对局结算</small><h1 id="v26-mvp-headline">胜利 <em>MVP</em> 时刻</h1><p id="v26-mvp-sub">...</p></div><div class="line r"></div></div>
      <aside class="v26-mvp-card v26-mvp-left"><div class="kicker">WINNING SQUAD · 获胜阵容</div><h3 id="v26-mvp-teamtxt">获胜队</h3><div class="v26-mvp-score"><span class="big" id="v26-mvp-score-a">0</span><span class="vs">:</span><span class="opp" id="v26-mvp-score-b">0</span><span class="win" id="v26-mvp-win">胜利</span></div><div class="v26-mvp-roster" id="v26-mvp-roster"></div></aside>
      <aside class="v26-mvp-card v26-mvp-right"><div class="kicker">MOST VALUABLE PLAYER</div><div class="v26-mvp-mvpname"><div class="v26-mvp-avatar" id="v26-mvp-avatar">MVP</div><div><b id="v26-mvp-name">—</b><small id="v26-mvp-tag">全场最佳</small></div></div><div class="v26-mvp-stats"><div class="v26-mvp-stat"><b id="v26-mvp-k">0</b><small>击杀</small></div><div class="v26-mvp-stat"><b id="v26-mvp-d">0</b><small>阵亡</small></div><div class="v26-mvp-stat"><b id="v26-mvp-s">0</b><small>得分</small></div></div><div class="v26-mvp-awards" id="v26-mvp-awards"></div><div class="v26-mvp-self" id="v26-mvp-self"></div></aside>
      <div class="v26-mvp-hint">15 根骨骼 · 4 套独立兔子舞 · 全员骨骼动画</div>
      <div class="v26-mvp-bottom"><button class="v26-btn ghost" id="v26-mvp-replay">重播舞蹈</button><button class="v26-btn" id="v26-mvp-lobby">返回大厅</button><button class="v26-btn primary" id="v26-mvp-again">再来一局</button></div>`;
    document.body.appendChild(el);
    mvp = { el, canvas: el.querySelector('canvas'), active: false, renderer: null, scene: null, camera: null, rigs: [], raf: 0, t: 0, last: 0, confetti: null, data: null };
    el.querySelector('#v26-mvp-replay').addEventListener('click', () => { if (mvp.rigs.length) { mvp.t = 0; for (const rig of mvp.rigs) { const r = rig.userData.v26Rig; try { r.actions.dance.reset().play(); r.current = 'dance'; } catch (e) { } } } });
    el.querySelector('#v26-mvp-lobby').addEventListener('click', () => { hideMVP(); try { I.returnLobby(); } catch (e) { } });
    el.querySelector('#v26-mvp-again').addEventListener('click', () => { hideMVP(); try { I.startMatch(false); } catch (e) { } });
    window.addEventListener('resize', () => { if (mvp.active) resizeRenderer(mvp); });
    return mvp;
  }
  function mvpParticipants() {
    const all = (I.combatants || []).slice().filter(c => c && c.name && (c.isPlayer || c.root));
    const sorted = all.slice().sort((a, b) => (b.score - a.score) || (b.kills - a.kills) || (a.deaths - b.deaths));
    const m = G.match || {};
    let winner = (m.winner === 0 || m.winner === 1) ? m.winner : (m.scores && m.scores[0] !== m.scores[1] ? (m.scores[0] > m.scores[1] ? 0 : 1) : (I.player && I.player.team) || 0);
    const wTeam = sorted.filter(c => c.team === winner);
    const mvpC = wTeam[0] || sorted[0] || (I.player || { name: '苍鹰 01', kills: 0, deaths: 0, score: 0, team: 0 });
    const line = (wTeam.length ? wTeam : sorted).slice(0, 5); if (!line.includes(mvpC)) line.unshift(mvpC);
    return { all: sorted, winner, mvp: mvpC, line: line.slice(0, 5), scores: (m.scores || [0, 0]), mode: m.mode || I.selectedMode, map: m.map || I.selectedMap };
  }
  function showMVP() {
    initMVP();
    if (mvp.active) return;
    const d = mvpParticipants(); mvp.data = d;
    const win = d.winner;
    const playerWin = I.player && I.player.team === win;
    $$id('v26-mvp-headline').innerHTML = playerWin ? '胜利 <em>MVP</em> 时刻' : '本局 <em>MVP</em> 时刻';
    const modeName = { tdm: '团队死斗', domination: '据点争夺', snd: '搜索与摧毁', ffa: '自由混战', gungame: '枪战升级' }[d.mode] || d.mode || '对战';
    $$id('v26-mvp-sub').textContent = `${modeName} · ${(I.MAPS[d.map] && I.MAPS[d.map].name) || d.map || ''} · 全员兔子舞结算`;
    $$id('v26-mvp-teamtxt').textContent = (win === 0 ? '苍鹰小队' : '蝰蛇小队') + ' · 获胜阵容';
    $$id('v26-mvp-score-a').textContent = d.scores[0] ?? 0; $$id('v26-mvp-score-b').textContent = d.scores[1] ?? 0; $$id('v26-mvp-win').textContent = win === 0 ? '苍鹰胜' : '蝰蛇胜';
    const ro = $$id('v26-mvp-roster'); ro.innerHTML = d.line.map(c => `<div class="v26-mvp-rrow ${c === d.mvp ? 'mvp' : ''}"><i class="dot"></i><span class="nm">${c === d.mvp ? '<span class="crown">♛</span> ' : ''}${escapeHtml(c.name)}${c.isPlayer ? '（你）' : ''}</span><span class="st">${c.kills || 0}/${c.deaths || 0} · ${c.score || 0}</span></div>`).join('');
    const mv = d.mvp;
    $$id('v26-mvp-name').textContent = mv.name + (mv.isPlayer ? '（你）' : '');
    $$id('v26-mvp-tag').textContent = '本局 MVP · ' + (mv.team === 0 ? '苍鹰小队' : '蝰蛇小队');
    $$id('v26-mvp-avatar').textContent = String(mv.name || 'M').slice(0, 2);
    $$id('v26-mvp-k').textContent = mv.kills || 0; $$id('v26-mvp-d').textContent = mv.deaths || 0; $$id('v26-mvp-s').textContent = mv.score || 0;
    const awards = ['全场最佳 MVP'];
    if ((mv.kills || 0) >= 8) awards.push('火力压制'); if ((mv.headshots || 0) >= 2) awards.push('精准爆头');
    if ((mv.deaths || 0) <= 2) awards.push('生存大师'); if (playerWin) awards.push('胜利方'); if (mv.isPlayer) awards.push('这是你');
    $$id('v26-mvp-awards').innerHTML = awards.map(a => `<span class="v26-mvp-award">${a}</span>`).join('');
    const me = I.player || {};
    $$id('v26-mvp-self').innerHTML = `你的战绩：<b>${me.kills || 0}</b> 击杀 / <b>${me.deaths || 0}</b> 阵亡 / <b>${me.headshots || 0}</b> 爆头 / <b>${me.score || 0}</b> 分<br>下一次开局，兔子耳朵还在等你。`;
    document.body.classList.add('v26-mvp-on'); mvp.el.classList.remove('v26-hidden'); mvp.active = true; mvp.t = 0; mvp.last = performance.now();
    // stage
    try {
      if (!mvp.renderer) {
        const r = mvp.renderer = new T.WebGLRenderer({ canvas: mvp.canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
        r.setPixelRatio(Math.min(1.6, window.devicePixelRatio || 1)); r.setClearColor(0x000000, 0);
        mvp.scene = new T.Scene(); mvp.camera = new T.PerspectiveCamera(31, 1, .1, 100);
        mvp.scene.add(new T.HemisphereLight(0xbfe8ff, 0x0b0c16, 1.65));
        const key = new T.DirectionalLight(0xffdfaa, 2.6); key.position.set(-2.6, 5.4, 4.4); mvp.scene.add(key);
        const rim = new T.PointLight(0x5ad9ff, 16, 14); rim.position.set(3.2, 2.8, -2.2); mvp.scene.add(rim);
        const rim2 = new T.PointLight(0xffb04d, 14, 14); rim2.position.set(-3.2, 1.8, 2.6); mvp.scene.add(rim2);
        const floor = new T.Mesh(new T.CylinderGeometry(6.2, 6.2, .10, 64), new T.MeshStandardMaterial({ color: 0x111927, roughness: .26, metalness: .62 })); floor.position.y = -.08; mvp.scene.add(floor);
        for (let i = 0; i < 2; i++) { const ring = new T.Mesh(new T.TorusGeometry(2.4 + i * .8, .025, 8, 72), new T.MeshStandardMaterial({ color: i ? 0xffc85a : 0x6ce7ff, emissive: i ? 0xffa32a : 0x2cc8ff, emissiveIntensity: 1.25, roughness: .25 })); ring.rotation.x = Math.PI / 2; ring.position.y = .005; mvp.scene.add(ring); }
        const N = 120; const geo = new T.BufferGeometry(); const pos = new Float32Array(N * 3), col = new Float32Array(N * 3); const cset = [new T.Color(0x6ce7ff), new T.Color(0xffd36a), new T.Color(0xff7f7f), new T.Color(0xffffff)];
        for (let i = 0; i < N; i++) { pos[i * 3] = (Math.random() - .5) * 8; pos[i * 3 + 1] = Math.random() * 5; pos[i * 3 + 2] = (Math.random() - .5) * 5; const c = cset[i % 4]; col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
        geo.setAttribute('position', new T.BufferAttribute(pos, 3)); geo.setAttribute('color', new T.BufferAttribute(col, 3));
        mvp.confetti = new T.Points(geo, new T.PointsMaterial({ size: .065, vertexColors: true, transparent: true, opacity: .85, depthWrite: false })); mvp.scene.add(mvp.confetti);
      }
      for (const rig of mvp.rigs) { try { mvp.scene.remove(rig); } catch (e) { } }
      mvp.rigs = [];
      const n = 6; const winnerTeam = win === 1 ? 1 : 0;
      for (let i = 0; i < n; i++) {
        const c = d.line[i % d.line.length] || d.mvp;
        const isCenter = i === 0;
        const skinId = isCenter ? (R.activeSkinId || 'bronze') : R.SKINS[(i * 3 + 1) % R.SKINS.length].id;
        const rig = R.buildRig({ team: winnerTeam, variant: i % 4, danceOnly: true, skinId });
        R.addBunnyEars(rig, winnerTeam === 0 ? 0x7fe8ff : 0xff8b8b);
        rig.userData.marker.visible = false;
        const spots = [[0, .55], [-1.2, -.06], [1.2, -.06], [-2.2, -.22], [2.2, -.22], [0, -.72]];
        rig.position.set(spots[i][0], 0, spots[i][1]);
        rig.rotation.y = (i === 0 ? 0 : (i - 2.5) * -0.06);
        rig.scale.setScalar(isCenter ? 1.22 : 1.02);
        const rr = rig.userData.v26Rig;
        try { rr.actions.idle.stop(); rr.actions.dance.reset(); rr.actions.dance.play(); rr.current = 'dance'; rr.actions.dance.time = i * .11; } catch (e) { }
        mvp.rigs.push(rig); mvp.scene.add(rig);
      }
    } catch (e) { console.warn('[V26] mvp stage', e); }
    resizeRenderer(mvp); mvp.raf = requestAnimationFrame(mvpLoop);
  }
  function resizeRenderer(stage) {
    if (!stage || !stage.renderer || !stage.canvas) return;
    const w = stage.canvas.clientWidth || window.innerWidth, h = stage.canvas.clientHeight || window.innerHeight;
    const pr = stage.renderer.getPixelRatio();
    if (stage.canvas.width !== Math.floor(w * pr) || stage.canvas.height !== Math.floor(h * pr)) { stage.renderer.setSize(w, h, false); if (stage.camera) { stage.camera.aspect = w / h; stage.camera.updateProjectionMatrix(); } }
  }
  function mvpLoop(now) {
    if (!mvp || !mvp.active) return;
    const dt = Math.min(.05, (now - mvp.last) / 1000 || .016); mvp.last = now; mvp.t += dt;
    try {
      resizeRenderer(mvp);
      for (const rig of mvp.rigs) { const rr = rig.userData.v26Rig; rr.mixer.update(dt); rig.position.y = Math.abs(Math.sin(mvp.t * 2.3 + rig.position.x * 1.2)) * .015; }
      if (mvp.camera) { mvp.camera.position.set(Math.sin(mvp.t * .18) * .85, 2.15 + Math.sin(mvp.t * .27) * .10, 8.35); mvp.camera.lookAt(0, 1.12, 0); }
      if (mvp.confetti) { const p = mvp.confetti.geometry.attributes.position; for (let i = 0; i < p.count; i++) { let y = p.getY(i) - dt * (.35 + (i % 5) * .06); if (y < -.1) y = 5; p.setY(i, y); } p.needsUpdate = true; mvp.confetti.rotation.y += dt * .06; }
      mvp.renderer.render(mvp.scene, mvp.camera);
    } catch (e) { console.warn('[V26] mvp loop', e); }
    if (mvp.active) mvp.raf = requestAnimationFrame(mvpLoop);
  }
  function hideMVP() {
    if (!mvp) return;
    mvp.active = false; mvp.el.classList.add('v26-hidden'); document.body.classList.remove('v26-mvp-on'); cancelAnimationFrame(mvp.raf);
  }
  function escapeHtml(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  V26.showMVP = showMVP; V26.hideMVP = hideMVP;

  // ---------------- 每帧钩子 ----------------
  V26.beforeRender = function (dt, state) {
    try { applySR(false, false); } catch (e) { }
    if (state === 'PLAYING' && prevState !== 'PLAYING') startDeploy();
    if (state === 'RESULT' && prevState !== 'RESULT' && !mvp?.active) showMVP();
    if (state !== 'RESULT' && mvp?.active) hideMVP();
    prevState = state;
    const d = Math.min(.05, dt || 0);
    try { R.updateAll(d); } catch (e) { }
    try {
      const pr = playerRig;
      if (pr) {
        const p = I.player, alive = !!(p && p.alive), show = state === 'PLAYING' && alive && S.perspective !== '1p';
        if (!pr.userData.v26Forced) pr.visible = show;
        if (show) {
          pr.position.copy(p.position); pr.rotation.y = I.yaw + Math.PI;
          const pose = V26.playerPose(); R.playAction(pr.userData.v26Rig, pose, .16);
        }
        if (pr.visible) pr.userData.v26Rig.mixer.update(d);
      }
    } catch (e) { }
    try {
      if (state === 'PLAYING') {
        const gun = G.gunRig;
        if (S.perspective !== '1p') { if (gun) gun.visible = false; }
        else if (gun && !gun.visible) gun.visible = true;
        const cam = I.camera;
        if (cam && I.adsBlend < .05 && Math.abs(cam.fov - Number(S.fov)) > .01) { cam.fov = Number(S.fov); cam.updateProjectionMatrix(); }
        if (cam && S.perspective === '3p' && I.player) {
          const yaw = I.yaw, pitch = I.pitch, cp = Math.cos(pitch);
          const fx = -Math.sin(yaw) * cp, fy = Math.sin(pitch), fz = -Math.cos(yaw) * cp;
          const rx = Math.cos(yaw), rz = -Math.sin(yaw);
          const base = I.player.position;
          cam.position.set(base.x - fx * 2.55 + rx * .55, Math.max(.35, base.y + 1.65 - fy * 2.55 + .18), base.z - fz * 2.55 + rz * .55);
          cam.updateMatrixWorld();
        } else if (cam && S.perspective === '2p' && I.player) {
          const yaw = I.yaw;
          const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
          const base = I.player.position;
          cam.position.set(base.x + fx * 3.05 + Math.cos(yaw) * .35, base.y + 1.58, base.z + fz * 3.05 - Math.sin(yaw) * .35);
          cam.lookAt(base.x, base.y + 1.10, base.z);
          cam.updateMatrixWorld();
        }
        // 光线追踪 / 各向后处理开关再同步（引擎可能重建）
        try {
          applySR(false, false);
          if (window.__SSR) { window.__SSR.enabled = !!S.ssr; if ('intensity' in window.__SSR) window.__SSR.intensity = rtIntensity(); }
          if (window.__SSAO) { window.__SSAO.enabled = !!S.ssao; if ('intensity' in window.__SSAO) window.__SSAO.intensity = aoIntensity(); }
        } catch (e) { }
        if (S.antiFlicker && I.renderer) {
          V26._af = (V26._af || 0) + 1;
          try { if (I.renderer.shadowMap) { I.renderer.shadowMap.autoUpdate = false; if (V26._af % 6 === 0) I.renderer.shadowMap.needsUpdate = true; } } catch (e) { }
        } else if (I.renderer && I.renderer.shadowMap) { try { I.renderer.shadowMap.autoUpdate = true; } catch (e) { } }
      }
    } catch (e) { }
    // FPS
    try {
      fpsAcc += d; fpsFrames++;
      if (fpsAcc >= .5) {
        const fps = Math.round(fpsFrames / fpsAcc); fpsAcc = 0; fpsFrames = 0;
        let el = $$id('v26-fps'); if (!el) { el = document.createElement('div'); el.id = 'v26-fps'; el.style.cssText = 'position:fixed;right:12px;top:12px;z-index:170;padding:3px 8px;border-radius:8px;background:rgba(4,10,18,.66);border:1px solid rgba(108,231,255,.25);color:#baf6ff;font:700 11px/1.2 Consolas,monospace;pointer-events:none;display:none'; document.body.appendChild(el); }
        el.textContent = fps + ' FPS · Beta 2'; el.style.display = S.showFps ? 'block' : 'none';
        V26.fps = fps;
      }
    } catch (e) { }
    try { if (V26._lanFrame) V26._lanFrame(d, state); } catch (e) { }
    prevTime = performance.now();
  };

  // ---------------- 通用模态构建 ----------------
  function makeModal(id, title, kicker, desc, bodyHTML, footHTML) {
    const el = document.createElement('div'); el.id = id; el.className = 'v26-modal v26-hidden';
    el.innerHTML = `<div class="v26-sheet" role="dialog" aria-modal="true" aria-label="${escapeHtml(title)}"><div class="v26-sheet-head"><div><div class="v26-kicker">${kicker}</div><h2>${title}</h2><p>${desc}</p></div><div class="v26-spacer"></div><button type="button" class="v26-x" data-v26close="1" aria-label="关闭">✕</button></div><div class="v26-sheet-body">${bodyHTML}</div>${footHTML ? `<div class="v26-sheet-foot">${footHTML}</div>` : ''}</div>`;
    document.body.appendChild(el);
    el.addEventListener('pointerdown', e => { if (e.target === el) closeModal(id); });
    el.querySelectorAll('[data-v26close]').forEach(b => b.addEventListener('click', () => closeModal(id)));
    return el;
  }
  function openModal(id) { const el = $$id(id); if (!el) return; el.classList.remove('v26-hidden'); document.body.classList.add('v26-modal-open'); if (id === 'v26-appearance' && animStage) { animStage.running = true; animLoop(); } }
  function closeModal(id) { const el = $$id(id); if (!el) return; el.classList.add('v26-hidden'); if (!modalOpen()) document.body.classList.remove('v26-modal-open'); if (id === 'v26-appearance' && animStage) animStage.running = false; }
  V26.openModal = openModal; V26.closeModal = closeModal;

  // ---------------- 外观工坊 ----------------
  let previewRig = null;
  function makeSwatch(skin) {
    const hex = c => '#' + Number(c).toString(16).padStart(6, '0');
    return `linear-gradient(135deg, ${hex(skin.cloth)} 0 34%, ${hex(skin.armor)} 34% 66%, ${hex(skin.accent)} 66% 100%)`;
  }
  function buildAppearanceUI() {
    const skins = R.SKINS.map(s => `<button type="button" class="v26-skin-card" data-v26skin="${s.id}" title="${escapeHtml(s.name)}"><span class="v26-era">${s.era}</span><div class="v26-skin-swatch" style="background:${makeSwatch(s)}"></div><b>${escapeHtml(s.name)}</b><small>${s.id}</small></button>`).join('');
    const body = `<div class="v26-appearance-grid"><div class="v26-appearance-left"><div class="v26-section-label">基础外观 <small>仿古 × 新潮，同一骨架；点一下立即换装</small></div><div class="v26-skin-grid">${skins}</div>
      <div class="v26-import-row"><input type="file" id="v26-skin-file" accept="image/png,image/jpeg,image/webp,image/gif"><input type="text" id="v26-skin-name" maxlength="18" placeholder="给你的皮肤起个名字"><button type="button" class="v26-btn cyan" id="v26-skin-apply">应用导入皮肤</button><button type="button" class="v26-btn ghost" id="v26-skin-clear">清除导入</button></div>
      <div class="v26-import-note" id="v26-skin-status">支持 PNG / JPG / WebP。图片只在本机读取，保存到浏览器本地，不会上传。导入后会自动裁成方形，铺到同一套骨骼的衣料/护甲上。</div>
      <div class="v26-section-label" style="margin-top:18px">这个角色怎么来的 <small>玩家看得懂的说明</small></div>
      <div class="v26-tip">1. 每个战士都有一套 <b>15 根骨骼</b>（髋、躯干、头、双臂、双腿）。移动、蹲、趴、跳和结算跳舞，都是骨头带着身体部件动。<br>2. 4 个职业骨架组——先锋、侦察、重装、幽灵——各有自己的步态、待机、跳跃和兔子舞，不是同一段动画换个颜色。<br>3. 皮肤只是覆盖在骨架上的“衣服”：仿古的青铜/秦俑/古玉/旧虎斑/象牙，和新潮的黑曜/赤焰/极光/晨雾/鎏金混在一起。换皮肤不改数值，也不影响骨头。<br>4. 你的皮肤会用在第三人称/第二人称下的自己、外观预览和 MVP 跳舞现场；AI 会在仿古与新潮里混用，战场上每个人都不太一样。</div></div>
      <div class="v26-preview-wrap"><div class="v26-preview-label">LIVE PREVIEW · 骨骼实时预览</div><div class="v26-preview-actions"><button type="button" class="v26-mini-btn" id="v26-preview-pose">切换舞蹈</button></div><canvas id="v26-preview-canvas"></canvas><div class="v26-preview-info" id="v26-preview-info">—</div></div></div>`;
    const el = makeModal('v26-appearance', '外观工坊', 'SKIN LAB · 2.4 BETA 2', '基础模型已经绑好骨架。仿古皮肤和新潮皮肤混装；也可以导入你自己的图片。', body, '<span class="v26-pill">所有皮肤共用同一套骨骼</span><span class="v26-pill">导入仅保存在本机</span><span class="v26-spacer" style="flex:1"></span><button class="v26-btn ghost" data-v26close="1">关闭</button>');
    el.querySelectorAll('[data-v26skin]').forEach(b => b.addEventListener('click', () => { R.setActiveSkin(b.dataset.v26skin); })); 
    $$id('v26-skin-file').addEventListener('change', e => { const f = e.target.files && e.target.files[0]; if (!f) return; const nm = $$id('v26-skin-name'); if (nm && !nm.value) nm.value = f.name.replace(/\.[^.]+$/, '').slice(0, 18); $$id('v26-skin-status').textContent = '已选择：' + f.name + '（' + Math.round(f.size / 1024) + ' KB）— 点“应用导入皮肤”。'; el._file = f; });
    $$id('v26-skin-apply').addEventListener('click', () => {
      const f = el._file; if (!f) { $$id('v26-skin-status').textContent = '先选一张图片（PNG / JPG / WebP）。'; return; }
      if (f.size > 4 * 1024 * 1024) { $$id('v26-skin-status').textContent = '图片太大（>4MB），换一张小一点的吧。'; return; }
      const rd = new FileReader(); rd.onload = () => { const name = ($$id('v26-skin-name').value || '我的导入皮肤').slice(0, 18); $$id('v26-skin-status').textContent = '正在应用…'; R.setCustomSkin(String(rd.result), name).then(tex => { if (!tex) { $$id('v26-skin-status').textContent = '图片解码失败，换一张试试。'; return; } $$id('v26-skin-status').textContent = '已应用：' + name + '。本次有效，并已保存到本机。'; refreshSkinCards(); }); }; rd.readAsDataURL(f);
    });
    $$id('v26-skin-clear').addEventListener('click', () => { R.setCustomSkin(null); $$id('v26-skin-status').textContent = '已清除导入皮肤，回到内置皮肤。'; refreshSkinCards(); });
    $$id('v26-preview-pose').addEventListener('click', () => { const rig = previewRig && previewRig.userData.v26Rig; if (!rig) return; const want = rig.current === 'dance' ? 'idle' : 'dance'; R.playAction(rig, want, .2); previewPose = want; });
  }
  let previewPose = 'idle';
  function refreshSkinCards() {
    $$('[data-v26skin]').forEach(b => b.classList.toggle('active', b.dataset.v26skin === R.activeSkinId));
    const info = $$id('v26-preview-info'); if (info) info.innerHTML = `<b>${escapeHtml(currentSkinName())}</b> · 基础骨架 15 根骨 / 4 个职业组<br>当前可用皮肤：${R.SKINS.length} 款内置 + ${R.customSkinName ? '1 款导入' : '可导入'}；可按“切换舞蹈”看独立动作。`;
    if (previewRig) rebuildPreviewRig();
    if (playerRig) ensurePlayerRig(true);
  }
  function currentSkinName() { if (R.activeSkinId === 'custom') return R.customSkinName || '我的导入皮肤'; const s = R.SKINS.find(x => x.id === R.activeSkinId); return s ? s.name : '青铜古甲'; }
  V26.onSkinChanged = function () { refreshSkinCards(); if (mvp && mvp.active) { hideMVP(); showMVP(); } };
  function rebuildPreviewRig() {
    if (!animStage) return;
    try { if (previewRig) animStage.scene.remove(previewRig); } catch (e) { }
    previewRig = R.buildRig({ team: 0, variant: 0, danceOnly: true, skinId: R.activeSkinId, useActiveSkin: true });
    previewRig.position.set(0, 0, 0); previewRig.userData.marker.visible = false; previewRig.scale.setScalar(1.05);
    animStage.scene.add(previewRig);
    R.playAction(previewRig.userData.v26Rig, previewPose || 'idle', 0);
    const info = $$id('v26-preview-info'); if (info) info.innerHTML = `<b>${escapeHtml(currentSkinName())}</b> · 基础骨架 15 根骨 / 4 个职业组<br>当前可用皮肤：${R.SKINS.length} 款内置 + ${R.customSkinName ? '1 款导入' : '可导入'}；可按“切换舞蹈”看独立动作。`;
  }
  function initPreviewStage() {
    const canvas = $$id('v26-preview-canvas'); if (!canvas) return;
    try {
      const r = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
      r.setPixelRatio(Math.min(1.5, window.devicePixelRatio || 1)); r.setClearColor(0x000000, 0);
      const scene = new T.Scene(); const cam = new T.PerspectiveCamera(32, 1, .1, 50); cam.position.set(0, 1.25, 3.25); cam.lookAt(0, 1.0, 0);
      scene.add(new T.HemisphereLight(0xc0e9ff, 0x14101c, 1.7));
      const dl = new T.DirectionalLight(0xffe1b0, 2.6); dl.position.set(-2, 4, 3); scene.add(dl);
      const pl = new T.PointLight(0x66e0ff, 12, 10); pl.position.set(1.8, 1.8, -1.0); scene.add(pl);
      const disk = new T.Mesh(new T.CylinderGeometry(1.3, 1.3, .06, 40), new T.MeshStandardMaterial({ color: 0x111b2c, roughness: .35, metalness: .55 })); disk.position.y = -.04; scene.add(disk);
      const ring = new T.Mesh(new T.TorusGeometry(.72, .014, 8, 48), new T.MeshStandardMaterial({ color: 0x6ce7ff, emissive: 0x2cc8ff, emissiveIntensity: 1.2, roughness: .3 })); ring.rotation.x = Math.PI / 2; ring.position.y = .015; scene.add(ring);
      animStage = { renderer: r, scene, camera: cam, running: false, t: 0, last: 0, raf: 0 };
      rebuildPreviewRig();
      window.addEventListener('resize', () => { if (animStage && animStage.running) resizePreview(); });
    } catch (e) { console.warn('[V26] preview', e); }
  }
  function resizePreview() { const c = $$id('v26-preview-canvas'); if (!c || !animStage) return; const w = c.clientWidth || 320, h = c.clientHeight || 350; const pr = animStage.renderer.getPixelRatio(); animStage.renderer.setSize(w, h, false); animStage.camera.aspect = w / h; animStage.camera.updateProjectionMatrix(); }
  function animLoop(now) {
    if (!animStage || !animStage.running) return;
    const t = now || performance.now(); const dt = Math.min(.05, animStage.last ? (t - animStage.last) / 1000 : .016); animStage.last = t; animStage.t += dt;
    resizePreview();
    if (previewRig) {
      previewRig.rotation.y = Math.sin(animStage.t * .7) * .38; previewRig.position.y = Math.abs(Math.sin(animStage.t * 2.2)) * (previewPose === 'dance' ? .035 : .008);
      try { previewRig.userData.v26Rig.mixer.update(dt); } catch (e) { }
    }
    try { animStage.renderer.render(animStage.scene, animStage.camera); } catch (e) { }
    animStage.raf = requestAnimationFrame(animLoop);
  }

  // ---------------- 高级设置 ----------------
  function buildSettingsUI() {
    const toggle = (k, label, small) => `<div class="v26-row"><label>${label}<small>${small || ''}</small></label><div class="v26-switch ${S[k] ? 'on' : ''}" data-set="${k}" role="switch" tabindex="0" aria-label="${label}"></div></div>`;
    const range = (k, label, small, min, max, step, unit) => `<div class="v26-row"><label>${label}<small>${small || ''}</small></label><div class="v26-range"><input class="v26-range-input" type="range" min="${min}" max="${max}" step="${step}" data-set="${k}" data-unit="${unit || '%'}"><output>${S[k]}${unit === 'deg' ? '°' : unit === 'px' ? 'px' : '%'}</output></div></div>`;
    const seg = (k, label, small, vals) => `<div class="v26-row"><label>${label}<small>${small || ''}</small></label><div class="v26-seg" data-setseg="${k}">${vals.map(([v, t]) => `<button type="button" data-val="${v}" class="${String(S[k]) === String(v) ? 'on' : ''}">${t}</button>`).join('')}</div></div>`;
    const body = `<div class="v26-settings-grid">
      <div class="v26-set-card"><h3>画质与光影 <small>默认开启好用的，不只是摆设</small></h3>
        ${toggle('ssr', '光线追踪反射 RT-SSR', '屏幕空间光线步进反射；默认开，高清(Q2)及以上真实初始化；关闭可省性能')}
        ${toggle('ssao', '光线追踪 AO / SSAO', '屏幕空间接触阴影，默认开')}
        ${range('rtStrength', 'RT 反射强度', '光线步进反射的混合强度（不是 RTX 硬件光追）', 0, 100, 1, '%')}
        ${range('aoStrength', 'RT AO 强度', '环境光遮蔽混合强度', 0, 100, 1, '%')}
        ${seg('superRes', '超分模式', 'FSR 风格空间超分：降低内部渲染分辨率，再锐化重建；非硬件 DLSS', [['off', '关'], ['quality', '质量 85%'], ['balanced', '均衡 72%'], ['performance', '性能 60%']])}
        ${range('sharpen', '超分锐化', '补偿降低内部分辨率后的软糊', 0, 100, 1, '%')}
        ${toggle('antiFlicker', '防闪烁（稳定阴影）', '降低阴影/反射抖动，默认开；会稍微减少动态阴影更新频率')}
        ${range('brightness', '画面亮度', '只作用于游戏场景，不改系统', 75, 130, 1, '%')}
        ${range('contrast', '画面对比度', '让暗部更通透', 80, 130, 1, '%')}
        ${range('saturation', '画面饱和度', '低饱和更写实，高饱和更艳丽', 60, 160, 1, '%')}
        ${range('fov', '视野 FOV', '第一/第三人称视野，开镜由引擎接管', 65, 95, 1, 'deg')}
        ${range('glassBlur', '玻璃模糊强度', '液态玻璃面板背景模糊', 0, 40, 1, 'px')}
        ${toggle('reduceFlash', '减弱闪光弹白屏', '对闪光敏感就打开', '')}
        ${toggle('showFps', '显示帧率', '右上角实时 FPS', '')}
      </div>
      <div class="v26-set-card"><h3>操作与视角 <small>电脑 / 平板 / 手机都能用</small></h3>
        ${seg('perspective', '默认视角', 'U 键 / 触控“视角”键循环切换', [['1p', '第一人称'], ['3p', '第三人称']])}
        ${seg('inputMode', '输入方案', '自动：摸屏幕=触控，动键鼠=电脑；iPad+妙控键盘鼠标也可用', [['auto', '自动'], ['touch', '触屏'], ['kbm', '键鼠']])}
        ${seg('touchScheme', '触控布局', '新版 = CODM 式合并；旧版 = 原来那套按钮', [['codm', '新版 CODM'], ['classic', '旧版']])}
        ${range('touchScale', '触控按钮大小', '真的改变按钮宽高（不是只有碰撞箱）', 75, 150, 5, '%')}
        ${range('touchAlpha', '触控按钮不透明度', '最低 35%，防止挡视野', 35, 100, 5, '%')}
        <div class="v26-row"><label>新增战术键位<small>E 交互/技能、Q 丢枪、5 粘雷、6 燃烧瓶、7 飞斧、8 闪光、9 烟雾</small></label><button type="button" class="v26-btn ghost" id="v26-open-keys-inline">改键</button></div>
        <div class="v26-settings-note">视角：<b>第一人称</b>正常射击；<b>第三人称</b>越肩视角，仍按镜头方向射击；<b>第二人称</b>是观察/合影视角（镜头在角色前看向自己，此时开火方向不用于瞄准，建议切回一/三人称战斗）。<br>“光追反射 RT-SSR / RT AO”是屏幕空间光线步进与接触遮蔽，默认高清(Q2)及以上真实初始化；浏览器 WebGL 没有显卡 RTX 硬件光追。超分是 FSR 风格的空间降内部分辨率 + 锐化重建，不是 DLSS 的 AI 帧生成。</div>
      </div></div>
      <div class="v26-reset-line"><button type="button" class="v26-btn ghost" id="v26-reset-settings">恢复 2.4 默认设置</button><span>更改会立即生效并保存在本机。</span></div>`;
    const el = makeModal('v26-settings', '高级设置', 'BETA 2 · VISUAL & INPUT LAB', '画面、光影、视角、触控、输入方案都可以调；每一项都真正生效。', body, '<span class="v26-pill">默认：RT 开 / AO 开 / 防闪烁开 / 超分质量 85%</span><span class="v26-spacer" style="flex:1"></span><button class="v26-btn primary" data-v26close="1">完成</button>');
    el.addEventListener('input', e => { const k = e.target.dataset && e.target.dataset.set; if (!k) return; S[k] = Number(e.target.value); applySettings(); });
    el.addEventListener('click', e => {
      const t = e.target.closest('[data-set]'); if (t && t.classList.contains('v26-switch')) { const k = t.dataset.set; S[k] = S[k] ? 0 : 1; applySettings(); return; }
      const seg = e.target.closest('[data-setseg] button'); if (seg) { const box = seg.parentElement; const k = box.dataset.setseg; let v = seg.dataset.val; if (['touchScale', 'touchAlpha', 'showFps', 'brightness'].includes(k)) v = Number(v); S[k] = v; applySettings(); chooseEffectiveInput(); if (k === 'perspective') { if (G.gunRig) G.gunRig.visible = S.perspective === '1p'; } return; }
    });
    el.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.classList && e.target.classList.contains('v26-switch')) { e.preventDefault(); const k = e.target.dataset.set; S[k] = S[k] ? 0 : 1; applySettings(); } });
    $$id('v26-reset-settings').addEventListener('click', () => { Object.assign(S, DEFAULTS); applySettings(); chooseEffectiveInput(); toast('已恢复 2.4 Beta 2 默认设置'); });
    const ik = $$id('v26-open-keys-inline'); if (ik) ik.addEventListener('click', () => { closeModal('v26-settings'); openModal('v26-keys'); refreshKeyUI(); });
  }

  // ---------------- 键位 UI ----------------
  function buildKeysUI() {
    const body = `<div class="v26-key-grid">${Object.keys(KEY_LABELS).map(k => `<div class="v26-key-row"><div class="v26-key-name">${KEY_LABELS[k][0]}<small>${KEY_LABELS[k][1]}</small></div><button type="button" class="v26-keycap" data-v26key="${k}">${keyName(KM[k])}</button></div>`).join('')}</div>
      <div class="v26-key-note">点一下键帽，再按你想要的新按键（Esc 取消）。重复键会与原动作交换，不会出现两个动作抢一个键。新旧键位保存在本机。<br>固定键：WASD 移动 · Shift 疾跑 · 空格 跳 · C 蹲/滑铲 · Z 趴下 · R 换弹 · 1/2/3 武器 · F 急救 · B 连杀 · K 军犬 · Tab 战绩 · M 静音。E 在靠近目标时交互，否则放战术技能；Q 丢枪；5/6/7 粘雷/燃烧瓶/飞斧；8/9 闪光/烟雾。</div>`;
    const el = makeModal('v26-keys', '按键设置', 'BETA 2 · PC INPUT', '电脑版新增战术键位，并可自己改键。', body, '<button class="v26-btn ghost" id="v26-reset-keys">恢复默认键位</button><span class="v26-spacer" style="flex:1"></span><button class="v26-btn primary" data-v26close="1">完成</button>');
    el.addEventListener('click', e => { const b = e.target.closest('[data-v26key]'); if (!b) return; listeningKey = b.dataset.v26key; refreshKeyUI(); });
    $$id('v26-reset-keys').addEventListener('click', () => { Object.assign(KM, defKeys); saveKM(); refreshKeyUI(); toast('已恢复默认键位'); });
  }
  function refreshKeyUI() { $$('[data-v26key]').forEach(b => { b.textContent = listeningKey === b.dataset.v26key ? '按下按键…' : keyName(KM[b.dataset.v26key]); b.classList.toggle('listening', listeningKey === b.dataset.v26key); }); }

  // ---------------- Dock / HUD ----------------
  function buildDock() {
    const dock = document.createElement('div'); dock.id = 'v26-dock';
    dock.innerHTML = `<button type="button" class="v26-dock-tab" data-v26open="appearance"><span class="v26-dock-ico">◈</span>外观皮肤<span class="v26-beta-tag">BETA 2</span></button>
      <button type="button" class="v26-dock-tab gold" data-v26open="settings"><span class="v26-dock-ico">✦</span>高级设置</button>
      <button type="button" class="v26-dock-tab" data-v26open="keys"><span class="v26-dock-ico">⌨</span>按键</button>
      <button type="button" class="v26-dock-tab lan" data-v26open="lan"><span class="v26-dock-ico">◎</span>局域网联机 <span class="v26-beta-tag">Beta</span></button>`;
    document.body.appendChild(dock);
    dock.addEventListener('click', e => {
      const b = e.target.closest('[data-v26open]'); if (!b) return;
      const k = b.dataset.v26open;
      if (k === 'lan') { if (V26.openLan) V26.openLan(); else toast('局域网模块未就绪'); return; }
      openModal('v26-' + k); if (k === 'keys') refreshKeyUI();
    });
  }
  function buildViewPill() { const el = document.createElement('div'); el.id = 'v26-viewpill'; el.innerHTML = '视角 <b>第一人称</b><span>·</span><span>键鼠</span><span>·</span><span>U 切换</span>'; document.body.appendChild(el); }
  function updateVersionWords() {
    try { document.title = '断层行动 2.4 Beta 2'; } catch (e) { }
    try {
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, { acceptNode(n) { const p = n.parentNode; if (!p || p.closest('script,style,textarea')) return NodeFilter.FILTER_REJECT; return n.nodeValue && /2\.3\s*正式版|2\.3\s*预览版/.test(n.nodeValue) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT; } });
      const arr = []; while (walker.nextNode()) arr.push(walker.currentNode);
      arr.forEach(n => { n.nodeValue = n.nodeValue.replace(/2\.3\s*正式版/g, '2.4 Beta 2').replace(/2\.3\s*预览版/g, '2.4 Beta 2'); });
    } catch (e) { }
  }
  // ---------------- 初始化 ----------------
  function init() {
    buildDock(); buildViewPill(); buildAppearanceUI(); buildSettingsUI(); buildKeysUI(); initPreviewStage(); initTouchUI();
    initInputDetection(); applySettings(); ensurePlayerRig(false); updateVersionWords();
    setInterval(updateVersionWords, 1600);
    // 禁用/开启高精度枪械贴图：切换后下一次 rebuildViewmodel 生效；同时清除缓存纹理，立即重生成
    V26.hideAllModals = () => { ['v26-appearance', 'v26-settings', 'v26-keys', 'v26-maps', 'v26-lan'].forEach(closeModal); };
    window.addEventListener('keydown', e => { if (e.code === 'Escape' && !listeningKey && modalOpen()) { const open = $$('.v26-modal:not(.v26-hidden)').pop(); if (open) closeModal(open.id); } }, true);
    V26.ready = true;
    console.log('[V26] Beta 2 UI ready');
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
