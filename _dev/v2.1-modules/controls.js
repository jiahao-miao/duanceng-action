/*!
 * ============================================================================
 * 断层行动 v2.1 · 操控增强模块（controls.js）—— 灵敏度 / 触控布局 / 新手引导
 * ============================================================================
 * 独立 IIFE，不依赖 Three.js；不改 index.html、expansion.js；所有全局副作用
 * 仅：window.__V21_CONTROLS、一个 <style id="v21c-controls-style">、localStorage。
 *
 * ────────────────────────────────────────────────────────────────────────────
 * 一、集成方法（任选其一，推荐 A）
 * ────────────────────────────────────────────────────────────────────────────
 *   A. 在 index.html 的 body 末尾、所有游戏脚本与 expansion 脚本之后加入：
 *        <script src="_dev/v2.1-modules/controls.js"> （正常闭合该 script 标签）
 *      脚本加载完会在 DOMContentLoaded 自动 init()，无需再手动调用。
 *      （单文件打包：把本文件内容原样作为最后一个 script 标签内联即可；文中不含
 *        script 结束标签字面量，可安全打包。）
 *   B. 想自己掌握初始化时机：在加载本脚本【之前】设置
 *        window.__V21_CONTROLS_CONFIG = { autoTutorial: false, autoMountSettings: false };
 *      加载后调用 window.__V21_CONTROLS.init()（幂等，重复调用安全）。
 *
 *   设置面板接线（可选，模块自带兜底，见下）：
 *      expansion.js 的 renderSettings(root) 里，在 `root.innerHTML = html;` 之后加一行：
 *        if (window.__V21_CONTROLS) window.__V21_CONTROLS.mountSettings(root);
 *      即可在「游戏体验」和「数据」之间插入“操控”区块（灵敏度滑块 / 编辑布局 / 重看引导）。
 *      不加这一行也能用：模块用 MutationObserver 监听 #exp-body 的重新渲染，检测到
 *      设置页（含 [data-range="touchScale"] 或 [data-act2="guide"]）时自动调用
 *      mountSettings()。两种方式幂等，不会重复插入。
 *
 * ────────────────────────────────────────────────────────────────────────────
 * 二、依赖 / Hook 点（全部为可选，缺了自动降级）
 * ────────────────────────────────────────────────────────────────────────────
 *   - window.GAME：GAME.state（判定是否 PLAYING）、GAME.on('matchStart'|'matchEnd'|'death')
 *     用于清空指针跟踪 / 重算布局。缺失时灵敏度事件仍会尝试（isPlaying=false 不生效）。
 *     若脚本加载时 GAME 还没就绪，会每 250ms 重试绑定，最多约 15 秒。
 *   - window.__EXP：仅用于把灵敏度镜像到 __EXP.meta().settings.aimSensitivity（内存态），
 *     权威存储仍是 localStorage['fdc-v21-controls']，不直接写 fdc-meta-v1。
 *   - DOM：#touch-controls 内的 .touch-btn（含扩展追加的 #fdc-touch）与 #move-zone/#move-base。
 *   - expansion.css 的 .exp-section-title / .exp-set-row / .exp-set-label / .exp-range /
 *     .exp-btn 类：仅用于设置区块的样式统一；本模块功能不依赖这些类。
 *   - 游戏输入 hook 点（不改代码，在 window 捕获阶段包裹事件）：
 *       PC   ：document 上的 mousemove → handleMouseMove 读取 e.movementX / movementY
 *      触屏 ：#look-zone 的 pointerdown/pointermove → 读取相邻事件的 e.clientX / clientY 差值
 *      武器轮盘（#streak-wheel.on）用 movementX/Y 选格，缩放时会自动跳过。
 *
 * ────────────────────────────────────────────────────────────────────────────
 * 三、存储
 * ────────────────────────────────────────────────────────────────────────────
 *   localStorage['fdc-v21-controls'] =
 *     {"v":1,"sensitivity":1,"layout":{"touch-fire":{"x":0.93,"y":0.84}, ...}}
 *     sensitivity：0.50 ~ 2.00，步进 0.05；layout 的 x/y 是控件【中心】占视口的比例
 *     （0..1），只记录被拖动过的控件；未自定义的控件不写内联样式、完全沿用原 CSS。
 *   localStorage['fdc-tutorial-seen'] = '1'（引导“不再显示”/ 正常看完后写入）
 *     引导底部“不再显示”默认勾选；取消勾选再关闭会移除该 key，下次启动会再次自动弹出。
 *
 * ────────────────────────────────────────────────────────────────────────────
 * 四、生效原理（无侵入）
 * ────────────────────────────────────────────────────────────────────────────
 *   A. 灵敏度：window 捕获阶段先于游戏监听拿到 mousemove / pointermove。
 *      - PC：Object.defineProperty(event, 'movementX'/'movementY', {value: 原值 × 倍率})
 *        在事件实例上覆写只读 getter（Chrome/WebView 事件对象可扩展，实测有效）。
 *      - 触屏：对 #look-zone 上的每个指针维护虚拟坐标 vX/vY；每次 pointermove 用
 *        (原始 clientX - 上次原始 X) × 倍率 推进 vX，并在事件实例上覆写 clientX/clientY。
 *        游戏把 e.clientX 记作 lookLastX 再读差值，读到的就是缩放后的增量。
 *      - 普通与开镜共用同一倍率（游戏内部两套 factor 原样保留），中途改灵敏度不会跳变。
 *   B. 布局：编辑器中先把真实控件临时清掉内联位置量出「默认几何」，成功后恢复；
 *      拖动的是与真实控件同尺寸的代理层，位置以视口比例存进 pending；
 *      “保存并应用”才写入存储并用 px 内联 left/top 应用到真实控件（中心对齐），
 *      resize / orientationchange 时按当前视口重算并做边界钳制；未保存点“取消”无副作用。
 *      编辑时给 body 加 v21c-layout-open 强制显示但隐藏真实 #touch-controls，防止误触。
 *   C. 引导：首次启动且 #loading 已被移除、GAME 就绪、扩展面板未打开时自动弹出一次；
 *      独立 overlay（z-index 10060），打开会释放 pointer lock（游戏原生会因此暂停）。
 *
 * ────────────────────────────────────────────────────────────────────────────
 * 五、公开 API：window.__V21_CONTROLS
 * ────────────────────────────────────────────────────────────────────────────
 *   init() → boolean (幂等)
 *   openSensitivity() / closeSensitivity() / setSensitivity(0.5..2) / getSensitivity()
 *   openLayoutEditor() / closeLayoutEditor()（有未保存修改会 confirm）
 *   resetLayout() / getLayout()
 *   startTutorial() / closeTutorial() / isTutorialSeen() / setTutorialSeen(bool)
 *   mountSettings(root?) → boolean（显式 hook）；getState() → 只读快照；version
 *   自定义事件（document）：v21:sensitivitychange、v21:layoutchange、v21:layout-open、
 *     v21:layout-close、v21:ready
 *
 * ────────────────────────────────────────────────────────────────────────────
 * 六、注意 / 风险
 * ────────────────────────────────────────────────────────────────────────────
 *   1) 灵敏度靠事件实例覆写实现：游戏当前版本的 handleMouseMove / initTouchControls
 *      没有其他入口可改闭包内 yaw/pitch。若未来游戏把 e.movementX 换成
 *      e.movementX * 0.5 的局部变量缓存或改用 pointerlock 原始 movement 字段，这里会失效，
 *      届时需集成方在游戏里加 hook。事件若不可扩展（极老 WebView），缩放会静默不生效。
 *   2) 本模块只在 GAME.state === 'PLAYING' 时缩放事件；暂停/结算/大厅不受影响。
 *      打开任意本模块面板会拦截游戏收到的键盘与指针按下/移动事件并退出 pointer lock；
 *      pointerup / keyup 一律放行，避免按住状态卡住。
 *   3) 布局编辑建议从大厅→设置进入。若在对局中通过代码 openLayoutEditor()：
 *      触控模式游戏不会自动暂停（仅隐藏触控层），PC 模式退出 pointer lock 会触发游戏原生暂停。
 *   4) 内存变化：灵敏度监听为每事件 O(1)、零 rAF 常驻；布局 resize 用一次性 rAF；
 *      设置面板自动挂载用 MutationObserver（只观察 body 直接子节点与 #exp-body）。
 *   5) 清空存档（expansion 的“清空全部存档”）不会清掉本模块两个 key；如需“全新账号”
 *      请另外调用 __V21_CONTROLS.setTutorialSeen(false)、resetLayout()、
 *      setSensitivity(1)。（可让集成方在 reset-all 分支里调用。）
 *   6) 触控布局按控件 id 记录：控件被移除后旧记录仍保留（不自动清理，避免误删），
 *      不影响其余控件。扩展追加的 .touch-btn（如 #fdc-touch）会自动纳入编辑器。
 *   7) 游戏原 CSS 漏了 #touch-flash / #touch-smoke 的 left/bottom，二者默认叠在同一点。
 *      编辑器打开时会把它们自动错开（作为本次编辑器的默认位置），只有保存才真正写入
 *      layout；不保存 / 取消则保持游戏原样。
 * ============================================================================
 */
