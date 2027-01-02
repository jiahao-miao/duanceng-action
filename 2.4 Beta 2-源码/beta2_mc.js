/* =====================================================================
 * 断层行动 2.4 Beta 2 · 其他人物模型工坊（CHARACTER FORGE）
 * 上传照片 / 游戏截图 / Minecraft 皮肤 → 本机 Canvas 自动识别主体 → 抠图裁切 → 提取主色与纹理
 * → 生成“自定义干员”：可映射到原 15 骨写实骨架换肤，也可生成像素方块化造型。
 * 仅作为「可选干员」给玩家 / AI 使用；未导入或未装备时，原写实模型与动作 100% 保持原样。
 * 对外 API：window.V26_BETA2_MC（保留旧名，语义已改为人物模型工坊）
 * ===================================================================== */
(function () {
  'use strict';
  if (window.V26_BETA2_MC && window.V26_BETA2_MC.__loaded) return;
  const T = window.THREE, R = window.V26_RIG, V = window.V26, G = window.GAME;
  if (!T || !R || !V || !G) { console.warn('[B2MC] deps missing', !!T, !!R, !!V, !!G); return; }
  const I = window.__V26_INTERNALS || null;
  const doc = document;
  const K_OPS = 'v26_b2_mc_ops_v1', K_ACTIVE = 'v26_b2_mc_active_v1', K_AI = 'v26_b2_mc_ai_v1';
  const MAX_OPS = 8;

  // =====================================================================
  // 0. 小工具
  // =====================================================================
  function mkCanvas(w, h) { const c = doc.createElement('canvas'); c.width = w; c.height = h; return c; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function toHex(r, g, b) { return '#' + [r, g, b].map(v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join(''); }
  function hexToRgb(h) { h = String(h || '#888888').replace('#', ''); if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2]; const n = parseInt(h, 16) || 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  function hexToInt(h) { const c = hexToRgb(h); return (c[0] << 16) | (c[1] << 8) | c[2]; }
  function darken(h, k) { const c = hexToRgb(h); return toHex(c[0] * k, c[1] * k, c[2] * k); }
  function lighten(h, k) { const c = hexToRgb(h); return toHex(c[0] + (255 - c[0]) * k, c[1] + (255 - c[1]) * k, c[2] + (255 - c[2]) * k); }
  function mixHex(a, b, k) { const x = hexToRgb(a), y = hexToRgb(b); return toHex(x[0] + (y[0] - x[0]) * k, x[1] + (y[1] - x[1]) * k, x[2] + (y[2] - x[2]) * k); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  function rgb2hsl(r, g, b) {
    r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b); let h = 0, s = 0; const l = (mx + mn) / 2;
    if (mx !== mn) { const d = mx - mn; s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn); if (mx === r) h = (g - b) / d + (g < b ? 6 : 0); else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4; h /= 6; }
    return [h * 360, s, l];
  }
  const DIST = (a, b) => Math.sqrt((a[0] - b[0]) * (a[0] - b[0]) + (a[1] - b[1]) * (a[1] - b[1]) + (a[2] - b[2]) * (a[2] - b[2]));
  const store = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { console.warn('[B2MC] storage', e); return false; } }, del(k) { try { localStorage.removeItem(k); } catch (e) { } } };

  // =====================================================================
  // 1. 图片读取（完全本机）
  // =====================================================================
  function loadImage(src) {
    return new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('图片解码失败：请使用 PNG / JPG / WebP')); im.src = src; });
  }
  function inputToSrc(input) {
    if (typeof input === 'string') return Promise.resolve(input);
    if (input && typeof input.getContext === 'function' && input.tagName === 'CANVAS') return Promise.resolve(input.toDataURL('image/png'));
    if (input && input.tagName === 'IMG') return Promise.resolve(input.currentSrc || input.src);
    if (input && (typeof input.arrayBuffer === 'function' || typeof input.size === 'number')) {
      return new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result)); fr.onerror = () => rej(new Error('读取文件失败')); fr.readAsDataURL(input); });
    }
    return Promise.reject(new Error('不支持的输入：需要 File / Blob / dataURL'));
  }
  function canvasToJpeg(cv, q) { try { return cv.toDataURL('image/jpeg', q || .8); } catch (e) { return cv.toDataURL('image/png'); } }

  // =====================================================================
  // 2. 自动识图：主体识别 / 抠图 / k-means 主色 / 纹理与像素图集
  // =====================================================================
  const HEAD_FACES = { top: [8, 0, 8, 8], bottom: [16, 0, 8, 8], right: [0, 8, 8, 8], front: [8, 8, 8, 8], left: [16, 8, 8, 8], back: [24, 8, 8, 8] };
  const BODY_FACES = { top: [20, 16, 8, 4], bottom: [28, 16, 8, 4], right: [16, 20, 4, 12], front: [20, 20, 8, 12], left: [28, 20, 4, 12], back: [32, 20, 8, 12] };
  const ARM_R_FACES = { top: [44, 16, 4, 4], bottom: [48, 16, 4, 4], right: [40, 20, 4, 12], front: [44, 20, 4, 12], left: [48, 20, 4, 12], back: [52, 20, 4, 12] };
  const ARM_L_FACES = { top: [36, 48, 4, 4], bottom: [40, 48, 4, 4], right: [32, 52, 4, 12], front: [36, 52, 4, 12], left: [40, 52, 4, 12], back: [44, 52, 4, 12] };
  const LEG_R_FACES = { top: [4, 16, 4, 4], bottom: [8, 16, 4, 4], right: [0, 20, 4, 12], front: [4, 20, 4, 12], left: [8, 20, 4, 12], back: [12, 20, 4, 12] };
  const LEG_L_FACES = { top: [20, 48, 4, 4], bottom: [24, 48, 4, 4], right: [16, 52, 4, 12], front: [20, 52, 4, 12], left: [24, 52, 4, 12], back: [28, 52, 4, 12] };
  // 第二层（帽子 / 外套 / 袖子 / 裤脚）在 64×64 图集里的区域 → 合并进基础层
  const OVERLAY_PAIRS = (function () {
    const pairs = [];
    function mirrorOffsets(ov, base, list) { for (const k of list) { const a = ov[k], b = base[k]; pairs.push([a[0], a[1], a[2], a[3], b[0], b[1]]); } }
    const HAT = { top: [40, 0, 8, 8], bottom: [48, 0, 8, 8], right: [32, 8, 8, 8], front: [40, 8, 8, 8], left: [48, 8, 8, 8], back: [56, 8, 8, 8] };
    const JACKET = { top: [20, 32, 8, 4], bottom: [28, 32, 8, 4], right: [16, 36, 4, 12], front: [20, 36, 8, 12], left: [28, 36, 4, 12], back: [32, 36, 8, 12] };
    const SLEEVE_R = { top: [44, 32, 4, 4], bottom: [48, 32, 4, 4], right: [40, 36, 4, 12], front: [44, 36, 4, 12], left: [48, 36, 4, 12], back: [52, 36, 4, 12] };
    const PANTS_R = { top: [4, 32, 4, 4], bottom: [8, 32, 4, 4], right: [0, 36, 4, 12], front: [4, 36, 4, 12], left: [8, 36, 4, 12], back: [12, 36, 4, 12] };
    const PANTS_L = { top: [4, 48, 4, 4], bottom: [8, 48, 4, 4], right: [0, 52, 4, 12], front: [4, 52, 4, 12], left: [8, 52, 4, 12], back: [12, 52, 4, 12] };
    const SLEEVE_L = { top: [52, 48, 4, 4], bottom: [56, 48, 4, 4], right: [48, 52, 4, 12], front: [52, 52, 4, 12], left: [56, 52, 4, 12], back: [60, 52, 4, 12] };
    mirrorOffsets(HAT, HEAD_FACES, ['top', 'bottom', 'right', 'front', 'left', 'back']);
    mirrorOffsets(JACKET, BODY_FACES, ['top', 'bottom', 'right', 'front', 'left', 'back']);
    mirrorOffsets(SLEEVE_R, ARM_R_FACES, ['top', 'bottom', 'right', 'front', 'left', 'back']);
    mirrorOffsets(PANTS_R, LEG_R_FACES, ['top', 'bottom', 'right', 'front', 'left', 'back']);
    mirrorOffsets(PANTS_L, LEG_L_FACES, ['top', 'bottom', 'right', 'front', 'left', 'back']);
    mirrorOffsets(SLEEVE_L, ARM_L_FACES, ['top', 'bottom', 'right', 'front', 'left', 'back']);
    return pairs;
  })();

  /** 判断上传的是不是一张“方块皮肤图集”（64×64 / 64×32 或 2×/4× 放大，像素画、带透明或颜色数很少） */
  function isLikelySkinAtlas(img) {
    const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
    if (!([64, 128, 256].includes(w) && (h === w || h * 2 === w))) return false;
    const cv = mkCanvas(w, h); const cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(img, 0, 0);
    const d = cx.getImageData(0, 0, w, h).data; let transparent = 0; const set = new Set();
    for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 250) transparent++; if (d[i + 3] > 0) set.add((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]); }
    if (transparent > w * h * .01) return true;
    return set.size <= 900;
  }

  /** 把 64×64 / 64×32 / 放大版皮肤规范化为 64×64，并把帽子/外套/袖子/裤脚 overlay 合成进基础层 */
  function normalizeSkinAtlas(img) {
    const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
    const raw = mkCanvas(64, 64); const rx = raw.getContext('2d', { willReadFrequently: true }); rx.imageSmoothingEnabled = false;
    if (h === w) { rx.drawImage(img, 0, 0, w, h, 0, 0, 64, 64); }
    else {
      const leg = mkCanvas(64, 64); const lx = leg.getContext('2d', { willReadFrequently: true }); lx.imageSmoothingEnabled = false;
      lx.drawImage(img, 0, 0, w, h, 0, 0, 64, 32); // 64×32 旧版布局，照常放进上半区
      rx.drawImage(leg, 0, 0, 64, 32, 0, 0, 64, 32);
      // 旧版没有左臂/左腿，镜像右臂(40,16) → 左臂(32,48)，右腿(0,16) → 左腿(16,48)
      rx.save(); rx.translate(48, 48); rx.scale(-1, 1); rx.drawImage(leg, 40, 16, 16, 16, 0, 0, 16, 16); rx.restore();
      rx.save(); rx.translate(32, 48); rx.scale(-1, 1); rx.drawImage(leg, 0, 16, 16, 16, 0, 0, 16, 16); rx.restore();
    }
    // 合并 overlay：overlay 像素 alpha>0 时叠在基础层上（单层方块网格即可显示帽子/外套图案）
    const base = rx.getImageData(0, 0, 64, 64), bd = base.data;
    const ore = rx.getImageData(0, 0, 64, 64).data;
    for (const [ox, oy, ww, hh, bx, by] of OVERLAY_PAIRS) {
      for (let yy = 0; yy < hh; yy++) for (let xx = 0; xx < ww; xx++) {
        const si = ((oy + yy) * 64 + (ox + xx)) * 4; const a = ore[si + 3]; if (a <= 8) continue;
        const di = ((by + yy) * 64 + (bx + xx)) * 4; const af = a / 255, ia = 1 - af;
        bd[di] = Math.round(ore[si] * af + bd[di] * ia); bd[di + 1] = Math.round(ore[si + 1] * af + bd[di + 1] * ia); bd[di + 2] = Math.round(ore[si + 2] * af + bd[di + 2] * ia); bd[di + 3] = Math.max(bd[di + 3], a);
      }
    }
    rx.putImageData(base, 0, 0);
    const out = mkCanvas(64, 64); out.getContext('2d').drawImage(raw, 0, 0);
    return out;
  }

  /** k-means 主色聚类（确定性最远点初始化） */
  function kmeansPalette(samples, k) {
    k = Math.min(k || 6, samples.length); if (!samples.length) return [{ r: 128, g: 128, b: 128, weight: 1 }];
    const n = samples.length; const step = Math.max(1, Math.floor(n / 4200)); const pts = []; for (let i = 0; i < n; i += step) pts.push(samples[i]);
    const centers = [pts[Math.floor(pts.length * .37) % pts.length].slice(0, 3)];
    while (centers.length < k) {
      let best = null, bd = -1;
      for (let i = 0; i < pts.length; i += Math.max(1, Math.floor(pts.length / 900))) {
        let m = Infinity; for (const c of centers) { const d = (pts[i][0] - c[0]) ** 2 + (pts[i][1] - c[1]) ** 2 + (pts[i][2] - c[2]) ** 2; if (d < m) m = d; }
        if (m > bd) { bd = m; best = pts[i]; }
      }
      if (!best) break; centers.push(best.slice(0, 3));
    }
    const clusters = centers.map(c => ({ r: c[0], g: c[1], b: c[2], n: 0, weight: 0 }));
    for (let it = 0; it < 9; it++) {
      for (const c of clusters) { c.r = 0; c.g = 0; c.b = 0; c.n = 0; }
      for (const p of pts) { let bi = 0, bd = Infinity; for (let j = 0; j < clusters.length; j++) { const c = clusters[j]; const d = (p[0] - c.r) * (p[0] - c.r) + (p[1] - c.g) * (p[1] - c.g) + (p[2] - c.b) * (p[2] - c.b); if (d < bd) { bd = d; bi = j; } } const c = clusters[bi]; c.n++; c._sr = (c._sr || 0) + p[0]; c._sg = (c._sg || 0) + p[1]; c._sb = (c._sb || 0) + p[2]; }
      for (const c of clusters) { if (c.n) { c.r = c._sr / c.n; c.g = c._sg / c.n; c.b = c._sb / c.n; } c._sr = c._sg = c._sb = 0; }
    }
    for (const c of clusters) { c.r = Math.round(c.r); c.g = Math.round(c.g); c.b = Math.round(c.b); c.n = 0; }
    for (const p of pts) { let bi = 0, bd = Infinity; for (let j = 0; j < clusters.length; j++) { const c = clusters[j]; const d = (p[0] - c.r) ** 2 + (p[1] - c.g) ** 2 + (p[2] - c.b) ** 2; if (d < bd) { bd = d; bi = j; } } clusters[bi].n++; }
    let out = clusters.filter(c => c.n > 0).map(c => ({ r: c.r, g: c.g, b: c.b, weight: c.n / pts.length, hex: toHex(c.r, c.g, c.b) }));
    out.sort((a, b) => b.weight - a.weight); return out;
  }

  function semanticSlots(clusters) {
    const withHsl = clusters.map(c => { const [h, s, l] = rgb2hsl(c.r, c.g, c.b); return Object.assign({}, c, { h, s, l }); });
    const byW = withHsl.slice().sort((a, b) => b.weight - a.weight);
    const byL = withHsl.slice().sort((a, b) => a.l - b.l);
    const dark = byL[0], light = byL[byL.length - 1];
    const accent = withHsl.slice().sort((a, b) => (b.s * (.35 + b.weight)) - (a.s * (.35 + a.weight)))[0] || byW[0];
    let cloth = byW.find(c => c !== accent) || byW[0];
    let skin = withHsl.filter(c => c.h >= 4 && c.h <= 52 && c.s >= .1 && c.s <= .8 && c.l >= .22 && c.l <= .88).sort((a, b) => (b.weight * (1 - Math.abs(b.l - .55))) - (a.weight * (1 - Math.abs(a.l - .55))))[0];
    if (!skin) skin = withHsl.slice().sort((a, b) => Math.abs(a.l - .58) - Math.abs(b.l - .58))[0] || light;
    let armor = byW.find(c => c !== cloth && c !== accent && c !== dark) || byW[1] || cloth;
    if (armor === dark && byW[2]) armor = byW[2];
    let { r, g, b } = cloth; // 避免极端重复
    left: { }
    const clothHex = cloth.hex;
    const slots = {
      cloth: clothHex, vest: mixHex(darken(clothHex, .58), dark.hex, .35), armor: armor.hex,
      skin: skin.hex, accent: accent.hex, dark: dark.hex, light: light.hex,
      list: byW.map(c => c.hex).slice(0, 6)
    };
    if (slots.armor === slots.cloth && byW.length > 1) slots.armor = byW[1].hex;
    return slots;
  }

  function makePatternCanvas(cut, pal, size) {
    const S = size || 160; const cv = mkCanvas(S, S), cx = cv.getContext('2d');
    cx.fillStyle = darken(pal.cloth, .42); cx.fillRect(0, 0, S, S);
    // 把抠出的主体缩成 28×28 的“照片马赛克”，再最近邻放大 → 布面迷彩式纹理
    const N = 28, sm = mkCanvas(N, N), sx = sm.getContext('2d'); sx.imageSmoothingEnabled = true;
    const cw = cut.width, ch = cut.height; const m = Math.min(cw, ch); // 方形取景保留完整主体高度
    try { sx.filter = 'contrast(1.08) saturate(1.22) brightness(1.08)'; } catch (e) { }
    sx.drawImage(cut, (cw - m) / 2, 0, m, Math.min(ch, m), 0, 0, N, N);
    cx.imageSmoothingEnabled = false; cx.globalAlpha = .92; cx.drawImage(sm, 0, 0, S, S); cx.globalAlpha = 1;
    // 斜向色带 + 织纹：让照片纹理更像定制的布料/涂装
    const cols = [pal.accent, pal.armor, pal.cloth, pal.light, pal.dark];
    for (let i = 0; i < 9; i++) {
      cx.save(); cx.globalCompositeOperation = 'soft-light'; cx.globalAlpha = .34;
      cx.strokeStyle = cols[i % cols.length]; cx.lineWidth = 5 + (i % 4) * 5;
      cx.beginPath(); cx.moveTo(-20, (i * S) / 7 - 20); cx.lineTo(S + 20, (i * S) / 9 - 30 + S * .55); cx.stroke(); cx.restore();
    }
    cx.save(); cx.globalAlpha = .10; cx.fillStyle = '#000';
    for (let y = 0; y < S; y += 4) cx.fillRect(0, y, S, 1);
    for (let x = 0; x < S; x += 4) cx.fillRect(x, 0, 1, S);
    cx.restore();
    return cv;
  }

  /** 由抠图 + 主色生成 64×64 像素皮肤图集（标准 64×64 布局；正面朝向、脸部取上半身） */
  function makeBlockyAtlas(cut, pal) {
    const cv = mkCanvas(64, 64), cx = cv.getContext('2d'); cx.imageSmoothingEnabled = false;
    cx.clearRect(0, 0, 64, 64);
    const cw = cut.width, ch = cut.height;
    function sample(dst, nx, ny, nw, nh, tintHex, tintA) {
      const [dx, dy, dw, dh] = dst;
      cx.save(); cx.beginPath(); cx.rect(dx, dy, dw, dh); cx.clip(); cx.imageSmoothingEnabled = false;
      try { cx.filter = 'contrast(1.12) saturate(1.2)'; } catch (e) { }
      const sx0 = clamp(nx, 0, .999) * cw, sy0 = clamp(ny, 0, .999) * ch, sw = Math.max(1, Math.min(nw, 1 - nx) * cw), sh = Math.max(1, Math.min(nh, 1 - ny) * ch);
      cx.drawImage(cut, sx0, sy0, sw, sh, dx, dy, dw, dh);
      cx.restore();
      if (tintHex) { cx.save(); cx.globalCompositeOperation = 'source-atop'; cx.globalAlpha = tintA == null ? .2 : tintA; cx.fillStyle = tintHex; cx.fillRect(dx, dy, dw, dh); cx.restore(); }
    }
    function solid(dst, baseHex, altHex, seed) {
      const [dx, dy, dw, dh] = dst; const a = hexToRgb(baseHex), b = hexToRgb(altHex || baseHex);
      for (let y = 0; y < dh; y++) for (let x = 0; x < dw; x++) { const n = ((x * 13 + y * 7 + (seed || 0) * 5) % 5) / 5; const k = n * .55; cx.fillStyle = toHex(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k); cx.fillRect(dx + x, dy + y, 1, 1); }
    }
    // —— 头（8×8×8）：正面取主体顶部脸区；其余面取顶部边缘并压暗/调色
    sample(HEAD_FACES.front, .31, .025, .38, .20, null, 0);
    sample(HEAD_FACES.right, .31, .025, .09, .20, '#000', .16);
    sample(HEAD_FACES.left, .60, .025, .09, .20, '#000', .16);
    sample(HEAD_FACES.back, .31, .025, .38, .20, '#000', .34);
    solid(HEAD_FACES.top, mixHex(pal.dark, pal.vest, .35), pal.dark, 1);
    solid(HEAD_FACES.bottom, darken(pal.skin, .78), pal.dark, 2);
    // —— 身体（8×12×4）
    sample(BODY_FACES.front, .27, .225, .46, .33, null, 0);
    sample(BODY_FACES.back, .27, .225, .46, .33, '#000', .26);
    sample(BODY_FACES.right, .27, .225, .09, .33, '#000', .16);
    sample(BODY_FACES.left, .64, .225, .09, .33, '#000', .16);
    solid(BODY_FACES.top, pal.cloth, pal.armor, 3);
    solid(BODY_FACES.bottom, pal.vest, pal.dark, 4);
    // —— 双臂：角色右臂 = 画面左侧（纹理图集右臂），角色左臂 = 画面右侧（图集左臂）
    sample(ARM_R_FACES.front, .015, .24, .25, .34, null, 0);
    sample(ARM_R_FACES.back, .015, .24, .25, .34, '#000', .26);
    sample(ARM_R_FACES.right, .015, .24, .06, .34, '#000', .14);
    sample(ARM_R_FACES.left, .20, .24, .06, .34, '#000', .18);
    solid(ARM_R_FACES.top, pal.cloth, pal.armor, 5); solid(ARM_R_FACES.bottom, pal.skin, darken(pal.skin, .8), 6);
    sample(ARM_L_FACES.front, .735, .24, .25, .34, null, 0);
    sample(ARM_L_FACES.back, .735, .24, .25, .34, '#000', .26);
    sample(ARM_L_FACES.right, .925, .24, .06, .34, '#000', .18);
    sample(ARM_L_FACES.left, .735, .24, .06, .34, '#000', .14);
    solid(ARM_L_FACES.top, pal.cloth, pal.armor, 7); solid(ARM_L_FACES.bottom, pal.skin, darken(pal.skin, .8), 8);
    // —— 双腿：角色右腿 = 画面左侧（图集右腿），左腿 = 画面右侧（图集左腿）；越往下越暗，像裤脚/靴子
    sample(LEG_R_FACES.front, .265, .58, .21, .40, null, 0);
    sample(LEG_R_FACES.back, .265, .58, .21, .40, '#000', .28);
    sample(LEG_R_FACES.right, .265, .58, .06, .40, '#000', .16);
    sample(LEG_R_FACES.left, .45, .58, .05, .40, '#000', .18);
    solid(LEG_R_FACES.top, mixHex(pal.armor, pal.dark, .35), pal.dark, 9); solid(LEG_R_FACES.bottom, darken(pal.dark, .62), '#000000', 10);
    sample(LEG_L_FACES.front, .525, .58, .21, .40, null, 0);
    sample(LEG_L_FACES.back, .525, .58, .21, .40, '#000', .28);
    sample(LEG_L_FACES.right, .73, .58, .05, .40, '#000', .18);
    sample(LEG_L_FACES.left, .525, .58, .06, .40, '#000', .16);
    solid(LEG_L_FACES.top, mixHex(pal.armor, pal.dark, .35), pal.dark, 11); solid(LEG_L_FACES.bottom, darken(pal.dark, .62), '#000000', 12);
    // 裤脚阴影（底部 2 行压暗）
    cx.save(); cx.globalAlpha = .28; cx.fillStyle = '#000';
    cx.fillRect(LEG_R_FACES.front[0], LEG_R_FACES.front[1] + 10, 4, 2); cx.fillRect(LEG_L_FACES.front[0], LEG_L_FACES.front[1] + 10, 4, 2);
    cx.restore();
    return cv;
  }

  /** 通用像素统计（调色板） */
  function paletteFromRGBA(data, alphaTest) {
    const samples = []; const n = data.length / 4; const step = Math.max(1, Math.floor(n / 6400));
    for (let i = 0; i < n; i += step) { const o = i * 4; if (data[o + 3] < (alphaTest == null ? 128 : alphaTest)) continue; if (data[o] + data[o + 1] + data[o + 2] > 742) continue; samples.push([data[o], data[o + 1], data[o + 2]]); }
    if (!samples.length) { for (let i = 0; i < n; i += step) { const o = i * 4; if (data[o + 3] > 20) samples.push([data[o], data[o + 1], data[o + 2]]); } }
    return kmeansPalette(samples, 6);
  }

  /** 皮肤图集模式：直接从方块像素生成图集 + 调色板 + 纹理 */
  function analyzeAtlas(img, rawW, rawH) {
    const atlas = normalizeSkinAtlas(img); const ctx = atlas.getContext('2d', { willReadFrequently: true }); const id = ctx.getImageData(0, 0, 64, 64); const d = id.data;
    function avgRect(x, y, w, h) { let r = 0, g = 0, b = 0, n = 0; for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) { const o = (yy * 64 + xx) * 4; if (d[o + 3] > 40) { r += d[o]; g += d[o + 1]; b += d[o + 2]; n++; } } return n ? [r / n, g / n, b / n] : [128, 128, 128]; }
    let transparent = 0; for (let i = 3; i < d.length; i += 4) if (d[i] < 30) transparent++;
    // 调色板：只取基础层不透明像素
    const samples = []; for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) { const o = (y * 64 + x) * 4; if (d[o + 3] > 120) samples.push([d[o], d[o + 1], d[o + 2]]); }
    const clusters = kmeansPalette(samples, 6);
    const slots = semanticSlots(clusters);
    // 用真实身体区域校正语义色：上衣=身体正面、裤子=双腿正面、肤色=头正面最亮主色
    const cBody = avgRect(20, 20, 8, 12), cLegR = avgRect(4, 20, 4, 12), cLegL = avgRect(20, 52, 4, 12);
    let cr = avgRect(8, 8, 8, 8);
    if (transparent < 4096 * .2) { /* 不透明底：仍用取值 */ }
    const pants = [(cLegR[0] + cLegL[0]) / 2, (cLegR[1] + cLegL[1]) / 2, (cLegR[2] + cLegL[2]) / 2];
    slots.cloth = toHex(cBody[0], cBody[1], cBody[2]);
    slots.armor = toHex(pants[0], pants[1], pants[2]);
    // 头正面取“肤色”像素：暖色、较亮的簇
    const face = kmeansPalette((function () { const arr = []; for (let y = 8; y < 16; y++) for (let x = 8; x < 16; x++) { const o = (y * 64 + x) * 4; if (d[o + 3] > 120) arr.push([d[o], d[o + 1], d[o + 2]]); } return arr; })(), 4);
    let skinHex = slots.skin;
    if (face && face.length) { const warm = face.map(c => { const [h, s, l] = rgb2hsl(c.r, c.g, c.b); return Object.assign({}, c, { h, s, l }); }).filter(c => c.s > .08).sort((a, b) => b.weight - a.weight)[0]; if (warm) skinHex = warm.hex; }
    slots.skin = skinHex; slots.vest = mixHex(darken(slots.cloth, .58), slots.dark, .3);
    if (slots.accent === slots.cloth || slots.accent === slots.armor) { const alt = clusters.slice().sort((a, b) => { const ha = rgb2hsl(a.r, a.g, a.b), hb = rgb2hsl(b.r, b.g, b.b); return (hb[1] * (.3 + b.weight)) - (ha[1] * (.3 + a.weight)); })[0]; if (alt) slots.accent = alt.hex; }
    // 缩略图
    const thumbCv = mkCanvas(256, 256), th = thumbCv.getContext('2d'); th.fillStyle = '#0d1522'; th.fillRect(0, 0, 256, 256); th.imageSmoothingEnabled = false; th.drawImage(atlas, 0, 0, 64, 64, 0, 0, 256, 256);
    const cutCv = mkCanvas(160, 160), cc = cutCv.getContext('2d'); cc.imageSmoothingEnabled = false; cc.drawImage(atlas, 0, 0, 64, 64, 0, 0, 160, 160);
    // 纹理：像素图集放大成布面图案
    const texCv = mkCanvas(160, 160), tx = texCv.getContext('2d'); tx.fillStyle = darken(slots.cloth, .5); tx.fillRect(0, 0, 160, 160); tx.imageSmoothingEnabled = false; tx.globalAlpha = .9;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) tx.drawImage(atlas, 0, 0, 64, 64, i * 40 - (j % 2) * 8, j * 40, 40, 40);
    tx.globalAlpha = 1; tx.fillStyle = 'rgba(0,0,0,0.22)'; tx.fillRect(0, 0, 160, 160);
    return {
      atlasMode: true, palette: slots, swatches: slots.list || clusters.map(c => c.hex).slice(0, 6), rawW, rawH,
      thumbData: canvasToJpeg(thumbCv, .82), cutoutData: cutCv.toDataURL('image/png'), atlasData: atlas.toDataURL('image/png'), texData: canvasToJpeg(texCv, .8),
      stats: { fgRatio: 1, bbox: [0, 0, 64, 64], mode: '皮肤图集', transparentPx: transparent }
    };
  }

  /** 通用照片 / 截图模式 */
  function analyzePhoto(img, rawW, rawH) {
    const MAX = 384; const sc = Math.min(1, MAX / Math.max(rawW, rawH)); const W = Math.max(8, Math.round(rawW * sc)), H = Math.max(8, Math.round(rawH * sc));
    const cv = mkCanvas(W, H), cx = cv.getContext('2d', { willReadFrequently: true }); cx.imageSmoothingEnabled = true; cx.drawImage(img, 0, 0, W, H);
    const imgData = cx.getImageData(0, 0, W, H), d = imgData.data, N = W * H;
    const mask = new Uint8Array(N); let method = '纯色背景漫水抠图';
    // ---- 1) alpha 直出（带透明通道的 PNG 截图） ----
    let trans = 0; for (let i = 0; i < N; i++) if (d[i * 4 + 3] < 24) trans++;
    if (trans > N * .03) { for (let i = 0; i < N; i++) mask[i] = d[i * 4 + 3] > 40 ? 1 : 0; method = '透明通道抠图'; }
    else {
      // ---- 2) 边界主色模型 + 漫水填充 ----
      const bins = new Map(); const border = [];
      const add = (x, y) => { const i = y * W + x, o = i * 4; border.push([d[o], d[o + 1], d[o + 2]]); const key = ((d[o] >> 4) << 8) | ((d[o + 1] >> 4) << 4) | (d[o + 2] >> 4); let b = bins.get(key); if (!b) { b = { n: 0, r: 0, g: 0, b: 0 }; bins.set(key, b); } b.n++; b.r += d[o]; b.g += d[o + 1]; b.b += d[o + 2]; };
      const edge = Math.max(1, Math.round(Math.min(W, H) * .015));
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (x < edge || y < edge || x >= W - edge || y >= H - edge) add(x, y);
      const sorted = Array.from(bins.values()).sort((a, b) => b.n - a.n); const doms = []; let acc = 0;
      for (const b of sorted) { doms.push([b.r / b.n, b.g / b.n, b.b / b.n]); acc += b.n; if (acc >= border.length * .68 || doms.length >= 4) break; }
      let dev = 0; for (const p of border) { let md = Infinity; for (const c of doms) { const dd = (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2; if (dd < md) md = dd; } dev += Math.sqrt(md); } dev /= border.length;
      const tol = clamp(46 + dev * 1.6, 46, 128);
      const bgLike = (i) => { const o = i * 4; for (const c of doms) { const dd = Math.sqrt((d[o] - c[0]) ** 2 + (d[o + 1] - c[1]) ** 2 + (d[o + 2] - c[2]) ** 2); if (dd < tol) return true; } return false; };
      const bg = new Uint8Array(N); const q = new Int32Array(N); let qh = 0, qt = 0;
      const seed = (i) => { if (!bg[i] && bgLike(i)) { bg[i] = 1; q[qt++] = i; } };
      for (let x = 0; x < W; x++) { seed(x); seed((H - 1) * W + x); } for (let y = 0; y < H; y++) { seed(y * W); seed(y * W + W - 1); }
      while (qh < qt) { const i = q[qh++]; const x = i % W, y = (i / W) | 0; if (x > 0) seed(i - 1); if (x < W - 1) seed(i + 1); if (y > 0) seed(i - W); if (y < H - 1) seed(i + W); }
      let fg = 0; for (let i = 0; i < N; i++) { mask[i] = (!bg[i] && d[i * 4 + 3] > 16) ? 1 : 0; fg += mask[i]; }
      // 兜底：背景太花或主体太小/太大 → 中央显著性（与边界均色的距离 + 中心椭圆先验）
      if (fg < N * .025 || fg > N * .965) {
        method = '中央显著性分割';
        let br = 0, bgc = 0, bb = 0; for (const p of border) { br += p[0]; bgc += p[1]; bb += p[2]; } br /= border.length; bgc /= border.length; bb /= border.length;
        const hist = new Uint32Array(442); const dist = new Float32Array(N); const cxp = W * .5, cyp = H * .46;
        for (let i = 0; i < N; i++) { const o = i * 4; const dd = Math.sqrt((d[o] - br) ** 2 + (d[o + 1] - bgc) ** 2 + (d[o + 2] - bb) ** 2); const x = i % W, y = (i / W) | 0; const e = Math.sqrt(((x - cxp) / (W * .56)) ** 2 + ((y - cyp) / (H * .58)) ** 2); const v = dd * (e < 1 ? 1 : .45); dist[i] = v; hist[Math.min(441, Math.round(v / 2))]++; }
        let total = N, sum = 0; for (let i = 0; i < 442; i++) sum += i * hist[i]; let wB = 0, sumB = 0, best = -1, thr = 70;
        for (let i = 0; i < 442; i++) { wB += hist[i]; if (!wB) continue; const wF = total - wB; if (!wF) break; sumB += i * hist[i]; const mB = sumB / wB, mF = (sum - sumB) / wF; const between = wB * wF * (mB - mF) * (mB - mF); if (between > best) { best = between; thr = i; } }
        const t = Math.max(22, thr * 2); for (let i = 0; i < N; i++) mask[i] = dist[i] > t ? 1 : 0;
      }
    }
    // ---- 3) 连通域：保留主体（最大块 + 体量≥12% 的同伴），填小洞 ----
    const comp = new Int32Array(N).fill(-1); const sizes = []; const q2 = new Int32Array(N);
    for (let s = 0; s < N; s++) {
      if (!mask[s] || comp[s] >= 0) continue; const idc = sizes.length; let h = 0, t = 0; q2[t++] = s; comp[s] = idc;
      while (h < t) { const i = q2[h++]; const x = i % W, y = (i / W) | 0; if (x > 0 && mask[i - 1] && comp[i - 1] < 0) { comp[i - 1] = idc; q2[t++] = i - 1; } if (x < W - 1 && mask[i + 1] && comp[i + 1] < 0) { comp[i + 1] = idc; q2[t++] = i + 1; } if (y > 0 && mask[i - W] && comp[i - W] < 0) { comp[i - W] = idc; q2[t++] = i - W; } if (y < H - 1 && mask[i + W] && comp[i + W] < 0) { comp[i + W] = idc; q2[t++] = i + W; } }
      sizes.push(t);
    }
    let maxS = 0; for (const s of sizes) if (s > maxS) maxS = s;
    const keep = new Uint8Array(sizes.length); for (let i = 0; i < sizes.length; i++) keep[i] = (sizes[i] === maxS || sizes[i] >= Math.max(24, maxS * .14)) ? 1 : 0;
    for (let i = 0; i < N; i++) mask[i] = (comp[i] >= 0 && keep[comp[i]]) ? 1 : 0;
    // 填洞：从边界对非主体区域漫水，灌不到的非主体 = 内部孔洞
    const out = new Uint8Array(N); let hh = 0, tt = 0; const q3 = new Int32Array(N);
    const push = (i) => { if (!mask[i] && !out[i]) { out[i] = 1; q3[tt++] = i; } };
    for (let x = 0; x < W; x++) { push(x); push((H - 1) * W + x); } for (let y = 0; y < H; y++) { push(y * W); push(y * W + W - 1); }
    while (hh < tt) { const i = q3[hh++]; const x = i % W, y = (i / W) | 0; if (x > 0) push(i - 1); if (x < W - 1) push(i + 1); if (y > 0) push(i - W); if (y < H - 1) push(i + W); }
    let fgCount = 0, x0 = W, y0 = H, x1 = 0, y1 = 0;
    for (let i = 0; i < N; i++) { if (!out[i]) mask[i] = 1; if (mask[i]) { fgCount++; const x = i % W, y = (i / W) | 0; if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; } }
    if (!fgCount || x1 < x0) { x0 = 0; y0 = 0; x1 = W - 1; y1 = H - 1; for (let i = 0; i < N; i++) mask[i] = 1; fgCount = N; method = '整图转换'; }
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
    // ---- 4) 抠图（带 1px 羽化） + 裁切 ----
    const masked = mkCanvas(W, H); const mx = masked.getContext('2d'); const mdata = mx.createImageData(W, H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x, o = i * 4; let a = 255; const m = mask[i]; if (m) { // 边缘羽化：只对贴近背景的主体边缘降低一点 alpha
        if (x === 0 || y === 0 || x === W - 1 || y === H - 1 || !mask[i - 1] || !mask[i + 1] || !mask[i - W] || !mask[i + W]) a = 205; } else a = 0;
      mdata.data[o] = d[o]; mdata.data[o + 1] = d[o + 1]; mdata.data[o + 2] = d[o + 2]; mdata.data[o + 3] = a; }
    mx.putImageData(mdata, 0, 0);
    // 主色：只取主体内部像素（去羽化边缘）
    const samples = []; const st2 = Math.max(1, Math.floor(fgCount / 7000));
    for (let i = 0, c = 0; i < N; i++) if (mask[i]) { if ((c++ % st2) === 0) { const o = i * 4; if (d[o] + d[o + 1] + d[o + 2] < 735) samples.push([d[o], d[o + 1], d[o + 2]]); } }
    if (samples.length < 20) { for (let i = 0; i < N; i++) { const o = i * 4; if (mask[i] && d[o] + d[o + 1] + d[o + 2] < 735) samples.push([d[o], d[o + 1], d[o + 2]]); } }
    const clusters = kmeansPalette(samples.length ? samples : [[128, 128, 128]], 6);
    const pal = semanticSlots(clusters);
    // 裁切主体：输出最长边 ≤ 256
    const pad = Math.max(2, Math.round(Math.max(bw, bh) * .025)); const cx0 = Math.max(0, x0 - pad), cy0 = Math.max(0, y0 - pad), cx1 = Math.min(W - 1, x1 + pad), cy1 = Math.min(H - 1, y1 + pad); const cw = cx1 - cx0 + 1, ch = cy1 - cy0 + 1;
    const CS = 256; const cs = Math.min(1, CS / Math.max(cw, ch)); const ow = Math.max(8, Math.round(cw * cs)), oh = Math.max(8, Math.round(ch * cs));
    const cut = mkCanvas(ow, oh), cutx = cut.getContext('2d'); cutx.imageSmoothingEnabled = true; cutx.imageSmoothingQuality = 'high'; cutx.drawImage(masked, cx0, cy0, cw, ch, 0, 0, ow, oh);
    // 缩略图（原图 ≤ 192）
    const ts = Math.min(1, 192 / Math.max(rawW, rawH)); const thCv = mkCanvas(Math.max(8, Math.round(rawW * ts)), Math.max(8, Math.round(rawH * ts))); thCv.getContext('2d').drawImage(img, 0, 0, thCv.width, thCv.height);
    // 方块图集 + 纹理
    const atlasCv = makeBlockyAtlas(cut, pal); const texCv = makePatternCanvas(cut, pal, 160);
    // 抠图预览 ≤ 160
    const cutPrev = mkCanvas(160, Math.max(8, Math.round(160 * oh / ow))), cpx = cutPrev.getContext('2d'); cpx.imageSmoothingEnabled = true; cpx.drawImage(cut, 0, 0, cutPrev.width, cutPrev.height);
    return {
      atlasMode: false, palette: pal, swatches: pal.list, rawW, rawH,
      thumbData: canvasToJpeg(thCv, .8), cutoutData: cutPrev.toDataURL('image/png'), atlasData: atlasCv.toDataURL('image/png'), texData: canvasToJpeg(texCv, .8),
      stats: { fgRatio: +(fgCount / N).toFixed(3), bbox: [Math.round(x0 / sc), Math.round(y0 / sc), Math.round(bw / sc), Math.round(bh / sc)], mode: method, scale: sc }
    };
  }

  function analyzeImage(img) {
    const rawW = img.naturalWidth || img.width, rawH = img.naturalHeight || img.height;
    if (!rawW || !rawH) throw new Error('图片尺寸无效');
    if (isLikelySkinAtlas(img)) return analyzeAtlas(img, rawW, rawH);
    return analyzePhoto(img, rawW, rawH);
  }

  // =====================================================================
  // 3. 干员库状态（localStorage）
  // =====================================================================
  let gallery = [], activeId = '', ai = { on: true, chance: 35 };
  (function loadStore() {
    try { const a = JSON.parse(store.get(K_OPS) || '[]'); if (Array.isArray(a)) gallery = a.filter(o => o && o.id && o.name && o.palette && (o.atlas || o.tex)); } catch (e) { gallery = []; }
    activeId = store.get(K_ACTIVE) || '';
    try { const s = JSON.parse(store.get(K_AI) || 'null'); if (s && typeof s === 'object') { ai.on = s.on !== false && s.on !== 0; ai.chance = clamp(Number(s.chance == null ? 35 : s.chance), 0, 100); } } catch (e) { }
    if (activeId && !gallery.some(o => o.id === activeId)) activeId = '';
  })();
  function saveOps() { return store.set(K_OPS, JSON.stringify(gallery)); }
  function saveActive() { if (activeId) store.set(K_ACTIVE, activeId); else store.del(K_ACTIVE); }
  function saveAi() { store.set(K_AI, JSON.stringify({ on: !!ai.on, chance: ai.chance })); }
  function findOp(id) { for (const o of gallery) if (o.id === id) return o; return null; }
  function activeOp() { return activeId ? findOp(activeId) : null; }
  function cleanName(s) { return String(s == null ? '' : s).replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 16); }
  function newId() { return 'op' + Date.now().toString(36) + Math.floor(Math.random() * 46656).toString(36); }

  // =====================================================================
  // 4. 纹理与材质
  // =====================================================================
  const texCache = new Map();
  function getAtlasTexture(op) {
    const key = op.id + '|atlas'; if (texCache.has(key)) return texCache.get(key);
    const tex = new T.TextureLoader().load(op.atlas, function (t) { t.magFilter = T.NearestFilter; t.minFilter = T.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true; });
    tex.magFilter = T.NearestFilter; tex.minFilter = T.NearestFilter; tex.generateMipmaps = false; tex.colorSpace = T.SRGBColorSpace || tex.colorSpace; tex.name = 'b2mc_atlas_' + op.id;
    texCache.set(key, tex); return tex;
  }
  function getPatternTexture(op) {
    const key = op.id + '|tex'; if (texCache.has(key)) return texCache.get(key);
    const tex = new T.TextureLoader().load(op.tex, function (t) { t.needsUpdate = true; });
    tex.wrapS = tex.wrapT = T.RepeatWrapping; tex.repeat.set(2, 2); tex.colorSpace = T.SRGBColorSpace || tex.colorSpace; tex.anisotropy = 4; tex.name = 'b2mc_tex_' + op.id;
    texCache.set(key, tex); return tex;
  }
  function dropTextures(opId) { for (const k of ['atlas', 'tex']) { const t = texCache.get(opId + '|' + k); if (t) { try { t.dispose(); } catch (e) { } texCache.delete(opId + '|' + k); } } }

  // =====================================================================
  // 5. 方块化造型（Minecraft 风格比例：头8×8×8 身8×12×4 四肢4×12×4，总高 1.8m）
  // =====================================================================
  const PX = 1.8 / 32, PH = PX * 8, PB = PX * 12, PW = PX * 8, PD = PX * 4;
  let _blockyGeos = null;
  function partGeo(w, h, d, faces) {
    const g = new T.BoxGeometry(w, h, d); const uv = g.attributes.uv; const order = ['right', 'left', 'top', 'bottom', 'front', 'back'];
    for (let f = 0; f < 6; f++) {
      const r = faces[order[f]]; const u0 = r[0] / 64, u1 = (r[0] + r[2]) / 64, vT = 1 - r[1] / 64, vB = 1 - (r[1] + r[3]) / 64; const b = f * 4;
      uv.setXY(b, u0, vT); uv.setXY(b + 1, u1, vT); uv.setXY(b + 2, u1, vB); uv.setXY(b + 3, u0, vB);
    }
    uv.needsUpdate = true; g.computeBoundingBox(); g.computeBoundingSphere(); return g;
  }
  function getBlockyGeos() {
    if (_blockyGeos) return _blockyGeos;
    _blockyGeos = { head: partGeo(PH, PH, PH, HEAD_FACES), body: partGeo(PW, PB, PD, BODY_FACES), armR: partGeo(PD, PB, PD, ARM_L_FACES), armL: partGeo(PD, PB, PD, ARM_R_FACES), legR: partGeo(PD, PB, PD, LEG_L_FACES), legL: partGeo(PD, PB, PD, LEG_R_FACES) };
    return _blockyGeos;
  }
  const markerMats = {};
  function markerMaterial(team) {
    const k = team === 0 ? 'ally' : 'enemy'; if (markerMats[k]) return markerMats[k];
    const cv = mkCanvas(64, 64), c = cv.getContext('2d'); const grd = c.createRadialGradient(32, 32, 2, 32, 32, 30); const col = team === 0 ? '90,210,255' : '255,95,95';
    grd.addColorStop(0, 'rgba(' + col + ',1)'); grd.addColorStop(.35, 'rgba(' + col + ',.8)'); grd.addColorStop(1, 'rgba(' + col + ',0)'); c.fillStyle = grd; c.fillRect(0, 0, 64, 64);
    c.fillStyle = '#fff'; c.beginPath(); c.moveTo(32, 6); c.lineTo(54, 42); c.lineTo(10, 42); c.closePath(); c.fill();
    const tx = new T.CanvasTexture(cv); tx.colorSpace = T.SRGBColorSpace || tx.colorSpace; const m = new T.SpriteMaterial({ map: tx, transparent: true, depthWrite: false, opacity: .92 }); markerMats[k] = m; return m;
  }

  // —— 方块人动作：真正的 AnimationClip + AnimationMixer，全部驱动肢体 Group 的旋转 / 位移 ——
  const D2R = Math.PI / 180;
  function quat(x, y, z) { // degrees → Quaternion (XYZ)
    const q = new T.Quaternion(); q.setFromEuler(new T.Euler((x || 0) * D2R, (y || 0) * D2R, (z || 0) * D2R, 'XYZ')); return q;
  }
  function qTrack(node, times, quats) { const a = []; for (const q of quats) a.push(q.x, q.y, q.z, q.w); return new T.QuaternionKeyframeTrack(node + '.quaternion', times, a); }
  function vecTrack(node, times, vecs) { const a = []; for (const v of vecs) a.push(v[0], v[1], v[2]); return new T.VectorKeyframeTrack(node + '.position', times, a); }
  function qSeq(fn, times, sn) { const out = []; for (let i = 0; i < sn.length; i++) out.push(quat(fn.x ? fn.x(sn[i], i) : 0, fn.y ? fn.y(sn[i], i) : 0, fn.z ? fn.z(sn[i], i) : 0)); return out; }
  function buildBlockyClip(kind) {
    const dur = kind === 'walk' ? .86 : kind === 'run' ? .58 : kind === 'jump' ? .84 : kind === 'crouch' ? 1.5 : kind === 'prone' ? 1.5 : kind === 'dance' ? 5.2 : 2.8;
    const N = kind === 'jump' ? 8 : kind === 'dance' ? 52 : kind === 'idle' ? 28 : 24; const times = []; for (let i = 0; i <= N; i++) times.push(dur * i / N);
    const tr = []; const hipBase = PB; const sn = []; for (let i = 0; i <= N; i++) sn.push(i / N);
    const SW = Math.sin, TAU = Math.PI * 2;
    const cyc = (fn) => sn.map(p => fn(p));
    let hipPos = null, hips = null, torso = null, head = null, armL = null, armR = null, legL = null, legR = null;
    if (kind === 'idle') {
      hipPos = cyc(p => [SW(TAU * p) * .004, hipBase + SW(TAU * p * 2) * .008, 0]);
      hips = cyc(p => quat(0, SW(TAU * p) * 2, 0));
      torso = cyc(p => quat(SW(TAU * p * 2 + .4) * 1.6, SW(TAU * p) * 2.4, SW(TAU * p) * 1.2));
      head = cyc(p => quat(SW(TAU * p * 2) * 3 + 1.5, SW(TAU * p) * 16, SW(TAU * p + 1.1) * 3));
      armL = cyc(p => quat(SW(TAU * p) * 2.5, 0, -3 - SW(TAU * p) * 1.6)); armR = cyc(p => quat(-SW(TAU * p) * 2.5, 0, 3 + SW(TAU * p) * 1.6));
      legL = cyc(() => quat(0, 0, -1.2)); legR = cyc(() => quat(0, 0, 1.2));
    } else if (kind === 'walk') {
      const t = p => TAU * p, s = p => SW(t(p));
      hipPos = cyc(p => [0, hipBase + Math.abs(s(p)) * .022, 0]);
      hips = cyc(p => quat(0, s(p) * 3.5, 0));
      torso = cyc(p => quat(3, -s(p) * 7, s(p) * 1.2));
      head = cyc(p => quat(-2 + Math.abs(s(p)) * 1.5, s(p) * 3.5, 0));
      legL = cyc(p => quat(s(p) * 33, 0, -1)); legR = cyc(p => quat(-s(p) * 33, 0, 1));
      armL = cyc(p => quat(-s(p) * 31, 0, -5)); armR = cyc(p => quat(s(p) * 31, 0, 5));
    } else if (kind === 'run') {
      const t = p => TAU * p, s = p => SW(t(p));
      hipPos = cyc(p => [0, hipBase + Math.abs(s(p)) * .05, 0]);
      hips = cyc(p => quat(6, s(p) * 6, 0));
      torso = cyc(p => quat(13 + s(2 * p) * 2.5, -s(p) * 10, s(p) * 2));
      head = cyc(p => quat(-11, s(p) * 5, 0));
      legL = cyc(p => quat(s(p) * 64, 0, -2)); legR = cyc(p => quat(-s(p) * 64, 0, 2));
      armL = cyc(p => quat(-s(p) * 58 - 6, 0, -7)); armR = cyc(p => quat(s(p) * 58 - 6, 0, 7));
    } else if (kind === 'jump') {
      const K = [0, .18, .42, .62, .8, 1]; const T2 = K.map(k => k * dur);
      hipPos = [[0, hipBase, 0], [0, hipBase + .10, 0], [0, hipBase + .17, 0], [0, hipBase + .14, 0], [0, hipBase + .04, 0], [0, hipBase, 0]];
      hips = K.map((k, i) => quat(i === 1 ? -4 : i === 2 ? 2 : 0, 0, 0));
      torso = K.map((k, i) => quat(i === 1 || i === 2 ? -7 : i === 3 ? 8 : 0, 0, 0));
      head = K.map((k, i) => quat(i === 1 || i === 2 ? -9 : 0, 0, 0));
      armL = [quat(0, 0, -3), quat(-120, 0, -18), quat(-165, 0, -24), quat(-158, 0, -22), quat(-70, 0, -14), quat(0, 0, -3)];
      armR = [quat(0, 0, 3), quat(-120, 0, 18), quat(-165, 0, 24), quat(-158, 0, 22), quat(-70, 0, 14), quat(0, 0, 3)];
      legL = [quat(0, 0, 0), quat(-24, 0, -6), quat(-40, 0, -8), quat(-34, 0, -8), quat(-8, 0, -4), quat(0, 0, 0)];
      legR = [quat(0, 0, 0), quat(-14, 0, 6), quat(-24, 0, 8), quat(-20, 0, 8), quat(-4, 0, 4), quat(0, 0, 0)];
      const add = (n, t, q) => tr.push(qTrack(n, t, q)); const addv = (n, t, v) => tr.push(vecTrack(n, t, v));
      addv('hips', T2, hipPos); add('hips', T2, hips); add('torso', T2, torso); add('head', T2, head); add('armL', T2, armL); add('armR', T2, armR); add('legL', T2, legL); add('legR', T2, legR);
      return new T.AnimationClip('jump_b2mc', dur, tr);
    } else if (kind === 'crouch') {
      const s = p => SW(TAU * p);
      hipPos = cyc(p => [0, hipBase * .852 + s(p) * .006, -.30]);
      hips = cyc(p => quat(0, 0, 0));
      torso = cyc(p => quat(24 + s(p) * 1.4, s(p * .5) * 2, 0));
      head = cyc(p => quat(-23 + s(p) * 1.2, s(p) * 4, 0));
      armL = cyc(p => quat(-36 + s(p) * 3, 0, -8)); armR = cyc(p => quat(-43 - s(p) * 3, 0, 8));
      legL = cyc(p => quat(-31.5, 0, -2)); legR = cyc(p => quat(-31.5, 0, 2));
    } else if (kind === 'prone') {
      const s = p => SW(TAU * p);
      hipPos = cyc(p => [0, .135 + s(p) * .005, -.28]);
      hips = cyc(p => quat(84, 0, 0));
      torso = cyc(p => quat(-4 + s(p) * 1.2, 0, 0));
      head = cyc(p => quat(-48, s(p) * 4, 0));
      armL = cyc(p => quat(-150, 0, -20)); armR = cyc(p => quat(-150, 0, 20));
      legL = cyc(p => quat(-6, 0, -5)); legR = cyc(p => quat(-6, 0, 5));
    } else if (kind === 'dance') {
      const t = p => TAU * p, s = p => SW(t(p)), b = p => SW(t(p) * 2), b2 = p => SW(t(p) * 4), c = p => Math.cos(t(p) * 2);
      hipPos = cyc(p => [s(p) * .065, hipBase + Math.abs(b(p)) * .045, 0]);
      hips = cyc(p => quat(0, s(p) * 12, s(p) * 11));
      torso = cyc(p => quat(b2(p) * 5, -s(p) * 20, s(p) * 12));
      head = cyc(p => quat(b2(p) * 11, s(p) * 17, s(p) * 10));
      armL = cyc(p => quat(-82 + b2(p) * 72, 0, -36 - c(p) * 20)); armR = cyc(p => quat(-82 - b2(p) * 72, 0, 36 + c(p) * 20));
      legL = cyc(p => quat(Math.max(0, b(p)) * 30, 0, -6)); legR = cyc(p => quat(Math.max(0, -b(p)) * 30, 0, 6));
    }
    if (hipPos) tr.push(vecTrack('hips', times, hipPos));
    if (hips) tr.push(qTrack('hips', times, hips)); if (torso) tr.push(qTrack('torso', times, torso)); if (head) tr.push(qTrack('head', times, head));
    if (armL) tr.push(qTrack('armL', times, armL)); if (armR) tr.push(qTrack('armR', times, armR)); if (legL) tr.push(qTrack('legL', times, legL)); if (legR) tr.push(qTrack('legR', times, legR));
    return new T.AnimationClip(kind + '_b2mc', dur, tr);
  }
  let _blockyClips = null;
  function getBlockyClips() { if (_blockyClips) return _blockyClips; const c = {}; for (const k of ['idle', 'walk', 'run', 'jump', 'crouch', 'prone', 'dance']) c[k] = buildBlockyClip(k); _blockyClips = c; return c; }

  function makeActions(root, clips, rig, danceOffset, danceRate) {
    const mixer = new T.AnimationMixer(root); const actions = {};
    for (const k in clips) { const a = mixer.clipAction(clips[k]); a.loop = k === 'jump' ? T.LoopOnce : T.LoopRepeat; a.clampWhenFinished = k === 'jump'; actions[k] = a; }
    rig.mixer = mixer; rig.actions = actions; rig.current = null; rig.currentAction = null; rig.danceOffset = danceOffset || 0; rig.danceRate = danceRate || 1; rig.danceOffset = danceOffset || 0;
    return rig;
  }

  function buildBlockyRig(op, opts) {
    opts = opts || {};
    const team = opts.team === 1 ? 1 : 0; const GE = getBlockyGeos();
    const root = new T.Group(); root.name = 'b2mc_blocky_root';
    const hips = new T.Group(); hips.name = 'hips'; hips.position.set(0, hipBaseY(), 0); root.add(hips);
    const torso = new T.Group(); torso.name = 'torso'; hips.add(torso);
    const head = new T.Group(); head.name = 'head'; head.position.set(0, PB + PB * .0 + PB, 0);
    // 头枢轴：脖子（躯干顶 = PB），头方块中心在 +PH/2
    head.position.set(0, PB, 0); torso.add(head);
    const armL = new T.Group(); armL.name = 'armL'; armL.position.set(-(PW / 2 + PD / 2), PB, 0); torso.add(armL);
    const armR = new T.Group(); armR.name = 'armR'; armR.position.set((PW / 2 + PD / 2), PB, 0); torso.add(armR);
    const legL = new T.Group(); legL.name = 'legL'; legL.position.set(-PD / 2, 0, 0); hips.add(legL);
    const legR = new T.Group(); legR.name = 'legR'; legR.position.set(PD / 2, 0, 0); hips.add(legR);
    const mat = new T.MeshStandardMaterial({ map: getAtlasTexture(op), roughness: .84, metalness: .02, emissive: new T.Color(0x15130f), emissiveIntensity: .22 }); mat.name = 'b2mc_atlas';
    function part(parent, geo, x, y, z) { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = false; m.userData.b2part = geo === GE.head ? 'head' : geo === GE.body ? 'body' : ''; parent.add(m); return m; }
    const meshHead = part(head, GE.head, 0, PH / 2, 0), meshBody = part(torso, GE.body, 0, PB / 2, 0);
    part(armL, GE.armL, 0, -PB / 2, 0); part(armR, GE.armR, 0, -PB / 2, 0); part(legL, GE.legL, 0, -PB / 2, 0); part(legR, GE.legR, 0, -PB / 2, 0);
    meshHead.userData.b2part = 'head'; meshBody.userData.b2part = 'body';
    root.userData.b2parts = { head: meshHead, body: meshBody, armL: armL.children[0], armR: armR.children[0], legL: legL.children[0], legR: legR.children[0] };
    // gun
    let gun = null;
    if (!opts.danceOnly) {
      try { if (opts.makeGun) gun = opts.makeGun(opts.weaponId || 'm4'); else if (I && I.createWeaponModel) gun = I.createWeaponModel(opts.weaponId || 'm4'); } catch (e) { gun = null; }
      if (!gun) { gun = new T.Group(); const gm = new T.MeshStandardMaterial({ color: 0x262b31, roughness: .45, metalness: .5 }); const b1 = new T.Mesh(new T.BoxGeometry(.07, .09, .5), gm); b1.position.set(0, 0, .12); gun.add(b1); const b2 = new T.Mesh(new T.BoxGeometry(.05, .16, .08), gm); b2.position.set(0, -.1, .06); gun.add(b2); }
      try { if (I && I.mergeStaticParts) { /* 枪模已是合并好的，直接挂载 */ } } catch (e) { }
      gun.scale.setScalar(.62); gun.position.set(.25, 1.10, .34); gun.rotation.y = Math.PI; gun.traverse(o => { if (o.isMesh) { o.castShadow = true; } }); root.add(gun);
    }
    const marker = new T.Sprite(markerMaterial(team)); marker.position.set(0, 2.06, 0); marker.scale.set(.42, .42, 1); root.add(marker);
    const dummyBody = new T.Object3D(), dummyL = new T.Object3D(), dummyR = new T.Object3D();
    root.userData.legs = [dummyL, dummyR]; root.userData.body = dummyBody; root.userData.gun = gun; root.userData.marker = marker;
    const bones = [hips, torso, head, armL, armR, legL, legR];
    const clips = getBlockyClips();
    const uid = R.hashName((opts.name || '') + '|' + (op.id || '') + '|' + (team));
    const rig = { root, bones, variant: ((opts.variant != null ? opts.variant : 0) & 3), skin: 'b2op:' + op.id, variantName: op.name || '自定义干员', clips, isMVP: !!opts.danceOnly, team, name: opts.name || op.name || '自定义干员', skeletonSpec: ['hips', 'torso', 'head', 'armL', 'armR', 'legL', 'legR'], danceOffset: (uid % 600) / 100, danceRate: .94 + ((uid >> 4) % 8) * .03, operatorId: op.id, operatorName: op.name, operatorStyle: 'blocky', b2custom: true, kind: 'b2custom-blocky' };
    makeActions(root, clips, rig, rig.danceOffset, rig.danceRate);
    root.userData.v26Rig = rig; root.userData.v26Mc = true; root.userData.v26CustomOp = op.id; root.userData.v26CustomName = op.name || ''; root.userData.v26CustomStyle = 'blocky'; root.userData.b2custom = true; root.userData.b2style = 'blocky';
    try { R.playAction(rig, 'idle', 0); } catch (e) { }
    return root;
  }
  function hipBaseY() { return PB; } // 髋部枢轴在腿顶 = 0.675m

  /** 写实骨骼换肤：仍由原 15 骨、原 7 段动画驱动；只把布料/护甲/肤色/点缀映射为图片提取的主色与纹理 */
  function applyRealisticMaterial(root, op) {
    const pal = op.palette, tex = getPatternTexture(op); const seen = new Set();
    root.traverse(o => {
      if (!o.isMesh) return; const m = o.material; if (!m || Array.isArray(m) || seen.has(m)) return; seen.add(m);
      let hex = 0; try { hex = m.color.getHex(); } catch (e) { return; }
      if (hex === 0x242833) { m.map = tex; m.color.set(0xffffff); m.roughness = .74; m.metalness = .06; m.needsUpdate = true; m.name = 'b2mc_cloth'; }
      else if (hex === 0x13161e) { m.map = tex; m.color.set(0xbfc6d2); m.roughness = .8; m.metalness = .12; m.needsUpdate = true; m.name = 'b2mc_vest'; }
      else if (hex === 0x3c4254) { m.map = tex; m.color.set(0xe8e8e8); m.roughness = .42; m.metalness = .38; try { m.emissive = new T.Color(pal.accent); m.emissiveIntensity = .06; } catch (e) { } m.needsUpdate = true; m.name = 'b2mc_armor'; }
      else if (hex === 0x9a7a65) { m.color.set(pal.skin); m.roughness = .72; m.name = 'b2mc_skin'; }
      else if (hex === 0x8f7dff) { m.color.set(pal.accent); try { m.emissive = new T.Color(pal.accent); m.emissiveIntensity = .38; } catch (e) { } m.name = 'b2mc_accent'; }
    });
  }
  function buildRealisticCustomRig(op, opts) {
    const o = Object.assign({}, opts || {}); delete o.customOpId; delete o.operatorId; delete o.b2op; delete o.mc; delete o.operator;
    o.skinId = 'obsidian'; o.useActiveSkin = false;
    const root = origBuildRig(o);
    try { applyRealisticMaterial(root, op); } catch (e) { console.warn('[B2MC] recolor', e); }
    const rig = root.userData.v26Rig; if (rig) { rig.operatorId = op.id; rig.operatorName = op.name; rig.operatorStyle = 'realistic'; rig.b2custom = true; rig.kind = 'b2custom-realistic'; rig.skin = 'b2op:' + op.id; }
    root.userData.v26Mc = false; root.userData.v26CustomOp = op.id; root.userData.v26CustomName = op.name || ''; root.userData.v26CustomStyle = 'realistic'; root.userData.b2custom = true; root.userData.b2style = 'realistic';
    return root;
  }
  function buildCustomRig(op, opts) {
    if (!op) return origBuildRig(opts || {});
    if (op.style === 'blocky') return buildBlockyRig(op, opts); return buildRealisticCustomRig(op, opts);
  }

  /** 让 R.addBunnyEars 在方块人上也能正确戴兔耳（结算 MVP 用） */
  function addBlockyBunnyEars(root, tint) {
    const rig = root.userData.v26Rig; const head = rig && rig.bones && rig.bones.find(b => b.name === 'head'); if (!head || head.userData.v26Ears) return; head.userData.v26Ears = true;
    const cot = tint || 0x8fd8ff; const mEar = new T.MeshStandardMaterial({ color: 0xf2f2ee, roughness: .78, metalness: .02, emissive: 0x333333, emissiveIntensity: .25 }); const mIn = new T.MeshStandardMaterial({ color: 0xf29bb0, roughness: .85, metalness: 0 }); const mBand = new T.MeshStandardMaterial({ color: cot, roughness: .4, metalness: .35, emissive: new T.Color(cot), emissiveIntensity: .4 });
    const add = (geo, mat, x, y, z, sx, sy, sz, rz) => { const q = new T.Mesh(geo, mat); q.position.set(x, y, z); q.scale.set(sx, sy, sz); if (rz) q.rotation.z = rz; q.castShadow = true; head.add(q); return q; };
    const box = new T.BoxGeometry(1, 1, 1), cap = new T.CapsuleGeometry(.5, 1, 4, 8);
    // 方块头：头顶在 head 局部 y = PH(0.45) 处
    add(box, mBand, 0, PH + .012, 0, .34, .04, .18, 0);
    for (const sx of [-1, 1]) { add(cap, mEar, sx * .105, PH + .17, 0, .085, .27, .06, sx * -.16); add(cap, mIn, sx * .105, PH + .175, .025, .04, .19, .028, sx * -.16); }
  }

  // 保存原始函数引用（我们的包装器一律调用它们，避免递归）
  let origBuildRig = R.buildRig, origCreateSoldier = R.createSoldier, origCreatePlayerRig = R.createPlayerRig, origUpdateAll = R.updateAll, origShowMVP = V.showMVP, origBeforeRender = V.beforeRender, origAddBunnyEars = R.addBunnyEars;

  // =====================================================================
  // 6. 游戏接入：玩家 / AI / 部署 / MVP / 第一人称手臂
  // =====================================================================
  let pendingDeploy = null, pendingMVP = null; const deployRoots = new Set(); const aiAssign = new Map(); const botTrack = new WeakMap(); let lastState = (G && G.state) || 'LOBBY';
  const hookInfo = { player: 0, soldier: 0, aiCustomHits: 0, deployCaptured: 0, mvpCustom: 0, updateAll: true };

  function pickAiOp(bot) {
    if (!ai.on || !gallery.length || !(ai.chance > 0)) return null;
    const key = String(bot.name || '') + '|' + (bot.team === 1 ? 1 : 0);
    const h = R.hashName(key + ':b2mc') >>> 0;
    if ((h % 100) >= ai.chance) return null;
    return gallery[(h >>> 8) % gallery.length];
  }
  function opForCombatant(c) {
    if (!c) return null;
    if (c.isPlayer) return activeOp();
    const rec = aiAssign.get(c.name); if (rec) { const op = findOp(rec); if (op) return op; }
    const u = c.root && c.root.userData; if (u && u.v26CustomOp) return findOp(u.v26CustomOp);
    return null;
  }

  R.createPlayerRig = function () {
    try {
      const op = activeOp();
      if (op) { hookInfo.player++; const root = buildCustomRig(op, { team: 0, name: '苍鹰 01', weaponId: 'm4', variant: 1, danceOnly: false, isPlayer: true }); root.userData.v26PlayerRig = true; root.visible = false; return root; }
    } catch (e) { console.warn('[B2MC] createPlayerRig', e); }
    return origCreatePlayerRig.apply(this, arguments);
  };
  R.createSoldier = function (bot) {
    try {
      if (bot && bot.role !== 'k9' && !bot.isPlayer) {
        const op = pickAiOp(bot);
        if (op) {
          const team = bot.team === 1 ? 1 : 0; aiAssign.set(bot.name || '', op.id); const prev = hookInfo._lastAiName;
          const root = buildCustomRig(op, { team, name: bot.name || ('bot-' + (bot.id || '')), weaponId: (bot.weapon && bot.weapon.id) || 'm4', variant: (R.hashName(bot.name || '') + team * 2 + ((bot.slot || 0) % 2)) & 3, danceOnly: false, isPlayer: false, operatorId: op.id });
          root.userData.v26BotName = bot.name || ''; hookInfo.soldier++; hookInfo.aiCustomHits++; return root;
        }
      }
    } catch (e) { console.warn('[B2MC] createSoldier', e); }
    return origCreateSoldier.apply(this, arguments);
  };

  function opFromBuildOpts(opts) {
    if (!opts) return null;
    if (opts.customOpId) return findOp(opts.customOpId);
    if (opts.operatorId) return findOp(opts.operatorId);
    if (opts.b2op && typeof opts.b2op === 'object') return opts.b2op;
    if (typeof opts.skinId === 'string' && opts.skinId.indexOf('b2op:') === 0) return findOp(opts.skinId.slice(5));
    if (opts.mc === true || opts.playerOperator === true) return activeOp() || gallery[0] || null;
    return null;
  }
  R.buildRig = function (opts) {
    opts = opts || {};
    try {
      if (pendingMVP && !pendingMVP.used) {
        pendingMVP.used = true;
        if (pendingMVP.op) { hookInfo.mvpCustom++; return buildCustomRig(pendingMVP.op, opts); }
        return origBuildRig(opts);
      }
      if (pendingDeploy && !pendingDeploy.done && opts.danceOnly && !opts.useActiveSkin && opts.skinId === 'bronze' && !opts.customOpId && !opts.operatorId) {
        pendingDeploy.bronzeSeen++;
        if (pendingDeploy.bronzeSeen === pendingDeploy.need) {
          pendingDeploy.done = true;
          let root; if (pendingDeploy.op) { root = buildCustomRig(pendingDeploy.op, Object.assign({}, opts, { isPlayer: true })); hookInfo.deployCaptured++; } else { root = origBuildRig(opts); hookInfo.deployCaptured++; }
          deployRoots.add(root); return root;
        }
      }
      const op = opFromBuildOpts(opts);
      if (op) return buildCustomRig(op, opts);
    } catch (e) { console.warn('[B2MC] buildRig hook', e); }
    return origBuildRig(opts);
  };
  R.addBunnyEars = function (root, tint) {
    try { if (root && root.userData && root.userData.v26CustomStyle === 'blocky') return addBlockyBunnyEars(root, tint); } catch (e) { }
    return origAddBunnyEars.apply(this, arguments);
  };

  // —— 结算 MVP：中心位显示真正的 MVP（若 TA 是玩家且装备了自定义干员，或该 AI 抽中了自定义干员）——
  function computeMvpCombatant() {
    try {
      const all = (I.combatants || []).slice().filter(c => c && c.name && (c.isPlayer || c.root)); if (!all.length) return null;
      const sorted = all.slice().sort((a, b) => ((b.score || 0) - (a.score || 0)) || ((b.kills || 0) - (a.kills || 0)) || ((a.deaths || 0) - (b.deaths || 0)));
      const m = G.match || {}; const sc = (G.scores || I.scores || [0, 0]);
      let winner = (m.winner === 0 || m.winner === 1) ? m.winner : (sc[0] !== sc[1] ? (sc[0] > sc[1] ? 0 : 1) : ((I.player && I.player.team) || 0));
      const wTeam = sorted.filter(c => c.team === winner);
      return wTeam[0] || sorted[0] || I.player || null;
    } catch (e) { return null; }
  }
  function wrappedShowMVP() {
    let plan = null;
    try { const mv = computeMvpCombatant(); const op = opForCombatant(mv); if (op) plan = { op, used: false }; } catch (e) { plan = null; }
    pendingMVP = plan;
    try { return origShowMVP.apply(this, arguments); } finally { pendingMVP = null; }
  }

  // —— 部署舞台中心位：记住 ui.js 的实体 root，之后换干员时原地换肤/换造型，保证每一局部署都生效 ——
  function makePendingDeploy() {
    if (!activeOp()) return null; // 未装备自定义干员 → 不拦截，原样构建
    try { return { op: activeOp(), need: R.activeSkinId === 'bronze' ? 2 : 1, bronzeSeen: 0, done: false }; } catch (e) { return null; }
  }
  /** 把 source 的可见内容与动画绑定搬进已经挂在部署舞台上的 target（保持 target 引用/位置/旋转/缩放不变） */
  function adoptRootContent(target, source) {
    const src = source.userData.v26Rig; if (!src) return false;
    for (const ch of target.children.slice()) target.remove(ch);
    for (const ch of source.children.slice()) target.add(ch);
    const keep = { v26PlayerRig: target.userData.v26PlayerRig, v26Forced: target.userData.v26Forced, v26ForcedDance: target.userData.v26ForcedDance };
    target.userData = Object.assign({}, source.userData, keep);
    const mixer = new T.AnimationMixer(target); const actions = {};
    for (const k in src.clips) { const a = mixer.clipAction(src.clips[k]); a.loop = k === 'jump' ? T.LoopOnce : T.LoopRepeat; a.clampWhenFinished = k === 'jump'; actions[k] = a; }
    const rig = Object.assign({}, src, { root: target, mixer, actions, clips: src.clips, current: null, currentAction: null });
    target.userData.v26Rig = rig;
    try { R.playAction(rig, 'run', 0); } catch (e) { }
    return true;
  }
  function refreshDeployRoots() {
    for (const root of Array.from(deployRoots)) {
      try {
        const op = activeOp(); let src;
        if (op) src = buildCustomRig(op, { team: 0, variant: 1, danceOnly: true, weaponId: 'm4', isPlayer: true });
        else src = origBuildRig({ team: 0, variant: 1, danceOnly: true, skinId: 'bronze' });
        adoptRootContent(root, src); if (root.userData.marker) root.userData.marker.visible = false;
      } catch (e) { console.warn('[B2MC] deploy refresh', e); }
    }
  }
  function wrappedBeforeRender(dt, state) {
    const prev = lastState; let armed = false;
    if (state === 'PLAYING' && prev !== 'PLAYING') { pendingDeploy = makePendingDeploy(); armed = !!pendingDeploy; }
    try { return origBeforeRender.apply(this, arguments); }
    finally { if (armed) pendingDeploy = null; lastState = state; try { updateFpOverlay(state); } catch (e) { } }
  }

  // —— 动作驱动：完全兼容原 updateAll（原干员走原逻辑；自定义干员按真实位移/姿态驱动相同动作名）——
  function botMotion(c) {
    const now = performance.now(); const x = c.position.x, z = c.position.z; let st = botTrack.get(c);
    if (!st) { st = { x, z, t: now, speed: 0, moving: false, run: false }; botTrack.set(c, st); return st; }
    const dt = (now - st.t) / 1000; if (dt < .012) return st;
    const dist = Math.hypot(x - st.x, z - st.z);
    if (dist > .004 && dist < 3) { const inst = dist / dt; st.speed = st.speed * .5 + inst * .5; st.x = x; st.z = z; st.t = now; }
    else { st.speed *= Math.exp(-dt * 5.5); if (dt > .25 || dist >= 3) { st.x = x; st.z = z; st.t = now; } }
    st.moving = st.speed > .75; st.run = st.speed > 5.0; return st;
  }
  function b2UpdateAll(dt) {
    const GG = window.GAME; if (!GG) return; const list = GG.combatants || []; const PA = R.playAction;
    for (const c of list) {
      if (!c || !c.root || !c.root.userData || !c.root.userData.v26Rig) continue;
      const rig = c.root.userData.v26Rig; if (rig.isMVP) continue;
      let want = 'idle';
      if (rig.operatorId || c.root.userData.v26CustomOp) {
        if (c.root.userData.v26ForcedDance) want = 'dance';
        else if (c.prone) want = 'prone';
        else if (c.crouch) want = 'crouch';
        else if (c.isPlayer && window.V26 && window.V26.playerPose) want = window.V26.playerPose();
        else { const st = botMotion(c); if (st.moving) want = (st.run || c.role === 'zombie' && st.speed > 5) ? 'run' : 'walk'; }
      } else {
        if (c.moving) want = (c.sprinting || (c.role === 'zombie')) ? 'run' : 'walk';
        if (c.prone) want = 'prone'; else if (c.crouch) want = 'crouch'; else if (c.isPlayer && window.V26 && window.V26.playerPose) want = window.V26.playerPose();
        if (c.root.userData.v26ForcedDance) want = 'dance';
      }
      PA(rig, want, .16);
      rig.mixer.update(dt || 0);
    }
  }

  // —— 第一人称：自定义干员的第一人称手臂 / 袖口（1P 下也“看得见自己”）——
  const fp = { group: null, meshes: [], sig: '', pose: 'idle' };
  function disposeFpMeshes() { if (!fp.group) return; for (const m of fp.meshes) { try { fp.group.remove(m); if (m.geometry && !m.geometry.userData.b2shared) m.geometry.dispose(); if (m.material) m.material.dispose(); } catch (e) { } } fp.meshes = []; }
  function fpMesh(geo, mat, x, y, z, rx, ry, rz) { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx || 0, ry || 0, rz || 0); m.frustumCulled = false; m.renderOrder = 2; fp.group.add(m); fp.meshes.push(m); return m; }
  function rebuildFp(op) {
    if (!I || !I.camera) return; const cam = I.camera;
    if (!fp.group) { fp.group = new T.Group(); fp.group.name = 'b2mc_fp_arms'; fp.group.visible = false; cam.add(fp.group); }
    disposeFpMeshes(); const pal = op.palette; const blocky = op.style === 'blocky';
    const mk = (hex, em, map) => { const m = new T.MeshStandardMaterial({ color: hex, roughness: .7, metalness: .06, emissive: new T.Color(hex), emissiveIntensity: em == null ? .18 : em }); m.map = map || null; return m; };
    const tex = getPatternTexture(op);
    const mSleeveR = mk(blocky ? pal.cloth : pal.cloth, .2, blocky ? null : tex), mSleeveL = mk(pal.armor, .18, blocky ? null : tex), mHand = mk(pal.skin, .14, null), mCuff = mk(pal.accent, .32, null), mDark = mk(pal.dark, .1, null);
    if (blocky) {
      // 方块化：两只方手臂 + 方形手 + 袖口
      fpMesh(new T.BoxGeometry(.095, .095, .42), mSleeveR, .335, -.345, -.44, -.08, -.10, 0);
      fpMesh(new T.BoxGeometry(.085, .085, .10), mHand, .300, -.305, -.655, -.10, -.10, 0);
      fpMesh(new T.BoxGeometry(.105, .105, .035), mCuff, .319, -.328, -.535, -.08, -.10, 0);
      fpMesh(new T.BoxGeometry(.095, .095, .48), mSleeveL, -.245, -.35, -.47, -.16, .55, .10);
      fpMesh(new T.BoxGeometry(.085, .085, .11), mHand, -.045, -.295, -.70, -.20, .40, 0);
      fpMesh(new T.BoxGeometry(.105, .105, .035), mCuff, -.135, -.328, -.59, -.16, .52, .10);
    } else {
      const capGeo = (r, len) => new T.CapsuleGeometry(r, len, 4, 8);
      fpMesh(capGeo(.048, .34), mSleeveR, .335, -.345, -.44, Math.PI / 2 - .08, 0, -.10);
      fpMesh(new T.BoxGeometry(.082, .075, .11), mHand, .300, -.300, -.655, -.10, -.10, 0);
      fpMesh(new T.BoxGeometry(.105, .10, .03), mCuff, .322, -.326, -.535, -.08, -.10, 0);
      fpMesh(capGeo(.048, .40), mSleeveL, -.245, -.35, -.47, Math.PI / 2 - .16, -.52, .08);
      fpMesh(new T.BoxGeometry(.082, .075, .12), mHand, -.045, -.295, -.70, -.20, .40, 0);
      fpMesh(new T.BoxGeometry(.105, .10, .03), mCuff, -.135, -.328, -.59, -.16, .52, .10);
    }
    fp.sig = op.id + '|' + op.style;
  }
  function updateFpOverlay(state) {
    const op = activeOp();
    if (!op) { if (fp.group) fp.group.visible = false; return; }
    if (!fp.group || fp.sig !== op.id + '|' + op.style) { try { rebuildFp(op); } catch (e) { console.warn('[B2MC] fp', e); return; } }
    const alive = !!(I.player && I.player.alive); const persp = (window.V26 && V26.S && V26.S.perspective) || '1p';
    fp.group.visible = state === 'PLAYING' && alive && persp === '1p';
    if (fp.group.visible) { // 轻微呼吸摆动，跟随视角时不遮挡准星
      const t = performance.now() / 1000; fp.group.position.y = Math.sin(t * 1.8) * .004; fp.group.position.x = Math.sin(t * .9) * .003;
    }
  }

  // =====================================================================
  // 7. 装配 / 卸载 / 刷新
  // =====================================================================
  R.createPlayerRig.__b2mc = true; R.createSoldier.__b2mc = true; R.buildRig.__b2mc = true; R.updateAll = b2UpdateAll; R.updateAll.__b2mc = true; R.addBunnyEars.__b2mc = true;
  function ensureV26Hooks() {
    try {
      if (window.V26 && typeof origShowMVP === 'function' && V.showMVP !== wrappedShowMVP) { origShowMVP = V.showMVP; V.showMVP = wrappedShowMVP; }
    } catch (e) { }
  }
  V.showMVP = wrappedShowMVP; V.beforeRender = wrappedBeforeRender; V.characterForge = null;

  function applyActive() {
    try { if (activeOp()) hookInfo.player = hookInfo.player; } catch (e) { }
    fp.sig = '';
    try { if (window.V26 && typeof V.rebuildPlayerRig === 'function') V.rebuildPlayerRig(); } catch (e) { console.warn('[B2MC] rebuildPlayerRig', e); }
    try { refreshDeployRoots(); } catch (e) { }
    try { refreshUI(); } catch (e) { }
  }

  // =====================================================================
  // 8. 导入 / 选择 / 删除
  // =====================================================================
  let _draftSeq = 0;
  async function analyzeInput(input) {
    const src = await inputToSrc(input); const img = await loadImage(src);
    const analysis = analyzeImage(img);
    const rawName = (input && input.name ? String(input.name).replace(/\.[^.]+$/, '') : '');
    return { src, img, analysis, rawName };
  }
  function makeOpFromAnalysis(analysis, name, style) {
    const op = { id: newId(), name: cleanName(name) || '自定义干员', style: style === 'blocky' ? 'blocky' : 'realistic', createdAt: Date.now(), atlasMode: !!analysis.atlasMode, palette: analysis.palette, swatches: analysis.swatches || analysis.palette.list || [], stats: analysis.stats || {}, thumb: analysis.thumbData, cutout: analysis.cutoutData, atlas: analysis.atlasData, tex: analysis.texData, api: 1 };
    return op;
  }
  function persistOp(op, equip) {
    if (gallery.length >= MAX_OPS) { const victim = gallery.find(o => o.id !== activeId) || gallery[0]; gallery.splice(gallery.indexOf(victim), 1); dropTextures(victim.id); }
    gallery.push(op);
    const prevActive = activeId; if (equip) activeId = op.id;
    if (!saveOps()) { // 存储失败回滚
      gallery.splice(gallery.indexOf(op), 1); activeId = prevActive; return { ok: false, error: '本机存储空间不足，保存失败。可先删除旧干员再试。' };
    }
    if (equip) saveActive();
    return { ok: true };
  }
  async function importSkin(input, name, opts) {
    opts = opts || {};
    const { analysis, rawName } = await analyzeInput(input);
    let style = opts.style; if (style !== 'blocky' && style !== 'realistic') style = analysis.atlasMode ? 'blocky' : 'realistic';
    const op = makeOpFromAnalysis(analysis, name || rawName || '自定义干员', style);
    const saved = persistOp(op, true); if (!saved.ok) throw new Error(saved.error);
    applyActive();
    return { id: op.id, name: op.name, style: op.style, atlasMode: op.atlasMode, palette: op.palette, swatches: op.swatches, stats: op.stats };
  }
  function selectOperator(id) {
    if (id) { if (!findOp(id)) return false; activeId = id; } else activeId = '';
    saveActive(); applyActive(); return true;
  }
  function removeOperator(id) {
    const i = gallery.findIndex(o => o.id === id); if (i < 0) return false;
    gallery.splice(i, 1); dropTextures(id); for (const [k, v] of Array.from(aiAssign)) if (v === id) aiAssign.delete(k);
    if (activeId === id) { activeId = ''; saveActive(); }
    saveOps(); applyActive(); return true;
  }
  function setOperatorStyle(id, style) {
    const op = findOp(id); if (!op) return false; op.style = style === 'blocky' ? 'blocky' : 'realistic';
    if (op.style === 'blocky' && !op.atlas) return false; if (op.style === 'realistic' && !op.tex) return false;
    saveOps(); applyActive(); return true;
  }
  function setAi(next) {
    if (next && typeof next === 'object') { if ('on' in next) ai.on = !!next.on; if ('chance' in next) ai.chance = clamp(Number(next.chance) || 0, 0, 100); }
    saveAi(); refreshUI(); return { on: ai.on, chance: ai.chance };
  }
  function getState() {
    let live = { total: 0, custom: 0, blocky: 0, realistic: 0, names: [] };
    try { for (const c of (G.combatants || [])) { if (!c || c.isPlayer || !c.root || !c.root.userData) continue; live.total++; const u = c.root.userData; if (u.v26CustomOp) { live.custom++; if (u.v26CustomStyle === 'blocky') live.blocky++; else live.realistic++; live.names.push(c.name); } } } catch (e) { }
    const a = activeOp();
    return {
      version: '2.4 Beta 2 · Character Forge', active: !!a, activeId: a ? a.id : '', activeName: a ? a.name : '', activeStyle: a ? a.style : '',
      operatorCount: gallery.length, operators: gallery.map(o => ({ id: o.id, name: o.name, style: o.style, atlasMode: !!o.atlasMode, swatches: o.swatches || [], palette: o.palette, stats: o.stats || {} })),
      ai: { on: !!ai.on, chance: ai.chance }, live, hooked: Object.assign({}, hookInfo), updates: !!(R.updateAll && R.updateAll.__b2mc), mvpHook: V.showMVP === wrappedShowMVP, beforeHook: V.beforeRender === wrappedBeforeRender
    };
  }

  // =====================================================================
  // 9. 工坊 UI（玻璃面板）
  // =====================================================================
  let ui = null, draft = null, fab = null, preview = null, sampleCount = 0, boundExternal = new WeakSet(), pollTimer = 0;
  const POSE_LIST = [['idle', '待机'], ['walk', '行走'], ['run', '奔跑'], ['jump', '跳跃'], ['crouch', '下蹲'], ['prone', '匍匐'], ['dance', '舞蹈']];

  function buildUI() {
    if (ui) return ui;
    const el = doc.createElement('div'); el.id = 'b2mc-modal'; el.className = 'b2mc-modal'; el.setAttribute('aria-hidden', 'true');
    el.innerHTML = `
<div class="b2mc-sheet" role="dialog" aria-modal="true" aria-label="其他人物模型工坊">
  <div class="b2mc-head">
    <div class="b2mc-headtx"><div class="b2mc-kicker">CHARACTER FORGE · 2.4 BETA 2</div><h2>其他人物模型工坊</h2><p>上传照片、立绘或游戏截图（包括 Minecraft 角色截图 / 64×64 皮肤），自动识别主体、抠图裁切、提取主色与纹理，转成能上场的自定义干员。原写实小队全部保留，只在你想用时替换。</p></div>
    <button type="button" class="b2mc-x" data-b2mc-close="1" aria-label="关闭">✕</button>
  </div>
  <div class="b2mc-body">
    <section class="b2mc-col b2mc-left">
      <label class="b2mc-drop" id="b2mc-drop" for="b2mc-file">
        <input type="file" id="b2mc-file" accept="image/png,image/jpeg,image/webp,image/*">
        <span class="b2mc-drop-ico">⇧</span><b>点击或拖入一张图片</b><small>PNG / JPG / WebP · 人物照片、角色立绘、Minecraft 截图或皮肤图集 · 全程本机 Canvas 处理，不联网、不上传</small>
      </label>
      <div class="b2mc-row">
        <input type="text" id="b2mc-name" maxlength="16" placeholder="干员代号（默认取文件名）" autocomplete="off">
        <div class="b2mc-style" role="group" aria-label="造型">
          <button type="button" data-b2mc-style="realistic">写实骨骼换肤</button><button type="button" data-b2mc-style="blocky">方块化造型</button>
        </div>
      </div>
      <div class="b2mc-actions">
        <button type="button" class="v26-btn cyan" id="b2mc-save-equip">保存并装备给玩家</button>
        <button type="button" class="v26-btn ghost" id="b2mc-save-only">仅存入干员库</button>
        <button type="button" class="b2mc-mini" id="b2mc-sample" title="用代码画一张示例图走一遍流程">用示例图试试</button>
      </div>
      <div class="b2mc-status" id="b2mc-status">选择一张图片开始：自动识别主体 → 抠图裁切 → 提取主色与纹理 → 生成可上场的干员。</div>
      <div class="b2mc-thumbs">
        <div class="b2mc-thumb"><span>原图</span><div class="b2mc-imgbox"><img id="b2mc-orig" alt=""></div></div>
        <div class="b2mc-thumb"><span>自动抠图</span><div class="b2mc-imgbox b2mc-checker"><img id="b2mc-cut" alt=""></div></div>
        <div class="b2mc-thumb b2mc-swatches"><span>提取主色</span><div id="b2mc-swatches" class="b2mc-dots"></div><div id="b2mc-stats" class="b2mc-stat-line">尚未识图</div></div>
      </div>
    </section>
    <section class="b2mc-col b2mc-mid">
      <div class="b2mc-stage"><canvas id="b2mc-preview-canvas"></canvas><div class="b2mc-stage-tag" id="b2mc-prev-tip">3D 实时预览 · 等待图片</div></div>
      <div class="b2mc-prev-btns" id="b2mc-poses">${POSE_LIST.map(p => `<button type="button" data-b2mc-pose="${p[0]}" class="${p[0] === 'idle' ? 'on' : ''}">${p[1]}</button>`).join('')}</div>
      <div class="b2mc-mid-note">写实骨骼换肤：沿用原 15 骨与原版动作，只替换布料 / 护甲 / 肤色 / 点缀与布面纹理。方块化造型：用图片像素生成的 64×64 皮肤图集 + 独立 AnimationClip（呼吸、摆臂、跑跳、蹲、匍匐、舞蹈）。</div>
    </section>
    <section class="b2mc-col b2mc-right">
      <div class="b2mc-card"><h3>玩家当前干员</h3><div id="b2mc-player-cur" class="b2mc-cur">—</div><button type="button" class="b2mc-mini" id="b2mc-unequip">取消装备 · 回到内置写实干员</button></div>
      <div class="b2mc-card"><h3>AI 可选使用</h3><label class="b2mc-check"><input type="checkbox" id="b2mc-ai-on"><span>让 AI 也有机会抽到我的自定义干员</span></label><div class="b2mc-range"><input type="range" id="b2mc-ai-chance" min="0" max="100" step="5"><output id="b2mc-ai-out">35%</output></div><small class="b2mc-hint">只作用于你的自定义干员池：每局按 AI 名字哈希稳定抽取，抽不中的 AI 与所有未装备时都保持原写实模型，不会全游戏强制替换。<span id="b2mc-ai-live"></span></small></div>
      <div class="b2mc-card b2mc-gallery-card"><h3>我的干员库 <small id="b2mc-count"></small></h3><div id="b2mc-gallery" class="b2mc-gallery"></div></div>
    </section>
  </div>
  <div class="b2mc-foot"><span class="v26-pill">仅本机处理 · 不上传</span><span class="v26-pill">原写实模型与动作默认不变</span><span class="b2mc-foot-sp"></span><button type="button" class="v26-btn ghost" data-b2mc-close="1">关闭</button></div>
</div>`;
    doc.body.appendChild(el);
    const $ = id => el.querySelector('#' + id) || doc.getElementById(id);
    ui = { el, file: $('b2mc-file'), drop: $('b2mc-drop'), name: $('b2mc-name'), orig: $('b2mc-orig'), cut: $('b2mc-cut'), sw: $('b2mc-swatches'), stats: $('b2mc-stats'), status: $('b2mc-status'), saveEquip: $('b2mc-save-equip'), saveOnly: $('b2mc-save-only'), sample: $('b2mc-sample'), canvas: $('b2mc-preview-canvas'), tip: $('b2mc-prev-tip'), poses: $('b2mc-poses'), playerCur: $('b2mc-player-cur'), unequip: $('b2mc-unequip'), aiOn: $('b2mc-ai-on'), aiChance: $('b2mc-ai-chance'), aiOut: $('b2mc-ai-out'), aiLive: $('b2mc-ai-live'), gallery: $('b2mc-gallery'), count: $('b2mc-count') };
    el.addEventListener('pointerdown', e => { if (e.target === el) close(); });
    el.querySelectorAll('[data-b2mc-close]').forEach(b => b.addEventListener('click', close));
    ui.file.addEventListener('change', e => { const f = e.target.files && e.target.files[0]; if (f) handleFile(f); e.target.value = ''; });
    ui.drop.addEventListener('dragover', e => { e.preventDefault(); ui.drop.classList.add('drag'); });
    ui.drop.addEventListener('dragleave', () => ui.drop.classList.remove('drag'));
    ui.drop.addEventListener('drop', e => { e.preventDefault(); ui.drop.classList.remove('drag'); const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]; if (f) handleFile(f); });
    el.querySelectorAll('[data-b2mc-style]').forEach(b => b.addEventListener('click', () => setDraftStyle(b.dataset.b2mcStyle)));
    ui.saveEquip.addEventListener('click', () => saveDraft(true));
    ui.saveOnly.addEventListener('click', () => saveDraft(false));
    ui.sample.addEventListener('click', () => useSample());
    ui.unequip.addEventListener('click', () => { selectOperator(null); setStatus('已取消装备：玩家回到内置写实干员（3P / 部署 / MVP 恢复原样）。'); });
    ui.aiOn.addEventListener('change', () => { ai.on = ui.aiOn.checked; saveAi(); refreshUI(); });
    ui.aiChance.addEventListener('input', () => { ai.chance = Number(ui.aiChance.value) || 0; ui.aiOut.textContent = ai.chance + '%'; });
    ui.aiChance.addEventListener('change', () => { ai.chance = Number(ui.aiChance.value) || 0; saveAi(); refreshUI(); });
    ui.poses.addEventListener('click', e => { const b = e.target.closest('[data-b2mc-pose]'); if (!b) return; setPreviewPose(b.dataset.b2mcPose); });
    ui.gallery.addEventListener('click', e => { const b = e.target.closest('[data-b2mc-act]'); if (!b) return; const card = b.closest('[data-b2mc-op]'); if (!card) return; const id = card.dataset.b2mcOp; const act = b.dataset.b2mcAct;
      if (act === 'equip') { selectOperator(id); setStatus('已装备「' + (findOp(id) || {}).name + '」给玩家：3P / 部署舞台 / 结算 MVP 中心位 / 1P 手臂即刻生效。'); }
      else if (act === 'style') { const op = findOp(id); if (op) { setOperatorStyle(id, op.style === 'blocky' ? 'realistic' : 'blocky'); setStatus('「' + op.name + '」已切换为' + (op.style === 'blocky' ? '方块化造型' : '写实骨骼换肤') + '。'); } }
      else if (act === 'del') { const op = findOp(id); if (op && typeof confirm === 'function' && !confirm('删除干员「' + op.name + '」？')) return; removeOperator(id); setStatus('已删除并清理本机数据。'); }
    });
    return ui;
  }
  function setStatus(msg, bad) { if (!ui) return; ui.status.textContent = msg; ui.status.classList.toggle('bad', !!bad); }

  async function handleFile(file) {
    if (!file) return; if (file.size > 12 * 1024 * 1024) { setStatus('图片超过 12MB，请换一张小一点的。', true); return; }
    if (file.type && !/^image\//.test(file.type)) { setStatus('请选择图片文件（PNG / JPG / WebP）。', true); return; }
    setStatus('正在读取并自动识别主体…'); ui.drop.classList.add('busy');
    await new Promise(r => setTimeout(r, 30));
    try {
      const res = await analyzeInput(file);
      adoptDraft(res.analysis, res.rawName || '自定义干员');
    } catch (e) { console.warn('[B2MC] analyze', e); setStatus('识别失败：' + (e && e.message || e), true); }
    ui.drop.classList.remove('busy');
  }
  function adoptDraft(analysis, rawName) {
    const recommended = analysis.atlasMode ? 'blocky' : 'realistic';
    draft = { op: makeOpFromAnalysis(analysis, cleanName(ui.name.value) || rawName, recommended), analysis };
    ui.name.value = draft.op.name; ui.orig.src = analysis.thumbData; ui.cut.src = analysis.cutoutData; ui.orig.style.visibility = 'visible';
    ui.sw.innerHTML = (draft.op.swatches || []).map(h => `<i style="background:${esc(h)}" title="${esc(h)}"></i>`).join('');
    const st = analysis.stats || {}; const bb = st.bbox || [0, 0, 0, 0];
    ui.stats.textContent = (analysis.atlasMode ? '皮肤图集 64×64 · 自动识别方块结构' : '主体占比 ' + Math.round((st.fgRatio || 0) * 100) + '% · 裁切 ' + bb[2] + '×' + bb[3] + ' · ' + st.mode) + ' · 主色 ' + (draft.op.swatches || []).slice(0, 3).join(' ');
    markStyleButtons(); rebuildPreview(); setPreviewPose('idle');
    const tip = analysis.atlasMode ? '识别为皮肤图集：已自动整理 64×64 图集并合成帽子/外套/袖子/裤脚叠加层。' : '识别完成：已抠图并提取 ' + ((draft.op.swatches || []).length) + ' 个主色。';
    setStatus(tip + ' 可在右侧切换造型，满意后点「保存并装备给玩家」。');
  }
  function markStyleButtons() { if (!ui || !draft) { if (ui) ui.el.querySelectorAll('[data-b2mc-style]').forEach(b => b.classList.remove('on')); return; } ui.el.querySelectorAll('[data-b2mc-style]').forEach(b => b.classList.toggle('on', b.dataset.b2mcStyle === draft.op.style)); }
  function setDraftStyle(style) {
    if (!draft) { setStatus('先选一张图片；再选择你想要的造型。', true); return; }
    if (draft.op.style === style) return; draft.op.style = style; markStyleButtons(); rebuildPreview(); setStatus('造型已切换为：' + (style === 'blocky' ? '方块化造型（像素皮肤图集）' : '写实骨骼换肤（原 15 骨）') + '。');
  }
  function saveDraft(equip) {
    if (!draft) { setStatus('还没有可保存的干员：先上传一张图片让它自动识图。', true); return; }
    const nm = cleanName(ui.name.value); if (nm) draft.op.name = nm;
    const op = draft.op; const res = persistOp(op, equip);
    if (!res.ok) { setStatus(res.error, true); return; }
    draft = null;
    if (equip) { applyActive(); setStatus('已保存并装备「' + op.name + '」：' + (op.style === 'blocky' ? '方块化造型' : '写实骨骼换肤') + '。切到第三人称 / 部署 / 结算 MVP 即可看到；1P 可见同配色手臂。'); }
    else { refreshUI(); setStatus('已存入干员库（当前未装备）：「' + op.name + '」。可在右侧点“装备”，也可让 AI 抽取使用。'); }
  }
  function makeSample(kind) {
    const cv = mkCanvas(520, 560), c = cv.getContext('2d');
    if (kind === 'mc' || (kind == null && sampleCount % 2 === 1)) {
      // 合成一张“Minecraft 角色截图”：渐变天空 + 草地 + 方块小人（含头盔/衣服/裤子等像素块）
      const g = c.createLinearGradient(0, 0, 0, 560); g.addColorStop(0, '#7fb7e8'); g.addColorStop(.65, '#cfe6f7'); g.addColorStop(.66, '#6fa84a'); g.addColorStop(1, '#3f7a2f'); c.fillStyle = g; c.fillRect(0, 0, 520, 560);
      c.fillStyle = 'rgba(255,255,255,.55)'; for (const [x, y, w, h] of [[50, 70, 110, 26], [80, 54, 70, 22], [350, 110, 120, 26], [390, 92, 50, 22]]) c.fillRect(x, y, w, h);
      const px = 22, ox = 260 - 4 * px, oy = 150; // 8px 宽头，像素 22 → 176 宽
      function block(gx, gy, gw, gh, col) { c.fillStyle = col; c.fillRect(ox + gx * px, oy + gy * px, gw * px, gh * px); }
      // 头 8×8
      block(0, 0, 8, 8, '#b98a68'); block(0, 0, 8, 2, '#4b3524'); block(0, 2, 1, 2, '#4b3524'); block(7, 2, 1, 3, '#4b3524');
      block(1, 4, 2, 1, '#ffffff'); block(5, 4, 2, 1, '#ffffff'); block(2, 4, 1, 1, '#3d63c9'); block(5, 4, 1, 1, '#3d63c9'); block(3, 5, 2, 2, '#a06a4c'); block(3, 6, 2, 1, '#6d3d2c');
      // 身体 8×12
      block(0, 8, 8, 7, '#2f9e9a'); block(0, 8, 8, 1, '#48c2bb'); block(3, 8, 2, 1, '#1d7774'); block(2, 11, 4, 3, '#35b0aa'); block(0, 11, 1, 1, '#1d7774'); block(7, 11, 1, 1, '#1d7774');
      // 双臂 4×12
      block(-4, 8, 4, 7, '#2f9e9a'); block(-4, 8, 4, 1, '#48c2bb'); block(-4, 15, 4, 3, '#b98a68'); block(8, 8, 4, 7, '#2f9e9a'); block(8, 8, 4, 1, '#48c2bb'); block(8, 15, 4, 3, '#b98a68');
      // 双腿 4×12
      block(0, 20, 4, 10, '#3b4fc0'); block(0, 20, 4, 1, '#566ad6'); block(4, 20, 4, 10, '#3b4fc0'); block(4, 20, 4, 1, '#566ad6'); block(0, 28, 4, 2, '#5a5f66'); block(4, 28, 4, 2, '#5a5f66');
      c.fillStyle = 'rgba(0,0,0,.18)'; c.beginPath(); c.ellipse(260, oy + 30 * px + 4, 96, 14, 0, 0, 6.3); c.fill();
    } else {
      // 合成一张“人物照片风格”图：暖灰渐变背景 + 红色战术上衣、深蓝裤、肤色头部的立绘
      const g = c.createLinearGradient(0, 0, 520, 560); g.addColorStop(0, '#dad3c8'); g.addColorStop(.55, '#b9ada0'); g.addColorStop(1, '#8e8278'); c.fillStyle = g; c.fillRect(0, 0, 520, 560);
      c.fillStyle = 'rgba(255,255,255,.18)'; c.beginPath(); c.ellipse(150, 120, 190, 110, .3, 0, 6.3); c.fill();
      c.fillStyle = 'rgba(0,0,0,.20)'; c.beginPath(); c.ellipse(262, 520, 120, 22, 0, 0, 6.3); c.fill();
      // 腿（深蓝裤 + 棕靴）
      c.fillStyle = '#25365e'; c.beginPath(); c.roundRect(196, 360, 58, 130, 16); c.fill(); c.beginPath(); c.roundRect(270, 360, 58, 130, 16); c.fill();
      c.fillStyle = '#2f446f'; c.fillRect(206, 372, 10, 96); c.fillRect(280, 372, 10, 96);
      c.fillStyle = '#4a3222'; c.beginPath(); c.roundRect(190, 474, 68, 40, 12); c.fill(); c.beginPath(); c.roundRect(264, 474, 70, 40, 12); c.fill();
      // 手臂（红上衣袖子 + 皮肤手）
      c.fillStyle = '#a52a2a'; c.beginPath(); c.roundRect(130, 232, 58, 136, 24); c.fill(); c.beginPath(); c.roundRect(334, 232, 58, 136, 24); c.fill();
      c.fillStyle = '#c63a35'; c.beginPath(); c.roundRect(140, 242, 14, 100, 8); c.fill(); c.beginPath(); c.roundRect(342, 242, 14, 100, 8); c.fill();
      c.fillStyle = '#d9a37c'; c.beginPath(); c.roundRect(136, 356, 48, 52, 18); c.fill(); c.beginPath(); c.roundRect(340, 356, 48, 52, 18); c.fill();
      // 躯干（红衣 + 战术背带）
      const tg = c.createLinearGradient(170, 220, 350, 400); tg.addColorStop(0, '#c63a35'); tg.addColorStop(.55, '#a52a2a'); tg.addColorStop(1, '#7d1f22'); c.fillStyle = tg; c.beginPath(); c.roundRect(172, 222, 178, 162, 30); c.fill();
      c.fillStyle = '#3a2a24'; c.fillRect(196, 244, 22, 112); c.fillRect(304, 244, 22, 112); c.fillStyle = '#e0b45a'; c.fillRect(200, 300, 14, 16); c.fillRect(308, 300, 14, 16);
      c.fillStyle = 'rgba(255,255,255,.16)'; c.beginPath(); c.roundRect(232, 252, 60, 24, 8); c.fill();
      // 脖子与头
      c.fillStyle = '#c08a64'; c.fillRect(236, 196, 50, 40);
      c.fillStyle = '#d9a37c'; c.beginPath(); c.ellipse(261, 150, 62, 74, 0, 0, 6.3); c.fill();
      c.fillStyle = '#d9a37c'; c.beginPath(); c.arc(199, 150, 12, 0, 6.3); c.fill(); c.beginPath(); c.arc(323, 150, 12, 0, 6.3); c.fill();
      c.fillStyle = '#3b2a22'; c.beginPath(); c.ellipse(262, 96, 66, 34, 0, Math.PI * 1.02, Math.PI * 1.98); c.fill(); c.beginPath(); c.roundRect(200, 100, 16, 46, 6); c.fill(); c.beginPath(); c.roundRect(308, 100, 16, 46, 6); c.fill();
      c.fillStyle = '#2e2622'; c.beginPath(); c.ellipse(236, 150, 7, 5, 0, 0, 6.3); c.fill(); c.beginPath(); c.ellipse(288, 150, 7, 5, 0, 0, 6.3); c.fill();
      c.strokeStyle = '#8f5a48'; c.lineWidth = 4; c.beginPath(); c.moveTo(261, 152); c.lineTo(257, 172); c.lineTo(265, 174); c.stroke();
      c.strokeStyle = '#8b3c35'; c.lineWidth = 5; c.beginPath(); c.arc(262, 180, 20, .25, Math.PI - .25); c.stroke();
    }
    return cv.toDataURL('image/png');
  }
  async function useSample() {
    const kind = sampleCount % 2 === 0 ? 'photo' : 'mc'; sampleCount++;
    try { const dataUrl = makeSample(kind); ui.name.value = kind === 'mc' ? '像素旅人' : '赤甲先锋'; const res = await analyzeInput(dataUrl); adoptDraft(res.analysis, ui.name.value); setStatus('已用示例' + (kind === 'mc' ? ' Minecraft 角色截图' : '人物立绘') + '完成识图：' + (res.analysis.atlasMode ? '识别为皮肤图集' : '已抠图并提取主色和纹理') + '。'); }
    catch (e) { setStatus('示例生成失败：' + (e && e.message || e), true); }
  }

  // —— 3D 预览 ——
  function ensurePreview() {
    if (preview) return preview;
    try {
      const canvas = ui.canvas; const r = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
      r.setPixelRatio(Math.min(1.5, window.devicePixelRatio || 1)); r.setClearColor(0x000000, 0); r.shadowMap.enabled = false;
      const scene = new T.Scene(); const cam = new T.PerspectiveCamera(31, 1, .1, 50); cam.position.set(0, 1.18, 3.45); cam.lookAt(0, .93, 0);
      scene.add(new T.HemisphereLight(0xc6e9ff, 0x1a1626, 1.45)); const key = new T.DirectionalLight(0xffe2b8, 2.4); key.position.set(-2.2, 4, 3.4); scene.add(key); const rim = new T.PointLight(0x6ce7ff, 15, 12); rim.position.set(2.2, 2.0, -1.7); scene.add(rim); const warm = new T.PointLight(0xffb05a, 9, 12); warm.position.set(-2.4, 1.2, 1.3); scene.add(warm);
      const disk = new T.Mesh(new T.CylinderGeometry(1.25, 1.25, .06, 48), new T.MeshStandardMaterial({ color: 0x101a2b, roughness: .32, metalness: .58 })); disk.position.y = -.035; scene.add(disk);
      const ring = new T.Mesh(new T.TorusGeometry(.72, .014, 8, 56), new T.MeshStandardMaterial({ color: 0x6ce7ff, emissive: 0x2cc8ff, emissiveIntensity: 1.2, roughness: .3 })); ring.rotation.x = Math.PI / 2; ring.position.y = .012; scene.add(ring);
      preview = { renderer: r, scene, cam, rig: null, pose: 'idle', t: 0, last: 0, raf: 0, running: false };
    } catch (e) { console.warn('[B2MC] preview init', e); preview = null; }
    return preview;
  }
  function resizePreviewStage() { if (!preview) return; const cv = ui.canvas; const w = cv.clientWidth || 330, h = cv.clientHeight || 380; const pr = preview.renderer.getPixelRatio(); if (cv.width !== Math.floor(w * pr) || cv.height !== Math.floor(h * pr)) { preview.renderer.setSize(w, h, false); preview.cam.aspect = w / h; preview.cam.updateProjectionMatrix(); } }
  function rebuildPreview() {
    const p = ensurePreview(); if (!p) return; if (p.rig) { try { p.scene.remove(p.rig); } catch (e) { } p.rig = null; }
    if (!draft) { if (ui) ui.tip.textContent = '3D 实时预览 · 等待图片'; return; }
    try {
      const rig = buildCustomRig(draft.op, { team: 0, variant: 1, danceOnly: true, weaponId: 'm4', isPlayer: true });
      if (rig.userData.marker) rig.userData.marker.visible = false;
      p.rig = rig; p.rig.rotation.y = 0; p.scene.add(rig);
      if (rig.userData.v26Rig) R.playAction(rig.userData.v26Rig, p.pose || 'idle', 0);
      ui.tip.textContent = (draft.op.style === 'blocky' ? '方块化造型' : '写实骨骼换肤') + ' · ' + (draft.op.atlasMode ? '皮肤图集' : '照片识图') + ' · ' + draft.op.name;
    } catch (e) { console.warn('[B2MC] preview rig', e); ui.tip.textContent = '预览生成失败'; }
  }
  function setPreviewPose(pose) {
    if (!preview) return; preview.pose = pose; if (ui) ui.poses.querySelectorAll('[data-b2mc-pose]').forEach(b => b.classList.toggle('on', b.dataset.b2mcPose === pose));
    const rig = preview.rig && preview.rig.userData.v26Rig; if (!rig) return;
    try { R.playAction(rig, pose, .12); if (pose === 'jump') { rig.actions.jump.reset(); rig.actions.jump.play(); rig.current = 'jump'; } } catch (e) { }
  }
  function previewLoop(now) {
    const p = preview; if (!p || !p.running) return;
    const dt = Math.min(.05, p.last ? (now - p.last) / 1000 : .016); p.last = now; p.t += dt;
    try {
      resizePreviewStage();
      if (p.rig) { const slow = (p.pose === 'crouch' || p.pose === 'prone') ? .55 : 1; p.rig.rotation.y = Math.sin(p.t * .55) * .62; if (p.rig.userData.v26Rig) p.rig.userData.v26Rig.mixer.update(dt * slow); }
      p.renderer.render(p.scene, p.cam);
    } catch (e) { }
    p.raf = requestAnimationFrame(previewLoop);
  }
  function startPreviewLoop() { const p = ensurePreview(); if (!p) return; resizePreviewStage(); if (!p.running) { p.running = true; p.last = 0; p.raf = requestAnimationFrame(previewLoop); } }
  function stopPreviewLoop() { const p = preview; if (p) { p.running = false; cancelAnimationFrame(p.raf); } }

  // —— 右侧状态 / 干员库 ——
  function refreshUI() {
    if (!ui) return;
    const a = activeOp();
    ui.playerCur.innerHTML = a ? `<b>${esc(a.name)}</b><span>${a.style === 'blocky' ? '方块化造型' : '写实骨骼换肤'} · ${a.atlasMode ? '皮肤图集' : '照片识图'} · 3P / 部署 / MVP / 1P 手臂生效</span>` : `<b>内置写实干员</b><span>未装备自定义干员，原模型与动作保持原样</span>`;
    ui.aiOn.checked = !!ai.on; ui.aiChance.value = ai.chance; ui.aiOut.textContent = ai.chance + '%'; ui.unequip.disabled = !a;
    const live = getState().live; ui.aiLive.textContent = live.total ? ` 本局 AI：自定义 ${live.custom} / ${live.total}。` : '';
    ui.count.textContent = gallery.length + ' / ' + MAX_OPS;
    if (!gallery.length) { ui.gallery.innerHTML = '<div class="b2mc-empty">干员库还是空的。上传一张图片并保存后，它会出现在这里，可随时装备给玩家或让 AI 抽取使用。</div>'; return; }
    ui.gallery.innerHTML = gallery.map(o => `<div class="b2mc-op ${o.id === activeId ? 'on' : ''}" data-b2mc-op="${esc(o.id)}"><div class="b2mc-op-face" style="background-image:url('${String(o.thumb || '').replace(/'/g, '%27')}')"><i>${o.style === 'blocky' ? '方块化' : '写实'}</i></div><div class="b2mc-op-info"><b>${esc(o.name)}</b><small>${o.atlasMode ? '皮肤图集' : '照片识图'} · ${o.style === 'blocky' ? '像素方块人' : '15 骨换肤'}</small><div class="b2mc-dots">${(o.swatches || []).slice(0, 5).map(h => `<i style="background:${esc(h)}"></i>`).join('')}</div></div><div class="b2mc-op-btns"><button type="button" data-b2mc-act="equip">${o.id === activeId ? '已装备' : '装备'}</button><button type="button" data-b2mc-act="style">换${o.style === 'blocky' ? '写实' : '方块'}</button><button type="button" data-b2mc-act="del" class="danger">删除</button></div></div>`).join('');
  }

  function open() {
    buildUI(); ui.el.classList.add('show'); ui.el.setAttribute('aria-hidden', 'false'); doc.body.classList.add('b2mc-open'); refreshUI(); startPreviewLoop(); if (draft) rebuildPreview(); else setPreviewPose('idle');
  }
  function close() { if (!ui) return; ui.el.classList.remove('show'); ui.el.setAttribute('aria-hidden', 'true'); doc.body.classList.remove('b2mc-open'); stopPreviewLoop(); }
  function ensureTrigger() {
    if (!doc.body) return;
    const ext = doc.getElementById('v26-b2-mc-open');
    if (ext) { if (!boundExternal.has(ext)) { boundExternal.add(ext); ext.addEventListener('click', function (e) { e.preventDefault(); open(); }); } if (fab) fab.style.display = 'none'; return; }
    if (!fab) {
      fab = doc.createElement('button'); fab.type = 'button'; fab.id = 'v26-b2-mc-fab'; fab.className = 'b2mc-fab'; fab.title = '其他人物模型工坊：上传图片生成自定义干员'; fab.setAttribute('aria-label', '打开其他人物模型工坊');
      fab.innerHTML = '<span class="b2mc-fab-ico">◈</span><span>人物工坊</span><em>NEW</em>'; fab.addEventListener('click', open); doc.body.appendChild(fab);
    }
    let st = 'LOBBY'; try { st = (window.GAME && window.GAME.state) || 'LOBBY'; } catch (e) { }
    fab.style.display = st === 'LOBBY' ? '' : 'none';
  }
  window.addEventListener('keydown', e => { if (e.key === 'Escape' && ui && ui.el.classList.contains('show')) { e.stopImmediatePropagation(); close(); } }, true);
  window.addEventListener('resize', () => { if (preview && preview.running) resizePreviewStage(); });

  // =====================================================================
  // 10. 对外 API
  // =====================================================================
  const api = {
    __loaded: true, version: '2.4 Beta 2 · Character Forge',
    importSkin, open, close, getState, buildRig: R.buildRig, selectOperator, removeOperator, setOperatorStyle, setAi, analyzeImage, makeSample,
    clearActive: () => selectOperator(null),
    list: () => gallery.map(o => ({ id: o.id, name: o.name, style: o.style, atlasMode: !!o.atlasMode })),
    get operators() { return gallery.map(o => ({ id: o.id, name: o.name, style: o.style, atlasMode: !!o.atlasMode })); },
    get active() { return !!activeOp(); },
    get activeId() { return activeId; },
    get activeName() { return (activeOp() || {}).name || ''; },
    get ai() { return { on: !!ai.on, chance: ai.chance }; },
    getState, refresh: () => { ensureV26Hooks(); applyActive(); },
    _hooks: hookInfo
  };
  window.V26_BETA2_MC = api; try { V.characterForge = api; } catch (e) { }

  // 周期任务：外部按钮绑定、MVP 钩子被替换时自动重挂、FAB 显隐
  pollTimer = setInterval(function () { try { ensureTrigger(); ensureV26Hooks(); if (ui && ui.el.classList.contains('show')) { const live = getState().live; if (ui.aiLive) ui.aiLive.textContent = live.total ? ` 本局 AI：自定义 ${live.custom} / ${live.total}。` : ''; } } catch (e) { } }, 700);
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', function () { try { ensureTrigger(); refreshUI(); } catch (e) { } }); else { try { ensureTrigger(); refreshUI(); } catch (e) { } }
  console.log('[B2MC] Character Forge ready · 原写实模型保留，自定义干员可选装备');
})();
