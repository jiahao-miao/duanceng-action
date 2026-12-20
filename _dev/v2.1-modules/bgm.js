/*!
 * bgm.js — 《断层行动》v2.1 背景音乐（BGM）模块
 * ---------------------------------------------------------------------------
 * 独立 IIFE，零外部音频文件：所有声音都用 WebAudio 节点实时程序化合成。
 * 不改 index.html / expansion.js，不调用 GAME.sfx / GAME.tone，不依赖 Three.js。
 *
 * 一、两首曲子
 *   lobby  《雾港静默》  D 小调，76 BPM，16 小节（约 50.5 秒）循环
 *          和声：Dm9 – Bbmaj9 – Fmaj9 – Cadd9 – Dm9 – Bbmaj9 – Gm9 – A7sus4
 *          双层失谐锯齿 pad（低通缓慢开合）+ FM 钟琴琶音 + 正弦/三角 sub bass
 *          + 轻 heartbeat kick、8 分 shaker、带通噪声空气扫频；长混响。
 *   combat 《断层突入》  D 小调（弗里吉亚 bII 色彩），128 BPM，16 小节（30 秒）循环
 *          和声：Dm → Bb → Gm7 → Eb（每和弦 4 小节）
 *          四段能量曲线：A(1-4) 四踩底鼓 + 8 分贝斯 → B(5-8) 16 分贝斯/琶音、开镲推进
 *          → C(9-12) 半速 break + downlifter，再逐小节重建 → D(13-16) 峰值：16 分
 *          琶音/贝斯、附点八分 delay、和弦 stab、riser + 军鼓滚奏。
 *          合成器鼓组：扫频 kick、带体声的噪声 snare、闭/开/重音 hi-hat、crash、
 *          sub-drop、噪声 riser；sidechain 式 ducking。
 *
 * 二、对外 API（window.__V21_BGM）
 *   init()                       幂等。读取 localStorage 设置；挂用户手势解锁；
 *                                自动 GAME.on('matchStart'/'matchEnd') 切歌（GAME 晚到会重试）。
 *   setScene('lobby'|'combat')   交叉淡化切歌（也接受 menu/home/battle/match 别名），返回 boolean。
 *   setVolume(n)                 0..100，写 localStorage 并平滑应用；返回实际音量。
 *   toggle() / setOn(bool) / isOn()   BGM 静音开关（独立于游戏 #mute 音效），持久化；
 *                                toggle() 返回切换后的 isOn() 布尔值。
 *   getVolume() / getScene() / debug()   只读辅助（debug 供验收/排查）。
 *   在 init() 之前调用任一方法也安全（记录设置 / 按需创建 ctx），不会抛异常。
 *
 * 三、集成方法（任选其一）
 *   A. 独立 <script>（推荐）
 *        <script src="_dev/v2.1-modules/bgm.js">< /script>   ← 注释里故意留空格：
 *        <script>window.__V21_BGM.init();< /script>           单文件内联时不会提前闭合 script 标签
 *      init() 自己会挂 matchStart / matchEnd，不需要再手动 setScene。
 *   B. 单文件内联：把本文件内容原样放进 <script>（GAME 已存在或更晚出现都可以；
 *      模块会每 250ms 重试挂钩，约 40 秒后放弃，之后仍可用 setScene 手动控场）。
 *   C. 手动控场：setScene('combat') / setScene('lobby')。同场景重复调用不会重播曲子，
 *      所以和 init() 的自动挂钩同时存在也安全。
 *
 *   设置面板接线（expansion.js 的 renderSettings 里自行加行，本模块不改它）：
 *      // 开关：<div class="exp-switch" data-bgm="on">（初始 class 由 isOn() 决定）
 *      if (window.__V21_BGM.isOn() !== want) window.__V21_BGM.toggle();
 *      // 滑块：<input type="range" min="0" max="100" step="5" data-bgm="vol">
 *      window.__V21_BGM.setVolume(+slider.value);
 *      // 渲染时回显：isOn() / getVolume()
 *   模块自己持久化这两个值，不必镜像进 meta.settings；如要镜像，以本模块的返回值为准。
 *   localStorage key: 'fdc-v21-bgm-v1' → {"v":1,"on":true,"volume":60}
 *
 * 四、依赖与 AudioContext 获取方式
 *   - 浏览器内置：window.AudioContext || window.webkitAudioContext。首次用户手势
 *     （pointerdown / touchstart / mousedown / keydown）时才 new；若此时 state 已是
 *     running 就直接起播，否则 ctx.resume()，并在 statechange 后再启动调度。
 *     模块使用自己独立的 AudioContext，不复用也不依赖游戏 AudioSystem 的 ctx。
 *     环境无 WebAudio 时静默降级（debug().supported === false），不影响游戏。
 *   - 可选：window.GAME.on('matchStart'|'matchEnd') 与 GAME.state；没有 GAME 也能用。
 *   - 可选：window.localStorage（被禁时退化为仅本次会话有效）。
 *   - 可选：document.hidden / visibilitychange（切后台挂起，回前台恢复）。
 *   - 不依赖网络、AudioWorklet、外部采样或任何音频文件。
 *
 * 五、性能注意
 *   - 无 requestAnimationFrame、无每帧逻辑。lookahead scheduler：每 30ms 由 setInterval
 *     调一次 tick()，把未来 0.16s 内的 16 分网格（单次最多 64 步）一次性排给 WebAudio
 *     音频线程；每步只为真正发声的格子创建当次 note 所需的节点，play() 结束时 stop()。
 *   - 常驻节点只建一次：master、压缩器、convolver、两条场景总线、滤波/延迟/duck、
 *     2.5 秒噪声缓冲、2.4 秒混响脉冲。pad 等长音符按和弦创建，不是每帧。
 *   - 定时器只在「已解锁 + 开 + 前台 + ctx.running」时存活；静音 / 切后台 / 页面隐藏
 *     会 clearInterval 并停止排新节点。恢复时从新场景 step 0 重新对齐。
 *   - 定时器被系统卡顿拖慢时，会按 stepDur 跳过已错过的时间并重新对齐节拍网格，
 *     不会补发一堆积压音符（不爆音、不雪崩）。
 *   - 实测节点创建速率（OfflineAudioContext 计数）：lobby ≈ 14.7 个/秒（整循环 755 个），
 *     combat ≈ 61.7 个/秒（整循环 1905 个，峰值段约 80–90 个/秒）；全部是短命节点。
 *   - 调度异常被 try/catch 隔离且只 warn 一次，不影响游戏主循环。
 *
 * 六、边界
 *   - 只写 window.__V21_BGM；不改 GAME、不碰 expansion 的 meta / DOM。
 *   - 与 #mute（游戏音效开关）相互独立。若想「总静音」联动，可在 #mute 点击处理里
 *     额外调用 __V21_BGM.setOn(!muted)（由集成方决定）。
 * ---------------------------------------------------------------------------
 */