(function () {
  'use strict';

  if (window.__V21_CONTROLS && window.__V21_CONTROLS.__installed) return;

  var VERSION = '2.1.0';
  var STORE_KEY = 'fdc-v21-controls';
  var TUT_KEY = 'fdc-tutorial-seen';
  var STYLE_ID = 'v21c-controls-style';
  var LOG = '[V21-CONTROLS]';
  var SENS_MIN = 0.5;
  var SENS_MAX = 2.0;
  var SENS_STEP = 0.05;
  var P = 'v21c-'; /* class / id 前缀，避免与 v2.1 其他模块（v21-*）冲突 */

  /* ------------------------------------------------------------------ 状态 */

  var state = {
    booted: false,
    sensitivity: 1,
    layout: {},
    tutorialSeen: false,
    tutorialOpen: false,
    tutorialStep: 0,
    tutorialNoShow: true,
    tutorialReturnFocus: null,
    layoutOpen: false,
    layoutDirty: false,
    layoutItems: [],
    layoutPending: {},
    layoutReturnFocus: null,
    sensitivityOpen: false,
    sensitivityReturnFocus: null,
    autoTutorialTimer: 0,
    settingsCheckTimer: 0,
    expBodyObserver: null,
    rootObserver: null,
    touchObserver: null,
    applyRaf: 0,
    resizeRaf: 0,
    gameBound: false,
    toastTimer: 0,
    drag: null
  };

  var config = {
    autoTutorial: true,
    autoMountSettings: true
  };

  var lookTracks = Object.create(null);

  /* ------------------------------------------------------------------ 工具 */

  function byId(id) { return document.getElementById(id); }
  function qs(sel, root) {
    try { return (root || document).querySelector(sel); } catch (e) { return null; }
  }
  function qsa(sel, root) {
    try { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); } catch (e) { return []; }
  }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function safe(label, fn) {
    try { return fn(); } catch (err) {
      try { console.warn(LOG, label + ' 失败（已忽略）', err); } catch (e) { }
      return undefined;
    }
  }
  function emit(name, detail) {
    try { document.dispatchEvent(new CustomEvent(name, { detail: detail || {} })); } catch (e) { }
  }
  function escHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : c === '"' ? '&quot;' : '&#39;';
    });
  }
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function fmtSens(v) { return (Math.round(Number(v) * 100) / 100).toFixed(2) + '×'; }
  function normalizeSens(v) {
    v = Number(v);
    if (!isFinite(v)) v = 1;
    v = Math.round(v * 20) / 20; /* 步进 0.05×，与两个滑块的 step 对齐 */
    return clamp(v, SENS_MIN, SENS_MAX);
  }
  function copyLayout(src) {
    var out = {};
    if (!src) return out;
    for (var k in src) {
      if (!Object.prototype.hasOwnProperty.call(src, k)) continue;
      var p = src[k];
      if (p && isFinite(p.x) && isFinite(p.y)) out[k] = { x: Number(p.x), y: Number(p.y) };
    }
    return out;
  }
  function focusEl(el) {
    if (!el || !el.focus) return;
    try { el.focus({ preventScroll: true }); } catch (e) { try { el.focus(); } catch (e2) { } }
  }
  function restoreFocus(el) {
    if (!el || el === document.body || !el.focus) return;
    try { if (el.isConnected === false) return; } catch (e) { }
    focusEl(el);
  }
  function dropPointerLock() {
    try {
      if (document.pointerLockElement && typeof document.exitPointerLock === 'function') document.exitPointerLock();
    } catch (e) { }
  }
  function anyModalOpen() {
    return state.tutorialOpen || state.layoutOpen || state.sensitivityOpen;
  }
  function isPlaying() {
    var G = window.GAME;
    return !!(G && G.state === 'PLAYING');
  }

  /* ------------------------------------------------------------ 数据持久化 */

  function syncMetaSetting() {
    try {
      var E = window.__EXP;
      var m = E && typeof E.meta === 'function' ? E.meta() : null;
      if (m && m.settings && typeof m.settings === 'object') m.settings.aimSensitivity = state.sensitivity;
    } catch (e) { }
  }

  function loadPersisted() {
    var data = null;
    try { data = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { data = null; }
    if (data && typeof data === 'object') {
      var s = Number(data.sensitivity);
      if (isFinite(s)) state.sensitivity = normalizeSens(s);
      if (data.layout && typeof data.layout === 'object') {
        var out = {};
        for (var k in data.layout) {
          if (!Object.prototype.hasOwnProperty.call(data.layout, k)) continue;
          var p = data.layout[k];
          if (p && isFinite(+p.x) && isFinite(+p.y)) {
            out[k] = { x: clamp(+p.x, 0, 1), y: clamp(+p.y, 0, 1) };
          }
        }
        state.layout = out;
      }
    } else {
      state.sensitivity = 1;
      state.layout = {};
    }
    try { state.tutorialSeen = localStorage.getItem(TUT_KEY) === '1'; } catch (e) { state.tutorialSeen = false; }
    syncMetaSetting();
  }

  function persistStore() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        v: 1,
        sensitivity: state.sensitivity,
        layout: state.layout
      }));
    } catch (e) { }
    syncMetaSetting();
  }

  function getSensitivity() { return state.sensitivity; }

  function setSensitivity(value, opts) {
    var v = normalizeSens(value);
    var changed = v !== state.sensitivity;
    state.sensitivity = v;
    if (!opts || opts.persist !== false) persistStore(); else syncMetaSetting();
    syncSensitivityUI();
    if (changed) emit('v21:sensitivitychange', { value: v });
    return v;
  }

  function syncSensitivityUI() {
    qsa('[data-v21c-sens]').forEach(function (input) {
      var want = String(Math.round(state.sensitivity * 100));
      if (input.value !== want) input.value = want;
    });
    qsa('[data-v21c-sens-out]').forEach(function (out) {
      out.textContent = fmtSens(state.sensitivity);
    });
    var slider = byId(P + 'sens-slider');
    if (slider) {
      var sv = String(state.sensitivity);
      if (slider.value !== sv) slider.value = sv;
      var pct = (state.sensitivity - SENS_MIN) / (SENS_MAX - SENS_MIN) * 100;
      slider.style.setProperty('--v21c-fill', pct.toFixed(2) + '%');
    }
    var big = byId(P + 'sens-big');
    if (big) big.textContent = state.sensitivity.toFixed(2);
  }

  /* ------------------------------------------------------------------ 样式 */

  var CSS_TEXT = `
/* ===== v2.1 controls.js（前缀 v21c-，避免与 v21-* 模块冲突） ===== */
#touch-controls.v21c-force-measure,
body.v21c-layout-open #touch-controls {
  display: block !important;
  visibility: hidden !important;
  pointer-events: none !important;
}
.exp-range.v21c-sens-range { width: 210px; }
.exp-range.v21c-sens-range output { width: 48px; }
@media (max-width: 700px) {
  .exp-range.v21c-sens-range { width: 150px; }
}

.v21c-overlay {
  position: fixed; inset: 0; z-index: 10050; display: flex; align-items: stretch; color: #e9f0e6;
  font-family: "Segoe UI", "Microsoft YaHei", system-ui, sans-serif;
  -webkit-tap-highlight-color: transparent;
  -webkit-user-select: none; user-select: none;
  touch-action: manipulation;
}
.v21c-overlay *, .v21c-toast, .v21c-toast * { box-sizing: border-box; }
.v21c-overlay button { font-family: inherit; }

.v21c-btn {
  -webkit-appearance: none; appearance: none;
  display: inline-flex; align-items: center; justify-content: center;
  min-height: 38px; padding: 9px 16px; margin: 0;
  border: 1px solid transparent; border-radius: 2px;
  font-size: 13px; font-weight: 700; line-height: 1.2; letter-spacing: 1px;
  color: #e9f0e6; background: rgba(255,255,255,.08);
  cursor: pointer; white-space: nowrap; touch-action: manipulation;
  transition: background .15s, border-color .15s, color .15s, transform .08s;
}
.v21c-btn:active { transform: scale(.97); }
.v21c-btn:focus-visible { outline: 2px solid #d6ff64; outline-offset: 2px; }
.v21c-btn.primary { background: #d6ff64; border-color: #d6ff64; color: #11180a; }
.v21c-btn.primary:hover { background: #e6ff9a; }
.v21c-btn.ghost { background: rgba(255,255,255,.05); border-color: rgba(255,255,255,.17); color: #dbe5dc; }
.v21c-btn.ghost:hover { background: rgba(255,255,255,.11); border-color: rgba(214,255,100,.4); }
.v21c-btn:disabled { opacity: .35; cursor: default; transform: none; }
.v21c-x {
  position: absolute; right: 9px; top: 7px; width: 34px; height: 34px; padding: 0;
  display: flex; align-items: center; justify-content: center;
  border: 0; background: none; color: #8b9b87; font-size: 16px; line-height: 1; cursor: pointer;
}
.v21c-x:hover { color: #fff; }

.v21c-toast {
  position: fixed; left: 50%; bottom: 26px; transform: translate(-50%, 8px);
  z-index: 11000; max-width: min(88vw, 540px); padding: 9px 18px;
  background: rgba(8,13,10,.95); border: 1px solid rgba(214,255,100,.45); border-radius: 3px;
  color: #d6ff64; font: 600 12px/1.4 "Segoe UI", "Microsoft YaHei", sans-serif; letter-spacing: 1px;
  text-align: center; pointer-events: none; opacity: 0;
  transition: opacity .18s, transform .18s;
  box-shadow: 0 10px 34px rgba(0,0,0,.45);
}
.v21c-toast.show { opacity: 1; transform: translate(-50%, 0); }

/* ---------- 灵敏度面板 ---------- */
#v21c-sensitivity {
  z-index: 10055; display: flex; align-items: center; justify-content: center; padding: 14px;
  background: rgba(3,6,4,.8); -webkit-backdrop-filter: blur(5px); backdrop-filter: blur(5px);
  animation: v21cFade .16s ease-out;
}
.v21c-sheet-card {
  position: relative; width: min(440px, 100%); max-height: 100%; overflow: auto;
  padding: 22px 26px 20px;
  background: linear-gradient(158deg, #17211a 0%, #0c120d 58%, #080c09 100%);
  border: 1px solid rgba(214,255,100,.25); border-radius: 4px;
  box-shadow: 0 26px 80px rgba(0,0,0,.65);
}
.v21c-sheet-card::before {
  content: ""; position: absolute; left: 0; top: 0; width: 96px; height: 3px;
  background: linear-gradient(90deg, #d6ff64, transparent);
}
.v21c-eyebrow { display: block; margin-bottom: 5px; font-size: 9px; letter-spacing: 3px; color: #d6ff64; opacity: .85; }
.v21c-sheet-card h2 { margin: 0 0 6px; font-size: 25px; font-weight: 700; letter-spacing: 3px; color: #f0f6ea; line-height: 1.2; }
.v21c-sheet-card p { margin: 0; font-size: 12px; line-height: 1.65; color: #93a191; }
.v21c-sens-value { display: flex; align-items: baseline; justify-content: center; gap: 6px; margin: 12px 0 8px; }
.v21c-sens-value output {
  font-size: 58px; line-height: 1; font-weight: 800; letter-spacing: -2px; color: #d6ff64;
  font-variant-numeric: tabular-nums; text-shadow: 0 0 26px rgba(214,255,100,.28);
}
.v21c-sens-value i { font-style: normal; font-size: 20px; font-weight: 700; color: #7f9276; }
#v21c-sens-slider {
  -webkit-appearance: none; appearance: none; display: block; width: 100%; height: 6px; margin: 10px 0 8px;
  border: 0; border-radius: 3px; outline: 0; cursor: pointer;
  background: linear-gradient(90deg, #d6ff64 0 var(--v21c-fill, 33.33%), rgba(255,255,255,.14) var(--v21c-fill, 33.33%) 100%);
}
#v21c-sens-slider::-webkit-slider-thumb {
  -webkit-appearance: none; width: 26px; height: 26px; border-radius: 50%;
  background: #f1ffd0; border: 4px solid #2b3a20;
  box-shadow: 0 0 0 1px #d6ff64, 0 5px 16px rgba(0,0,0,.45); cursor: grab;
}
#v21c-sens-slider::-moz-range-thumb {
  width: 20px; height: 20px; border-radius: 50%; background: #f1ffd0; border: 4px solid #2b3a20;
  box-shadow: 0 0 0 1px #d6ff64; cursor: grab;
}
.v21c-sens-scale { display: flex; justify-content: space-between; margin-bottom: 16px; font-size: 10px; letter-spacing: .5px; color: #7e8f7c; }
.v21c-sheet-actions { display: flex; justify-content: flex-end; gap: 8px; }

/* ---------- 触控布局编辑器 ---------- */
#v21c-layout-editor {
  display: flex; flex-direction: column;
  background: radial-gradient(120% 90% at 50% 0%, #1a2620 0%, #0c1210 52%, #050807 100%);
  animation: v21cFade .18s ease-out;
}
.v21c-lay-head { flex: 0 0 auto; display: flex; align-items: center; gap: 12px; padding: 12px 20px 10px; }
.v21c-lay-title { min-width: 0; flex: 1 1 auto; display: flex; flex-direction: column; gap: 2px; }
.v21c-lay-title small { font-size: 9px; letter-spacing: 3px; color: #d6ff64; opacity: .85; }
.v21c-lay-title b { font-size: 21px; letter-spacing: 3px; line-height: 1.15; color: #f0f6ea; }
.v21c-lay-title span {
  font-size: 11px; line-height: 1.4; color: #8d9c90;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.v21c-lay-actions { flex: 0 0 auto; display: flex; align-items: center; gap: 8px; }
.v21c-lay-dirty {
  margin-right: 2px; font-size: 10px; letter-spacing: 1px; color: #f5a623; white-space: nowrap;
  opacity: 0; transition: opacity .15s;
}
.v21c-lay-dirty.on { opacity: 1; }
.v21c-lay-main {
  flex: 1 1 auto; min-height: 0; display: flex; align-items: center; justify-content: center;
  padding: 0 16px 14px;
}
#v21c-layout-stage {
  position: relative; flex: 0 0 auto; overflow: hidden; border-radius: 6px; touch-action: none;
  border: 1px solid rgba(214,255,100,.28);
  background:
    radial-gradient(70% 55% at 50% 34%, rgba(198,224,206,.16) 0%, rgba(198,224,206,0) 62%),
    linear-gradient(180deg, #16252d 0%, #21363b 36%, #334239 48%, #1c2418 71%, #0a0e09 100%);
  box-shadow: 0 22px 60px rgba(0,0,0,.55), inset 0 0 90px rgba(0,0,0,.4);
}
#v21c-layout-stage::before {
  content: ""; position: absolute; left: -20%; right: -20%; top: 48%; bottom: 0; pointer-events: none; opacity: .55;
  background:
    repeating-linear-gradient(90deg, rgba(214,255,100,.08) 0 1px, transparent 1px 44px),
    repeating-linear-gradient(0deg, rgba(214,255,100,.07) 0 1px, transparent 1px 30px);
  -webkit-mask-image: linear-gradient(180deg, transparent 0%, #000 45%);
  mask-image: linear-gradient(180deg, transparent 0%, #000 45%);
  transform: perspective(520px) rotateX(56deg); transform-origin: 50% 0;
}
#v21c-layout-stage::after {
  content: ""; position: absolute; inset: 0; pointer-events: none;
  background: radial-gradient(90% 90% at 50% 50%, transparent 55%, rgba(0,0,0,.42) 100%);
}
.v21c-stage-tag {
  position: absolute; z-index: 1; font-size: 9px; letter-spacing: 2px;
  color: rgba(225,239,220,.3); pointer-events: none; white-space: nowrap;
}
.v21c-stage-tag.tl { left: 10px; top: 8px; }
.v21c-stage-tag.tr { right: 10px; top: 8px; }
.v21c-stage-tag.bl { left: 10px; bottom: 8px; }
.v21c-stage-tag.br { right: 10px; bottom: 8px; }
.v21c-stage-cross {
  position: absolute; z-index: 1; left: 50%; top: 50%; width: 26px; height: 26px; margin: -13px 0 0 -13px;
  border: 1px solid rgba(214,255,100,.28); border-radius: 50%; pointer-events: none; opacity: .8;
}
.v21c-stage-cross::before, .v21c-stage-cross::after { content: ""; position: absolute; background: rgba(214,255,100,.34); }
.v21c-stage-cross::before { left: 50%; top: -8px; bottom: -8px; width: 1px; }
.v21c-stage-cross::after { top: 50%; left: -8px; right: -8px; height: 1px; }

.v21c-proxy {
  -webkit-appearance: none; appearance: none;
  position: absolute; z-index: 3; display: flex; align-items: center; justify-content: center; flex-direction: column;
  margin: 0; padding: 0 2px; border-radius: 50%;
  border: 1px solid rgba(230,245,215,.55); background: rgba(12,20,15,.78); color: #eaf2df;
  font-family: inherit; font-size: 12px; font-weight: 700; line-height: 1.1; letter-spacing: 1px;
  text-align: center; white-space: nowrap; cursor: grab; touch-action: none;
  transform: translate(-50%, -50%);
  box-shadow: 0 5px 16px rgba(0,0,0,.35), inset 0 0 18px rgba(255,255,255,.04);
  transition: border-color .12s, background .12s, box-shadow .12s, color .12s;
}
.v21c-proxy:hover { border-color: rgba(214,255,100,.85); }
.v21c-proxy:focus-visible { outline: 2px solid #d6ff64; outline-offset: 2px; }
.v21c-proxy.dragging {
  cursor: grabbing; border-color: #d6ff64; background: rgba(66,88,38,.92); color: #f3ffd9;
  box-shadow: 0 0 0 2px rgba(214,255,100,.28), 0 0 26px rgba(214,255,100,.4); z-index: 10;
}
.v21c-proxy.rect { border-radius: 7px; }
.v21c-proxy.fire { background: rgba(214,255,100,.9); border-color: #d6ff64; color: #17200f; }
.v21c-proxy.fire.dragging { background: #efffc0; }
.v21c-proxy.stick { background: rgba(12,20,15,.35); border-color: rgba(214,255,100,.5); }
.v21c-proxy.stick::before {
  content: ""; position: absolute; left: 50%; top: 50%; width: 44%; height: 44%; transform: translate(-50%, -50%);
  border-radius: 50%; background: rgba(214,255,100,.22); border: 2px solid rgba(214,255,100,.8);
  box-shadow: 0 0 14px rgba(214,255,100,.16); pointer-events: none;
}
.v21c-proxy.stick span {
  position: absolute; left: 50%; bottom: 5%; transform: translateX(-50%);
  font-size: 9px; font-weight: 600; letter-spacing: 1px; color: rgba(232,244,220,.62); pointer-events: none;
}

/* ---------- 新手引导 ---------- */
#v21c-tutorial {
  z-index: 10060; display: flex; align-items: center; justify-content: center; padding: clamp(8px, 2vh, 22px);
  background: radial-gradient(90% 80% at 50% 45%, rgba(13,20,15,.8), rgba(3,6,4,.93));
  -webkit-backdrop-filter: blur(5px); backdrop-filter: blur(5px);
  animation: v21cFade .2s ease-out;
}
.v21c-tut-card {
  position: relative; width: min(620px, 100%); max-height: 100%; overflow: auto;
  padding: clamp(14px, 2.6vh, 24px) clamp(16px, 3.2vw, 30px) clamp(12px, 2.2vh, 20px);
  background: linear-gradient(155deg, #151e17 0%, #0c130d 55%, #090d0a 100%);
  border: 1px solid rgba(214,255,100,.24); border-radius: 4px;
  box-shadow: 0 28px 80px rgba(0,0,0,.65), 0 0 0 1px rgba(0,0,0,.5);
  animation: v21cCardIn .24s cubic-bezier(.2,.8,.3,1);
}
.v21c-tut-card::before {
  content: ""; position: absolute; left: 0; top: 0; width: 92px; height: 3px;
  background: linear-gradient(90deg, #d6ff64, transparent);
}
.v21c-tut-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: clamp(8px, 1.8vh, 16px); }
.v21c-tut-brand { display: flex; align-items: center; gap: 8px; font-size: 11px; letter-spacing: 2px; color: #aab7a6; }
.v21c-tut-brand i { display: inline-block; width: 6px; height: 6px; background: #d6ff64; transform: rotate(45deg); }
.v21c-tut-brand em { font-style: normal; font-size: 9px; letter-spacing: 2px; color: #61705f; }
.v21c-tut-skip {
  -webkit-appearance: none; appearance: none; margin: 0; padding: 8px 4px;
  background: none; border: 0; color: #9aa797; font-size: 12px; letter-spacing: 1px; cursor: pointer;
}
.v21c-tut-skip:hover { color: #fff; }
.v21c-tut-body { display: flex; align-items: center; gap: clamp(12px, 2.4vw, 24px); }
.v21c-tut-body.v21c-anim { animation: v21cStepIn .26s cubic-bezier(.2,.8,.3,1); }
.v21c-tut-art {
  flex: 0 0 auto; width: clamp(72px, 15vh, 112px); height: clamp(72px, 15vh, 112px);
  display: flex; align-items: center; justify-content: center; color: #d6ff64;
  background: radial-gradient(circle at 50% 45%, rgba(214,255,100,.13), rgba(214,255,100,.02) 65%, transparent 75%);
  border: 1px solid rgba(214,255,100,.22); border-radius: 50%;
  box-shadow: inset 0 0 30px rgba(214,255,100,.05);
}
.v21c-tut-art svg { width: 56%; height: 56%; display: block; }
.v21c-tut-copy { flex: 1 1 auto; min-width: 0; }
.v21c-tut-step { display: block; margin-bottom: 4px; font-size: 10px; letter-spacing: 2px; color: #d6ff64; opacity: .8; }
.v21c-tut-copy h2 { margin: 0 0 6px; font-size: clamp(20px, 4.2vh, 30px); line-height: 1.15; letter-spacing: 2px; color: #f0f6e9; font-weight: 700; }
.v21c-tut-copy p { margin: 0 0 clamp(8px, 1.5vh, 12px); font-size: clamp(12px, 1.8vh, 14px); line-height: 1.65; color: #b7c4b2; }
.v21c-hints { display: flex; flex-wrap: wrap; gap: 6px; }
.v21c-hint {
  display: inline-flex; align-items: center; gap: 6px; padding: 4px 9px;
  font-size: 10px; line-height: 1.3; letter-spacing: .5px; white-space: nowrap;
  border: 1px solid rgba(214,255,100,.24); background: rgba(214,255,100,.055); color: #d6ff64; border-radius: 2px;
}
.v21c-hint.pc { border-color: rgba(255,255,255,.14); color: #c5d0c1; background: rgba(255,255,255,.035); }
.v21c-hint b { font-size: 9px; font-weight: 600; letter-spacing: 1px; color: #7f9279; }
.v21c-hint b + span { color: inherit; }
.v21c-tut-foot {
  display: flex; align-items: center; gap: 12px; margin-top: clamp(10px, 2vh, 18px); padding-top: clamp(8px, 1.6vh, 14px);
  border-top: 1px solid rgba(255,255,255,.08);
}
.v21c-tut-dots { display: flex; align-items: center; gap: 5px; margin-right: auto; }
.v21c-tut-dot {
  -webkit-appearance: none; appearance: none; width: 18px; height: 4px; padding: 0; margin: 0;
  border: 0; border-radius: 2px; background: rgba(255,255,255,.14); cursor: pointer;
  transition: width .18s, background .18s;
}
.v21c-tut-dot.done { background: rgba(214,255,100,.42); }
.v21c-tut-dot.on { width: 26px; background: #d6ff64; }
.v21c-check { display: inline-flex; align-items: center; gap: 6px; padding: 6px 2px; font-size: 11px; color: #94a38f; cursor: pointer; white-space: nowrap; }
.v21c-check input {
  -webkit-appearance: none; appearance: none; position: relative; width: 14px; height: 14px; margin: 0;
  border: 1px solid rgba(214,255,100,.45); border-radius: 2px; background: rgba(0,0,0,.25); cursor: pointer;
}
.v21c-check input:checked { background: #d6ff64; }
.v21c-check input:checked::after {
  content: ""; position: absolute; left: 4px; top: 1px; width: 4px; height: 8px;
  border: solid #11180a; border-width: 0 2px 2px 0; transform: rotate(45deg);
}
.v21c-tut-actions { display: flex; gap: 8px; }

@media (max-height: 520px) {
  .v21c-lay-head { padding: 8px 14px 6px; }
  .v21c-lay-title b { font-size: 18px; }
  .v21c-lay-main { padding: 0 10px 8px; }
  .v21c-btn { min-height: 34px; padding: 7px 12px; font-size: 12px; }
  .v21c-tut-card { padding: 12px 16px 10px; }
  .v21c-tut-head { margin-bottom: 6px; }
  .v21c-tut-copy p { margin-bottom: 7px; line-height: 1.55; }
  .v21c-tut-foot { margin-top: 8px; padding-top: 8px; }
  .v21c-sheet-card { padding: 14px 18px 12px; }
  .v21c-sens-value { margin: 4px 0 2px; }
  .v21c-sens-value output { font-size: 42px; }
  .v21c-sheet-card p { line-height: 1.5; }
}
@media (max-width: 560px) {
  .v21c-lay-title span { display: none; }
  .v21c-lay-head { gap: 8px; }
  .v21c-lay-actions { gap: 6px; }
  .v21c-lay-dirty { display: none; }
  .v21c-tut-brand em { display: none; }
  .v21c-tut-body { gap: 12px; }
}
@keyframes v21cFade { from { opacity: 0; } to { opacity: 1; } }
@keyframes v21cCardIn { from { opacity: 0; transform: translateY(10px) scale(.985); } to { opacity: 1; transform: none; } }
@keyframes v21cStepIn { from { opacity: 0; transform: translateX(12px); } to { opacity: 1; transform: translateX(0); } }
`;

  function injectCss() {
    if (byId(STYLE_ID)) return;
    var st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = CSS_TEXT;
    (document.head || document.documentElement).appendChild(st);
  }

  function toast(msg) {
    if (!document.body) return;
    var el = byId(P + 'toast');
    if (!el) {
      el = document.createElement('div');
      el.id = P + 'toast';
      el.className = P + 'toast';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2200);
  }

  /* ------------------------------------------------ 输入事件：灵敏度缩放 */

  function isLookTarget(t) {
    return !!(t && t.closest && t.closest('#look-zone'));
  }

  function clearLookTracks() {
    lookTracks = Object.create(null);
  }

  /* 有本模块的模态层时：事件若不在层内，则不让它继续流向游戏监听
     （包括 pointer lock 被中断前滞留在 #look-zone 的遗留 pointer capture）。 */
  function isInsideOwnOverlay(t) {
    return !!(t && t.closest && t.closest('.v21c-overlay'));
  }

  function onWindowMouseMoveCapture(e) {
    if (anyModalOpen()) {
      if (!isInsideOwnOverlay(e.target)) {
        try { e.stopImmediatePropagation(); } catch (err) { }
      }
      return;
    }
    var s = state.sensitivity;
    if (s === 1) return;
    if (!isPlaying()) return;
    /* 连杀轮盘（streak-wheel）在 PC 上用 movementX/Y 选格，不能缩放 */
    var wheel = byId('streak-wheel');
    if (wheel && wheel.classList.contains('on')) return;
    var mx = Number(e.movementX) || 0;
    var my = Number(e.movementY) || 0;
    if (!mx && !my) return;
    try {
      Object.defineProperty(e, 'movementX', { configurable: true, value: mx * s });
      Object.defineProperty(e, 'movementY', { configurable: true, value: my * s });
    } catch (err) { /* 非扩展事件对象：放弃本次缩放 */ }
  }

  function onWindowPointerDownCapture(e) {
    if (anyModalOpen()) {
      if (!isInsideOwnOverlay(e.target)) {
        try { e.stopImmediatePropagation(); e.preventDefault(); } catch (err) { }
      }
      return;
    }
    if (!isLookTarget(e.target)) return;
    if (!isPlaying()) return;
    lookTracks[e.pointerId] = {
      rawX: e.clientX, rawY: e.clientY,
      vX: e.clientX, vY: e.clientY
    };
  }

  function onWindowPointerMoveCapture(e) {
    if (anyModalOpen()) {
      if (!isInsideOwnOverlay(e.target)) {
        try { e.stopImmediatePropagation(); e.preventDefault(); } catch (err) { }
      }
      return;
    }
    var t = lookTracks[e.pointerId];
    if (!t) return;
    if (!isPlaying()) { delete lookTracks[e.pointerId]; return; }
    var s = state.sensitivity;
    var rawX = e.clientX;
    var rawY = e.clientY;
    var dx = rawX - t.rawX;
    var dy = rawY - t.rawY;
    t.rawX = rawX;
    t.rawY = rawY;
    t.vX += dx * s;
    t.vY += dy * s;
    /* 1× 且未偏移时无需覆写；从非 1× 中途切回 1× 时仍用虚拟坐标保证连续 */
    if (t.vX !== rawX || t.vY !== rawY) {
      try {
        Object.defineProperty(e, 'clientX', { configurable: true, value: t.vX });
        Object.defineProperty(e, 'clientY', { configurable: true, value: t.vY });
      } catch (err) { }
    }
  }

  function onWindowPointerEndCapture(e) {
    /* 抬起 / 取消一律放行：让游戏把 lookPointerId、开火 / 移动的按住状态清干净，
       避免“打开面板时手指还按着”导致关闭后输入卡死。 */
    if (e.pointerId !== undefined) delete lookTracks[e.pointerId];
  }

  function onGlobalKeyDownCapture(e) {
    if (!anyModalOpen()) return;
    var key = e.key;
    if (key === 'Escape' || key === 'Esc' || e.code === 'Escape') {
      e.preventDefault();
      try { e.stopImmediatePropagation(); } catch (err) { e.stopPropagation(); }
      if (state.sensitivityOpen) closeSensitivity();
      else if (state.layoutOpen) closeLayoutEditor();
      else if (state.tutorialOpen) closeTutorial('skip');
      return;
    }
    if (state.tutorialOpen && (key === 'ArrowRight' || key === 'ArrowLeft')) {
      e.preventDefault();
      try { e.stopImmediatePropagation(); } catch (err) { e.stopPropagation(); }
      if (key === 'ArrowRight') tutorialNext(); else tutorialPrev();
      return;
    }
    /* 布局编辑器里焦点在某个代理按钮上时，方向键交给代理自己的 keydown 处理微调，
       放行本次事件（代理处理器会 preventDefault + stopPropagation）。 */
    if (state.layoutOpen && (key === 'ArrowLeft' || key === 'ArrowRight' || key === 'ArrowUp' || key === 'ArrowDown')) {
      var ae = document.activeElement;
      if (ae && ae.getAttribute && ae.getAttribute('data-v21c-item')) return;
    }
    /* 其余按键：不让游戏收到，但保留当前焦点控件的默认行为
       （range 的方向键、按钮的 Enter/Space 激活都能继续工作）。 */
    try { e.stopImmediatePropagation(); } catch (err) { e.stopPropagation(); }
  }

  function bindInputCapture() {
    window.addEventListener('mousemove', onWindowMouseMoveCapture, true);
    window.addEventListener('pointerdown', onWindowPointerDownCapture, true);
    window.addEventListener('pointermove', onWindowPointerMoveCapture, true);
    window.addEventListener('pointerup', onWindowPointerEndCapture, true);
    window.addEventListener('pointercancel', onWindowPointerEndCapture, true);
    window.addEventListener('lostpointercapture', onWindowPointerEndCapture, true);
    window.addEventListener('keydown', onGlobalKeyDownCapture, true);
    window.addEventListener('blur', clearLookTracks);
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) clearLookTracks();
    });
  }

  /* -------------------------------------------------------- 触控布局：应用 */

  function clearItemPos(el) {
    el.style.left = '';
    el.style.top = '';
    el.style.right = '';
    el.style.bottom = '';
    el.removeAttribute('data-v21c-moved');
  }

  function beginControlMeasure() {
    var tc = byId('touch-controls');
    if (!tc) return null;
    var forced = false;
    if (tc.offsetWidth === 0 && tc.offsetHeight === 0) {
      tc.classList.add(P + 'force-measure');
      forced = true;
    }
    return { tc: tc, forced: forced };
  }
  function endControlMeasure(token) {
    if (token && token.forced) {
      try { token.tc.classList.remove(P + 'force-measure'); } catch (e) { }
    }
  }

  /* 将所有已自定义的控件位置按当前视口重新写入（px 内联 left/top）。 */
  function applyLayout() {
    var tc = byId('touch-controls');
    if (!tc) return;
    var token = beginControlMeasure();
    if (!token) return;
    try {
      var cr = tc.getBoundingClientRect();
      var W = cr.width || window.innerWidth || 1;
      var H = cr.height || window.innerHeight || 1;

      qsa('.touch-btn', tc).forEach(function (el) {
        if (!el.id) return;
        var p = state.layout[el.id];
        if (p && isFinite(p.x) && isFinite(p.y)) {
          var w = el.offsetWidth || 0;
          var h = el.offsetHeight || 0;
          var hw = (w / 2) / W;
          var hh = (h / 2) / H;
          var x = clamp(p.x, Math.min(hw, 0.5), Math.max(1 - hw, 0.5));
          var y = clamp(p.y, Math.min(hh, 0.5), Math.max(1 - hh, 0.5));
          el.style.left = (x * W - w / 2) + 'px';
          el.style.top = (y * H - h / 2) + 'px';
          el.style.right = 'auto';
          el.style.bottom = 'auto';
          el.setAttribute('data-v21c-moved', '1');
        } else if (el.getAttribute('data-v21c-moved') === '1') {
          clearItemPos(el);
        }
      });

      var zone = byId('move-zone');
      if (zone) {
        var jp = state.layout['joystick'];
        if (jp && isFinite(jp.x) && isFinite(jp.y)) {
          var base = byId('move-base');
          /* #move-base 相对 #move-zone 的偏移（含 safe-area），保持摇杆盘相对外框不动 */
          var dx = base ? (base.offsetLeft + base.offsetWidth / 2) : zone.offsetWidth / 2;
          var dy = base ? (base.offsetTop + base.offsetHeight / 2) : zone.offsetHeight / 2;
          var bw = base ? base.offsetWidth : 118;
          var bh = base ? base.offsetHeight : 118;
          var jhx = (bw / 2) / W;
          var jhy = (bh / 2) / H;
          var jx = clamp(jp.x, Math.min(jhx, 0.5), Math.max(1 - jhx, 0.5));
          var jy = clamp(jp.y, Math.min(jhy, 0.5), Math.max(1 - jhy, 0.5));
          zone.style.left = (jx * W - dx) + 'px';
          zone.style.top = (jy * H - dy) + 'px';
          zone.style.right = 'auto';
          zone.style.bottom = 'auto';
          zone.setAttribute('data-v21c-moved', '1');
        } else if (zone.getAttribute('data-v21c-moved') === '1') {
          clearItemPos(zone);
        }
      }
    } finally {
      endControlMeasure(token);
    }
  }

  function scheduleApplyLayout() {
    if (state.applyRaf) return;
    state.applyRaf = requestAnimationFrame(function () {
      state.applyRaf = 0;
      safe('applyLayout', applyLayout);
    });
  }

  function clearOurInlineTemporarily() {
    var snaps = [];
    var els = qsa('#touch-controls .touch-btn').concat([byId('move-zone')]);
    els.forEach(function (el) {
      if (!el || el.getAttribute('data-v21c-moved') !== '1') return;
      snaps.push({ el: el, left: el.style.left, top: el.style.top, right: el.style.right, bottom: el.style.bottom });
      el.style.left = '';
      el.style.top = '';
      el.style.right = '';
      el.style.bottom = '';
    });
    return function () {
      snaps.forEach(function (s) {
        s.el.style.left = s.left;
        s.el.style.top = s.top;
        s.el.style.right = s.right;
        s.el.style.bottom = s.bottom;
      });
    };
  }

  var ITEM_LABELS = {
    'touch-fire': '开火', 'touch-ads': '瞄准', 'touch-jump': '跳跃', 'touch-reload': '换弹',
    'touch-crouch': '蹲伏', 'touch-interact': '交互', 'touch-weapon': '切枪', 'touch-grenade': '手雷',
    'touch-flash': '闪光', 'touch-smoke': '烟雾', 'touch-medkit': '急救', 'touch-streak': '连杀',
    'touch-pause': '暂停', 'touch-score': '战绩', 'fdc-touch': '终极技能'
  };

  function getItemLabel(el) {
    if (el.id && ITEM_LABELS[el.id]) return ITEM_LABELS[el.id];
    var al = el.getAttribute && el.getAttribute('aria-label');
    if (al) return al.length > 8 ? al.slice(0, 8) : al;
    var txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
    return (txt || el.id || '按钮').slice(0, 8);
  }

  /* 量取当前实际渲染几何（默认位置，或已清掉内联后的位置）。
     返回的 x/y 为 0..1 的视口比例（控件中心），w/h 为占视口的比例。 */
  function measureLayoutItems() {
    var token = beginControlMeasure();
    if (!token) return [];
    try {
      var tc = token.tc;
      var cr = tc.getBoundingClientRect();
      var W = cr.width || window.innerWidth || 1;
      var H = cr.height || window.innerHeight || 1;
      var items = [];
      qsa('.touch-btn', tc).forEach(function (el) {
        if (!el.id) return;
        var r = el.getBoundingClientRect();
        if (!r.width || !r.height) return;
        items.push({
          id: el.id,
          kind: 'button',
          x: (r.left + r.width / 2 - cr.left) / W,
          y: (r.top + r.height / 2 - cr.top) / H,
          w: r.width / W,
          h: r.height / H,
          rect: el.classList.contains('rect'),
          fire: el.id === 'touch-fire',
          label: getItemLabel(el)
        });
      });
      var zone = byId('move-zone');
      var base = byId('move-base');
      if (zone && base) {
        var br = base.getBoundingClientRect();
        var zr = zone.getBoundingClientRect();
        if (br.width && br.height && zr.width) {
          items.push({
            id: 'joystick',
            kind: 'joystick',
            x: (br.left + br.width / 2 - cr.left) / W,
            y: (br.top + br.height / 2 - cr.top) / H,
            w: br.width / W,
            h: br.height / H,
            rect: false,
            fire: false,
            label: '移动'
          });
        }
      }
      return items;
    } finally {
      endControlMeasure(token);
    }
  }

  function resetLayout() {
    state.layout = {};
    persistStore();
    if (state.layoutOpen) {
      resetPendingToDefaults();
    } else {
      applyLayout();
    }
    emit('v21:layoutchange', { layout: {} });
    return true;
  }

  function getLayout() { return copyLayout(state.layout); }

  /* -------------------------------------------------------- 布局编辑器 UI */

  function getProxyEl(id) {
    var list = qsa('#v21c-layout-stage .' + P + 'proxy');
    for (var i = 0; i < list.length; i++) {
      if (list[i].getAttribute('data-v21c-item') === id) return list[i];
    }
    return null;
  }

  function findLayoutItem(id) {
    for (var i = 0; i < state.layoutItems.length; i++) {
      if (state.layoutItems[i].id === id) return state.layoutItems[i];
    }
    return null;
  }

  function placeProxy(item, proxy) {
    var stage = byId(P + 'layout-stage');
    if (!stage || !proxy) return;
    var sr = stage.getBoundingClientRect();
    if (!sr.width || !sr.height) return;
    var p = state.layoutPending[item.id];
    if (!p) return;
    var hw = proxy.offsetWidth / 2 / sr.width;
    var hh = proxy.offsetHeight / 2 / sr.height;
    p.x = clamp(p.x, Math.min(hw, 0.5), Math.max(1 - hw, 0.5));
    p.y = clamp(p.y, Math.min(hh, 0.5), Math.max(1 - hh, 0.5));
    proxy.style.left = (p.x * 100).toFixed(3) + '%';
    proxy.style.top = (p.y * 100).toFixed(3) + '%';
  }

  function updateAllProxyPositions() {
    state.layoutItems.forEach(function (item) {
      var proxy = getProxyEl(item.id);
      if (proxy) placeProxy(item, proxy);
    });
  }

  function fitLayoutStage() {
    var stage = byId(P + 'layout-stage');
    if (!stage) return;
    var main = stage.parentNode;
    if (!main) return;
    var cs = window.getComputedStyle(main);
    var padL = parseFloat(cs.paddingLeft) || 0;
    var padR = parseFloat(cs.paddingRight) || 0;
    var padT = parseFloat(cs.paddingTop) || 0;
    var padB = parseFloat(cs.paddingBottom) || 0;
    var availW = Math.max(60, main.clientWidth - padL - padR);
    var availH = Math.max(60, main.clientHeight - padT - padB);
    var aspect = (window.innerWidth || 16) / (window.innerHeight || 9);
    if (!isFinite(aspect) || aspect <= 0) aspect = 16 / 9;
    var w = Math.min(availW, availH * aspect);
    var h = w / aspect;
    if (h > availH) { h = availH; w = h * aspect; }
    stage.style.width = Math.max(1, Math.round(w)) + 'px';
    stage.style.height = Math.max(1, Math.round(h)) + 'px';
    var sr = stage.getBoundingClientRect();
    if (!sr.width || !sr.height) return;
    state.layoutItems.forEach(function (item) {
      var proxy = getProxyEl(item.id);
      if (!proxy) return;
      var pw = Math.max(26, Math.round(item.w * sr.width));
      var ph = Math.max(26, Math.round(item.h * sr.height));
      proxy.style.width = pw + 'px';
      proxy.style.height = ph + 'px';
      if (item.kind !== 'joystick') {
        proxy.style.fontSize = clamp(Math.round(Math.min(pw, ph) * 0.24), 10, 17) + 'px';
      }
      placeProxy(item, proxy);
    });
  }

  function sameAsSaved(item, p) {
    var saved = state.layout[item.id];
    var curMoved = Math.abs(p.x - item.defX) > 0.0005 || Math.abs(p.y - item.defY) > 0.0005;
    if (!saved) return !curMoved;
    if (!curMoved) return false;
    return Math.abs(saved.x - p.x) <= 0.0005 && Math.abs(saved.y - p.y) <= 0.0005;
  }

  function refreshLayoutDirty() {
    var dirty = false;
    if (state.layoutOpen) {
      for (var i = 0; i < state.layoutItems.length; i++) {
        var it = state.layoutItems[i];
        var p = state.layoutPending[it.id];
        if (p && !sameAsSaved(it, p)) { dirty = true; break; }
      }
    }
    state.layoutDirty = dirty;
    var ind = qs('[data-v21c-el="layout-dirty"]');
    if (ind) ind.classList.toggle('on', dirty);
    return dirty;
  }

  function onProxyPointerDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    var proxy = e.currentTarget;
    var id = proxy.getAttribute('data-v21c-item');
    var item = findLayoutItem(id);
    if (!item) return;
    var p = state.layoutPending[id];
    state.drag = {
      id: id,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      baseX: p.x,
      baseY: p.y,
      proxy: proxy
    };
    proxy.classList.add('dragging');
    try { proxy.setPointerCapture(e.pointerId); } catch (err) { }
  }

  function onProxyPointerMove(e) {
    var d = state.drag;
    if (!d || e.pointerId !== d.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    var stage = byId(P + 'layout-stage');
    if (!stage) return;
    var sr = stage.getBoundingClientRect();
    if (!sr.width || !sr.height) return;
    var item = findLayoutItem(d.id);
    var p = state.layoutPending[d.id];
    if (!item || !p) return;
    p.x = d.baseX + (e.clientX - d.startX) / sr.width;
    p.y = d.baseY + (e.clientY - d.startY) / sr.height;
    placeProxy(item, d.proxy);
    refreshLayoutDirty();
  }

  function endProxyDrag(e) {
    var d = state.drag;
    if (!d || e.pointerId !== d.pointerId) return;
    try { d.proxy.releasePointerCapture(e.pointerId); } catch (err) { }
    d.proxy.classList.remove('dragging');
    state.drag = null;
    refreshLayoutDirty();
  }

  function onProxyKeyDown(e) {
    var key = e.key;
    var dx = 0, dy = 0;
    if (key === 'ArrowLeft') dx = -1;
    else if (key === 'ArrowRight') dx = 1;
    else if (key === 'ArrowUp') dy = -1;
    else if (key === 'ArrowDown') dy = 1;
    else return;
    e.preventDefault();
    e.stopPropagation();
    var proxy = e.currentTarget;
    var id = proxy.getAttribute('data-v21c-item');
    var item = findLayoutItem(id);
    var p = state.layoutPending[id];
    if (!item || !p) return;
    var stepN = e.shiftKey ? 0.02 : 0.005;
    p.x += dx * stepN;
    p.y += dy * stepN;
    placeProxy(item, proxy);
    refreshLayoutDirty();
  }

  function decorateProxy(el) {
    el.addEventListener('pointerdown', onProxyPointerDown);
    el.addEventListener('pointermove', onProxyPointerMove);
    el.addEventListener('pointerup', endProxyDrag);
    el.addEventListener('pointercancel', endProxyDrag);
    el.addEventListener('lostpointercapture', endProxyDrag);
    el.addEventListener('keydown', onProxyKeyDown);
    el.addEventListener('dragstart', function (e) { e.preventDefault(); });
  }

  function buildLayoutEditor() {
    var root = document.createElement('div');
    root.id = P + 'layout-editor';
    root.className = P + 'overlay';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', '触控布局编辑');
    root.tabIndex = -1;
    root.innerHTML =
      '<header class="' + P + 'lay-head">' +
        '<div class="' + P + 'lay-title">' +
          '<small>TOUCH LAYOUT · LAYOUT EDITOR</small>' +
          '<b>触控布局</b>' +
          '<span>拖动按钮或摇杆到顺手的位置；保存后按屏幕比例生效，旋转屏幕自动适配。</span>' +
        '</div>' +
        '<div class="' + P + 'lay-actions">' +
          '<span class="' + P + 'lay-dirty" data-v21c-el="layout-dirty">● 未保存</span>' +
          '<button type="button" class="' + P + 'btn ghost" data-v21c-act="layout-reset">恢复默认</button>' +
          '<button type="button" class="' + P + 'btn ghost" data-v21c-act="layout-cancel">取消</button>' +
          '<button type="button" class="' + P + 'btn primary" data-v21c-act="layout-save">保存并应用</button>' +
        '</div>' +
      '</header>' +
      '<main class="' + P + 'lay-main">' +
        '<div id="' + P + 'layout-stage">' +
          '<span class="' + P + 'stage-tag tl">拖动调整 · 所见即所得</span>' +
          '<span class="' + P + 'stage-tag tr">右侧空白区域 · 滑动瞄准</span>' +
          '<span class="' + P + 'stage-tag br">坐标按屏幕比例保存 · 自动适配</span>' +
          '<i class="' + P + 'stage-cross"></i>' +
        '</div>' +
      '</main>';
    root.addEventListener('click', function (e) {
      var el = e.target && e.target.closest ? e.target.closest('[data-v21c-act]') : null;
      if (!el || !root.contains(el)) return;
      var act = el.getAttribute('data-v21c-act');
      if (act === 'layout-reset') resetPendingToDefaults();
      else if (act === 'layout-cancel') closeLayoutEditor();
      else if (act === 'layout-save') saveLayoutEditor();
    });
    root.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
    return root;
  }

  /* 游戏默认 CSS 漏掉了 #touch-flash / #touch-smoke 的定位，两者默认会叠在同一点
     （上方那个会挡住下方，永远点不到）。打开编辑器时把这类“同位置堆叠且从未自定义”
     的按钮在下方向错开，并把错开后的位置当作本次编辑器的默认值（defX/defY）；
     origX/origY 仍保留真实 CSS 默认，供“是否保存 override”比较。只有用户保存后
     才会真正写入 layout；取消则游戏保持原样。 */
  function peelOverlappingDefaults(items, pending) {
    var used = {};
    var groups = [];
    items.forEach(function (a, i) {
      if (used[i]) return;
      used[i] = true;
      var group = [i];
      for (var j = i + 1; j < items.length; j++) {
        if (used[j]) continue;
        var b = items[j];
        var qa0 = pending[a.id], qb0 = pending[b.id];
        var overlapX = Math.abs(qa0.x - qb0.x) < Math.max(0.012, (a.w + b.w) * 0.28);
        var overlapY = Math.abs(qa0.y - qb0.y) < Math.max(0.012, (a.h + b.h) * 0.28);
        if (overlapX && overlapY) { group.push(j); used[j] = true; }
      }
      if (group.length > 1) groups.push(group);
    });
    var peeled = [];
    groups.forEach(function (group) {
      var g = group.map(function (i) { return items[i]; });
      var hasSaved = g.some(function (it) { return !!state.layout[it.id]; });
      if (hasSaved) return;
      var cx = pending[g[0].id].x;
      var cy = pending[g[0].id].y;
      var maxW = 0, maxH = 0;
      g.forEach(function (it) { maxW = Math.max(maxW, it.w); maxH = Math.max(maxH, it.h); });
      var spacingY = maxH * 1.06;
      var spacingX = maxW * 1.06;
      for (var k = 1; k < g.length; k++) {
        var it = g[k];
        var px = cx;
        var py = cy + k * spacingY;
        if (py > 1 - it.h / 2) { /* 下方放不下：向右另起一列 */
          px = cx + k * spacingX;
          py = cy;
        }
        px = clamp(px, it.w / 2 + 0.004, 1 - it.w / 2 - 0.004);
        py = clamp(py, it.h / 2 + 0.004, 1 - it.h / 2 - 0.004);
        pending[it.id] = { x: px, y: py };
      }
      g.forEach(function (it) {
        it.defX = pending[it.id].x;
        it.defY = pending[it.id].y;
        it.peeled = true;
        peeled.push(it.label);
      });
    });
    items.forEach(function (it) {
      if (it.defX === undefined) { it.defX = it.origX; it.defY = it.origY; }
    });
    return peeled;
  }

  function openLayoutEditor() {
    if (!document.body) return false;
    if (state.layoutOpen) return true;
    if (state.tutorialOpen) closeTutorial('switch');
    if (state.sensitivityOpen) closeSensitivity();
    dropPointerLock();
    clearLookTracks();
    if (!byId('touch-controls')) { toast('未找到触控控件，无法编辑布局'); return false; }

    document.body.classList.add(P + 'layout-open');

    /* 1) 临时清掉本模块写入的位置，量出“默认几何”，随后恢复 */
    var restore = clearOurInlineTemporarily();
    var items;
    try { items = measureLayoutItems(); } finally { restore(); }
    if (!items.length) {
      document.body.classList.remove(P + 'layout-open');
      toast('未找到触控控件，无法编辑布局');
      return false;
    }

    var pending = {};
    items.forEach(function (item) {
      item.origX = item.x;
      item.origY = item.y;
      var saved = state.layout[item.id];
      pending[item.id] = saved
        ? { x: clamp(saved.x, 0, 1), y: clamp(saved.y, 0, 1) }
        : { x: item.x, y: item.y };
    });
    var peeledNames = peelOverlappingDefaults(items, pending);

    state.layoutItems = items;
    state.layoutPending = pending;
    state.layoutReturnFocus = document.activeElement;
    state.drag = null;

    var root = buildLayoutEditor();
    document.body.appendChild(root);
    var stage = byId(P + 'layout-stage');
    items.forEach(function (item) {
      var p = document.createElement(item.kind === 'joystick' ? 'div' : 'button');
      if (item.kind !== 'joystick') p.type = 'button';
      p.className = P + 'proxy' +
        (item.rect ? ' rect' : '') +
        (item.fire ? ' fire' : '') +
        (item.kind === 'joystick' ? ' stick' : '');
      p.setAttribute('data-v21c-item', item.id);
      p.setAttribute('role', 'button');
      p.setAttribute('tabindex', '0');
      p.setAttribute('aria-label', (item.kind === 'joystick' ? '移动摇杆' : item.label) + '，可拖动或用方向键微调位置');
      if (item.kind === 'joystick') p.innerHTML = '<span>' + escHtml(item.label) + '</span>';
      else p.textContent = item.label;
      decorateProxy(p);
      stage.appendChild(p);
    });

    state.layoutOpen = true;
    fitLayoutStage();
    refreshLayoutDirty();
    focusEl(root);
    if (peeledNames.length) {
      toast('已自动错开默认重叠的按钮：' + peeledNames.join(' / ') + '（保存后生效）');
    }
    emit('v21:layout-open', {});
    return true;
  }

  function resetPendingToDefaults() {
    if (!state.layoutOpen) return;
    state.layoutItems.forEach(function (item) {
      state.layoutPending[item.id] = { x: item.defX, y: item.defY };
    });
    updateAllProxyPositions();
    refreshLayoutDirty();
  }

  /* opts: { discard?: boolean, saved?: boolean } */
  function closeLayoutEditor(opts) {
    if (!state.layoutOpen) return true;
    opts = opts || {};
    if (state.layoutDirty && !opts.discard) {
      var ok = true;
      try { ok = window.confirm('有尚未保存的布局修改，确定放弃吗？'); } catch (e) { }
      if (!ok) return false;
    }
    var root = byId(P + 'layout-editor');
    if (root && root.parentNode) root.parentNode.removeChild(root);
    document.body.classList.remove(P + 'layout-open');
    state.layoutOpen = false;
    state.drag = null;
    state.layoutItems = [];
    state.layoutPending = {};
    state.layoutDirty = false;
    saveLayoutApplyCurrent();
    restoreFocus(state.layoutReturnFocus);
    state.layoutReturnFocus = null;
    emit('v21:layout-close', { saved: !!opts.saved });
    return true;
  }

  function saveLayoutApplyCurrent() {
    safe('applyLayout', applyLayout);
  }

  function saveLayoutEditor() {
    if (!state.layoutOpen) return;
    var next = copyLayout(state.layout);
    state.layoutItems.forEach(function (item) {
      var p = state.layoutPending[item.id];
      var moved = Math.abs(p.x - item.origX) > 0.0005 || Math.abs(p.y - item.origY) > 0.0005;
      if (moved) {
        next[item.id] = {
          x: Math.round(p.x * 10000) / 10000,
          y: Math.round(p.y * 10000) / 10000
        };
      } else {
        delete next[item.id];
      }
    });
    state.layout = next;
    persistStore();
    closeLayoutEditor({ discard: true, saved: true });
    toast('触控布局已保存并生效');
    emit('v21:layoutchange', { layout: copyLayout(next) });
  }

  /* ------------------------------------------------------------ 灵敏度面板 */

  function openSensitivity() {
    if (!document.body) return false;
    if (state.sensitivityOpen) { syncSensitivityUI(); return true; }
    if (state.layoutOpen) { if (!closeLayoutEditor()) return false; }
    if (state.tutorialOpen) closeTutorial('switch');
    dropPointerLock();
    clearLookTracks();
    state.sensitivityReturnFocus = document.activeElement;

    var root = document.createElement('div');
    root.id = P + 'sensitivity';
    root.className = P + 'overlay';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-labelledby', P + 'sens-title');
    root.innerHTML =
      '<div class="' + P + 'sheet-card">' +
        '<button type="button" class="' + P + 'x" data-v21c-act="sens-close" aria-label="关闭">✕</button>' +
        '<small class="' + P + 'eyebrow">AIM SENSITIVITY</small>' +
        '<h2 id="' + P + 'sens-title">瞄准灵敏度</h2>' +
        '<p>同时作用于触屏滑动视角与鼠标移动，开镜时按相同倍率缩放。数值越高，转动视角越快。</p>' +
        '<div class="' + P + 'sens-value"><output id="' + P + 'sens-big">1.00</output><i>×</i></div>' +
        '<input id="' + P + 'sens-slider" type="range" min="' + SENS_MIN + '" max="' + SENS_MAX + '" step="' + SENS_STEP + '" value="' + state.sensitivity + '" aria-label="瞄准灵敏度">' +
        '<div class="' + P + 'sens-scale"><span>0.50× 更稳</span><span>1.00× 默认</span><span>2.00× 更快</span></div>' +
        '<div class="' + P + 'sheet-actions">' +
          '<button type="button" class="' + P + 'btn ghost" data-v21c-act="sens-default">恢复 1.00×</button>' +
          '<button type="button" class="' + P + 'btn primary" data-v21c-act="sens-done">完成</button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(root);
    state.sensitivityOpen = true;

    var slider = byId(P + 'sens-slider');
    if (slider) {
      slider.addEventListener('input', function () { setSensitivity(+slider.value); });
    }
    root.addEventListener('click', function (e) {
      if (e.target === root) { closeSensitivity(); return; }
      var el = e.target && e.target.closest ? e.target.closest('[data-v21c-act]') : null;
      if (!el || !root.contains(el)) return;
      var act = el.getAttribute('data-v21c-act');
      if (act === 'sens-close' || act === 'sens-done') closeSensitivity();
      else if (act === 'sens-default') setSensitivity(1);
    });
    root.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
    syncSensitivityUI();
    if (slider) focusEl(slider);
    return true;
  }

  function closeSensitivity() {
    if (!state.sensitivityOpen) return;
    var root = byId(P + 'sensitivity');
    if (root && root.parentNode) root.parentNode.removeChild(root);
    state.sensitivityOpen = false;
    restoreFocus(state.sensitivityReturnFocus);
    state.sensitivityReturnFocus = null;
  }

  /* -------------------------------------------------------------- 新手引导 */

  var STEPS = [
    {
      tag: '移动', title: '先学会移动',
      desc: '左下摇杆控制前进与转向，推到底自动疾跑。先熟悉走位，再找掩体。',
      touch: '左摇杆 · 推满疾跑', pc: 'W A S D · Shift 疾跑',
      icon: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="24" cy="31" r="12"/><circle cx="24" cy="31" r="4"/><path d="M24 27V9M18 15l6-6 6 6"/></svg>'
    },
    {
      tag: '瞄准', title: '滑动屏幕瞄准',
      desc: '在右侧空白区域滑动即可转动视角。太慢或太快，都可以在「设置 → 操控 → 瞄准灵敏度」里用 0.50×–2.00× 调整。',
      touch: '右侧滑动 · 调整灵敏度', pc: '移动鼠标 · 设置里调灵敏度',
      icon: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 24h30M28 16l8 8-8 8"/><circle cx="23" cy="24" r="3"/><path d="M40 17v14"/></svg>'
    },
    {
      tag: '开火', title: '按住开火',
      desc: '按住右下角开火键持续射击，准星对准敌人。命中时会出现命中反馈，别把扳机一下下点到底。',
      touch: '开火键 · 按住连发', pc: '鼠标左键 · 按住连发',
      icon: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M26 5c2.5 7 11 10.5 11 21a13 13 0 0 1-26 0c0-5 2.4-8.4 5.6-11.6.3 4 1.8 6.2 4 7.4-.6-6.2.8-12 5.4-16.8z"/><path d="M24.5 39c-3.4 0-5.8-2.4-5.8-5.6 0-2.4 1.4-4.1 3.4-6 .7 2.4 2 3.4 3.2 4.2 1.3.9 2.1 1.4 2.1 3 0 2.4-1.3 4.4-2.9 4.4z"/></svg>'
    },
    {
      tag: '换弹', title: '掩体后换弹',
      desc: '弹匣见底前点击换弹。换弹时无法射击，先退到掩体后再补给，不要在开阔地换弹。',
      touch: '换弹键', pc: 'R 键',
      icon: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M39 24a15 15 0 1 1-4.4-10.6"/><path d="M40 7v10H30"/><path d="M21 21h6v11l-3 4-3-4z"/></svg>'
    },
    {
      tag: '开镜', title: '开镜更准',
      desc: '点击瞄准键切换机瞄 / 开镜。开镜后视野变窄、后坐更小，适合中远距离对枪。',
      touch: '瞄准键 · 切换机瞄', pc: '鼠标右键 · 按住开镜',
      icon: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="24" cy="24" r="15"/><circle cx="24" cy="24" r="2.2"/><path d="M24 4v10M24 34v10M4 24h10M34 24h10"/></svg>'
    },
    {
      tag: '连杀', title: '释放连杀奖励',
      desc: '连续击杀累积连杀数，攒够后点击「连杀」按钮释放扫描、空袭等奖励，扭转战局。',
      touch: '连杀键 · 看倍率', pc: 'B 键 · 连杀轮盘',
      icon: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M24 5l5.7 11.6 12.8 1.9-9.3 9 2.2 12.8L24 34l-11.4 6.3 2.2-12.8-9.3-9 12.8-1.9z"/></svg>'
    }
  ];

  function ensureTutorialDOM() {
    var root = byId(P + 'tutorial');
    if (root) return root;
    root = document.createElement('div');
    root.id = P + 'tutorial';
    root.className = P + 'overlay';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-labelledby', P + 'tut-title');
    root.tabIndex = -1;
    root.innerHTML =
      '<section class="' + P + 'tut-card">' +
        '<header class="' + P + 'tut-head">' +
          '<span class="' + P + 'tut-brand"><i></i>新兵引导<em>FIELD GUIDE</em></span>' +
          '<button type="button" class="' + P + 'tut-skip" data-v21c-act="tut-skip">跳过</button>' +
        '</header>' +
        '<div class="' + P + 'tut-body" data-v21c-el="tut-body">' +
          '<div class="' + P + 'tut-art" data-v21c-el="tut-art" aria-hidden="true"></div>' +
          '<div class="' + P + 'tut-copy">' +
            '<small class="' + P + 'tut-step" data-v21c-el="tut-stepno"></small>' +
            '<h2 id="' + P + 'tut-title" data-v21c-el="tut-title"></h2>' +
            '<p data-v21c-el="tut-desc"></p>' +
            '<div class="' + P + 'hints" data-v21c-el="tut-hints"></div>' +
          '</div>' +
        '</div>' +
        '<footer class="' + P + 'tut-foot">' +
          '<div class="' + P + 'tut-dots" data-v21c-el="tut-dots" aria-label="引导步骤"></div>' +
          '<label class="' + P + 'check"><input type="checkbox" checked data-v21c-noshow><span>不再显示</span></label>' +
          '<div class="' + P + 'tut-actions">' +
            '<button type="button" class="' + P + 'btn ghost" data-v21c-act="tut-prev">上一步</button>' +
            '<button type="button" class="' + P + 'btn primary" data-v21c-act="tut-next">下一步</button>' +
          '</div>' +
        '</footer>' +
      '</section>';
    root.addEventListener('click', function (e) {
      var el = e.target && e.target.closest ? e.target.closest('[data-v21c-act]') : null;
      if (!el || !root.contains(el)) return;
      var act = el.getAttribute('data-v21c-act');
      if (act === 'tut-next') tutorialNext();
      else if (act === 'tut-prev') tutorialPrev();
      else if (act === 'tut-skip') closeTutorial('skip');
      else if (act === 'tut-dot') tutorialGo(+el.getAttribute('data-v21c-step'));
    });
    root.addEventListener('change', function (e) {
      if (e.target && e.target.hasAttribute && e.target.hasAttribute('data-v21c-noshow')) {
        state.tutorialNoShow = !!e.target.checked;
      }
    });
    root.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
    document.body.appendChild(root);
    return root;
  }

  function renderTutorialStep(animate) {
    var root = byId(P + 'tutorial');
    if (!root) return;
    var idx = clamp(state.tutorialStep, 0, STEPS.length - 1);
    var s = STEPS[idx];
    var stepno = root.querySelector('[data-v21c-el="tut-stepno"]');
    var title = root.querySelector('[data-v21c-el="tut-title"]');
    var desc = root.querySelector('[data-v21c-el="tut-desc"]');
    var art = root.querySelector('[data-v21c-el="tut-art"]');
    var hints = root.querySelector('[data-v21c-el="tut-hints"]');
    var body = root.querySelector('[data-v21c-el="tut-body"]');
    var dots = root.querySelector('[data-v21c-el="tut-dots"]');
    var prev = root.querySelector('[data-v21c-act="tut-prev"]');
    var next = root.querySelector('[data-v21c-act="tut-next"]');
    if (stepno) stepno.textContent = pad2(idx + 1) + ' / ' + pad2(STEPS.length) + ' · ' + s.tag;
    if (title) title.textContent = s.title;
    if (desc) desc.textContent = s.desc;
    if (art) art.innerHTML = s.icon;
    if (hints) {
      hints.innerHTML =
        '<span class="' + P + 'hint touch"><b>触控</b><span>' + escHtml(s.touch) + '</span></span>' +
        '<span class="' + P + 'hint pc"><b>键鼠</b><span>' + escHtml(s.pc) + '</span></span>';
    }
    if (dots) {
      var html = '';
      for (var i = 0; i < STEPS.length; i++) {
        html += '<button type="button" class="' + P + 'tut-dot' + (i === idx ? ' on' : (i < idx ? ' done' : '')) +
          '" data-v21c-act="tut-dot" data-v21c-step="' + i + '" aria-label="第 ' + (i + 1) + ' 步">' +
          '</button>';
      }
      dots.innerHTML = html;
    }
    if (prev) prev.disabled = idx === 0;
    if (next) next.textContent = idx === STEPS.length - 1 ? '开始行动' : '下一步';
    if (animate && body) {
      body.classList.remove(P + 'anim');
      void body.offsetWidth;
      body.classList.add(P + 'anim');
    }
  }

  function tutorialGo(idx) {
    if (!state.tutorialOpen) return;
    state.tutorialStep = clamp(idx, 0, STEPS.length - 1);
    renderTutorialStep(true);
  }
  function tutorialNext() {
    if (!state.tutorialOpen) return;
    if (state.tutorialStep >= STEPS.length - 1) closeTutorial('done');
    else tutorialGo(state.tutorialStep + 1);
  }
  function tutorialPrev() {
    if (!state.tutorialOpen) return;
    if (state.tutorialStep > 0) tutorialGo(state.tutorialStep - 1);
  }

  function stopAutoTutorialTimer() {
    if (state.autoTutorialTimer) {
      clearInterval(state.autoTutorialTimer);
      state.autoTutorialTimer = 0;
    }
  }

  function setTutorialSeen(flag) {
    state.tutorialSeen = !!flag;
    try {
      if (state.tutorialSeen) localStorage.setItem(TUT_KEY, '1');
      else localStorage.removeItem(TUT_KEY);
    } catch (e) { }
    if (state.tutorialSeen) stopAutoTutorialTimer();
  }
  function isTutorialSeen() { return state.tutorialSeen; }

  function startTutorial() {
    if (!document.body) return false;
    if (state.tutorialOpen) { tutorialGo(0); return true; }
    if (state.layoutOpen) { if (!closeLayoutEditor()) return false; }
    if (state.sensitivityOpen) closeSensitivity();
    dropPointerLock();
    clearLookTracks();
    stopAutoTutorialTimer();
    state.tutorialReturnFocus = document.activeElement;
    var root = ensureTutorialDOM();
    state.tutorialOpen = true;
    state.tutorialStep = 0;
    state.tutorialNoShow = true;
    var cb = root.querySelector('[data-v21c-noshow]');
    if (cb) cb.checked = true;
    document.body.classList.add(P + 'tutorial-open');
    renderTutorialStep(false);
    focusEl(root);
    emit('v21:tutorial-open', {});
    return true;
  }

  function closeTutorial(reason) {
    if (!state.tutorialOpen) return;
    var root = byId(P + 'tutorial');
    var noShow = true;
    if (root) {
      var cb = root.querySelector('[data-v21c-noshow]');
      if (cb) noShow = !!cb.checked;
    }
    setTutorialSeen(noShow);
    if (root && root.parentNode) root.parentNode.removeChild(root);
    state.tutorialOpen = false;
    state.tutorialStep = 0;
    document.body.classList.remove(P + 'tutorial-open');
    restoreFocus(state.tutorialReturnFocus);
    state.tutorialReturnFocus = null;
    emit('v21:tutorial-close', { reason: reason || 'done', seen: state.tutorialSeen });
  }

  function scheduleAutoTutorial() {
    if (!config.autoTutorial) return;
    if (state.tutorialSeen) return;
    if (state.autoTutorialTimer) return;
    var started = Date.now();
    state.autoTutorialTimer = setInterval(function () {
      if (state.tutorialSeen) { stopAutoTutorialTimer(); return; }
      if (Date.now() - started > 45000) { stopAutoTutorialTimer(); return; }
      if (state.tutorialOpen || state.layoutOpen || state.sensitivityOpen) return;
      var exp = byId('exp-overlay');
      if (exp && !exp.classList.contains('exp-hidden')) return;
      /* 等 loading 被移除（initThree 完成后 450ms），让入场动画与初始化先走完 */
      if (byId('loading')) return;
      if (!window.GAME) return;
      if (!byId('lobby')) return;
      /* 只在大厅自动弹出：玩家若抢先进入了对局，就等回到大厅 / 下次启动，
         避免引导层盖在正在进行的战斗上。 */
      if (window.GAME.state && window.GAME.state !== 'LOBBY') return;
      stopAutoTutorialTimer();
      setTimeout(function () {
        if (state.tutorialSeen || state.tutorialOpen) return;
        var exp2 = byId('exp-overlay');
        var settledElsewhere = (exp2 && !exp2.classList.contains('exp-hidden')) ||
          state.layoutOpen || state.sensitivityOpen ||
          (window.GAME && window.GAME.state && window.GAME.state !== 'LOBBY');
        if (settledElsewhere) { scheduleAutoTutorial(); return; }
        safe('startTutorial', startTutorial);
      }, 380);
    }, 200);
  }

  /* ------------------------------------------------- 设置面板：自动挂载区块 */

  function settingsRowsHtml() {
    return '' +
      '<div class="exp-set-row">' +
        '<div class="exp-set-label"><b>瞄准灵敏度</b><small>0.50× ~ 2.00× · 同时缩放触屏滑动与鼠标视角（含开镜），默认 1.00×</small></div>' +
        '<div class="exp-range ' + P + 'sens-range">' +
          '<input type="range" data-v21c-sens min="50" max="200" step="5" value="' + Math.round(state.sensitivity * 100) + '" aria-label="瞄准灵敏度">' +
          '<output data-v21c-sens-out>' + fmtSens(state.sensitivity) + '</output>' +
        '</div>' +
      '</div>' +
      '<div class="exp-set-row">' +
        '<div class="exp-set-label"><b>触控布局</b><small>拖动触控按钮与移动摇杆，保存后立即生效并跨对局记住</small></div>' +
        '<button type="button" class="exp-btn ghost" data-v21c-act="layout">编辑布局</button>' +
      '</div>' +
      '<div class="exp-set-row">' +
        '<div class="exp-set-label"><b>新手引导</b><small>分步讲解移动 / 瞄准 / 开火 / 换弹 / 开镜 / 连杀奖励，可随时重看</small></div>' +
        '<button type="button" class="exp-btn ghost" data-v21c-act="tutorial">重看引导</button>' +
      '</div>';
  }

  function wireSettingsNodes(root) {
    qsa('[data-v21c-sens]', root).forEach(function (input) {
      if (input.__v21cBound) return;
      input.__v21cBound = true;
      input.addEventListener('input', function () {
        setSensitivity(+input.value / 100);
      });
    });
    qsa('[data-v21c-act]', root).forEach(function (btn) {
      if (btn.__v21cBound) return;
      var act = btn.getAttribute('data-v21c-act');
      if (act !== 'layout' && act !== 'tutorial') return;
      btn.__v21cBound = true;
      btn.addEventListener('click', function () {
        if (act === 'layout') openLayoutEditor();
        else if (act === 'tutorial') startTutorial();
      });
    });
  }

  function mountSettings(root) {
    root = root || byId('exp-body');
    if (!root || !root.appendChild) return false;
    if (root.querySelector('[data-v21c-settings]')) return true;
    if (!state.booted) { safe('init', init); }
    var title = document.createElement('div');
    title.className = 'exp-section-title';
    title.setAttribute('data-v21c-settings', '1');
    title.innerHTML = '操控 <em>CONTROLS · v2.1</em>';
    var tmp = document.createElement('div');
    tmp.innerHTML = settingsRowsHtml();
    var nodes = Array.prototype.slice.call(tmp.childNodes);
    var before = null;
    var titles = qsa('.exp-section-title', root);
    for (var i = 0; i < titles.length; i++) {
      if (titles[i].hasAttribute('data-v21c-settings')) continue;
      if ((titles[i].textContent || '').replace(/\s+/g, '').indexOf('数据') === 0) {
        before = titles[i];
        break;
      }
    }
    root.insertBefore(title, before || null);
    for (var j = 0; j < nodes.length; j++) root.insertBefore(nodes[j], before || null);
    wireSettingsNodes(root);
    syncSensitivityUI();
    return true;
  }

  function isSettingsRoot(root) {
    if (!root || !root.querySelector) return false;
    if (root.querySelector('[data-range="touchScale"]')) return true;
    if (root.querySelector('[data-act2="guide"]')) return true;
    return false;
  }

  function settingsAutoCheck() {
    if (!config.autoMountSettings) return;
    var root = byId('exp-body');
    if (!root) return;
    if (root.querySelector('[data-v21c-settings]')) return;
    if (!isSettingsRoot(root)) return;
    safe('mountSettings', function () { mountSettings(root); });
  }

  function scheduleSettingsCheck() {
    if (!config.autoMountSettings) return;
    if (state.settingsCheckTimer) return;
    state.settingsCheckTimer = setTimeout(function () {
      state.settingsCheckTimer = 0;
      settingsAutoCheck();
    }, 0);
  }

  function bindExpBodyObserver() {
    var root = byId('exp-body');
    if (!root || state.expBodyObserver) return;
    if (!window.MutationObserver) { scheduleSettingsCheck(); return; }
    state.expBodyObserver = new MutationObserver(scheduleSettingsCheck);
    state.expBodyObserver.observe(root, { childList: true });
    scheduleSettingsCheck();
  }

  function setupSettingsObservers() {
    if (!config.autoMountSettings) return;
    if (byId('exp-overlay')) bindExpBodyObserver();
    if (window.MutationObserver && document.body && !state.rootObserver) {
      state.rootObserver = new MutationObserver(function () {
        if (byId('exp-overlay')) bindExpBodyObserver();
      });
      /* 只观察 body 直接子节点添加（exp-overlay 由 expansion 直接 appendChild 到 body） */
      state.rootObserver.observe(document.body, { childList: true });
    }
    settingsAutoCheck();
  }

  /* ------------------------------------------------------------- 全局绑定 */

  function onViewportChange() {
    if (state.resizeRaf) return;
    state.resizeRaf = requestAnimationFrame(function () {
      state.resizeRaf = 0;
      if (state.layoutOpen) {
        safe('fitLayoutStage', fitLayoutStage);
      } else {
        safe('applyLayout', applyLayout);
      }
    });
  }

  function watchTouchControls() {
    var tc = byId('touch-controls');
    if (!tc || !window.MutationObserver || state.touchObserver) return;
    state.touchObserver = new MutationObserver(function () { scheduleApplyLayout(); });
    /* 只看直接子节点增删：技能模块的 #fdc-touch 等后加按钮出现后自动套用已存位置 */
    state.touchObserver.observe(tc, { childList: true });
  }

  function tryBindGameEvents() {
    var G = window.GAME;
    if (!G || typeof G.on !== 'function') return false;
    if (state.gameBound) return true;
    state.gameBound = true;
    try {
      G.on('matchStart', function () { clearLookTracks(); scheduleApplyLayout(); });
      G.on('matchEnd', function () { clearLookTracks(); });
      G.on('death', function (p) {
        if (p && p.victim && p.victim.isPlayer) clearLookTracks();
      });
    } catch (e) { }
    return true;
  }

  function bindGameEvents() {
    if (tryBindGameEvents()) return;
    var tries = 0;
    var t = setInterval(function () {
      tries++;
      if (tryBindGameEvents() || tries > 60) clearInterval(t);
    }, 250);
  }

  function readConfig() {
    var c = window.__V21_CONTROLS_CONFIG;
    if (c && typeof c === 'object') {
      if (c.autoTutorial === false) config.autoTutorial = false;
      if (c.autoMountSettings === false) config.autoMountSettings = false;
    }
  }

  function getState() {
    return {
      version: VERSION,
      initialized: state.booted,
      sensitivity: state.sensitivity,
      layout: copyLayout(state.layout),
      tutorialSeen: state.tutorialSeen,
      tutorialOpen: state.tutorialOpen,
      layoutOpen: state.layoutOpen,
      sensitivityOpen: state.sensitivityOpen,
      autoTutorial: config.autoTutorial,
      autoMountSettings: config.autoMountSettings
    };
  }

  /* --------------------------------------------------------------- API */

  var api = {
    __installed: true,
    version: VERSION,
    init: init,
    getState: getState,

    openSensitivity: openSensitivity,
    closeSensitivity: closeSensitivity,
    setSensitivity: function (v) { return setSensitivity(v); },
    getSensitivity: getSensitivity,

    openLayoutEditor: openLayoutEditor,
    closeLayoutEditor: function () { return closeLayoutEditor(); },
    resetLayout: resetLayout,
    getLayout: getLayout,

    mountSettings: mountSettings,

    startTutorial: startTutorial,
    closeTutorial: function () { closeTutorial('api'); },
    isTutorialSeen: isTutorialSeen,
    setTutorialSeen: setTutorialSeen
  };

  /* --------------------------------------------------------------- 启动 */

  function init() {
    if (state.booted) return true;
    if (!document.body) return false;
    state.booted = true;
    safe('读取配置', readConfig);
    safe('读取存档', loadPersisted);
    safe('注入样式', injectCss);
    safe('绑定输入捕获', bindInputCapture);
    safe('绑定视口变化', function () {
      window.addEventListener('resize', onViewportChange);
      window.addEventListener('orientationchange', onViewportChange);
    });
    safe('监听触控层', watchTouchControls);
    safe('绑定游戏事件', bindGameEvents);
    safe('应用触控布局', applyLayout);
    safe('设置面板监听', setupSettingsObservers);
    safe('首次引导调度', scheduleAutoTutorial);
    try {
      console.log(LOG, 'v' + VERSION + ' 就绪 · 瞄准灵敏度 ' + fmtSens(state.sensitivity) +
        ' · 自定义布局 ' + Object.keys(state.layout).length + ' 项');
    } catch (e) { }
    emit('v21:ready', { version: VERSION });
    return true;
  }

  window.__V21_CONTROLS = api;

  function autoInit() {
    var ok = false;
    try { ok = init(); } catch (e) {
      try { console.warn(LOG, '自动初始化失败', e); } catch (e2) { }
    }
    if (ok) return;
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', autoInit);
      return;
    }
    var tries = 0;
    var t = setInterval(function () {
      var done = false;
      try { done = init(); } catch (e) { }
      if (done || ++tries > 40) clearInterval(t);
    }, 50);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', autoInit);
  } else {
    autoInit();
  }
})();
