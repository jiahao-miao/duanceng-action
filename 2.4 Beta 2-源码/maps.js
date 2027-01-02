/* =====================================================================
 * 断层行动 2.4 Beta 2 · 地图工坊（地图包导入 + 示例地图 + 用此图开局）
 * 只接收 JSON 布局（x,z,w,d,h,color），不抓取其他商业游戏的地图资源。
 * ===================================================================== */
(function () {
  'use strict';
  const V26 = window.V26, G = window.GAME, I = window.__V26_INTERNALS;
  if (!V26 || !G || !I) return;
  const id = s => document.getElementById(s), $$ = s => Array.from(document.querySelectorAll(s));
  const SKEY = 'v26_map_packs_v1';
  const SAMPLE = {
    id: 'custom_beta_arena', name: 'Beta 训练场', size: 28, ground: 0x3d4b4c, sky: 0x5297d2,
    obstacles: [
      { x: 0, z: 0, w: 6, d: 6, h: 3.2, color: 0x586c64, kind: 'metal' },
      { x: -12, z: -6, w: 1, d: 10, h: 2.4, color: 0x7a6a52, kind: 'wall' },
      { x: 12, z: 6, w: 1, d: 10, h: 2.4, color: 0x7a6a52, kind: 'wall' },
      { x: -7, z: 9, w: 3, d: 3, h: 1.35, color: 0x65705c, kind: 'metal' },
      { x: 7, z: -9, w: 3, d: 3, h: 1.35, color: 0x65705c, kind: 'metal' },
      { x: -17, z: 12, w: 4, d: 2, h: 2.2, color: 0x7a6a52, kind: 'wall' },
      { x: 17, z: -12, w: 4, d: 2, h: 2.2, color: 0x7a6a52, kind: 'wall' },
      { x: 0, z: 17, w: 7, d: 1.4, h: 1.15, color: 0x69766d, kind: 'metal' },
      { x: 0, z: -17, w: 7, d: 1.4, h: 1.15, color: 0x69766d, kind: 'metal' },
      { x: -16, z: -18, w: 3, d: 3, h: 1.2, color: 0x65705c, kind: 'metal' },
      { x: 16, z: 18, w: 3, d: 3, h: 1.2, color: 0x65705c, kind: 'metal' }
    ],
    spawns: [[0, -25], [0, 25]], zones: [[-17, 0], [0, 0], [17, 0]]
  };
  let packs = [];
  try { packs = JSON.parse(localStorage.getItem(SKEY) || '[]') || []; } catch (e) { packs = []; }
  function savePacks() { try { localStorage.setItem(SKEY, JSON.stringify(packs)); } catch (e) { } }
  function hex(v, def) {
    if (typeof v === 'number' && isFinite(v)) return v & 0xffffff;
    if (typeof v === 'string') { const s = v.trim().replace('#', ''); if (/^[0-9a-fA-F]{6}$/.test(s)) return parseInt(s, 16); }
    return def;
  }
  function clamp(v, a, b) { v = Number(v); return isFinite(v) ? Math.max(a, Math.min(b, v)) : a; }
  function normalizePack(raw) {
    if (!raw || typeof raw !== 'object') throw new Error('地图包不是 JSON 对象');
    const name = String(raw.name || '未命名地图').slice(0, 28);
    const size = clamp(raw.size, 14, 60);
    let oid = String(raw.id || '').toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 28);
    if (!oid || !oid.startsWith('custom_')) oid = 'custom_' + (oid || ('map' + Date.now().toString(36)));
    if (oid === 'custom_beta_arena' && name !== 'Beta 训练场') oid = 'custom_' + Date.now().toString(36);
    const obstacles = [];
    for (const o of (Array.isArray(raw.obstacles) ? raw.obstacles : []).slice(0, 120)) {
      if (!o || typeof o !== 'object') continue;
      const x = clamp(o.x, -size + 1, size - 1), z = clamp(o.z, -size + 1, size - 1);
      const w = clamp(o.w, .5, 24), d = clamp(o.d, .5, 24), h = clamp(o.h, .4, 10), y = clamp(o.y || 0, 0, 4);
      obstacles.push({ x, z, w, d, h, y, color: hex(o.color, 0x586c64), kind: o.kind === 'metal' ? 'metal' : 'wall' });
    }
    if (!obstacles.length) throw new Error('地图包至少要有 1 个障碍物（obstacles）');
    let spawns = Array.isArray(raw.spawns) ? raw.spawns.filter(a => Array.isArray(a) && a.length >= 2).slice(0, 2).map(a => [clamp(a[0], -size + 2, size - 2), clamp(a[1], -size + 2, size - 2)]) : [];
    if (spawns.length < 2) spawns = [[0, -size + 4], [0, size - 4]];
    let zones = Array.isArray(raw.zones) ? raw.zones.filter(a => Array.isArray(a) && a.length >= 2).slice(0, 5).map(a => [clamp(a[0], -size + 2, size - 2), clamp(a[1], -size + 2, size - 2)]) : [];
    return {
      id: oid, name, en: 'CUSTOM MAP', desc: '玩家导入的地图包 · Beta', size,
      ground: hex(raw.ground, 0x3d4b4c), sky: hex(raw.sky, 0x5297d2), fog: hex(raw.fog, 0x95b2be), sun: hex(raw.sun, 0xffe6bd), ambient: hex(raw.ambient, 0xa8cce6), skyBottom: hex(raw.skyBottom, 0xb8d7e8),
      sunPower: 2.8, hemiPower: 2.2, fogDensity: .0022, acesExposure: 1.12, weather: 'clear', zones, spawns,
      features: ['JSON 导入', obstacles.length + ' 个障碍', size * 2 + 'M × ' + size * 2 + 'M'], winScore: 60, custom: { obstacles }
    };
  }
  function registerPack(raw, silent) {
    const cfg = normalizePack(raw);
    I.MAPS[cfg.id] = cfg;
    const i = packs.findIndex(p => p.id === cfg.id); const stored = { id: cfg.id, name: cfg.name, size: cfg.size, ground: cfg.ground, sky: cfg.sky, obstacles: cfg.custom.obstacles, spawns: cfg.spawns, zones: cfg.zones };
    if (i >= 0) packs[i] = stored; else packs.push(stored);
    savePacks(); renderList();
    if (!silent) V26.toast('地图包已导入：' + cfg.name);
    return cfg;
  }
  function registerInitial() {
    I.MAPS['custom_beta_arena'] = normalizePack(SAMPLE);
    for (const p of packs) { try { const cfg = normalizePack(p); I.MAPS[cfg.id] = cfg; } catch (e) { } }
  }
  function buildUI() {
    if (id('v26-maps')) return;
    const el = document.createElement('div'); el.id = 'v26-maps'; el.className = 'v26-modal v26-hidden';
    el.innerHTML = `<div class="v26-sheet" role="dialog" aria-modal="true" aria-label="地图工坊"><div class="v26-sheet-head"><div><div class="v26-kicker">MAP WORKSHOP · 2.4 BETA 2</div><h2>地图工坊 <span class="v26-badge-gold">Beta</span></h2><p>导入自己的地图包并直接用这张图开局。Beta 支持 JSON 布局（障碍、出生点、配色）；不直接抓取其他商业游戏的地图资源，请导入自制/开放许可布局。</p></div><div class="v26-spacer"></div><button type="button" class="v26-x" data-v26mapclose="1">✕</button></div>
      <div class="v26-sheet-body"><div class="v26-lan-grid"><div class="v26-set-card"><h3>导入地图包 <small>.json</small></h3><div class="v26-import-row" style="margin-top:0"><input type="file" id="v26-map-file" accept=".json,application/json"><button type="button" class="v26-btn primary" id="v26-map-import">导入并注册</button><button type="button" class="v26-btn cyan" id="v26-map-sample">载入示例包</button></div><div class="v26-tip" style="margin-top:10px">格式：<code>{ "name": "我的地图", "size": 28, "obstacles": [{"x":0,"z":0,"w":4,"d":4,"h":2,"color":"#586c64","kind":"metal"}], "spawns": [[0,-24],[0,24]] }</code><br>size 是半边长（14–60，实际场地 size×2 米），障碍物最多 120 个，坐标自动限制在场地内；可以改 ground / sky 的颜色。</div><div class="v26-import-row" style="margin-top:10px"><span class="v26-pill">当前地图：<b id="v26-map-current">—</b></span></div></div><div class="v26-set-card"><h3>做一张好地图的小提示 <small>给玩家看的</small></h3><div class="v26-tip">· 中心放一个 4–6 米的掩体，两边各留一条绕后路线，比一条大直道更好玩。<br>· 出生点离障碍至少 2 米，别把出生点塞进箱子里。<br>· 低箱 1.2–1.5 米可以蹲在后面；高墙 2.4 米以上才真正挡视线。<br>· 示例包“Beta 训练场”可以直接用此图开局，再回来改自己的布局。</div></div></div><div class="v26-lan-rooms"><div class="v26-section-label">我的地图包 <small>保存在本机；点“用此图开局”直接进战场</small></div><div id="v26-map-list"></div></div></div><div class="v26-sheet-foot"><span class="v26-pill">导入的 JSON 只保存在本机</span><span class="v26-spacer" style="flex:1"></span><button class="v26-btn primary" data-v26mapclose="1">关闭</button></div></div>`;
    document.body.appendChild(el);
    el.addEventListener('pointerdown', e => { if (e.target === el) V26.closeModal('v26-maps'); });
    $$('[data-v26mapclose]').forEach(b => b.addEventListener('click', () => V26.closeModal('v26-maps')));
    id('v26-map-sample').addEventListener('click', () => { registerPack(SAMPLE); renderList(); });
    id('v26-map-import').addEventListener('click', () => {
      const f = id('v26-map-file').files && id('v26-map-file').files[0]; if (!f) { V26.toast('先选一个 .json 地图包文件', true); return; }
      const rd = new FileReader(); rd.onload = () => { try { const raw = JSON.parse(String(rd.result)); registerPack(raw); } catch (e) { V26.toast('地图包导入失败：' + e.message, true); } }; rd.readAsText(f);
    });
    id('v26-map-list').addEventListener('click', e => {
      const play = e.target.closest('[data-v26mapplay]'); if (play) { startCustom(play.dataset.v26mapplay); return; }
      const del = e.target.closest('[data-v26mapdel]'); if (del) { const delId = del.dataset.v26mapdel; if (delId === 'custom_beta_arena') { V26.toast('示例包不能删除'); return; } packs = packs.filter(p => p.id !== delId); savePacks(); delete I.MAPS[delId]; if (I.selectedMap === delId) I.setMap('harbor'); renderList(); return; }
    });
    const dock = id('v26-dock'); if (dock) { const b = document.createElement('button'); b.type = 'button'; b.className = 'v26-dock-tab'; b.dataset.v26mapdock = '1'; b.innerHTML = '<span class="v26-dock-ico">▦</span>地图工坊'; b.addEventListener('click', () => openMaps()); dock.insertBefore(b, dock.lastElementChild); }
  }
  function renderList() {
    const box = id('v26-map-list'); if (!box) return;
    const ids = Object.keys(I.MAPS).filter(k => I.MAPS[k] && I.MAPS[k].custom);
    box.innerHTML = ids.map(k => { const m = I.MAPS[k]; return `<div class="v26-lan-room"><span><b>${String(m.name).replace(/[<>&]/g, '')}</b><small>${m.custom.obstacles.length} 个障碍 · ${m.size * 2}×${m.size * 2}M · ${k}</small></span><span>${I.selectedMap === k ? '当前选中' : ''}</span><button type="button" class="v26-mini-btn" data-v26mapplay="${k}">用此图开局</button>${k !== 'custom_beta_arena' ? `<button type="button" class="v26-mini-btn" data-v26mapdel="${k}">删除</button>` : ''}</div>`; }).join('');
    const cur = id('v26-map-current'); if (cur) cur.textContent = (I.MAPS[I.selectedMap] && I.MAPS[I.selectedMap].name) || I.selectedMap || '—';
  }
  function startCustom(mapId) {
    if (G.state !== 'LOBBY') { V26.toast('只能在驻大厅时开局；先返回大厅', true); return; }
    try { I.setMap(mapId); V26.closeModal('v26-maps'); I.startMatch(false); V26.toast('正在进入自定义地图：' + ((I.MAPS[mapId] && I.MAPS[mapId].name) || mapId)); } catch (e) { V26.toast('开局失败：' + e.message, true); }
  }
  function openMaps() { buildUI(); V26.openModal('v26-maps'); renderList(); const cur = id('v26-map-current'); if (cur) cur.textContent = (I.MAPS[I.selectedMap] && I.MAPS[I.selectedMap].name) || I.selectedMap || '—'; }
  V26.openMaps = openMaps;
  registerInitial();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { buildUI(); renderList(); }); else { buildUI(); renderList(); }
})();
