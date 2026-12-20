/*! ============================================================================
 * weather.js — 《断层行动》v2.1 天气系统（独立 IIFE，单文件，无外部依赖）
 * 版本: 2.1.0
 *
 * 功能
 *   clear  晴天：结束覆盖，恢复地图原来的雾密度与 SSR 强度（不改地图天气粒子）
 *   rain   雨天：密集雨丝（单 Points，最多 1400 点）+ 冷雾 + SSR 湿地面增强
 *                  + 可选闪电/程序化雷声（默认开，可用 init({thunder:false}) 关）
 *   snow   雪天：带横向摆动/风向的飘雪 + 轻冷雾
 *   fog    雾天：提高 scene.fog 密度 + 低空缓慢流动的雾团
 *   纯视觉：不改玩家、武器、AI、计分等任何战斗状态；不占用/隐藏地图原生粒子。
 *
 * 依赖（全部在运行时从全局读取）
 *   window.__RENDER_CORE = { renderer, scene, camera, quality, THREE }
 *       必须等 renderer 已创建；THREE 为 r158 核心版（含 ShaderMaterial / Points）。
 *   可选 window.__SSR = { ready, intensity, enabled, ... }（v2.0 SSR，仅调 intensity）
 *   可选 #mute（游戏原生静音按钮，文字为 × 时不打雷）
 *   不依赖 GAME API，不依赖 expansion.js 的私有变量，不修改 index.html / expansion.js。
 *
 * 集成（任选其一；推荐加载后显式调用 init）
 *   1) 在 expansion.js 之后加入 <script src=".../weather.js">< /script>
 *      （单文件构建时把本文件内容作为一个 <script> 放在 </body> 前即可）
 *   2) 在 window.__RENDER_CORE.renderer 已经存在后调用：
 *        window.__V21_WEATHER.init({ thunder: true, hotkey: 'F8' });
 *      若调用太早，init() 会自动每 250ms 重试，最多 30 秒；绑定成功后返回 true。
 *   3) 切换：window.__V21_WEATHER.setWeather('clear' | 'rain' | 'snow' | 'fog')
 *      读取：window.__V21_WEATHER.getWeather()
 *      面板：window.__V21_WEATHER.openPanel() / closePanel()；默认 F8 开关。
 *   4) 渲染循环：默认（autoHook:true）init 会包裹 __RENDER_CORE.renderer.render，
 *      只在第一个参数 === 当前核心 scene 时推进天气，然后原样调用原 render。
 *      游戏 animate() 直接 renderer.render(scene,camera) 或
 *      window.__PP.render() 内 r.render(scene,camera) 都能被捕获；
 *      PP/SSR/SSAO 的全屏四边形（另一个 scene）会被过滤，不会重复推进。
 *      若想自己控制时序：init({autoHook:false})，然后每帧在场景渲染前调用
 *      window.__V21_WEATHER.update(dt[, camera, scene])。
 *
 * init 选项（仅第一次成功绑定前有效；重复 init 幂等）
 *   weather          初始天气；不传时优先 localStorage（仅 persist:true）→ 地图原状 clear
 *   autoHook         true（默认）；false 时不挂 renderer，需自己调用 update(dt)
 *   hotkey           'F8'（默认，e.code）；false/null 禁用；Esc 在面板打开时关闭
 *   thunder          true（默认）雨天闪电 + WebAudio 雷声；false 纯雨丝
 *   wetReflection    true（默认）雨天在 __SSR.ready 后临时提高强度，离开雨天恢复
 *   persist          false（默认）true 时把每次 setWeather 写入 localStorage
 *   density          0.25~1（默认 1），粒子预算倍率；实际数量另受 quality 缩放
 *   lightningInterval [minSec, maxSec] 雷击间隔（默认 [13, 28]，首次约 ×0.42）
 *   core             可显式传入与 window.__RENDER_CORE 同结构的对象（测试/多实例用）
 *
 * 性能（上限硬约束：active Points 顶点 <= 1500）
 *   三个天气共用 1 个 BufferGeometry + 1 个 THREE.Points，只替换材质/绘制范围和种子；
 *   任意时刻最多 1 个 draw call，粒子顶点最大 1400（雨）/1100（雪）/110（雾）。
 *   quality 0/1/2+ 缩放 0.6/0.8/1；density 可再降。CPU 每帧只更新活跃模式，
 *   没有逐帧对象/数组分配；属性约 24KB；没有额外 WebGLRenderTarget，不增加后处理 pass。
 *   雾团为较大的软粒子，会带来有限的透明 fill-rate 开销（高画质约 110 个、封顶 24% 屏高）。
 *   首次切换到某模式时编译对应 ShaderMaterial，可能有一次几十毫秒的编译卡顿。
 *
 * 还原与稳健性
 *   - clear / dispose / 离开 rain 时恢复进雨天前的雾密度、线性 Fog 的 near/far、
 *     SSR intensity 与闪电曝光；不会关闭 __SSR.enabled，也不会改写 SSR 的其它参数。
 *   - 换图时 buildMap 会重新赋 scene.fog 对象，update 会检测到并重新快照、应用当前天气。
 *   - 所有公开入口与 hooked render 内部都用 try/catch 隔离；异常最多每 3 秒 warn 一次，
 *     绝不阻断原 renderer.render。
 *   - 晴天只是“关闭本模块的覆盖”，地图自带 fog、风沙/飘雪/萤火粒子仍按原逻辑存在。
 *   - 室内地图（hotel）也会按所选模式叠加，因为这是显式“天气模式覆盖”；
 *     如需室内不降雨，集成层可按 GAME.match.map 调 setWeather('clear') 或自行选择是否调用。
 *   - 雷声需要用户手势解锁 WebAudio；自动播放被拦截时静默跳过，不影响画面。
 * ========================================================================== */
