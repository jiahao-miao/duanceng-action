/* =====================================================================
 * 断层行动 2.4 Beta 2 · 纯单文件联机（LOCAL LINK）
 * 同浏览器多标签：BroadcastChannel（零配置一键联机）
 * 跨设备：WebRTC DataChannel + 压缩 SDP 邀请码/回执码（房主权威，Host Relay）
 * 不依赖任何 HTTP 服务 / 外部程序；旧 V26.openLan 被本模块覆盖。
 * ===================================================================== */
(function () {
  'use strict';
  if (window.__V26_B2LAN_LOADED) return;
  const V26 = window.V26, G = window.GAME, I = window.__V26_INTERNALS, R = window.V26_RIG, T = window.THREE;
  if (!V26 || !G || !I || !R || !T) { console.warn('[B2LAN] deps missing'); return; }
  window.__V26_B2LAN_LOADED = true;

  const CH = 'v26-b2-lan';
  const PS = 'v26-b2-lan/1';
  const ALPH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const MAXP = 8;
  const PREFIX_I = 'V26LAN-I1.';
  const PREFIX_A = 'V26LAN-A1.';
  const MODE_NAMES = { tdm: '团队对抗 · TDM', ffa: '自由混战 · FFA' };
  const POSE_OK = { idle: 1, walk: 1, run: 1, jump: 1, crouch: 1, prone: 1, dance: 1 };
  const EMOTES = { wave: '挥手', dance: '跳舞', cheer: '点赞' };
  const $id = s => document.getElementById(s);
  const now = () => Date.now();
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function cleanName(s) {
    return String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2060\ufeff]/g, '').trim().slice(0, 12);
  }
  function rndId() { return 'c' + Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 6); }
  function toastSafe(msg, bad) { try { V26.toast && V26.toast(msg, bad); } catch (e) { } }

  // 停用旧 HTTP 客户端（lan.js 的闭包仍在页面里，这里清掉它的会话与定时器，绝不发 HTTP）
  try {
    const oldLan = V26.lan;
    if (oldLan) { oldLan.cred = null; oldLan.room = null; oldLan.polling = false; oldLan.inMatch = false; if (oldLan.timer) { clearTimeout(oldLan.timer); oldLan.timer = 0; } }
    V26.lan = null;
    localStorage.removeItem('v26_lan_cred');
    localStorage.removeItem('v26_lan_base');
  } catch (e) { }

  const NAMEKEY = 'v26_b2lan_name';
  const S = {
    clientId: rndId(), name: '', role: null, transport: 'bc', room: null, hostId: null, pane: 'home',
    joining: null, discovered: new Map(), chat: [], stats: {}, lastSeen: {}, hostSeen: 0,
    inMatch: false, localHp: 100, downed: false, downedPos: null, localSpawn: null, remotes: new Map(),
    hostRt: {}, hostStates: new Map(), respawnTimers: new Map(), feed: [], tick: 0, msgSeq: 0,
    bc: null, rtcDcs: new Map(), rtcPeers: [], rtcHostPending: null, rtcGuestPc: null, rtcGuestDc: null,
    pairRoleUI: 'host', pair: { invite: '', answerOut: '', phase: 'idle', status: '', error: '', ice: '', guestDc: null },
    built: false, booted: false, closing: false
  };
  try { S.name = cleanName(localStorage.getItem(NAMEKEY) || ''); } catch (e) { S.name = ''; }
  if (!S.name) S.name = '干员' + Math.floor(100 + Math.random() * 900);
  function saveName() { try { localStorage.setItem(NAMEKEY, S.name); } catch (e) { } }

  function nid() { S.msgSeq++; return S.clientId.slice(-5) + '-' + S.msgSeq + '-' + now().toString(36); }
  function playerById(idv) { return S.room && S.room.players ? S.room.players.find(p => p.id === idv) : null; }
  function myPlayer() { return playerById(S.clientId); }
  function teamOf(p) { return p && p.team === 1 ? 1 : 0; }
  function mySkin() { try { return R.activeSkinId || 'bronze'; } catch (e) { return 'bronze'; } }
  function availableMaps() {
    const out = [];
    try {
      Object.keys(I.MAPS || {}).forEach(k => {
        const m = I.MAPS[k];
        if (m && Array.isArray(m.spawns) && m.spawns.length >= 2) out.push({ id: k, name: m.name || k });
      });
    } catch (e) { }
    if (!out.length) out.push({ id: 'harbor', name: '灰港物流区' });
    return out;
  }
  function mapName(id) { const m = I.MAPS && I.MAPS[id]; return (m && m.name) || id; }
  function snapshotRoom() {
    const r = S.room; if (!r) return null;
    return { code: r.code, name: r.name, hostId: r.hostId, hostName: r.hostName, map: r.map, mode: r.mode, state: r.state, capacity: r.capacity, createdAt: r.createdAt,
      players: r.players.map(p => ({ id: p.id, name: p.name, team: teamOf(p), ready: !!p.ready, skin: p.skin || 'bronze', isHost: !!p.isHost, rtc: !!p.rtc, kills: p.kills || 0, deaths: p.deaths || 0, score: p.score || 0 })) };
  }

  // =====================================================================
  // 1. 传输层：BroadcastChannel + DataChannel（统一信封）
  // =====================================================================
  try { if (typeof BroadcastChannel !== 'undefined') { S.bc = new BroadcastChannel(CH); S.bc.onmessage = e => onBcMessage(e.data); } } catch (e) { S.bc = null; console.warn('[B2LAN] BroadcastChannel unavailable', e); }
  function bcPost(env) { if (!S.bc) return; try { S.bc.postMessage(env); } catch (e) { } }

  function onBcMessage(env) {
    if (!env || env.p !== PS || env.from === S.clientId) return;
    if (!S.booted) return;
    try {
      if (env.t === 'discover') { if (S.role === 'host' && S.room) announceNow(); return; }
      if (env.t === 'announce') { onAnnounce(env); return; }
      if (env.t === 'bye') { onBye(env); return; }
      if (env.t === 'cmd') { if (S.role === 'host' && S.room && env.room === S.room.code) hostHandleCmd(env.from, env.m, 'bc'); return; }
      if (env.t === 'srv') {
        if (env.to && env.to !== S.clientId) return;
        if (S.role === null && S.joining) {
          if (env.room !== S.joining.code) return;
          if (env.m && (env.m.k === 'room' || env.m.k === 'reject')) handleSrv(env.m, { from: env.from, to: env.to });
          return;
        }
        if (S.role === 'guest' && S.transport === 'bc') {
          if (env.from !== S.hostId) return;
          if (env.room && env.room !== (S.room && S.room.code)) return;
          handleSrv(env.m, { from: env.from, to: env.to });
        }
      }
    } catch (e) { console.warn('[B2LAN] bc message', e); }
  }

  function onAnnounce(env) {
    const m = env && env.m; if (!m || !/^[A-Z2-9]{4}$/.test(m.code || '')) return;
    if (m.hostId === S.clientId) return;
    S.discovered.set(m.code, { code: m.code, hostId: m.hostId, hostName: String(m.hostName || '玩家').slice(0, 24), title: String(m.title || '').slice(0, 40), map: String(m.map || 'harbor'), mode: String(m.mode || 'tdm'), state: String(m.state || 'lobby'), count: Number(m.count) || 0, capacity: Number(m.capacity) || MAXP, seen: now() });
    if (S.pane === 'home' && S.built) renderRooms();
  }
  function onBye(env) {
    if (!env || !env.room) return;
    const d = S.discovered.get(env.room);
    if (d && d.hostId === env.from) S.discovered.delete(env.room);
    if (S.role === 'guest' && S.room && env.from === S.hostId && env.room === S.room.code) guestHostGone('房主已关闭房间');
    if (S.pane === 'home' && S.built) renderRooms();
  }
  function discoverNow() { if (S.bc) bcPost({ p: PS, id: nid(), t: 'discover', room: null, from: S.clientId, to: null, m: null, ts: now() }); }
  function announceNow() {
    if (S.role !== 'host' || !S.room) return;
    const r = S.room;
    bcPost({ p: PS, id: nid(), t: 'announce', room: r.code, from: S.clientId, to: null, ts: now(),
      m: { code: r.code, hostId: S.clientId, hostName: r.hostName, title: r.name, map: r.map, mode: r.mode, state: r.state, count: r.players.length, capacity: r.capacity } });
  }

  // 主客统一发送：主机直接处理 + 广播；客机发给主机
  function hostBroadcastSrv(m) {
    if (S.role !== 'host' || !S.room) return;
    const env = { p: PS, id: nid(), t: 'srv', room: S.room.code, from: S.clientId, to: null, m, ts: now() };
    handleSrv(m, { from: S.clientId, to: null });
    bcPost(env);
    for (const dc of S.rtcDcs.values()) { try { if (dc.readyState === 'open') dc.send(JSON.stringify(env)); } catch (e) { } }
  }
  function hostSendTo(clientId, m) {
    if (S.role !== 'host' || !S.room) return;
    const env = { p: PS, id: nid(), t: 'srv', room: S.room.code, from: S.clientId, to: clientId, m, ts: now() };
    handleSrv(m, { from: S.clientId, to: clientId });
    const dc = S.rtcDcs.get(clientId);
    if (dc && dc.readyState === 'open') { try { dc.send(JSON.stringify(env)); return; } catch (e) { } }
    bcPost(env);
  }
  function sendCmd(m) {
    if (!S.role || !S.room) return;
    const env = { p: PS, id: nid(), t: 'cmd', room: S.room.code, from: S.clientId, to: S.hostId, m, ts: now() };
    if (S.role === 'host') { hostHandleCmd(S.clientId, m, 'local'); return; }
    if (S.transport === 'rtc') {
      const dc = S.rtcGuestDc;
      if (dc && dc.readyState === 'open') { try { dc.send(JSON.stringify(env)); } catch (e) { } }
      return;
    }
    bcPost(env);
  }
  function handleSrv(m, meta) {
    if (!m || typeof m !== 'object') return;
    if (meta && meta.to && meta.to !== S.clientId) return;
    try {
      if (m.k === 'room') onRoomSnapshot(m.room, meta && meta.from);
      else if (m.k === 'ev') handleEvent(m.ev || {});
      else if (m.k === 'states') handleStates(m.list);
      else if (m.k === 'kicked') { if (S.role === 'guest') handleKicked(); }
      else if (m.k === 'reject') { const why = String(m.why || '无法加入'); if (S.joining) { S.joining = null; homeMsg(why, true); renderRooms(); } else { S.pair.phase = 'failed'; S.pair.error = why; renderPair(); } }
    } catch (e) { console.warn('[B2LAN] srv', e); }
  }

  // =====================================================================
  // 2. 主机权威房间逻辑
  // =====================================================================
  function newCode() {
    for (let t = 0; t < 30; t++) {
      let c = ''; for (let i = 0; i < 4; i++) c += ALPH[Math.floor(Math.random() * ALPH.length)];
      if (S.discovered.has(c)) continue;
      if (S.room && S.room.code === c) continue;
      return c;
    }
    return 'AB' + Math.floor(10 + Math.random() * 89);
  }
  function readNameInput() {
    const inp = $id('b2lan-name'); if (inp) { const v = cleanName(inp.value); if (v) S.name = v; }
    if (!S.name) S.name = '干员' + Math.floor(100 + Math.random() * 900);
    saveName();
    if (inp && !cleanName(inp.value)) inp.value = S.name;
    return S.name;
  }
  function hostCreateRoom() {
    if (S.role) return false;
    readNameInput();
    const code = newCode();
    S.role = 'host'; S.hostId = S.clientId; S.transport = 'bc'; S.joining = null; S.closing = false;
    S.room = { code, name: (S.name + '的房间').slice(0, 40), hostId: S.clientId, hostName: S.name, map: 'harbor', mode: 'tdm', state: 'lobby', capacity: MAXP, createdAt: now(),
      players: [{ id: S.clientId, name: S.name, team: 0, ready: true, skin: mySkin(), isHost: true, rtc: false, kills: 0, deaths: 0, score: 0 }] };
    S.chat = []; S.stats = {}; S.hostRt = {}; S.hostStates.clear(); S.lastSeen = {}; S.feed = [];
    hostBroadcastSrv({ k: 'room' });
    announceNow();
    return true;
  }
  function hostBroadcastRoom() { if (S.role === 'host' && S.room) hostBroadcastSrv({ k: 'room' }); }
  function rejectJoin(from, why) {
    hostSendTo(from, { k: 'reject', why });
    const dc = S.rtcDcs.get(from);
    if (dc) { S.rtcDcs.delete(from); setTimeout(() => { try { dc.close(); } catch (e) { } }, 220); }
  }
  function hostAcceptJoin(from, m, src) {
    const room = S.room; if (!room) return;
    if (room.players.some(p => p.id === from)) { hostBroadcastRoom(); return; }
    if (src === 'rtc') { for (const pc of S.rtcPeers) { if (pc._dc === S.rtcDcs.get(from)) { pc._joined = true; if (pc === S.rtcHostPending) { S.pair.phase = 'joined'; S.pair.error = ''; S.pair.status = ''; } } } }
    if (room.state !== 'lobby') { rejectJoin(from, '对局进行中，暂时无法加入'); return; }
    if (room.players.length >= room.capacity) { rejectJoin(from, '房间已满（' + room.capacity + ' 人）'); return; }
    const nm = cleanName(m.name) || ('干员' + Math.floor(100 + Math.random() * 900));
    const c0 = room.players.filter(p => teamOf(p) === 0).length, c1 = room.players.filter(p => teamOf(p) === 1).length;
    const team = c0 <= c1 ? 0 : 1;
    const skin = String(m.skin || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'bronze';
    room.players.push({ id: from, name: nm, team, ready: false, skin, isHost: false, rtc: src === 'rtc', kills: 0, deaths: 0, score: 0 });
    S.lastSeen[from] = now(); S.hostStates.delete(from);
    hostBroadcastSrv({ k: 'room' });
    hostBroadcastSrv({ k: 'ev', ev: { type: 'join', from, name: nm, team, ts: now() } });
    if (src === 'rtc') { S.pane = 'lobby'; }
    renderAll();
  }
  function hostRemovePlayer(target, reason) {
    const room = S.room; if (!room || target === S.clientId) return;
    const i = room.players.findIndex(p => p.id === target); if (i < 0) return;
    const p = room.players[i];
    room.players.splice(i, 1);
    delete S.hostRt[target]; S.hostStates.delete(target); delete S.lastSeen[target];
    if (S.respawnTimers.has(target)) { clearTimeout(S.respawnTimers.get(target)); S.respawnTimers.delete(target); }
    const rtcPeer = S.rtcDcs.get(target);
    if (reason === 'kick') hostBroadcastSrv({ k: 'ev', ev: { type: 'kick', from: S.clientId, target, name: p.name, by: S.hostName, ts: now() } });
    if (rtcPeer) { S.rtcDcs.delete(target); setTimeout(() => { try { rtcPeer.close(); } catch (e) { } }, reason === 'kick' ? 180 : 0); }
    if (reason === 'kick') { /* kick ev already tells everyone */ }
    else hostBroadcastSrv({ k: 'ev', ev: { type: 'leave', from: target, name: p.name, reason: reason || 'leave', ts: now() } });
    hostBroadcastRoom();
    announceNow();
    renderAll();
  }
  function hostStart() {
    const room = S.room; if (!room || S.role !== 'host' || room.state !== 'lobby') return false;
    if (room.players.length < 2) { toastSafe('至少需要 2 名玩家才能开始', true); return false; }
    if (!room.players.every(p => p.isHost || p.ready)) { toastSafe('还有玩家未准备', true); return false; }
    S.hostRt = {}; S.hostStates.clear(); S.stats = {}; S.feed = [];
    for (const p of room.players) { p.kills = 0; p.deaths = 0; p.score = 0; S.hostRt[p.id] = { hp: 100, alive: true }; S.lastSeen[p.id] = now(); }
    if (S.respawnTimers.size) { for (const t of S.respawnTimers.values()) clearTimeout(t); S.respawnTimers.clear(); }
    room.state = 'playing';
    hostBroadcastSrv({ k: 'ev', ev: { type: 'start', map: room.map, mode: room.mode, epoch: now() } });
    hostBroadcastRoom();
    return true;
  }
  function hostFinish(reason) {
    const room = S.room; if (!room || S.role !== 'host' || room.state !== 'playing') return;
    room.state = 'lobby';
    for (const p of room.players) { p.ready = !!p.isHost; p.kills = 0; p.deaths = 0; p.score = 0; }
    if (S.respawnTimers.size) { for (const t of S.respawnTimers.values()) clearTimeout(t); S.respawnTimers.clear(); }
    S.hostRt = {}; S.hostStates.clear();
    hostBroadcastSrv({ k: 'ev', ev: { type: 'finish', reason: reason || 'host', by: S.hostName, ts: now() } });
    hostBroadcastRoom();
  }
  function hostRespawn(idv) {
    S.respawnTimers.delete(idv);
    const room = S.room; if (!room || S.role !== 'host' || room.state !== 'playing') return;
    const rt = S.hostRt[idv]; if (!rt || rt.alive) return;
    rt.alive = true; rt.hp = 100;
    const p = playerById(idv); if (!p) return;
    const sp = spawnPosFor(room.map, p);
    hostBroadcastSrv({ k: 'ev', ev: { type: 'respawn', id: idv, hp: 100, spawn: { x: +sp.x.toFixed(2), z: +sp.z.toFixed(2) }, ts: now() } });
  }
  function hostApplyHit(from, m) {
    const room = S.room; if (!room || S.role !== 'host' || room.state !== 'playing') return;
    const target = String(m.target || '');
    if (!target || target === from) return;
    const sp = playerById(from), tp = playerById(target); if (!sp || !tp) return;
    if (room.mode !== 'ffa' && teamOf(sp) === teamOf(tp)) return;
    const a = S.hostRt[from], b = S.hostRt[target]; if (!a || !a.alive || !b || !b.alive) return;
    let dmg = Math.round(Number(m.dmg)); if (!isFinite(dmg)) return;
    dmg = clamp(dmg, 1, 100);
    b.hp = Math.max(0, b.hp - dmg);
    const weapon = String(m.weapon || 'rifle').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 16) || 'rifle';
    const ts = now();
    hostBroadcastSrv({ k: 'ev', ev: { type: 'hit', from, target, name: sp.name, victimName: tp.name, dmg, hp: b.hp, weapon, hs: !!m.hs, ts } });
    if (b.hp <= 0) {
      b.alive = false;
      sp.kills = (sp.kills || 0) + 1; tp.deaths = (tp.deaths || 0) + 1; sp.score = sp.kills * 100;
      const teamKills = [0, 0];
      for (const q of room.players) { if (teamOf(q) === 0) teamKills[0] += q.kills || 0; else teamKills[1] += q.kills || 0; }
      hostBroadcastSrv({ k: 'ev', ev: { type: 'kill', killer: from, victim: target, killerName: sp.name, victimName: tp.name, weapon, hs: !!m.hs, kills: sp.kills, deaths: tp.deaths, teamKills, ffa: room.mode === 'ffa', ts: now() } });
      if (S.respawnTimers.has(target)) clearTimeout(S.respawnTimers.get(target));
      S.respawnTimers.set(target, setTimeout(() => hostRespawn(target), 2200));
    }
  }
  function hostHandleCmd(from, m, src) {
    if (!m || typeof m !== 'object' || S.role !== 'host' || !S.room) return;
    const room = S.room; S.lastSeen[from] = now();
    if (m.k === 'join') { hostAcceptJoin(from, m, src); return; }
    const p = playerById(from); if (!p) return;
    const isHost = from === S.clientId;
    switch (m.k) {
      case 'ready': if (isHost || room.state !== 'lobby') return; p.ready = !!m.value; hostBroadcastRoom(); break;
      case 'setMap': if (!isHost || room.state !== 'lobby') return; if (I.MAPS && I.MAPS[m.map] && availableMaps().some(x => x.id === m.map)) { room.map = m.map; hostBroadcastRoom(); } break;
      case 'setMode': if (!isHost || room.state !== 'lobby') return; if (MODE_NAMES[m.mode]) { room.mode = m.mode; hostBroadcastRoom(); } break;
      case 'kick': if (!isHost) return; if (m.target && m.target !== S.clientId) hostRemovePlayer(String(m.target), 'kick'); break;
      case 'start': if (isHost) hostStart(); break;
      case 'finish': if (isHost && room.state === 'playing') hostFinish('host'); break;
      case 'toLobby': if (room.state === 'playing') hostFinish('guest'); break;
      case 'leave': if (isHost) hostCloseRoom(); else hostRemovePlayer(from, 'leave'); break;
      case 'chat': {
        const text = String(m.text == null ? '' : m.text).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, 200);
        if (text) hostBroadcastSrv({ k: 'ev', ev: { type: 'chat', from, name: p.name, text, ts: now() } });
        break;
      }
      case 'emote': { const idv = String(m.id || ''); if (EMOTES[idv]) hostBroadcastSrv({ k: 'ev', ev: { type: 'emote', from, name: p.name, id: idv, ts: now() } }); break; }
      case 'state': {
        if (room.state !== 'playing' || !S.inMatch) return;
        if (![m.x, m.y, m.z, m.yaw, m.pitch].every(v => typeof v === 'number' && isFinite(v))) return;
        S.hostStates.set(from, { x: clamp(m.x, -400, 400), y: clamp(m.y, -10, 200), z: clamp(m.z, -400, 400), yaw: clamp(m.yaw, -100, 100), pitch: clamp(m.pitch, -2, 2), pose: POSE_OK[m.pose] ? m.pose : 'idle' });
        break;
      }
      case 'hit': hostApplyHit(from, m); break;
      case 'ping': default: break;
    }
  }
  function hostCloseRoom() {
    if (S.role !== 'host') return;
    const code = S.room && S.room.code;
    S.closing = true;
    exitMatch();
    if (code) bcPost({ p: PS, id: nid(), t: 'bye', room: code, from: S.clientId, to: null, m: null, ts: now() });
    if (S.discovered.has(code)) S.discovered.delete(code);
    rtcHostCleanup();
    S.role = null; S.room = null; S.hostId = null; S.pane = 'home'; S.hostRt = {}; S.hostStates.clear(); S.stats = {}; S.chat = []; S.feed = []; S.closing = false;
    try { S.pair = { invite: '', answerOut: '', phase: 'idle', status: '', error: '', ice: '', guestDc: null }; S.pairRoleUI = 'host'; } catch (e) { }
    renderAll();
    toastSafe('房间已关闭');
  }
  function leaveRoom() {
    if (S.role === 'host') { hostCloseRoom(); return; }
    if (S.role !== 'guest') return;
    if (S.inMatch) exitMatch();
    try { sendCmd({ k: 'leave' }); } catch (e) { }
    cleanupGuest();
    toastSafe('已离开房间');
    renderAll();
  }
  function cleanupGuest() {
    rtcGuestCleanup();
    S.role = null; S.room = null; S.hostId = null; S.pane = 'home'; S.joining = null; S.transport = 'bc';
    S.stats = {}; S.chat = []; S.feed = []; S.remotesClear();
    S.pair = { invite: '', answerOut: '', phase: 'idle', status: '', error: '', ice: '', guestDc: null };
  }
  function handleKicked() {
    if (S.role !== 'guest') return;
    exitMatch();
    cleanupGuest();
    try { V26.openModal('v26-b2-lan'); } catch (e) { }
    renderAll();
    toastSafe('你已被房主移出房间', true);
  }
  function guestHostGone(msg) {
    if (S.role !== 'guest') return;
    exitMatch();
    cleanupGuest();
    try { V26.openModal('v26-b2-lan'); } catch (e) { }
    renderAll();
    toastSafe(msg || '房主已断开连接', true);
  }

  // =====================================================================
  // 3. 客机：快照 / 事件 / 状态
  // =====================================================================
  function onRoomSnapshot(room, fromId) {
    if (!room || typeof room !== 'object' || !Array.isArray(room.players)) return;
    if (S.role === 'host') {
      if (room.hostId !== S.clientId) return;
      S.room = room;
      if (room.state === 'lobby' && S.inMatch) exitMatch();
      renderAll();
      return;
    }
    if (S.role === null) {
      if (!S.joining) return;
      if (fromId && room.hostId !== fromId) return;
      S.role = 'guest'; S.transport = 'bc'; S.hostId = room.hostId; S.joining = null; S.chat = []; S.stats = {}; S.feed = [];
    }
    if (room.hostId !== S.hostId) return;
    S.room = room; S.hostSeen = now();
    if (!room.players.some(p => p.id === S.clientId)) { handleKicked(); return; }
    if (S.transport === 'rtc') { S.pair.phase = 'joined'; S.pair.error = ''; }
    if (!S.inMatch) S.pane = 'lobby';
    if (S.inMatch) {
      if (room.state !== 'playing') { exitMatch(); S.pane = 'lobby'; openModal(); }
      else syncRemotes();
    }
    renderAll();
  }
  function pushSys(text) { S.chat.push({ sys: true, text: String(text || '').slice(0, 120), ts: now() }); if (S.chat.length > 60) S.chat.shift(); feedPush('· ' + text); }
  function feedPush(text) { S.feed.push({ text: String(text || '').slice(0, 90), ts: now() }); if (S.feed.length > 12) S.feed.shift(); }
  function handleEvent(ev) {
    if (!ev || !ev.type) return;
    switch (ev.type) {
      case 'start':
        if (!S.inMatch) { S.stats = {}; S.localHp = 100; S.downed = false; S.downedPos = null; S.feed = []; enterMatch(ev.map, ev.mode); }
        break;
      case 'finish':
        if (S.inMatch) exitMatch();
        S.pane = 'lobby';
        if (S.room) openModal();
        renderAll();
        feedPush('对局结束 · 回到大厅');
        break;
      case 'join': if (ev.from !== S.clientId) { pushSys((ev.name || '玩家') + ' 加入了房间'); } break;
      case 'leave': pushSys((ev.name || playerName(ev.from)) + ' 离开了房间'); removeRemote(ev.from); break;
      case 'chat': {
        const text = String(ev.text || '').slice(0, 200); if (!text) break;
        S.chat.push({ from: ev.from, name: String(ev.name || '玩家').slice(0, 24), text, ts: now(), self: ev.from === S.clientId });
        if (S.chat.length > 60) S.chat.shift();
        if (ev.from !== S.clientId) { toastSafe(String(ev.name || '玩家') + '：' + text); feedPush((ev.name || '玩家') + '：' + text); }
        renderChat();
        break;
      }
      case 'emote': {
        const idv = EMOTES[ev.id] ? ev.id : 'wave';
        S.chat.push({ from: ev.from, name: String(ev.name || '玩家').slice(0, 24), text: '[表情] ' + EMOTES[idv], ts: now(), self: ev.from === S.clientId, emote: true });
        if (S.chat.length > 60) S.chat.shift();
        if (ev.from !== S.clientId) { toastSafe(String(ev.name || '玩家') + ' ' + EMOTES[idv] + '！'); feedPush((ev.name || '玩家') + ' ' + EMOTES[idv]); if (idv === 'dance') triggerRemoteDance(ev.from, 2600); }
        renderChat();
        break;
      }
      case 'hit': {
        if (ev.target === S.clientId) applyLocalHit(ev);
        else {
          const rec = S.remotes.get(ev.target); if (rec) rec.hp = ev.hp;
          if (ev.from === S.clientId) feedPush('命中 ' + (ev.victimName || '对手') + ' -' + ev.dmg);
        }
        updateHud();
        break;
      }
      case 'kill': {
        if (ev.killer) S.stats[ev.killer] = Object.assign({ kills: 0, deaths: 0 }, S.stats[ev.killer], { kills: ev.kills });
        if (ev.victim) S.stats[ev.victim] = Object.assign({ kills: 0, deaths: 0 }, S.stats[ev.victim], { deaths: ev.deaths });
        const kp = playerById(ev.killer); if (kp) kp.kills = ev.kills;
        const vp = playerById(ev.victim); if (vp) vp.deaths = ev.deaths;
        if (ev.victim === S.clientId) { if (!S.downed) { S.localHp = 0; S.downed = true; const pp = I.player; if (pp) { pp.hp = 1; try { S.downedPos = pp.position.clone(); } catch (e) { } } } toastSafe('你被 ' + (ev.killerName || '对手') + ' 击倒', true); feedPush((ev.killerName || '对手') + ' 击倒 你'); }
        else if (ev.killer === S.clientId) { toastSafe('击杀 +1 · ' + (ev.victimName || '对手') + ' 已倒下'); feedPush('你 击倒 ' + (ev.victimName || '对手')); }
        else feedPush((ev.killerName || '玩家') + ' 击倒 ' + (ev.victimName || '玩家'));
        updateHud();
        break;
      }
      case 'respawn':
        if (ev.id === S.clientId) respawnLocal(ev);
        else { const rec = S.remotes.get(ev.id); if (rec) { rec.hp = 100; } }
        updateHud();
        break;
      case 'kick':
        if (ev.target === S.clientId) { handleKicked(); }
        else { removeRemote(ev.target); pushSys((playerName(ev.target) || '玩家') + ' 被房主移出房间'); renderAll(); }
        break;
      default: break;
    }
  }
  function playerName(idv) { const p = playerById(idv); return p ? p.name : '玩家'; }

  // 对局状态：客机 -> 主机，主机汇总 -> 广播
  function localState() {
    const p = I.player; if (!p) return null;
    let pose = 'idle'; try { pose = V26.playerPose ? V26.playerPose() : 'idle'; } catch (e) { }
    return { x: +(+p.position.x).toFixed(2), y: +Math.max(0, +p.position.y).toFixed(2), z: +(+p.position.z).toFixed(2), yaw: +(I.yaw || 0).toFixed(3), pitch: +(I.pitch || 0).toFixed(3), pose: POSE_OK[pose] ? pose : 'idle' };
  }
  function sendLocalState() { if (!S.room || S.role !== 'guest') return; const st = localState(); if (!st) return; sendCmd(Object.assign({ k: 'state' }, st)); }
  function broadcastStates() {
    if (S.role !== 'host' || !S.room) return;
    const list = [];
    for (const p of S.room.players) {
      if (p.id === S.clientId) { const st = localState(); if (st) list.push(Object.assign({ id: p.id }, st)); }
      else { const st = S.hostStates.get(p.id); if (st) list.push(Object.assign({ id: p.id }, st)); }
    }
    if (list.length) hostBroadcastSrv({ k: 'states', list });
  }
  function handleStates(list) {
    if (!S.inMatch || !Array.isArray(list)) return;
    for (const st of list) {
      if (!st || st.id === S.clientId) continue;
      if (![st.x, st.y, st.z, st.yaw].every(v => typeof v === 'number' && isFinite(v))) continue;
      let rec = S.remotes.get(st.id);
      if (!rec) { const p = playerById(st.id); if (!p) continue; rec = ensureRemote(p); if (!rec) continue; }
      rec.tx = st.x; rec.ty = Math.max(0, st.y || 0); rec.tz = st.z; rec.tyaw = st.yaw; rec.pose = POSE_OK[st.pose] ? st.pose : 'idle';
      if (rec.fresh) { rec.fresh = false; rec.x = rec.tx; rec.y = rec.ty; rec.z = rec.tz; rec.yaw = rec.tyaw; }
    }
  }

  // =====================================================================
  // 4. 真实对局集成
  // =====================================================================
  function openModal() { try { V26.openModal && V26.openModal('v26-b2-lan'); } catch (e) { } }
  function spawnPosFor(map, p) {
    const cfg = (I.MAPS && I.MAPS[map]) || {};
    const spawns = Array.isArray(cfg.spawns) && cfg.spawns.length ? cfg.spawns : [[0, -40], [0, 40]];
    const team = teamOf(p);
    const base = spawns[team] || spawns[0] || [0, 0];
    const roster = (S.room && S.room.players) || [];
    const mates = roster.filter(x => teamOf(x) === team);
    let idx = mates.findIndex(x => x.id === p.id); if (idx < 0) idx = 0;
    const ox = ((idx % 3) - 1) * 2.6, oz = Math.floor(idx / 3) * 2.8;
    return { x: (+base[0] || 0) + ox, z: (+base[1] || 0) + oz, team };
  }
  function positionLocalSpawn(map, spawn) {
    const p = I.player; if (!p) return;
    const sp = spawn || spawnPosFor(map, myPlayer() || { id: S.clientId, team: 0 });
    try {
      p.position.set(sp.x, 0, sp.z); p.team = sp.team === 1 ? 1 : 0; p.alive = true; p.debugGod = true; p.spawnProtect = 9999;
      p.hp = Math.max(1, Math.round(S.localHp));
      try { I.syncCamera && I.syncCamera(.016); } catch (e) { }
    } catch (e) { }
    S.localSpawn = { x: sp.x, z: sp.z, team: sp.team };
  }
  function stripLocalAi() {
    try {
      const arr = I.combatants;
      for (let i = arr.length - 1; i >= 0; i--) {
        const c = arr[i];
        if (c && !c.isPlayer) { try { if (c.root && G.scene) G.scene.remove(c.root); } catch (e) { } arr.splice(i, 1); }
      }
      if (I.player) { I.player.alive = true; I.player.debugGod = true; I.player.spawnProtect = 9999; I.player.hp = Math.max(1, Math.round(S.localHp)); }
    } catch (e) { }
  }
  function enterMatch(map, mode) {
    if (S.inMatch) return;
    if (!S.room) return;
    if (!MODE_NAMES[mode]) mode = 'tdm';
    if (!I.MAPS || !I.MAPS[map] || !Array.isArray(I.MAPS[map].spawns)) map = 'harbor';
    S.inMatch = true; S.localHp = 100; S.downed = false; S.downedPos = null; S.remotesClear(); S.feed = [];
    try {
      try { V26.hideMVP && V26.hideMVP(); } catch (e) { }
      try { V26.hideAllModals && V26.hideAllModals(); } catch (e) { }
      try { V26.closeModal && V26.closeModal('v26-b2-lan'); } catch (e) { }
      I.setMap(map); G.setMode(mode); I.startMatch(false);
      positionLocalSpawn(map);
      stripLocalAi();
      syncRemotes();
      setTimeout(() => { if (S.inMatch) { stripLocalAi(); syncRemotes(); updateHud(); } }, 40);
      setTimeout(() => { if (S.inMatch) { stripLocalAi(); syncRemotes(); updateHud(); } }, 350);
      toastSafe('联机对局开始 · ' + mapName(map) + ' · ' + (mode === 'ffa' ? '自由混战' : '团队对抗'));
    } catch (e) {
      console.warn('[B2LAN] enter match', e); toastSafe('进入联机对局失败', true); S.inMatch = false;
    }
  }
  function exitMatch() {
    if (!S.inMatch) { hideHud(); return; }
    S.inMatch = false; S.downed = false; S.downedPos = null;
    for (const t of S.respawnTimers.values()) clearTimeout(t); S.respawnTimers.clear();
    S.remotesClear();
    hideHud();
    try { if (I.player) { I.player.debugGod = false; } } catch (e) { }
    try { if (G.state === 'PLAYING' || G.state === 'PAUSED' || G.state === 'RESULT') I.returnLobby(); } catch (e) { }
    try { V26.hideMVP && V26.hideMVP(); } catch (e) { }
    try { if (document.pointerLockElement) document.exitPointerLock(); } catch (e) { }
  }
  function syncRemotes() {
    if (!S.inMatch || !S.room) return;
    const ids = new Set();
    for (const p of S.room.players) {
      if (!p || p.id === S.clientId) continue;
      ids.add(p.id);
      const rec = S.remotes.get(p.id) || ensureRemote(p);
      if (rec) { rec.name = p.name; rec.team = teamOf(p); }
    }
    for (const idv of Array.from(S.remotes.keys())) if (!ids.has(idv)) removeRemote(idv);
  }
  function makeLabelSprite(text, color) {
    try {
      const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64; const c = cv.getContext('2d');
      c.font = 'bold 28px "Microsoft YaHei", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillStyle = 'rgba(4,10,18,.72)'; c.beginPath(); if (c.roundRect) c.roundRect(8, 8, 240, 48, 14); else c.rect(8, 8, 240, 48); c.fill();
      c.fillStyle = color || '#eaf6ff'; c.fillText(String(text || '').slice(0, 10), 128, 34);
      const tx = new T.CanvasTexture(cv); tx.colorSpace = T.SRGBColorSpace || tx.colorSpace;
      const sp = new T.Sprite(new T.SpriteMaterial({ map: tx, transparent: true, depthWrite: false, depthTest: false }));
      sp.scale.set(2.2, .55, 1); sp.position.set(0, 2.52, 0); return sp;
    } catch (e) { return null; }
  }
  function ensureRemote(p) {
    if (!p || p.id === S.clientId) return null;
    if (S.remotes.has(p.id)) return S.remotes.get(p.id);
    if (!G.scene || !R || !R.buildRig || !S.room) return null;
    try {
      const team = teamOf(p);
      const skinOk = R.SKINS && R.SKINS.some(s => s.id === p.skin);
      const rig = R.buildRig({ team, name: p.name || '玩家', variant: (R.hashName(p.name || '') + (team ? 2 : 0)) & 3, danceOnly: false, skinId: skinOk ? p.skin : 'bronze', weaponId: 'm4' });
      const sp = spawnPosFor(S.room.map, p);
      rig.position.set(sp.x, 0, sp.z); rig.rotation.y = Math.PI;
      if (rig.userData && rig.userData.marker) rig.userData.marker.visible = true;
      const label = makeLabelSprite(p.name, team === 0 ? '#a9efff' : '#ffb4b4'); if (label) rig.add(label);
      const rr = rig.userData && rig.userData.v26Rig;
      try { if (rr && rr.actions && rr.actions.idle) rr.actions.idle.play(); } catch (e) { }
      G.scene.add(rig);
      const rec = { id: p.id, name: p.name, team, rig, label, rigInfo: rr, mixer: rr && rr.mixer, x: sp.x, y: 0, z: sp.z, tx: sp.x, ty: 0, tz: sp.z, yaw: 0, tyaw: 0, pose: 'idle', hp: 100, forcedDance: 0, fresh: true };
      S.remotes.set(p.id, rec);
      return rec;
    } catch (e) { console.warn('[B2LAN] remote rig failed', e); return null; }
  }
  function removeRemote(idv) {
    const rec = S.remotes.get(idv); if (!rec) return;
    try { if (G.scene) G.scene.remove(rec.rig); } catch (e) { }
    try { if (rec.label) { const m = rec.label.material; if (m) { if (m.map && m.map.dispose) m.map.dispose(); if (m.dispose) m.dispose(); } } } catch (e) { }
    S.remotes.delete(idv);
  }
  S.remotesClear = function () { for (const idv of Array.from(S.remotes.keys())) removeRemote(idv); S.remotes.clear(); };
  function triggerRemoteDance(idv, ms) { const rec = S.remotes.get(idv); if (rec) rec.forcedDance = performance.now() + (ms || 2500); }

  function applyLocalHit(ev) {
    const hp = Math.max(0, Math.min(100, Math.round(Number(ev.hp))));
    S.localHp = hp;
    const p = I.player; if (p) { p.hp = Math.max(1, hp); p.alive = true; p.debugGod = true; }
    if (hp <= 0) {
      S.downed = true;
      try { S.downedPos = p ? p.position.clone() : null; } catch (e) { S.downedPos = null; }
      toastSafe('你被 ' + (ev.name || '对手') + ' 命中并倒下 · 即将重新部署', true);
    } else {
      toastSafe((ev.name || '对手') + ' 命中你 -' + (ev.dmg || 0) + ' · 剩余 ' + hp + ' HP', true);
    }
    updateHud();
  }
  function respawnLocal(ev) {
    S.localHp = clamp(Number(ev.hp) || 100, 1, 100); S.downed = false; S.downedPos = null;
    const p = I.player;
    if (p) {
      p.alive = true; p.debugGod = true; p.spawnProtect = 9999; p.hp = S.localHp;
      if (ev.spawn && typeof ev.spawn.x === 'number' && typeof ev.spawn.z === 'number') {
        p.position.set(ev.spawn.x, 0, ev.spawn.z);
        S.localSpawn = { x: ev.spawn.x, z: ev.spawn.z, team: teamOf(myPlayer()) };
      }
      try { I.syncCamera && I.syncCamera(.016); } catch (e) { }
    }
    toastSafe('已重新部署 · 返回战场');
    updateHud();
  }
  function damageFor(idv) {
    let d = 28;
    try { const cfg = G.WEAPONS && G.WEAPONS[idv]; if (cfg && cfg.damage) d = Number(cfg.damage) || 28; } catch (e) { }
    if (idv === 'shotgun') d = 38;
    if (idv === 'knife') d = 50;
    return clamp(Math.round(d), 12, 55);
  }
  function onLocalFire(ev) {
    if (!S.inMatch || S.role === null || !S.room) return;
    if (G.state !== 'PLAYING' || S.downed || S.localHp <= 0) return;
    const me = myPlayer(); if (!me) return;
    try {
      const cam = G.camera || I.camera; if (!cam) return;
      const origin = new T.Vector3(), dir = new T.Vector3();
      cam.getWorldPosition(origin); cam.getWorldDirection(dir);
      if (!isFinite(origin.x) || !isFinite(dir.x) || dir.lengthSq() < .5) return;
      dir.normalize();
      let best = null, bestT = Infinity;
      for (const rec of S.remotes.values()) {
        if (!rec || !rec.rig || rec.hp <= 0) continue;
        const tp = playerById(rec.id); if (!tp) continue;
        if (S.room.mode !== 'ffa' && teamOf(me) === teamOf(tp)) continue;
        const samples = [[1.15, .62, 'body'], [1.62, .32, 'head']];
        for (const sm of samples) {
          const pt = new T.Vector3(rec.x, rec.y + sm[0], rec.z);
          const to = pt.clone().sub(origin); const t = to.dot(dir);
          if (t < .25 || t > 95) continue;
          const perp = to.clone().addScaledVector(dir, -t).length();
          if (perp > sm[1]) continue;
          if (t >= bestT) continue;
          let los = true;
          try { if (G.hasLOS) los = G.hasLOS(origin.clone(), pt.clone()); } catch (e) { los = true; }
          if (los) { bestT = t; best = { id: rec.id, part: sm[2], dist: t }; }
        }
      }
      if (!best) return;
      const weapon = (ev && ev.weapon) || 'rifle';
      let dmg = damageFor(weapon);
      if (best.part === 'head') dmg = Math.min(60, Math.round(dmg * 1.45));
      sendCmd({ k: 'hit', target: best.id, dmg, hs: best.part === 'head', weapon: String(weapon).slice(0, 16), dist: +best.dist.toFixed(1) });
    } catch (e) { /* 命中判定失败不影响引擎开火 */ }
  }
  try { G.on('fire', onLocalFire); } catch (e) { console.warn('[B2LAN] fire hook', e); }
  try {
    G.on('matchEnd', () => {
      if (!S.inMatch) return;
      if (S.role === 'host') { hostFinish('engine'); }
      else if (S.role === 'guest') { try { sendCmd({ k: 'toLobby' }); } catch (e) { } exitMatch(); S.pane = 'lobby'; openModal(); renderAll(); }
    });
  } catch (e) { }

  function frameRemotes(dt) {
    if (!S.inMatch) return;
    const d = Math.min(.05, dt || .016);
    const k = 1 - Math.exp(-12 * d);
    for (const rec of S.remotes.values()) {
      try {
        rec.x += (rec.tx - rec.x) * k; rec.y += (rec.ty - rec.y) * k; rec.z += (rec.tz - rec.z) * k;
        let dy = rec.tyaw - rec.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2; rec.yaw += dy * k;
        rec.rig.position.set(rec.x, rec.y, rec.z); rec.rig.rotation.y = rec.yaw + Math.PI;
        let pose = rec.pose || 'idle';
        if (rec.hp <= 0) pose = 'prone'; else if (rec.forcedDance > performance.now()) pose = 'dance';
        try { if (rec.rigInfo && R.playAction && rec.rigInfo.current !== pose) R.playAction(rec.rigInfo, pose, .18); } catch (e) { }
        try { if (rec.mixer) rec.mixer.update(d); } catch (e) { }
      } catch (e) { }
    }
    if (S.downed && S.downedPos && I.player) { try { I.player.position.copy(S.downedPos); I.player.alive = true; I.player.hp = 1; } catch (e) { } }
  }
  V26._lanFrame = frameRemotes;
  let lastFrameTs = 0;
  function rafLoop(ts) {
    const dt = lastFrameTs ? (ts - lastFrameTs) / 1000 : .016; lastFrameTs = ts;
    if (S.inMatch) { try { frameRemotes(dt); } catch (e) { } }
    try { requestAnimationFrame(rafLoop); } catch (e) { }
  }
  try { requestAnimationFrame(rafLoop); } catch (e) { }

  // =====================================================================
  // 5. 跨设备 WebRTC 配对（无任何外部服务，host candidates）
  // =====================================================================
  function b64urlEncode(bytes) {
    let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  }
  function b64urlDecode(str) {
    let s = String(str || '').replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '=';
    const bin = atob(s); const out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out;
  }
  async function packCode(prefix, obj) {
    const bytes = new TextEncoder().encode(JSON.stringify(obj));
    if (typeof CompressionStream !== 'undefined') {
      try {
        const cs = new CompressionStream('deflate-raw'); const w = cs.writable.getWriter(); w.write(bytes); w.close();
        const ab = await new Response(cs.readable).arrayBuffer();
        return prefix + 'z.' + b64urlEncode(new Uint8Array(ab));
      } catch (e) { }
    }
    return prefix + 'p.' + b64urlEncode(bytes);
  }
  async function unpackCode(text, prefix, label) {
    const s = String(text == null ? '' : text).replace(/\s+/g, '');
    if (!s.startsWith(prefix)) throw new Error('不是有效的' + label);
    const rest = s.slice(prefix.length); const dot = rest.indexOf('.');
    if (dot < 0) throw new Error(label + '格式不完整');
    const mode = rest.slice(0, dot), data = rest.slice(dot + 1);
    if (!data) throw new Error(label + '内容为空');
    let bytes;
    try { bytes = b64urlDecode(data); } catch (e) { throw new Error(label + '编码损坏，请重新复制完整内容'); }
    if (mode === 'z') {
      if (typeof DecompressionStream === 'undefined') throw new Error('当前浏览器不支持压缩配对码');
      try {
        const ds = new DecompressionStream('deflate-raw'); const w = ds.writable.getWriter(); w.write(bytes); w.close();
        bytes = new Uint8Array(await new Response(ds.readable).arrayBuffer());
      } catch (e) { throw new Error(label + '解压失败，请重新复制完整内容'); }
    } else if (mode !== 'p') throw new Error('无法识别的' + label + '版本');
    let obj; try { obj = JSON.parse(new TextDecoder().decode(bytes)); } catch (e) { throw new Error(label + '内容损坏'); }
    if (!obj || typeof obj.sdp !== 'string' || obj.sdp.length < 20) throw new Error(label + '缺少会话描述');
    return obj;
  }
  function waitIce(pc, ms) {
    return new Promise(resolve => {
      if (pc.iceGatheringState === 'complete') return resolve('complete');
      let done = false;
      const finish = why => { if (done) return; done = true; clearTimeout(tm); try { pc.removeEventListener('icegatheringstatechange', onChange); } catch (e) { } resolve(why); };
      const onChange = () => { if (pc.iceGatheringState === 'complete') finish('complete'); };
      try { pc.addEventListener('icegatheringstatechange', onChange); } catch (e) { }
      const tm = setTimeout(() => finish(pc.iceGatheringState), ms);
    });
  }
  function pairMsg(text, bad) { S.pair.error = text ? String(text) : ''; S.pair.errorBad = !!bad; renderPair(); }
  function renderPairSoon() { if (S.pane === 'pair') renderPair(); }
  function rtcGuestCleanup() {
    try { if (S.rtcGuestDc) { S.rtcGuestDc.onclose = null; S.rtcGuestDc.close(); } } catch (e) { }
    try { if (S.rtcGuestPc) { S.rtcGuestPc.onconnectionstatechange = null; S.rtcGuestPc.close(); } } catch (e) { }
    S.rtcGuestDc = null; S.rtcGuestPc = null; S.pair.guestDc = null;
  }
  function rtcHostCleanup() {
    try { if (S.rtcHostPending) { S.rtcHostPending.close(); } } catch (e) { }
    for (const pc of S.rtcPeers) { try { if (pc._dc) pc._dc.close(); pc.close(); } catch (e) { } }
    S.rtcHostPending = null; S.rtcPeers = []; S.rtcDcs.clear();
  }
  function rtcReceiveSrv(env) {
    if (!env || env.p !== PS || env.t !== 'srv' || !env.m) return;
    if (env.to && env.to !== S.clientId) return;
    if (env.m.k === 'reject') { S.pair.phase = 'failed'; S.pair.error = String(env.m.why || '无法加入'); S.pair.errorBad = true; renderPairSoon(); return; }
    if (S.role === null) {
      S.role = 'guest'; S.transport = 'rtc'; S.hostId = env.from; S.joining = null; S.chat = []; S.stats = {}; S.feed = [];
    }
    if (env.from !== S.hostId) return;
    S.hostSeen = now();
    if (S.pair) { S.pair.phase = 'connected'; S.pair.error = ''; }
    handleSrv(env.m, { from: env.from, to: env.to });
  }
  function guestAttachDc(dc) {
    S.rtcGuestDc = dc; S.pair.guestDc = dc;
    dc.onopen = function () {
      S.transport = 'rtc'; S.pair.phase = 'dc-open'; S.pair.error = '';
      try {
        const nm = readNameInput();
        dc.send(JSON.stringify({ p: PS, id: nid(), t: 'cmd', room: null, from: S.clientId, to: null, m: { k: 'join', name: nm, skin: mySkin() }, ts: now() }));
      } catch (e) { S.pair.error = '发送入队请求失败，请重新配对'; S.pair.errorBad = true; }
      renderPairSoon();
    };
    dc.onmessage = function (ev) {
      let env; try { env = JSON.parse(ev.data); } catch (e) { return; }
      try { rtcReceiveSrv(env); } catch (e) { console.warn('[B2LAN] rtc srv', e); }
    };
    dc.onclose = function () {
      if (S.role === 'guest' && S.transport === 'rtc' && S.room) { guestHostGone('房主已断开直连'); }
      else if (S.pair.phase === 'dc-open') { S.pair.phase = 'failed'; S.pair.error = '直连已断开，请重新配对'; S.pair.errorBad = true; renderPairSoon(); }
    };
    dc.onerror = function () { };
  }
  function hostAttachDc(pc, dc) {
    pc._dc = dc; S.rtcPeers.push(pc);
    dc.onopen = function () { pc._open = true; if (pc === S.rtcHostPending) { S.pair.phase = 'dc-open'; S.pair.error = ''; renderPairSoon(); } };
    dc.onmessage = function (ev) {
      let env; try { env = JSON.parse(ev.data); } catch (e) { return; }
      if (!env || env.p !== PS || env.t !== 'cmd' || !env.from) return;
      if (!dc._from) { dc._from = env.from; S.rtcDcs.set(env.from, dc); }
      if (S.rtcDcs.get(env.from) !== dc) return;
      try { hostHandleCmd(env.from, env.m, 'rtc'); } catch (e) { console.warn('[B2LAN] rtc cmd', e); }
    };
    dc.onclose = function () {
      if (dc._from) {
        if (S.rtcDcs.get(dc._from) === dc) S.rtcDcs.delete(dc._from);
        if (S.role === 'host' && S.room) hostRemovePlayer(dc._from, 'timeout');
        renderPairSoon();
      } else if (pc === S.rtcHostPending) { S.pair.phase = 'failed'; S.pair.error = '直连已断开，请重新生成邀请码'; S.pair.errorBad = true; renderPairSoon(); }
    };
    dc.onerror = function () { };
    pc.onconnectionstatechange = function () {
      if (pc.connectionState === 'failed') {
        if (pc === S.rtcHostPending && !pc._joined) { S.pair.phase = 'failed'; S.pair.error = '配对失败：连接未建立，请重新生成邀请码'; S.pair.errorBad = true; }
        if (dc._from && S.role === 'host' && S.room) { S.rtcDcs.delete(dc._from); hostRemovePlayer(dc._from, 'timeout'); }
        renderPairSoon();
      } else if (pc.connectionState === 'connected' && pc === S.rtcHostPending && S.pair.phase !== 'joined') { S.pair.phase = 'connected'; renderPairSoon(); }
    };
  }
  async function hostGenerateInvite() {
    if (S.role === 'guest') { pairMsg('请先离开当前房间，再生成邀请码', true); return; }
    if (typeof RTCPeerConnection === 'undefined') { pairMsg('当前浏览器不支持跨设备直连', true); return; }
    readNameInput();
    if (!S.room) { hostCreateRoom(); S.pane = 'pair'; }
    if (!S.room || S.role !== 'host') { pairMsg('无法创建房间', true); return; }
    if (S.room.state !== 'lobby') { pairMsg('对局进行中，无法生成邀请', true); return; }
    S.pairRoleUI = 'host';
    if (S.rtcHostPending && !S.rtcHostPending._joined) { try { S.rtcHostPending.close(); } catch (e) { } const k = S.rtcPeers.indexOf(S.rtcHostPending); if (k >= 0) S.rtcPeers.splice(k, 1); }
    S.rtcHostPending = null;
    S.pair.invite = ''; S.pair.answerOut = ''; S.pair.phase = 'creating'; S.pair.error = ''; S.pair.status = '正在生成邀请码…';
    renderPair();
    try {
      const pc = new RTCPeerConnection({ iceServers: [], iceCandidatePoolSize: 0 });
      S.rtcHostPending = pc;
      const dc = pc.createDataChannel('v26-b2-lan', { ordered: true });
      hostAttachDc(pc, dc);
      const offer = await pc.createOffer(); await pc.setLocalDescription(offer);
      const ice = await waitIce(pc, 4000);
      S.pair.ice = ice;
      const code = await packCode(PREFIX_I, { v: 1, t: 'o', room: S.room.code, sdp: pc.localDescription.sdp });
      S.pair.invite = code; S.pair.phase = 'invite-ready'; S.pair.error = ''; S.pair.status = '';
      renderPair();
      const out = $id('b2lan-invite-out'); if (out) out.value = code;
    } catch (e) {
      S.pair.phase = 'failed'; S.pair.error = '生成邀请失败：' + (e && e.message ? e.message : '未知错误'); S.pair.errorBad = true; renderPair();
    }
  }
  async function hostApplyAnswer() {
    const inp = $id('b2lan-answer-in'); const raw = inp ? inp.value : '';
    const pc = S.rtcHostPending;
    if (!pc) { pairMsg('请先生成邀请码', true); return; }
    if (pc._joined) { pairMsg('当前邀请已完成配对，如需邀请新设备请重新生成邀请码', true); return; }
    if (!raw || !raw.trim()) { pairMsg('请粘贴对方发回的回执码', true); return; }
    S.pair.phase = 'connecting'; S.pair.error = ''; S.pair.errorBad = false; S.pair.status = '正在校验回执码…'; renderPair();
    try {
      const obj = await unpackCode(raw, PREFIX_A, '回执码');
      if (obj.t !== 'a') throw new Error('回执码类型不正确');
      await pc.setRemoteDescription({ type: 'answer', sdp: obj.sdp });
      S.pair.status = '回执已接受，正在打通直连…';
      renderPair();
    } catch (e) {
      S.pair.phase = 'failed'; S.pair.error = '回执码无效或与当前邀请不匹配：' + (e && e.message ? e.message : '解析失败'); S.pair.errorBad = true; renderPair();
    }
  }
  async function guestGenerateAnswer() {
    if (S.role) { pairMsg('你已在房间中，无需重复配对', true); return; }
    if (typeof RTCPeerConnection === 'undefined') { pairMsg('当前浏览器不支持跨设备直连', true); return; }
    readNameInput();
    const inp = $id('b2lan-invite-in'); const raw = inp ? inp.value : '';
    if (!raw || !raw.trim()) { pairMsg('请先粘贴房主发来的邀请码', true); return; }
    S.pairRoleUI = 'guest';
    S.pair.phase = 'creating'; S.pair.error = ''; S.pair.errorBad = false; S.pair.answerOut = ''; S.pair.status = '正在校验邀请码…'; renderPair();
    let pc = null;
    try {
      const obj = await unpackCode(raw, PREFIX_I, '邀请码');
      if (obj.t !== 'o') throw new Error('邀请码类型不正确');
      rtcGuestCleanup();
      pc = new RTCPeerConnection({ iceServers: [], iceCandidatePoolSize: 0 });
      S.rtcGuestPc = pc;
      pc.ondatachannel = e => { guestAttachDc(e.channel); };
      await pc.setRemoteDescription({ type: 'offer', sdp: obj.sdp });
      const answer = await pc.createAnswer(); await pc.setLocalDescription(answer);
      const ice = await waitIce(pc, 4000);
      S.pair.ice = ice;
      const code = await packCode(PREFIX_A, { v: 1, t: 'a', sdp: pc.localDescription.sdp });
      S.pair.answerOut = code; S.pair.phase = 'answer-ready'; S.pair.error = ''; S.pair.status = '';
      renderPair();
      const out = $id('b2lan-answer-out'); if (out) out.value = code;
      pc.onconnectionstatechange = function () {
        if (pc.connectionState === 'failed' && !S.room) { S.pair.phase = 'failed'; S.pair.error = '直连失败：请确认两台设备在同一 Wi-Fi 后重新配对'; S.pair.errorBad = true; renderPairSoon(); }
      };
    } catch (e) {
      S.pair.phase = 'failed'; S.pair.error = '邀请码无效：' + (e && e.message ? e.message : '解析失败'); S.pair.errorBad = true; renderPair();
    }
  }
  async function copyOut(text, el) {
    if (!text) return false;
    try { if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(text); return true; } } catch (e) { }
    try { if (el) { el.focus(); el.select(); el.setSelectionRange(0, text.length); } return document.execCommand('copy'); } catch (e) { return false; }
  }

  // =====================================================================
  // 6. UI 构建与渲染
  // =====================================================================
  function buildUI() {
    if (S.built || $id('v26-b2-lan')) { S.built = true; return; }
    const el = document.createElement('div');
    el.id = 'v26-b2-lan'; el.className = 'v26-modal b2lan-modal v26-hidden';
    el.innerHTML = [
      '<div class="b2lan-sheet" role="dialog" aria-modal="true" aria-label="局域网联机">',
      '  <header class="b2lan-head">',
      '    <div class="b2lan-brand"><span class="b2lan-orb"><i></i></span><div><div class="b2lan-kicker">LOCAL LINK · ZERO CONFIG</div><h2>局域网联机 <span class="b2lan-beta">2.4 BETA 2</span></h2><p>同一浏览器多标签即开即连 · 跨设备交换配对码直连</p></div></div>',
      '    <button type="button" class="b2lan-x" data-b2lan-close aria-label="关闭">×</button>',
      '  </header>',
      '  <div class="b2lan-body">',
      '    <div id="b2lan-home" class="b2lan-pane">',
      '      <div class="b2lan-home-grid">',
      '        <section class="b2lan-card b2lan-main">',
      '          <div class="b2lan-card-head"><h3>同浏览器 · 多标签联机</h3><span class="b2lan-live"><i></i>实时发现</span></div>',
      '          <div class="b2lan-idrow"><label for="b2lan-name">你的代号</label><input id="b2lan-name" maxlength="12" autocomplete="off" spellcheck="false" placeholder="输入昵称"><button id="b2lan-create" class="b2lan-btn primary" type="button">＋ 创建房间</button></div>',
      '          <div class="b2lan-subhead"><span>附近房间</span><em id="b2lan-room-count">0 个房间</em></div>',
      '          <div id="b2lan-rooms" class="b2lan-rooms"></div>',
      '          <div class="b2lan-joincode"><label for="b2lan-code">知道房间码？</label><input id="b2lan-code" maxlength="4" autocomplete="off" spellcheck="false" placeholder="4 位码"><button id="b2lan-join-code" class="b2lan-btn" type="button">输入房间码加入</button></div>',
      '          <div id="b2lan-home-msg" class="b2lan-msg" role="status"></div>',
      '        </section>',
      '        <section class="b2lan-card b2lan-pairteaser">',
      '          <div class="b2lan-card-head"><h3>跨设备直连</h3><span class="b2lan-tag">WebRTC</span></div>',
      '          <div class="b2lan-radar"><span class="r1"></span><span class="r2"></span><span class="r3"></span><b>⇄</b></div>',
      '          <p>两台设备连同一个 Wi-Fi：房主生成<strong>邀请码</strong>，客人回传<strong>回执码</strong>，一次复制粘贴即可面对面开战。</p>',
      '          <ol class="b2lan-mini-steps"><li>房主点「生成邀请码」</li><li>客人粘贴邀请码并生成回执码</li><li>房主粘贴回执码，直连建立</li></ol>',
      '          <button id="b2lan-open-pair" class="b2lan-btn cyan wide" type="button">打开跨设备配对 →</button>',
      '        </section>',
      '      </div>',
      '    </div>',
      '    <div id="b2lan-lobby" class="b2lan-pane v26-hidden">',
      '      <div class="b2lan-lobby-top">',
      '        <div class="b2lan-roomcode"><span>房间码</span><strong id="b2lan-lobby-code">----</strong><button id="b2lan-copy-code" class="b2lan-btn small" type="button">复制</button></div>',
      '        <div class="b2lan-lobby-meta"><span id="b2lan-lobby-role" class="b2lan-badge gold">房主</span><span id="b2lan-lobby-transport" class="b2lan-badge">本机直连</span><span id="b2lan-lobby-state" class="b2lan-badge live">大厅</span><button id="b2lan-open-pair-lobby" class="b2lan-btn small ghost" type="button">⇄ 跨设备配对</button></div>',
      '      </div>',
      '      <div class="b2lan-lobby-grid">',
      '        <section class="b2lan-card b2lan-playerscard"><div class="b2lan-card-head"><h3>作战小队</h3><em id="b2lan-lobby-count">1 / 8</em></div><div id="b2lan-players" class="b2lan-players"></div><div id="b2lan-lobby-hint" class="b2lan-msg"></div></section>',
      '        <section class="b2lan-card b2lan-settingscard"><div class="b2lan-card-head"><h3>对局设置</h3><em id="b2lan-settings-ro">房主可调整</em></div><div class="b2lan-formrow"><label for="b2lan-map">地图</label><select id="b2lan-map"></select></div><div class="b2lan-formrow"><label for="b2lan-mode">模式</label><select id="b2lan-mode"><option value="tdm">团队对抗 · TDM</option><option value="ffa">自由混战 · FFA</option></select></div><div id="b2lan-teams" class="b2lan-teams"></div></section>',
      '        <section class="b2lan-card b2lan-chatcard"><div class="b2lan-card-head"><h3>小队频道</h3><em>最多 60 条</em></div><div id="b2lan-chatlog" class="b2lan-chatlog" aria-live="polite"></div><div class="b2lan-chatbar"><input id="b2lan-chat-input" maxlength="200" autocomplete="off" placeholder="说点什么…（回车发送）"><button id="b2lan-send" class="b2lan-btn small cyan" type="button">发送</button></div><div class="b2lan-emotes"><button type="button" data-b2lan-emote="wave">👋 挥手</button><button type="button" data-b2lan-emote="dance">💃 跳舞</button><button type="button" data-b2lan-emote="cheer">👍 点赞</button></div></section>',
      '      </div>',
      '      <div class="b2lan-foot"><button id="b2lan-leave" type="button" class="b2lan-btn danger">离开房间</button><div class="b2lan-spacer"></div><button id="b2lan-ready" type="button" class="b2lan-btn">准备</button><button id="b2lan-start" type="button" class="b2lan-btn primary">开始对局</button></div>',
      '    </div>',
      '    <div id="b2lan-pair" class="b2lan-pane v26-hidden">',
      '      <div class="b2lan-pair-head"><button id="b2lan-pair-back" class="b2lan-btn small ghost" type="button">← 返回</button><div class="b2lan-pair-title">跨设备配对 <span class="b2lan-tag">WebRTC 直连</span></div><div class="b2lan-roletabs" role="tablist"><button type="button" data-b2lan-prole="host" class="on">我是房主 · 生成邀请</button><button type="button" data-b2lan-prole="guest">我是客人 · 粘贴邀请</button></div></div>',
      '      <div id="b2lan-pair-host" class="b2lan-pairstep">',
      '        <div class="b2lan-step"><div class="b2lan-stepnum">1</div><div class="b2lan-stepbody"><div class="b2lan-steptitle">生成邀请码 <span id="b2lan-host-room" class="b2lan-rmtag"></span></div><p>点一下就会开好房间。把下面这串邀请码整段发给对方（微信 / 隔空投送都行）。</p><button id="b2lan-invite-btn" type="button" class="b2lan-btn cyan">生成邀请码</button><textarea id="b2lan-invite-out" class="b2lan-codeout" readonly placeholder="邀请码会出现在这里" spellcheck="false"></textarea><div class="b2lan-btnrow"><button id="b2lan-invite-copy" type="button" class="b2lan-btn small">复制邀请码</button><span id="b2lan-invite-state" class="b2lan-mini">等待生成</span></div></div></div>',
      '        <div class="b2lan-step"><div class="b2lan-stepnum">2</div><div class="b2lan-stepbody"><div class="b2lan-steptitle">粘贴对方发回的回执码</div><textarea id="b2lan-answer-in" class="b2lan-codein" placeholder="在这里粘贴回执码（整段）" spellcheck="false"></textarea><div class="b2lan-btnrow"><button id="b2lan-answer-apply" type="button" class="b2lan-btn cyan small">完成直连</button><span id="b2lan-answer-state" class="b2lan-mini">尚未收到回执</span></div></div></div>',
      '      </div>',
      '      <div id="b2lan-pair-guest" class="b2lan-pairstep v26-hidden">',
      '        <div class="b2lan-step"><div class="b2lan-stepnum">1</div><div class="b2lan-stepbody"><div class="b2lan-steptitle">粘贴房主发来的邀请码</div><textarea id="b2lan-invite-in" class="b2lan-codein" placeholder="在这里粘贴邀请码（整段）" spellcheck="false"></textarea><div class="b2lan-btnrow"><button id="b2lan-guest-answer-btn" type="button" class="b2lan-btn cyan small">生成回执码</button><span id="b2lan-guest-answer-state" class="b2lan-mini">尚未生成</span></div></div></div>',
      '        <div class="b2lan-step"><div class="b2lan-stepnum">2</div><div class="b2lan-stepbody"><div class="b2lan-steptitle">把回执码发回房主</div><textarea id="b2lan-answer-out" class="b2lan-codeout" readonly placeholder="回执码会出现在这里" spellcheck="false"></textarea><div class="b2lan-btnrow"><button id="b2lan-answer-copy" type="button" class="b2lan-btn small">复制回执码</button><span id="b2lan-guest-wait-state" class="b2lan-mini">等待生成</span></div></div></div>',
      '      </div>',
      '      <div id="b2lan-pair-msg" class="b2lan-msg" role="status"></div>',
      '    </div>',
      '  </div>',
      '</div>'
    ].join('\n');
    document.body.appendChild(el);
    const hud = document.createElement('div');
    hud.id = 'b2lan-hud'; hud.className = 'v26-hidden';
    hud.innerHTML = [
      '<div class="b2lan-hud-top"><span class="b2lan-hud-live"><i></i>LAN</span><b id="b2lan-hud-code">----</b><span id="b2lan-hud-map"></span><span id="b2lan-hud-hp">HP 100</span></div>',
      '<div id="b2lan-hud-score" class="b2lan-hud-score"></div>',
      '<div class="b2lan-hud-btns"><button type="button" data-b2lan-hud="wave">👋 挥手</button><button type="button" data-b2lan-hud="dance">💃 跳舞</button><button type="button" id="b2lan-hud-finish">返回大厅</button></div>',
      '<div id="b2lan-hud-feed" class="b2lan-hud-feed"></div>'
    ].join('');
    document.body.appendChild(hud);
    const down = document.createElement('div'); down.id = 'b2lan-downed'; down.className = 'v26-hidden';
    down.innerHTML = '<b>你已倒下</b><span>正在重新部署…</span>';
    document.body.appendChild(down);

    // map options
    const mapSel = $id('b2lan-map'); if (mapSel) mapSel.innerHTML = availableMaps().map(m => '<option value="' + esc(m.id) + '">' + esc(m.name) + '</option>').join('');
    const nameInp = $id('b2lan-name'); if (nameInp) nameInp.value = S.name;
    bindUI(el);
    S.built = true;
  }
  function homeMsg(text, bad) { const el = $id('b2lan-home-msg'); if (!el) return; el.textContent = text || ''; el.className = 'b2lan-msg' + (text ? ' show' : '') + (bad ? ' bad' : ''); }
  function bindUI(el) {
    el.addEventListener('pointerdown', e => { if (e.target === el) { try { V26.closeModal('v26-b2-lan'); } catch (err) { } } });
    el.addEventListener('click', e => {
      const t = e.target; if (!t || !t.closest) return;
      try {
        if (t.closest('[data-b2lan-close]')) { V26.closeModal('v26-b2-lan'); return; }
        if (t.closest('#b2lan-create')) { readNameInput(); if (S.role) { S.pane = S.role === 'host' ? 'lobby' : (S.room ? 'lobby' : 'home'); } else { S.pane = 'lobby'; hostCreateRoom(); } homeMsg(''); renderAll(); toastSafe('房间已创建 · 房间码 ' + (S.room ? S.room.code : '')); return; }
        const jb = t.closest('[data-b2lan-join]'); if (jb) { joinByCode(jb.getAttribute('data-b2lan-join')); return; }
        if (t.closest('#b2lan-join-code')) { const inp = $id('b2lan-code'); const code = String(inp ? inp.value : '').trim().toUpperCase(); if (!/^[A-Z0-9]{4}$/.test(code)) { homeMsg('请输入 4 位房间码', true); return; } joinByCode(code); return; }
        if (t.closest('#b2lan-open-pair')) { S.pane = 'pair'; homeMsg(''); renderAll(); return; }
        if (t.closest('#b2lan-open-pair-lobby')) { S.pane = 'pair'; renderAll(); return; }
        if (t.closest('#b2lan-pair-back')) { S.pane = S.room ? 'lobby' : 'home'; if (S.pane === 'home') discoverNow(); renderAll(); return; }
        const rt = t.closest('[data-b2lan-prole]'); if (rt) { S.pairRoleUI = rt.getAttribute('data-b2lan-prole') === 'guest' ? 'guest' : 'host'; S.pair.error = ''; renderPair(); return; }
        if (t.closest('#b2lan-invite-btn')) { hostGenerateInvite(); return; }
        if (t.closest('#b2lan-invite-copy')) { copyOut(S.pair.invite, $id('b2lan-invite-out')).then(ok => { if (ok) toastSafe('邀请码已复制'); else toastSafe('复制失败，请长按文本框全选复制', true); }); return; }
        if (t.closest('#b2lan-answer-apply')) { hostApplyAnswer(); return; }
        if (t.closest('#b2lan-guest-answer-btn')) { guestGenerateAnswer(); return; }
        if (t.closest('#b2lan-answer-copy')) { copyOut(S.pair.answerOut, $id('b2lan-answer-out')).then(ok => { if (ok) toastSafe('回执码已复制'); else toastSafe('复制失败，请长按文本框全选复制', true); }); return; }
        if (t.closest('#b2lan-copy-code')) { if (S.room) copyOut(S.room.code, null).then(ok => toastSafe(ok ? '房间码已复制' : '房间码：' + S.room.code)); return; }
        if (t.closest('#b2lan-ready')) { const me = myPlayer(); if (S.role === 'guest' && me) sendCmd({ k: 'ready', value: !me.ready }); return; }
        if (t.closest('#b2lan-start')) { if (S.role === 'host') hostStart(); return; }
        if (t.closest('#b2lan-leave')) { leaveRoom(); return; }
        const kb = t.closest('[data-b2lan-kick]'); if (kb && S.role === 'host') { sendCmd({ k: 'kick', target: kb.getAttribute('data-b2lan-kick') }); return; }
        if (t.closest('#b2lan-send')) { sendChatInput(); return; }
        const em = t.closest('[data-b2lan-emote]'); if (em && S.room) { sendCmd({ k: 'emote', id: em.getAttribute('data-b2lan-emote') }); return; }
      } catch (err) { console.warn('[B2LAN] ui click', err); }
    });
    el.addEventListener('keydown', e => {
      if (e.code === 'Enter' || e.key === 'Enter') {
        if (e.target && e.target.id === 'b2lan-chat-input') { e.preventDefault(); sendChatInput(); }
        else if (e.target && e.target.id === 'b2lan-code') { e.preventDefault(); const b = $id('b2lan-join-code'); if (b) b.click(); }
      }
    });
    el.addEventListener('change', e => {
      try {
        if (!S.room || S.role !== 'host') return;
        if (e.target && e.target.id === 'b2lan-map') sendCmd({ k: 'setMap', map: e.target.value });
        if (e.target && e.target.id === 'b2lan-mode') sendCmd({ k: 'setMode', mode: e.target.value });
      } catch (err) { }
    });
    const inp = $id('b2lan-name'); if (inp) inp.addEventListener('input', () => { const v = cleanName(inp.value); if (v) { S.name = v; saveName(); } });
    const code = $id('b2lan-code'); if (code) code.addEventListener('input', () => { code.value = code.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4); });
    const hud = $id('b2lan-hud');
    if (hud) hud.addEventListener('click', e => {
      const t = e.target; if (!t || !t.closest) return;
      try {
        const em = t.closest('[data-b2lan-hud]'); if (em && S.room) { sendCmd({ k: 'emote', id: em.getAttribute('data-b2lan-hud') }); return; }
        if (t.closest('#b2lan-hud-finish')) { if (S.role === 'host') hostFinish('host'); else if (S.role === 'guest') sendCmd({ k: 'toLobby' }); }
      } catch (err) { }
    });
  }
  function joinByCode(code) {
    code = String(code || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{4}$/.test(code)) { homeMsg('请输入 4 位房间码', true); return; }
    if (S.role) return;
    readNameInput();
    S.joining = { code, ts: now() };
    homeMsg('正在加入房间 ' + code + '…', false);
    bcPost({ p: PS, id: nid(), t: 'cmd', room: code, from: S.clientId, to: null, m: { k: 'join', name: S.name, skin: mySkin() }, ts: now() });
  }
  function renderPanes() {
    const home = $id('b2lan-home'), lobby = $id('b2lan-lobby'), pair = $id('b2lan-pair');
    if (!home || !lobby || !pair) return;
    home.classList.toggle('v26-hidden', S.pane !== 'home');
    lobby.classList.toggle('v26-hidden', S.pane !== 'lobby');
    pair.classList.toggle('v26-hidden', S.pane !== 'pair');
    if (S.pane === 'home') { renderRooms(); const inp = $id('b2lan-name'); if (inp && document.activeElement !== inp && !cleanName(inp.value)) inp.value = S.name; }
    else if (S.pane === 'lobby') renderLobby();
    else renderPair();
  }
  function renderAll() {
    if (!S.built) return;
    if (S.inMatch) { updateHud(); return; }
    renderPanes();
  }
  function renderRooms() {
    const box = $id('b2lan-rooms'), cnt = $id('b2lan-room-count'); if (!box) return;
    const t = now();
    for (const [k, v] of Array.from(S.discovered.entries())) if (t - v.seen > 2800) S.discovered.delete(k);
    const list = Array.from(S.discovered.values()).filter(r => r.hostId !== S.clientId).sort((a, b) => (a.seen > b.seen ? 1 : -1));
    if (cnt) cnt.textContent = list.length ? list.length + ' 个房间在线' : '实时监听中';
    if (!list.length) {
      box.innerHTML = '<div class="b2lan-empty"><span class="b2lan-empty-ico">◎</span><b>还没有发现房间</b><p>点「创建房间」开一局；想加入就在另一个标签页打开本页面。</p></div>';
      return;
    }
    box.innerHTML = list.map(r => {
      const st = r.state === 'playing' ? '对战中' : r.count >= r.capacity ? '已满' : '等待加入';
      const dis = r.state !== 'lobby' || r.count >= r.capacity;
      return '<div class="b2lan-roomrow" data-code="' + esc(r.code) + '"><span class="b2lan-roomcode-chip">' + esc(r.code) + '</span><div class="b2lan-room-info"><b>' + esc(r.title || (r.hostName + '的房间')) + '</b><span>' + esc(r.hostName) + ' · ' + esc(mapName(r.map)) + ' · ' + esc(MODE_NAMES[r.mode] || r.mode) + '</span></div><span class="b2lan-room-n">' + r.count + '/' + r.capacity + '</span><span class="b2lan-room-st' + (dis ? ' busy' : '') + '">' + st + '</span><button type="button" class="b2lan-btn small ' + (dis ? '' : 'cyan') + '" data-b2lan-join="' + esc(r.code) + '"' + (dis || S.joining ? ' disabled' : '') + '>' + (S.joining && S.joining.code === r.code ? '加入中…' : '加入') + '</button></div>';
    }).join('');
  }
  function renderLobby() {
    const r = S.room; if (!r) return;
    const set = (idv, txt) => { const el = $id(idv); if (el && el.textContent !== txt) el.textContent = txt; };
    set('b2lan-lobby-code', r.code); set('b2lan-lobby-count', r.players.length + ' / ' + r.capacity);
    const isHost = S.role === 'host';
    const roleEl = $id('b2lan-lobby-role'); if (roleEl) { roleEl.textContent = isHost ? '房主' : '队员'; roleEl.className = 'b2lan-badge ' + (isHost ? 'gold' : ''); }
    const trEl = $id('b2lan-lobby-transport'); if (trEl) trEl.textContent = S.transport === 'rtc' ? '跨设备直连' : '本机直连';
    const stEl = $id('b2lan-lobby-state'); if (stEl) { const playing = r.state === 'playing'; stEl.textContent = playing ? '对战中' : '大厅'; stEl.className = 'b2lan-badge ' + (playing ? 'live' : ''); }
    // players
    const me = myPlayer();
    const box = $id('b2lan-players');
    if (box) {
      box.innerHTML = r.players.map(p => {
        const team = teamOf(p);
        const teamTxt = r.mode === 'ffa' ? '自由' : (team === 0 ? '蓝队' : '红队');
        const ready = p.isHost ? '<span class="b2lan-ready host">房主</span>' : p.ready ? '<span class="b2lan-ready on">已准备</span>' : '<span class="b2lan-ready">未准备</span>';
        return '<div class="b2lan-prow' + (p.id === S.clientId ? ' self' : '') + '" data-pid="' + esc(p.id) + '"><span class="b2lan-tdot t' + team + '"></span><div class="b2lan-pname"><b>' + esc(p.name) + '</b>' + (p.id === S.clientId ? '<i>你</i>' : '') + (p.rtc ? '<i class="rtc">跨设备</i>' : '') + '</div><span class="b2lan-pteam t' + team + '">' + teamTxt + '</span>' + ready + (isHost && !p.isHost && r.state === 'lobby' ? '<button type="button" class="b2lan-kick" data-b2lan-kick="' + esc(p.id) + '" title="移出房间">移出</button>' : '') + '</div>';
      }).join('');
    }
    // settings
    const mapSel = $id('b2lan-map'), modeSel = $id('b2lan-mode'), ro = $id('b2lan-settings-ro');
    const editable = isHost && r.state === 'lobby';
    if (mapSel) { if (mapSel.value !== r.map) mapSel.value = r.map; mapSel.disabled = !editable; if (!mapSel.querySelector('option[value="' + r.map + '"]') && I.MAPS && I.MAPS[r.map]) { const o = document.createElement('option'); o.value = r.map; o.textContent = mapName(r.map); mapSel.appendChild(o); mapSel.value = r.map; } }
    if (modeSel) { if (modeSel.value !== r.mode) modeSel.value = r.mode; modeSel.disabled = !editable; }
    if (ro) ro.textContent = editable ? '房主可调整' : '由房主设置';
    const teams = $id('b2lan-teams');
    if (teams) {
      if (r.mode === 'ffa') teams.innerHTML = '<div class="b2lan-teamsum ffa"><b>自由混战</b><span>各自为战，见到其他人即可开火（含队友标识）。</span></div>';
      else {
        const t0 = r.players.filter(p => teamOf(p) === 0).map(p => esc(p.name)).join('、') || '—';
        const t1 = r.players.filter(p => teamOf(p) === 1).map(p => esc(p.name)).join('、') || '—';
        teams.innerHTML = '<div class="b2lan-teamsum"><b class="t0">蓝队</b><span>' + t0 + '</span></div><div class="b2lan-teamsum"><b class="t1">红队</b><span>' + t1 + '</span></div>';
      }
    }
    // chat
    renderChat();
    // footer
    const readyBtn = $id('b2lan-ready'), startBtn = $id('b2lan-start'), leaveBtn = $id('b2lan-leave'), hint = $id('b2lan-lobby-hint');
    if (readyBtn) { readyBtn.classList.toggle('v26-hidden', isHost); readyBtn.classList.toggle('on', !!(me && me.ready)); readyBtn.textContent = me && me.ready ? '取消准备' : '准备'; readyBtn.disabled = r.state !== 'lobby'; }
    if (startBtn) {
      startBtn.classList.toggle('v26-hidden', !isHost);
      const pending = r.players.filter(p => !p.isHost && !p.ready).length;
      const can = r.state === 'lobby' && r.players.length >= 2 && pending === 0;
      startBtn.disabled = !can; startBtn.textContent = r.players.length < 2 ? '等待玩家加入' : pending > 0 ? '等待 ' + pending + ' 人准备' : '开始对局';
    }
    if (leaveBtn) leaveBtn.textContent = isHost ? '关闭房间' : '离开房间';
    if (hint) {
      let msg = '', bad = false;
      if (r.state !== 'lobby') { msg = '对局进行中…'; }
      else if (isHost) { const pending = r.players.filter(p => !p.isHost && !p.ready).length; msg = r.players.length < 2 ? '把房间码 ' + r.code + ' 告诉朋友，或打开「跨设备配对」邀请另一台设备。' : pending > 0 ? '还有 ' + pending + ' 名玩家未准备。' : '全员就绪，点击「开始对局」。'; }
      else { msg = me && me.ready ? '已准备，等待房主开始对局。' : '点击「准备」告诉房主你已就绪。'; }
      hint.textContent = msg; hint.className = 'b2lan-msg show' + (bad ? ' bad' : '');
    }
  }
  function renderChat() {
    const log = $id('b2lan-chatlog'); if (!log) return;
    const stick = log.scrollHeight - log.scrollTop - log.clientHeight < 40;
    if (!S.chat.length) log.innerHTML = '<div class="b2lan-chatempty">还没有人说话。打个招呼，或发个表情暖场。</div>';
    else log.innerHTML = S.chat.map(m => {
      if (m.sys) return '<div class="b2lan-chatline sys">' + esc(m.text) + '</div>';
      return '<div class="b2lan-chatline' + (m.self ? ' self' : '') + (m.emote ? ' emote' : '') + '"><b>' + esc(m.name || '玩家') + '</b><span>' + esc(m.text || '') + '</span></div>';
    }).join('');
    if (stick) log.scrollTop = log.scrollHeight;
  }
  function sendChatInput() {
    const inp = $id('b2lan-chat-input'); if (!inp) return;
    const text = inp.value.trim().slice(0, 200);
    if (!text || !S.room) return;
    inp.value = '';
    sendCmd({ k: 'chat', text });
  }
  function renderPair() {
    if (!S.built) return;
    const p = S.pair;
    const hostPane = $id('b2lan-pair-host'), guestPane = $id('b2lan-pair-guest');
    if (hostPane) hostPane.classList.toggle('v26-hidden', S.pairRoleUI !== 'host');
    if (guestPane) guestPane.classList.toggle('v26-hidden', S.pairRoleUI !== 'guest');
    document.querySelectorAll('#b2lan-pair [data-b2lan-prole]').forEach(b => b.classList.toggle('on', b.getAttribute('data-b2lan-prole') === S.pairRoleUI));
    const set = (idv, txt) => { const el = $id(idv); if (el && el.textContent !== txt) el.textContent = txt; };
    const inviteOut = $id('b2lan-invite-out'); if (inviteOut && inviteOut.value !== p.invite) inviteOut.value = p.invite;
    const ansOut = $id('b2lan-answer-out'); if (ansOut && ansOut.value !== p.answerOut) ansOut.value = p.answerOut;
    const hostRoom = $id('b2lan-host-room'); if (hostRoom) hostRoom.textContent = S.room && S.role === 'host' ? S.room.code : '';
    const invBtn = $id('b2lan-invite-btn'); if (invBtn) { invBtn.disabled = p.phase === 'creating'; invBtn.textContent = p.phase === 'creating' ? '正在生成…' : (p.invite ? '重新生成邀请码' : '生成邀请码'); }
    let hs = '等待生成';
    if (S.role === 'host' && S.room) {
      const rc = S.room.players.filter(x => x.rtc);
      if (p.phase === 'creating') hs = '正在收集直连信息…';
      else if (p.phase === 'invite-ready') hs = '邀请码已生成 · 等待对方回执';
      else if (p.phase === 'connecting') hs = '正在打通直连…';
      else if (p.phase === 'dc-open' || p.phase === 'connected') hs = rc.length ? '已直连：' + rc.map(x => x.name).join('、') : '通道已建立 · 等待对方入队';
      else if (p.phase === 'joined' || rc.length) hs = '已直连：' + rc.map(x => x.name).join('、');
      else if (p.phase === 'failed') hs = '配对未完成';
      else if (p.invite) hs = '邀请码已生成 · 等待对方回执';
    }
    set('b2lan-invite-state', hs);
    let as = '尚未收到回执';
    if (p.phase === 'connecting') as = '回执已收到 · 正在建立直连…';
    else if (p.phase === 'dc-open' || p.phase === 'connected' || p.phase === 'joined') as = '直连成功';
    else if (p.phase === 'failed' && p.invite) as = '配对未完成';
    set('b2lan-answer-state', as);
    // guest statuses
    let g1 = '尚未生成', g2 = '等待生成';
    if (p.phase === 'creating' && S.pairRoleUI === 'guest') { g1 = '正在生成回执…'; g2 = '正在生成回执…'; }
    else if (p.phase === 'answer-ready') { g1 = '回执码已生成'; g2 = '把回执码发回房主，等待连接…'; }
    else if (p.phase === 'dc-open' || p.phase === 'connected' || p.phase === 'joined') { g1 = '直连已建立'; g2 = '已连接，正在进入房间…'; }
    else if (p.phase === 'failed') { g1 = '配对未完成'; g2 = '请检查后重试'; }
    set('b2lan-guest-answer-state', g1); set('b2lan-guest-wait-state', g2);
    const ga = $id('b2lan-guest-answer-btn'); if (ga) { ga.disabled = p.phase === 'creating'; ga.textContent = p.phase === 'creating' ? '正在生成…' : (p.answerOut ? '重新生成回执码' : '生成回执码'); }
    const msgEl = $id('b2lan-pair-msg'); if (msgEl) { msgEl.textContent = p.error || ''; msgEl.className = 'b2lan-msg' + (p.error ? ' show' : '') + (p.errorBad ? ' bad' : ''); }
  }
  function updateHud() {
    const hud = $id('b2lan-hud'), down = $id('b2lan-downed');
    if (!hud) return;
    const show = !!S.inMatch;
    if (show === hud.classList.contains('v26-hidden')) hud.classList.toggle('v26-hidden', !show);
    if (down) { const sd = show && S.downed; if (sd === down.classList.contains('v26-hidden')) down.classList.toggle('v26-hidden', !sd); }
    if (!show || !S.room) return;
    const r = S.room;
    const set = (idv, txt) => { const el = $id(idv); if (el && el.textContent !== txt) el.textContent = txt; };
    set('b2lan-hud-code', r.code); set('b2lan-hud-map', mapName(r.map) + ' · ' + (r.mode === 'ffa' ? '自由混战' : '团队对抗'));
    const hp = Math.max(0, Math.round(S.localHp));
    const hpEl = $id('b2lan-hud-hp'); if (hpEl) { const txt = S.downed ? '已倒下' : 'HP ' + hp; if (hpEl.textContent !== txt) hpEl.textContent = txt; hpEl.classList.toggle('low', hp <= 30); }
    const sc = $id('b2lan-hud-score');
    if (sc) {
      const me = S.stats[S.clientId] || { kills: 0, deaths: 0 };
      let txt;
      if (r.mode === 'ffa') {
        let top = null, topK = -1; for (const p of r.players) { const k = (S.stats[p.id] && S.stats[p.id].kills) || 0; if (k > topK) { topK = k; top = p; } }
        txt = '你 ' + me.kills + ' 杀 · ' + me.deaths + ' 亡' + (top ? ' ｜ 榜首 ' + top.name + ' ' + topK + ' 杀' : '');
      } else {
        let t0 = 0, t1 = 0, k0 = 0, k1 = 0; for (const p of r.players) { const k = (S.stats[p.id] && S.stats[p.id].kills) || 0; if (teamOf(p) === 0) { t0 += k; k0++; } else { t1 += k; k1++; } }
        txt = '蓝队 ' + t0 + '  ：  ' + t1 + ' 红队 ｜ 你 ' + me.kills + ' 杀 ' + me.deaths + ' 亡';
      }
      if (sc.textContent !== txt) sc.textContent = txt;
    }
    const fb = $id('b2lan-hud-finish'); if (fb) { const txt = S.role === 'host' ? '结束对局' : '返回大厅'; if (fb.textContent !== txt) fb.textContent = txt; }
    const feed = $id('b2lan-hud-feed');
    if (feed) {
      const t = now(); const list = S.feed.filter(x => t - x.ts < 6500).slice(-3);
      const html = list.map(x => '<div>' + esc(x.text) + '</div>').join('');
      if (feed.__h !== html) { feed.innerHTML = html; feed.__h = html; }
    }
  }
  function hideHud() { const hud = $id('b2lan-hud'); if (hud) hud.classList.add('v26-hidden'); const d = $id('b2lan-downed'); if (d) d.classList.add('v26-hidden'); }

  // =====================================================================
  // 7. 主循环（tick）+ 生命周期
  // =====================================================================
  function pruneGuests() {
    if (S.role !== 'host' || !S.room) return;
    const t = now();
    for (const p of Array.from(S.room.players)) {
      if (p.isHost) continue;
      if (t - (S.lastSeen[p.id] || 0) > 10000) hostRemovePlayer(p.id, 'timeout');
    }
  }
  function tick() {
    if (!S.booted) return;
    S.tick++;
    try {
      if (S.role === 'host' && S.room) {
        if (S.tick % 9 === 0) announceNow();
        if (S.inMatch) broadcastStates();
        else if (S.tick % 15 === 0) hostBroadcastSrv({ k: 'room' });
        if (S.tick % 60 === 0) pruneGuests();
      } else if (S.role === 'guest' && S.room) {
        if (S.inMatch) sendLocalState();
        if (S.tick % 12 === 0) sendCmd({ k: 'ping' });
        if (now() - S.hostSeen > 5000) guestHostGone('与房主的连接已断开');
      }
      if (!S.room && (S.pane === 'home' || S.pane === 'pair')) { if (S.tick % 8 === 0) discoverNow(); }
      if (S.joining && now() - S.joining.ts > 2200) { const c = S.joining.code; S.joining = null; homeMsg('未找到房间 ' + c + '，可能已关闭或房间码有误', true); if (S.pane === 'home') renderRooms(); }
      if (S.pane === 'home' && !S.room) { if (S.tick % 8 === 0) renderRooms(); }
      if (S.inMatch) updateHud();
    } catch (e) { /* tick 永不中断 */ }
  }
  function openLan() {
    buildUI();
    if (S.inMatch) { updateHud(); return; }
    if (S.room) { if (S.pane !== 'pair') S.pane = 'lobby'; }
    else if (S.pane === 'lobby') S.pane = 'home';
    if (!S.room && S.pane !== 'pair') { S.pane = 'home'; homeMsg(''); discoverNow(); }
    openModal();
    renderAll();
    if (S.pane === 'home') renderRooms();
  }
  V26.openLan = openLan;
  // 覆盖旧 HUD 入口（若旧版残留按钮存在，统一走新面板）
  try { const oldHudOpen = $id('v26-lan-hud-open'); if (oldHudOpen) oldHudOpen.addEventListener('click', e => { e.preventDefault(); e.stopImmediatePropagation(); openLan(); }, true); } catch (e) { }

  let unloadSent = false;
  function onUnload() {
    if (unloadSent) return; unloadSent = true;
    try {
      if (S.role === 'host' && S.room) { bcPost({ p: PS, id: nid(), t: 'bye', room: S.room.code, from: S.clientId, to: null, m: null, ts: now() }); rtcHostCleanup(); }
      else if (S.role === 'guest' && S.room) {
        if (S.transport === 'rtc') { if (S.rtcGuestDc && S.rtcGuestDc.readyState === 'open') S.rtcGuestDc.send(JSON.stringify({ p: PS, id: nid(), t: 'cmd', room: S.room.code, from: S.clientId, to: S.hostId, m: { k: 'leave' }, ts: now() })); try { S.rtcGuestDc && S.rtcGuestDc.close(); } catch (e) { } }
        else bcPost({ p: PS, id: nid(), t: 'cmd', room: S.room.code, from: S.clientId, to: S.hostId, m: { k: 'leave' }, ts: now() });
      }
    } catch (e) { }
  }
  window.addEventListener('pagehide', onUnload);
  window.addEventListener('beforeunload', onUnload);
  function boot() {
    if (S.booted) return; buildUI(); S.booted = true;
    try { setInterval(tick, 66); } catch (e) { }
    discoverNow();
    console.log('[V26] B2 LAN ready · BroadcastChannel + WebRTC DataChannel (zero-config)');
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();

  // 调试/测试接口（只读状态 + 与按钮等价的动作）
  V26.b2lan = {
    get state() {
      return { clientId: S.clientId, role: S.role, transport: S.transport, name: S.name, hostId: S.hostId, pane: S.pane, inMatch: S.inMatch, localHp: S.localHp, downed: S.downed,
        room: S.room ? JSON.parse(JSON.stringify(snapshotRoom())) : null,
        remotes: Array.from(S.remotes.values()).map(r => ({ id: r.id, name: r.name, team: r.team, rig: !!(r.rig && r.rig.parent), x: +r.x.toFixed(2), y: +r.y.toFixed(2), z: +r.z.toFixed(2), yaw: +r.yaw.toFixed(3), hp: r.hp, pose: r.pose })),
        discovered: Array.from(S.discovered.values()).map(r => ({ code: r.code, hostName: r.hostName, state: r.state, count: r.count, map: r.map, mode: r.mode })),
        chat: S.chat.slice(), stats: JSON.parse(JSON.stringify(S.stats)), joining: S.joining, hostSeen: S.hostSeen };
    },
    get pairing() { return { role: S.pairRoleUI, phase: S.pair.phase, invite: S.pair.invite, answerOut: S.pair.answerOut, ice: S.pair.ice, error: S.pair.error, rtcPeerCount: S.rtcDcs.size, guestDcState: S.rtcGuestDc ? S.rtcGuestDc.readyState : null, hostPending: !!S.rtcHostPending, hostOpen: !!(S.rtcHostPending && S.rtcHostPending._open) }; },
    get game() { try { return { state: G.state, map: G.match && G.match.map, mode: G.match && G.match.mode, combatants: (I.combatants || []).length, sceneChildren: G.scene ? G.scene.children.length : 0, playerHp: I.player ? I.player.hp : null, yaw: I.yaw, pitch: I.pitch, position: I.player ? { x: +I.player.position.x.toFixed(2), y: +I.player.position.y.toFixed(2), z: +I.player.position.z.toFixed(2) } : null }; } catch (e) { return { error: String(e) }; } },
    api: { open: openLan, createRoom: () => { readNameInput(); if (!S.role) { S.pane = 'lobby'; hostCreateRoom(); renderAll(); } }, leaveRoom, sendChatInput, tickOnce: tick }
  };
})();