(function (root) {
  'use strict';

  if (!root) return;
  // 防止脚本被重复加载（会生成两套 AudioContext / 定时器）
  if (root.__V21_BGM && root.__V21_BGM.__v21Bgm) return;

  var VERSION = '2.1.0';
  var STORE_KEY = 'fdc-v21-bgm-v1';
  var LOOKAHEAD = 0.16;       // 秒：提前排程窗口（吸收 30ms 定时器抖动 / 短暂掉帧）
  var TICK_MS = 30;           // 毫秒：scheduler 唤醒间隔
  var MAX_STEPS_PER_TICK = 64; // 安全阀，防止异常情况下死循环
  var LOBBY_BPM = 76;
  var LOBBY_BARS = 16;
  var COMBAT_BPM = 128;
  var COMBAT_BARS = 16;
  var SCENE_ALIAS = {
    lobby: 'lobby', menu: 'lobby', home: 'lobby',
    combat: 'combat', battle: 'combat', match: 'combat'
  };

  /* ======================================================================
   * 0. 基础工具 & 状态
   * ==================================================================== */

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  function noop() {}

  function warnOnce(tag, msg, err) {
    state.lastError = msg + (err && err.message ? ' :: ' + err.message : '');
    if (state.warned[tag]) return;
    state.warned[tag] = true;
    try { if (root.console && root.console.warn) root.console.warn('[V21-BGM] ' + msg, err || ''); } catch (e) {}
  }

  // 非错误的提示（例如调度器迟滞后跳步）：只打一次日志，不污染 debug().lastError
  function noteOnce(tag, msg) {
    if (state.warned[tag]) return;
    state.warned[tag] = true;
    try { if (root.console && root.console.warn) root.console.warn('[V21-BGM] ' + msg); } catch (e) {}
  }

  var state = {
    inited: false,
    supported: !!(root.AudioContext || root.webkitAudioContext),
    ctx: null,
    master: null,
    comp: null,
    reverb: null,
    wetReturn: null,
    noiseBuffer: null,
    scenes: null,             // { lobby: scene, combat: scene }
    scene: 'lobby',
    sceneExplicit: false,     // 外部调用过 setScene 后，init 不再用 GAME.state 覆盖
    on: true,
    volume: 60,
    unlocked: false,          // 是否已收到过用户手势（用于尝试 resume）
    hidden: false,
    timer: 0,
    stepsScheduled: 0,
    ticks: 0,
    errors: 0,
    lastError: '',
    warned: {},
    gameBound: false,
    gameTries: 0,
    gameTimer: 0
  };

  /* ======================================================================
   * 1. 设置持久化 & 主音量
   * ==================================================================== */

  function loadPrefs() {
    try {
      var ls = root.localStorage;
      if (!ls) return;
      var raw = ls.getItem(STORE_KEY);
      if (!raw) return;
      var o = JSON.parse(raw);
      if (!o || typeof o !== 'object') return;
      if (typeof o.volume === 'number' && isFinite(o.volume)) state.volume = Math.round(clamp(o.volume, 0, 100));
      if (typeof o.on === 'boolean') state.on = o.on;
    } catch (e) {}
  }

  function savePrefs() {
    try {
      var ls = root.localStorage;
      if (!ls) return;
      ls.setItem(STORE_KEY, JSON.stringify({ v: 1, on: !!state.on, volume: state.volume }));
    } catch (e) {}
  }

  // 感知线性：滑块 60 → 约 0.22（默认，偏背景），100 → 0.50（留足峰值余量不削波）
  function gainForVolume(v) {
    return Math.pow(clamp(v, 0, 100) / 100, 1.6) * 0.5;
  }

  // 对 AudioParam 做平滑淡变：优先 cancelAndHoldAtTime（精确保留当前值），老浏览器降级。
  function fadeParam(param, target, when, dur) {
    if (!param) return;
    try {
      if (typeof param.cancelAndHoldAtTime === 'function') {
        param.cancelAndHoldAtTime(when);
      } else {
        param.cancelScheduledValues(when);
        param.setValueAtTime(param.value, when);
      }
      if (dur <= 0.001) param.setValueAtTime(target, when);
      else param.linearRampToValueAtTime(target, when + dur);
    } catch (e) {
      try { param.value = target; } catch (e2) {}
    }
  }

  function applyMaster(dur) {
    if (!state.ctx || !state.master) return;
    var target = state.on ? gainForVolume(state.volume) : 0;
    fadeParam(state.master.gain, target, state.ctx.currentTime, dur === undefined ? 0.08 : dur);
  }

  /* ======================================================================
   * 2. 缓冲生成（只做一次）
   * ==================================================================== */

  function makeNoise(ctx, seconds) {
    var rate = ctx.sampleRate || 44100;
    var len = Math.max(1, Math.floor(rate * seconds));
    var buf = ctx.createBuffer(1, len, rate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  // 合成混响脉冲响应：低通白噪声 × 幂衰减包络（2 声道各有差异 → 有宽度）
  function makeImpulse(ctx, seconds, decay) {
    var rate = ctx.sampleRate || 44100;
    var len = Math.max(1, Math.floor(rate * seconds));
    var buf = ctx.createBuffer(2, len, rate);
    var attack = Math.max(1, Math.floor(rate * 0.008));
    var envStep = Math.exp(-decay * 1.55 / len);       // 指数衰减的乘子（避免逐样本 Math.pow）
    for (var c = 0; c < 2; c++) {
      var d = buf.getChannelData(c);
      var lp = 0;
      var env = 1;
      for (var i = 0; i < len; i++) {
        var x = Math.random() * 2 - 1;
        lp += (x - lp) * 0.42;                         // 轻微变暗，避免混响太刺
        d[i] = lp * env * (i < attack ? i / attack : 1); // 8ms 起音，消除爆点
        env *= envStep;
      }
    }
    return buf;
  }

  /* ======================================================================
   * 3. LOBBY —— 《雾港静默》 76 BPM · D 小调 · 16 小节
   * ==================================================================== */

  // midi: 38=D2 34=Bb1 41=F2 36=C2 31=G1 33=A1
  var LOBBY_CHORDS = [
    { bass: 38, pad: [50, 53, 57, 60, 64],       arp: [62, 65, 69, 72, 76, 72] },   // Dm9    D F A C E
    { bass: 34, pad: [46, 50, 53, 57, 60],       arp: [65, 69, 72, 74, 77, 74] },   // Bbmaj9 Bb D F A C
    { bass: 41, pad: [41, 52, 57, 60, 64, 67],   arp: [64, 67, 69, 72, 76, 72] },   // Fmaj9  F A C E G
    { bass: 36, pad: [43, 52, 55, 60, 62],       arp: [62, 64, 67, 72, 74, 72] },   // Cadd9  C E G D
    { bass: 38, pad: [50, 53, 57, 60, 64],       arp: [62, 65, 69, 72, 76, 72] },   // Dm9
    { bass: 34, pad: [46, 50, 53, 57, 60],       arp: [65, 69, 72, 74, 77, 74] },   // Bbmaj9
    { bass: 31, pad: [43, 50, 53, 58, 62, 69],   arp: [62, 65, 67, 69, 74, 69] },   // Gm9
    { bass: 33, pad: [45, 52, 55, 62, 64],       arp: [57, 62, 64, 67, 69, 74] }    // A7sus4
  ];

  // 8 分音符网格上、每 2 小节（16 个八分）里的击点位置 → 6 音小动机
  var LOBBY_HITS_A = [0, 2, 5, 8, 10, 13];
  var LOBBY_HITS_B = [0, 3, 6, 8, 11, 14];

  function createLobbyPlayer(ctx, sc) {
    var noise = state.noiseBuffer;
    var barDur = sc.stepDur * 16;

    // —— 常驻低通（sub bass 音色）, 常驻 shaker 高通 ——
    var bassLP = ctx.createBiquadFilter();
    bassLP.type = 'lowpass';
    bassLP.frequency.value = 260;
    bassLP.Q.value = 0.5;
    bassLP.connect(sc.gain);

    var shakerHP = ctx.createBiquadFilter();
    shakerHP.type = 'highpass';
    shakerHP.frequency.value = 5600;
    shakerHP.Q.value = 0.5;
    var shakerOut = ctx.createGain();
    shakerOut.gain.value = 1.1;
    shakerHP.connect(shakerOut);
    shakerOut.connect(sc.gain);

    // —— 暖 pad：每个和弦 1 个低通 + 1 个包络；每个音 2 个失谐锯齿，缓慢起落 ——
    function pad(t, notes, dur, level) {
      var lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.Q.value = 0.7;
      lp.frequency.setValueAtTime(430, t);
      lp.frequency.linearRampToValueAtTime(1150, t + Math.min(2.2, dur * 0.35));
      lp.frequency.linearRampToValueAtTime(700, t + dur);
      var amp = ctx.createGain();
      lp.connect(amp);
      amp.connect(sc.gain);
      amp.gain.setValueAtTime(0.0001, t);
      amp.gain.linearRampToValueAtTime(0.225 * level, t + 1.15);
      // 保持满电平到下一和弦进来（dur 正好是 2 小节），再缓慢释放 2s：
      // 新旧 pad 的起音/释音相互交叠，不会在和弦交界处掉出一个「音量坑」。
      amp.gain.setValueAtTime(0.225 * level, t + dur);
      amp.gain.exponentialRampToValueAtTime(0.0001, t + dur + 2.0);
      var end = t + dur + 2.1;
      // 两个失谐层分置左右（±0.55），让 pad 有宽度；老浏览器无 StereoPanner 则居中
      var panL = null, panR = null;
      if (typeof ctx.createStereoPanner === 'function') {
        try {
          panL = ctx.createStereoPanner(); panL.pan.value = -0.55; panL.connect(lp);
          panR = ctx.createStereoPanner(); panR.pan.value = 0.55; panR.connect(lp);
        } catch (eP) { panL = null; panR = null; }
      }
      for (var i = 0; i < notes.length; i++) {
        for (var k = -1; k <= 1; k += 2) {
          var o = ctx.createOscillator();
          o.type = 'sawtooth';
          o.frequency.value = mtof(notes[i]);
          o.detune.value = k * 7;
          if (panL && panR) o.connect(k < 0 ? panL : panR);
          else o.connect(lp);
          o.start(t);
          o.stop(end);
        }
      }
    }

    // —— sub bass：正弦基频 + 2× 三角泛音（手机小喇叭也能听到一点）——
    function bass(t, midi, dur, level) {
      var f = mtof(midi);
      var g = ctx.createGain();
      g.connect(bassLP);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.15 * level, t + 0.16);
      g.gain.setValueAtTime(0.15 * level, t + dur * 0.68);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      var o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f;
      o.connect(g);
      o.start(t);
      o.stop(t + dur + 0.03);
      var o2 = ctx.createOscillator();
      o2.type = 'triangle';
      o2.frequency.value = f * 2;
      var g2 = ctx.createGain();
      g2.gain.value = 0.14;
      o2.connect(g2);
      g2.connect(g);
      o2.start(t);
      o2.stop(t + dur + 0.03);
    }

    // —— FM 钟琴：2:1 调制 + 快速衰减的调制深度 + 高八度 shimmer ——
    function bell(t, midi, vel, dur, pan) {
      var f = mtof(midi);
      var car = ctx.createOscillator();
      car.type = 'sine';
      car.frequency.value = f;
      var mod = ctx.createOscillator();
      mod.type = 'sine';
      mod.frequency.value = f * 2;
      var mg = ctx.createGain();
      mg.gain.setValueAtTime(f * 1.7, t);
      mg.gain.exponentialRampToValueAtTime(f * 0.06, t + 0.5);
      mod.connect(mg);
      mg.connect(car.frequency);
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.115 * vel, t + 0.007);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      car.connect(g);
      car.start(t);
      car.stop(t + dur + 0.04);
      mod.start(t);
      mod.stop(t + dur + 0.04);
      // 轻轻的高八度泛音
      var sh = ctx.createOscillator();
      sh.type = 'sine';
      sh.frequency.value = f * 2;
      var sg = ctx.createGain();
      sg.gain.setValueAtTime(0.0001, t);
      sg.gain.linearRampToValueAtTime(0.024 * vel, t + 0.006);
      sg.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.55);
      sh.connect(sg);
      sh.start(t);
      sh.stop(t + dur * 0.55 + 0.05);
      // 钟琴按音高左右铺开一点（没有 StereoPanner 的老 WebView 则居中）
      var p = null;
      if (pan && typeof ctx.createStereoPanner === 'function') {
        try {
          p = ctx.createStereoPanner();
          p.pan.value = clamp(pan, -1, 1);
          p.connect(sc.gain);
        } catch (eP) { p = null; }
      }
      if (p) { g.connect(p); sg.connect(p); }
      else { g.connect(sc.gain); sg.connect(sc.gain); }
    }

    function softKick(t, level) {
      var o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(88, t);
      o.frequency.exponentialRampToValueAtTime(42, t + 0.24);
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.19 * level, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
      o.connect(g);
      g.connect(sc.gain);
      o.start(t);
      o.stop(t + 0.6);
    }

    function shaker(t, level) {
      var src = ctx.createBufferSource();
      src.buffer = noise;
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.07 * level, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.085);
      src.connect(g);
      g.connect(shakerHP);
      src.start(t, Math.random() * 1.8);
      src.stop(t + 0.12);
    }

    // 空气感：带通噪声缓慢上扫再回落，横跨约 3.5 小节
    function air(t, dur, level) {
      var src = ctx.createBufferSource();
      src.buffer = noise;
      src.loop = true;
      var bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 0.7;
      bp.frequency.setValueAtTime(950, t);
      bp.frequency.exponentialRampToValueAtTime(3000, t + dur * 0.62);
      bp.frequency.exponentialRampToValueAtTime(1300, t + dur);
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.035 * level, t + dur * 0.5);
      g.gain.linearRampToValueAtTime(0.028 * level, t + dur * 0.72);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(bp);
      bp.connect(g);
      g.connect(sc.gain);
      src.start(t);
      src.stop(t + dur + 0.06);
    }

    return function playLobby(scene, step, t) {
      var bar = Math.floor(step / 16) % LOBBY_BARS;
      var s = step % 16;
      var ci = Math.floor(bar / 2);
      var ch = LOBBY_CHORDS[ci];
      var first = (bar & 1) === 0;

      if (s === 0) {
        if (first) {
          pad(t, ch.pad, barDur * 2.0, 1);
          if ((bar & 3) === 0) air(t, barDur * 3.5, 1);
        }
        bass(t, ch.bass, barDur * 0.84, first ? 1 : 0.74);
        softKick(t, first ? 1 : 0.7);
      }

      // 8 分音符网格上的稀疏琶音
      if ((s & 1) === 0) {
        var e = (bar & 1) * 8 + (s >> 1);
        var hits = (ci & 1) ? LOBBY_HITS_B : LOBBY_HITS_A;
        var j = hits.indexOf(e);
        if (j >= 0) {
          var vel = j === 0 ? 1 : (j === 3 ? 0.84 : 0.64 + (j & 1) * 0.08);
          bell(t + ((j & 1) ? 0.011 : 0), ch.arp[j], vel, 2.3 + vel * 0.7, ((j - 2.5) / 2.5) * 0.32);
        }
      }

      // 柔和沙锤：每条反拍 8 分（16 分网格的 2/6/10/14）
      if (s === 2) shaker(t, 0.42);
      else if (s === 6) shaker(t, 0.78);
      else if (s === 10) shaker(t, 0.38);
      else if (s === 14) shaker(t, 0.6);
    };
  }

  /* ======================================================================
   * 4. COMBAT —— 《断层突入》 128 BPM · D 小调（弗里吉亚）· 16 小节
   * ==================================================================== */

  var COMBAT_CHORDS = [
    {   // Dm
      root: 38, pad: [50, 57, 62, 65, 69], stab: [62, 65, 69, 74],
      arp: [62, 65, 69, 74, 77, 74, 69, 65]
    },
    {   // Bb
      root: 34, pad: [46, 53, 58, 62, 65, 70], stab: [58, 62, 65, 70],
      arp: [58, 62, 65, 70, 74, 70, 65, 62]
    },
    {   // Gm7(add9)
      root: 31, pad: [43, 50, 55, 58, 62, 65], stab: [55, 58, 62, 67],
      arp: [55, 62, 67, 69, 74, 77, 74, 69]
    },
    {   // Eb (bII)
      root: 39, pad: [39, 51, 58, 63, 67, 70], stab: [58, 63, 67, 70],
      arp: [63, 67, 70, 75, 79, 75, 70, 67]
    }
  ];

  // 16 小节逐小节 pattern；每行 16 个字符 = 16 分网格（0..15）
  //   kick  : X 重音 / x 普通 / . 休止
  //   snare : X 主击 / x 轻击（ghost / roll） / . 休止
  //   hats  : X 重闭镲 / x 闭镲 / o 开镲 / . 休止
  //   bass  : R 根音 / r 轻根音 / O 高八度 / F 五度 / - 延音(休止)
  var C_KICK = [
    'X...x...X...x...', 'X...x...X...x...', 'X...x...X...x...', 'X...x...X..x..x.',
    'X...x...X...x...', 'X...x...X..x..x.', 'X...x..xX...x...', 'X...x...X..x.xx.',
    'X.........x.....', 'X.......x.......', 'X...x...X...x...', 'X...x...X..x.xxx',
    'X...x...X...x...', 'X...x...X.x.x...', 'X...x...X...x...', 'X...x...X..x..xx'
  ];
  var C_SNARE = [
    '................', '................', '....X.......X...', '....X.......X...',
    '....X.......X...', '....X.......X...', '....X..x....X...', '....X.......X.xx',
    '........X.......', '........X.......', '....X.......X...', '....X.......X.xx',
    '....X.......X...', '....X.......X.x.', '....X.......X...', '....X.......Xxxx'
  ];
  var C_HATS = [
    'x.x.x.x.x.x.x.x.', 'x.x.x.x.x.x.x.x.', 'x.x.x.x.x.x.x.x.', 'x.x.x.x.x.x.x.x.',
    'x.o.x.o.x.o.x.o.', 'x.o.x.o.x.o.x.o.', 'XxoxxxoxXxoxxxox', 'XxoxxxoxXxoxxxox',
    '..x...x...x...x.', '..x...x...x...x.', 'x.x.x.x.x.x.x.x.', 'XxoxxxoxXxoxxxox',
    'XxoxxxoxXxoxxxox', 'XxoxxxoxXxoxxxox', 'XxoxxxoxXxoxxxox', 'XxoxxxoxXxoxxxox'
  ];
  var C_BASS = [
    'R-r-R-r-R-r-R-r-', 'R-r-R-r-R-r-R-r-', 'R-r-R-r-R-r-R-O-', 'R-r-R-r-R-r-R-O-',
    'RrRrRrRORrRrRrRO', 'RrRrRrRORrRrRrRO', 'RrRrRrRORrRrRrRO', 'RrRrRrRORrRrRrRO',
    'R-------R-------', 'R-------R-r-R-r-', 'R-r-R-r-R-r-R-O-', 'RrRrRrRORrRrRrRO',
    'RrRORrRORrRORrRO', 'RrRORrRORrRORrRO', 'RrRORrRORrRORrRO', 'RrRORrRORrRORrRO'
  ];

  // 每小节起始时把 bassLP / arpLP 的截止频率平滑推向目标，形成推进感
  var C_BASS_CUT = [420, 440, 460, 480, 560, 620, 690, 760, 300, 380, 540, 740, 840, 880, 920, 960];
  var C_ARP_CUT  = [1600, 1700, 1800, 1900, 2050, 2200, 2350, 2500, 1150, 1450, 1850, 2500, 2850, 2950, 3050, 3150];

  function createCombatPlayer(ctx, sc) {
    var noise = state.noiseBuffer;
    var stepDur = sc.stepDur;
    var barDur = stepDur * 16;
    var i;

    // ---------- 常驻总线 ----------
    var duck = ctx.createGain();                 // sidechain：kick 时压低旋律总线
    duck.gain.value = 1;
    duck.connect(sc.gain);

    var bassLP = ctx.createBiquadFilter();
    bassLP.type = 'lowpass';
    bassLP.Q.value = 3.2;
    bassLP.frequency.value = 460;
    bassLP.connect(duck);

    var arpLP = ctx.createBiquadFilter();
    arpLP.type = 'lowpass';
    arpLP.Q.value = 1.8;
    arpLP.frequency.value = 1800;
    var arpGain = ctx.createGain();
    arpGain.gain.value = 0.95;
    arpLP.connect(arpGain);
    arpGain.connect(duck);

    // 附点 8 分 delay（带回授与低通）
    var delay = ctx.createDelay(1.0);
    delay.delayTime.value = sc.beat * 0.75;
    var delaySend = ctx.createGain();
    delaySend.gain.value = 0.32;
    var delayLP = ctx.createBiquadFilter();
    delayLP.type = 'lowpass';
    delayLP.frequency.value = 2100;
    var delayFB = ctx.createGain();
    delayFB.gain.value = 0.3;
    var delayWet = ctx.createGain();
    delayWet.gain.value = 0.5;
    arpGain.connect(delaySend);
    delaySend.connect(delay);
    delay.connect(delayLP);
    delayLP.connect(delayFB);
    delayFB.connect(delay);
    delayLP.connect(delayWet);
    delayWet.connect(sc.gain);

    // 鼓组常驻滤波 / 电平
    var hatHP = ctx.createBiquadFilter();
    hatHP.type = 'highpass';
    hatHP.frequency.value = 7000;
    hatHP.Q.value = 0.6;
    var hatOut = ctx.createGain();
    hatOut.gain.value = 2.1;
    hatHP.connect(hatOut);
    hatOut.connect(sc.gain);

    var snareBP = ctx.createBiquadFilter();
    snareBP.type = 'bandpass';
    snareBP.frequency.value = 1900;
    snareBP.Q.value = 0.7;
    var snareOut = ctx.createGain();
    snareOut.gain.value = 1.0;
    snareBP.connect(snareOut);
    snareOut.connect(sc.gain);

    // ---------- 鼓 ----------
    function kick(t, level) {
      var o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(165, t);
      o.frequency.exponentialRampToValueAtTime(55, t + 0.09);
      o.frequency.exponentialRampToValueAtTime(43, t + 0.26);
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.42 * level, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
      o.connect(g);
      g.connect(sc.gain);
      o.start(t);
      o.stop(t + 0.34);
    }

    function snare(t, level) {
      var src = ctx.createBufferSource();
      src.buffer = noise;
      var ng = ctx.createGain();
      ng.gain.setValueAtTime(0.0001, t);
      ng.gain.linearRampToValueAtTime(0.25 * level, t + 0.004);
      ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.19);
      src.connect(ng);
      ng.connect(snareBP);
      src.start(t, Math.random() * 1.9);
      src.stop(t + 0.22);
      var o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.setValueAtTime(215, t);
      o.frequency.exponentialRampToValueAtTime(125, t + 0.09);
      var og = ctx.createGain();
      og.gain.setValueAtTime(0.0001, t);
      og.gain.linearRampToValueAtTime(0.15 * level, t + 0.004);
      og.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
      o.connect(og);
      og.connect(sc.gain);
      o.start(t);
      o.stop(t + 0.16);
    }

    function hat(t, sym) {
      var isOpen = sym === 'o';
      var isAccent = sym === 'X';
      var peak = isOpen ? 0.09 : (isAccent ? 0.06 : 0.038);
      var dec = isOpen ? 0.2 : (isAccent ? 0.055 : 0.032);
      var src = ctx.createBufferSource();
      src.buffer = noise;
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(peak, t + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dec);
      src.connect(g);
      g.connect(hatHP);
      src.start(t, Math.random() * 1.9);
      src.stop(t + dec + 0.03);
    }

    // ---------- 旋律乐器 ----------
    function bass(t, midi, dur, level, long) {
      var o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = mtof(midi);
      var g = ctx.createGain();
      var peak = 0.18 * level * (long ? 0.86 : 1);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(peak, t + (long ? 0.03 : 0.004));
      g.gain.setValueAtTime(peak, t + dur * (long ? 0.82 : 0.5));
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g);
      g.connect(bassLP);
      o.start(t);
      o.stop(t + dur + 0.02);
    }

    function arp(t, midi, vel, dur, pan) {
      var o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = mtof(midi);
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.075 * vel, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g);
      // 逐音左右交替一点（±0.26），让 16 分琶音在耳机里有流动感
      var p = null;
      if (pan && typeof ctx.createStereoPanner === 'function') {
        try {
          p = ctx.createStereoPanner();
          p.pan.value = clamp(pan, -1, 1);
          p.connect(arpLP);
        } catch (eP) { p = null; }
      }
      if (p) g.connect(p);
      else g.connect(arpLP);
      o.start(t);
      o.stop(t + dur + 0.02);
    }

    function stab(t, notes, vel) {
      var lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.Q.value = 1.0;
      lp.frequency.setValueAtTime(1900, t);
      lp.frequency.exponentialRampToValueAtTime(420, t + 0.24);
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.085 * vel, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
      for (var n = 0; n < notes.length; n++) {
        var o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = mtof(notes[n]);
        o.detune.value = (n - 1.5) * 5;
        o.connect(lp);
        o.start(t);
        o.stop(t + 0.34);
      }
      lp.connect(g);
      g.connect(duck);
    }

    function pad(t, notes, dur, vel, bright) {
      var lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.Q.value = 0.8;
      lp.frequency.setValueAtTime(260, t);
      lp.frequency.linearRampToValueAtTime(650 + 1050 * bright, t + Math.min(dur * 0.45, 2.4));
      lp.frequency.linearRampToValueAtTime(380 + 500 * bright, t + dur);
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.135 * vel, t + 0.32);
      g.gain.setValueAtTime(0.135 * vel, t + dur - 0.05);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.6);
      // 失谐层左右分开（±0.45），和声铺底更宽
      var panL = null, panR = null;
      if (typeof ctx.createStereoPanner === 'function') {
        try {
          panL = ctx.createStereoPanner(); panL.pan.value = -0.45; panL.connect(lp);
          panR = ctx.createStereoPanner(); panR.pan.value = 0.45; panR.connect(lp);
        } catch (eP) { panL = null; panR = null; }
      }
      for (var n = 0; n < notes.length; n++) {
        for (var k = -1; k <= 1; k += 2) {
          var o = ctx.createOscillator();
          o.type = 'sawtooth';
          o.frequency.value = mtof(notes[n]);
          o.detune.value = k * 8;
          if (panL && panR) o.connect(k < 0 ? panL : panR);
          else o.connect(lp);
          o.start(t);
          o.stop(t + dur + 0.65);
        }
      }
      lp.connect(g);
      g.connect(duck);
    }

    // ---------- 噪声 FX ----------
    function crash(t, vel) {
      var src = ctx.createBufferSource();
      src.buffer = noise;
      var hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 4300;
      hp.Q.value = 0.5;
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.085 * vel, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.3);
      src.connect(hp);
      hp.connect(g);
      g.connect(sc.gain);
      src.start(t, 0);
      src.stop(t + 1.35);
    }

    function subDrop(t, vel) {
      var o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(95, t);
      o.frequency.exponentialRampToValueAtTime(30, t + 0.7);
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.2 * vel, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.95);
      o.connect(g);
      g.connect(sc.gain);
      o.start(t);
      o.stop(t + 1.0);
    }

    function riser(t, dur) {
      var src = ctx.createBufferSource();
      src.buffer = noise;
      src.loop = true;
      var bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 1.3;
      bp.frequency.setValueAtTime(380, t);
      bp.frequency.exponentialRampToValueAtTime(5600, t + dur);
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.07, t + dur * 0.96);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.04);
      src.connect(bp);
      bp.connect(g);
      g.connect(sc.gain);
      src.start(t);
      src.stop(t + dur + 0.08);
    }

    function downlifter(t, dur) {
      var src = ctx.createBufferSource();
      src.buffer = noise;
      src.loop = true;
      var bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 0.9;
      bp.frequency.setValueAtTime(5200, t);
      bp.frequency.exponentialRampToValueAtTime(320, t + dur);
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.072, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(bp);
      bp.connect(g);
      g.connect(sc.gain);
      src.start(t);
      src.stop(t + dur + 0.05);
    }

    // ---------- 16 分网格步进 ----------
    return function playCombat(scene, step, t) {
      var bar = Math.floor(step / 16) % COMBAT_BARS;
      var s = step % 16;
      var sec = (bar / 4) | 0;     // 0:A 1:B 2:C 3:D
      var bs = bar % 4;
      var ch = COMBAT_CHORDS[sec];
      var k, sym, semi, bvel, blong, bdur;
      var aIdx, aDur, aVel;

      if (s === 0) {
        // —— 段落起点：滤波推子、pad、段落 FX ——
        try {
          bassLP.frequency.setTargetAtTime(C_BASS_CUT[bar], t, 0.14);
          arpLP.frequency.setTargetAtTime(C_ARP_CUT[bar], t, 0.16);
        } catch (e) {}
        if (bs === 0) {
          var pv = bar === 0 ? 0.82 : (bar === 4 ? 0.92 : (bar === 8 ? 0.96 : 1.05));
          var pb = bar === 0 ? 0.55 : (bar === 4 ? 0.68 : (bar === 8 ? 0.84 : 0.9));
          pad(t, ch.pad, barDur * 4 - 0.12, pv, pb);
        }
        if (bar === 0) { crash(t, 0.85); subDrop(t, 0.85); }
        else if (bar === 4) crash(t, 0.5);
        else if (bar === 8) { crash(t, 0.55); downlifter(t, barDur * 0.95); }
        else if (bar === 12) { crash(t, 1.0); subDrop(t, 1.0); }
      }

      // —— 鼓组 ——
      k = C_KICK[bar].charAt(s);
      if (k !== '.') {
        kick(t, k === 'X' ? 1 : 0.8);
        // sidechain duck：kick 时刻把旋律总线压到 0.56，0.2s 内回到 1
        try { duck.gain.cancelScheduledValues(t); } catch (eDuck) {}
        duck.gain.setValueAtTime(0.56, t);
        duck.gain.linearRampToValueAtTime(1, t + 0.2);
      }
      sym = C_SNARE[bar].charAt(s);
      if (sym !== '.') snare(t, sym === 'X' ? 1 : 0.55);
      sym = C_HATS[bar].charAt(s);
      if (sym !== '.') hat(t, sym);

      // —— 贝斯 ——
      sym = C_BASS[bar].charAt(s);
      if (sym !== '.') {
        semi = sym === 'O' ? 12 : (sym === 'F' ? 7 : 0);
        bvel = sym === 'R' ? 1 : (sym === 'O' ? 0.9 : (sym === 'F' ? 0.85 : 0.72));
        blong = (bar === 8) || (bar === 9 && s === 0);
        bdur = blong ? stepDur * 7.6 : stepDur * 0.94;
        bass(t, ch.root + semi, bdur, bvel, blong);
      }

      // —— 琶音（逐段加密：4 分 → 8 分 → 16 分）——
      aIdx = -1;
      aDur = 0;
      aVel = 0;
      if (bar < 4) {
        if (bs >= 2 && (s % 4) === 0) {
          aIdx = ((bs - 2) * 4 + (s >> 2)) & 7;
          aDur = stepDur * 3.6;
          aVel = s === 0 ? 0.95 : 0.78;
        }
      } else if (bar < 8) {
        if (bs < 2) {
          if ((s & 1) === 0) {
            aIdx = (s >> 1) & 7;
            aDur = stepDur * 1.9;
            aVel = (s === 0 || s === 8) ? 0.95 : 0.72;
          }
        } else {
          aIdx = s & 7;
          aDur = stepDur * 1.05;
          aVel = (s % 4) === 0 ? 0.95 : 0.66;
        }
      } else if (bar < 12) {
        if (bar === 8) {
          if (s === 0 || s === 8) {
            aIdx = s === 0 ? 0 : 4;
            aDur = stepDur * 7.5;
            aVel = 0.85;
          }
        } else if (bar === 9) {
          if ((s % 4) === 0) {
            aIdx = (s >> 2) & 7;
            aDur = stepDur * 3.6;
            aVel = s === 0 ? 0.9 : 0.75;
          }
        } else if (bar === 10) {
          if ((s & 1) === 0) {
            aIdx = (s >> 1) & 7;
            aDur = stepDur * 1.9;
            aVel = (s === 0 || s === 8) ? 0.92 : 0.7;
          }
        } else {
          aIdx = s & 7;
          aDur = stepDur * 1.05;
          aVel = (s % 4) === 0 ? 0.95 : 0.68;
        }
      } else {
        aIdx = s & 7;
        aDur = stepDur * 1.05;
        aVel = (s % 4) === 0 ? 1 : ((s % 2) === 0 ? 0.74 : 0.6);
      }
      if (aIdx >= 0) arp(t, ch.arp[aIdx], aVel, aDur, (aIdx & 1) ? 0.26 : -0.26);

      // —— 和弦 stab ——
      if (bar >= 4 && bar < 8) {
        if (s === 0) stab(t, ch.stab, 0.9);
        else if (s === 6 && bs >= 2) stab(t, ch.stab, 0.78);
      } else if (bar >= 12) {
        if (s === 0) stab(t, ch.stab, 0.95);
        else if (s === 6) stab(t, ch.stab, 0.82);
        else if (s === 11) stab(t, ch.stab, 0.72);
      }

      // —— 过渡 riser：B→C 半小节、C→D 一小节、D→Loop 半小节 ——
      if ((bar === 7 && s === 8) || (bar === 11 && s === 0) || (bar === 15 && s === 8)) {
        riser(t, bar === 11 ? barDur : stepDur * 8);
      }
    };
  }

  /* ======================================================================
   * 5. 音频图构建
   * ==================================================================== */

  function makeScene(ctx, name, bpm, bars, level) {
    var g = ctx.createGain();
    g.gain.value = 0;
    g.connect(state.master);
    var beat = 60 / bpm;
    return {
      name: name,
      bpm: bpm,
      beat: beat,
      stepDur: beat / 4,       // 16 分音符时长（两首曲子的调度网格）
      stepsPerBar: 16,
      bars: bars,
      level: level,
      gain: g,
      step: 0,
      nextTime: 0,
      playing: false,
      play: null
    };
  }

  function attachReverb(ctx, scene, amount, hpFreq) {
    if (!state.reverb) return;
    var hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = hpFreq;
    hp.Q.value = 0.5;
    var send = ctx.createGain();
    send.gain.value = amount;
    scene.gain.connect(hp);
    hp.connect(send);
    send.connect(state.reverb);
  }

  function buildGraph(ctx) {
    // ----- master → compressor → destination -----
    var master = ctx.createGain();
    master.gain.value = 0;
    state.master = master;
    state.comp = null;
    try {
      if (typeof ctx.createDynamicsCompressor === 'function') {
        var comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -15;
        comp.knee.value = 18;
        comp.ratio.value = 3.5;
        comp.attack.value = 0.005;
        comp.release.value = 0.2;
        master.connect(comp);
        comp.connect(ctx.destination);
        state.comp = comp;
      }
    } catch (e) { state.comp = null; }
    if (!state.comp) master.connect(ctx.destination);

    // ----- 合成卷积混响 -----
    state.reverb = null;
    state.wetReturn = null;
    try {
      if (typeof ctx.createConvolver === 'function' && typeof ctx.createBuffer === 'function') {
        var conv = ctx.createConvolver();
        conv.buffer = makeImpulse(ctx, 2.4, 3.0);
        var ret = ctx.createGain();
        ret.gain.value = 0.42;
        conv.connect(ret);
        ret.connect(master);
        state.reverb = conv;
        state.wetReturn = ret;
      }
    } catch (e2) { state.reverb = null; state.wetReturn = null; }

    state.noiseBuffer = makeNoise(ctx, 2.5);

    // ----- 两条场景总线 -----
    var lobby = makeScene(ctx, 'lobby', LOBBY_BPM, LOBBY_BARS, 1.0);
    var combat = makeScene(ctx, 'combat', COMBAT_BPM, COMBAT_BARS, 1.55);
    state.scenes = { lobby: lobby, combat: combat };
    attachReverb(ctx, lobby, 0.46, 210);
    attachReverb(ctx, combat, 0.22, 330);

    lobby.play = createLobbyPlayer(ctx, lobby);
    combat.play = createCombatPlayer(ctx, combat);

    master.gain.value = 0;
    applyMaster(0.8);
  }

  function ensureContext() {
    if (state.ctx) return state.ctx;
    if (!state.supported) return null;
    var AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) { state.supported = false; return null; }
    var ctx = null;
    try {
      ctx = new AC();
      state.ctx = ctx;
      buildGraph(ctx);
      ctx.onstatechange = onCtxState;
      return ctx;
    } catch (e) {
      state.errors++;
      warnOnce('create', 'AudioContext 初始化失败，BGM 已降级关闭', e);
      state.ctx = null;
      state.supported = false;
      try { if (ctx && typeof ctx.close === 'function') ctx.close(); } catch (e2) {}
      return null;
    }
  }

  /* ======================================================================
   * 6. lookahead scheduler
   * ==================================================================== */

  function restartScene(when) {
    var ctx = state.ctx;
    if (!ctx || !state.scenes) return;
    var now = ctx.currentTime;
    var lead = Math.max(when, now + 0.02);
    for (var name in state.scenes) {
      if (!state.scenes.hasOwnProperty(name)) continue;
      var s = state.scenes[name];
      if (name === state.scene) {
        s.step = 0;
        s.nextTime = lead;
        s.playing = true;
        fadeParam(s.gain.gain, s.level, now, 0.55);
      } else {
        s.playing = false;
        fadeParam(s.gain.gain, 0, now, 0.35);
      }
    }
  }

  function tick() {
    var ctx = state.ctx;
    if (!ctx || !state.scenes) return;
    state.ticks++;
    if (ctx.state !== 'running') return;
    var sc = state.scenes[state.scene];
    if (!sc || !sc.playing) return;
    var now = ctx.currentTime;

    // 定时器被拖慢（切后台/系统卡顿）时：跳过错过的步，重新对齐节拍网格
    if (sc.nextTime < now - 0.03) {
      var skip = Math.floor((now - sc.nextTime) / sc.stepDur) + 1;
      sc.step += skip;
      sc.nextTime += skip * sc.stepDur;
      if (skip > 2) noteOnce('skip', '调度器迟滞，已跳过 ' + skip + ' 步');
    }

    var horizon = now + LOOKAHEAD;
    var n = 0;
    while (sc.nextTime < horizon && n < MAX_STEPS_PER_TICK) {
      try {
        sc.play(sc, sc.step, sc.nextTime);
        state.stepsScheduled++;
      } catch (e) {
        state.errors++;
        warnOnce('tick', '调度异常（已隔离）', e);
      }
      sc.step++;
      sc.nextTime += sc.stepDur;
      n++;
    }
  }

  function startTimer() {
    var ctx = state.ctx;
    if (!ctx || state.timer || ctx.state !== 'running' || !state.scenes) return;
    restartScene(ctx.currentTime + 0.02);
    state.timer = root.setInterval(tick, TICK_MS);
    tick();
  }

  function stopTimer() {
    if (state.timer) {
      root.clearInterval(state.timer);
      state.timer = 0;
    }
    if (state.scenes) {
      for (var name in state.scenes) {
        if (state.scenes.hasOwnProperty(name)) state.scenes[name].playing = false;
      }
    }
  }

  function tryResumeCtx() {
    var ctx = state.ctx;
    if (!ctx || ctx.state === 'running' || ctx.state === 'closed') return;
    if (typeof ctx.resume !== 'function') return;
    try {
      var p = ctx.resume();
      if (p && typeof p.then === 'function') {
        p.then(function () {
          if (state.ctx === ctx && ctx.state === 'running' && state.on && !state.hidden) startTimer();
        }, noop);
      }
    } catch (e) {}
  }

  // 统一入口：根据「开关 / 前后台 / 手势 / ctx 状态」决定起停调度与 resume
  function syncEngine() {
    var ctx = state.ctx;
    if (!ctx) return;
    if (!state.on || state.hidden) { stopTimer(); return; }
    if (ctx.state === 'running') { startTimer(); return; }
    stopTimer();
    if (state.unlocked) tryResumeCtx();
  }

  function onCtxState() {
    var ctx = state.ctx;
    if (!ctx) return;
    if (ctx.state === 'running') syncEngine();
    else stopTimer();
  }

  /* ======================================================================
   * 7. 用户手势解锁 / 可见性 / GAME hooks
   * ==================================================================== */

  function unlock() {
    if (!state.supported) return;
    state.unlocked = true;
    if (!state.ctx) ensureContext();
    if (!state.ctx) return;
    if (!state.gameBound) bindGameHooks();
    syncEngine();
  }

  function gestureHandler() {
    if (!state.inited) return;
    var ctx = state.ctx;
    // 已经正常运行且调度中（或本来就关着）→ 快速返回，不在每次点击上做额外工作
    if (ctx && ctx.state === 'running' && (state.timer || !state.on || state.hidden)) {
      if (!state.unlocked) state.unlocked = true;
      return;
    }
    unlock();
  }

  function onVisibilityChange() {
    var doc = root.document;
    var hidden = !!(doc && doc.hidden);
    if (hidden === state.hidden) return;
    state.hidden = hidden;
    var ctx = state.ctx;
    if (!ctx) return;
    if (hidden) {
      stopTimer();
      if (ctx.state === 'running' && typeof ctx.suspend === 'function') {
        try {
          var p = ctx.suspend();
          if (p && typeof p.then === 'function') p.then(noop, noop);
        } catch (e) {}
      }
    } else {
      syncEngine();
    }
  }

  function chooseScene(name) {
    name = SCENE_ALIAS[name];
    if (!name) return false;
    if (state.scene === name) return true;
    state.scene = name;
    if (state.ctx && state.scenes && state.timer) {
      restartScene(state.ctx.currentTime + 0.02);
    }
    return true;
  }

  function handleMatchStart() { chooseScene('combat'); }
  function handleMatchEnd() { chooseScene('lobby'); }

  function bindGameHooks() {
    if (state.gameBound) return true;
    var G = root.GAME;
    if (!G || typeof G.on !== 'function') return false;
    try {
      G.on('matchStart', handleMatchStart);
      G.on('matchEnd', handleMatchEnd);
    } catch (e) { return false; }
    state.gameBound = true;
    // 初始场景：若 GAME 已经在对局中（扩展层中途接入），直接选 combat
    if (!state.sceneExplicit) {
      var s = 'lobby';
      try {
        if (G.state === 'PLAYING' || G.state === 'PAUSED') s = 'combat';
      } catch (e2) {}
      chooseScene(s);
    }
    return true;
  }

  function pollGame() {
    if (state.gameBound) {
      if (state.gameTimer) { root.clearInterval(state.gameTimer); state.gameTimer = 0; }
      return;
    }
    state.gameTries++;
    if (bindGameHooks() || state.gameTries > 160) {
      if (state.gameTimer) { root.clearInterval(state.gameTimer); state.gameTimer = 0; }
    }
  }

  /* ======================================================================
   * 8. 对外 API
   * ==================================================================== */

  function init() {
    if (state.inited) return api;
    state.inited = true;
    loadPrefs();
    var doc = root.document;
    state.hidden = !!(doc && doc.hidden);
    if (doc && typeof doc.addEventListener === 'function') {
      var gestures = ['pointerdown', 'touchstart', 'mousedown', 'keydown'];
      for (var i = 0; i < gestures.length; i++) {
        try {
          doc.addEventListener(gestures[i], gestureHandler, { passive: true, capture: true });
        } catch (e) {
          try { doc.addEventListener(gestures[i], gestureHandler, true); } catch (e2) {}
        }
      }
      try { doc.addEventListener('visibilitychange', onVisibilityChange, false); } catch (e3) {}
    }
    if (!bindGameHooks()) {
      try {
        state.gameTimer = root.setInterval(pollGame, 250);
      } catch (e4) {}
    }
    if (state.ctx) syncEngine();
    return api;
  }

  function setScene(name) {
    var n = SCENE_ALIAS[name];
    if (!n) return false;
    state.sceneExplicit = true;
    return chooseScene(n);
  }

  function setVolume(n) {
    n = +n;
    if (!isFinite(n)) return state.volume;
    n = Math.round(clamp(n, 0, 100));
    if (n !== state.volume) {
      state.volume = n;
      savePrefs();
      applyMaster(0.08);
    }
    return state.volume;
  }

  function setOn(v) {
    v = !!v;
    if (state.on === v) return state.on;
    state.on = v;
    savePrefs();
    applyMaster(0.22);
    if (v) {
      if (!state.ctx) ensureContext();
      syncEngine();
    } else {
      stopTimer();
    }
    return state.on;
  }

  function toggle() {
    return setOn(!state.on);
  }

  function isOn() { return !!state.on; }
  function getVolume() { return state.volume; }
  function getScene() { return state.scene; }

  function debug() {
    var ctx = state.ctx;
    var sc = state.scenes ? state.scenes[state.scene] : null;
    return {
      version: VERSION,
      inited: state.inited,
      supported: state.supported,
      on: state.on,
      volume: state.volume,
      scene: state.scene,
      sceneExplicit: state.sceneExplicit,
      unlocked: state.unlocked,
      hidden: state.hidden,
      gameBound: state.gameBound,
      ctx: ctx,
      ctxState: ctx ? ctx.state : 'none',
      timer: !!state.timer,
      step: sc ? sc.step : -1,
      nextTime: sc ? sc.nextTime : -1,
      currentTime: ctx ? ctx.currentTime : -1,
      stepsScheduled: state.stepsScheduled,
      ticks: state.ticks,
      errors: state.errors,
      lastError: state.lastError
    };
  }

  var api = {
    __v21Bgm: true,
    version: VERSION,
    init: init,
    setScene: setScene,
    setVolume: setVolume,
    toggle: toggle,
    isOn: isOn,
    // —— 以下为集成便利/验收辅助，非必需 ——
    setOn: setOn,
    getVolume: getVolume,
    getScene: getScene,
    debug: debug
  };

  loadPrefs();
  root.__V21_BGM = api;
})(typeof window !== 'undefined' ? window : this);
