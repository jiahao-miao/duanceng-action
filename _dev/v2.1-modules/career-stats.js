/* ==========================================================================
 * 断层行动 v2.1 · 生涯战绩页（独立模块）
 * 文件：_dev/v2.1-modules/career-stats.js
 * 版本：1.0.0
 *
 * 集成方法
 *   1. 把本文件放在 GAME 主脚本之后（可与 expansion.js 同区域，注入时原样内联）。
 *      不要重复注入同一模块；重复加载会直接复用已有的 window.__V21_STATS。
 *   2. 脚本会自动等待 GAME 并调用 init()；也可以显式调用：
 *        window.__V21_STATS.init();
 *   3. 大厅的“战绩”入口调用：
 *        window.__V21_STATS.openPanel();
 *      面板 DOM 与样式全部由本文件创建，不改 index.html / expansion.js。
 *   4. 可选：扩展设置里的“清空全部存档”目前不会清本模块的独立 key，建议在
 *      reset-all 分支追加：
 *        try { window.__V21_STATS.resetStats(); } catch (e) {}
 *
 * 暴露 API：window.__V21_STATS
 *   init()         绑定 GAME 事件，幂等。GAME 尚未就绪时返回 false，可稍后重试。
 *   openPanel()    创建 / 刷新并打开面板，返回 true。
 *   closePanel()   关闭面板。
 *   getStats()     返回统计的独立快照（深拷贝，可安全修改返回值）：
 *                  { version, totalKills, totalDeaths, kd, totalWins, totalMatches,
 *                    winRate, totalHeadshots, headshotRate, shotsFired, shotsHit,
 *                    accuracy, totalPlayMs, bestMatchKills, bestStreak,
 *                    weaponKills, weaponRanking:[{id,name,kills,share}],
 *                    recentMatches:[...], updatedAt }
 *                  kd 为 2 位小数；winRate / headshotRate / accuracy / share 是
 *                  0..100 的百分数（1 位小数）。
 *   resetStats()   清空本模块存档，并丢弃当前未结算对局的临时统计；不碰核心
 *                  career 和 meta。若在对局进行中调用，该局结束时不提交。
 *   storageKey     只读字符串 'fdc-career-stats-v1'（供集成方清除存档时引用）。
 *
 * 监听的 GAME 事件（GAME.on(ev, fn)，只读，不修改引擎）
 *   matchStart { mode, map }
 *   matchEnd   { winner, mode, map, kills, deaths, headshots, score, aborted? }
 *   kill       { killer, victim, headshot, weapon, zombie?, distance? }
 *   death      { killer, victim, weapon }
 *   fire       { weapon, ads, hit, headshot, pellets, hitPoint }
 *              —— 这是 index.html 的 tryFire() 在约 8898 行发出的事件，
 *                 不在任务说明的 hooks 清单里，但可用；正常枪械每次开火一条。
 *
 * 数据口径
 *   - 只提交已结算的非 aborted 对局；累计击杀 / 死亡 / 爆头 / 场次 / 胜场以 matchEnd
 *     payload 为准（与核心 career 的增量同源）。中途 returnLobby 的 aborted 对局
 *     整场不计，保持与核心生涯一致。
 *   - 总击杀 / 总死亡 / K/D：K/D = totalKills / max(1, totalDeaths)，0 死亡按 1 计。
 *   - 胜率 = totalWins / totalMatches（winner === 0 记胜，其余记非胜；核心同理）。
 *   - 爆头率 = totalHeadshots / totalKills（爆头击杀数 / 总击杀）。
 *   - 命中率 = shotsHit / shotsFired。shotCount / hitCount 是引擎闭包私有变量，
 *     只在 ?debug 下的 __FRONTLINE_TEST__.snapshot 里能读到，公开 GAME API 不暴露；
 *     因此这里用 fire 事件逐发计数（霰弹多弹丸算 1 发）。fire 不覆盖近战（knife）
 *     和车载 / 固定机枪（mounted，见 fireMounted），所以命中率只代表“常规枪械”，
 *     面板与注释里都明确标注。其他自定义武器若不触发 fire，同样不在命中率内。
 *   - 总游戏时长：每场 matchStart→matchEnd 的墙钟时长之和（performance.now 优先），
 *     包含暂停时间；aborted 场次不计。
 *   - 最高单场击杀：已提交对局的 kills 最大值。
 *   - 最高连杀：kill 时取 killer.killstreak（缺失时按自增兜底），death 时清零；提交时
 *     与 GAME.player.bestStreak 取较大值；存单局峰值，再累计为生涯峰值。
 *   - 最常用武器：按 kill.weapon 归因到击杀者；排除 grenade / explosive / airstrike /
 *     gunship / orbital / vehicle / k9 / acid / molotov / sticky / c4 / war / zombie /
 *     unknown 等非枪械来源（它们仍计入总击杀）。完整排行在 getStats().weaponRanking，
 *     面板取前 5。每一局还会记录该局击杀最多的 weapon 作为 topWeapon。
 *   - 最近对局：最多保留 MAX_RECENT=20 场，按结束时间倒序（最新在前）。
 *
 * 持久化
 *   localStorage['fdc-career-stats-v1']，schema v1，本模块独占，不写 meta。
 *   原因：expansion.js 的 loadMeta() 只拷贝白名单字段，未知字段会被丢弃；核心
 *   loadCareer() 同样只挑字段。localStorage 不可用 / 写满时，内存统计仍工作，只是不落盘。
 *
 * 依赖
 *   浏览器 window / document / localStorage；window.GAME 的 on / WEAPONS / MAPS /
 *   MODES / player。可选 window.__EXP.close()：打开本面板时如果扩展面板正显示，
 *   会先关掉它以免叠层。样式与 DOM 自带 v21st / v21-stats- 前缀，不依赖 expansion.css。
 * ========================================================================== */