(function (global) {
  'use strict';

  var VERSION = '2.1.0';
  var LOG = '[v2.1-weather]';
  var STORE_KEY = 'fdc-weather-v21';
  var MODE_IDS = ['clear', 'rain', 'snow', 'fog'];
  var MODE_ALIASES = {
    sunny: 'clear', sun: 'clear',
    rainy: 'rain', storm: 'rain', thunder: 'rain',
    snowy: 'snow',
    mist: 'fog', foggy: 'fog', haze: 'fog'
  };
  var LABELS = {
    clear: { zh: '晴天', en: 'CLEAR', desc: '结束覆盖，还原地图原天色' },
    rain: { zh: '雨天', en: 'RAIN', desc: '密集雨丝 · 地面湿反射 · 雷声' },
    snow: { zh: '雪天', en: 'SNOW', desc: '随风摆动的飘雪与轻冷雾' },
    fog: { zh: '雾天', en: 'FOG', desc: '高浓度雾 + 低空流动雾团' }
  };

  // 数值单位：世界米。hx/hz 是围绕相机水平半宽；bottom/top 是相对相机高度。
  var DEFS = {
    rain: {
      count: 1400, hx: 15, hz: 15, bottom: -2.0, top: 10.0,
      sizeMin: .42, sizeMax: .95, speedMin: 17, speedMax: 23.5,
      windX: 3.6, windZ: 1.4
    },
    snow: {
      count: 1100, hx: 18, hz: 18, bottom: -2.0, top: 9.0,
      sizeMin: .05, sizeMax: .145, speedMin: 1.0, speedMax: 2.4,
      windX: .65, windZ: .3, swayMin: .3, swayMax: .95, freqMin: .6, freqMax: 1.6
    },
    fog: {
      count: 110, hx: 25, hz: 25, bottom: -1.8, top: 3.2,
      sizeMin: 4.5, sizeMax: 9.5, speedMin: .4, speedMax: 1.3,
      windX: 1.0, windZ: .35
    }
  };

  // base 为进入天气前的 FogExp2.density；线性 Fog 用 near/far 乘数。
  var FOG_PRESETS = {
    rain: { mul: 2.0, add: .001, cap: .028, nearMul: .82, farMul: .72 },
    snow: { mul: 1.35, add: .0015, cap: .022, nearMul: .88, farMul: .8 },
    fog: { mul: 3.2, add: .012, cap: .036, nearMul: .55, farMul: .48 }
  };

  var options = {
    core: null,
    weather: null,
    autoHook: true,
    hotkey: 'F8',
    thunder: true,
    wetReflection: true,
    persist: false,
    density: 1,
    lightningInterval: [13, 28]
  };

  var state = {
    initialized: false,
    retryTimer: 0,
    retries: 0,
    core: null, THREE: null, renderer: null, scene: null, camera: null, quality: 0,
    mode: 'clear', density: 1, counts: null, maxCount: 0, activeCount: 0, maxPointSize: 0,
    root: null, points: null, geometry: null, posAttr: null, sizeAttr: null, seedAttr: null,
    positions: null, sizes: null, seeds: null, data: null, materials: null,
    time: 0, lastFrameAt: 0, hasAnchor: false,
    hook: null, rafId: 0,
    fogSnapshot: null, ssrSnapshot: null,
    storm: {
      next: 0, flash: 0, pulseLeft: 0, pulseWait: 0,
      exposureBase: null, lastExposure: null, fxActive: false,
      soundTimer: 0, audioCtx: null, audioMaster: null, noiseBuffer: null, audioUnlocked: false
    },
    panelEl: null, dialogEl: null, statusEl: null, thunderBtn: null, hotkeyHintEl: null,
    styleEl: null, panelOpen: false, keyHandler: null, unlockHandler: null
  };

  var _camPos = null, _delta = null, _tmpDir = null, _bufSize = null;
  var _lastReport = 0;

  /* ------------------------------------------------------------------ shaders */

  // 共用顶点：gl_PointSize 按视口物理像素 / 透视投影换算；软/长条形状在片元里绘制。
  var COMMON_VS = [
    'attribute float aSize;',
    'attribute float aSeed;',
    'uniform float uProjScale;',
    'uniform float uViewportH;',
    'uniform float uMinPx;',
    'uniform float uMaxPx;',
    'varying float vPx;',
    'varying float vSeed;',
    'void main() {',
    '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
    '  gl_Position = projectionMatrix * mv;',
    '  float dist = max(0.35, -mv.z);',
    '  float px = aSize * uProjScale * uViewportH * 0.5 / dist;',
    '  px = clamp(px, uMinPx, uMaxPx);',
    '  gl_PointSize = px;',
    '  vPx = px;',
    '  vSeed = aSeed;',
    '}'
  ].join('\n');

  var RAIN_FS = [
    'uniform vec3 uColor;',
    'uniform vec2 uDir;',
    'uniform float uOpacity;',
    'uniform float uDpr;',
    'varying float vPx;',
    'void main() {',
    '  // gl_PointCoord 原点左上，先变成像素偏移，再把 y 翻成向上为正。',
    '  vec2 pc = (gl_PointCoord - 0.5) * vPx;',
    '  pc.y = -pc.y;',
    '  vec2 dir = uDir;',
    '  float dl = length(dir);',
    '  dir = dl > 0.0001 ? dir / dl : vec2(0.0, -1.0);',
    '  vec2 perp = vec2(-dir.y, dir.x);',
    '  float along = dot(pc, dir);',
    '  float across = dot(pc, perp);',
    '  float hw = 0.48 * uDpr;',
    '  float alpha = 1.0 - smoothstep(hw, hw + 0.85 * uDpr, abs(across));',
    '  float halfLen = vPx * 0.5;',
    '  alpha *= 1.0 - smoothstep(halfLen * 0.78, halfLen, abs(along));',
    '  alpha *= uOpacity;',
    '  if (alpha < 0.006) discard;',
    '  gl_FragColor = vec4(uColor, alpha);',
    '#include <colorspace_fragment>',
    '}'
  ].join('\n');

  var SNOW_FS = [
    'uniform vec3 uColor;',
    'uniform vec3 uEdge;',
    'uniform float uOpacity;',
    'varying float vPx;',
    'void main() {',
    '  vec2 p = gl_PointCoord * 2.0 - 1.0;',
    '  float r = length(p);',
    '  if (r > 1.0) discard;',
    '  float ang = atan(p.y, p.x);',
    '  float arms = pow(abs(cos(ang * 3.0)), 4.0);', // 六向微星形，近处大雪花更立体
    '  float shape = 0.70 + 0.30 * arms;',
    '  float core = 1.0 - smoothstep(0.0, shape * 0.58, r);',
    '  float rim = 1.0 - smoothstep(shape * 0.58, shape, r);',
    '  float alpha = (rim * 0.48 + core * 0.52) * uOpacity;',
    '  vec3 col = mix(uEdge, uColor, core);', // 亮背景靠冷色薄边保持轮廓，暗背景仍是白雪
    '  if (alpha < 0.004) discard;',
    '  gl_FragColor = vec4(col, alpha);',
    '#include <colorspace_fragment>',
    '}'
  ].join('\n');

  var FOG_FS = [
    'uniform vec3 uColor;',
    'uniform float uOpacity;',
    'varying float vPx;',
    'varying float vSeed;',
    'void main() {',
    '  vec2 p = gl_PointCoord * 2.0 - 1.0;',
    '  float r = length(p);',
    '  float ang = atan(p.y, p.x + 0.00001);',
    '  float wob = 0.88 + 0.10 * sin(ang * 2.0 + vSeed * 6.2831)',
    '                  + 0.04 * sin(ang * 3.0 - vSeed * 12.566);',
    '  float a = 1.0 - smoothstep(0.12, wob, r);',
    '  a = a * a * (3.0 - 2.0 * a);',
    '  float alpha = a * uOpacity * (0.72 + 0.28 * fract(vSeed * 7.13));',
    '  if (alpha < 0.003) discard;',
    '  gl_FragColor = vec4(uColor, alpha);',
    '#include <colorspace_fragment>',
    '}'
  ].join('\n');

  /* ------------------------------------------------------------------ helpers */

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function normalizeWeather(id) {
    if (typeof id !== 'string') return null;
    var k = id.toLowerCase().replace(/^\s+|\s+$/g, '');
    if (MODE_IDS.indexOf(k) >= 0) return k;
    return MODE_ALIASES[k] || null;
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function reportError(err) {
    var now = Date.now();
    if (now - _lastReport < 3000) return;
    _lastReport = now;
    try {
      if (global.console && global.console.warn) {
        global.console.warn(LOG, '更新异常（已隔离，不影响游戏渲染）', err);
      }
    } catch (e) { }
  }

  function nowMs() {
    return (global.performance && typeof global.performance.now === 'function')
      ? global.performance.now() : Date.now();
  }

  function normalizeInterval(v) {
    if (!v || v.length !== 2) return [13, 28];
    var a = +v[0], b = +v[1];
    if (!isFinite(a) || !isFinite(b)) return [13, 28];
    if (a < 1) a = 1;
    if (b < a + .5) b = a + .5;
    return [a, b];
  }

  function loadSavedMode() {
    try {
      var v = global.localStorage && global.localStorage.getItem(STORE_KEY);
      return normalizeWeather(v);
    } catch (e) { return null; }
  }

  function saveMode(mode) {
    try {
      if (global.localStorage) global.localStorage.setItem(STORE_KEY, mode);
    } catch (e) { }
  }

  /* ------------------------------------------------------------------ core & build */

  function tryBindCore() {
    var c = options.core || global.__RENDER_CORE;
    if (!c || !c.renderer || !c.scene || !c.camera) return false;
    var T = c.THREE || global.THREE;
    if (!T) return false;
    state.core = c;
    state.THREE = T;
    state.renderer = c.renderer;
    state.scene = c.scene;
    state.camera = c.camera;
    state.quality = (typeof c.quality === 'number') ? c.quality : 0;
    return true;
  }

  function computeCounts() {
    var q = state.quality | 0;
    var qf = q >= 2 ? 1 : (q === 1 ? .8 : .6);
    var f = qf * state.density;
    var out = {};
    for (var i = 1; i < MODE_IDS.length; i++) {
      var id = MODE_IDS[i];
      var n = Math.round(DEFS[id].count * f);
      if (n < 16) n = 16;
      if (n > DEFS[id].count) n = DEFS[id].count;
      if (n > 1500) n = 1500;
      out[id] = n;
    }
    state.counts = out;
    state.maxCount = Math.max(out.rain || 0, out.snow || 0, out.fog || 0);
  }

  function makeMaterial(kind) {
    var T = state.THREE;
    var uniforms, fs;
    if (kind === 'rain') {
      fs = RAIN_FS;
      uniforms = {
        uColor: { value: new T.Color(0xcbdbe8) },
        uDir: { value: new T.Vector2(0, -1) },
        uOpacity: { value: .56 },
        uDpr: { value: 1 },
        uProjScale: { value: 1 },
        uViewportH: { value: 1080 },
        uMinPx: { value: 2.2 },
        uMaxPx: { value: 84 }
      };
    } else if (kind === 'snow') {
      fs = SNOW_FS;
      uniforms = {
        uColor: { value: new T.Color(0xeaf6ff) },
        uEdge: { value: new T.Color(0x9bc2d8) },
        uOpacity: { value: .96 },
        uProjScale: { value: 1 },
        uViewportH: { value: 1080 },
        uMinPx: { value: 1.35 },
        uMaxPx: { value: 24 }
      };
    } else {
      fs = FOG_FS;
      uniforms = {
        uColor: { value: new T.Color(0xb7c7ca) },
        uOpacity: { value: .085 },
        uProjScale: { value: 1 },
        uViewportH: { value: 1080 },
        uMinPx: { value: 5 },
        uMaxPx: { value: 240 }
      };
    }
    var mat = new T.ShaderMaterial({
      uniforms: uniforms,
      vertexShader: COMMON_VS,
      fragmentShader: fs,
      transparent: true,
      depthTest: true,
      depthWrite: false,
      blending: T.NormalBlending,
      toneMapped: false,
      fog: false
    });
    mat.name = 'v21-weather-' + kind;
    return mat;
  }

  function buildWeatherObjects() {
    var T = state.THREE;
    var max = state.maxCount;
    state.positions = new Float32Array(max * 3);
    state.sizes = new Float32Array(max);
    state.seeds = new Float32Array(max);
    state.data = {
      speed: new Float32Array(max),
      phase: new Float32Array(max),
      amp: new Float32Array(max),
      freq: new Float32Array(max)
    };
    state.geometry = new T.BufferGeometry();
    state.posAttr = new T.BufferAttribute(state.positions, 3);
    state.sizeAttr = new T.BufferAttribute(state.sizes, 1);
    state.seedAttr = new T.BufferAttribute(state.seeds, 1);
    if (T.DynamicDrawUsage) {
      state.posAttr.setUsage(T.DynamicDrawUsage);
      state.sizeAttr.setUsage(T.DynamicDrawUsage);
      state.seedAttr.setUsage(T.DynamicDrawUsage);
    }
    state.geometry.setAttribute('position', state.posAttr);
    state.geometry.setAttribute('aSize', state.sizeAttr);
    state.geometry.setAttribute('aSeed', state.seedAttr);
    state.geometry.setDrawRange(0, 0);

    state.materials = {
      rain: makeMaterial('rain'),
      snow: makeMaterial('snow'),
      fog: makeMaterial('fog')
    };
    state.root = new T.Group();
    state.root.name = 'v21-weather-root';
    state.points = new T.Points(state.geometry, state.materials.rain);
    state.points.name = 'v21-weather-points';
    state.points.frustumCulled = false;
    state.points.renderOrder = 40;
    state.points.visible = false;
    state.root.frustumCulled = false;
    state.root.add(state.points);
    state.root.visible = true;
    state.scene.add(state.root);
    state.hasAnchor = false;
    try {
      if (state.camera && typeof state.camera.getWorldPosition === 'function') {
        state.camera.getWorldPosition(_camPos);
        state.root.position.copy(_camPos);
        state.hasAnchor = true;
      }
    } catch (e) { }
  }

  function bootWithCore() {
    var T = state.THREE;
    _camPos = new T.Vector3();
    _delta = new T.Vector3();
    _tmpDir = new T.Vector3();
    _bufSize = new T.Vector2();
    state.maxPointSize = 0;
    try {
      var gl = state.renderer.getContext && state.renderer.getContext();
      if (gl) {
        var prange = gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE || 0x846D);
        if (prange && prange.length > 1 && +prange[1] > 0) state.maxPointSize = +prange[1];
      }
    } catch (e) { state.maxPointSize = 0; }
    state.density = clamp(+options.density || 1, .25, 1);
    computeCounts();
    buildWeatherObjects();
    attachInputListeners();
    state.lastFrameAt = 0;
    state.time = 0;
    state.activeCount = 0;
    state.initialized = true;
    if (options.autoHook) {
      if (!installRenderHook()) startRafLoop();
    }
    var initial = normalizeWeather(options.weather);
    if (!initial && options.persist) initial = loadSavedMode();
    if (!initial) initial = 'clear';
    setWeather(initial, { force: true });
    try {
      console.info(LOG, '就绪 · 初始天气=' + initial + ' · Points 上限=' + state.maxCount +
        ' · hook=' + (state.hook ? 'renderer.render' : (state.rafId ? 'rAF' : 'manual')) +
        ' · quality=' + state.quality);
    } catch (e) { }
    return true;
  }

  function scheduleRetry() {
    if (state.retryTimer || state.initialized) return;
    state.retries = 0;
    state.retryTimer = global.setInterval(function () {
      if (state.initialized) { clearRetry(); return; }
      state.retries++;
      if (tryBindCore()) {
        clearRetry();
        try {
          bootWithCore();
        } catch (err) {
          state.initialized = false;
          console.error(LOG, '延迟初始化失败', err);
        }
      } else if (state.retries >= 120) {
        clearRetry();
        console.warn(LOG, 'init 超时：window.__RENDER_CORE.renderer 尚未就绪');
      }
    }, 250);
  }

  function clearRetry() {
    if (state.retryTimer) {
      global.clearInterval(state.retryTimer);
      state.retryTimer = 0;
    }
  }

  /* ------------------------------------------------------------------ particles */

  function configureWeatherObject(mode) {
    var pts = state.points, geo = state.geometry;
    if (!pts || !geo || !state.counts) return;
    if (mode === 'clear') {
      pts.visible = false;
      state.activeCount = 0;
      geo.setDrawRange(0, 0);
      return;
    }
    var n = state.counts[mode];
    state.activeCount = n;
    seedParticles(mode, n);
    geo.setDrawRange(0, n);
    pts.material = state.materials[mode];
    pts.visible = true;
  }

  function seedParticles(mode, n) {
    var d = DEFS[mode];
    var pos = state.positions, sizes = state.sizes, seeds = state.seeds;
    var data = state.data;
    var TAU = Math.PI * 2;
    for (var i = 0; i < n; i++) {
      var i3 = i * 3;
      pos[i3] = (Math.random() * 2 - 1) * d.hx;
      pos[i3 + 1] = d.bottom + Math.random() * (d.top - d.bottom);
      pos[i3 + 2] = (Math.random() * 2 - 1) * d.hz;
      seeds[i] = Math.random();
      if (mode === 'rain') {
        sizes[i] = d.sizeMin + Math.random() * (d.sizeMax - d.sizeMin);
        data.speed[i] = d.speedMin + Math.random() * (d.speedMax - d.speedMin);
      } else if (mode === 'snow') {
        // 多数是小雪粒，少量大雪花；大雪花有可见的六向微星形。
        sizes[i] = d.sizeMin + (d.sizeMax - d.sizeMin) * Math.pow(Math.random(), 1.6);
        data.speed[i] = d.speedMin + Math.random() * (d.speedMax - d.speedMin);
        data.phase[i] = Math.random() * TAU;
        data.amp[i] = d.swayMin + Math.random() * (d.swayMax - d.swayMin);
        data.freq[i] = d.freqMin + Math.random() * (d.freqMax - d.freqMin);
      } else {
        sizes[i] = d.sizeMin + Math.random() * (d.sizeMax - d.sizeMin);
        data.speed[i] = d.speedMin + Math.random() * (d.speedMax - d.speedMin);
        data.phase[i] = Math.random() * TAU;
      }
    }
    state.posAttr.needsUpdate = true;
    state.sizeAttr.needsUpdate = true;
    state.seedAttr.needsUpdate = true;
  }

  // 相机移动后先做反平移（粒子留在世界原位），再按模式下落/漂移并环绕回盒子。
  function updateActiveParticles(dt, delta) {
    var mode = state.mode, d = DEFS[mode], n = state.activeCount;
    if (!n) return;
    var pos = state.positions, data = state.data, t = state.time;
    var hx = d.hx, hz = d.hz, sx = hx * 2, sz = hz * 2;
    var bot = d.bottom, sy = d.top - bot;
    var dx = delta.x, dy = delta.y, dz = delta.z;
    var windX = d.windX, windZ = d.windZ;
    var i, i3, x, y, z, sp;
    if (mode === 'rain') {
      for (i = 0; i < n; i++) {
        i3 = i * 3; sp = data.speed[i];
        x = pos[i3] + dx + windX * dt;
        y = pos[i3 + 1] + dy - sp * dt;
        z = pos[i3 + 2] + dz + windZ * dt;
        x -= Math.floor((x + hx) / sx) * sx;
        z -= Math.floor((z + hz) / sz) * sz;
        y -= Math.floor((y - bot) / sy) * sy;
        pos[i3] = x; pos[i3 + 1] = y; pos[i3 + 2] = z;
      }
    } else if (mode === 'snow') {
      for (i = 0; i < n; i++) {
        i3 = i * 3;
        sp = data.speed[i];
        var ph = data.phase[i], amp = data.amp[i], f = data.freq[i];
        x = pos[i3] + dx + (windX + Math.sin(t * f + ph) * amp) * dt;
        y = pos[i3 + 1] + dy - sp * dt;
        z = pos[i3 + 2] + dz + (windZ + Math.cos(t * f * .73 + ph) * amp * .6) * dt;
        x -= Math.floor((x + hx) / sx) * sx;
        z -= Math.floor((z + hz) / sz) * sz;
        y -= Math.floor((y - bot) / sy) * sy;
        pos[i3] = x; pos[i3 + 1] = y; pos[i3 + 2] = z;
      }
    } else {
      for (i = 0; i < n; i++) {
        i3 = i * 3;
        sp = data.speed[i];
        var fp = data.phase[i];
        x = pos[i3] + dx + (windX * sp + Math.sin(t * .22 + fp) * .16) * dt;
        y = pos[i3 + 1] + dy + Math.cos(t * .19 + fp) * .045 * dt;
        z = pos[i3 + 2] + dz + (windZ * sp + Math.cos(t * .17 + fp) * .08) * dt;
        x -= Math.floor((x + hx) / sx) * sx;
        z -= Math.floor((z + hz) / sz) * sz;
        y -= Math.floor((y - bot) / sy) * sy;
        pos[i3] = x; pos[i3 + 1] = y; pos[i3 + 2] = z;
      }
    }
    state.posAttr.needsUpdate = true;
  }

  function updateParticleUniforms(cameraArg) {
    var r = state.renderer, T = state.THREE;
    if (!r || !T || !state.materials) return;
    if (r.getDrawingBufferSize) r.getDrawingBufferSize(_bufSize);
    else if (r.domElement) _bufSize.set(r.domElement.width || 2, r.domElement.height || 2);
    else _bufSize.set(2, 2);
    var h = Math.max(2, _bufSize.y);
    var pr = 1;
    try { pr = r.getPixelRatio ? r.getPixelRatio() : 1; } catch (e) { pr = 1; }
    pr = Math.max(.5, +pr || 1);
    var proj = 1;
    try {
      var pe = cameraArg.projectionMatrix.elements;
      proj = Math.abs(pe[5]) || 1;
    } catch (e) { proj = 1; }
    var mat = state.materials[state.mode];
    if (!mat) return;
    var u = mat.uniforms;
    var glCap = state.maxPointSize > 0 ? state.maxPointSize : 1e9;
    u.uProjScale.value = proj;
    u.uViewportH.value = h;
    if (state.mode === 'rain') {
      u.uDpr.value = pr;
      u.uMinPx.value = 2.2 * pr;
      u.uMaxPx.value = Math.max(u.uMinPx.value, Math.min(82 * pr, h * .13, glCap));
      _tmpDir.set(DEFS.rain.windX, -(DEFS.rain.speedMin + DEFS.rain.speedMax) * .5, DEFS.rain.windZ);
      if (cameraArg.matrixWorldInverse && cameraArg.matrixWorldInverse.elements) {
        _tmpDir.transformDirection(cameraArg.matrixWorldInverse);
      }
      var dl = Math.sqrt(_tmpDir.x * _tmpDir.x + _tmpDir.y * _tmpDir.y);
      if (dl < 1e-4) _tmpDir.set(0, -1, 0);
      else { _tmpDir.x /= dl; _tmpDir.y /= dl; }
      u.uDir.value.set(_tmpDir.x, _tmpDir.y);
    } else if (state.mode === 'snow') {
      u.uMinPx.value = 1.35 * pr;
      u.uMaxPx.value = Math.max(u.uMinPx.value, Math.min(24 * pr, h * .05, glCap));
    } else if (state.mode === 'fog') {
      u.uMinPx.value = 5 * pr;
      u.uMaxPx.value = Math.max(u.uMinPx.value, Math.min(h * .24, glCap));
    }
  }

  /* ------------------------------------------------------------------ atmosphere */

  function captureFog(fog) {
    return {
      scene: state.scene,
      fog: fog,
      created: false,
      density: (typeof fog.density === 'number') ? fog.density : undefined,
      near: fog.near, far: fog.far
    };
  }

  function applyFogFor(mode) {
    if (!state.scene) return;
    var preset = FOG_PRESETS[mode];
    if (!preset) return;
    var scene = state.scene, fog = scene.fog;
    var snap = state.fogSnapshot;
    if (!snap || snap.scene !== scene || snap.fog !== fog) {
      if (!fog) {
        try {
          var T = state.THREE;
          fog = new T.FogExp2(0xaab9bd, .003);
          scene.fog = fog;
          state.fogSnapshot = { scene: scene, fog: fog, created: true };
        } catch (e) { state.fogSnapshot = null; return; }
      } else {
        state.fogSnapshot = captureFog(fog);
      }
    }
    var s = state.fogSnapshot;
    if (fog.isFogExp2) {
      var base = (typeof s.density === 'number') ? s.density : .003;
      fog.density = clamp(base * preset.mul + preset.add, .0002, preset.cap);
    } else if (fog.isFog) {
      var bn = (typeof s.near === 'number' && isFinite(s.near)) ? s.near : 1;
      var bf = (typeof s.far === 'number' && isFinite(s.far)) ? s.far : 300;
      fog.near = bn * preset.nearMul;
      fog.far = bf * preset.farMul;
    }
  }

  function restoreFog() {
    var s = state.fogSnapshot;
    state.fogSnapshot = null;
    if (!s || !s.scene || !s.fog) return;
    if (s.scene.fog !== s.fog) return; // 外部已经换掉 fog，不去写新对象
    if (s.created) { s.scene.fog = null; return; }
    if (s.fog.isFogExp2 && typeof s.density === 'number') s.fog.density = s.density;
    else if (s.fog.isFog) {
      if (typeof s.near === 'number') s.fog.near = s.near;
      if (typeof s.far === 'number') s.fog.far = s.far;
    }
  }

  function syncFog() {
    if (state.mode === 'clear') return;
    var s = state.fogSnapshot;
    if (!s) { applyFogFor(state.mode); return; }
    if (s.scene !== state.scene || state.scene.fog !== s.fog) {
      // 换图/外部替换了 fog：旧对象不再引用，新对象作为新基准重新快照。
      state.fogSnapshot = null;
      applyFogFor(state.mode);
    }
  }

  function applySSRFor(mode) {
    if (mode !== 'rain' || !options.wetReflection) return;
    var api = global.__SSR;
    if (!api || typeof api.intensity !== 'number') return;
    if (api.ready === false) return; // 等 SSR.init 完成，且 expansion 设好默认 0.32 后再说
    if (state.ssrSnapshot) {
      if (state.ssrSnapshot.api === api) return;
      restoreSSR();
    }
    var base = +api.intensity;
    if (!isFinite(base)) return;
    var target = Math.max(base, Math.min(base * 1.65, .72));
    var snap = { api: api, base: base, target: target, applied: false };
    state.ssrSnapshot = snap;
    if (target - base < .005) return; // 已经足够湿/反射强度本来就高，不改
    try {
      api.intensity = target;
      snap.applied = true;
    } catch (e) { state.ssrSnapshot = null; }
  }

  function restoreSSR() {
    var s = state.ssrSnapshot;
    state.ssrSnapshot = null;
    if (!s || !s.applied) return;
    try {
      if (global.__SSR === s.api && typeof s.api.intensity === 'number' &&
        Math.abs(s.api.intensity - s.target) < 1e-4) {
        s.api.intensity = s.base;
      }
    } catch (e) { }
  }

  /* ------------------------------------------------------------------ storm */

  function resetStormTimer(first) {
    var range = normalizeInterval(options.lightningInterval || [13, 28]);
    var t = range[0] + Math.random() * (range[1] - range[0]);
    if (first) t = Math.max(4, t * .42);
    state.storm.next = t;
  }

  function startStorm() {
    var st = state.storm;
    st.flash = 0; st.pulseLeft = 0; st.pulseWait = 0;
    st.fxActive = false; st.exposureBase = null; st.lastExposure = null;
    resetStormTimer(true);
  }

  function restoreExposure() {
    var st = state.storm;
    if (state.renderer && st.fxActive && st.exposureBase !== null) {
      try {
        var cur = state.renderer.toneMappingExposure;
        if (st.lastExposure === null || Math.abs(cur - st.lastExposure) < 1e-4) {
          state.renderer.toneMappingExposure = st.exposureBase;
        }
      } catch (e) { }
    }
    st.flash = 0; st.fxActive = false; st.lastExposure = null;
  }

  function stopStormAudio() {
    var st = state.storm;
    if (st.soundTimer) {
      try { global.clearTimeout(st.soundTimer); } catch (e) { }
      st.soundTimer = 0;
    }
    if (st.audioCtx) {
      try {
        var c = st.audioCtx;
        st.audioCtx = null; st.audioMaster = null; st.noiseBuffer = null;
        if (c.close) {
          var p = c.close();
          if (p && p.catch) p.catch(function () { });
        }
      } catch (e) { st.audioCtx = null; st.audioMaster = null; st.noiseBuffer = null; }
    }
  }

  function endStorm() {
    var st = state.storm;
    st.pulseLeft = 0; st.pulseWait = 0; st.next = 0;
    restoreExposure();
    st.exposureBase = null;
    stopStormAudio();
  }

  function isGameMuted() {
    try {
      var m = global.document && global.document.getElementById('mute');
      return !!(m && m.textContent && m.textContent.replace(/\s+/g, '') === '×');
    } catch (e) { return false; }
  }

  function ensureAudio() {
    var st = state.storm;
    var AC = global.AudioContext || global.webkitAudioContext;
    if (!AC) return null;
    if (st.audioCtx) return st.audioCtx;
    try {
      var ctx = new AC();
      var master = ctx.createGain();
      master.gain.value = .55;
      master.connect(ctx.destination);
      st.audioCtx = ctx;
      st.audioMaster = master;
      var len = Math.floor(ctx.sampleRate * 2.5);
      var buf = ctx.createBuffer(1, len, ctx.sampleRate);
      var arr = buf.getChannelData(0);
      for (var i = 0; i < len; i++) arr[i] = Math.random() * 2 - 1;
      st.noiseBuffer = buf;
      if (ctx.state === 'suspended' && st.audioUnlocked) {
        try { var p = ctx.resume(); if (p && p.catch) p.catch(function () { }); } catch (e) { }
      }
      return ctx;
    } catch (e) {
      st.audioCtx = null; st.audioMaster = null; st.noiseBuffer = null;
      return null;
    }
  }

  function playThunder(scale) {
    var st = state.storm;
    if (!options.thunder || state.mode !== 'rain' || !st.audioUnlocked || isGameMuted()) return;
    var ctx = ensureAudio();
    if (!ctx || !st.noiseBuffer || !st.audioMaster) return;
    if (ctx.state === 'suspended') {
      if (!st.audioUnlocked) return;
      try { var pRes = ctx.resume(); if (pRes && pRes.catch) pRes.catch(function () { }); } catch (e) { }
    }
    try {
      var t = ctx.currentTime + .02;
      var dur = 1.9 + Math.random() * .9;
      var src = ctx.createBufferSource();
      src.buffer = st.noiseBuffer;
      src.loop = true;
      var lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(230 * scale, t);
      lp.frequency.exponentialRampToValueAtTime(55, t + dur);
      lp.Q.value = .45;
      var g = ctx.createGain();
      g.gain.setValueAtTime(.0001, t);
      g.gain.exponentialRampToValueAtTime(.23 * scale, t + .06);
      g.gain.exponentialRampToValueAtTime(.0001, t + dur);
      src.connect(lp); lp.connect(g); g.connect(st.audioMaster);
      src.start(t); src.stop(t + dur + .05);

      var o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(45, t);
      o.frequency.exponentialRampToValueAtTime(28, t + dur * .8);
      var og = ctx.createGain();
      og.gain.setValueAtTime(.0001, t);
      og.gain.exponentialRampToValueAtTime(.10 * scale, t + .08);
      og.gain.exponentialRampToValueAtTime(.0001, t + dur * .8);
      o.connect(og); og.connect(st.audioMaster);
      o.start(t); o.stop(t + dur);
    } catch (e) { }
  }

  function triggerLightning() {
    var st = state.storm;
    resetStormTimer(false);
    if (!state.renderer) return;
    // 在闪电前拍下当前曝光；衰减完只恢复自己写过的值。
    st.exposureBase = (typeof state.renderer.toneMappingExposure === 'number')
      ? state.renderer.toneMappingExposure : 1;
    st.flash = 1;
    st.pulseLeft = 2;
    st.pulseWait = .10 + Math.random() * .06;
    if (st.soundTimer) { try { global.clearTimeout(st.soundTimer); } catch (e) { } }
    var delay = .55 + Math.random() * 1.25;
    st.soundTimer = global.setTimeout(function () {
      st.soundTimer = 0;
      playThunder(.9 + Math.random() * .35);
    }, delay * 1000);
  }

  function updateStorm(dt) {
    if (state.mode !== 'rain' || !options.thunder || !state.renderer) return;
    var st = state.storm;
    st.next -= dt;
    if (st.next <= 0) triggerLightning();
    if (st.pulseWait > 0) {
      st.pulseWait -= dt;
      if (st.pulseWait <= 0) {
        st.flash = Math.max(st.flash, .66);
        st.pulseLeft--;
        st.pulseWait = st.pulseLeft > 0 ? (.09 + Math.random() * .06) : 0;
      }
    }
    if (st.flash > .0001) {
      st.flash = Math.max(0, st.flash - dt * 4.2);
      var exp = st.exposureBase * (1 + .48 * st.flash);
      try {
        state.renderer.toneMappingExposure = exp;
        st.lastExposure = exp;
        st.fxActive = true;
      } catch (e) { }
      if (st.flash <= .0001) restoreExposure();
    } else if (st.fxActive) {
      restoreExposure();
    }
  }

  /* ------------------------------------------------------------------ render loop */

  function installRenderHook() {
    var r = state.renderer, core = state.core;
    if (!r || typeof r.render !== 'function') return false;
    var original = r.render;
    var wrapped = function (sceneArg, cameraArg) {
      try {
        if (sceneArg && sceneArg.isScene && cameraArg && cameraArg.isCamera &&
          state.core && sceneArg === state.core.scene) {
          onFrame(sceneArg, cameraArg);
        }
      } catch (err) { reportError(err); }
      return original.apply(this, arguments);
    };
    wrapped.__v21WeatherHook = true;
    try { r.render = wrapped; } catch (e) { return false; }
    if (r.render !== wrapped) return false;
    state.hook = { renderer: r, original: original, wrapped: wrapped };
    return true;
  }

  function startRafLoop() {
    if (state.rafId || typeof global.requestAnimationFrame !== 'function') return;
    var frame = function () {
      if (!state.initialized) { state.rafId = 0; return; }
      try {
        var c = state.core && state.core.camera;
        var s = state.core && state.core.scene;
        if (c && s) onFrame(s, c);
      } catch (err) { reportError(err); }
      state.rafId = global.requestAnimationFrame(frame);
    };
    state.rafId = global.requestAnimationFrame(frame);
  }

  function stopRafLoop() {
    if (state.rafId && global.cancelAnimationFrame) {
      try { global.cancelAnimationFrame(state.rafId); } catch (e) { }
    }
    state.rafId = 0;
  }

  function onFrame(sceneArg, cameraArg) {
    var now = nowMs();
    var dt = state.lastFrameAt > 0 ? (now - state.lastFrameAt) / 1000 : 0;
    state.lastFrameAt = now;
    if (!(dt > 0)) dt = 0;
    if (dt > .05) dt = .05;
    return update(dt, cameraArg, sceneArg);
  }

  function adoptScene(nextScene) {
    restoreFog(); // 旧场景若还持有快照，先还原；换图后旧对象通常已被丢弃
    if (state.root && state.root.parent) state.root.parent.remove(state.root);
    state.scene = nextScene;
    if (state.root) nextScene.add(state.root);
    state.hasAnchor = false;
    state.fogSnapshot = null;
    if (state.mode !== 'clear') applyFogFor(state.mode);
  }

  function updateInternal(dt, cameraArg, sceneArg) {
    if (!state.initialized) return false;
    dt = +dt;
    if (!isFinite(dt) || dt < 0) dt = 0;
    if (dt > .1) dt = .1;
    sceneArg = sceneArg || (state.core && state.core.scene) || state.scene;
    cameraArg = cameraArg || (state.core && state.core.camera) || state.camera;
    if (!sceneArg || !cameraArg) return false;
    if (sceneArg !== state.scene) adoptScene(sceneArg);
    if (cameraArg !== state.camera) state.camera = cameraArg;

    if (state.mode !== 'clear') {
      syncFog();
      if (state.mode === 'rain' && options.wetReflection && !state.ssrSnapshot) applySSRFor('rain');
      if (state.root && state.root.parent !== state.scene) state.scene.add(state.root);
      try {
        cameraArg.getWorldPosition(_camPos);
        if (cameraArg.matrixWorld && cameraArg.matrixWorldInverse) {
          cameraArg.matrixWorldInverse.copy(cameraArg.matrixWorld).invert();
        }
      } catch (e) {
        _camPos.set(cameraArg.position.x, cameraArg.position.y, cameraArg.position.z);
      }
      if (!state.hasAnchor) {
        _delta.set(0, 0, 0);
        state.hasAnchor = true;
      } else {
        _delta.subVectors(state.root.position, _camPos);
      }
      state.root.position.copy(_camPos);
      state.time += dt;
      updateActiveParticles(dt, _delta);
      updateParticleUniforms(cameraArg);
    }
    updateStorm(dt);
    return true;
  }

  function update(dt, cameraArg, sceneArg) {
    try {
      return updateInternal(dt, cameraArg, sceneArg);
    } catch (err) {
      reportError(err);
      return false;
    }
  }

  /* ------------------------------------------------------------------ public state */

  function setThunderOption(on) {
    options.thunder = !!on;
    if (state.initialized && state.mode === 'rain') {
      if (options.thunder) startStorm(); else endStorm();
    }
    refreshPanel();
  }

  function getWeather() {
    return state.mode;
  }

  function setWeather(id, opts) {
    try {
      var next = normalizeWeather(id);
      if (!next) {
        if (global.console && console.warn) console.warn(LOG, 'setWeather: 未知天气 "' + id + '"');
        return false;
      }
      if (!state.initialized) {
        options.weather = next;
        state.mode = next;
        init();
        return state.initialized;
      }
      var force = !!(opts && opts.force);
      if (next === state.mode && !force) { refreshPanel(); return true; }

      restoreSSR();
      restoreFog();
      if (state.mode === 'rain') endStorm();
      state.mode = next;

      if (next === 'clear') {
        configureWeatherObject('clear');
      } else {
        applyFogFor(next);
        if (next === 'rain') {
          applySSRFor('rain');
          if (options.thunder) startStorm();
        }
        configureWeatherObject(next);
      }
      if (options.persist) saveMode(next);
      refreshPanel();
      return true;
    } catch (err) {
      reportError(err);
      return false;
    }
  }

  function cycleWeather() {
    var i = MODE_IDS.indexOf(state.mode);
    return setWeather(MODE_IDS[(i + 1) % MODE_IDS.length]);
  }

  function getStats() {
    var counts = {};
    if (state.counts) {
      for (var k in state.counts) {
        if (Object.prototype.hasOwnProperty.call(state.counts, k)) counts[k] = state.counts[k];
      }
    }
    var active = (state.initialized && state.mode !== 'clear' && state.counts)
      ? (state.counts[state.mode] || 0) : 0;
    var fog = null;
    if (state.fogSnapshot && state.fogSnapshot.fog) {
      var ff = state.fogSnapshot.fog;
      fog = {
        baseline: state.fogSnapshot.created ? null
          : ((typeof state.fogSnapshot.density === 'number') ? state.fogSnapshot.density : state.fogSnapshot.far),
        current: (typeof ff.density === 'number') ? ff.density : ff.far,
        created: !!state.fogSnapshot.created
      };
    }
    var ssr = null;
    if (state.ssrSnapshot) {
      ssr = {
        base: state.ssrSnapshot.base,
        current: state.ssrSnapshot.api.intensity,
        applied: !!state.ssrSnapshot.applied
      };
    }
    return {
      version: VERSION,
      initialized: !!state.initialized,
      weather: state.mode,
      activeCount: active,
      allocatedPoints: state.maxCount || 0,
      counts: counts,
      density: state.density || 1,
      quality: state.quality,
      drawCalls: active > 0 ? 1 : 0,
      hooked: !!(state.hook && state.renderer && state.renderer.render === state.hook.wrapped),
      autoHook: !!options.autoHook,
      fog: fog,
      ssr: ssr,
      thunder: !!options.thunder,
      panelOpen: !!state.panelOpen
    };
  }

  /* ------------------------------------------------------------------ panel UI */

  var PANEL_CSS = [
    '.v21wx-overlay{position:fixed;top:0;right:0;bottom:0;left:0;z-index:9300;display:none;align-items:center;justify-content:center;padding:18px;box-sizing:border-box;background:radial-gradient(ellipse at 50% 32%,rgba(24,42,55,.58),rgba(2,6,10,.87) 72%);-webkit-backdrop-filter:blur(5px);backdrop-filter:blur(5px);color:#edf3f6;font-family:"Segoe UI","Microsoft YaHei","PingFang SC",Arial,sans-serif;line-height:1.45;}',
    '.v21wx-overlay.v21wx-open{display:flex;animation:v21wx-fade .16s ease-out both;}',
    '.v21wx-overlay *{box-sizing:border-box;}',
    '.v21wx-dialog{position:relative;width:548px;max-width:100%;max-height:calc(100vh - 24px);overflow:auto;outline:none;border:1px solid rgba(171,207,225,.24);border-radius:18px;background:linear-gradient(150deg,rgba(25,36,47,.992),rgba(10,15,22,.992));box-shadow:0 28px 90px rgba(0,0,0,.65),inset 0 1px 0 rgba(255,255,255,.065);animation:v21wx-rise .2s ease-out both;color:#edf3f6;font-family:inherit;}',
    '.v21wx-dialog::before{content:"";position:absolute;left:0;top:0;right:0;height:2px;background:linear-gradient(90deg,transparent,rgba(158,216,245,.9),transparent);pointer-events:none;}',
    '.v21wx-head{display:flex;align-items:flex-start;justify-content:space-between;padding:24px 24px 17px;}',
    '.v21wx-eye{margin:0 0 5px;color:#7fa0b4;font-size:10px;font-weight:700;letter-spacing:2.3px;line-height:1.4;text-transform:uppercase;}',
    '.v21wx-eye span{color:#4f6d80;margin-left:6px;}',
    '.v21wx-title{margin:0;color:#f2f7fa;font-size:27px;font-weight:750;letter-spacing:1px;line-height:1.25;}',
    '.v21wx-sub{margin:7px 0 0;color:#91a6b4;font-size:12px;line-height:1.55;}',
    '.v21wx-close{flex:none;width:34px;height:34px;margin:-4px -4px 0 12px;padding:0;border:1px solid rgba(171,207,225,.2);border-radius:50%;background:rgba(255,255,255,.035);color:#a9bfce;font:400 21px/30px Arial,sans-serif;text-align:center;cursor:pointer;transition:background .15s,color .15s,border-color .15s;-webkit-appearance:none;appearance:none;}',
    '.v21wx-close:hover{background:rgba(255,255,255,.1);border-color:rgba(185,222,241,.42);color:#fff;}',
    '.v21wx-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));grid-gap:10px;gap:10px;padding:0 24px;}',
    '.v21wx-card{position:relative;display:flex;align-items:flex-start;width:100%;min-height:95px;margin:0;padding:14px 28px 13px 13px;border:1px solid rgba(166,198,216,.15);border-radius:13px;background:rgba(255,255,255,.028);color:#e9f1f5;font:inherit;text-align:left;cursor:pointer;transition:transform .15s ease,border-color .15s ease,background .15s ease,box-shadow .15s ease;-webkit-tap-highlight-color:transparent;-webkit-appearance:none;appearance:none;}',
    '.v21wx-card:hover{border-color:rgba(177,215,235,.38);background:rgba(255,255,255,.06);transform:translateY(-1px);}',
    '.v21wx-card:active{transform:translateY(0) scale(.988);}',
    '.v21wx-card:focus-visible{outline:2px solid #9bd7f4;outline-offset:2px;}',
    '.v21wx-card.v21wx-active{border-color:rgba(177,224,247,.62);background:linear-gradient(135deg,rgba(108,181,222,.2),rgba(35,61,80,.16));box-shadow:inset 0 1px 0 rgba(255,255,255,.07),0 10px 28px rgba(0,0,0,.2);}',
    '.v21wx-ico{flex:none;display:flex;align-items:center;justify-content:center;width:36px;height:36px;margin-right:10px;border-radius:10px;background:rgba(255,255,255,.045);color:#b9d3df;transition:background .15s,color .15s;}',
    '.v21wx-ico svg{display:block;width:25px;height:25px;overflow:visible;}',
    '.v21wx-card[data-weather="clear"] .v21wx-ico{color:#ffd477;}',
    '.v21wx-card[data-weather="rain"] .v21wx-ico{color:#86c9f4;}',
    '.v21wx-card[data-weather="snow"] .v21wx-ico{color:#d9f3ff;}',
    '.v21wx-card[data-weather="fog"] .v21wx-ico{color:#bdcfd0;}',
    '.v21wx-card.v21wx-active .v21wx-ico{background:rgba(144,204,235,.17);box-shadow:inset 0 0 0 1px rgba(159,214,242,.2);}',
    '.v21wx-txt{display:block;min-width:0;flex:1;}',
    '.v21wx-name{display:block;font-size:16px;font-weight:700;letter-spacing:.6px;line-height:1.35;color:#f1f7fa;}',
    '.v21wx-en{display:block;margin-top:1px;color:#7892a3;font-size:9px;font-weight:700;letter-spacing:1.7px;line-height:1.4;}',
    '.v21wx-desc{display:block;margin-top:5px;color:#94a9b8;font-size:11px;line-height:1.5;}',
    '.v21wx-check{position:absolute;right:11px;top:11px;display:flex;align-items:center;justify-content:center;width:17px;height:17px;border:1px solid rgba(166,200,218,.27);border-radius:50%;color:transparent;font:800 10px/1 Arial,sans-serif;transition:background .15s,border-color .15s,color .15s;}',
    '.v21wx-card.v21wx-active .v21wx-check{border-color:#a9dcf4;background:#a9dcf4;color:#0c1720;}',
    '.v21wx-note{display:flex;flex-wrap:wrap;align-items:center;grid-gap:7px;gap:7px;padding:13px 24px 0;color:#7f97a7;font-size:11px;line-height:1.6;}',
    '.v21wx-note b{font-weight:600;color:#9eb7c7;}',
    '.v21wx-sep{color:#415767;}',
    '.v21wx-note kbd,.v21wx-foot kbd{display:inline-block;padding:1px 7px;border:1px solid rgba(168,206,226,.26);border-bottom-color:rgba(168,206,226,.4);border-radius:5px;background:rgba(255,255,255,.05);color:#c1deed;font:600 10px/1.6 Consolas,"Courier New",monospace;vertical-align:middle;}',
    '.v21wx-foot{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;grid-gap:10px;gap:10px;margin-top:16px;padding:13px 24px 16px;border-top:1px solid rgba(255,255,255,.075);}',
    '.v21wx-status{display:flex;align-items:flex-start;flex:1 1 270px;min-width:0;color:#c3d5df;font-size:11.5px;line-height:1.55;}',
    '.v21wx-dot{flex:none;width:6px;height:6px;margin:6px 7px 0 0;border-radius:50%;background:#8cd8bf;box-shadow:0 0 8px rgba(140,216,191,.6);}',
    '.v21wx-thunder{flex:none;min-width:84px;margin:0;padding:6px 12px;border:1px solid rgba(166,200,218,.22);border-radius:8px;background:rgba(255,255,255,.025);color:#93a9b8;font:inherit;font-size:11px;line-height:1.5;white-space:nowrap;cursor:pointer;transition:background .15s,color .15s,border-color .15s;-webkit-appearance:none;appearance:none;}',
    '.v21wx-thunder:hover{background:rgba(255,255,255,.07);color:#eaf5fb;}',
    '.v21wx-thunder.v21wx-on{border-color:rgba(131,194,229,.42);background:rgba(79,147,184,.13);color:#d3edfb;}',
    '.v21wx-thunder:focus-visible,.v21wx-close:focus-visible{outline:2px solid #9bd7f4;outline-offset:2px;}',
    '@keyframes v21wx-fade{from{opacity:0}to{opacity:1}}',
    '@keyframes v21wx-rise{from{opacity:0;transform:translateY(8px) scale(.99)}to{opacity:1;transform:translateY(0) scale(1)}}',
    '@media (max-width:520px){.v21wx-overlay{padding:10px}.v21wx-head{padding:20px 17px 13px}.v21wx-title{font-size:23px}.v21wx-sub{font-size:11px}.v21wx-grid{padding:0 17px;grid-gap:8px;gap:8px}.v21wx-card{min-height:89px;padding:11px 24px 11px 10px}.v21wx-ico{width:30px;height:30px;margin-right:8px;border-radius:8px}.v21wx-ico svg{width:22px;height:22px}.v21wx-name{font-size:15px}.v21wx-desc{font-size:10.5px}.v21wx-note{padding:11px 17px 0;font-size:10.5px}.v21wx-foot{padding:12px 17px 14px;margin-top:13px}.v21wx-status{font-size:11px}.v21wx-check{right:8px;top:8px;width:15px;height:15px;font-size:9px}}',
    '@media (max-width:365px){.v21wx-grid{grid-template-columns:1fr}}',
    '@media (prefers-reduced-motion:reduce){.v21wx-overlay.v21wx-open,.v21wx-dialog{animation:none}}'
  ].join('\n');

  var ICONS = {
    clear: '<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="16" cy="16" r="5.2"/><path d="M16 4.2v3M16 24.8v3M4.2 16h3M24.8 16h3M7.7 7.7l2.1 2.1M22.2 22.2l2.1 2.1M24.3 7.7l-2.1 2.1M9.8 22.2l-2.1 2.1"/></svg>',
    rain: '<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.2 18.8h13.6a4.6 4.6 0 0 0 .6-9.16A7.7 7.7 0 0 0 8.4 11.1a3.9 3.9 0 0 0 .8 7.7Z"/><path d="M11 22.2l-1.6 4.7M17 22.2l-1.6 5M23 22.2l-1.6 4.7"/></svg>',
    snow: '<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M16 4v24M5.6 10l20.8 12M26.4 10L5.6 22"/><path d="M12.6 6.5L16 9.5l3.4-3M12.6 25.5l3.4-3 3.4 3M6.8 14.6l3.8-.8-.5-3.9M25.2 17.4l-3.8.8.5 3.9M25.2 14.6l-3.8-.8.5-3.9M6.8 17.4l3.8.8-.5 3.9"/></svg>',
    fog: '<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><path d="M5 11.5h15.5c2.7 0 4.8-1.7 4.8-3.8M9 17.2h17M5.5 22.8h16.8c2 0 3.5 1.1 3.5 2.6M22 11.5h4.5M5 17.2h1"/></svg>'
  };

  function ensureStyle() {
    if (state.styleEl && state.styleEl.parentNode) return;
    if (typeof document === 'undefined') return;
    var el = document.createElement('style');
    el.id = 'v21wx-style';
    el.textContent = PANEL_CSS;
    (document.head || document.documentElement).appendChild(el);
    state.styleEl = el;
  }

  function panelHtml() {
    var cards = '';
    for (var i = 0; i < MODE_IDS.length; i++) {
      var id = MODE_IDS[i], d = LABELS[id];
      cards +=
        '<button type="button" class="v21wx-card" data-weather="' + id + '" aria-pressed="false" title="' + escapeHtml(d.desc) + '">' +
        '<span class="v21wx-ico">' + ICONS[id] + '</span>' +
        '<span class="v21wx-txt">' +
        '<span class="v21wx-name">' + escapeHtml(d.zh) + '</span>' +
        '<span class="v21wx-en">' + escapeHtml(d.en) + '</span>' +
        '<span class="v21wx-desc">' + escapeHtml(d.desc) + '</span>' +
        '</span><i class="v21wx-check" aria-hidden="true">✓</i></button>';
    }
    return (
      '<div class="v21wx-dialog" id="v21wx-dialog" role="dialog" aria-modal="true" aria-labelledby="v21wx-title" tabindex="-1">' +
      '<div class="v21wx-head">' +
      '<div><div class="v21wx-eye">WEATHER CONTROL <span>// V2.1</span></div>' +
      '<h2 class="v21wx-title" id="v21wx-title">天气模式</h2>' +
      '<div class="v21wx-sub">纯视觉覆盖，不修改战斗数值与地图逻辑。</div></div>' +
      '<button type="button" class="v21wx-close" aria-label="关闭天气面板" title="关闭天气面板">×</button>' +
      '</div>' +
      '<div class="v21wx-grid">' + cards + '</div>' +
      '<div class="v21wx-note"><b>晴天</b>会还原地图原本的雾与天气；雨/雪/雾是显式覆盖。<span class="v21wx-sep">·</span><span id="v21wx-hotkey-hint"></span></div>' +
      '<div class="v21wx-foot"><div class="v21wx-status"><i class="v21wx-dot"></i><span id="v21wx-status">当前：晴天</span></div>' +
      '<button type="button" class="v21wx-thunder" id="v21wx-thunder" title="雨天的闪电与程序化雷声">雷声：开</button></div>' +
      '</div>'
    );
  }

  function ensurePanel() {
    if (state.panelEl && state.panelEl.parentNode) return;
    if (typeof document === 'undefined') return;
    ensureStyle();
    var host = document.body || document.documentElement;
    if (!host) return;
    var overlay = document.createElement('div');
    overlay.id = 'v21wx-overlay';
    overlay.className = 'v21wx-overlay';
    overlay.setAttribute('aria-hidden', 'true');
    overlay.innerHTML = panelHtml();
    host.appendChild(overlay);
    state.panelEl = overlay;
    state.dialogEl = overlay.querySelector('#v21wx-dialog');
    state.statusEl = overlay.querySelector('#v21wx-status');
    state.thunderBtn = overlay.querySelector('#v21wx-thunder');
    state.hotkeyHintEl = overlay.querySelector('#v21wx-hotkey-hint');

    overlay.addEventListener('click', function (e) {
      if (e.target === overlay) closePanel();
    });
    var closeBtn = overlay.querySelector('.v21wx-close');
    if (closeBtn) closeBtn.addEventListener('click', function () { closePanel(); });
    var grid = overlay.querySelector('.v21wx-grid');
    if (grid) grid.addEventListener('click', function (e) {
      var el = e.target;
      while (el && el !== grid) {
        if (el.getAttribute && el.getAttribute('data-weather')) {
          setWeather(el.getAttribute('data-weather'));
          return;
        }
        el = el.parentNode;
      }
    });
    if (state.thunderBtn) state.thunderBtn.addEventListener('click', function () {
      setThunderOption(!options.thunder);
    });
    // 面板在捕捉阶段之后阻止事件继续冒泡到游戏监听器；按钮默认行为不受影响。
    var stop = function (e) { e.stopPropagation(); };
    var types = ['pointerdown', 'pointerup', 'pointermove', 'mousedown', 'mouseup', 'click',
      'wheel', 'contextmenu', 'touchstart', 'touchmove', 'touchend', 'keydown', 'keyup', 'keypress'];
    for (var i = 0; i < types.length; i++) overlay.addEventListener(types[i], stop, false);
    refreshPanel();
  }

  function refreshPanel() {
    if (!state.panelEl) return;
    var cards = state.panelEl.querySelectorAll('[data-weather]');
    for (var i = 0; i < cards.length; i++) {
      var on = cards[i].getAttribute('data-weather') === state.mode;
      cards[i].classList.toggle('v21wx-active', on);
      cards[i].setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    if (state.statusEl) {
      var mode = state.mode, label = LABELS[mode] ? LABELS[mode].zh : mode;
      var txt = '当前：' + label;
      if (mode === 'clear') {
        txt += ' · 无额外覆盖（保留地图原有天气）';
      } else {
        var n = (state.counts && state.counts[mode]) || 0;
        txt += ' · ' + n + ' 粒子 / 1 次绘制';
        if (mode === 'rain' && state.ssrSnapshot && state.ssrSnapshot.applied) txt += ' · SSR 湿反射已增强';
        if (mode === 'rain' && options.thunder) txt += ' · 雷声开';
        if (mode === 'fog' && state.fogSnapshot) txt += ' · 雾密度已提高';
      }
      state.statusEl.textContent = txt;
    }
    if (state.thunderBtn) {
      state.thunderBtn.textContent = '雷声：' + (options.thunder ? '开' : '关');
      state.thunderBtn.classList.toggle('v21wx-on', !!options.thunder);
      state.thunderBtn.setAttribute('aria-pressed', options.thunder ? 'true' : 'false');
    }
    if (state.hotkeyHintEl) {
      state.hotkeyHintEl.innerHTML = options.hotkey
        ? '<kbd>' + escapeHtml(String(options.hotkey)) + '</kbd> 开关面板 <span class="v21wx-sep">·</span> Esc 关闭'
        : '窗口控制台调用 <b>__V21_WEATHER.openPanel()</b> <span class="v21wx-sep">·</span> Esc 关闭';
    }
  }

  function openPanel() {
    try {
      if (typeof document === 'undefined') return false;
      ensurePanel();
      if (!state.panelEl) return false;
      refreshPanel();
      if (!state.panelOpen) {
        state.panelOpen = true;
        state.panelEl.classList.add('v21wx-open');
        state.panelEl.setAttribute('aria-hidden', 'false');
        try {
          if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock();
        } catch (e) { }
        try {
          if (state.dialogEl) state.dialogEl.focus({ preventScroll: true });
        } catch (e) {
          try { if (state.dialogEl) state.dialogEl.focus(); } catch (e2) { }
        }
      }
      return true;
    } catch (err) { reportError(err); return false; }
  }

  function closePanel() {
    try {
      if (!state.panelEl || !state.panelOpen) return true;
      state.panelOpen = false;
      state.panelEl.classList.remove('v21wx-open');
      state.panelEl.setAttribute('aria-hidden', 'true');
      try {
        var ae = document.activeElement;
        if (ae && state.panelEl.contains(ae) && ae.blur) ae.blur();
      } catch (e) { }
      return true;
    } catch (err) { reportError(err); return false; }
  }

  function togglePanel() {
    return state.panelOpen ? closePanel() : openPanel();
  }

  function isTypingTarget(t) {
    if (!t) return false;
    var tag = (t.tagName || '').toUpperCase();
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t.isContentEditable === true;
  }

  function onGlobalKey(e) {
    var code = e.code || '';
    if (isTypingTarget(e.target)) return;
    onUserActivation();
    if (state.panelOpen) {
      if (code === 'Escape' || e.key === 'Escape') {
        closePanel();
        if (e.preventDefault) e.preventDefault();
        if (e.stopPropagation) e.stopPropagation();
        return;
      }
      if (options.hotkey && code === options.hotkey && !e.repeat) {
        closePanel();
        if (e.preventDefault) e.preventDefault();
        if (e.stopPropagation) e.stopPropagation();
      }
    } else if (options.hotkey && code === options.hotkey && !e.repeat) {
      openPanel();
      if (e.preventDefault) e.preventDefault();
      if (e.stopPropagation) e.stopPropagation();
    }
  }

  function onUserActivation() {
    state.storm.audioUnlocked = true;
    var ctx = state.storm.audioCtx;
    if (ctx && ctx.state === 'suspended') {
      try {
        var p = ctx.resume();
        if (p && p.catch) p.catch(function () { });
      } catch (e) { }
    }
  }

  function attachInputListeners() {
    if (!state.keyHandler) state.keyHandler = onGlobalKey;
    if (!state.unlockHandler) state.unlockHandler = onUserActivation;
    if (global.addEventListener) {
      global.addEventListener('keydown', state.keyHandler, true);
      global.addEventListener('pointerdown', state.unlockHandler, true);
    }
  }

  function detachInputListeners() {
    if (global.removeEventListener) {
      if (state.keyHandler) global.removeEventListener('keydown', state.keyHandler, true);
      if (state.unlockHandler) global.removeEventListener('pointerdown', state.unlockHandler, true);
    }
    state.keyHandler = null;
    state.unlockHandler = null;
  }

  /* ------------------------------------------------------------------ lifecycle */

  function init(opts) {
    if (opts && typeof opts === 'object') {
      if (opts.core) options.core = opts.core;
      if (typeof opts.autoHook === 'boolean') options.autoHook = opts.autoHook;
      if (typeof opts.thunder === 'boolean') options.thunder = opts.thunder;
      if (typeof opts.wetReflection === 'boolean') options.wetReflection = opts.wetReflection;
      if (typeof opts.persist === 'boolean') options.persist = opts.persist;
      if (typeof opts.density === 'number' && isFinite(opts.density)) {
        options.density = clamp(opts.density, .25, 1);
      }
      if (opts.lightningInterval) options.lightningInterval = opts.lightningInterval;
      if (Object.prototype.hasOwnProperty.call(opts, 'hotkey')) {
        options.hotkey = opts.hotkey ? String(opts.hotkey) : null;
      }
      if (Object.prototype.hasOwnProperty.call(opts, 'weather') && opts.weather != null) {
        var want = normalizeWeather(String(opts.weather));
        if (want) options.weather = want;
        else if (global.console && console.warn) console.warn(LOG, 'init: 未知天气 "' + opts.weather + '"');
      }
    }
    if (state.initialized) {
      if (opts && Object.prototype.hasOwnProperty.call(opts, 'weather') && opts.weather != null) {
        return setWeather(opts.weather);
      }
      return true;
    }
    if (!tryBindCore()) {
      scheduleRetry();
      return false;
    }
    try {
      return bootWithCore();
    } catch (err) {
      state.initialized = false;
      try {
        if (global.console && console.error) console.error(LOG, 'init 失败', err);
      } catch (e) { }
      return false;
    }
  }

  function dispose() {
    try {
      clearRetry();
      stopRafLoop();
      if (state.hook && state.hook.renderer && state.hook.renderer.render === state.hook.wrapped) {
        try { state.hook.renderer.render = state.hook.original; } catch (e) { }
      }
      state.hook = null;
      endStorm();
      restoreSSR();
      restoreFog();
      detachInputListeners();
      if (state.root && state.root.parent) state.root.parent.remove(state.root);
      if (state.geometry) {
        try { state.geometry.dispose(); } catch (e) { }
      }
      if (state.materials) {
        for (var k in state.materials) {
          if (Object.prototype.hasOwnProperty.call(state.materials, k) && state.materials[k]) {
            try { state.materials[k].dispose(); } catch (e) { }
          }
        }
      }
      if (state.panelEl && state.panelEl.parentNode) state.panelEl.parentNode.removeChild(state.panelEl);
      if (state.styleEl && state.styleEl.parentNode) state.styleEl.parentNode.removeChild(state.styleEl);
      state.panelEl = null; state.dialogEl = null; state.statusEl = null;
      state.thunderBtn = null; state.hotkeyHintEl = null; state.styleEl = null;
      state.panelOpen = false;
      state.root = null; state.points = null; state.geometry = null;
      state.posAttr = null; state.sizeAttr = null; state.seedAttr = null;
      state.positions = null; state.sizes = null; state.seeds = null; state.data = null;
      state.materials = null; state.counts = null; state.maxCount = 0; state.activeCount = 0;
      state.maxPointSize = 0;
      state.initialized = false; state.hasAnchor = false; state.lastFrameAt = 0;
      state.fogSnapshot = null; state.ssrSnapshot = null;
      state.mode = 'clear';
      state.core = null; state.THREE = null; state.renderer = null; state.scene = null; state.camera = null;
      state.storm.audioUnlocked = false;
    } catch (err) { reportError(err); }
  }

  /* ------------------------------------------------------------------ export */

  var api = {
    version: VERSION,
    modes: MODE_IDS.slice(),
    init: init,
    setWeather: setWeather,
    getWeather: getWeather,
    openPanel: openPanel,
    closePanel: closePanel,
    togglePanel: togglePanel,
    cycleWeather: cycleWeather,
    update: update,
    getStats: getStats,
    dispose: dispose
  };
  global.__V21_WEATHER = api;

})(typeof window !== 'undefined' ? window : this);
