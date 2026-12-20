/* ==========================================================================
 * 断层行动 v2.2 · 自适应分辨率模块 (perf.js)
 * --------------------------------------------------------------------------
 * 运行时 FPS 监控：
 *   - 连续 2 个窗口 FPS < 27 → 渲染倍率降一档（×0.9、0.8、0.7、0.6、0.5）
 *   - 连续 8 个窗口 FPS > 50 → 回升一档（找回画质）
 *   - 启动后前 8 秒不判断（首帧 shader 编译、贴图上传）
 *   - 只改 renderer.setPixelRatio + 调 __PP.resize()/__SSR/__SSAO 的 resize
 *     （通过 PP.resize 的已有透传链），不动其它任何东西
 * 对外：window.__V22_PERF = { enable(), disable(), state(), getScale() }
 * 存档：localStorage['fdc-v22-adaptive'] = '0' 时关闭（默认开）
 * ========================================================================== */
(function () {
  'use strict';
  if (window.__V22_PERF) return;

  var LOG = '[V22-PERF]';
  var KEY = 'fdc-v22-adaptive';
  var STEPS = [1, 0.9, 0.8, 0.7, 0.6, 0.5];
  var st = {
    enabled: true, step: 0, basePR: 0, frames: 0, last: 0, low: 0, high: 0,
    pauseUntil: 0, startAt: 0, raf: 0, fps: 0, changes: 0
  };

  try { if (localStorage.getItem(KEY) === '0') st.enabled = false; } catch (e) { }

  function renderer() {
    try { return window.__RENDER_CORE && window.__RENDER_CORE.renderer || null; } catch (e) { return null; }
  }

  function apply() {
    var r = renderer();
    if (!r) return;
    if (!st.basePR) st.basePR = r.getPixelRatio() || 1;
    var pr = Math.max(0.5, st.basePR * STEPS[st.step]);
    try {
      r.setPixelRatio(pr);
      try { if (window.__PP && window.__PP.resize) window.__PP.resize(); } catch (e) { }
      try { if (window.__SSAO && window.__SSAO.resize) window.__SSAO.resize(window.__PP.W, window.__PP.H); } catch (e) { }
      try { if (window.__SSR && window.__SSR.resize) window.__SSR.resize(); } catch (e) { }
      window.__PIXEL_RATIO = pr;
      st.changes++;
      console.log(LOG, '自适应分辨率 → 倍率 ' + pr.toFixed(2) + '（scale ' + STEPS[st.step] + '）');
    } catch (e) { console.warn(LOG, e); }
    st.pauseUntil = performance.now() + 2500;
  }

  function evaluate(fps) {
    st.fps = fps;
    if (!st.enabled) return;
    if (document.hidden) return;
    if (!renderer()) return;
    var now = performance.now();
    if (now < st.startAt + 8000) return;   // 启动期不稳定
    if (now < st.pauseUntil) return;        // 刚调过，等稳定

    if (fps < 27) { st.low++; st.high = 0; }
    else if (fps > 50) { st.high++; st.low = 0; }
    else { st.low = Math.max(0, st.low - 1); st.high = 0; }

    if (st.low >= 2 && st.step < STEPS.length - 1) {
      st.step++; st.low = 0; st.high = 0;
      apply();
    } else if (st.high >= 8 && st.step > 0) {
      st.step--; st.high = 0; st.low = 0;
      apply();
    }
  }

  function loop(t) {
    st.raf = requestAnimationFrame(loop);
    if (!st.last) { st.last = t; st.frames = 0; return; }
    st.frames++;
    var dt = t - st.last;
    if (dt >= 1200) {
      var fps = st.frames * 1000 / dt;
      st.frames = 0; st.last = t;
      evaluate(fps);
    }
  }

  function start() {
    var r = renderer();
    if (!r) { setTimeout(start, 800); return; }
    if (st.startAt) return;
    st.startAt = performance.now();
    st.basePR = r.getPixelRatio() || 1;
    st.raf = requestAnimationFrame(loop);
    console.log(LOG, '已就绪：自适应分辨率（base ' + st.basePR.toFixed(2) + '，' + (st.enabled ? '开' : '关') + '）');
  }

  window.__V22_PERF = {
    enable: function () { st.enabled = true; try { localStorage.setItem(KEY, '1'); } catch (e) { } },
    disable: function () { st.enabled = false; try { localStorage.setItem(KEY, '0'); } catch (e) { } },
    state: function () { return { enabled: st.enabled, step: st.step, scale: STEPS[st.step], fps: st.fps, basePR: st.basePR, changes: st.changes }; },
    getScale: function () { return STEPS[st.step]; }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
