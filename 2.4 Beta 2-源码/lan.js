/* =====================================================================
 * 断层行动 2.4 Beta 2 · 局域网联机客户端（LAN Beta）
 * 依赖 lan_server.py（Python 标准库，HTTP 轮询 100ms）
 * 大厅/房间/聊天/准备/开始/地图/模式/角色同步/命中/表情/复活
 * ===================================================================== */
(function () {
  'use strict';
  const V26 = window.V26, G = window.GAME, I = window.__V26_INTERNALS, R = window.V26_RIG, T = window.THREE;
  if (!V26 || !G || !I || !R) return;
  const $ = s => document.querySelector(s), $$ = s => Array.from(document.querySelectorAll(s)), id = s => document.getElementById(s);
  const toast = (msg, bad) => V26.toast(msg, bad);
  const LANKEY = 'v26_lan_cred', BASEKEY = 'v26_lan_base';
  const modeNames = { tdm: '团队对抗', ffa: '自由混战', domination: '据点争夺', snd: '搜索与摧毁', gungame: '枪战升级' };
  const mapNames = { harbor: '灰港物流区', desert: '赤沙中继站', snow: '雪线研究所', hotel: '暮色酒店', nuketown: '边境核爆镇' };
  const LAN = {
    base: '', cred: null, room: null, players: [], lastSeq: 0, timer: 0, polling: false, connecting: false,
    connected: false, error: '', inMatch: false, localHp: 100, localKills: 0, localDeaths: 0, outbox: [], chat: [],
    remotes: new Map(), listeners: false, lastStatus: '', lastSyncSend: 0, lastChatLen: 0, roomState: '', justStarted: false
  };
  V26.lan = LAN;
  try { LAN.base = localStorage.getItem(BASEKEY) || ''; } catch (e) { }
  try { LAN.cred = JSON.parse(localStorage.getItem(LANKEY) || 'null'); } catch (e) { LAN.cred = null; }
  function saveBase() { try { localStorage.setItem(BASEKEY, LAN.base); } catch (e) { } }
  function saveCred() { try { localStorage.setItem(LANKEY, JSON.stringify(LAN.cred)); } catch (e) { } }
  function api(path) { return (LAN.base || '').replace(/\/$/, '') + path; }
  async function call(method, path, body) {
    const opt = { method, headers: { 'Content-Type': 'application/json' } };
    if (body !== undefined) opt.body = JSON.stringify(body);
    const r = await fetch(api(path), opt);
    let j = null; try { j = await r.json(); } catch (e) { j = null; }
    if (!r.ok) throw new Error((j && j.error) || ('HTTP ' + r.status));
    return j || {};
  }
  V26.apiCall = call;

  // ---------------- UI 骨架 ----------------
  function buildUI() {
    if (id('v26-lan')) return;
    const el = document.createElement('div'); el.id = 'v26-lan'; el.className = 'v26-modal v26-hidden';
    el.innerHTML = `<div class="v26-sheet" role="dialog" aria-modal="true" aria-label="局域网联机 Beta">
      <div class="v26-sheet-head"><div><div class="v26-kicker">LAN PLAY · 2.4 BETA 2 · TEST BUILD</div><h2>局域网联机 <span class="v26-badge-gold">Beta</span></h2><p>同一 Wi-Fi 下一起玩：房间大厅、准备、地图/模式、聊天、表情、角色位置与射击命中。Beta 2 先开放「团队对抗 / 自由混战」两种局域网规则。</p></div><div class="v26-spacer"></div><button type="button" class="v26-x" data-v26lan-close="1" aria-label="关闭">✕</button></div>
      <div class="v26-sheet-body"><div id="v26-lan-status" class="v26-lan-status"></div>
        <div id="v26-lan-setup">
          <div class="v26-lan-grid">
            <div class="v26-set-card"><h3>① 创建房间 <small>你当房主</small></h3>
              <div class="v26-lan-form"><label>你的名字<input id="v26-lan-name" maxlength="24" placeholder="例如：苍鹰" value="苍鹰"></label><label>房间名<input id="v26-lan-roomname" maxlength="40" placeholder="例如：周六夜战" value="Beta 测试房"></label><label>规则<select id="v26-lan-mode"><option value="tdm">团队对抗（TDM）</option><option value="ffa">自由混战（FFA）</option></select></label><label>地图<select id="v26-lan-map">${Object.keys(mapNames).map(k => `<option value="${k}">${mapNames[k]}</option>`).join('')}</select></label></div>
              <button type="button" class="v26-btn primary" id="v26-lan-create" style="margin-top:10px;width:100%">创建房间</button>
            </div>
            <div class="v26-set-card"><h3>② 加入房间 <small>输入房间码，或点下面列表</small></h3>
              <div class="v26-lan-form"><label>你的名字<input id="v26-lan-joiner" maxlength="24" placeholder="例如：猎鹰" value="猎鹰"></label><label>房间码<input id="v26-lan-code" maxlength="6" placeholder="4 位房间码" style="text-transform:uppercase"></label></div>
              <button type="button" class="v26-btn cyan" id="v26-lan-join" style="margin-top:10px;width:100%">加入房间</button>
              <button type="button" class="v26-btn ghost" id="v26-lan-refresh" style="margin-top:8px;width:100%">刷新房间列表</button>
            </div>
          </div>
          <div class="v26-lan-rooms"><div class="v26-section-label">公开房间 <small>同一服务器上的大厅</small></div><div id="v26-lan-roomlist"></div></div>
          <div class="v26-lan-help"><b>怎么开局域网？</b> 一台电脑（装 Python 3.8+）运行 <code>python lan_server.py --html "断层行动html 2.4 Beta 2.html"</code>，终端会打印 <code>http://192.168.x.x:8765/</code>；所有人（包括开服务器的）都用浏览器打开这个地址。不要直接双击本地 HTML。<br>当前页面：<code id="v26-lan-origin"></code><span id="v26-lan-filewarn"></span></div>
          <div class="v26-lan-base"><label>服务器地址（仅在用 file:// 打开时才需要改）<input id="v26-lan-base" placeholder="http://127.0.0.1:8765"></label><button type="button" class="v26-btn ghost" id="v26-lan-base-save">连接/保存</button></div>
        </div>
        <div id="v26-lan-lobby" class="v26-hidden"></div>
      </div>
      <div class="v26-sheet-foot"><span class="v26-pill" id="v26-lan-foot-status">未连接</span><span class="v26-spacer" style="flex:1"></span><button class="v26-btn ghost" data-v26lan-close="1">关闭</button></div>
    </div>`;
    document.body.appendChild(el);
    el.addEventListener('pointerdown', e => { if (e.target === el) V26.closeModal('v26-lan'); });
    $$('[data-v26lan-close]').forEach(b => b.addEventListener('click', () => V26.closeModal('v26-lan')));
    id('v26-lan-origin').textContent = location.origin === 'null' ? 'file://（本地文件）' : location.origin + location.pathname;
    if (location.protocol === 'file:') id('v26-lan-filewarn').innerHTML = ' <b style="color:#ffd36a">当前是本地文件：请按上面的方法启动服务器，并用打印出的地址打开。</b>';
    else id('v26-lan-filewarn').textContent = '';
    id('v26-lan-base').value = LAN.base || (location.protocol === 'file:' ? 'http://127.0.0.1:8765' : location.origin);
    id('v26-lan-base-save').addEventListener('click', () => {
      let v = id('v26-lan-base').value.trim().replace(/\/$/, '');
      if (!/^https?:\/\//.test(v)) v = 'http://' + v;
      LAN.base = v === location.origin ? '' : v; saveBase(); id('v26-lan-base').value = v; refreshHealth(); toast('服务器地址已保存');
    });
    id('v26-lan-create').addEventListener('click', () => createRoom());
    id('v26-lan-join').addEventListener('click', () => joinRoom(id('v26-lan-code').value.trim().toUpperCase(), id('v26-lan-joiner').value.trim() || '玩家'));
    id('v26-lan-refresh').addEventListener('click', () => refreshRooms());
    id('v26-lan-roomlist').addEventListener('click', e => { const b = e.target.closest('[data-v26join]'); if (b) { id('v26-lan-code').value = b.dataset.v26join; joinRoom(b.dataset.v26join, id('v26-lan-joiner').value.trim() || '玩家'); } });
    id('v26-lan-lobby').addEventListener('click', onLobbyClick);
    id('v26-lan-lobby').addEventListener('change', onLobbyChange);
    id('v26-lan-lobby').addEventListener('keydown', e => { if (e.code === 'Enter' && e.target && e.target.id === 'v26-lan-chat-input') { e.preventDefault(); sendChat(); } });
    // in-match HUD
    const hud = document.createElement('div'); hud.id = 'v26-lan-hud'; hud.className = 'v26-hidden';
    hud.innerHTML = `<div class="v26-lan-hud-main"><span class="v26-lan-hud-dot"></span><b id="v26-lan-hud-code">—</b><span id="v26-lan-hud-score">—</span><span id="v26-lan-hud-ping" class="v26-muted">LAN</span></div><div class="v26-lan-hud-btns"><button type="button" class="v26-mini-btn" id="v26-lan-hud-open">房间/聊天</button><button type="button" class="v26-mini-btn" id="v26-lan-hud-emote">表情</button><button type="button" class="v26-mini-btn" id="v26-lan-hud-end">结束</button></div>`;
    document.body.appendChild(hud);
    id('v26-lan-hud-open').addEventListener('click', () => V26.openModal('v26-lan'));
    id('v26-lan-hud-emote').addEventListener('click', () => sendEmote('dance'));
    id('v26-lan-hud-end').addEventListener('click', () => { if (LAN.room && LAN.room.hostId === LAN.cred.playerId) doAction('finish'); else leaveRoom(); });
  }

  function setStatus(text, bad) {
    const el = id('v26-lan-status'); if (el) { el.textContent = text; el.classList.toggle('bad', !!bad); }
    const fs = id('v26-lan-foot-status'); if (fs) fs.textContent = text;
  }
  function showSetup() { id('v26-lan-setup')?.classList.remove('v26-hidden'); id('v26-lan-lobby')?.classList.add('v26-hidden'); }
  function showLobby() { id('v26-lan-setup')?.classList.add('v26-hidden'); id('v26-lan-lobby')?.classList.remove('v26-hidden'); }

  async function refreshHealth() {
    try { const h = await call('GET', '/api/health'); LAN.connected = true; LAN.error = ''; setStatus('服务器在线 · ' + h.name + ' · 房间 ' + Object.keys(h.rooms || {}).length, false); }
    catch (e) { LAN.connected = false; LAN.error = e.message; setStatus('未连接服务器：' + e.message + (location.protocol === 'file:' ? '（请用局域网服务器地址打开）' : ''), true); }
  }
  async function refreshRooms() {
    try {
      const r = await call('GET', '/api/rooms'); LAN.connected = true;
      const list = r.rooms || [];
      const box = id('v26-lan-roomlist');
      if (box) box.innerHTML = list.length ? list.map(x => `<div class="v26-lan-room"><span><b>${esc(x.name || '未命名房间')}</b><small>${mapNames[x.map] || x.map} · ${modeNames[x.mode] || x.mode}</small></span><span>${x.players}/${x.capacity} 人 · ${x.state === 'lobby' ? '等待中' : x.state === 'playing' ? '对局中' : '已结束'}</span><button type="button" class="v26-mini-btn" data-v26join="${esc(x.code)}" ${x.state !== 'lobby' ? 'disabled' : ''}>加入</button></div>`).join('') : '<div class="v26-muted" style="font-size:11px;padding:8px 2px">还没有房间，创建第一个吧。</div>';
      await refreshHealth();
    } catch (e) { LAN.connected = false; setStatus('获取房间列表失败：' + e.message, true); }
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

  async function createRoom() {
    const name = (id('v26-lan-name').value || '苍鹰').trim(); const rn = (id('v26-lan-roomname').value || 'Beta 测试房').trim();
    try {
      setStatus('正在创建房间…');
      const r = await call('POST', '/api/room/create', { name: rn, playerName: name, mode: id('v26-lan-mode').value, map: id('v26-lan-map').value });
      LAN.myName = name; LAN.cred = { code: r.room.code, playerId: r.playerId, token: r.token, name }; saveCred();
      applyRoom(r.room, r.players); showLobby(); startPolling(); setStatus('已创建房间 · ' + r.room.code + ' · 把房间码告诉朋友', false); toast('房间已创建 · ' + r.room.code);
    } catch (e) { setStatus('创建失败：' + e.message, true); }
  }
  async function joinRoom(code, name) {
    if (!code) { setStatus('请输入房间码', true); return; }
    try {
      setStatus('正在加入 ' + code + '…');
      const r = await call('POST', '/api/room/join', { code, playerName: name || '玩家' });
      LAN.myName = name || '玩家'; LAN.cred = { code: r.room.code, playerId: r.playerId, token: r.token, name: LAN.myName }; saveCred();
      applyRoom(r.room, r.players); showLobby(); startPolling(); setStatus('已加入房间 · ' + r.room.code, false); toast('已加入 ' + r.room.code);
    } catch (e) { setStatus('加入失败：' + e.message, true); }
  }
  async function leaveRoom() {
    if (LAN.cred) { try { await call('POST', '/api/room/leave', { code: LAN.cred.code, playerId: LAN.cred.playerId, token: LAN.cred.token }); } catch (e) { } }
    stopPolling(); LAN.cred = null; LAN.room = null; LAN.players = []; LAN.lastSeq = 0; saveCred(); LAN.chat = []; exitLanMatch();
    try { if (G.state === 'PLAYING' || G.state === 'PAUSED' || G.state === 'RESULT') I.returnLobby(); } catch (e) { }
    showSetup(); setStatus('已离开房间', false); refreshRooms();
  }
  function applyRoom(room, players) {
    if (room) LAN.room = room;
    if (players) LAN.players = players;
    else if (room && room.players) LAN.players = room.players;
    LAN.roomState = LAN.room ? LAN.room.state : '';
    renderLobby(); updateLanHud();
    if (LAN.room && LAN.room.state === 'playing') { if (!LAN.inMatch && LAN.justStarted) enterLanMatch(); }
    else if (LAN.room && LAN.room.state !== 'playing' && LAN.inMatch) { exitLanMatch(); }
  }
  function startPolling() {
    stopPolling(); LAN.lastSeq = 0; LAN.polling = true;
    const tick = async () => {
      if (!LAN.polling) return;
      const cred = LAN.cred; if (!cred) return;
      try {
        const st = LAN.inMatch && I.player ? lanStatePayload() : { skin: R.activeSkinId };
        const events = LAN.outbox.splice(0, 40);
        const r = await call('POST', '/api/room/sync', { code: cred.code, playerId: cred.playerId, token: cred.token, state: st, events, since: LAN.lastSeq });
        LAN.connected = true; LAN.error = '';
        LAN.lastSeq = Math.max(LAN.lastSeq, r.lastSeq || 0);
        applyRoom(r.room, r.players);
        processEvents(r.events || []);
        // 房间结束 / 被移除
        if (!LAN.room) { stopPolling(); showSetup(); return; }
      } catch (e) { LAN.connected = false; LAN.error = e.message; if (/不存在|已关闭|未找到|token|玩家/.test(e.message)) { stopPolling(); LAN.cred = null; saveCred(); LAN.room = null; exitLanMatch(); showSetup(); } setStatus('同步失败：' + e.message + '（重试中）', true); }
      if (LAN.polling) LAN.timer = setTimeout(tick, LAN.inMatch ? 95 : 160);
    };
    LAN.timer = setTimeout(tick, 80);
  }
  function stopPolling() { LAN.polling = false; clearTimeout(LAN.timer); LAN.timer = 0; }
  function lanStatePayload() {
    const p = I.player;
    if (!p) return { skin: R.activeSkinId };
    const score = LAN.localKills * 100 + 50;
    return { name: LAN.myName || (LAN.cred && LAN.cred.name) || p.name || '苍鹰', skin: R.activeSkinId, pos: { x: +p.position.x.toFixed(2), y: +p.position.y.toFixed(2), z: +p.position.z.toFixed(2) }, yaw: +I.yaw.toFixed(3), pitch: +I.pitch.toFixed(3), pose: V26.playerPose(), hp: Math.max(0, Math.round(LAN.localHp)), kills: LAN.localKills, deaths: LAN.localDeaths, score, team: (LAN.players.find(x => x.id === LAN.cred.playerId) || {}).team || 0 };
  }
  function queueEvent(type, data) { LAN.outbox.push({ type, data: data || {} }); if (LAN.outbox.length > 40) LAN.outbox.splice(0, LAN.outbox.length - 40); }
  async function doAction(action, extra) {
    if (!LAN.cred) return;
    const body = Object.assign({ code: LAN.cred.code, playerId: LAN.cred.playerId, token: LAN.cred.token, action }, extra || {});
    try {
      const r = await call('POST', '/api/room/action', body);
      if (r.room) applyRoom(r.room, r.players);
      if (r.lastSeq) LAN.lastSeq = Math.max(LAN.lastSeq, r.lastSeq);
      if (r.event) processEvents([r.event]);
      return r;
    } catch (e) { setStatus('操作失败：' + e.message, true); toast('LAN：' + e.message, true); }
  }
  function processEvents(events) {
    for (const ev of events || []) {
      if (!ev || ev.type == null) continue;
      const d = ev.data || {}; const mine = ev.from === (LAN.cred && LAN.cred.playerId);
      if (ev.type === 'start') {
        LAN.justStarted = true; if (LAN.room) LAN.room.state = 'playing';
        if (!LAN.inMatch) enterLanMatch(d.map || LAN.room.map, d.mode || LAN.room.mode);
      } else if (ev.type === 'finish') {
        toast('房主结束了本局'); exitLanMatch(); try { I.returnLobby(); } catch (e) { }
      } else if (ev.type === 'chat') {
        const text = (d.text || '').slice(0, 200); const fromName = d.name || playerName(ev.from); LAN.chat.push({ from: ev.from, name: fromName, text, ts: ev.ts }); if (LAN.chat.length > 60) LAN.chat.shift();
        if (!mine) toast(fromName + '：' + text); renderLobby();
      } else if (ev.type === 'emote') {
        const em = d.id || d.emote || 'dance'; if (!mine) { toast(playerName(ev.from) + (em === 'dance' ? ' 开始跳舞！' : em === 'wave' ? ' 向你挥手' : ' 发来一个表情')); if (em === 'dance') triggerRemoteDance(ev.from, 2600); }
      } else if (ev.type === 'hit') {
        if (d.target === LAN.cred.playerId && !mine) applyLocalHit(d);
      } else if (ev.type === 'kill') {
        if (d.killer === LAN.cred.playerId && !mine) { LAN.localKills++; toast('击杀 +1 · 你的击杀 ' + LAN.localKills); }
        updateLanHud();
      } else if (ev.type === 'kill' || ev.type === 'death') {
        // 保持简洁；击杀统计以 kill 事件为准
      } else if (ev.type === 'join' || ev.type === 'leave' || ev.type === 'kick') {
        const pn = playerName(ev.from || d.playerId || d.target); if (!mine && ev.type === 'join') toast(pn + ' 加入了房间'); if (ev.type === 'kick' && mine) { toast('你已被房主移出房间', true); leaveRoom(); return; }
        if (ev.type === 'leave') { removeRemote(d.playerId || ev.from); }
      }
    }
    // kill 事件
    for (const ev of events || []) if (ev.type === 'kill') handleKillEvent(ev);
  }
  function handleKillEvent(ev) {
    const d = ev.data || {}; const cred = LAN.cred; if (!cred) return;
    if (d.victim === cred.playerId) { /* 本地死亡已处理 */ }
    if (d.killer === cred.playerId && ev.from !== cred.playerId) { /* increment only once per kill event id? */ }
    updateLanHud();
  }
  function playerName(pid) { const p = LAN.players.find(x => x.id === pid); return p ? p.name : '玩家'; }
  function teamOf(pid) { const p = LAN.players.find(x => x.id === pid); return p ? p.team : 0; }

  // ---------------- 房间大厅渲染 ----------------
  function renderLobby() {
    const box = id('v26-lan-lobby'); if (!box) return;
    if (!LAN.cred || !LAN.room) { showSetup(); return; }
    showLobby();
    const sig = JSON.stringify([LAN.room.code, LAN.room.name, LAN.room.state, LAN.room.mode, LAN.room.map, LAN.room.hostId,
      (LAN.players || []).map(p => [p.id, p.name, p.team, !!p.ready]), LAN.chat.length, LAN.chat.length ? LAN.chat[LAN.chat.length - 1].ts : 0]);
    if (sig === LAN._lobbySig && box.innerHTML) return;
    LAN._lobbySig = sig;
    const wasChat = document.activeElement && document.activeElement.id === 'v26-lan-chat-input';
    const draft = wasChat ? document.activeElement.value : '';
    const room = LAN.room, me = LAN.cred.playerId, isHost = room.hostId === me;
    const readyMe = !!(LAN.players.find(p => p.id === me) || {}).ready;
    const stateTxt = room.state === 'lobby' ? '等待开始' : room.state === 'playing' ? '对局中' : '已结束';
    const modes = [['tdm', '团队对抗'], ['ffa', '自由混战']];
    const playerRows = LAN.players.map(p => `<div class="v26-lan-player ${p.id === me ? 'me' : ''}"><span class="v26-lan-team t${p.team === 1 ? 1 : 0}">${p.team === 0 ? '苍鹰' : '蝰蛇'}</span><b>${esc(p.name)}${p.id === me ? '（你）' : ''}</b><span class="v26-lan-tags">${p.id === room.hostId ? '<i class="host">房主</i>' : ''}${p.ready ? '<i class="ready">已准备</i>' : '<i>未准备</i>'}</span><button type="button" class="v26-mini-btn" data-v26lan-kick="${esc(p.id)}" ${isHost && p.id !== me ? '' : 'style="display:none"'}>请出</button></div>`).join('');
    const chats = LAN.chat.slice(-10).map(c => `<div class="v26-lan-chat-row"><b>${esc(c.name)}</b> ${esc(c.text)}</div>`).join('') || '<div class="v26-muted">还没有聊天，打个招呼吧。</div>';
    box.innerHTML = `<div class="v26-lan-lobby-head"><div><div class="v26-kicker">ROOM · ${esc(room.code)} · ${stateTxt}</div><h3>${esc(room.name || '未命名房间')}</h3><p>${mapNames[room.map] || esc(room.map)} · ${modeNames[room.mode] || esc(room.mode)} · 房间码 <b class="v26-lan-code-big">${esc(room.code)}</b>（告诉朋友）</p></div><div class="v26-lan-head-actions">${isHost ? `<button class="v26-btn ghost" id="v26-lan-end">${room.state === 'playing' ? '结束对局' : '关闭房间'}</button>` : ''}</div></div>
      <div class="v26-lan-lobby-grid"><div><div class="v26-section-label">房间里的人 <small>${LAN.players.length}/8 · 至少 2 人可开局；建议全部准备</small></div><div class="v26-lan-players">${playerRows}</div>
      <div class="v26-lan-lobby-actions">${room.state === 'lobby' ? `<button type="button" class="v26-btn ${readyMe ? 'ghost' : 'cyan'}" id="v26-lan-ready">${readyMe ? '取消准备' : '准备'}</button>${isHost ? `<button type="button" class="v26-btn primary" id="v26-lan-start" ${LAN.players.length < 2 ? 'disabled' : ''}>开始对局</button>` : '<span class="v26-pill">等待房主开始…</span>'}` : room.state === 'ended' ? (isHost ? `<button type="button" class="v26-btn primary" id="v26-lan-rematch" ${LAN.players.length < 2 ? 'disabled' : ''}>再来一局</button>` : '<span class="v26-pill">本局已结束 · 等待房主再来一局…</span>') : '<span class="v26-pill">已进入对局 · 关闭本窗口继续玩</span>'}</div>
      ${room.state === 'lobby' ? `<div class="v26-lan-hostcfg"><label>规则<select id="v26-lan-mode-lobby" ${isHost ? '' : 'disabled'}>${modes.map(([v, t]) => `<option value="${v}" ${room.mode === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label><label>地图<select id="v26-lan-map-lobby" ${isHost ? '' : 'disabled'}>${Object.keys(mapNames).map(k => `<option value="${k}" ${room.map === k ? 'selected' : ''}>${mapNames[k]}</option>`).join('')}</select></label>${isHost ? '<small>房主更改后立即同步给所有人</small>' : '<small>只有房主可以改规则/地图</small>'}</div>` : ''}</div>
      <div class="v26-lan-chat"><div class="v26-section-label">房间聊天 <small>最多 200 字</small></div><div class="v26-lan-chatlog" id="v26-lan-chatlog">${chats}</div><div class="v26-lan-chatbar"><input id="v26-lan-chat-input" maxlength="200" placeholder="说点什么…（回车发送）"><button type="button" class="v26-btn cyan" id="v26-lan-send">发送</button></div><div class="v26-lan-emotes"><button type="button" class="v26-mini-btn" data-v26emote="wave">挥手</button><button type="button" class="v26-mini-btn" data-v26emote="dance">跳舞</button><button type="button" class="v26-mini-btn" data-v26emote="cheer">点赞</button></div></div></div>`;
    const cl = id('v26-lan-chatlog'); if (cl) cl.scrollTop = cl.scrollHeight;
    if (wasChat) { const inp = id('v26-lan-chat-input'); if (inp) { inp.value = draft; inp.focus(); } }
  }
  function onLobbyClick(e) {
    if (e.target.closest('#v26-lan-ready')) { const me = LAN.players.find(p => p.id === LAN.cred.playerId) || {}; doAction('ready', { ready: !me.ready }); return; }
    if (e.target.closest('#v26-lan-start')) { doAction('start'); return; }
    if (e.target.closest('#v26-lan-rematch')) { doAction('rematch').then(r => { if (r && r.room && r.room.state === 'lobby') doAction('start'); }); return; }
    if (e.target.closest('#v26-lan-end')) { if (LAN.room && LAN.room.hostId === LAN.cred.playerId) { if (LAN.room.state === 'playing') doAction('finish'); else doAction('close').then(() => leaveRoom()); } return; }
    if (e.target.closest('#v26-lan-send')) { sendChat(); return; }
    const em = e.target.closest('[data-v26emote]'); if (em) { sendEmote(em.dataset.v26emote); return; }
    const kick = e.target.closest('[data-v26lan-kick]'); if (kick) { doAction('kick', { target: kick.dataset.v26lanKick }); return; }
  }
  function onLobbyChange(e) {
    if (!LAN.room || LAN.room.hostId !== LAN.cred.playerId) return;
    if (e.target.id === 'v26-lan-mode-lobby') doAction('setMode', { mode: e.target.value });
    if (e.target.id === 'v26-lan-map-lobby') doAction('setMap', { map: e.target.value });
  }
  function sendChat() { const inp = id('v26-lan-chat-input'); if (!inp) return; const text = inp.value.trim().slice(0, 200); if (!text) return; inp.value = ''; doAction('chat', { text }).then(r => { if (r && r.event) { LAN.chat.push({ from: LAN.cred.playerId, name: playerName(LAN.cred.playerId), text, ts: r.event.ts }); renderLobby(); } }); }
  function sendEmote(idv) { doAction('emote', { id: idv }).then(r => { if (r && r.event) { LAN.chat.push({ from: LAN.cred.playerId, name: playerName(LAN.cred.playerId), text: '[表情] ' + (idv === 'dance' ? '跳舞' : idv === 'wave' ? '挥手' : '点赞'), ts: r.event.ts }); renderLobby(); } }); }

  // ---------------- 对局内同步 ----------------
  function makeLabelSprite(text, color) {
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64; const c = cv.getContext('2d');
    c.font = 'bold 28px "Microsoft YaHei", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = 'rgba(4,10,18,.72)'; c.beginPath(); c.roundRect(8, 8, 240, 48, 14); c.fill();
    c.fillStyle = color || '#eaf6ff'; c.fillText(String(text).slice(0, 12), 128, 34);
    const tx = new T.CanvasTexture(cv); tx.colorSpace = T.SRGBColorSpace || tx.colorSpace;
    const sp = new T.Sprite(new T.SpriteMaterial({ map: tx, transparent: true, depthWrite: false, depthTest: false })); sp.scale.set(2.2, .55, 1); sp.position.set(0, 2.52, 0); return sp;
  }
  function enterLanMatch(map, mode) {
    if (LAN.inMatch) return;
    LAN.inMatch = true; LAN.justStarted = false; LAN.localHp = 100; LAN.localKills = 0; LAN.localDeaths = 0; LAN.remotes.clear();
    const gmode = (mode === 'ffa') ? 'ffa' : 'tdm';
    try {
      V26.hideMVP(); V26.closeModal('v26-lan'); V26.hideAllModals && V26.hideAllModals();
      I.setMap(map && I.MAPS[map] ? map : 'harbor'); G.setMode(gmode); I.startMatch(false);
      positionLocalSpawn(map || I.selectedMap);
      // 清空引擎本地 AI（保留玩家）
      stripLocalAi();
      setTimeout(() => { stripLocalAi(); syncLanUi(); }, 30);
      // 等部署动画/场景完成后添加远端
      setTimeout(() => { if (LAN.inMatch) syncLanUi(); }, 500);
      toast('局域网对局开始 · ' + (mapNames[map] || map), false);
      if (G.gunRig) { try { if (V26.S.perspective === '1p') G.gunRig.visible = true; } catch (e) { } }
    } catch (e) { console.warn('[LAN] enter match', e); toast('进入联机对局失败：' + e.message, true); LAN.inMatch = false; }
  }
  function stripLocalAi() {
    try {
      const arr = I.combatants;
      for (let i = arr.length - 1; i >= 0; i--) { const c = arr[i]; if (c && !c.isPlayer) { try { if (c.root && G.scene) G.scene.remove(c.root); } catch (e) { } arr.splice(i, 1); } }
      // 清掉本图可能残留的掉落/车辆/其他 bot 对象：只保留玩家
      if (I.player) { I.player.hp = 100; I.player.alive = true; I.player.spawnProtect = 9999; I.player.debugGod = true; }
    } catch (e) { }
  }
  function positionLocalSpawn(map) {
    try {
      const me = LAN.cred && LAN.cred.playerId; const myP = LAN.players.find(p => p.id === me) || { team: 0 };
      const team = myP.team === 1 ? 1 : 0; const sp = (I.MAPS[map] && I.MAPS[map].spawns && I.MAPS[map].spawns[team]) || [0, -60];
      const mates = LAN.players.filter(p => (p.team === 1 ? 1 : 0) === team); const idx = Math.max(0, mates.findIndex(p => p.id === me));
      const ox = ((idx % 3) - 1) * 2.6, oz = Math.floor(idx / 3) * 2.8;
      const p = I.player; if (p) { p.position.set(sp[0] + ox, 0, sp[1] + oz); p.team = team; p.alive = true; p.hp = 100; p.debugGod = true; p.spawnProtect = 9999; }
      try { I.syncCamera(.016); } catch (e) { }
      LAN.localSpawn = { x: sp[0] + ox, z: sp[1] + oz, team };
    } catch (e) { }
  }
  function exitLanMatch() {
    if (!LAN.inMatch) return;
    LAN.inMatch = false;
    for (const idv of Array.from(LAN.remotes.keys())) removeRemote(idv);
    LAN.remotes.clear();
    const hud = id('v26-lan-hud'); if (hud) hud.classList.add('v26-hidden');
    try { if (I.player) I.player.debugGod = false; } catch (e) { }
  }
  function ensureRemote(p) {
    if (!G.scene || LAN.remotes.has(p.id)) return LAN.remotes.get(p.id);
    try {
      const rig = R.buildRig({ team: p.team === 1 ? 1 : 0, name: p.name, variant: (R.hashName(p.name || '') + (p.team ? 2 : 0)) & 3, danceOnly: true, skinId: R.SKINS.some(s => s.id === p.skin) ? p.skin : 'bronze' });
      rig.position.set(p.pos ? p.pos.x : 0, Math.max(0, p.pos ? p.pos.y : 0), p.pos ? p.pos.z : 0);
      rig.rotation.y = (p.yaw || 0) + Math.PI;
      rig.userData.marker.visible = true;
      const label = makeLabelSprite(p.name, p.team === 0 ? '#a9efff' : '#ffb4b4'); rig.add(label);
      const rr = rig.userData.v26Rig; try { rr.actions.idle.play(); } catch (e) { }
      const rec = { id: p.id, name: p.name, team: p.team || 0, rig, label, x: rig.position.x, y: rig.position.y, z: rig.position.z, yaw: p.yaw || 0, tx: rig.position.x, ty: rig.position.y, tz: rig.position.z, tyaw: p.yaw || 0, pose: p.pose || 'idle', hp: p.hp == null ? 100 : p.hp, forcedDance: 0, mixer: rr.mixer, rigInfo: rr };
      G.scene.add(rig); LAN.remotes.set(p.id, rec); return rec;
    } catch (e) { console.warn('[LAN] remote rig', e); return null; }
  }
  function removeRemote(idv) { const rec = LAN.remotes.get(idv); if (!rec) return; try { G.scene.remove(rec.rig); } catch (e) { } LAN.remotes.delete(idv); }
  function triggerRemoteDance(idv, ms) { const rec = LAN.remotes.get(idv); if (rec) rec.forcedDance = performance.now() + (ms || 2500); }
  function syncLanUi() {
    if (!LAN.inMatch) return;
    // 只为服务器上还在对局里的其他玩家建远端骨架
    for (const p of LAN.players) {
      if (!p || p.id === LAN.cred.playerId) continue;
      if (!LAN.remotes.has(p.id)) {
        if (p.pos && (Math.abs(p.pos.x) + Math.abs(p.pos.z) > 0.01)) ensureRemote(p);
      }
      const rec = LAN.remotes.get(p.id); if (rec) { rec.tx = p.pos ? p.pos.x : rec.tx; rec.ty = p.pos ? Math.max(0, p.pos.y || 0) : rec.ty; rec.tz = p.pos ? p.pos.z : rec.tz; rec.tyaw = p.yaw || 0; rec.pose = p.pose || 'idle'; rec.hp = p.hp == null ? rec.hp : p.hp; rec.name = p.name || rec.name; }
    }
    for (const idv of Array.from(LAN.remotes.keys())) if (!LAN.players.some(p => p.id === idv)) removeRemote(idv);
    updateLanHud();
  }
  function updateLanHud() {
    const hud = id('v26-lan-hud'); if (!hud) return;
    if (LAN.inMatch && G.state === 'PLAYING') hud.classList.remove('v26-hidden'); else hud.classList.add('v26-hidden');
    const codeEl = id('v26-lan-hud-code'); if (codeEl && LAN.room) codeEl.textContent = 'LAN ' + LAN.room.code;
    const sc = id('v26-lan-hud-score');
    if (sc) {
      const others = LAN.players.filter(p => p.id !== (LAN.cred && LAN.cred.playerId));
      const top = LAN.players.slice().sort((a, b) => ((b.kills || 0) * 100 + (b.score || 0)) - ((a.kills || 0) * 100 + (a.score || 0)))[0];
      sc.textContent = `你 ${LAN.localKills} 杀 · ${Math.max(0, Math.round(LAN.localHp))} HP · 房间 ${LAN.players.length} 人` + (top ? ` · 榜首 ${top.name} ${top.kills || 0} 杀` : '');
    }
  }
  function applyLocalHit(d) {
    if (LAN.localHp <= 0) return;
    const dmg = Number(d.dmg) || 24; LAN.localHp = Math.max(0, LAN.localHp - dmg);
    try { if (I.player) { I.player.hp = LAN.localHp; } } catch (e) { }
    const shooter = playerName(d.killer || (d.from || ''));
    toast(shooter + ' 命中你 · 剩余 ' + Math.ceil(LAN.localHp) + ' HP', true);
    if (LAN.localHp <= 0) {
      LAN.localDeaths++;
      queueEvent('kill', { killer: d.killer || null, victim: LAN.cred.playerId, weapon: d.weapon || 'rifle' });
      toast('你被 ' + shooter + ' 击倒 · 2 秒后重新部署', true);
      setTimeout(() => { try { G.roundReset && G.roundReset(); } catch (e) { } LAN.localHp = 100; try { if (I.player) { I.player.hp = 100; I.player.debugGod = true; } } catch (e) { } toast('已重新部署'); updateLanHud(); }, 1800);
    }
    updateLanHud();
  }
  function initGameHooks() {
    if (LAN.listeners) return; LAN.listeners = true;
    G.on('fire', (ev) => {
      if (!LAN.inMatch || !LAN.cred || G.state !== 'PLAYING') return;
      try {
        const p = I.player; const origin = p.position.clone().add(new T.Vector3(0, 1.65, 0));
        const yaw = I.yaw, pitch = I.pitch, cp = Math.cos(pitch);
        const dir = new T.Vector3(-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp).normalize();
        queueEvent('shot', { x: +p.position.x.toFixed(2), z: +p.position.z.toFixed(2), weapon: (ev && ev.weapon) || (I.currentWeapon() && I.currentWeapon().id) });
        let best = null, bestDot = .965;
        for (const rec of LAN.remotes.values()) {
          if (rec.hp <= 0) continue;
          const aim = new T.Vector3(rec.x, rec.y + 1.15, rec.z).sub(origin); const dist = aim.length(); if (dist > 75) continue; aim.normalize();
          const dot = aim.dot(dir);
          if (dot > bestDot) { let ok = true; try { ok = G.hasLOS(origin, new T.Vector3(rec.x, rec.y + 1.15, rec.z)); } catch (e) { } if (ok) { bestDot = dot; best = rec; } }
        }
        if (best) queueEvent('hit', { target: best.id, killer: LAN.cred.playerId, dmg: [36, 28, 22, 30, 26][Math.floor(Math.random() * 5)], weapon: ev && ev.weapon });
        // 若只是开了一枪，不强制立即同步；下一个 100ms poll 会带走事件
      } catch (e) { }
    });
    G.on('matchEnd', () => { if (LAN.inMatch) { if (LAN.room && LAN.room.hostId === LAN.cred.playerId) doAction('finish'); else { exitLanMatch(); } } });
    G.on('matchStart', () => { if (LAN.inMatch) LAN.lastSyncSend = 0; });
  }
  V26._lanFrame = function (dt, state) {
    if (!LAN.inMatch || state !== 'PLAYING') { updateLanHud(); return; }
    // 定期把服务器上的玩家状态落到远端骨架（每次 poll 更新 LAN.players 即可；这里负责插值/动画）
    for (const p of LAN.players) {
      if (!p || p.id === LAN.cred.playerId) continue;
      let rec = LAN.remotes.get(p.id);
      if (!rec && p.pos && (Math.abs(p.pos.x) + Math.abs(p.pos.z) > .01)) { syncLanUi(); rec = LAN.remotes.get(p.id); }
      if (!rec) continue;
      const k = 1 - Math.exp(-10 * Math.min(.05, dt || .016));
      rec.x += (rec.tx - rec.x) * k; rec.y += (rec.ty - rec.y) * k; rec.z += (rec.tz - rec.z) * k;
      let dy = rec.tyaw - rec.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2; rec.yaw += dy * k;
      rec.rig.position.set(rec.x, rec.y, rec.z); rec.rig.rotation.y = rec.yaw + Math.PI;
      let pose = rec.pose || 'idle';
      if (rec.forcedDance > performance.now()) pose = 'dance';
      try { if (rec.rigInfo.current !== pose) R.playAction(rec.rigInfo, pose, .18); } catch (e) { }
      try { rec.mixer.update(dt || .016); } catch (e) { }
    }
    updateLanHud();
  };
  // 定时同步 UI（并让 socket 事件保持流畅）
  setInterval(() => { if (LAN.room) { renderLobby(); updateLanHud(); } }, 900);
  // 打开/关闭
  function openLan() {
    buildUI(); V26.openModal('v26-lan');
    if (!LAN.cred) { showSetup(); refreshRooms(); }
    else if (LAN.room) { showLobby(); renderLobby(); } else { showSetup(); refreshRooms(); }
  }
  V26.openLan = openLan;
  // 初始化 hook
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { buildUI(); initGameHooks(); }); else { buildUI(); initGameHooks(); }
  // 自动恢复之前的房间（若服务器还在，显示房间；否则清理）
  setTimeout(async () => { if (LAN.cred && !LAN.room) { try { const r = await call('POST', '/api/room/sync', { code: LAN.cred.code, playerId: LAN.cred.playerId, token: LAN.cred.token, since: 0 }); applyRoom(r.room, r.players); startPolling(); } catch (e) { LAN.cred = null; saveCred(); } } }, 1200);
  console.log('[V26] LAN Beta 2 client ready');
})();
