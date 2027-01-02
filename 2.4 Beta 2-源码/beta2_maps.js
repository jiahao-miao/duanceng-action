/* =====================================================================
 * 断层行动 2.4 Beta 2 · 地图工坊 2.0（新模块）
 * 图形化 2D 战术地图编辑器 + 纯浏览器 OBJ / GLB / GLTF 导入
 * ---------------------------------------------------------------------
 * 写入：localStorage['v26_b2_maps_v1']；注册：I.MAPS[custom_*]（旧 custom 结构）
 * 兼容：旧 maps.js 仍先加载并注册示例包；本模块随后接管 V26.openMaps 与悬浮入口。
 * 额外：custom.mesh（原始模型合并网格）在本模块的 beforeRender 钩子里直接渲染，
 *       并隐藏同一地图的自动碰撞盒视觉体（碰撞仍由引擎 buildMap 生成）。
 * ===================================================================== */
(function () {
  'use strict';
  const V26 = window.V26, G = window.GAME, I = window.__V26_INTERNALS, T = window.THREE;
  if (!V26 || !G || !I || !T) { console.warn('[B2 Maps] 依赖未就绪，地图工坊跳过'); return; }
  const LS_KEY = 'v26_b2_maps_v1';
  const MODAL_ID = 'v26-b2-maps';
  const DEFAULT_SIDE = 60, MIN_SIDE = 20, MAX_SIDE = 120, GRID_N = 60;
  const MODEL_MAX_BOXES = 160, MODEL_CELL = 2, MODEL_TARGET_FOOT = 36, MODEL_MAX_HEIGHT = 6, MODEL_OFFSET_Y = 0.02;
  const $id = s => document.getElementById(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clamp = (v, a, b) => { v = Number(v); return isFinite(v) ? Math.max(a, Math.min(b, v)) : a; };
  const rnd = (v, p) => { const m = Math.pow(10, p == null ? 2 : p); return Math.round(v * m) / m; };
  const fmt = v => { const n = Number(v); return isFinite(n) ? String(rnd(n, 2)) : '0'; };
  function toInt(v, def) {
    if (typeof v === 'number' && isFinite(v)) return Math.max(0, Math.min(0xffffff, Math.floor(v))) & 0xffffff;
    if (typeof v === 'string') { let s = v.trim().replace('#', ''); if (/^[0-9a-fA-F]{6}$/.test(s)) return parseInt(s, 16); if (/^[0-9a-fA-F]{3}$/.test(s)) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2]; if (/^[0-9a-fA-F]{6}$/.test(s)) return parseInt(s, 16); }
    return def == null ? 0x586c64 : def;
  }
  const intHex = n => '#' + (n & 0xffffff).toString(16).padStart(6, '0');
  const clone = o => JSON.parse(JSON.stringify(o));

  // ===================================================================
  // 1. 工具与数据模型
  // ===================================================================
  const PRESET = {
    cover: { label: '掩体', color: 0x5b8394, w: 3, d: 2, h: 1.35, kind: 'wall', icon: '▣' },
    lowwall: { label: '矮墙', color: 0x9a8763, w: 5, d: 0.8, h: 1.05, kind: 'wall', icon: '▬' },
    platform: { label: '高台', color: 0x4f7f7a, w: 6, d: 6, h: 1.2, kind: 'wall', icon: '▤' },
    metal: { label: '金属箱', color: 0x7e938a, w: 2.4, d: 2.4, h: 1.9, kind: 'metal', icon: '◆' },
    auto: { label: '碰撞块', color: 0x5d7d8f, w: 2, d: 2, h: 1, kind: 'wall', icon: '▩' }
  };
  const TOOLS = {
    select: { label: '选择', icon: '↖', hint: '单击选中 · 拖动对象移动 · 拖右下角方块缩放' },
    pan: { label: '平移', icon: '✥', hint: '按住画布拖动视野（任意工具下按中键也可平移）' },
    cover: { label: '掩体', icon: '▣', hint: '在画布上点击或拖动，放置 3×2m 掩体' },
    lowwall: { label: '矮墙', icon: '▬', hint: '点击或拖动，放置 1m 高的矮墙' },
    platform: { label: '高台', icon: '▤', hint: '点击或拖动，放置 6×6m 高台；可跳上作战' },
    metal: { label: '金属箱', icon: '◆', hint: '点击或拖动，放置带霓虹边的金属箱' },
    spawn0: { label: '出生 A', icon: '◎', hint: '点击放置 / 拖动己方（蓝）出生点' },
    spawn1: { label: '出生 B', icon: '◉', hint: '点击放置 / 拖动敌方（红）出生点' },
    zone: { label: '据点', icon: '⊙', hint: '点击添加据点标记（最多 5 个），拖动调整位置' }
  };
  const SPAWN_COLORS = [0x62e7ff, 0xff8b7c];
  const store = { maps: [] };
  let ed = null;                 // 当前编辑器草稿
  let selection = null;          // {type:'obstacle'|'spawn'|'zone', index}
  let tool = 'select';
  let snapOn = true;
  let activeTab = 'editor';
  let modalShown = false;
  let uiBuilt = false;
  const view = { zoom: 1, panX: 0, panY: 0 };
  let drag = null;
  let hoverWorld = null;
  let spaceDown = false;
  let canvasSize = { w: 0, h: 0, dpr: 1 };
  let dirtyFlagUI = true;

  function newId(prefix) { return (prefix || 'custom_b2_') + Date.now().toString(36) + Math.floor(Math.random() * 46656).toString(36).padStart(3, '0'); }
  function gridStep() { return ed ? (ed.size * 2) / GRID_N : 1; }
  function halfLen() { return ed.size; }
  function newEditor() {
    return {
      id: newId('custom_b2_'), name: '未命名战术图', size: DEFAULT_SIDE / 2,
      ground: 0x3d4b4c, sky: 0x5297d2, obstacles: [],
      spawns: [[0, -DEFAULT_SIDE / 2 + 4], [0, DEFAULT_SIDE / 2 - 4]],
      zones: [[-15, 0], [0, 0], [15, 0]], mesh: null, modelInfo: null, dirty: true, updatedAt: 0
    };
  }
  function presetOf(o) {
    if (o.preset && PRESET[o.preset]) return o.preset;
    if (o.kind === 'metal') return 'metal';
    if (o.h <= 1.25 && Math.min(o.w, o.d) <= 1.2 && Math.max(o.w, o.d) >= 3.2) return 'lowwall';
    if (o.w >= 4 && o.d >= 4) return 'platform';
    return 'cover';
  }
  function kindLabel(o) {
    const p = presetOf(o);
    if (p === 'auto') return o.kind === 'metal' ? '碰撞块 · 金属' : '碰撞块';
    return PRESET[p].label + (o.kind === 'metal' && p !== 'metal' ? ' · 金属' : '');
  }
  function clampObstacle(o, S) {
    S = S == null ? halfLen() : S;
    const maxW = Math.min(24, S * 2 - 1);
    const w = rnd(clamp(o.w, 0.5, maxW), 2), d = rnd(clamp(o.d, 0.5, maxW), 2), h = rnd(clamp(o.h, 0.4, 10), 2);
    const x = rnd(clamp(o.x, -S + w / 2, S - w / 2), 2), z = rnd(clamp(o.z, -S + d / 2, S - d / 2), 2);
    const y = rnd(clamp(o.y || 0, 0, 4), 2);
    return {
      x, z, w, d, h, y, color: toInt(o.color, 0x586c64),
      kind: o.kind === 'metal' ? 'metal' : 'wall',
      preset: o.preset && PRESET[o.preset] ? o.preset : presetOf(o)
    };
  }
  function clampMarker(m, S) { S = S == null ? halfLen() : S; return [rnd(clamp(m[0], -S + 1.5, S - 1.5), 2), rnd(clamp(m[1], -S + 1.5, S - 1.5), 2)]; }

  function sanitizeMesh(raw) {
    if (!raw || typeof raw !== 'object') return null;
    if (!Array.isArray(raw.positions) || !Array.isArray(raw.indices) || !Array.isArray(raw.colors)) return null;
    if (raw.positions.length < 9 || raw.indices.length < 3 || raw.colors.length < 9) return null;
    const n = Math.floor(raw.positions.length / 3);
    const pos = [], col = [], idx = [];
    for (let i = 0; i < n * 3; i++) { const v = Number(raw.positions[i]); if (!isFinite(v)) return null; pos.push(rnd(v, 5)); }
    for (let i = 0; i < n * 3; i++) { const v = Number(raw.colors[i]); col.push(rnd(clamp(v, 0, 1), 4)); }
    for (let i = 0; i + 2 < raw.indices.length; i += 3) {
      const a = raw.indices[i] | 0, b = raw.indices[i + 1] | 0, c = raw.indices[i + 2] | 0;
      if (a < 0 || b < 0 || c < 0 || a >= n || b >= n || c >= n) continue;
      idx.push(a, b, c);
    }
    if (!idx.length) return null;
    const sc = Number(raw.scale); if (!isFinite(sc) || sc <= 0) return null;
    return { positions: pos, indices: idx, colors: col, scale: sc, offsetY: isFinite(Number(raw.offsetY)) ? Number(raw.offsetY) : 0 };
  }
  function sanitizeRecord(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const name = String(raw.name || '').trim().slice(0, 28); if (!name) return null;
    let oid = String(raw.id || '').toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 28);
    if (!oid.startsWith('custom_') || oid.length < 8) return null;
    const size = rnd(clamp(raw.size, MIN_SIDE / 2, MAX_SIDE / 2), 1);
    const obstacles = [];
    for (const o of (Array.isArray(raw.obstacles) ? raw.obstacles : []).slice(0, 260)) { if (o && typeof o === 'object') obstacles.push(clampObstacle(o, size)); }
    const mesh = sanitizeMesh(raw.mesh);
    if (!obstacles.length && !mesh) return null;
    let spawns = Array.isArray(raw.spawns) ? raw.spawns.filter(a => Array.isArray(a) && a.length >= 2).slice(0, 2).map(a => clampMarker(a, size)) : [];
    if (spawns.length < 2) spawns = [[0, -size + 4], [0, size - 4]];
    const zones = Array.isArray(raw.zones) ? raw.zones.filter(a => Array.isArray(a) && a.length >= 2).slice(0, 5).map(a => clampMarker(a, size)) : [];
    return {
      id: oid, name, size, ground: toInt(raw.ground, 0x3d4b4c), sky: toInt(raw.sky, 0x5297d2),
      obstacles, spawns, zones, mesh,
      modelInfo: mesh && raw.modelInfo && typeof raw.modelInfo === 'object' ? raw.modelInfo : null,
      updatedAt: Number(raw.updatedAt) || 0
    };
  }
  function buildCfg(rec) {
    const S = rec.size, obs = rec.obstacles.map(o => clampObstacle(o, S));
    const mesh = sanitizeMesh(rec.mesh);
    const custom = { obstacles: obs };
    if (mesh) { custom.mesh = mesh; if (rec.modelInfo) custom.modelInfo = rec.modelInfo; }
    const feats = ['可视化编辑', obs.length + ' 个障碍', (S * 2) + 'M × ' + (S * 2) + 'M'];
    if (mesh) feats.unshift((rec.modelInfo && rec.modelInfo.format ? rec.modelInfo.format : '3D') + ' 模型');
    return {
      id: rec.id, name: rec.name, en: 'CUSTOM MAP', desc: mesh ? '玩家导入的 3D 模型地图 · Beta 2' : '玩家在地图工坊绘制的地图 · Beta 2',
      size: S, ground: rec.ground == null ? 0x3d4b4c : rec.ground, sky: rec.sky == null ? 0x5297d2 : rec.sky,
      fog: 0x95b2be, sun: 0xffe6bd, ambient: 0xa8cce6, skyBottom: 0xb8d7e8,
      sunPower: 2.8, hemiPower: 2.2, fogDensity: 0.0022, acesExposure: 1.12, weather: 'clear',
      zones: rec.zones.map(z => [z[0], z[1]]), spawns: rec.spawns.map(s => [s[0], s[1]]),
      features: feats, winScore: 60, custom
    };
  }
  function persistStore() { localStorage.setItem(LS_KEY, JSON.stringify(store.maps)); }
  function loadStore() {
    store.maps = [];
    try {
      const raw = JSON.parse(localStorage.getItem(LS_KEY) || '[]');
      const arr = Array.isArray(raw) ? raw : (raw && Array.isArray(raw.maps) ? raw.maps : []);
      for (const r of arr) { const rec = sanitizeRecord(r); if (rec) store.maps.push(rec); }
    } catch (e) { console.warn('[B2 Maps] 读取本机地图失败', e); store.maps = []; }
  }
  function registerRecord(rec, silent) {
    let cfg;
    try { cfg = buildCfg(rec); } catch (e) { if (e && e.message === 'NOTHING') return null; throw e; }
    if (!cfg.custom.obstacles.length && !cfg.custom.mesh) { if (!silent) V26.toast('至少保留 1 个障碍物或导入一个 3D 模型', true); return null; }
    I.MAPS[cfg.id] = cfg;
    return cfg;
  }
  function registerDraftSoft() {
    if (!ed) return;
    if (!ed.obstacles.length && !ed.mesh) return;
    try { I.MAPS[ed.id] = buildCfg(recordFromEditor()); } catch (e) { console.warn('[B2 Maps] draft register', e); }
  }
  function recordFromEditor() {
    const rec = {
      id: ed.id, name: String(ed.name || '未命名战术图').trim().slice(0, 28) || '未命名战术图', size: ed.size,
      ground: ed.ground, sky: ed.sky, obstacles: ed.obstacles.map(o => clampObstacle(o, ed.size)),
      spawns: ed.spawns.map(s => [s[0], s[1]]), zones: ed.zones.map(z => [z[0], z[1]]), updatedAt: Date.now()
    };
    if (ed.mesh) {
      rec.mesh = { positions: ed.mesh.positions.slice(), indices: ed.mesh.indices.slice(), colors: ed.mesh.colors.slice(), scale: ed.mesh.scale, offsetY: ed.mesh.offsetY };
      rec.modelInfo = ed.modelInfo ? Object.assign({}, ed.modelInfo) : null;
    }
    return rec;
  }
  function editorFromRecord(rec) {
    const c = clone(rec);
    return {
      id: c.id, name: c.name, size: c.size, ground: c.ground, sky: c.sky,
      obstacles: (c.obstacles || []).map(o => clampObstacle(o, c.size)), spawns: c.spawns || [[0, -c.size + 4], [0, c.size - 4]],
      zones: c.zones || [], mesh: c.mesh || null, modelInfo: c.modelInfo || null, dirty: false, updatedAt: c.updatedAt || 0
    };
  }
  function editorFromLegacyCfg(cfg) {
    const raw = { id: newId('custom_b2_'), name: String(cfg.name || '旧地图').slice(0, 25) + ' · 改', size: clamp(cfg.size, MIN_SIDE / 2, MAX_SIDE / 2), ground: cfg.ground, sky: cfg.sky, obstacles: ((cfg.custom && cfg.custom.obstacles) || []).map(o => Object.assign({}, o, { preset: presetOf(o) })), spawns: cfg.spawns || [], zones: cfg.zones || [], updatedAt: 0 };
    const rec = sanitizeRecord(raw); if (!rec) return null;
    const e = editorFromRecord(rec); e.dirty = true; return e;
  }

  // ===================================================================
  // 2. 模型解析器（纯 JS，零外部库）
  // ===================================================================
  const OBJ_PALETTE = [0x6eb7d8, 0xe3a45f, 0x7fce9a, 0xc78bd9, 0xe27b7b, 0xd9cf72, 0x829fe6, 0x69c9c0, 0xb0b8c4];
  function boundsOf(pos) {
    let mnx = Infinity, mny = Infinity, mnz = Infinity, mxx = -Infinity, mxy = -Infinity, mxz = -Infinity;
    for (let i = 0; i + 2 < pos.length; i += 3) {
      const x = pos[i], y = pos[i + 1], z = pos[i + 2];
      if (!isFinite(x) || !isFinite(y) || !isFinite(z)) continue;
      if (x < mnx) mnx = x; if (x > mxx) mxx = x; if (y < mny) mny = y; if (y > mxy) mxy = y; if (z < mnz) mnz = z; if (z > mxz) mxz = z;
    }
    if (!isFinite(mnx)) return { min: [0, 0, 0], max: [0, 0, 0], size: [0, 0, 0] };
    return { min: [mnx, mny, mnz], max: [mxx, mxy, mxz], size: [mxx - mnx, mxy - mny, mxz - mnz] };
  }
  function parseOBJ(text) {
    if (typeof text !== 'string') throw new Error('OBJ 内容不是文本');
    text = text.replace(/^\uFEFF/, '').replace(/\\\r?\n/g, ' ');
    const lines = text.split(/\r?\n/);
    const verts = [];
    const matMap = new Map();
    let currentMat = '__default', currentColor = [0.58, 0.69, 0.76], sawUsemtl = false, sawColor = false;
    function matColor(name, idx) {
      if (matMap.has(name)) return matMap.get(name);
      let h = 0; for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
      const c = name === '__default' ? [0.58, 0.69, 0.76] : [(OBJ_PALETTE[h % OBJ_PALETTE.length] >> 16 & 255) / 255, (OBJ_PALETTE[h % OBJ_PALETTE.length] >> 8 & 255) / 255, (OBJ_PALETTE[h % OBJ_PALETTE.length] & 255) / 255];
      matMap.set(name, c); return c;
    }
    const positions = [], colors = [], indices = [], cache = new Map();
    let triangles = 0, skippedFaces = 0;
    for (let li = 0; li < lines.length; li++) {
      const line = lines[li].trim(); if (!line || line[0] === '#') continue;
      const tk = line.split(/\s+/); const kw = tk[0];
      if (kw === 'v') {
        const x = Number(tk[1]), y = Number(tk[2]), z = Number(tk[3]);
        let c = null;
        if (tk.length >= 7) {
          let r = Number(tk[4]), g = Number(tk[5]), b = Number(tk[6]);
          if (isFinite(r) && isFinite(g) && isFinite(b)) { if (r > 1.001 || g > 1.001 || b > 1.001) { r /= 255; g /= 255; b /= 255; } c = [clamp(r, 0, 1), clamp(g, 0, 1), clamp(b, 0, 1)]; sawColor = true; }
        }
        verts.push({ x: isFinite(x) ? x : NaN, y: isFinite(y) ? y : NaN, z: isFinite(z) ? z : NaN, c });
      } else if (kw === 'usemtl') {
        sawUsemtl = true; currentMat = tk.slice(1).join(' ') || '__default'; currentColor = matColor(currentMat);
      } else if ((kw === 'g' || kw === 'o') && !sawUsemtl) {
        const nm = tk.slice(1).join(' ') || '__default'; currentMat = 'grp:' + nm; currentColor = matColor(currentMat);
      } else if (kw === 'f') {
        const poly = [];
        for (let k = 1; k < tk.length; k++) {
          const first = tk[k].split('/')[0]; let vi = parseInt(first, 10); if (!isFinite(vi)) continue;
          if (vi < 0) vi = verts.length + vi; else vi = vi - 1;
          if (vi < 0 || vi >= verts.length) { vi = -1; }
          poly.push({ vi, color: currentColor });
        }
        if (poly.length < 3) { skippedFaces++; continue; }
        const addCorner = (corner, col) => {
          const v = verts[corner.vi]; if (!v || !isFinite(v.x)) return -1;
          const c = (sawColor && v.c) ? v.c : col;
          const key = corner.vi + '|' + currentMat; let idx = cache.get(key);
          if (idx == null) { idx = positions.length / 3; positions.push(v.x, v.y, v.z); colors.push(c[0], c[1], c[2]); cache.set(key, idx); }
          return idx;
        };
        for (let i = 1; i + 1 < poly.length; i++) {
          const a = addCorner(poly[0], currentColor), b = addCorner(poly[i], currentColor), c = addCorner(poly[i + 1], currentColor);
          if (a < 0 || b < 0 || c < 0) { skippedFaces++; continue; }
          if (a === b || b === c || a === c) { skippedFaces++; continue; }
          indices.push(a, b, c); triangles++;
        }
      }
    }
    if (!verts.length) throw new Error('OBJ 中没有顶点（v）');
    if (!triangles) throw new Error('OBJ 中没有可用的三角面（f）');
    const bounds = boundsOf(positions);
    return { format: 'OBJ', positions, colors, indices, vertexCount: positions.length / 3, triangleCount: triangles, bounds, skippedFaces, notes: skippedFaces ? ['跳过 ' + skippedFaces + ' 个退化/无效面'] : [] };
  }

  const GL_COMP = { 5120: ['getInt8', 1, 127], 5121: ['getUint8', 1, 255], 5122: ['getInt16', 2, 32767], 5123: ['getUint16', 2, 65535], 5125: ['getUint32', 4, 4294967295], 5126: ['getFloat32', 4, 1] };
  const GL_NCOMP = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
  const DRACO_MSG = '此文件使用 Draco 压缩，请导出未压缩 GLB/OBJ';
  function isDraco(obj) { if (!obj) return false; const exts = [].concat(obj.extensionsUsed || [], obj.extensionsRequired || []); if (exts.indexOf('KHR_draco_mesh_compression') >= 0) return true; const meshes = obj.meshes || []; for (const m of meshes) for (const p of (m && m.primitives) || []) if (p && p.extensions && p.extensions.KHR_draco_mesh_compression) return true; return false; }
  function mat4Identity() { return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; }
  function mat4Mul(a, b) {
    const o = new Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
      let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s;
    }
    return o;
  }
  function mat4TRS(node) {
    const t = node.translation || [0, 0, 0], q = node.rotation || [0, 0, 0, 1], s = node.scale || [1, 1, 1];
    let x = Number(q[0]) || 0, y = Number(q[1]) || 0, z = Number(q[2]) || 0, w = Number(q[3]); if (!isFinite(w)) w = 1;
    const ql = Math.hypot(x, y, z, w) || 1; x /= ql; y /= ql; z /= ql; w /= ql;
    const xx = x * x, yy = y * y, zz = z * z, xy = x * y, xz = x * z, yz = y * z, wx = w * x, wy = w * y, wz = w * z;
    const sx = Number(s[0]), sy = Number(s[1]), sz = Number(s[2]);
    return [
      (1 - 2 * (yy + zz)) * sx, (2 * (xy + wz)) * sx, (2 * (xz - wy)) * sx, 0,
      (2 * (xy - wz)) * sy, (1 - 2 * (xx + zz)) * sy, (2 * (yz + wx)) * sy, 0,
      (2 * (xz + wy)) * sz, (2 * (yz - wx)) * sz, (1 - 2 * (xx + yy)) * sz, 0,
      Number(t[0]) || 0, Number(t[1]) || 0, Number(t[2]) || 0, 1
    ];
  }
  function decodeBase64(b64) {
    const bin = atob(b64.replace(/\s+/g, '')); const out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out;
  }
  function decodeDataURI(uri) {
    const comma = uri.indexOf(','); if (comma < 0) throw new Error('无效的 data URI');
    const meta = uri.slice(5, comma), body = uri.slice(comma + 1);
    if (/;base64/i.test(meta)) return decodeBase64(body);
    const s = decodeURIComponent(body); const out = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 255; return out;
  }
  function readAccessor(json, buffers, index, intMode) {
    const acc = json.accessors && json.accessors[index];
    if (!acc) throw new Error('glTF accessor #' + index + ' 不存在');
    if (acc.sparse) throw new Error('暂不支持 sparse（稀疏）accessor，请导出普通网格');
    const comp = GL_COMP[acc.componentType];
    if (!comp) throw new Error('不支持的 accessor componentType：' + acc.componentType + '（仅支持未压缩的 float/uint/ushort 等）');
    const nc = GL_NCOMP[acc.type]; if (!nc) throw new Error('不支持的 accessor type：' + acc.type);
    const count = Number(acc.count) || 0;
    const out = new Float64Array(count * nc);
    if (acc.bufferView == null) return out;
    const bv = json.bufferViews && json.bufferViews[acc.bufferView]; if (!bv) throw new Error('glTF bufferView #' + acc.bufferView + ' 不存在');
    const buf = buffers[bv.buffer]; if (!buf) throw new Error('glTF buffer #' + bv.buffer + ' 缺少数据');
    const cs = comp[1], elem = cs * nc, stride = bv.byteStride ? Math.max(bv.byteStride, elem) : elem;
    const base = (bv.byteOffset || 0) + (acc.byteOffset || 0);
    if (base + (count - 1) * stride + elem > buf.byteLength && count > 0) throw new Error('glTF accessor #' + index + ' 超出 buffer 范围');
    const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    const fn = comp[0];
    for (let i = 0; i < count; i++) for (let c = 0; c < nc; c++) {
      const off = base + i * stride + c * cs; let v = dv[fn](off, true);
      if (!intMode && acc.normalized && acc.componentType !== 5126) {
        if (acc.componentType === 5120) v = Math.max(v / 127, -1); else if (acc.componentType === 5121) v /= 255; else if (acc.componentType === 5122) v = Math.max(v / 32767, -1); else if (acc.componentType === 5123) v /= 65535; else if (acc.componentType === 5125) v /= 4294967295;
      }
      out[i * nc + c] = v;
    }
    return out;
  }
  function parseGLTF(input, bin, displayName, fmt) {
    let json = input;
    if (typeof json === 'string') { try { json = JSON.parse(json.replace(/^\uFEFF/, '')); } catch (e) { throw new Error('不是有效的 glTF JSON：' + e.message); } }
    if (!json || typeof json !== 'object' || Array.isArray(json)) throw new Error('不是有效的 glTF 文件');
    if (isDraco(json)) throw new Error(DRACO_MSG);
    if (!json.asset || String(json.asset.version || '').split('.')[0] !== '2') throw new Error('仅支持 glTF 2.0（asset.version=' + (json.asset && json.asset.version) + '）');
    const usedExt = [].concat(json.extensionsUsed || [], json.extensionsRequired || []);
    if (usedExt.indexOf('EXT_meshopt_compression') >= 0 || usedExt.indexOf('KHR_meshopt_compression') >= 0) throw new Error('此文件使用 meshopt 压缩，暂不支持，请导出未压缩 GLB/OBJ');
    if (usedExt.indexOf('KHR_draco_mesh_compression') >= 0) throw new Error(DRACO_MSG);
    if (!Array.isArray(json.accessors) || !Array.isArray(json.bufferViews)) throw new Error('glTF 缺少 accessors / bufferViews');
    const buffers = (json.buffers || []).map((b, i) => {
      if (!b.uri) { if (i === 0 && bin) return bin instanceof Uint8Array ? bin : new Uint8Array(bin); throw new Error('glTF buffer #' + i + ' 缺少 BIN 数据'); }
      if (/^data:/i.test(b.uri)) return decodeDataURI(b.uri);
      throw new Error('glTF 引用了外部资源“' + b.uri + '”，请改用自包含的 .glb 或 data URI .gltf');
    });
    const positionsAll = [], colorsAll = [], indicesAll = [];
    let vertexBase = 0, primitiveCount = 0, triangleCount = 0, skipped = 0;
    const notes = [], mnames = [];
    function addPrimitive(node, meshIndex, world) {
      const mesh = json.meshes && json.meshes[meshIndex]; if (!mesh) return;
      for (const prim of mesh.primitives || []) {
        if (prim.extensions && prim.extensions.KHR_draco_mesh_compression) throw new Error(DRACO_MSG);
        const mode = prim.mode == null ? 4 : prim.mode;
        if (mode !== 4 && mode !== 5 && mode !== 6) { skipped++; notes.push('跳过非三角图元 mode=' + mode); continue; }
        const attrs = prim.attributes || {};
        if (attrs.POSITION == null) continue;
        const posAcc = json.accessors[attrs.POSITION]; if (!posAcc) throw new Error('POSITION accessor 缺失');
        const pos = readAccessor(json, buffers, attrs.POSITION, false); const n = Math.floor(pos.length / 3); if (!n) continue;
        let col = null, colNc = 3;
        if (attrs.COLOR_0 != null) { const ca = json.accessors[attrs.COLOR_0]; colNc = (ca && GL_NCOMP[ca.type]) || 3; col = readAccessor(json, buffers, attrs.COLOR_0, false); }
        let mat = prim.material != null && json.materials ? json.materials[prim.material] : null;
        if (prim.material != null) mnames.push((mat && mat.name) || ('#' + prim.material));
        const pbr = mat && mat.pbrMetallicRoughness ? mat.pbrMetallicRoughness : null;
        const bcf = (pbr && pbr.baseColorFactor) || null;
        const hasBase = !!(pbr && pbr.baseColorFactor);
        for (let i = 0; i < n; i++) {
          const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
          positionsAll.push(world[0] * x + world[4] * y + world[8] * z + world[12], world[1] * x + world[5] * y + world[9] * z + world[13], world[2] * x + world[6] * y + world[10] * z + world[14]);
          let r, g, b;
          if (col) {
            r = col[i * colNc]; g = col[i * colNc + 1]; b = col[i * colNc + 2];
            if (hasBase) { r *= bcf[0]; g *= bcf[1]; b *= bcf[2]; }
          } else if (hasBase) { r = bcf[0]; g = bcf[1]; b = bcf[2]; }
          else { r = 0.6; g = 0.73; b = 0.82; }
          colorsAll.push(clamp(r, 0, 1), clamp(g, 0, 1), clamp(b, 0, 1));
        }
        let idx = prim.indices != null ? readAccessor(json, buffers, prim.indices, true) : null;
        const getI = i => idx ? idx[i] : i;
        const total = idx ? idx.length : n;
        let localTris = [];
        if (mode === 4) { for (let i = 0; i + 2 < total; i += 3) localTris.push([getI(i), getI(i + 1), getI(i + 2)]); }
        else if (mode === 5) { for (let i = 0; i + 2 < total; i++) { if (i % 2 === 0) localTris.push([getI(i), getI(i + 1), getI(i + 2)]); else localTris.push([getI(i + 1), getI(i), getI(i + 2)]); } }
        else { for (let i = 1; i + 1 < total; i++) localTris.push([getI(0), getI(i), getI(i + 1)]); }
        for (const tri of localTris) {
          let ok = true; for (const v of tri) { if (!isFinite(v) || v < 0 || v >= n) { ok = false; break; } }
          if (!ok || tri[0] === tri[1] || tri[1] === tri[2] || tri[0] === tri[2]) { skipped++; continue; }
          indicesAll.push(vertexBase + tri[0], vertexBase + tri[1], vertexBase + tri[2]); triangleCount++;
        }
        vertexBase += n; primitiveCount++;
      }
    }
    const nodes = json.nodes || [];
    let roots = [];
    if (Array.isArray(json.scenes) && json.scenes.length) { const sc = json.scenes[json.scene != null ? json.scene : 0] || json.scenes[0]; roots = (sc && sc.nodes) || []; }
    if (!roots.length) { const childSet = new Set(); nodes.forEach(n => (n.children || []).forEach(c => childSet.add(c))); roots = nodes.map((_, i) => i).filter(i => !childSet.has(i)); if (!roots.length) roots = nodes.map((_, i) => i); }
    const idm = mat4Identity();
    const inPath = new Set();
    function visit(ni, parent) {
      const node = nodes[ni]; if (!node || inPath.has(ni)) return;
      let local;
      if (Array.isArray(node.matrix) && node.matrix.length === 16) local = node.matrix.map(Number);
      else local = mat4TRS(node);
      if (local.length < 16 || local.some(v => !isFinite(v))) local = mat4Identity();
      const world = mat4Mul(parent, local);
      inPath.add(ni);
      if (node.mesh != null) addPrimitive(node, node.mesh, world);
      for (const c of node.children || []) visit(c, world);
      inPath.delete(ni);
    }
    for (const r of roots) visit(r, idm);
    if (!positionsAll.length || !indicesAll.length) throw new Error('模型中没找到可渲染的三角形网格（仅支持三角网格，不含点/线）');
    const bounds = boundsOf(positionsAll);
    return { format: fmt || 'GLTF', positions: positionsAll, colors: colorsAll, indices: indicesAll, vertexCount: positionsAll.length / 3, triangleCount, bounds, skippedFaces: skipped, notes, primitiveCount, materials: Array.from(new Set(mnames)) };
  }
  function parseGLB(input) {
    let u8;
    if (input instanceof Uint8Array) u8 = input; else if (input instanceof ArrayBuffer) u8 = new Uint8Array(input); else throw new Error('GLB 输入必须是 ArrayBuffer');
    if (u8.byteLength < 20) throw new Error('GLB 文件过短或不完整');
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    if (dv.getUint32(0, true) !== 0x46546C67) throw new Error('不是有效的 GLB 文件（缺少 glTF 魔数）');
    const ver = dv.getUint32(4, true); if (ver !== 2) throw new Error('仅支持 glTF 2.0 的 GLB（当前版本 ' + ver + '）');
    let json = null, bin = null, off = 12;
    while (off + 8 <= u8.byteLength) {
      const len = dv.getUint32(off, true), type = dv.getUint32(off + 4, true), start = off + 8;
      if (start + len > u8.byteLength) { if (!json) throw new Error('GLB 数据块被截断'); break; }
      if (type === 0x4E4F534A) {
        try { json = JSON.parse(new TextDecoder('utf-8').decode(u8.subarray(start, start + len)).replace(/\0+$/g, '').trim()); }
        catch (e) { throw new Error('GLB 的 JSON 块解析失败：' + e.message); }
      } else if (type === 0x004E4942) bin = u8.subarray(start, start + len);
      off = start + len; if (len % 4) off += 4 - (len % 4);
    }
    if (!json) throw new Error('GLB 缺少 JSON 块');
    return parseGLTF(json, bin, '', 'GLB');
  }
  function parseModelBuffer(buffer, name) {
    const lower = String(name || '').toLowerCase();
    const ext = lower.slice(lower.lastIndexOf('.') + 1);
    if (ext === 'obj') return parseOBJ(new TextDecoder('utf-8').decode(new Uint8Array(buffer)));
    if (ext === 'glb') return parseGLB(buffer);
    if (ext === 'gltf') return parseGLTF(new TextDecoder('utf-8').decode(new Uint8Array(buffer)), null, name, 'GLTF');
    throw new Error('仅支持 .glb / .gltf / .obj 文件');
  }
  function makeMeshData(parsed) {
    const b = parsed.bounds, dx = b.size[0], dy = b.size[1], dz = b.size[2];
    const cx = (b.max[0] + b.min[0]) / 2, cz = (b.max[2] + b.min[2]) / 2, minY = b.min[1];
    const foot = Math.max(dx, dz);
    let scale = Infinity;
    if (foot > 1e-9) scale = Math.min(scale, MODEL_TARGET_FOOT / foot);
    if (dy > 1e-9) scale = Math.min(scale, MODEL_MAX_HEIGHT / dy);
    if (!isFinite(scale) || scale <= 0) scale = 1;
    scale = Number(Math.max(1e-6, Math.min(scale, 1e6)).toPrecision(7));
    const P = parsed.positions, C = parsed.colors, n = Math.floor(P.length / 3);
    const pos = new Array(n * 3), col = new Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = rnd(P[i * 3] - cx, 5); pos[i * 3 + 1] = rnd(P[i * 3 + 1] - minY, 5); pos[i * 3 + 2] = rnd(P[i * 3 + 2] - cz, 5);
      col[i * 3] = rnd(clamp(C[i * 3] == null ? 0.65 : C[i * 3], 0, 1), 4); col[i * 3 + 1] = rnd(clamp(C[i * 3 + 1] == null ? 0.75 : C[i * 3 + 1], 0, 1), 4); col[i * 3 + 2] = rnd(clamp(C[i * 3 + 2] == null ? 0.85 : C[i * 3 + 2], 0, 1), 4);
    }
    const mesh = { positions: pos, indices: parsed.indices.slice(), colors: col, scale, offsetY: MODEL_OFFSET_Y };
    return { mesh, placed: { size: [rnd(dx * scale, 3), rnd(dy * scale, 3), rnd(dz * scale, 3)], bounds: [[rnd(b.min[0] * scale, 3), rnd(b.min[1] * scale, 3) + MODEL_OFFSET_Y, rnd(b.min[2] * scale, 3)], [rnd(b.max[0] * scale, 3), rnd(b.max[1] * scale, 3) + MODEL_OFFSET_Y, rnd(b.max[2] * scale, 3)]] } };
  }

  // ---------- 自动碰撞：投影栅格化（2m 网格）+ 贪心合并 ----------
  function generateCollision(mesh, S) {
    const cell = MODEL_CELL, origin = -S, nCell = Math.round((S * 2) / cell);
    const P = mesh.positions, C = mesh.colors, IX = mesh.indices, sc = mesh.scale, oy = mesh.offsetY || 0;
    const area = new Map(), edge = new Map(), KEY = (ix, iz) => ix + ',' + iz;
    function add(map, ix, iz, y, r, g, b) {
      if (ix < 0 || iz < 0 || ix >= nCell || iz >= nCell) return;
      const key = KEY(ix, iz); let c = map.get(key);
      if (!c) { c = { ix, iz, min: y, max: y, r, g, b, wsum: 1 }; map.set(key, c); return; }
      if (y < c.min) c.min = y;
      if (y > c.max + 1e-4) { c.max = y; c.r = r; c.g = g; c.b = b; }
      else if (Math.abs(y - c.max) <= 1e-4) { c.wsum++; c.r += (r - c.r) / c.wsum; c.g += (g - c.g) / c.wsum; c.b += (b - c.b) / c.wsum; c.max = Math.max(c.max, y); }
    }
    const sample = (map, x, y, z, r, g, b) => { add(map, Math.floor((x - origin) / cell + 1e-9), Math.floor((z - origin) / cell + 1e-9), y, r, g, b); };
    for (let t = 0; t + 2 < IX.length; t += 3) {
      const i0 = IX[t] * 3, i1 = IX[t + 1] * 3, i2 = IX[t + 2] * 3;
      const x0 = P[i0] * sc, y0 = P[i0 + 1] * sc + oy, z0 = P[i0 + 2] * sc;
      const x1 = P[i1] * sc, y1 = P[i1 + 1] * sc + oy, z1 = P[i1 + 2] * sc;
      const x2 = P[i2] * sc, y2 = P[i2 + 1] * sc + oy, z2 = P[i2 + 2] * sc;
      const r0 = C[i0], g0 = C[i0 + 1], b0 = C[i0 + 2], r1 = C[i1], g1 = C[i1 + 1], b1 = C[i1 + 2], r2 = C[i2], g2 = C[i2 + 1], b2 = C[i2 + 2];
      const den = (z1 - z2) * (x0 - x2) + (x2 - x1) * (z0 - z2);
      if (Math.abs(den) > 1e-8) {
        let minx = Math.min(x0, x1, x2), maxx = Math.max(x0, x1, x2), minz = Math.min(z0, z1, z2), maxz = Math.max(z0, z1, z2);
        let gx0 = Math.max(0, Math.floor((minx - origin) / cell) - 1), gx1 = Math.min(nCell - 1, Math.floor((maxx - origin) / cell) + 1);
        let gz0 = Math.max(0, Math.floor((minz - origin) / cell) - 1), gz1 = Math.min(nCell - 1, Math.floor((maxz - origin) / cell) + 1);
        let hit = false;
        for (let gz = gz0; gz <= gz1; gz++) for (let gx = gx0; gx <= gx1; gx++) {
          const mx = origin + (gx + 0.5) * cell, mz = origin + (gz + 0.5) * cell;
          const w0 = ((z1 - z2) * (mx - x2) + (x2 - x1) * (mz - z2)) / den;
          const w1 = ((z2 - z0) * (mx - x2) + (x0 - x2) * (mz - z2)) / den;
          const w2 = 1 - w0 - w1;
          if (w0 >= -1e-5 && w1 >= -1e-5 && w2 >= -1e-5) {
            const a = Math.max(0, w0), b = Math.max(0, w1), c = Math.max(0, w2), s = a + b + c || 1;
            add(area, gx, gz, (a * y0 + b * y1 + c * y2) / s, (a * r0 + b * r1 + c * r2) / s, (a * g0 + b * g1 + c * g2) / s, (a * b0 + b * b1 + c * b2) / s); hit = true;
          }
        }
        if (!hit) { sample(area, x0, y0, z0, r0, g0, b0); sample(area, x1, y1, z1, r1, g1, b1); sample(area, x2, y2, z2, r2, g2, b2); }
      } else {
        const pts = [[x0, y0, z0, r0, g0, b0], [x1, y1, z1, r1, g1, b1], [x2, y2, z2, r2, g2, b2]];
        for (let e = 0; e < 3; e++) {
          const A = pts[e], B = pts[(e + 1) % 3]; const len = Math.hypot(B[0] - A[0], B[2] - A[2]);
          const steps = Math.max(1, Math.ceil(len / (cell * 0.2)));
          for (let k = 0; k <= steps; k++) {
            const f = k / steps;
            sample(edge, A[0] + (B[0] - A[0]) * f, A[1] + (B[1] - A[1]) * f + (e === 0 ? (B[1] - A[1]) * 0 : 0), A[2] + (B[2] - A[2]) * f, A[3] + (B[3] - A[3]) * f, A[4] + (B[4] - A[4]) * f, A[5] + (B[5] - A[5]) * f);
            if (len > 1e-9) {
              // 同时采样相邻边高度，避免从底到顶的跨度只覆盖端点高度
              const yy = A[1] + (B[1] - A[1]) * f; sample(edge, A[0] + (B[0] - A[0]) * f, yy, A[2] + (B[2] - A[2]) * f, A[3] + (B[3] - A[3]) * f, A[4] + (B[4] - A[4]) * f, A[5] + (B[5] - A[5]) * f);
            }
          }
        }
      }
    }
    const HEIGHT_MIN = 0.35;
    let primary = new Map();
    for (const c of area.values()) if (c.max >= HEIGHT_MIN) primary.set(KEY(c.ix, c.iz), Object.assign({}, c));
    if (primary.size) {
      for (const [k, e] of edge) { const a = primary.get(k); if (a) { if (e.max > a.max) { a.max = e.max; a.r = e.r; a.g = e.g; a.b = e.b; } if (e.min < a.min) a.min = e.min; } }
    } else {
      for (const [k, e] of edge) if (e.max >= HEIGHT_MIN) primary.set(k, Object.assign({}, e));
    }
    const cells = new Map();
    for (const [k, c] of primary) {
      let base = 0; const thick = c.max - c.min;
      if (c.min > 0.35 && thick >= 0.35) base = c.min;
      let height = c.max - base; if (height < HEIGHT_MIN) continue;
      if (base + height > 9.8) height = Math.max(0.4, 9.8 - base);
      const col = [Math.round(clamp(c.r, 0, 1) * 255), Math.round(clamp(c.g, 0, 1) * 255), Math.round(clamp(c.b, 0, 1) * 255)];
      const lum = (col[0] + col[1] + col[2]) / 3;
      if (lum < 38) { col[0] = Math.max(col[0], 82); col[1] = Math.max(col[1], 112); col[2] = Math.max(col[2], 132); }
      cells.set(k, { ix: c.ix, iz: c.iz, h: rnd(height, 2), y: rnd(base, 2), color: (col[0] << 16) | (col[1] << 8) | col[2] });
    }
    const used = new Set(), rects = [];
    const sorted = Array.from(cells.values()).sort((a, b) => a.iz - b.iz || a.ix - b.ix);
    const similar = (a, b) => b && !used.has(KEY(b.ix, b.iz)) && Math.abs(a.h - b.h) <= 0.26 && Math.abs(a.y - b.y) <= 0.26;
    for (const seed of sorted) {
      const sk = KEY(seed.ix, seed.iz); if (used.has(sk)) continue;
      let w = 1; while (w < nCell - seed.ix && similar(seed, cells.get(KEY(seed.ix + w, seed.iz)))) w++;
      let d = 1;
      outer: while (seed.iz + d < nCell) {
        for (let x = seed.ix; x < seed.ix + w; x++) { const c = cells.get(KEY(x, seed.iz + d)); if (!similar(seed, c)) break outer; }
        d++;
      }
      for (let dz = 0; dz < d; dz++) for (let dx = 0; dx < w; dx++) used.add(KEY(seed.ix + dx, seed.iz + dz));
      const x = rnd(origin + (seed.ix + w / 2) * cell, 2), z = rnd(origin + (seed.iz + d / 2) * cell, 2);
      rects.push({ x, z, w: w * cell, d: d * cell, h: seed.h, y: seed.y, color: seed.color, kind: (seed.h >= 1.8 || seed.y > 0.5) ? 'metal' : 'wall', preset: 'auto' });
    }
    let truncated = false;
    if (rects.length > MODEL_MAX_BOXES) { truncated = true; rects.sort((a, b) => b.w * b.d * b.h - a.w * a.d * a.h); rects.length = MODEL_MAX_BOXES; rects.sort((a, b) => a.z - b.z || a.x - b.x); }
    return { obstacles: rects.map(o => clampObstacle(o, S)), cellCount: cells.size, truncated };
  }

  // ===================================================================
  // 3. Three.js 渲染：工坊 3D 预览 + 游戏内 custom.mesh
  // ===================================================================
  const preview = { renderer: null, scene: null, camera: null, mesh: null, grid: null, raf: 0, active: false, theta: 0.72, phi: 1.08, radius: 24, dist0: 24, last: 0, dragging: false, lx: 0, ly: 0, centerY: 1.5 };
  function buildBufferGeometry(mesh, bakeOffset) {
    const P = mesh.positions, C = mesh.colors, sc = mesh.scale, oy = bakeOffset ? (mesh.offsetY || 0) : 0;
    const arr = new Float32Array(P.length);
    for (let i = 0; i < P.length; i += 3) { arr[i] = P[i] * sc; arr[i + 1] = P[i + 1] * sc + oy; arr[i + 2] = P[i + 2] * sc; }
    const carr = new Float32Array(C.length); for (let i = 0; i < C.length; i++) carr[i] = C[i];
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(arr, 3));
    g.setAttribute('color', new T.BufferAttribute(carr, 3));
    g.setIndex(mesh.indices);
    g.computeVertexNormals(); g.computeBoundingBox(); g.computeBoundingSphere();
    return g;
  }
  function ensurePreview() {
    const canvas = $id('b2m-preview-canvas'); if (!canvas) return false;
    if (!preview.renderer) {
      try {
        preview.renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'default' });
        preview.renderer.setClearColor(0x000000, 0);
        if ('outputColorSpace' in preview.renderer && T.SRGBColorSpace) preview.renderer.outputColorSpace = T.SRGBColorSpace;
        if (T.ACESFilmicToneMapping) { preview.renderer.toneMapping = T.ACESFilmicToneMapping; preview.renderer.toneMappingExposure = 1.08; }
        preview.scene = new T.Scene();
        preview.camera = new T.PerspectiveCamera(40, 1, 0.05, 800);
        const hemi = new T.HemisphereLight(0xe7f7ff, 0x1c2a3a, 2.0); preview.scene.add(hemi);
        const key = new T.DirectionalLight(0xfff1d6, 3.0); key.position.set(7, 12, 9); preview.scene.add(key);
        const fill = new T.DirectionalLight(0x6bdcff, 1.6); fill.position.set(-9, 5, -6); preview.scene.add(fill);
        const rim = new T.DirectionalLight(0xffc56e, 1.2); rim.position.set(0, 3, -10); preview.scene.add(rim);
        preview.grid = new T.GridHelper(60, 60, 0x4aa7c4, 0x234257);
        if (preview.grid.material) { preview.grid.material.transparent = true; preview.grid.material.opacity = 0.36; preview.grid.material.depthWrite = false; }
        preview.scene.add(preview.grid);
      } catch (e) { console.warn('[B2 Maps] preview renderer failed', e); preview.renderer = null; return false; }
    }
    return true;
  }
  function setPreviewMesh(mesh, info) {
    if (!ensurePreview()) return;
    if (preview.mesh) { preview.scene.remove(preview.mesh); preview.mesh.geometry.dispose(); preview.mesh.material.dispose(); preview.mesh = null; }
    const geo = buildBufferGeometry(mesh, true);
    const mat = new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, roughness: 0.68, metalness: 0.16, wireframe: !!(guardedCheck('b2m-wire') && $id('b2m-wire').checked) });
    preview.mesh = new T.Mesh(geo, mat); preview.scene.add(preview.mesh);
    const size = (info && info.placed && info.placed.size) || [10, 4, 10];
    const diag = Math.max(4, Math.hypot(size[0], size[1], size[2]));
    preview.dist0 = diag * 1.35; preview.radius = preview.dist0; preview.centerY = size[1] * 0.4;
    const gs = Math.max(12, Math.ceil(Math.max(size[0], size[2]) * 1.5 / 2) * 2);
    preview.scene.remove(preview.grid);
    preview.grid = new T.GridHelper(gs, Math.max(6, Math.round(gs / 2)), 0x54c8e8, 0x234257);
    if (preview.grid.material) { preview.grid.material.transparent = true; preview.grid.material.opacity = 0.4; preview.grid.material.depthWrite = false; }
    preview.grid.position.y = 0.0; preview.scene.add(preview.grid);
    preview.theta = 0.72; preview.phi = 1.08;
  }
  function guardedCheck(id) { const el = $id(id); return !!el; }
  function previewResize() {
    const canvas = $id('b2m-preview-canvas'); if (!canvas || !preview.renderer) return;
    const w = canvas.clientWidth || 500, h = canvas.clientHeight || 360, dpr = Math.min(2, window.devicePixelRatio || 1);
    preview.renderer.setPixelRatio(dpr); preview.renderer.setSize(w, h, false); preview.camera.aspect = w / h; preview.camera.updateProjectionMatrix();
  }
  function previewLoop(now) {
    preview.raf = 0; if (!preview.active || !preview.renderer || !modalShown) return;
    const t = now || performance.now(); const dt = Math.min(0.05, preview.last ? (t - preview.last) / 1000 : 0.016); preview.last = t;
    if (activeTab === 'import' && !preview.dragging) preview.theta += dt * 0.22;
    const sp = Math.sin(preview.phi), cp = Math.cos(preview.phi);
    preview.camera.position.set(preview.radius * sp * Math.sin(preview.theta), preview.centerY + preview.radius * cp, preview.radius * sp * Math.cos(preview.theta));
    preview.camera.lookAt(0, preview.centerY, 0);
    try { preview.renderer.render(preview.scene, preview.camera); } catch (e) { console.warn('[B2 Maps] preview render', e); return; }
    preview.raf = requestAnimationFrame(previewLoop);
  }
  function startPreview() { if (!preview.active || !modalShown || activeTab !== 'import' || !preview.mesh) return; if (preview.raf) return; preview.last = 0; preview.raf = requestAnimationFrame(previewLoop); }
  function stopPreview() { preview.active = false; if (preview.raf) cancelAnimationFrame(preview.raf); preview.raf = 0; }
  function renderPreviewNow() { if (!preview.mesh || !preview.renderer) return; previewResize(); previewLoop(performance.now()); preview.raf = 0; }

  // 游戏内：用原模型渲染 custom.mesh，隐藏同一批自动碰撞盒的方块外观（碰撞数据仍在引擎内）
  const gameMesh = { group: null, mapId: null, geometry: null, material: null, pendingHideFor: null };
  function disposeGameMesh() {
    if (gameMesh.group && gameMesh.group.parent) gameMesh.group.parent.remove(gameMesh.group);
    if (gameMesh.geometry) gameMesh.geometry.dispose(); if (gameMesh.material) gameMesh.material.dispose();
    gameMesh.group = null; gameMesh.geometry = null; gameMesh.material = null; gameMesh.mapId = null;
  }
  function ensureGameMesh(cfg) {
    if (gameMesh.mapId === cfg.id && gameMesh.group) return gameMesh.group;
    disposeGameMesh();
    const mesh = cfg.custom && cfg.custom.mesh; if (!mesh || !I.scene) return null;
    const geo = buildBufferGeometry(mesh, false);
    const mat = new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, roughness: 0.66, metalness: 0.18, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    const m = new T.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; m.name = 'b2m-custom-mesh';
    m.position.y = mesh.offsetY || 0;
    const group = new T.Group(); group.name = 'b2m-map-mesh'; group.add(m);
    I.scene.add(group);
    gameMesh.group = group; gameMesh.geometry = geo; gameMesh.material = mat; gameMesh.mapId = cfg.id;
    return group;
  }
  function hideAutoBoxVisuals(cfg) {
    const obs = (cfg.custom && cfg.custom.obstacles) || []; if (!obs.length || !I.scene) return 0;
    const wanted = new Map();
    for (const o of obs) { const k = rnd(o.x, 1) + '|' + rnd((o.y || 0) + o.h / 2, 1) + '|' + rnd(o.z, 1); wanted.set(k, (wanted.get(k) || 0) + 1); }
    let hidden = 0;
    try {
      I.scene.traverse(o => {
        if (!o || !o.isMesh || !o.userData || !o.userData.obstacle || !o.visible) return;
        const p = o.position; const k = rnd(p.x, 1) + '|' + rnd(p.y, 1) + '|' + rnd(p.z, 1);
        const n = wanted.get(k); if (n > 0) { o.visible = false; wanted.set(k, n - 1); hidden++; }
      });
    } catch (e) { }
    return hidden;
  }
  function gameTick(stateName) {
    try {
      const active = stateName === 'PLAYING' || stateName === 'PAUSED' || stateName === 'RESULT';
      const mid = active && G.match ? G.match.map : null;
      const cfg = mid && I.MAPS[mid];
      if (!cfg || !cfg.custom || !cfg.custom.mesh) {
        if (gameMesh.group) gameMesh.group.visible = false;
        if (gameMesh.mapId && !cfg) disposeGameMesh();
        return;
      }
      const grp = ensureGameMesh(cfg); if (!grp) return;
      grp.visible = true;
      if (gameMesh.mapId !== mid) { /* already set by ensure */ }
      if (gameMesh.pendingHideFor === mid || !gameMesh.hiddenFor || gameMesh.hiddenFor !== mid + ':' + (cfg.custom.obstacles || []).length) {
        // 每次进入/重开都重新隐藏新生成的碰撞盒外观；记一个小节流避免每帧遍历
        if (!gameMesh._hideFrames || gameMesh._hideFrames <= 0) { hideAutoBoxVisuals(cfg); gameMesh._hideFrames = 3; gameMesh.hiddenFor = mid + ':' + (cfg.custom.obstacles || []).length; gameMesh.pendingHideFor = null; }
        else gameMesh._hideFrames--;
      }
    } catch (e) { console.warn('[B2 Maps] game mesh tick', e); }
  }
  try {
    G.on('matchStart', e => { gameMesh.pendingHideFor = e && e.map; gameMesh._hideFrames = 0; if (gameMesh.mapId && e && e.map !== gameMesh.mapId) { gameMesh.group && (gameMesh.group.visible = false); } });
    G.on('matchEnd', () => { gameMesh.pendingHideFor = null; gameMesh._hideFrames = 0; });
  } catch (e) { }
  (function hookRender() {
    const prev = V26.beforeRender;
    V26.beforeRender = function (dt, stateName) {
      if (typeof prev === 'function') { try { prev.apply(this, arguments); } catch (e) { } }
      if (modalShown) { /* 模态打开时主循环可能暂停，无需处理 */ }
      gameTick(stateName || G.state);
    };
  })();

  // ===================================================================
  // 4. 2D 画布编辑器
  // ===================================================================
  const canvas = () => $id('b2m-canvas');
  function baseScale(w, h) { return Math.min((w - 46) / (ed.size * 2), (h - 46) / (ed.size * 2)); }
  function screenMetrics() { const c = canvas(); return { w: c ? c.clientWidth : 600, h: c ? c.clientHeight : 400 }; }
  function w2s(wx, wz) { const m = screenMetrics(); const s = baseScale(m.w, m.h) * view.zoom; return { x: m.w / 2 + view.panX + wx * s, y: m.h / 2 + view.panY + wz * s }; }
  function s2w(sx, sy) { const m = screenMetrics(); const s = baseScale(m.w, m.h) * view.zoom; return { x: (sx - m.w / 2 - view.panX) / s, z: (sy - m.h / 2 - view.panY) / s }; }
  function snapV(v) { if (!snapOn) return rnd(v, 2); const g = gridStep(); return rnd(Math.round(v / g) * g, 2); }
  function hitTest(sx, sy) {
    const m = screenMetrics();
    // 右下角缩放手柄（仅当有障碍物选中）
    if (selection && selection.type === 'obstacle') {
      const o = ed.obstacles[selection.index];
      if (o) { const p = w2s(o.x + o.w / 2, o.z + o.d / 2); if (Math.hypot(sx - p.x, sy - p.y) <= 13) return { type: 'handle', index: selection.index }; }
    }
    // 出生点与据点优先（显示在顶层）
    for (let i = ed.spawns.length - 1; i >= 0; i--) { const p = w2s(ed.spawns[i][0], ed.spawns[i][1]); if (Math.hypot(sx - p.x, sy - p.y) <= 15) return { type: 'spawn', index: i }; }
    for (let i = ed.zones.length - 1; i >= 0; i--) { const p = w2s(ed.zones[i][0], ed.zones[i][1]); if (Math.hypot(sx - p.x, sy - p.y) <= 15) return { type: 'zone', index: i }; }
    for (let i = ed.obstacles.length - 1; i >= 0; i--) { const o = ed.obstacles[i]; const a = w2s(o.x - o.w / 2, o.z - o.d / 2), b = w2s(o.x + o.w / 2, o.z + o.d / 2); if (sx >= a.x && sx <= b.x && sy >= a.y && sy <= b.y) return { type: 'obstacle', index: i }; }
    return null;
  }
  function insideField(w) { return w.x >= -ed.size && w.x <= ed.size && w.z >= -ed.size && w.z <= ed.size; }
  function ensureCanvasSize() {
    const c = canvas(); if (!c) return;
    const w = Math.max(1, c.clientWidth), h = Math.max(1, c.clientHeight), dpr = Math.min(2, window.devicePixelRatio || 1);
    canvasSize = { w, h, dpr };
    const pw = Math.round(w * dpr), ph = Math.round(h * dpr);
    if (c.width !== pw || c.height !== ph) { c.width = pw; c.height = ph; }
  }
  function roundRect(ctx, x, y, w, h, r) { r = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2); ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  let drawQueued = false;
  function requestDraw() { if (drawQueued) return; drawQueued = true; requestAnimationFrame(() => { drawQueued = false; drawCanvas(); }); }
  function drawCanvas() {
    const c = canvas(); if (!c || !ed) return; ensureCanvasSize(); const ctx = c.getContext('2d'); if (!ctx) return;
    const w = canvasSize.w, h = canvasSize.h, dpr = canvasSize.dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
    // 背景
    let bg = ctx.createRadialGradient(w * 0.5, h * 0.42, 10, w * 0.5, h * 0.5, Math.max(w, h) * 0.75);
    bg.addColorStop(0, '#10283a'); bg.addColorStop(0.55, '#0a1926'); bg.addColorStop(1, '#06101a'); ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    const S = ed.size, wf0 = w2s(-S, -S), wf1 = w2s(S, S), fw = wf1.x - wf0.x, fh = wf1.y - wf0.y;
    // 场地底色
    let fg = ctx.createLinearGradient(wf0.x, wf0.y, wf1.x, wf1.y); fg.addColorStop(0, 'rgba(29,62,82,.72)'); fg.addColorStop(0.5, 'rgba(16,39,55,.82)'); fg.addColorStop(1, 'rgba(12,29,44,.86)');
    ctx.save(); roundRect(ctx, wf0.x, wf0.y, fw, fh, 6); ctx.fillStyle = fg; ctx.fill(); ctx.clip();
    // 柔和主区高光
    let glow = ctx.createRadialGradient(w2s(0, 0).x, w2s(0, 0).y, 0, w2s(0, 0).x, w2s(0, 0).y, Math.max(fw, fh) * 0.55); glow.addColorStop(0, 'rgba(86,203,236,.10)'); glow.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = glow; ctx.fillRect(wf0.x, wf0.y, fw, fh);
    // 网格
    const step = fw / GRID_N;
    for (let i = 0; i <= GRID_N; i++) {
      const major = i % 5 === 0, axis = i === GRID_N / 2;
      ctx.strokeStyle = axis ? 'rgba(255,214,120,.34)' : (major ? 'rgba(126,202,232,.24)' : 'rgba(126,202,232,.09)');
      ctx.lineWidth = axis ? 1.1 : (major ? 0.9 : 0.6);
      const x = wf0.x + i * step, y = wf0.y + i * (fh / GRID_N);
      ctx.beginPath(); ctx.moveTo(x, wf0.y); ctx.lineTo(x, wf1.y); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(wf0.x, y); ctx.lineTo(wf1.x, y); ctx.stroke();
    }
    ctx.restore();
    // 外框
    ctx.save(); roundRect(ctx, wf0.x, wf0.y, fw, fh, 6); ctx.strokeStyle = 'rgba(117,224,255,.62)'; ctx.lineWidth = 1.3; ctx.stroke(); ctx.restore();
    // 坐标刻度（沿上边与左边，间隔 10 格）
    ctx.save(); ctx.font = '600 9px Consolas, monospace'; ctx.fillStyle = 'rgba(166,217,236,.72)'; ctx.textBaseline = 'top';
    for (let i = 0; i <= GRID_N; i += 10) { const wx = -S + (2 * S) * i / GRID_N; const x = wf0.x + i * step; const txt = (i === 0 ? '' : '+') + rnd(wx, 1); ctx.textAlign = 'center'; ctx.fillText(txt + (i === GRID_N ? '' : '') + (i === GRID_N ? 'm' : ''), x, Math.max(3, wf0.y - 14)); ctx.textAlign = 'right'; const zy = wf0.y + i * (fh / GRID_N); const ztxt = (i === 0 ? '' : '+') + rnd(wx, 1); ctx.fillText(ztxt + (i === GRID_N ? 'm' : ''), Math.max(34, wf0.x - 5), Math.max(3, zy - 4)); }
    ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(108,231,255,.75)'; ctx.fillText('X ↗', wf1.x - 22, Math.max(3, wf0.y - 14)); ctx.restore();
    // 中心标记
    const cc = w2s(0, 0); ctx.save(); ctx.strokeStyle = 'rgba(108,231,255,.28)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(cc.x, cc.y, Math.min(18, step * 2.2), 0, Math.PI * 2); ctx.stroke(); ctx.restore();
    // 据点
    ed.zones.forEach((zn, i) => {
      const p = w2s(zn[0], zn[1]); const sel = selection && selection.type === 'zone' && selection.index === i;
      ctx.save(); ctx.beginPath(); ctx.arc(p.x, p.y, 13, 0, Math.PI * 2); ctx.fillStyle = sel ? 'rgba(255,211,106,.24)' : 'rgba(155,143,255,.14)'; ctx.fill(); ctx.setLineDash([4, 3]); ctx.lineWidth = sel ? 2 : 1.4; ctx.strokeStyle = sel ? '#ffd36a' : 'rgba(185,175,255,.86)'; ctx.stroke(); ctx.setLineDash([]); ctx.fillStyle = sel ? '#ffe5a6' : '#d5ceff'; ctx.font = '800 11px Consolas, monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String.fromCharCode(65 + i), p.x, p.y + 0.5); ctx.restore();
    });
    // 障碍物
    for (const o of ed.obstacles) {
      const a = w2s(o.x - o.w / 2, o.z - o.d / 2), b = w2s(o.x + o.w / 2, o.z + o.d / 2); const rw = Math.max(2, b.x - a.x), rh = Math.max(2, b.y - a.y);
      const hex = intHex(o.color); const rr = (o.color >> 16) & 255, gg = (o.color >> 8) & 255, bb = o.color & 255;
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.38)'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 3; roundRect(ctx, a.x, a.y, rw, rh, Math.min(6, rw / 5, rh / 5)); let gr = ctx.createLinearGradient(a.x, a.y, a.x, b.y); gr.addColorStop(0, 'rgba(' + Math.min(255, rr + 30) + ',' + Math.min(255, gg + 30) + ',' + Math.min(255, bb + 30) + ',.96)'); gr.addColorStop(1, 'rgba(' + Math.max(0, rr - 18) + ',' + Math.max(0, gg - 18) + ',' + Math.max(0, bb - 18) + ',.94)'); ctx.fillStyle = gr; ctx.fill(); ctx.restore();
      ctx.save(); roundRect(ctx, a.x + 0.5, a.y + 0.5, rw - 1, rh - 1, Math.min(6, rw / 5, rh / 5)); ctx.strokeStyle = o.kind === 'metal' ? 'rgba(214,255,100,.58)' : 'rgba(255,255,255,.30)'; ctx.lineWidth = 1; ctx.stroke();
      if (o.kind === 'metal' && rw > 10 && rh > 10) { // 金属斜纹
        ctx.save(); roundRect(ctx, a.x + 1, a.y + 1, rw - 2, rh - 2, Math.min(5, rw / 6, rh / 6)); ctx.clip(); ctx.strokeStyle = 'rgba(214,255,100,.16)'; ctx.lineWidth = 1.5; for (let k = a.x - rh; k < b.x; k += 8) { ctx.beginPath(); ctx.moveTo(k, b.y); ctx.lineTo(k + rh, a.y); ctx.stroke(); } ctx.restore(); }
      if (rw > 34 && rh > 22) {
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(245,252,255,.94)'; ctx.font = '800 ' + Math.min(12, Math.max(9, rw / 12)) + 'px "Segoe UI","Microsoft YaHei",sans-serif';
        const label = kindLabel(o).split(' · ')[0]; ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = 3; ctx.fillText(label, a.x + rw / 2, a.y + rh / 2 - (rh > 34 ? 6 : 0));
        if (rh > 34) { ctx.font = '600 9px Consolas, monospace'; ctx.fillStyle = 'rgba(225,243,250,.72)'; ctx.fillText(o.w + '×' + o.d + 'm', a.x + rw / 2, a.y + rh / 2 + 10); }
      }
      ctx.restore();
    }
    // 出生点
    ed.spawns.forEach((sp, i) => {
      const p = w2s(sp[0], sp[1]); const sel = selection && selection.type === 'spawn' && selection.index === i; const col = i ? '#ff8b7c' : '#62e7ff';
      ctx.save(); ctx.beginPath(); ctx.arc(p.x, p.y, 12, 0, Math.PI * 2); ctx.fillStyle = i ? 'rgba(255,139,124,.22)' : 'rgba(98,231,255,.20)'; ctx.fill(); ctx.lineWidth = sel ? 2.4 : 1.7; ctx.strokeStyle = col; ctx.shadowColor = col; ctx.shadowBlur = sel ? 12 : 6; ctx.stroke(); ctx.shadowBlur = 0; ctx.fillStyle = col; ctx.font = '800 11px Consolas, monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(i ? 'B' : 'A', p.x, p.y + 0.5); ctx.font = '700 8px "Segoe UI","Microsoft YaHei",sans-serif'; ctx.fillStyle = i ? 'rgba(255,190,180,.9)' : 'rgba(184,244,255,.92)'; ctx.textAlign = 'left'; ctx.fillText('出生 ' + (i ? 'B' : 'A'), p.x + 16, p.y + 1); ctx.restore();
    });
    // 选中障碍物描边 + 缩放手柄
    if (selection && selection.type === 'obstacle' && ed.obstacles[selection.index]) {
      const o = ed.obstacles[selection.index]; const a = w2s(o.x - o.w / 2, o.z - o.d / 2), b = w2s(o.x + o.w / 2, o.z + o.d / 2);
      ctx.save(); roundRect(ctx, a.x - 2, a.y - 2, b.x - a.x + 4, b.y - a.y + 4, 7); ctx.strokeStyle = '#ffe08a'; ctx.lineWidth = 2; ctx.shadowColor = 'rgba(255,196,84,.75)'; ctx.shadowBlur = 10; ctx.stroke(); ctx.shadowBlur = 0;
      // 虚线中心线
      ctx.setLineDash([3, 4]); ctx.strokeStyle = 'rgba(255,224,138,.36)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.moveTo(b.x, a.y); ctx.lineTo(a.x, b.y); ctx.stroke(); ctx.setLineDash([]);
      const hx = b.x, hy = b.y; ctx.beginPath(); ctx.arc(hx, hy, 8, 0, Math.PI * 2); ctx.fillStyle = '#ffe08a'; ctx.shadowColor = 'rgba(255,196,84,.9)'; ctx.shadowBlur = 9; ctx.fill(); ctx.shadowBlur = 0; ctx.strokeStyle = '#172331'; ctx.lineWidth = 1.6; ctx.stroke(); ctx.beginPath(); ctx.moveTo(hx - 3.2, hy + 3.2); ctx.lineTo(hx + 3.2, hy - 3.2); ctx.moveTo(hx - 3, hy - 3); ctx.lineTo(hx - 3, hy + 3); ctx.moveTo(hx - 3, hy + 3); ctx.lineTo(hx + 3, hy + 3); ctx.strokeStyle = '#39280a'; ctx.lineWidth = 1.4; ctx.stroke();
      ctx.restore();
    }
    // 缩放百分比与中心十字
    const zl = $id('b2m-zoom-label'); if (zl) zl.textContent = Math.round(view.zoom * 100) + '%';
  }
  function markDirty(msg) { if (!ed) return; ed.dirty = true; dirtyFlagUI = true; updateDirtyUI(); if (msg) setFoot(msg); }
  function setFoot(msg) { const el = $id('b2m-foot-status'); if (el) el.textContent = msg; }
  function updateDirtyUI() {
    if (!ed) return; const st = $id('b2m-save-state'); dirtyFlagUI = true;
    if (st) { st.textContent = ed.dirty ? '● 有未保存修改' : '✓ 已保存到本机'; st.classList.toggle('dirty', !!ed.dirty); }
    updateHeaderStats();
  }
  function updateHeaderStats() {
    const el = $id('b2m-lib-count'); if (el) el.textContent = String(store.maps.length);
    const hc = $id('b2m-head-objs'); if (hc) hc.textContent = String(ed.obstacles.length);
    const hs = $id('b2m-head-size'); if (hs) hs.textContent = (ed.size * 2) + '×' + (ed.size * 2) + 'm';
  }
  function resetView() { view.zoom = 1; view.panX = 0; view.panY = 0; requestDraw(); }
  function zoomAt(sx, sy, factor) {
    const m = screenMetrics(); const before = s2w(sx, sy); view.zoom = clamp(view.zoom * factor, 0.45, 7);
    const s = baseScale(m.w, m.h) * view.zoom; view.panX = sx - m.w / 2 - before.x * s; view.panY = sy - m.h / 2 - before.z * s; requestDraw();
  }
  function setTool(t) { if (!TOOLS[t]) return; tool = t; const hint = $id('b2m-tool-hint'); if (hint) hint.textContent = TOOLS[t].hint; document.querySelectorAll('#v26-b2-maps [data-b2m-tool]').forEach(b => b.classList.toggle('on', b.dataset.b2mTool === t)); const c = canvas(); if (c) c.style.cursor = t === 'pan' ? 'grab' : (t === 'select' ? 'default' : 'crosshair'); }
  function select(sel) { selection = sel && sel.type ? { type: sel.type, index: sel.index } : null; renderProps(); renderObjectList(); requestDraw(); }
  function clampSelectedObstacle(o) { const c = clampObstacle(o, ed.size); Object.assign(o, c); return o; }
  function addObstacleAt(toolId, wx, wz) {
    const p = PRESET[toolId]; if (!p) return null;
    const o = clampObstacle({ x: snapV(wx), z: snapV(wz), w: p.w, d: p.d, h: p.h, y: 0, color: p.color, kind: p.kind, preset: toolId }, ed.size);
    ed.obstacles.push(o); const idx = ed.obstacles.length - 1; markDirty('已添加' + p.label + ' · 拖动可移动，滚轮可缩放视图'); renderObjectList(); select({ type: 'obstacle', index: idx }); return idx;
  }
  function removeObstacleAt(i) { if (!ed.obstacles[i]) return; ed.obstacles.splice(i, 1); if (selection && selection.type === 'obstacle') { if (selection.index === i) selection = null; else if (selection.index > i) selection.index--; } markDirty('已删除对象 · 剩余 ' + ed.obstacles.length + ' 个障碍'); renderObjectList(); renderProps(); registerDraftSoft(); requestDraw(); }

  function canvasPos(e) { const c = canvas(), r = c.getBoundingClientRect(); return { sx: e.clientX - r.left, sy: e.clientY - r.top }; }
  function onPointerDown(e) {
    if (!ed) return; const c = canvas(); if (!c) return;
    if (e.button === 2) return;
    const { sx, sy } = canvasPos(e); const w = s2w(sx, sy);
    // 平移：抓手工具 / 中键 / 空格+左键
    if (tool === 'pan' || e.button === 1 || (e.button === 0 && spaceDown)) {
      drag = { kind: 'pan', id: e.pointerId, sx: e.clientX, sy: e.clientY, px: view.panX, py: view.panY }; try { c.setPointerCapture(e.pointerId); } catch (err) { } c.style.cursor = 'grabbing'; e.preventDefault(); return;
    }
    if (e.button !== 0) return;
    const hit = hitTest(sx, sy);
    // 已选中障碍物的右下角手柄
    if (hit && hit.type === 'handle' && selection && selection.type === 'obstacle') {
      const o = ed.obstacles[selection.index];
      drag = { kind: 'resize', id: e.pointerId, index: hit.index, left: o.x - o.w / 2, top: o.z - o.d / 2 }; try { c.setPointerCapture(e.pointerId); } catch (err) { } e.preventDefault(); setFoot('缩放中 · 拖动右下角手柄调整宽 / 深'); return;
    }
    // 创作工具：命中已有对象时直接选择；落空则放置新对象并立即进入拖动
    if (tool !== 'select') {
      if (hit && hit.type !== 'handle') {
        select(hit); const obj = hit.type === 'obstacle' ? ed.obstacles[hit.index] : hit.type === 'spawn' ? ed.spawns[hit.index] : ed.zones[hit.index];
        drag = { kind: 'move', id: e.pointerId, sel: { type: hit.type, index: hit.index }, ox: obj[0], oz: obj[1], wx: w.x, wz: w.z, moved: false }; try { c.setPointerCapture(e.pointerId); } catch (err) { } e.preventDefault(); return;
      }
      if (hit && hit.type === 'handle') { /* 保留上面处理 */ }
      if (tool === 'spawn0' || tool === 'spawn1') {
        const i = tool === 'spawn1' ? 1 : 0; ed.spawns[i] = clampMarker([w.x, w.z]); markDirty('已移动出生点 ' + (i ? 'B' : 'A')); renderObjectList(); select({ type: 'spawn', index: i });
        drag = { kind: 'move', id: e.pointerId, sel: { type: 'spawn', index: i }, ox: ed.spawns[i][0], oz: ed.spawns[i][1], wx: w.x, wz: w.z, moved: false }; try { c.setPointerCapture(e.pointerId); } catch (err) { } e.preventDefault(); return;
      }
      if (tool === 'zone') {
        if (ed.zones.length >= 5) { V26.toast('据点最多 5 个', true); return; }
        ed.zones.push(clampMarker([w.x, w.z])); const i = ed.zones.length - 1; markDirty('已添加据点 ' + String.fromCharCode(65 + i)); renderObjectList(); select({ type: 'zone', index: i });
        drag = { kind: 'move', id: e.pointerId, sel: { type: 'zone', index: i }, ox: ed.zones[i][0], oz: ed.zones[i][1], wx: w.x, wz: w.z, moved: false }; try { c.setPointerCapture(e.pointerId); } catch (err) { } e.preventDefault(); return;
      }
      const idx = addObstacleAt(tool, w.x, w.z); if (idx == null) return; const o = ed.obstacles[idx];
      drag = { kind: 'move', id: e.pointerId, sel: { type: 'obstacle', index: idx }, ox: o.x, oz: o.z, wx: w.x, wz: w.z, moved: false, justAdded: true };
      try { c.setPointerCapture(e.pointerId); } catch (err) { } e.preventDefault(); return;
    }
    // 选择工具
    if (!hit) { select(null); setFoot('已取消选择'); return; }
    if (hit.type === 'obstacle') { select(hit); const o = ed.obstacles[hit.index]; drag = { kind: 'move', id: e.pointerId, sel: hit, ox: o.x, oz: o.z, wx: w.x, wz: w.z, moved: false }; }
    else if (hit.type === 'spawn') { select(hit); const m = ed.spawns[hit.index]; drag = { kind: 'move', id: e.pointerId, sel: hit, ox: m[0], oz: m[1], wx: w.x, wz: w.z, moved: false }; }
    else if (hit.type === 'zone') { select(hit); const m = ed.zones[hit.index]; drag = { kind: 'move', id: e.pointerId, sel: hit, ox: m[0], oz: m[1], wx: w.x, wz: w.z, moved: false }; }
    if (drag) { try { c.setPointerCapture(e.pointerId); } catch (err) { } e.preventDefault(); }
  }
  function onPointerMove(e) {
    if (!ed) return; const c = canvas(); if (!c) return; const { sx, sy } = canvasPos(e); const w = s2w(sx, sy); hoverWorld = w;
    const coord = $id('b2m-coords'); if (coord) { const inF = insideField(w); coord.textContent = 'X ' + (w.x >= 0 ? '+' : '') + w.x.toFixed(1) + '  ·  Z ' + (w.z >= 0 ? '+' : '') + w.z.toFixed(1) + (inF ? '' : '  ·  场外'); }
    if (!drag || drag.id !== e.pointerId) {
      if (tool === 'select' && !spaceDown) { const hit = hitTest(sx, sy); c.style.cursor = hit && hit.type === 'handle' ? 'nwse-resize' : (hit ? 'move' : 'default'); }
      return;
    }
    if (drag.kind === 'pan') { view.panX = drag.px + (e.clientX - drag.sx); view.panY = drag.py + (e.clientY - drag.sy); requestDraw(); return; }
    if (drag.kind === 'resize') {
      const o = ed.obstacles[drag.index]; if (!o) return;
      let right = snapV(w.x), bottom = snapV(w.z);
      right = clamp(right, drag.left + 0.5, Math.min(ed.size, drag.left + Math.min(24, ed.size * 2 - 1)));
      bottom = clamp(bottom, drag.top + 0.5, Math.min(ed.size, drag.top + Math.min(24, ed.size * 2 - 1)));
      o.w = rnd(right - drag.left, 2); o.d = rnd(bottom - drag.top, 2); o.x = rnd(drag.left + o.w / 2, 2); o.z = rnd(drag.top + o.d / 2, 2);
      drag.moved = true; markDirty('缩放：' + o.w + ' × ' + o.d + ' m · 高 ' + o.h + ' m'); renderObjectList(); syncPropInputs(); requestDraw(); return;
    }
    if (drag.kind === 'move') {
      const dx = w.x - drag.wx, dz = w.z - drag.wz; if (Math.abs(dx) + Math.abs(dz) > 0.001) drag.moved = true;
      let nx = snapV(drag.ox + dx), nz = snapV(drag.oz + dz);
      if (drag.sel.type === 'obstacle') { const o = ed.obstacles[drag.sel.index]; nx = clamp(nx, -ed.size + o.w / 2, ed.size - o.w / 2); nz = clamp(nz, -ed.size + o.d / 2, ed.size - o.d / 2); o.x = rnd(nx, 2); o.z = rnd(nz, 2); }
      else if (drag.sel.type === 'spawn') { const p = clampMarker([nx, nz]); ed.spawns[drag.sel.index] = p; }
      else if (drag.sel.type === 'zone') { const p = clampMarker([nx, nz]); ed.zones[drag.sel.index] = p; }
      if (drag.moved) { markDirty('移动中 · X ' + fmt(nx) + ' / Z ' + fmt(nz)); renderObjectList(); syncPropInputs(); }
      requestDraw(); return;
    }
  }
  function endDrag(e) {
    if (!drag) return; if (e && e.pointerId !== undefined && drag.id !== e.pointerId) return;
    const d = drag; drag = null; const c = canvas(); if (c) { try { c.releasePointerCapture(d.id); } catch (err) { } c.style.cursor = tool === 'pan' ? 'grab' : tool === 'select' ? 'default' : 'crosshair'; }
    if (d.kind === 'move' && d.moved) { setFoot(d.sel.type === 'obstacle' ? '已移动 · 松手完成；拖右下角方块可缩放' : '位置已更新'); markDirty(); registerDraftSoft(); }
    else if (d.kind === 'move' && !d.moved && d.justAdded) { setFoot('已放置 · 拖动可移动；选中后拖右下角方块缩放'); markDirty(); }
    else if (d.kind === 'resize') { setFoot('缩放完成 · ' + (ed.obstacles[d.index] ? ed.obstacles[d.index].w + '×' + ed.obstacles[d.index].d + 'm' : '')); markDirty(); registerDraftSoft(); }
    if (d.moved || d.justAdded) { renderObjectList(); renderProps(); registerDraftSoft(); }
    requestDraw();
  }
  function onWheel(e) {
    if (!ed) return; e.preventDefault(); const c = canvas(), r = c.getBoundingClientRect(); const factor = Math.exp(-(e.deltaY || 0) * 0.0014); zoomAt(e.clientX - r.left, e.clientY - r.top, factor);
  }
  function bindCanvasEvents() {
    const c = canvas(); if (!c || c.dataset.b2mBound) return; c.dataset.b2mBound = '1';
    c.addEventListener('pointerdown', onPointerDown); c.addEventListener('pointermove', onPointerMove); c.addEventListener('pointerup', endDrag); c.addEventListener('pointercancel', endDrag);
    c.addEventListener('pointerleave', () => { hoverWorld = null; const coord = $id('b2m-coords'); if (coord && !drag) coord.textContent = 'X —  ·  Z —'; });
    c.addEventListener('wheel', onWheel, { passive: false }); c.addEventListener('contextmenu', e => e.preventDefault());
    if (window.ResizeObserver) { try { new ResizeObserver(() => { if (modalShown) { ensureCanvasSize(); requestDraw(); if (activeTab === 'import') previewResize(); } }).observe(c); } catch (e) { } }
    window.addEventListener('resize', () => { if (modalShown) { ensureCanvasSize(); requestDraw(); previewResize(); } });
  }

  // ===================================================================
  // 5. UI 构建与渲染
  // ===================================================================
  function buildUI() {
    if (uiBuilt || $id(MODAL_ID)) { uiBuilt = true; return; }
    const el = document.createElement('div'); el.id = MODAL_ID; el.className = 'v26-modal v26-hidden b2m-modal';
    el.innerHTML = `
      <div class="b2m-shell" role="dialog" aria-modal="true" aria-label="地图工坊 · 可视化地图编辑器与 3D 模型导入">
        <header class="b2m-head">
          <div class="b2m-brand"><span class="b2m-logo">◈</span><div><div class="b2m-kicker">MAP FOUNDRY <i>·</i> 2.4 BETA 2</div><h2>地图工坊 <em>可视化</em></h2></div></div>
          <nav class="b2m-tabs" role="tablist" aria-label="地图工坊视图">
            <button type="button" role="tab" data-b2m-tab="editor" class="on">✎ 编辑器</button>
            <button type="button" role="tab" data-b2m-tab="import">⬡ 3D 模型导入</button>
            <button type="button" role="tab" data-b2m-tab="library">▦ 地图库 <span class="b2m-count" id="b2m-lib-count">0</span></button>
          </nav>
          <div class="b2m-head-right"><span class="b2m-save-state" id="b2m-save-state">● 有未保存修改</span><button type="button" class="b2m-x" data-b2m-close aria-label="关闭地图工坊">✕</button></div>
        </header>
        <div class="b2m-view b2m-view-editor on" data-b2m-view="editor">
          <aside class="b2m-left b2m-panel">
            <div class="b2m-sec"><span>绘制工具</span><small>TOOLS</small></div>
            <div class="b2m-tools" role="toolbar" aria-label="绘制工具">
              ${Object.keys(TOOLS).map(k => `<button type="button" class="b2m-tool${k === 'select' ? ' on' : ''}" data-b2m-tool="${k}" title="${esc(TOOLS[k].hint)}"><i>${TOOLS[k].icon}</i><span>${TOOLS[k].label}</span></button>`).join('')}
            </div>
            <div class="b2m-sec"><span>地图信息</span><small>MAP</small></div>
            <div class="b2m-mapinfo">
              <label class="b2m-field"><span>地图名称</span><input type="text" id="b2m-name" data-map-prop="name" maxlength="28" autocomplete="off" spellcheck="false" placeholder="给地图起个名字"></label>
              <div class="b2m-mapinfo-row">
                <label class="b2m-field b2m-side"><span>场地边长</span><div class="b2m-unit"><input type="number" id="b2m-side" data-map-prop="side" min="${MIN_SIDE}" max="${MAX_SIDE}" step="2" value="${DEFAULT_SIDE}"><i>m</i></div></label>
                <label class="b2m-check b2m-snap"><input type="checkbox" id="b2m-snap" checked><span>吸附网格</span></label>
              </div>
            </div>
            <div class="b2m-sec"><span>场景对象</span><small id="b2m-objcount">0 个障碍</small></div>
            <div class="b2m-objlist" id="b2m-objlist"></div>
            <div class="b2m-markers" id="b2m-markers"></div>
          </aside>
          <main class="b2m-stage">
            <canvas id="b2m-canvas" tabindex="0" aria-label="战术地图编辑画布：约六十乘六十网格，可拖拽放置障碍物"></canvas>
            <div class="b2m-stage-top"><span class="b2m-hint-dot"></span><span id="b2m-tool-hint">${TOOLS.select.hint}</span></div>
            <div class="b2m-zoom" role="group" aria-label="画布缩放"><button type="button" data-b2m-zoom="out" title="缩小">−</button><span id="b2m-zoom-label">100%</span><button type="button" data-b2m-zoom="in" title="放大">＋</button><button type="button" data-b2m-zoom="fit" title="恢复适应视图">适应</button></div>
            <div class="b2m-coords" id="b2m-coords">X —  ·  Z —</div>
          </main>
          <aside class="b2m-right b2m-panel">
            <div class="b2m-inspector-head"><div><small>INSPECTOR</small><h3 id="b2m-prop-title">地图属性</h3></div><span class="b2m-chip" id="b2m-prop-kind">概览</span></div>
            <div class="b2m-props" id="b2m-props"></div>
          </aside>
        </div>
        <div class="b2m-view b2m-view-import" data-b2m-view="import">
          <section class="b2m-import-left b2m-panel">
            <div class="b2m-sec"><span>选择模型文件</span><small>LOCAL ONLY</small></div>
            <label class="b2m-drop" for="b2m-file" id="b2m-drop">
              <span class="b2m-drop-icon">⬡</span>
              <b>选择 .GLB / .GLTF / .OBJ</b>
              <small>纯浏览器本地解析 · 文件不会上传</small>
            </label>
            <input type="file" id="b2m-file" accept=".glb,.gltf,.obj" hidden>
            <div class="b2m-filename" id="b2m-filename">尚未选择文件</div>
            <label class="b2m-switch b2m-wire-switch"><input type="checkbox" id="b2m-wire"><span class="b2m-switch-ui"></span><span>线框叠加<small>预览网格三角剖分</small></span></label>
            <div class="b2m-import-steps">
              <div><b>01</b><span>解析顶点、三角面、顶点色与节点变换</span></div>
              <div><b>02</b><span>自动适配到 60×60m 场地并保留原始网格</span></div>
              <div><b>03</b><span>按 2×2m 网格投影生成可玩碰撞盒</span></div>
            </div>
            <div class="b2m-import-note"><b>支持</b> 未压缩 glTF 2.0 / GLB（float / uint / ushort 等 accessor、TRS / 矩阵节点、多图元）与 OBJ（v / f，多边形自动三角化，按材质分组着色）。<br><b>限制</b> 不解析外部 .bin、贴图、骨骼蒙皮；Draco / meshopt 压缩会明确报错并提示导出未压缩文件。</div>
          </section>
          <section class="b2m-preview-stage">
            <canvas id="b2m-preview-canvas" aria-label="导入模型 3D 预览"></canvas>
            <div class="b2m-preview-empty" id="b2m-preview-empty"><span>⬡</span><b>3D 预览</b><small>选择模型后在这里查看 · 拖动旋转 · 滚轮缩放</small></div>
            <div class="b2m-preview-tag" id="b2m-preview-tag">离线渲染 · 双面材质</div>
            <div class="b2m-preview-help">左键拖动旋转 · 滚轮缩放</div>
          </section>
          <aside class="b2m-import-right b2m-panel">
            <div class="b2m-sec"><span>模型信息</span><small>MODEL INFO</small></div>
            <div id="b2m-model-stats" class="b2m-model-stats"></div>
            <div id="b2m-import-error" class="b2m-error" hidden></div>
            <div id="b2m-model-actions" class="b2m-model-actions"></div>
          </aside>
        </div>
        <div class="b2m-view b2m-view-library" data-b2m-view="library">
          <div class="b2m-library-wrap">
            <div class="b2m-library-head"><div><h3>我的地图库</h3><small>保存在本机 · 点缩略图卡片上的按钮开始作战</small></div><div class="b2m-library-head-right"><span id="b2m-library-count" class="b2m-pill">0 张</span><button type="button" class="b2m-btn mini gold" data-b2m-new>＋ 新建空白地图</button></div></div>
            <div class="b2m-library-grid" id="b2m-library-grid"></div>
          </div>
        </div>
        <footer class="b2m-foot">
          <div class="b2m-foot-statuswrap"><span class="b2m-pulse"></span><span id="b2m-foot-status">画布就绪 · 选择左侧工具开始绘制</span></div>
          <div class="b2m-foot-actions">
            <button type="button" class="b2m-btn save" data-b2m-save>▣ 保存地图</button>
            <button type="button" class="b2m-btn play" data-b2m-play><span>▶</span> 用此图开局</button>
          </div>
        </footer>
      </div>`;
    document.body.appendChild(el);
    uiBuilt = true;
    el.addEventListener('pointerdown', e => {
      // 点击模态外的暗色背景：取消选择并关闭；点击属性面板/工具/列表不取消
      if (e.target === el) { select(null); V26.closeModal(MODAL_ID); return; }
      if (e.target.closest && e.target.closest('.b2m-stage')) return;
      if (modalShown && selection) {
        const interactive = e.target.closest && e.target.closest('.b2m-panel,.b2m-foot,.b2m-head,.b2m-library-wrap');
        // 点击画布外的空白区域（shell 边框等）取消选择；面板内控件不取消
        if (!interactive) select(null);
      }
    });
    el.addEventListener('click', onModalClick);
    el.addEventListener('input', onModalInput);
    el.addEventListener('change', onModalChange);
    // 滚轮在模态内不穿透；画布自己的 wheel 已 preventDefault
    const previewCanvas = $id('b2m-preview-canvas');
    previewCanvas.addEventListener('pointerdown', e => { if (!preview.mesh) return; preview.dragging = true; preview.lx = e.clientX; preview.ly = e.clientY; try { previewCanvas.setPointerCapture(e.pointerId); } catch (err) { } e.preventDefault(); });
    previewCanvas.addEventListener('pointermove', e => { if (!preview.dragging) return; preview.theta -= (e.clientX - preview.lx) * 0.009; preview.phi = clamp(preview.phi - (e.clientY - preview.ly) * 0.008, 0.12, 1.52); preview.lx = e.clientX; preview.ly = e.clientY; });
    const endPrev = e => { preview.dragging = false; try { previewCanvas.releasePointerCapture(e.pointerId); } catch (err) { } };
    previewCanvas.addEventListener('pointerup', endPrev); previewCanvas.addEventListener('pointercancel', endPrev);
    previewCanvas.addEventListener('wheel', e => { if (!preview.mesh) return; e.preventDefault(); preview.radius = clamp(preview.radius * Math.exp((e.deltaY || 0) * 0.0011), preview.dist0 * 0.35, preview.dist0 * 3.2); }, { passive: false });
    bindCanvasEvents();
    // MutationObserver 捕获 Esc / V26.hideAllModals 等外部关闭
    try { new MutationObserver(() => { const shown = !el.classList.contains('v26-hidden'); if (shown !== modalShown) { modalShown = shown; if (shown) onModalShown(); else onModalHidden(); } }).observe(el, { attributes: true, attributeFilter: ['class'] }); } catch (e) { }
    refreshDock();
  }
  function refreshDock() {
    const dock = $id('v26-dock'); if (!dock) return;
    let b = dock.querySelector('[data-b2m-mapdock]');
    const old = dock.querySelector('[data-v26mapdock]');
    if (!b) {
      b = document.createElement('button'); b.type = 'button'; b.className = 'v26-dock-tab b2m-dock-tab'; b.dataset.b2mMapdock = '1'; b.innerHTML = '<span class="v26-dock-ico">▦</span>地图工坊 <span class="b2m-dock-tag">3D</span>';
      b.addEventListener('click', () => { if (V26.openMaps) V26.openMaps(); });
      if (old && old.parentNode) old.replaceWith(b); else dock.insertBefore(b, dock.lastElementChild);
    } else if (old && old !== b && old.parentNode) old.remove();
  }
  function switchTab(tab) {
    if (!['editor', 'import', 'library'].includes(tab)) tab = 'editor'; activeTab = tab;
    document.querySelectorAll('#v26-b2-maps [data-b2m-tab]').forEach(b => b.classList.toggle('on', b.dataset.b2mTab === tab));
    document.querySelectorAll('#v26-b2-maps [data-b2m-view]').forEach(v => v.classList.toggle('on', v.dataset.b2mView === tab));
    if (tab === 'library') renderLibrary();
    if (tab === 'import') { if (preview.mesh) { preview.active = true; requestAnimationFrame(() => { previewResize(); startPreview(); }); } }
    else { preview.active = false; if (preview.raf) cancelAnimationFrame(preview.raf); preview.raf = 0; }
    if (tab === 'editor') requestAnimationFrame(() => { ensureCanvasSize(); drawCanvas(); });
    const hint = $id('b2m-tool-hint'); if (hint && tab === 'editor') hint.textContent = TOOLS[tool].hint;
  }
  function renderEditorAll() {
    if (!ed) return;
    const nameEl = $id('b2m-name'); if (nameEl && nameEl.value !== ed.name) nameEl.value = ed.name;
    const sideEl = $id('b2m-side'); if (sideEl && activeElementId() !== 'b2m-side') sideEl.value = String(rnd(ed.size * 2, 2));
    renderObjectList(); renderProps(); updateDirtyUI(); setTool(tool); requestDraw();
  }
  function activeElementId() { try { return document.activeElement && document.activeElement.id; } catch (e) { return ''; } }
  function renderObjectList() {
    const box = $id('b2m-objlist'); if (!box || !ed) return;
    const cnt = $id('b2m-objcount'); if (cnt) cnt.textContent = ed.obstacles.length + ' 个障碍';
    if (!ed.obstacles.length) box.innerHTML = '<div class="b2m-obj-empty">' + (ed.mesh ? '此模型没有自动碰撞盒（纯地面）<br>可直接保存开局' : '还没有障碍物<br>选左侧工具，在画布上点击或拖动放置') + '</div>';
    else box.innerHTML = ed.obstacles.map((o, i) => {
      const sel = selection && selection.type === 'obstacle' && selection.index === i; const p = PRESET[presetOf(o)] || PRESET.cover;
      return `<div class="b2m-objrow${sel ? ' on' : ''}" data-b2m-row="${i}" title="点击选中 ${esc(kindLabel(o))}"><span class="b2m-swatch" style="background:${intHex(o.color)}"></span><span class="b2m-objname"><b>${esc(kindLabel(o))}</b><small>${fmt(o.x)}, ${fmt(o.z)} · ${fmt(o.w)}×${fmt(o.d)}×${fmt(o.h)}m</small></span><button type="button" class="b2m-del" data-b2m-delrow="${i}" title="删除该对象" aria-label="删除 ${esc(kindLabel(o))}">×</button></div>`;
    }).join('');
    const mk = $id('b2m-markers'); if (mk) mk.innerHTML = `<span class="b2m-marker-chip blue">◎ 出生 A</span><span class="b2m-marker-chip red">◉ 出生 B</span><span class="b2m-marker-chip violet">⊙ 据点 ${ed.zones.length}/5</span>`;
    updateHeaderStats();
  }
  function renderProps() {
    const box = $id('b2m-props'), title = $id('b2m-prop-title'), chip = $id('b2m-prop-kind'); if (!box || !ed) return;
    if (!selection) {
      title.textContent = '地图属性'; chip.textContent = '概览';
      let html = `<div class="b2m-overview">
        <div class="b2m-stat"><span>障碍物</span><b>${ed.obstacles.length}<small> 个</small></b></div>
        <div class="b2m-stat"><span>场地</span><b>${ed.size * 2}<small> m 边长</small></b></div>
        <div class="b2m-stat"><span>网格</span><b>60<small> × 60 格</small></b></div>
      </div>`;
      if (ed.mesh && ed.modelInfo) {
        const mi = ed.modelInfo;
        html += `<div class="b2m-modelcard"><div class="b2m-modelcard-title"><span>⬡ 原始 3D 网格已保留</span></div><div class="b2m-modelcard-file" title="${esc(mi.fileName)}">${esc(mi.fileName)}</div><div class="b2m-kv"><span>三角面</span><b>${mi.triangles}</b><span>包围盒尺寸</span><b>${fmt(mi.placed && mi.placed.size[0])}×${fmt(mi.placed && mi.placed.size[1])}×${fmt(mi.placed && mi.placed.size[2])}m</b><span>自动碰撞盒</span><b>${ed.obstacles.length} 个</b></div><button type="button" class="b2m-btn mini cyan" data-b2m-goto-import>⬡ 查看 3D 预览</button></div>`;
      }
      html += `<div class="b2m-hintcard"><b>画布操作</b><ul><li><i>①</i>左侧选工具，在画布点击 / 拖动放置对象</li><li><i>②</i>切到「选择」，拖对象移动；拖右下角<span class="b2m-inline-handle"></span>缩放</li><li><i>③</i>右侧面板直接改宽、深、高、颜色与金属材质</li><li><i>④</i>滚轮缩放，中键或「平移」工具拖动画布</li><li><i>⑤</i>点击画布空白处或场外取消选择</li></ul></div>`;
      box.innerHTML = html; return;
    }
    if (selection.type === 'obstacle') {
      const o = ed.obstacles[selection.index]; if (!o) { selection = null; renderProps(); return; }
      title.textContent = kindLabel(o); chip.textContent = o.kind === 'metal' ? 'METAL' : 'WALL';
      const p = presetOf(o);
      box.innerHTML = `
        <label class="b2m-field"><span>对象类型</span><select data-prop="preset">${Object.keys(PRESET).map(k => `<option value="${k}"${k === p ? ' selected' : ''}>${esc((k === 'auto' ? '▩ ' : '') + PRESET[k].label + (k === 'auto' ? '（模型自动生成）' : ''))}</option>`).join('')}</select></label>
        <div class="b2m-subhead"><span>位置</span><small>中心坐标 · 米</small></div>
        <div class="b2m-grid2">
          <label class="b2m-field"><span>X</span><div class="b2m-unit"><input type="number" data-prop="x" step="0.5" value="${fmt(o.x)}"><i>m</i></div></label>
          <label class="b2m-field"><span>Z</span><div class="b2m-unit"><input type="number" data-prop="z" step="0.5" value="${fmt(o.z)}"><i>m</i></div></label>
        </div>
        <div class="b2m-subhead"><span>尺寸</span><small>宽 / 深 / 高 / 离地</small></div>
        <div class="b2m-grid2">
          <label class="b2m-field"><span>宽 W</span><div class="b2m-unit"><input type="number" data-prop="w" step="0.5" min="0.5" max="24" value="${fmt(o.w)}"><i>m</i></div></label>
          <label class="b2m-field"><span>深 D</span><div class="b2m-unit"><input type="number" data-prop="d" step="0.5" min="0.5" max="24" value="${fmt(o.d)}"><i>m</i></div></label>
          <label class="b2m-field"><span>高 H</span><div class="b2m-unit"><input type="number" data-prop="h" step="0.1" min="0.4" max="10" value="${fmt(o.h)}"><i>m</i></div></label>
          <label class="b2m-field"><span>离地 Y</span><div class="b2m-unit"><input type="number" data-prop="y" step="0.1" min="0" max="4" value="${fmt(o.y || 0)}"><i>m</i></div></label>
        </div>
        <div class="b2m-subhead"><span>外观与材质</span><small>实时生效</small></div>
        <label class="b2m-color"><span>颜色</span><div><input type="color" data-prop="color" value="${intHex(o.color)}"><code id="b2m-prop-hex">${intHex(o.color).toUpperCase()}</code></div></label>
        <label class="b2m-switch"><input type="checkbox" data-prop="metal"${o.kind === 'metal' ? ' checked' : ''}><span class="b2m-switch-ui"></span><span>金属材质<small>更亮的反光与霓虹边条</small></span></label>
        <div class="b2m-propnotes">${p === 'auto' ? '由导入模型自动栅格化的碰撞块；可改尺寸/颜色，或改为其他类型。' : (p === 'platform' ? '高台：低矮宽大的平台，可跳跃登顶作战。' : (p === 'metal' ? '金属箱：带金属反光与霓虹识别条。' : (p === 'lowwall' ? '矮墙：1m 左右可蹲伏隐蔽的掩体。' : '掩体：标准半身掩体，可绕后。')))}</div>
        <div class="b2m-prop-actions"><button type="button" class="b2m-btn mini danger" data-b2m-delselected>删除此对象</button><button type="button" class="b2m-btn mini ghost" data-b2m-deselect>取消选择</button></div>`;
      return;
    }
    if (selection.type === 'spawn') {
      const i = selection.index, sp = ed.spawns[i]; if (!sp) { selection = null; renderProps(); return; }
      title.textContent = '出生点 ' + (i ? 'B' : 'A'); chip.textContent = i ? 'TEAM B' : 'TEAM A';
      box.innerHTML = `<div class="b2m-marker-banner ${i ? 'red' : 'blue'}"><span>${i ? '◉' : '◎'}</span><div><b>${i ? '敌方出生点 B' : '己方出生点 A'}</b><small>开局时角色在此处落地 · 可拖动画布上的标记</small></div></div>
        <div class="b2m-subhead"><span>位置</span><small>中心坐标 · 米</small></div>
        <div class="b2m-grid2"><label class="b2m-field"><span>X</span><div class="b2m-unit"><input type="number" data-marker-prop="x" step="0.5" value="${fmt(sp[0])}"><i>m</i></div></label><label class="b2m-field"><span>Z</span><div class="b2m-unit"><input type="number" data-marker-prop="z" step="0.5" value="${fmt(sp[1])}"><i>m</i></div></label></div>
        <div class="b2m-propnotes">提示：出生点离障碍至少 2 米，避免角色卡在箱子里。</div><div class="b2m-prop-actions"><button type="button" class="b2m-btn mini ghost" data-b2m-deselect>取消选择</button></div>`;
      return;
    }
    if (selection.type === 'zone') {
      const i = selection.index, zn = ed.zones[i]; if (!zn) { selection = null; renderProps(); return; }
      title.textContent = '据点 ' + String.fromCharCode(65 + i); chip.textContent = 'OBJECTIVE';
      box.innerHTML = `<div class="b2m-marker-banner violet"><span>⊙</span><div><b>据点标记 ${String.fromCharCode(65 + i)}</b><small>用于标识战术要点；可拖动调整位置，最多 5 个</small></div></div>
        <div class="b2m-subhead"><span>位置</span><small>中心坐标 · 米</small></div>
        <div class="b2m-grid2"><label class="b2m-field"><span>X</span><div class="b2m-unit"><input type="number" data-marker-prop="x" step="0.5" value="${fmt(zn[0])}"><i>m</i></div></label><label class="b2m-field"><span>Z</span><div class="b2m-unit"><input type="number" data-marker-prop="z" step="0.5" value="${fmt(zn[1])}"><i>m</i></div></label></div>
        <div class="b2m-prop-actions"><button type="button" class="b2m-btn mini danger" data-b2m-delzone>删除此据点</button><button type="button" class="b2m-btn mini ghost" data-b2m-deselect>取消选择</button></div>`;
    }
  }
  function syncPropInputs() {
    if (!selection || !ed) return; const box = $id('b2m-props'); if (!box) return;
    if (selection.type === 'obstacle') {
      const o = ed.obstacles[selection.index]; if (!o) return;
      box.querySelectorAll('input[data-prop]').forEach(inp => { if (document.activeElement === inp) return; const k = inp.dataset.prop; if (k === 'color') { inp.value = intHex(o.color); } else if (k === 'metal') { inp.checked = o.kind === 'metal'; } else if (k in o) { inp.value = fmt(o[k]); } });
      const hx = $id('b2m-prop-hex'); if (hx) hx.textContent = intHex(o.color).toUpperCase();
      const ch = $id('b2m-prop-kind'); if (ch) ch.textContent = o.kind === 'metal' ? 'METAL' : 'WALL';
      const ti = $id('b2m-prop-title'); if (ti) ti.textContent = kindLabel(o);
    } else if (selection.type === 'spawn' || selection.type === 'zone') {
      const arr = selection.type === 'spawn' ? ed.spawns : ed.zones; const m = arr[selection.index]; if (!m) return;
      box.querySelectorAll('input[data-marker-prop]').forEach(inp => { if (document.activeElement === inp) return; inp.value = fmt(m[inp.dataset.markerProp === 'x' ? 0 : 1]); });
    }
  }
  function onModalInput(e) {
    const t = e.target; if (!t || !t.dataset || !ed) return;
    if (t.dataset.mapProp === 'name') { ed.name = String(t.value).slice(0, 28); markDirty('名称已修改 · 记得保存'); return; }
    if (t.dataset.prop) {
      if (selection && selection.type === 'obstacle') {
        const o = ed.obstacles[selection.index]; if (!o) return; const k = t.dataset.prop;
        if (k === 'color') { o.color = toInt(t.value, o.color); const hx = $id('b2m-prop-hex'); if (hx) hx.textContent = intHex(o.color).toUpperCase(); markDirty('颜色已更新'); renderObjectList(); requestDraw(); return; }
        if (k === 'metal') return; // change 事件处理
        if (k === 'preset') return;
        if (t.value === '' || !isFinite(Number(t.value))) return;
        if (['x', 'z', 'w', 'd', 'h', 'y'].includes(k)) {
          o[k] = Number(t.value); clampSelectedObstacle(o); markDirty('属性已更新 · ' + kindLabel(o)); syncPropInputs(); renderObjectList(); registerDraftSoft(); requestDraw();
        }
      }
      return;
    }
    if (t.dataset.markerProp && selection && (selection.type === 'spawn' || selection.type === 'zone')) {
      if (t.value === '' || !isFinite(Number(t.value))) return; const arr = selection.type === 'spawn' ? ed.spawns : ed.zones; const m = arr[selection.index]; if (!m) return;
      const p = [m[0], m[1]]; p[t.dataset.markerProp === 'x' ? 0 : 1] = Number(t.value); arr[selection.index] = clampMarker(p); markDirty('位置已更新'); renderObjectList(); registerDraftSoft(); requestDraw();
    }
  }
  function onModalChange(e) {
    const t = e.target; if (!t || !t.dataset || !ed) return;
    if (t.dataset.mapProp === 'side') {
      let side = clamp(Number(t.value), MIN_SIDE, MAX_SIDE); if (!isFinite(side)) side = ed.size * 2; side = Math.round(side); const S = side / 2; ed.size = S;
      ed.obstacles = ed.obstacles.map(o => clampObstacle(o, S)); ed.spawns = ed.spawns.map(m => clampMarker(m, S)); ed.zones = ed.zones.map(m => clampMarker(m, S));
      if (ed.mesh) { ed.obstacles = clampObstacle ? ed.obstacles : ed.obstacles; } t.value = String(side); markDirty('场地已调整为 ' + side + '×' + side + 'm'); renderObjectList(); renderProps(); registerDraftSoft(); requestDraw(); return;
    }
    if (t.id === 'b2m-snap') { snapOn = !!t.checked; setFoot(snapOn ? '网格吸附已开启' : '网格吸附已关闭（自由移动）'); return; }
    if (t.dataset.prop === 'metal' && selection && selection.type === 'obstacle') {
      const o = ed.obstacles[selection.index]; if (!o) return;
      if (t.checked) { o.kind = 'metal'; if (o.preset === 'auto') o.kind = 'metal'; } else { o.kind = 'wall'; if (o.preset === 'metal') o.preset = 'cover'; }
      markDirty('材质已更新 · ' + kindLabel(o)); renderProps(); renderObjectList(); registerDraftSoft(); requestDraw(); return;
    }
    if (t.dataset.prop === 'preset' && selection && selection.type === 'obstacle') {
      const o = ed.obstacles[selection.index]; if (!o) return; const v = t.value; if (!PRESET[v]) return; o.preset = v; o.kind = PRESET[v].kind === 'metal' ? 'metal' : 'wall'; markDirty('对象类型已更新 · ' + kindLabel(o)); renderProps(); renderObjectList(); registerDraftSoft(); requestDraw(); return;
    }
    if (t.dataset.prop && ['x', 'z', 'w', 'd', 'h', 'y'].includes(t.dataset.prop) && selection && selection.type === 'obstacle') { syncPropInputs(); renderObjectList(); return; }
  }
  function onModalClick(e) {
    const t = e.target; if (!t || !t.closest) return; const modal = $id(MODAL_ID); if (!modal) return;
    const tab = t.closest('[data-b2m-tab]'); if (tab) { switchTab(tab.dataset.b2mTab); return; }
    if (t.closest('[data-b2m-close]')) { select(null); V26.closeModal(MODAL_ID); return; }
    const toolBtn = t.closest('[data-b2m-tool]'); if (toolBtn) { setTool(toolBtn.dataset.b2mTool); setFoot(TOOLS[tool].hint); return; }
    if (t.closest('[data-b2m-zoom]')) { const z = t.closest('[data-b2m-zoom]').dataset.b2mZoom; const m = screenMetrics(); if (z === 'fit') resetView(); else zoomAt(m.w / 2, m.h / 2, z === 'in' ? 1.2 : 1 / 1.2); return; }
    if (t.closest('[data-b2m-new]')) { newDraft(); return; }
    const delRow = t.closest('[data-b2m-delrow]'); if (delRow) { removeObstacleAt(Number(delRow.dataset.b2mDelrow)); setFoot('已从列表删除对象'); return; }
    const row = t.closest('[data-b2m-row]'); if (row) { select({ type: 'obstacle', index: Number(row.dataset.b2mRow) }); setTool('select'); return; }
    if (t.closest('[data-b2m-delselected]')) { if (selection && selection.type === 'obstacle') { removeObstacleAt(selection.index); setFoot('已删除所选对象'); } return; }
    if (t.closest('[data-b2m-deselect]')) { select(null); setFoot('已取消选择'); return; }
    if (t.closest('[data-b2m-delzone]')) { if (selection && selection.type === 'zone') { const i = selection.index; ed.zones.splice(i, 1); selection = null; markDirty('已删除据点'); renderObjectList(); renderProps(); requestDraw(); registerDraftSoft(); } return; }
    if (t.closest('[data-b2m-goto-import]') || t.closest('.b2m-modelcard .b2m-btn.cyan')) { switchTab('import'); return; }
    if (t.closest('[data-b2m-save]')) { saveEditor(); return; }
    if (t.closest('[data-b2m-play]')) { playCurrent(); return; }
    if (t.closest('[data-b2m-model-to-editor]')) { switchTab('editor'); return; }
    if (t.closest('[data-b2m-edit-map]')) { loadMapToEditor(t.closest('[data-b2m-edit-map]').dataset.b2mEditMap); return; }
    if (t.closest('[data-b2m-play-map]')) { playMap(t.closest('[data-b2m-play-map]').dataset.b2mPlayMap); return; }
    if (t.closest('[data-b2m-del-map]')) { deleteSavedMap(t.closest('[data-b2m-del-map]').dataset.b2mDelMap); return; }
    if (t.closest('[data-b2m-import-reopen]')) { const inp = $id('b2m-file'); if (inp) inp.click(); return; }
  }
  function setError(msg) { const el = $id('b2m-import-error'); if (!el) return; if (msg) { el.hidden = false; el.textContent = msg; } else { el.hidden = true; el.textContent = ''; } }

  // ===================================================================
  // 6. 保存、载入、地图库、开局
  // ===================================================================
  function updateStats() { updateHeaderStats(); updateDirtyUI(); }
  function saveEditor(opts) {
    opts = opts || {}; if (!ed) return null;
    const name = String(ed.name || '').trim().slice(0, 28);
    if (!name) { V26.toast('请先填写地图名称', true); const n = $id('b2m-name'); if (n) n.focus(); return null; }
    ed.name = name;
    if (!ed.obstacles.length && !ed.mesh) { V26.toast('至少放置 1 个障碍物，或导入一个 3D 模型', true); return null; }
    ed.obstacles = ed.obstacles.map(o => clampObstacle(o, ed.size));
    const rec = recordFromEditor();
    let cfg;
    try { cfg = buildCfg(rec); } catch (err) { V26.toast('保存失败：' + err.message, true); return null; }
    const i = store.maps.findIndex(m => m.id === rec.id); if (i >= 0) store.maps[i] = rec; else store.maps.push(rec);
    let persisted = true;
    try { persistStore(); } catch (err) { persisted = false; console.warn('[B2 Maps] localStorage 写入失败', err); }
    I.MAPS[cfg.id] = cfg; ed.dirty = !persisted; ed.updatedAt = rec.updatedAt;
    updateDirtyUI();
    if (!persisted) { V26.toast('本机存储空间不足：地图已注册，但大模型仅保留在本次会话', true); setFoot('未持久化：localStorage 配额不足，请减小模型或清理本机空间'); return cfg; }
    if (!opts.silent) { V26.toast('已保存并注册：' + cfg.name); setFoot('已保存到本机 · ' + cfg.custom.obstacles.length + ' 个障碍已注册进游戏'); }
    return cfg;
  }
  function newDraft() {
    if (ed && ed.dirty && (ed.obstacles.length || ed.mesh)) { try { registerDraftSoft(); } catch (e) { } }
    ed = newEditor(); selection = null; tool = 'select'; resetView(); renderEditorAll(); switchTab('editor'); setFoot('已新建空白地图 · 填写名称后开始绘制'); updateDirtyUI();
  }
  function loadMapToEditor(id) {
    const rec = store.maps.find(m => m.id === id);
    if (rec) { ed = editorFromRecord(rec); }
    else { const cfg = I.MAPS[id]; if (!cfg || !cfg.custom) { V26.toast('地图不存在', true); return; } const e = editorFromLegacyCfg(cfg); if (!e) { V26.toast('该旧地图无法载入编辑器', true); return; } ed = e; }
    selection = null; tool = 'select'; resetView(); renderEditorAll(); switchTab('editor'); setFoot(rec ? '正在编辑：' + ed.name : '旧地图已复制为新草稿，保存后即可持久化'); updateDirtyUI();
  }
  function deleteSavedMap(id) {
    const i = store.maps.findIndex(m => m.id === id); if (i < 0) return;
    store.maps.splice(i, 1); try { persistStore(); } catch (e) { }
    if (I.MAPS[id]) delete I.MAPS[id];
    if (I.selectedMap === id) I.setMap('harbor');
    if (ed && ed.id === id) { ed = newEditor(); selection = null; }
    renderLibrary(); updateHeaderStats(); V26.toast('已删除本机地图');
  }
  function playMap(mapId) {
    if (G.state !== 'LOBBY') { V26.toast('只能在大厅开局；请先返回大厅', true); setFoot('当前不在大厅，无法开局'); return false; }
    const cfg = I.MAPS[mapId]; if (!cfg) { V26.toast('地图未注册：' + mapId, true); return false; }
    try {
      const mode = (I.selectedMode || 'tdm');
      const ok = I.startConfigured({ map: mapId, mode });
      if (ok === false) throw new Error('startConfigured 返回 false');
      try { V26.closeModal(MODAL_ID); } catch (e) { }
      if (V26.toast) V26.toast('正在进入自定义地图：' + cfg.name);
      return true;
    } catch (err) { console.warn('[B2 Maps] start map failed', err); V26.toast('开局失败：' + (err && err.message ? err.message : err), true); return false; }
  }
  function playCurrent() {
    if (!ed) return false;
    if (G.state !== 'LOBBY') { V26.toast('只能在大厅开局；请先返回大厅', true); return false; }
    if (!String(ed.name || '').trim()) { V26.toast('请先填写地图名称', true); const n = $id('b2m-name'); if (n) n.focus(); return false; }
    if (!ed.obstacles.length && !ed.mesh) { V26.toast('至少放置 1 个障碍物，或导入一个 3D 模型', true); return false; }
    const cfg = saveEditor({ silent: true }); if (!cfg) return false;
    return playMap(cfg.id);
  }
  function drawThumb(cv, cfg) {
    const ctx = cv.getContext('2d'); if (!ctx) return; const w = cv.width, h = cv.height; const S = cfg.size;
    const g = ctx.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#10283a'); g.addColorStop(1, '#07121c'); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    const pad = 8, side = Math.min(w, h) - pad * 2, ox = (w - side) / 2, oy = (h - side) / 2; const s = side / (S * 2);
    ctx.strokeStyle = 'rgba(118,214,240,.10)'; ctx.lineWidth = 1;
    for (let i = 0; i <= 8; i++) { const v = i / 8; ctx.beginPath(); ctx.moveTo(ox + side * v, oy); ctx.lineTo(ox + side * v, oy + side); ctx.stroke(); ctx.beginPath(); ctx.moveTo(ox, oy + side * v); ctx.lineTo(ox + side, oy + side * v); ctx.stroke(); }
    ctx.strokeStyle = 'rgba(108,231,255,.5)'; ctx.strokeRect(ox + .5, oy + .5, side - 1, side - 1);
    for (const o of ((cfg.custom && cfg.custom.obstacles) || [])) {
      const x = ox + (o.x - o.w / 2 + S) * s, y = oy + (o.z - o.d / 2 + S) * s, ww = Math.max(1.5, o.w * s), hh = Math.max(1.5, o.d * s);
      ctx.fillStyle = intHex(o.color); ctx.fillRect(x, y, ww, hh); ctx.strokeStyle = o.kind === 'metal' ? 'rgba(214,255,100,.6)' : 'rgba(255,255,255,.28)'; ctx.strokeRect(x + .5, y + .5, ww - 1, hh - 1);
    }
    ((cfg.zones) || []).forEach((z, i) => { ctx.beginPath(); ctx.arc(ox + (z[0] + S) * s, oy + (z[1] + S) * s, 4, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(190,180,255,.85)'; ctx.stroke(); });
    ((cfg.spawns) || []).forEach((sp, i) => { ctx.beginPath(); ctx.arc(ox + (sp[0] + S) * s, oy + (sp[1] + S) * s, 4.5, 0, Math.PI * 2); ctx.fillStyle = i ? '#ff8b7c' : '#62e7ff'; ctx.fill(); });
  }
  function renderLibrary() {
    const grid = $id('b2m-library-grid'); if (!grid) return;
    const own = new Set(store.maps.map(m => m.id));
    const cards = [];
    for (const rec of store.maps) {
      let cfg = I.MAPS[rec.id]; if (!cfg) cfg = buildCfg(rec);
      cards.push({ id: rec.id, cfg, own: true });
    }
    // 兼容：旧 maps.js 注册的 JSON 包（Beta 训练场 + 旧 localStorage 包）仍可见、可玩、可载入编辑
    for (const k of Object.keys(I.MAPS)) { const c = I.MAPS[k]; if (!c || !c.custom || own.has(k)) continue; cards.push({ id: k, cfg: c, own: false }); }
    const cnt = $id('b2m-library-count'); if (cnt) cnt.textContent = cards.length + ' 张地图';
    const lcEl = $id('b2m-lib-count'); if (lcEl) lcEl.textContent = String(store.maps.length);
    if (!cards.length) { grid.innerHTML = '<div class="b2m-library-empty"><span>▦</span><b>地图库还是空的</b><small>回到编辑器绘制第一张战术图，或导入一个 3D 模型。</small><button type="button" class="b2m-btn mini gold" data-b2m-new>＋ 新建空白地图</button></div>'; return; }
    grid.innerHTML = cards.map(c => {
      const m = c.cfg, obs = (m.custom && m.custom.obstacles) || [], hasMesh = !!(m.custom && m.custom.mesh);
      return `<article class="b2m-card${own.has(c.id) ? '' : ' legacy'}" data-card-map="${esc(c.id)}">
        <div class="b2m-thumbwrap"><canvas class="b2m-thumb" width="260" height="132" data-thumb="${esc(c.id)}"></canvas><span class="b2m-thumb-badge">${hasMesh ? '⬡ 3D 模型' : '▦ 手绘布局'}</span>${c.own ? '' : '<span class="b2m-thumb-badge legacy">旧 JSON 包</span>'}<span class="b2m-thumb-size">${m.size * 2}×${m.size * 2}m</span></div>
        <div class="b2m-cardbody"><div class="b2m-cardtitle"><h4 title="${esc(m.name)}">${esc(m.name)}</h4><span>${obs.length} 个障碍${hasMesh && m.custom.modelInfo && m.custom.modelInfo.triangles ? ' · ' + m.custom.modelInfo.triangles + ' 三角面' : ''}</span></div>
          <div class="b2m-cardid">${esc(c.id)}${I.selectedMap === c.id ? ' · <b>当前选中</b>' : ''}</div>
          <div class="b2m-cardactions"><button type="button" class="b2m-btn mini play" data-b2m-play-map="${esc(c.id)}">▶ 用此图开局</button><button type="button" class="b2m-btn mini" data-b2m-edit-map="${esc(c.id)}">${c.own ? '✎ 编辑' : '⧉ 载入编辑'}</button>${c.own ? `<button type="button" class="b2m-btn mini danger" data-b2m-del-map="${esc(c.id)}" title="删除本机地图">删除</button>` : ''}</div>
        </div></article>`;
    }).join('');
    grid.querySelectorAll('canvas[data-thumb]').forEach(cv => { const c = cards.find(x => x.id === cv.dataset.thumb); if (c) drawThumb(cv, c.cfg); });
  }

  // ===================================================================
  // 7. 导入流程（文件 → 解析 → 预览 → 自动碰撞 → 注册）
  // ===================================================================
  function setPreviewEmpty(show) { const e = $id('b2m-preview-empty'); if (e) e.style.display = show ? 'flex' : 'none'; const tag = $id('b2m-preview-tag'); if (tag) tag.textContent = show ? '离线渲染 · 双面材质' : '离线 Three.js 预览 · 双面材质' + (preview.mesh && preview.mesh.material.wireframe ? ' · 线框' : ''); }
  function renderModelStats(info) {
    const box = $id('b2m-model-stats'), act = $id('b2m-model-actions'); if (!box) return;
    if (!info) { box.innerHTML = '<div class="b2m-stats-empty"><span>⬡</span><b>等待模型</b><small>支持未压缩 GLB、内嵌 data URI 的 GLTF，以及 OBJ 文本网格。</small></div>'; if (act) act.innerHTML = ''; return; }
    const sz = (info.placed && info.placed.size) || [0, 0, 0]; const src = (info.sourceSize) || [0, 0, 0];
    box.innerHTML = `<div class="b2m-filepill" title="${esc(info.fileName)}"><span>${esc(info.format)}</span><b>${esc(info.fileName)}</b></div>
      <div class="b2m-bignums"><div><b>${Number(info.triangles).toLocaleString('en-US')}</b><small>三角面</small></div><div><b>${Number(info.vertices).toLocaleString('en-US')}</b><small>顶点</small></div><div class="good"><b>${info.collisionBoxes}</b><small>碰撞盒</small></div></div>
      <div class="b2m-kv"><span>原始包围盒</span><b>${fmt(src[0])} × ${fmt(src[1])} × ${fmt(src[2])}</b><span>场地内尺寸</span><b>${fmt(sz[0])} × ${fmt(sz[1])} × ${fmt(sz[2])} m</b><span>自动缩放</span><b>×${info.scale}</b><span>源文件大小</span><b>${(info.fileSize / 1024).toFixed(1)} KB</b></div>
      ${info.truncated ? '<div class="b2m-warn">碰撞盒超过 ' + MODEL_MAX_BOXES + ' 个，已优先保留体积最大的块；可手动编辑碰撞布局。</div>' : ''}
      <div class="b2m-import-ok">✓ 已生成草稿「${esc(info.mapName || '')}」并注册为可玩地图；保存后用此图开局。</div>`;
    if (act) act.innerHTML = `<button type="button" class="b2m-btn cyan full" data-b2m-model-to-editor>▦ 查看碰撞布局并微调</button><button type="button" class="b2m-btn ghost full" data-b2m-import-reopen>↻ 换一个模型文件</button>`;
  }
  async function handleFile(file) {
    if (!file || !ed) return false;
    setError(''); const fn = $id('b2m-filename'); if (fn) fn.textContent = file.name + '  ·  解析中…';
    try {
      const buf = await file.arrayBuffer();
      const parsed = parseModelBuffer(buf, file.name);
      const md = makeMeshData(parsed);
      const S = DEFAULT_SIDE / 2;
      const col = generateCollision(md.mesh, S);
      const base = String(file.name).replace(/\.[^.]+$/, '').replace(/[<>]/g, '').trim().slice(0, 28) || '导入模型';
      const now = Date.now();
      const info = {
        fileName: file.name, fileSize: file.size, format: parsed.format, triangles: parsed.triangleCount, vertices: parsed.vertexCount,
        sourceSize: parsed.bounds.size.map(v => rnd(v, 4)), placed: md.placed, scale: md.mesh.scale, offsetY: md.mesh.offsetY,
        collisionBoxes: col.obstacles.length, cellCount: col.cellCount, truncated: col.truncated, skippedFaces: parsed.skippedFaces || 0, notes: parsed.notes || [], materials: parsed.materials || [], importedAt: now, mapName: base
      };
      ed = {
        id: newId('custom_model_'), name: base, size: S, ground: 0x34464f, sky: 0x4f92c9,
        obstacles: col.obstacles, spawns: [[0, -S + 4], [0, S - 4]], zones: [[-S * 0.5, 0], [0, 0], [S * 0.5, 0]],
        mesh: md.mesh, modelInfo: info, dirty: true, updatedAt: now
      };
      selection = null; tool = 'select'; resetView();
      registerDraftSoft();
      if (fn) fn.textContent = file.name + '  ·  已解析';
      setPreviewEmpty(false);
      if (ensurePreview()) { setPreviewMesh(md.mesh, info); preview.active = true; requestAnimationFrame(() => { previewResize(); startPreview(); }); }
      renderModelStats(info); renderEditorAll(); updateDirtyUI();
      setFoot('模型已解析：' + parsed.triangleCount + ' 三角面 → 自动生成 ' + col.obstacles.length + ' 个碰撞盒，已载入草稿');
      V26.toast('已导入 ' + parsed.format + '：' + parsed.triangleCount + ' 三角面，' + col.obstacles.length + ' 个碰撞盒');
      return true;
    } catch (err) {
      const msg = (err && err.message) ? err.message : String(err);
      if (fn) fn.textContent = file.name + '  ·  导入失败';
      setError(msg); console.warn('[B2 Maps] 模型导入失败：', msg);
      if (msg.indexOf('Draco') >= 0) V26.toast(DRACO_MSG, true); else V26.toast('模型导入失败：' + msg, true);
      return false;
    }
  }

  // ===================================================================
  // 8. 生命周期与全局入口
  // ===================================================================
  function onModalShown() {
    renderEditorAll(); if (activeTab === 'import' && preview.mesh) { preview.active = true; requestAnimationFrame(() => { previewResize(); startPreview(); }); }
    if (activeTab === 'library') renderLibrary();
  }
  function onModalHidden() { preview.active = false; preview.dragging = false; if (preview.raf) cancelAnimationFrame(preview.raf); preview.raf = 0; drag = null; }
  function openMaps() {
    buildUI(); refreshDock();
    if (!ed) { if (store.maps.length) { const recent = store.maps.slice().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0]; ed = editorFromRecord(recent); } else ed = newEditor(); }
    if (!ed.dirty && store.maps.length && !$id(MODAL_ID).querySelector('.b2m-save-state.dirty')) { /* 保持 dirty 标志 */ }
    renderEditorAll();
    V26.openModal(MODAL_ID);
    if (!modalShown) { modalShown = true; onModalShown(); }
    switchTab(activeTab);
  }
  function init() {
    loadStore();
    for (const rec of store.maps) { try { I.MAPS[rec.id] = buildCfg(rec); } catch (e) { console.warn('[B2 Maps] 恢复地图失败', rec.id, e); } }
    buildUI();
    // 接管旧入口：悬浮按钮替换为调用 V26.openMaps；旧的 V26.hideAllModals 不认识新模态，补上关闭
    try {
      const prevHide = V26.hideAllModals;
      V26.hideAllModals = function () { try { if (typeof prevHide === 'function') prevHide.apply(V26, arguments); } catch (e) { } try { V26.closeModal(MODAL_ID); } catch (e) { } };
    } catch (e) { }
    document.addEventListener('keydown', e => {
      if (!modalShown) return;
      if (e.code === 'Space') { const ae = document.activeElement; if (!ae || !/INPUT|TEXTAREA|SELECT/.test(ae.tagName)) { spaceDown = true; const c = canvas(); if (c && tool === 'select') c.style.cursor = 'grab'; } }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selection && selection.type === 'obstacle') { const ae = document.activeElement; if (!ae || !/INPUT|TEXTAREA|SELECT/.test(ae.tagName)) { e.preventDefault(); removeObstacleAt(selection.index); setFoot('已删除所选对象'); } }
    }, true);
    document.addEventListener('keyup', e => { if (e.code === 'Space') { spaceDown = false; const c = canvas(); if (c) c.style.cursor = tool === 'pan' ? 'grab' : tool === 'select' ? 'default' : 'crosshair'; } }, true);
    const inp = $id('b2m-file'); if (inp) inp.addEventListener('change', () => { const f = inp.files && inp.files[0]; if (f) handleFile(f); try { inp.value = ''; } catch (e) { } });
    const wire = $id('b2m-wire'); if (wire) wire.addEventListener('change', () => { if (preview.mesh) { preview.mesh.material.wireframe = !!wire.checked; preview.mesh.material.needsUpdate = true; const tag = $id('b2m-preview-tag'); if (tag) tag.textContent = '离线 Three.js 预览 · 双面材质' + (wire.checked ? ' · 线框' : ''); } });
    renderModelStats(null);
  }
  V26.openMaps = openMaps;
  V26.mapWorkshop = {
    open: openMaps, parseOBJ, parseGLB, parseGLTF, parseModelBuffer, generateCollision, makeMeshData, buildCfg,
    get state() { return { maps: store.maps.length, dirty: !!(ed && ed.dirty), ed, selection, tool, tab: activeTab, view: Object.assign({}, view), modalShown, gameMeshMap: gameMesh.mapId }; },
    save: () => saveEditor(), play: playMap, handleFile, switchTab,
    _debug: { store, generateCollision, resetStore() { store.maps = []; try { localStorage.removeItem(LS_KEY); } catch (e) { } } }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