(function () {
  'use strict';

  if (window.__V21_STATS && window.__V21_STATS.__v21CareerStats) return;

  var VERSION = '1.0.0';
  var STORAGE_KEY = 'fdc-career-stats-v1';
  var SCHEMA_VERSION = 1;
  var MAX_RECENT = 20;
  var MAX_WEAPONS = 64;
  var LOG = '[V21-STATS]';
  var DEFAULT_NOTE = '仅统计已结算对局；中途退出不提交 · 命中率仅计常规枪械（不含近战 / 载具机枪）· 数据保存在本机';

  var NON_WEAPON_SOURCES = {
    grenade: 1, explosive: 1, airstrike: 1, gunship: 1, orbital: 1,
    vehicle: 1, k9: 1, acid: 1, molotov: 1, sticky: 1, c4: 1, war: 1,
    zombie: 1, unknown: 1
  };

  var FALLBACK_MODE_NAMES = {
    tdm: '团队死斗', domination: '据点争夺', zombie: '僵尸尸潮', training: '单人训练',
    snd: '搜索与摧毁', ffa: '自由混战', gungame: '枪战升级',
    hardpoint: '硬点', killconfirmed: '击杀确认'
  };

  var FALLBACK_MAP_NAMES = {
    harbor: '灰港物流区', desert: '赤沙中继站', snow: '雪线研究所',
    hotel: '暮色酒店', nuketown: '边境核爆镇'
  };

  var FALLBACK_WEAPONS = {
    m4: { short: 'M4A1', name: 'M4A1 突击步枪' },
    ak: { short: 'AK-47', name: 'AK-47 战斗步枪' },
    smg: { short: 'MP7', name: 'MP7 冲锋枪' },
    shotgun: { short: 'M870', name: 'M870 战术霰弹枪' },
    sniper: { short: 'AWM', name: 'AWM 狙击步枪' },
    lmg: { short: 'M249', name: 'M249 轻机枪' },
    dmr: { short: 'MK14', name: 'MK14 精确步枪' },
    pdw: { short: 'P90', name: 'P90 个人防卫武器' },
    pistol: { short: 'P12', name: 'P12 战术手枪' },
    revolver: { short: 'R8', name: 'R8 转轮手枪' },
    apistol: { short: 'G18', name: 'G18 自动手枪' },
    knife: { short: 'M9', name: 'M9 战术刀' },
    mounted: { short: 'M2HB', name: 'M2HB 重机枪' }
  };

  /* ------------------------------------------------------------- 基础工具 */

  function hasOwn(obj, key) {
    return !!obj && Object.prototype.hasOwnProperty.call(obj, key);
  }

  function safeInt(value, fallback) {
    var n = (typeof value === 'number') ? value : Number(value);
    if (typeof n !== 'number' || !isFinite(n) || n < 0) {
      return (fallback === undefined || fallback === null) ? 0 : fallback;
    }
    n = Math.floor(n);
    if (n > 9007199254740991) n = 9007199254740991;
    return n;
  }

  function safeId(value, maxLen) {
    if (value === null || value === undefined) return '';
    if (typeof value !== 'string' && typeof value !== 'number') return '';
    var s = String(value).replace(/[\u0000-\u001f\u007f]/g, '').trim();
    if (maxLen && s.length > maxLen) s = s.slice(0, maxLen);
    if (!s || s === '__proto__' || s === 'constructor' || s === 'prototype') return '';
    return s;
  }

  function isWeaponSource(id) {
    return !!id && !hasOwn(NON_WEAPON_SOURCES, id);
  }

  function roundTo(n, digits) {
    var m = Math.pow(10, digits);
    return Math.round((Number(n) || 0) * m) / m;
  }

  var warned = {};
  function warnOnce(key, message, err) {
    if (warned[key]) return;
    warned[key] = true;
    try {
      var c = window.console || (typeof console !== 'undefined' ? console : null);
      if (c && typeof c.warn === 'function') c.warn(LOG, message, err || '');
    } catch (e) { }
  }

  /* ------------------------------------------------------------- 名称解析 */

  function weaponEntry(id) {
    var key = id || 'unknown';
    try {
      var G = window.GAME;
      if (G && G.WEAPONS && hasOwn(G.WEAPONS, key) && G.WEAPONS[key]) {
        var w = G.WEAPONS[key];
        var name = (typeof w.name === 'string' && w.name) ? w.name : key;
        var shortName = (typeof w.short === 'string' && w.short) ? w.short : name;
        return { short: shortName, name: name };
      }
    } catch (e) { }
    if (hasOwn(FALLBACK_WEAPONS, key)) return FALLBACK_WEAPONS[key];
    return { short: key, name: key };
  }

  function weaponLabel(id) {
    return id ? weaponEntry(id).short : '未知装备';
  }

  function weaponFullName(id) {
    return id ? weaponEntry(id).name : '未知装备';
  }

  function modeLabel(id) {
    if (!id) return '未知模式';
    try {
      var G = window.GAME;
      if (G && G.MODES && G.MODES[id] && typeof G.MODES[id].name === 'string' && G.MODES[id].name) {
        return G.MODES[id].name;
      }
    } catch (e) { }
    return hasOwn(FALLBACK_MODE_NAMES, id) ? FALLBACK_MODE_NAMES[id] : id;
  }

  function mapLabel(id) {
    if (!id) return '未知地图';
    try {
      var G = window.GAME;
      if (G && G.MAPS && G.MAPS[id] && typeof G.MAPS[id].name === 'string' && G.MAPS[id].name) {
        return G.MAPS[id].name;
      }
    } catch (e) { }
    return hasOwn(FALLBACK_MAP_NAMES, id) ? FALLBACK_MAP_NAMES[id] : id;
  }

  function pad2(n) {
    return (n < 10 ? '0' : '') + n;
  }

  function fmtInt(n) {
    var v = safeInt(n, 0);
    try { return v.toLocaleString('en-US'); } catch (e) { return String(v); }
  }

  function fmtPct(n) {
    return (Number(n) || 0).toFixed(1) + '%';
  }

  function fmtTotalTime(ms) {
    var total = safeInt(ms, 0);
    var sec = Math.floor(total / 1000);
    var h = Math.floor(sec / 3600);
    var m = Math.floor((sec % 3600) / 60);
    var s = sec % 60;
    if (h > 0) return h + '时 ' + m + '分';
    if (m > 0) return m + '分 ' + s + '秒';
    return s + '秒';
  }

  function fmtDurationShort(ms) {
    var sec = Math.floor(safeInt(ms, 0) / 1000);
    var h = Math.floor(sec / 3600);
    var m = Math.floor((sec % 3600) / 60);
    var s = sec % 60;
    if (h > 0) return h + ':' + pad2(m) + ':' + pad2(s);
    return pad2(m) + ':' + pad2(s);
  }

  function fmtWhen(ts) {
    var n = safeInt(ts, 0);
    if (n <= 0) return '—';
    var d = new Date(n);
    if (isNaN(d.getTime())) return '—';
    return pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function fmtWhenFull(ts) {
    var n = safeInt(ts, 0);
    if (n <= 0) return '时间未知';
    var d = new Date(n);
    if (isNaN(d.getTime())) return '时间未知';
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' +
      pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds());
  }

  function outcomeFor(rec) {
    if (rec.winner === 0) return { key: 'win', label: '胜利' };
    if (rec.winner === 1) return { key: 'loss', label: '失败' };
    return { key: 'draw', label: rec.mode === 'zombie' ? '结束' : '平局' };
  }

  /* ------------------------------------------------------------- 存档结构 */

  function defaultStats() {
    return {
      version: SCHEMA_VERSION,
      totalKills: 0,
      totalDeaths: 0,
      totalWins: 0,
      totalMatches: 0,
      totalHeadshots: 0,
      shotsFired: 0,
      shotsHit: 0,
      totalPlayMs: 0,
      bestMatchKills: 0,
      bestStreak: 0,
      weaponKills: {},
      recentMatches: [],
      updatedAt: 0
    };
  }

  function sanitizeRecord(r) {
    if (!r || typeof r !== 'object' || Array.isArray(r)) return null;
    var at = safeInt(r.at, 0);
    if (at <= 0) return null;
    var kills = safeInt(r.kills, 0);
    var shotsFired = safeInt(r.shotsFired, 0);
    var topWeapon = safeId(r.topWeapon, 48);
    if (!isWeaponSource(topWeapon)) topWeapon = '';
    var w = Number(r.winner);
    return {
      at: at,
      mode: safeId(r.mode, 48),
      map: safeId(r.map, 48),
      winner: w === 0 ? 0 : w === 1 ? 1 : -1,
      kills: kills,
      deaths: safeInt(r.deaths, 0),
      headshots: Math.min(safeInt(r.headshots, 0), kills),
      durationMs: safeInt(r.durationMs, 0),
      shotsFired: shotsFired,
      shotsHit: Math.min(safeInt(r.shotsHit, 0), shotsFired),
      maxStreak: Math.min(safeInt(r.maxStreak, 0), kills),
      topWeapon: topWeapon
    };
  }

  function sanitizeStats(raw) {
    var d = defaultStats();
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return d;

    var numeric = [
      'totalKills', 'totalDeaths', 'totalWins', 'totalMatches', 'totalHeadshots',
      'shotsFired', 'shotsHit', 'totalPlayMs', 'bestMatchKills', 'bestStreak'
    ];
    for (var i = 0; i < numeric.length; i++) d[numeric[i]] = safeInt(raw[numeric[i]], 0);
    d.updatedAt = safeInt(raw.updatedAt, 0);

    if (raw.weaponKills && typeof raw.weaponKills === 'object' && !Array.isArray(raw.weaponKills)) {
      var entries = [];
      var keys = Object.keys(raw.weaponKills);
      for (var k = 0; k < keys.length; k++) {
        var id = safeId(keys[k], 48);
        if (!isWeaponSource(id)) continue;
        var count = safeInt(raw.weaponKills[keys[k]], 0);
        if (count > 0) entries.push([id, count]);
      }
      entries.sort(function (a, b) {
        return b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
      });
      for (var e = 0; e < entries.length && e < MAX_WEAPONS; e++) {
        var wid = entries[e][0];
        d.weaponKills[wid] = safeInt(d.weaponKills[wid], 0) + entries[e][1];
      }
    }

    if (Array.isArray(raw.recentMatches)) {
      var seen = 0;
      for (var j = 0; j < raw.recentMatches.length && seen < MAX_RECENT; j++) {
        var rec = sanitizeRecord(raw.recentMatches[j]);
        if (!rec) continue;
        d.recentMatches.push(rec);
        seen++;
      }
      d.recentMatches.sort(function (a, b) { return b.at - a.at; });
    }

    d.totalWins = Math.min(d.totalWins, d.totalMatches);
    d.totalHeadshots = Math.min(d.totalHeadshots, d.totalKills);
    d.shotsHit = Math.min(d.shotsHit, d.shotsFired);
    d.bestMatchKills = Math.min(d.bestMatchKills, d.totalKills);
    d.bestStreak = Math.min(d.bestStreak, d.totalKills);
    d.version = SCHEMA_VERSION;
    return d;
  }

  function loadStats() {
    try {
      var rawText = window.localStorage.getItem(STORAGE_KEY);
      if (!rawText) return defaultStats();
      return sanitizeStats(JSON.parse(rawText));
    } catch (e) {
      warnOnce('load', '读取本地战绩失败，已从空记录开始', e);
      return defaultStats();
    }
  }

  var stats = loadStats();

  function saveStats() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stats));
    } catch (e) {
      warnOnce('save', '写入本地战绩失败（统计仍保留在本次会话内存中）', e);
    }
  }

  function copyWeaponKills(src) {
    var out = {};
    var keys = Object.keys(src || {});
    for (var i = 0; i < keys.length; i++) out[keys[i]] = safeInt(src[keys[i]], 0);
    return out;
  }

  function copyRecord(r) {
    return {
      at: r.at, mode: r.mode, map: r.map, winner: r.winner,
      kills: r.kills, deaths: r.deaths, headshots: r.headshots,
      durationMs: r.durationMs, shotsFired: r.shotsFired, shotsHit: r.shotsHit,
      maxStreak: r.maxStreak, topWeapon: r.topWeapon
    };
  }

  function getStats() {
    var s = stats;
    var ranking = [];
    var wkeys = Object.keys(s.weaponKills);
    for (var i = 0; i < wkeys.length; i++) {
      var id = wkeys[i];
      var kills = safeInt(s.weaponKills[id], 0);
      if (kills <= 0) continue;
      ranking.push({
        id: id,
        name: weaponLabel(id),
        kills: kills,
        share: s.totalKills > 0 ? roundTo(kills / s.totalKills * 100, 1) : 0
      });
    }
    ranking.sort(function (a, b) {
      return b.kills - a.kills || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    });

    var recent = [];
    for (var j = 0; j < s.recentMatches.length; j++) recent.push(copyRecord(s.recentMatches[j]));

    return {
      version: SCHEMA_VERSION,
      totalKills: s.totalKills,
      totalDeaths: s.totalDeaths,
      kd: roundTo(s.totalKills / Math.max(1, s.totalDeaths), 2),
      totalWins: s.totalWins,
      totalMatches: s.totalMatches,
      winRate: s.totalMatches > 0 ? roundTo(s.totalWins / s.totalMatches * 100, 1) : 0,
      totalHeadshots: s.totalHeadshots,
      headshotRate: s.totalKills > 0 ? roundTo(s.totalHeadshots / s.totalKills * 100, 1) : 0,
      shotsFired: s.shotsFired,
      shotsHit: s.shotsHit,
      accuracy: s.shotsFired > 0 ? roundTo(s.shotsHit / s.shotsFired * 100, 1) : 0,
      totalPlayMs: s.totalPlayMs,
      bestMatchKills: s.bestMatchKills,
      bestStreak: s.bestStreak,
      weaponKills: copyWeaponKills(s.weaponKills),
      weaponRanking: ranking,
      recentMatches: recent,
      updatedAt: s.updatedAt
    };
  }

  /* ------------------------------------------------------------- 对局追踪 */

  var activeMatch = null;

  function nowMs() {
    try {
      if (window.performance && typeof window.performance.now === 'function') {
        var t = window.performance.now();
        if (typeof t === 'number' && isFinite(t)) return t;
      }
    } catch (e) { }
    return Date.now();
  }

  function readMatchIds(payload) {
    var p = payload || {};
    var mode = safeId(p.mode, 48);
    var map = safeId(p.map, 48);
    if (!mode || !map) {
      try {
        var gm = window.GAME && window.GAME.match;
        if (!mode && gm && gm.mode) mode = safeId(gm.mode, 48);
        if (!map && gm && gm.map) map = safeId(gm.map, 48);
      } catch (e) { }
    }
    return { mode: mode, map: map };
  }

  function createActiveMatch(payload) {
    var ids = readMatchIds(payload);
    return {
      startedAt: nowMs(),
      mode: ids.mode,
      map: ids.map,
      kills: 0,
      deaths: 0,
      headshots: 0,
      streak: 0,
      maxStreak: 0,
      shotsFired: 0,
      shotsHit: 0,
      weaponKills: {}
    };
  }

  function readPlayerBestStreak() {
    try {
      var p = window.GAME && window.GAME.player;
      return p ? safeInt(p.bestStreak, 0) : 0;
    } catch (e) { return 0; }
  }

  function topWeaponOf(weaponKills) {
    var best = '', bestKills = 0;
    var keys = Object.keys(weaponKills || {});
    for (var i = 0; i < keys.length; i++) {
      var count = safeInt(weaponKills[keys[i]], 0);
      if (count > bestKills) {
        best = keys[i];
        bestKills = count;
      }
    }
    return best;
  }

  function onMatchStart(payload) {
    try {
      activeMatch = createActiveMatch(payload);
      if (isOpen()) closePanel();
    } catch (e) {
      warnOnce('matchStart', 'matchStart 处理失败', e);
    }
  }

  function onKill(ev) {
    try {
      if (!activeMatch || !ev) return;
      var killer = ev.killer;
      if (!killer || killer.isPlayer !== true) return;
      if (ev.victim && ev.victim === killer) return;

      var a = activeMatch;
      a.kills += 1;
      if (ev.headshot) a.headshots += 1;

      var wid = safeId(ev.weapon, 48);
      if (isWeaponSource(wid)) {
        a.weaponKills[wid] = safeInt(a.weaponKills[wid], 0) + 1;
      }

      var streak = 0;
      try { streak = safeInt(killer.killstreak, 0); } catch (e2) { streak = 0; }
      if (streak <= 0) streak = (a.streak || 0) + 1;
      a.streak = streak;
      if (streak > a.maxStreak) a.maxStreak = streak;
    } catch (e) {
      warnOnce('kill', 'kill 处理失败', e);
    }
  }

  function onDeath(ev) {
    try {
      if (!activeMatch || !ev) return;
      var victim = ev.victim;
      if (!victim || victim.isPlayer !== true) return;
      activeMatch.deaths += 1;
      activeMatch.streak = 0;
    } catch (e) {
      warnOnce('death', 'death 处理失败', e);
    }
  }

  function onFire(ev) {
    try {
      if (!activeMatch || !ev) return;
      activeMatch.shotsFired += 1;
      if (ev.hit) activeMatch.shotsHit += 1;
    } catch (e) {
      warnOnce('fire', 'fire 处理失败', e);
    }
  }

  function onMatchEnd(payload) {
    try {
      if (!activeMatch) return; // 没有配对的 matchStart，或重复 matchEnd
      var a = activeMatch;
      activeMatch = null;
      var p = payload || {};
      if (p.aborted) return; // 中途退出：整场不提交，与核心生涯一致

      var kills = safeInt(p.kills, a.kills);
      var deaths = safeInt(p.deaths, a.deaths);
      var headshots = Math.min(safeInt(p.headshots, a.headshots), kills);
      var shotsFired = safeInt(a.shotsFired, 0);
      var shotsHit = Math.min(safeInt(a.shotsHit, 0), shotsFired);
      var durationMs = safeInt(Math.max(0, Math.round(nowMs() - a.startedAt)), 0);
      var ids = readMatchIds(p);
      var mode = ids.mode || a.mode;
      var map = ids.map || a.map;
      var maxStreak = Math.min(kills, Math.max(safeInt(a.maxStreak, 0), readPlayerBestStreak()));
      var winRaw = Number(p.winner);
      var winner = winRaw === 0 ? 0 : winRaw === 1 ? 1 : -1;
      var isWin = winner === 0;

      stats.totalMatches += 1;
      stats.totalKills += kills;
      stats.totalDeaths += deaths;
      if (isWin) stats.totalWins += 1;
      stats.totalHeadshots += headshots;
      stats.shotsFired += shotsFired;
      stats.shotsHit += shotsHit;
      stats.totalPlayMs += durationMs;
      if (kills > stats.bestMatchKills) stats.bestMatchKills = kills;
      if (maxStreak > stats.bestStreak) stats.bestStreak = maxStreak;

      var wkeys = Object.keys(a.weaponKills || {});
      for (var i = 0; i < wkeys.length; i++) {
        var wid = wkeys[i];
        if (!isWeaponSource(wid)) continue;
        stats.weaponKills[wid] = safeInt(stats.weaponKills[wid], 0) + safeInt(a.weaponKills[wid], 0);
      }

      var rec = {
        at: Date.now(),
        mode: mode,
        map: map,
        winner: winner,
        kills: kills,
        deaths: deaths,
        headshots: headshots,
        durationMs: durationMs,
        shotsFired: shotsFired,
        shotsHit: shotsHit,
        maxStreak: maxStreak,
        topWeapon: topWeaponOf(a.weaponKills)
      };
      stats.recentMatches.unshift(rec);
      if (stats.recentMatches.length > MAX_RECENT) stats.recentMatches.length = MAX_RECENT;
      stats.updatedAt = Date.now();

      saveStats();
      if (isOpen()) {
        renderPanel();
        setFootNote(DEFAULT_NOTE, false);
      }
    } catch (e) {
      warnOnce('matchEnd', 'matchEnd 处理失败', e);
    }
  }

  function resetStats() {
    stats = defaultStats();
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch (e) {
      warnOnce('reset', '清除本地战绩失败', e);
    }
    activeMatch = null; // 丢弃/中止当前尚未结算的临时统计
    if (isOpen()) {
      renderPanel();
      setFootNote('生涯战绩已清零，可重新开始记录。', true);
    }
    return getStats();
  }

  /* ---------------------------------------------------------------- DOM */

  var STYLE_ID = 'v21st-style';
  var overlay = null, panelEl = null, bodyEl = null, statsEl = null;
  var headMatchesEl = null, headWinrateEl = null;
  var weaponsListEl = null, weaponFootEl = null, matchesListEl = null;
  var footNoteEl = null, closeBtn = null, resetBtn = null, doneBtn = null;
  var lastFocus = null;
  var keysBound = false;

  function makeEl(tag, cls, text) {
    var el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined && text !== null) el.textContent = String(text);
    return el;
  }

  function appendText(parent, text) {
    parent.appendChild(document.createTextNode(String(text)));
  }

  function sectionTitle(zh, en) {
    var t = makeEl('h3', 'v21st-section-title');
    t.appendChild(makeEl('span', '', zh));
    t.appendChild(makeEl('em', '', en));
    return t;
  }

  var PANEL_CSS = [
    '#v21-stats-overlay {',
    '  --v21st-orange: var(--exp-orange, #f5a623);',
    '  --v21st-orange-2: var(--exp-orange-2, #ffc76a);',
    '  --v21st-lime: var(--exp-lime, #d6ff64);',
    '  --v21st-text: var(--exp-text, #e8eef6);',
    '  --v21st-muted: var(--exp-muted, #7d8899);',
    '  --v21st-line: rgba(255, 255, 255, .1);',
    '  position: fixed; top: 0; right: 0; bottom: 0; left: 0; z-index: 9100;',
    '  display: flex; align-items: center; justify-content: center; padding: 18px;',
    '  box-sizing: border-box; background: rgba(4, 6, 9, .82);',
    '  -webkit-backdrop-filter: blur(6px); backdrop-filter: blur(6px);',
    '  color: var(--v21st-text); font-size: 13px; line-height: 1.5; text-align: left;',
    '  -webkit-tap-highlight-color: transparent;',
    '}',
    '#v21-stats-overlay.v21st-hidden { display: none !important; }',
    '#v21-stats-overlay *, #v21-stats-overlay *::before, #v21-stats-overlay *::after { box-sizing: border-box; }',
    '#v21-stats-overlay button { font-family: inherit; }',
    '#v21-stats-overlay button:focus-visible { outline: 1px solid var(--v21st-lime); outline-offset: 2px; }',
    '#v21-stats-overlay .v21st-panel {',
    '  position: relative; width: min(1180px, 100%); max-height: calc(100vh - 36px);',
    '  max-height: calc(100dvh - 36px); min-height: 0; display: flex; flex-direction: column;',
    '  background: radial-gradient(120% 90% at 78% 6%, rgba(245, 166, 35, .12), transparent 58%),',
    '    linear-gradient(180deg, #10151d 0%, #0a0d12 100%);',
    '  border: 1px solid var(--v21st-line); box-shadow: 0 24px 70px rgba(0, 0, 0, .65);',
    '  animation: v21st-panel-in .22s cubic-bezier(.2, .8, .3, 1) both;',
    '}',
    '#v21-stats-overlay .v21st-panel::before {',
    '  content: ""; position: absolute; left: 0; top: 0; width: 168px; height: 3px;',
    '  background: linear-gradient(90deg, var(--v21st-orange), transparent); pointer-events: none;',
    '}',
    '#v21-stats-overlay .v21st-head {',
    '  flex: 0 0 auto; display: flex; align-items: center; gap: 16px;',
    '  padding: 14px 20px 12px; border-bottom: 1px solid var(--v21st-line);',
    '}',
    '#v21-stats-overlay .v21st-title { display: flex; flex-direction: column; gap: 2px; min-width: 0; }',
    '#v21-stats-overlay .v21st-title small {',
    '  font-size: 10px; letter-spacing: 3px; color: var(--v21st-muted); text-transform: uppercase;',
    '  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;',
    '}',
    '#v21-stats-overlay .v21st-title b {',
    '  margin: 0; font-size: 21px; letter-spacing: 2px; color: var(--v21st-text);',
    '  font-weight: 700; white-space: nowrap; line-height: 1.25;',
    '}',
    '#v21-stats-overlay .v21st-head-meta { margin-left: auto; display: flex; gap: 8px; align-items: center; flex: 0 0 auto; }',
    '#v21-stats-overlay .v21st-head-meta > span {',
    '  display: inline-flex; align-items: baseline; gap: 5px; padding: 6px 11px;',
    '  background: rgba(255, 255, 255, .05); border: 1px solid var(--v21st-line);',
    '  color: var(--v21st-muted); font-size: 10px; letter-spacing: 1px; white-space: nowrap;',
    '}',
    '#v21-stats-overlay .v21st-head-meta b { font-size: 14px; color: var(--v21st-lime); font-variant-numeric: tabular-nums; }',
    '#v21-stats-overlay .v21st-head-meta .v21st-chip-orange b { color: var(--v21st-orange-2); }',
    '#v21-stats-overlay .v21st-x {',
    '  flex: 0 0 auto; width: 38px; height: 38px; display: flex; align-items: center; justify-content: center;',
    '  padding: 0; font-size: 16px; color: var(--v21st-muted); background: rgba(255, 255, 255, .06);',
    '  border: 1px solid var(--v21st-line); cursor: pointer; transition: .14s;',
    '}',
    '#v21-stats-overlay .v21st-x:hover { color: #fff; background: rgba(255, 80, 80, .22); border-color: rgba(255, 90, 90, .5); }',
    '#v21-stats-overlay .v21st-body {',
    '  flex: 1 1 auto; min-height: 0; overflow-y: auto; overflow-x: hidden;',
    '  padding: 16px 20px 22px; -webkit-overflow-scrolling: touch; overscroll-behavior: contain;',
    '}',
    '#v21-stats-overlay .v21st-body::-webkit-scrollbar { width: 8px; }',
    '#v21-stats-overlay .v21st-body::-webkit-scrollbar-thumb { background: rgba(255, 255, 255, .16); }',
    '#v21-stats-overlay .v21st-body::-webkit-scrollbar-track { background: transparent; }',
    '#v21-stats-overlay .v21st-section-title {',
    '  display: flex; align-items: baseline; gap: 10px; margin: 0 0 12px; padding: 0;',
    '  font-size: 13px; line-height: 1.4; letter-spacing: 2px; color: #cfd8e4; font-weight: 600;',
    '}',
    '#v21-stats-overlay .v21st-section-title em {',
    '  font-style: normal; font-size: 10px; font-weight: 400; letter-spacing: 1px; color: var(--v21st-muted);',
    '}',
    '#v21-stats-overlay .v21st-stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }',
    '#v21-stats-overlay .v21st-stat {',
    '  position: relative; min-width: 0; padding: 13px 14px 12px; overflow: hidden;',
    '  background: linear-gradient(180deg, rgba(255, 255, 255, .055), rgba(255, 255, 255, .015));',
    '  border: 1px solid var(--v21st-line); transition: border-color .16s ease, transform .16s ease;',
    '  animation: v21st-card-in .3s cubic-bezier(.2, .8, .3, 1) both;',
    '}',
    '#v21-stats-overlay .v21st-stat::after {',
    '  content: ""; position: absolute; left: 0; top: 0; width: 2px; height: 100%;',
    '  background: linear-gradient(180deg, var(--v21st-lime), transparent); opacity: .55;',
    '}',
    '#v21-stats-overlay .v21st-stat.is-orange::after { background: linear-gradient(180deg, var(--v21st-orange), transparent); }',
    '#v21-stats-overlay .v21st-stat:hover { border-color: rgba(245, 166, 35, .45); transform: translateY(-2px); }',
    '#v21-stats-overlay .v21st-stat:nth-child(1) { animation-delay: .01s; }',
    '#v21-stats-overlay .v21st-stat:nth-child(2) { animation-delay: .035s; }',
    '#v21-stats-overlay .v21st-stat:nth-child(3) { animation-delay: .06s; }',
    '#v21-stats-overlay .v21st-stat:nth-child(4) { animation-delay: .085s; }',
    '#v21-stats-overlay .v21st-stat:nth-child(5) { animation-delay: .11s; }',
    '#v21-stats-overlay .v21st-stat:nth-child(6) { animation-delay: .135s; }',
    '#v21-stats-overlay .v21st-stat:nth-child(7) { animation-delay: .16s; }',
    '#v21-stats-overlay .v21st-stat:nth-child(8) { animation-delay: .185s; }',
    '#v21-stats-overlay .v21st-stat-top { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }',
    '#v21-stats-overlay .v21st-stat-top span { font-size: 11px; letter-spacing: 1px; color: #cfd8e4; white-space: nowrap; }',
    '#v21-stats-overlay .v21st-stat-top em {',
    '  font-style: normal; font-size: 9px; letter-spacing: 1.2px; color: var(--v21st-muted);',
    '  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;',
    '}',
    '#v21-stats-overlay .v21st-stat-val {',
    '  display: block; margin-top: 5px; font-size: clamp(22px, 2.2vw, 28px); line-height: 1.15;',
    '  font-weight: 700; letter-spacing: .5px; color: var(--v21st-lime);',
    '  font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;',
    '}',
    '#v21-stats-overlay .v21st-stat.is-orange .v21st-stat-val { color: var(--v21st-orange-2); }',
    '#v21-stats-overlay .v21st-stat-sub {',
    '  display: block; margin-top: 5px; font-size: 10px; line-height: 1.45;',
    '  color: var(--v21st-muted); overflow-wrap: anywhere;',
    '}',
    '#v21-stats-overlay .v21st-columns {',
    '  display: grid; grid-template-columns: minmax(280px, .85fr) minmax(0, 1.45fr);',
    '  gap: 14px; align-items: start; margin-top: 20px;',
    '}',
    '#v21-stats-overlay .v21st-block {',
    '  min-width: 0; padding: 14px 14px 12px; border: 1px solid var(--v21st-line);',
    '  background: rgba(255, 255, 255, .022);',
    '}',
    '#v21-stats-overlay .v21st-block .v21st-section-title { margin-bottom: 11px; }',
    '#v21-stats-overlay .v21st-wrow {',
    '  display: flex; align-items: center; gap: 10px; padding: 8px 0;',
    '  border-bottom: 1px solid rgba(255, 255, 255, .055); animation: v21st-row-in .26s ease both;',
    '}',
    '#v21-stats-overlay .v21st-wrank {',
    '  flex: 0 0 auto; width: 24px; font-size: 15px; font-weight: 700;',
    '  color: var(--v21st-muted); font-variant-numeric: tabular-nums;',
    '}',
    '#v21-stats-overlay .v21st-wrow:nth-child(1) .v21st-wrank { color: #ffd451; }',
    '#v21-stats-overlay .v21st-wrow:nth-child(2) .v21st-wrank { color: #cfd8e4; }',
    '#v21-stats-overlay .v21st-wrow:nth-child(3) .v21st-wrank { color: #d99456; }',
    '#v21-stats-overlay .v21st-wmain { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 6px; }',
    '#v21-stats-overlay .v21st-wline { display: flex; align-items: baseline; justify-content: space-between; gap: 9px; }',
    '#v21-stats-overlay .v21st-wname {',
    '  min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;',
    '  font-size: 12.5px; font-weight: 600; letter-spacing: .4px; color: var(--v21st-text);',
    '}',
    '#v21-stats-overlay .v21st-wkills { flex: 0 0 auto; font-size: 11px; color: var(--v21st-orange-2); font-variant-numeric: tabular-nums; white-space: nowrap; }',
    '#v21-stats-overlay .v21st-track { height: 4px; background: rgba(255, 255, 255, .09); overflow: hidden; }',
    '#v21-stats-overlay .v21st-track i {',
    '  display: block; height: 100%; width: 0; transform-origin: left center;',
    '  background: linear-gradient(90deg, var(--v21st-orange), var(--v21st-lime));',
    '  animation: v21st-bar-in .38s ease both;',
    '}',
    '#v21-stats-overlay .v21st-block-foot {',
    '  margin-top: 9px; padding-top: 8px; border-top: 1px solid rgba(255, 255, 255, .055);',
    '  font-size: 10px; line-height: 1.55; color: var(--v21st-muted); overflow-wrap: anywhere;',
    '}',
    '#v21-stats-overlay .v21st-empty {',
    '  padding: 18px 12px; border: 1px dashed rgba(255, 255, 255, .12);',
    '  text-align: center; color: var(--v21st-muted); font-size: 11px; line-height: 1.7;',
    '}',
    '#v21-stats-overlay .v21st-empty b { display: block; margin-bottom: 3px; color: #cfd8e4; font-size: 12px; letter-spacing: 1px; font-weight: 600; }',
    '#v21-stats-overlay .v21st-match {',
    '  display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 11px;',
    '  padding: 10px 2px; border-bottom: 1px solid rgba(255, 255, 255, .055); animation: v21st-row-in .26s ease both;',
    '}',
    '#v21-stats-overlay .v21st-match:last-child { border-bottom: 0; }',
    '#v21-stats-overlay .v21st-outcome {',
    '  display: inline-flex; align-items: center; justify-content: center; min-width: 42px; padding: 4px 7px;',
    '  font-size: 11px; font-weight: 700; letter-spacing: 1px; white-space: nowrap; border: 1px solid transparent;',
    '}',
    '#v21-stats-overlay .v21st-outcome.win { color: #10150a; background: var(--v21st-lime); border-color: rgba(214, 255, 100, .6); }',
    '#v21-stats-overlay .v21st-outcome.loss { color: #ff8f8f; background: rgba(255, 80, 80, .14); border-color: rgba(255, 90, 90, .4); }',
    '#v21-stats-overlay .v21st-outcome.draw { color: #cfd8e4; background: rgba(255, 255, 255, .08); border-color: var(--v21st-line); }',
    '#v21-stats-overlay .v21st-mmain { min-width: 0; }',
    '#v21-stats-overlay .v21st-mtitle { display: flex; align-items: baseline; flex-wrap: wrap; gap: 5px; font-size: 12.5px; color: var(--v21st-text); }',
    '#v21-stats-overlay .v21st-mtitle b { font-weight: 600; }',
    '#v21-stats-overlay .v21st-mtitle span { color: var(--v21st-muted); }',
    '#v21-stats-overlay .v21st-mmeta { margin-top: 3px; color: var(--v21st-muted); font-size: 10px; line-height: 1.55; overflow-wrap: anywhere; }',
    '#v21-stats-overlay .v21st-mkills { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }',
    '#v21-stats-overlay .v21st-mkills b { display: block; color: var(--v21st-lime); font-size: 19px; line-height: 1.1; }',
    '#v21-stats-overlay .v21st-mkills small { display: block; font-size: 9px; letter-spacing: 1px; color: var(--v21st-muted); }',
    '#v21-stats-overlay .v21st-foot {',
    '  flex: 0 0 auto; display: flex; flex-wrap: wrap; align-items: center; gap: 8px;',
    '  padding: 10px 20px 12px; border-top: 1px solid var(--v21st-line);',
    '}',
    '#v21-stats-overlay .v21st-foot-note {',
    '  flex: 1 1 260px; min-width: 0; font-size: 10px; line-height: 1.55; letter-spacing: .4px;',
    '  color: var(--v21st-muted); overflow-wrap: anywhere;',
    '}',
    '#v21-stats-overlay .v21st-foot-note.is-ok { color: var(--v21st-lime); }',
    '#v21-stats-overlay .v21st-btn {',
    '  padding: 7px 15px; border: 0; background: var(--v21st-orange); color: #12160f;',
    '  font-size: 12px; font-weight: 700; letter-spacing: 1px; cursor: pointer; white-space: nowrap;',
    '  transition: transform .1s ease, background .14s ease;',
    '}',
    '#v21-stats-overlay .v21st-btn:hover { background: var(--v21st-orange-2); }',
    '#v21-stats-overlay .v21st-btn:active { transform: scale(.96); }',
    '#v21-stats-overlay .v21st-btn.ghost { background: rgba(255, 255, 255, .08); color: var(--v21st-text); border: 1px solid var(--v21st-line); }',
    '#v21-stats-overlay .v21st-btn.ghost:hover { background: rgba(255, 255, 255, .16); }',
    '#v21-stats-overlay .v21st-btn.danger { background: rgba(255, 80, 80, .18); color: #ff8f8f; border: 1px solid rgba(255, 90, 90, .4); }',
    '#v21-stats-overlay .v21st-btn.danger:hover { background: rgba(255, 80, 80, .3); }',
    '@keyframes v21st-panel-in { from { opacity: 0; transform: translateY(10px) scale(.985); } to { opacity: 1; transform: translateY(0) scale(1); } }',
    '@keyframes v21st-card-in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }',
    '@keyframes v21st-row-in { from { opacity: 0; transform: translateX(-6px); } to { opacity: 1; transform: translateX(0); } }',
    '@keyframes v21st-bar-in { from { transform: scaleX(0); } to { transform: scaleX(1); } }',
    '@media (max-width: 860px) {',
    '  #v21-stats-overlay .v21st-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }',
    '}',
    '@media (max-width: 760px) {',
    '  #v21-stats-overlay .v21st-columns { grid-template-columns: minmax(0, 1fr); }',
    '}',
    '@media (max-width: 560px) {',
    '  #v21-stats-overlay .v21st-head { flex-wrap: wrap; gap: 10px; }',
    '  #v21-stats-overlay .v21st-head-meta { order: 3; width: 100%; margin-left: 0; }',
    '  #v21-stats-overlay .v21st-x { margin-left: auto; }',
    '}',
    '@media (max-width: 520px) {',
    '  #v21-stats-overlay { padding: 8px; }',
    '  #v21-stats-overlay .v21st-panel { max-height: calc(100vh - 16px); max-height: calc(100dvh - 16px); }',
    '  #v21-stats-overlay .v21st-head { padding: 11px 12px 9px; }',
    '  #v21-stats-overlay .v21st-title b { font-size: 18px; }',
    '  #v21-stats-overlay .v21st-title small { font-size: 9px; letter-spacing: 1.8px; }',
    '  #v21-stats-overlay .v21st-head-meta > span { padding: 4px 8px; }',
    '  #v21-stats-overlay .v21st-body { padding: 12px 12px 16px; }',
    '  #v21-stats-overlay .v21st-block { padding: 12px 10px 10px; }',
    '  #v21-stats-overlay .v21st-foot { padding: 9px 12px 10px; }',
    '}',
    '@media (max-height: 560px) {',
    '  #v21-stats-overlay { padding: 8px; }',
    '  #v21-stats-overlay .v21st-panel { max-height: calc(100vh - 16px); max-height: calc(100dvh - 16px); }',
    '  #v21-stats-overlay .v21st-head { padding: 8px 13px 7px; gap: 10px; }',
    '  #v21-stats-overlay .v21st-title small { display: none; }',
    '  #v21-stats-overlay .v21st-title b { font-size: 17px; }',
    '  #v21-stats-overlay .v21st-body { padding: 10px 13px 14px; }',
    '  #v21-stats-overlay .v21st-stat { padding: 8px 10px; }',
    '  #v21-stats-overlay .v21st-stat-val { font-size: 21px; margin-top: 3px; }',
    '  #v21-stats-overlay .v21st-stat-sub { margin-top: 3px; }',
    '  #v21-stats-overlay .v21st-columns { margin-top: 14px; gap: 10px; }',
    '  #v21-stats-overlay .v21st-block { padding: 11px 11px 9px; }',
    '  #v21-stats-overlay .v21st-foot { padding: 7px 13px 8px; }',
    '  #v21-stats-overlay .v21st-match { padding: 8px 2px; }',
    '}',
    '@media (prefers-reduced-motion: reduce) {',
    '  #v21-stats-overlay *, #v21-stats-overlay *::before, #v21-stats-overlay *::after { animation: none !important; transition: none !important; }',
    '}'
  ].join('\n');

  function ensureStyle() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.type = 'text/css';
    style.appendChild(document.createTextNode(PANEL_CSS));
    var host = document.head || document.documentElement || document.body;
    if (host) host.appendChild(style);
  }

  function buildPanel() {
    if (overlay && overlay.parentNode) return;
    ensureStyle();

    overlay = makeEl('div', 'v21st-overlay v21st-hidden');
    overlay.id = 'v21-stats-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'v21st-title');
    overlay.setAttribute('aria-hidden', 'true');

    panelEl = makeEl('div', 'v21st-panel');
    overlay.appendChild(panelEl);

    /* 头部 */
    var head = makeEl('header', 'v21st-head');
    var title = makeEl('div', 'v21st-title');
    title.appendChild(makeEl('small', '', 'SERVICE RECORD // 苍鹰 01'));
    var titleB = makeEl('b', '', '生涯战绩');
    titleB.id = 'v21st-title';
    title.appendChild(titleB);
    head.appendChild(title);

    var meta = makeEl('div', 'v21st-head-meta');
    var chipMatches = makeEl('span', '');
    appendText(chipMatches, '已结算 ');
    headMatchesEl = makeEl('b', '', '0');
    headMatchesEl.id = 'v21st-head-matches';
    chipMatches.appendChild(headMatchesEl);
    appendText(chipMatches, ' 场');
    meta.appendChild(chipMatches);

    var chipWin = makeEl('span', 'v21st-chip-orange');
    appendText(chipWin, '胜率 ');
    headWinrateEl = makeEl('b', '', '0.0%');
    headWinrateEl.id = 'v21st-head-winrate';
    chipWin.appendChild(headWinrateEl);
    meta.appendChild(chipWin);
    head.appendChild(meta);

    closeBtn = makeEl('button', 'v21st-x', '✕');
    closeBtn.type = 'button';
    closeBtn.id = 'v21st-close';
    closeBtn.setAttribute('aria-label', '关闭生涯战绩');
    head.appendChild(closeBtn);
    panelEl.appendChild(head);

    /* 主体 */
    bodyEl = makeEl('div', 'v21st-body');
    bodyEl.id = 'v21st-body';

    var overview = makeEl('section', 'v21st-overview');
    overview.appendChild(sectionTitle('作战总览', 'COMBAT OVERVIEW'));
    statsEl = makeEl('div', 'v21st-stats');
    statsEl.id = 'v21st-stats';
    overview.appendChild(statsEl);
    bodyEl.appendChild(overview);

    var columns = makeEl('div', 'v21st-columns');

    var weaponBlock = makeEl('section', 'v21st-block v21st-block-weapons');
    weaponBlock.appendChild(sectionTitle('常用武器', 'TOP 5 · WEAPON KILLS'));
    weaponsListEl = makeEl('div', 'v21st-weapons');
    weaponsListEl.id = 'v21st-weapons-list';
    weaponBlock.appendChild(weaponsListEl);
    weaponFootEl = makeEl('div', 'v21st-block-foot', '');
    weaponBlock.appendChild(weaponFootEl);
    columns.appendChild(weaponBlock);

    var recentBlock = makeEl('section', 'v21st-block v21st-block-recent');
    recentBlock.appendChild(sectionTitle('最近对局', 'RECENT MATCHES'));
    matchesListEl = makeEl('div', 'v21st-matches');
    matchesListEl.id = 'v21st-matches-list';
    recentBlock.appendChild(matchesListEl);
    columns.appendChild(recentBlock);

    bodyEl.appendChild(columns);
    panelEl.appendChild(bodyEl);

    /* 底部 */
    var foot = makeEl('footer', 'v21st-foot');
    footNoteEl = makeEl('span', 'v21st-foot-note', DEFAULT_NOTE);
    footNoteEl.id = 'v21st-note';
    resetBtn = makeEl('button', 'v21st-btn danger', '重置战绩');
    resetBtn.type = 'button';
    resetBtn.id = 'v21st-reset';
    doneBtn = makeEl('button', 'v21st-btn ghost', '关闭');
    doneBtn.type = 'button';
    doneBtn.id = 'v21st-done';
    foot.appendChild(footNoteEl);
    foot.appendChild(resetBtn);
    foot.appendChild(doneBtn);
    panelEl.appendChild(foot);

    closeBtn.addEventListener('click', closePanel);
    doneBtn.addEventListener('click', closePanel);
    resetBtn.addEventListener('click', onResetClick);
    overlay.addEventListener('click', function (e) {
      if (e.target === overlay) closePanel();
    });

    var host = document.body || document.documentElement;
    if (!host) throw new Error('document.body unavailable');
    host.appendChild(overlay);
  }

  function setFootNote(text, ok) {
    if (!footNoteEl) return;
    footNoteEl.textContent = text;
    if (ok) footNoteEl.classList.add('is-ok');
    else footNoteEl.classList.remove('is-ok');
  }

  function appendEmpty(container, title, desc) {
    var box = makeEl('div', 'v21st-empty');
    box.appendChild(makeEl('b', '', title));
    box.appendChild(document.createTextNode(desc));
    container.appendChild(box);
  }

  function renderCards(s) {
    statsEl.textContent = '';
    var cards = [
      {
        label: '总击杀', code: 'KILLS', value: fmtInt(s.totalKills),
        sub: '累计所有伤害来源', orange: false
      },
      {
        label: 'K/D', code: 'RATIO', value: s.kd.toFixed(2),
        sub: '击杀 ' + fmtInt(s.totalKills) + ' / 死亡 ' + fmtInt(s.totalDeaths), orange: true
      },
      {
        label: '胜率', code: 'WIN RATE', value: fmtPct(s.winRate),
        sub: fmtInt(s.totalWins) + ' 胜 / ' + fmtInt(s.totalMatches) + ' 场', orange: false
      },
      {
        label: '爆头率', code: 'HEADSHOT', value: fmtPct(s.headshotRate),
        sub: fmtInt(s.totalHeadshots) + ' 爆头 / ' + fmtInt(s.totalKills) + ' 击杀', orange: false
      },
      {
        label: '命中率', code: 'ACCURACY',
        value: s.shotsFired > 0 ? fmtPct(s.accuracy) : '—',
        sub: s.shotsFired > 0
          ? fmtInt(s.shotsHit) + ' 命中 / ' + fmtInt(s.shotsFired) + ' 射击'
          : '暂无常规枪械射击记录', orange: false
      },
      {
        label: '总游戏时长', code: 'PLAY TIME', value: fmtTotalTime(s.totalPlayMs),
        sub: 'matchStart → matchEnd 累计（含暂停）', orange: true
      },
      {
        label: '最高单场击杀', code: 'BEST MATCH', value: fmtInt(s.bestMatchKills),
        sub: '单场击杀峰值', orange: true
      },
      {
        label: '最高连杀', code: 'BEST STREAK', value: fmtInt(s.bestStreak),
        sub: '单局连续击倒峰值', orange: false
      }
    ];

    for (var i = 0; i < cards.length; i++) {
      var c = cards[i];
      var card = makeEl('div', 'v21st-stat' + (c.orange ? ' is-orange' : ''));
      var top = makeEl('div', 'v21st-stat-top');
      top.appendChild(makeEl('span', '', c.label));
      top.appendChild(makeEl('em', '', c.code));
      card.appendChild(top);
      card.appendChild(makeEl('b', 'v21st-stat-val', c.value));
      card.appendChild(makeEl('small', 'v21st-stat-sub', c.sub));
      statsEl.appendChild(card);
    }
  }

  function renderWeapons(s) {
    weaponsListEl.textContent = '';
    var rows = s.weaponRanking.slice(0, 5);
    if (!rows.length) {
      appendEmpty(weaponsListEl, '暂无武器击杀记录', '完成一场对局后，这里会列出最常用的武器。');
      weaponFootEl.textContent = '仅计武器击杀；手雷、连杀奖励、载具等非武器来源不计入排行。';
      return;
    }

    var max = rows[0].kills || 1;
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      var row = makeEl('div', 'v21st-wrow');
      row.title = weaponFullName(r.id) + ' · ' + fmtInt(r.kills) + ' 击杀';
      row.appendChild(makeEl('span', 'v21st-wrank', pad2(i + 1)));

      var main = makeEl('div', 'v21st-wmain');
      var line = makeEl('div', 'v21st-wline');
      line.appendChild(makeEl('b', 'v21st-wname', r.name));
      line.appendChild(makeEl('span', 'v21st-wkills', fmtInt(r.kills) + ' 击杀'));
      main.appendChild(line);

      var track = makeEl('div', 'v21st-track');
      track.setAttribute('role', 'progressbar');
      track.setAttribute('aria-label', r.name + ' 击杀数');
      track.setAttribute('aria-valuemin', '0');
      track.setAttribute('aria-valuemax', String(max));
      track.setAttribute('aria-valuenow', String(r.kills));
      var bar = makeEl('i', '');
      bar.style.width = Math.max(4, Math.round(r.kills / max * 100)) + '%';
      track.appendChild(bar);
      main.appendChild(track);

      row.appendChild(main);
      weaponsListEl.appendChild(row);
    }
    weaponFootEl.textContent = '共 ' + s.weaponRanking.length +
      ' 种武器有击杀记录；手雷 / 连杀奖励 / 载具等非武器来源不计入排行。';
  }

  function renderMatches(s) {
    matchesListEl.textContent = '';
    if (!s.recentMatches.length) {
      appendEmpty(matchesListEl, '还没有已结算对局', '完成一场对局后，这里会记录胜负、击杀、用时与命中率。');
      return;
    }

    for (var i = 0; i < s.recentMatches.length; i++) {
      var r = s.recentMatches[i];
      var out = outcomeFor(r);
      var row = makeEl('div', 'v21st-match');
      row.title = '对局结束：' + fmtWhenFull(r.at);
      row.appendChild(makeEl('span', 'v21st-outcome ' + out.key, out.label));

      var main = makeEl('div', 'v21st-mmain');
      var title = makeEl('div', 'v21st-mtitle');
      title.appendChild(makeEl('b', '', modeLabel(r.mode)));
      title.appendChild(makeEl('span', '', '· ' + mapLabel(r.map)));
      main.appendChild(title);

      var parts = [
        fmtWhen(r.at),
        '用时 ' + fmtDurationShort(r.durationMs),
        '死亡 ' + fmtInt(r.deaths),
        '爆头 ' + fmtInt(r.headshots)
      ];
      if (r.shotsFired > 0) parts.push('命中率 ' + fmtPct(r.shotsHit / r.shotsFired * 100));
      if (r.topWeapon) parts.push('主杀器 ' + weaponLabel(r.topWeapon));
      main.appendChild(makeEl('div', 'v21st-mmeta', parts.join(' · ')));

      row.appendChild(main);
      var kbox = makeEl('div', 'v21st-mkills');
      kbox.appendChild(makeEl('b', '', fmtInt(r.kills)));
      kbox.appendChild(makeEl('small', '', '击杀'));
      row.appendChild(kbox);
      matchesListEl.appendChild(row);
    }
  }

  function renderPanel() {
    if (!overlay) return;
    var s = getStats();
    headMatchesEl.textContent = fmtInt(s.totalMatches);
    headWinrateEl.textContent = fmtPct(s.winRate);
    renderCards(s);
    renderWeapons(s);
    renderMatches(s);
  }

  function isOpen() {
    return !!(overlay && overlay.parentNode && !overlay.classList.contains('v21st-hidden'));
  }

  function openPanel() {
    if (!initialized) {
      try { init(); } catch (e) { }
    }
    buildPanel();

    // 扩展面板若正打开，先让它关闭，避免叠层与 ESC 冲突
    try {
      var expOverlay = document.getElementById('exp-overlay');
      if (expOverlay && !expOverlay.classList.contains('exp-hidden') &&
          window.__EXP && typeof window.__EXP.close === 'function') {
        window.__EXP.close();
      }
    } catch (e) { }

    try {
      var active = document.activeElement;
      if (active && !(overlay.contains && overlay.contains(active))) lastFocus = active;
    } catch (e) { }

    setFootNote(DEFAULT_NOTE, false);
    renderPanel();
    overlay.classList.remove('v21st-hidden');
    overlay.setAttribute('aria-hidden', 'false');
    try {
      if (closeBtn && typeof closeBtn.focus === 'function') closeBtn.focus();
    } catch (e) { }
    return true;
  }

  function closePanel() {
    if (!overlay || overlay.classList.contains('v21st-hidden')) return;
    overlay.classList.add('v21st-hidden');
    overlay.setAttribute('aria-hidden', 'true');
    try {
      if (lastFocus && typeof lastFocus.focus === 'function' &&
          !(overlay.contains && overlay.contains(lastFocus))) {
        lastFocus.focus();
      }
    } catch (e) { }
    lastFocus = null;
  }

  function getFocusable() {
    var list = [];
    try {
      if (overlay && overlay.querySelectorAll) {
        var nodes = overlay.querySelectorAll('button');
        for (var i = 0; i < nodes.length; i++) if (!nodes[i].disabled) list.push(nodes[i]);
      }
    } catch (e) { }
    if (!list.length) {
      var fallback = [closeBtn, resetBtn, doneBtn];
      for (var j = 0; j < fallback.length; j++) if (fallback[j] && !fallback[j].disabled) list.push(fallback[j]);
    }
    return list;
  }

  function onResetClick() {
    try {
      if (typeof window.confirm !== 'function') return;
      if (!window.confirm('确定要清空生涯战绩吗？此操作不可恢复，不影响军衔、金币与已购物品。')) return;
    } catch (e) { return; }
    resetStats();
  }

  function onKeydown(e) {
    if (!isOpen() || !e) return;
    var key = e.key || '';
    var code = e.keyCode || e.which || 0;

    if (key === 'Escape' || key === 'Esc' || code === 27) {
      try { if (e.preventDefault) e.preventDefault(); } catch (err) { }
      try {
        if (e.stopImmediatePropagation) e.stopImmediatePropagation();
        else if (e.stopPropagation) e.stopPropagation();
      } catch (err2) { }
      closePanel();
      return;
    }

    if (key === 'Tab' || code === 9) {
      var focusables = getFocusable();
      if (!focusables.length) {
        try { if (e.preventDefault) e.preventDefault(); } catch (err3) { }
      } else {
        var idx = -1;
        try { idx = focusables.indexOf(document.activeElement); } catch (err4) { idx = -1; }
        var target = null;
        if (idx === -1) target = e.shiftKey ? focusables[focusables.length - 1] : focusables[0];
        else if (e.shiftKey && idx === 0) target = focusables[focusables.length - 1];
        else if (!e.shiftKey && idx === focusables.length - 1) target = focusables[0];
        if (target) {
          try { if (e.preventDefault) e.preventDefault(); } catch (err5) { }
          try { if (typeof target.focus === 'function') target.focus(); } catch (err6) { }
        }
      }
    }

    // 模态面板打开时屏蔽下层游戏 / 其它面板的快捷键
    try {
      if (e.stopImmediatePropagation) e.stopImmediatePropagation();
      else if (e.stopPropagation) e.stopPropagation();
    } catch (err7) { }
  }

  /* ------------------------------------------------------------- 绑定与启动 */

  var initialized = false;
  var hookedGame = null;
  var hookedEvents = {};

  function bindHooks(G) {
    if (hookedGame !== G) {
      hookedGame = G;
      hookedEvents = {};
    }
    var handlers = {
      matchStart: onMatchStart,
      matchEnd: onMatchEnd,
      kill: onKill,
      death: onDeath,
      fire: onFire
    };
    var names = Object.keys(handlers);
    for (var i = 0; i < names.length; i++) {
      var name = names[i];
      if (hookedEvents[name]) continue;
      G.on(name, handlers[name]);
      hookedEvents[name] = true;
    }
    for (var j = 0; j < names.length; j++) if (!hookedEvents[names[j]]) return false;
    return true;
  }

  function bindGlobalKeys() {
    if (keysBound) return;
    window.addEventListener('keydown', onKeydown, true);
    keysBound = true;
  }

  function init() {
    if (initialized) return true;
    var G = null;
    try { G = window.GAME; } catch (e) { G = null; }
    if (!G || typeof G.on !== 'function') return false;
    try {
      if (!bindHooks(G)) return false;
      bindGlobalKeys();
      initialized = true;
      return true;
    } catch (e) {
      warnOnce('init', '初始化失败，稍后重试', e);
      return false;
    }
  }

  var autoTries = 0;
  var autoTimer = null;
  function queueAutoInit(delay) {
    if (initialized) return;
    if (autoTimer !== null) {
      try { clearTimeout(autoTimer); } catch (e) { }
      autoTimer = null;
    }
    autoTimer = setTimeout(function () {
      autoTimer = null;
      if (initialized) return;
      if (init()) return;
      autoTries += 1;
      if (autoTries < 100) queueAutoInit(150);
    }, delay || 0);
  }

  window.__V21_STATS = {
    __v21CareerStats: true,
    version: VERSION,
    storageKey: STORAGE_KEY,
    init: init,
    openPanel: openPanel,
    closePanel: closePanel,
    getStats: getStats,
    resetStats: resetStats
  };

  try {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', function () { queueAutoInit(0); }, false);
    } else {
      queueAutoInit(0);
    }
  } catch (e) { }
})();
