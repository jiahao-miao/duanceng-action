/* ==========================================================================
 * 断层行动 v2.1 · 扩展模块：每日签到 + 武器精通
 * 文件：_dev/v2.1-modules/signin-mastery.js
 * 独立 IIFE，自建 DOM / CSS，不改 index.html、不改 expansion.js。
 *
 * ── 集成方法 ──────────────────────────────────────────────────────────────
 * 1. 把本文件原样包进一个 script 标签（或使用 <script src="signin-mastery.js"> 外链），
 *    放在 expansion.js 的脚本块之后、body 结束标签之前。必须在 window.GAME 和
 *    window.__EXP 创建之后加载（当前 index.html 末尾满足）。
 * 2. 脚本加载后会自动执行一次 init()（幂等），无需手动启动；也可显式调用
 *    window.__V21_EXTRA.init()。DOM 尚未解析完时会等 DOMContentLoaded。
 * 3. 对外入口：
 *      window.__V21_EXTRA.openSignIn()   // 打开每日签到面板
 *      window.__V21_EXTRA.openMastery()  // 打开武器精通面板
 *    大厅底部（开始按钮左侧）会自动出现「签到」「精通」两个入口；若大厅 DOM
 *    被重建，1.5s 轮询会自动补回。
 * 4. 面板内可点顶部 tab 在「每日签到 / 武器精通」之间切换，ESC / 点遮罩关闭。
 *
 * ── 依赖 ──────────────────────────────────────────────────────────────────
 * - window.GAME：on(event, fn)、WEAPONS、PRIMARY、SECONDARY。
 * - window.__EXP（v2.1 已导出）：meta() 返回活 meta 对象；发奖时修改
 *   meta.cp / meta.gold / meta.totals.earned，再调 __EXP.saveMeta()；
 *   __EXP.refreshWallet() 刷新大厅/扩展层钱包；__EXP.toast(msg, ok) 弹提示；
 *   __EXP.close() 在打开本面板时关闭扩展层面板（仅在它可见时调用）。
 *   若 __EXP 是旧版（没有 saveMeta），回退为直接写 localStorage['fdc-meta-v1']。
 * - 游戏 DOM：#lobby .cod-footer（插入入口）、#lobby .wallet（钱包 DOM 回退刷新）。
 * - Web Storage：localStorage。
 *
 * ── GAME hook 签名（已核对 index.html） ───────────────────────────────────
 *   GAME.on('kill', fn)
 *     ev = { killer, victim, headshot, weapon, distance, zombie? }
 *     - killer.isPlayer === true 才算玩家击杀；weapon 是武器 id 字符串
 *       （如 'm4' / 'ak' / 'knife' / 'mounted'），也兼容 { id } 对象。
 *     - 手雷/空袭/酸液/载具等的 weapon 不是 GAME.WEAPONS 的键，自动忽略；
 *       hidden:true 的技能武器（warmachine / deathmachine）不参与精通。
 *   GAME.on('weaponRegistered', fn)  参数为武器 id 字符串 → 刷新武器列表。
 *
 * ── 本地数据结构（独立 key，避免被 expansion.loadMeta 的白名单丢弃）──────
 * localStorage['fdc-v21-signin-mastery-v1'] = {
 *   v: 1,
 *   signin: {
 *     lastDate: 'YYYY-MM-DD' | '', // 上次成功签到的本地日期
 *     cycleDay: 0..7,              // 上次签到在 7 天循环中的第几天（0=从未签到）
 *     totalDays: number            // 历史累计签到天数
 *   },
 *   mastery: {
 *     '<weaponId>': {
 *       xp: number,                // 累计精通 XP
 *       kills: number,             // 该武器击杀数
 *       headshots: number,         // 其中爆头击杀数
 *       rewarded: 1..10            // 已发升级奖励到的等级（防重复发奖 / 可补发）
 *     }
 *   }
 * }
 *
 * ── 规则摘要 ──────────────────────────────────────────────────────────────
 * 签到：7 天循环，每天可领一次（本地日期 00:00 刷新）。昨天签过 → 连续 +1；
 *       间隔 >1 天 / 从未签到 → 从第 1 天开始；第 7 天领完后，次日开启新循环。
 *       若设备日期早于上次签到日期（时间回拨）则禁止签到，不破坏已有存档。
 *       奖励：1:50CP 2:80金币 3:100CP 4:120金币 5:150CP 6:180金币
 *             7:500CP + 300金币（终极大礼）。
 * 精通：每把武器独立。普通击杀 +10 XP（爆头再 +5）；僵尸击杀 +6 XP（爆头再 +2）。
 *       Lv.1→2 需 100 XP，之后每级需求 +50 XP（100/150/…/500，共 2700 XP 满级）。
 *       等级上限 Lv.10；到达 Lv.L（≥2）自动发 (50 + 25×L) CP（Lv.2=100 … Lv.10=300）。
 *       奖励在 kill hook 内自动到账（无需手动领取），rewarded 字段保证幂等/可补发。
 *       UI 列表 = GAME.PRIMARY + GAME.SECONDARY + knife（跳过 hidden 武器和 mounted）。
 *
 * ── 样式 / 兼容 ───────────────────────────────────────────────────────────
 * - 所有 DOM id 以 v21- 开头；样式 #v21-extra-style 只作用于 #v21-* / .v21-*。
 * - ES5 语法为主；不依赖额外库；不触网。
 * - 仅一个 1.5s 大厅轮询 + 面板打开时 1s 倒计时；无 rAF、无逐帧开销。
 * - 所有 hook / 存储 / DOM 异常都在 try/catch 内，单个失败不影响游戏本体。
 * ========================================================================== */
(function () {
  'use strict';

  if (window.__V21_EXTRA && window.__V21_EXTRA.__signinMastery) return;

  var VERSION = '2.1.0';
  var LOG = '[V21-EXTRA]';
  var STORE_KEY = 'fdc-v21-signin-mastery-v1';
  var META_KEY = 'fdc-meta-v1';
  var MAX_LEVEL = 10;

  // 7 天循环奖励（第 7 天为终极大礼）
  var SIGNIN_REWARDS = [
    { cp: 50, gold: 0 },
    { cp: 0, gold: 80 },
    { cp: 100, gold: 0 },
    { cp: 0, gold: 120 },
    { cp: 150, gold: 0 },
    { cp: 0, gold: 180 },
    { cp: 500, gold: 300 }
  ];

  var CATEGORY_LABEL = { primary: '主武器', secondary: '副武器', melee: '近战' };

  /* ====================================================================== *
   *  0. 运行状态
   * ====================================================================== */

  var state = defaultState();
  var loaded = false;
  var inited = false;
  var hooksAttached = false;
  var globalsBound = false;
  var tickTimer = 0;
  var countdownTimer = 0;
  var closeTimer = 0;
  var toastTimer = 0;
  var toastEl = null;
  var activeView = '';
  var renderedDay = '';
  var justClaimedDay = 0;
  var claiming = false;
  var overlay = null;
  var bodyEl = null;
  var panelEl = null;

  /* ====================================================================== *
   *  1. 基础工具
   * ====================================================================== */

  function fmt(n) {
    var v = Math.floor(Number(n) || 0);
    return String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : c === '"' ? '&quot;' : '&#39;';
    });
  }

  function nonNegInt(v) {
    var n = Number(v);
    if (!isFinite(n) || n <= 0) return 0;
    n = Math.floor(n);
    return n > 999999999 ? 999999999 : n;
  }

  function hasClass(el, c) { return !!(el && el.classList && el.classList.contains(c)); }
  function byId(id) { return document.getElementById(id); }

  function setText(el, txt) {
    if (el && el.textContent !== txt) el.textContent = txt;
  }

  function closestWith(el, attr) {
    while (el && el !== document) {
      if (el.getAttribute && el.getAttribute(attr) !== null) return el;
      el = el.parentNode;
    }
    return null;
  }

  function todayStr(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  // 'YYYY-MM-DD' → 自 1970-01-01 起的整数天（按公历日期，不受夏令时影响）；非法返回 null
  function dayNumber(str) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(str || ''));
    if (!m) return null;
    var y = +m[1], mo = +m[2], da = +m[3];
    if (y < 1970 || mo < 1 || mo > 12 || da < 1 || da > 31) return null;
    var t = Date.UTC(y, mo - 1, da);
    var d = new Date(t);
    if (d.getUTCFullYear() !== y || d.getUTCMonth() !== mo - 1 || d.getUTCDate() !== da) return null;
    return Math.floor(t / 86400000);
  }

  /* ====================================================================== *
   *  2. 存档：独立 key，白名单清洗，异常安全
   * ====================================================================== */

  function defaultState() {
    return {
      v: 1,
      signin: { lastDate: '', cycleDay: 0, totalDays: 0 },
      mastery: {}
    };
  }

  function safeKey(k) {
    return k && k !== '__proto__' && k !== 'prototype' && k !== 'constructor';
  }

  function sanitizeState(raw) {
    var s = defaultState();
    if (!raw || typeof raw !== 'object') return s;

    var si = raw.signin;
    if (si && typeof si === 'object') {
      if (typeof si.lastDate === 'string' && dayNumber(si.lastDate) !== null) s.signin.lastDate = si.lastDate;
      var cd = Math.floor(Number(si.cycleDay));
      if (isFinite(cd)) s.signin.cycleDay = Math.max(0, Math.min(7, cd));
      s.signin.totalDays = nonNegInt(si.totalDays);
      if (s.signin.lastDate && s.signin.cycleDay < 1) s.signin.cycleDay = 1;
    }

    var ma = raw.mastery;
    if (ma && typeof ma === 'object') {
      var keys = Object.keys(ma);
      for (var i = 0; i < keys.length; i++) {
        var id = keys[i];
        if (!safeKey(id)) continue;
        var r = ma[id];
        if (!r || typeof r !== 'object') continue;
        var xp = nonNegInt(r.xp);
        var rw = Math.floor(Number(r.rewarded));
        if (!isFinite(rw)) rw = 1;
        // rewarded 不能高于已实际达到的等级（防止脏存档白拿/错显奖励），
        // 但允许低于等级（下次击杀会按 rewardForLevel 自动补发）。
        rw = Math.max(1, Math.min(MAX_LEVEL, masteryInfo(xp).level, rw));
        s.mastery[id] = {
          xp: xp,
          kills: nonNegInt(r.kills),
          headshots: nonNegInt(r.headshots),
          rewarded: rw
        };
      }
    }
    return s;
  }

  function loadState() {
    var raw = null;
    try {
      var txt = null;
      try { txt = localStorage.getItem(STORE_KEY); } catch (e) { txt = null; }
      if (txt) raw = JSON.parse(txt);
    } catch (e) {
      console.warn(LOG, '读取本地数据失败，使用默认值', e);
      raw = null;
    }
    state = sanitizeState(raw);
  }

  function saveState() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(state));
      return true;
    } catch (e) {
      console.warn(LOG, '写入本地数据失败', e);
      return false;
    }
  }

  /* ====================================================================== *
   *  3. 货币：改 __EXP 活 meta 对象 → __EXP.saveMeta() → 刷新钱包
   * ====================================================================== */

  function getMeta() {
    try {
      var E = window.__EXP;
      if (E && typeof E.meta === 'function') return E.meta();
    } catch (e) { }
    return null;
  }

  function metaPersisted(m) {
    // 校验是否真的落盘（expansion.saveMeta 内部会吞掉 setItem 异常，不能只看它不抛错）
    try {
      var raw = JSON.parse(localStorage.getItem(META_KEY) || 'null');
      return !!(raw && typeof raw === 'object' && raw.cp === m.cp && raw.gold === m.gold);
    } catch (e) { return false; }
  }

  function persistMeta(m) {
    var E = window.__EXP;
    if (E && typeof E.saveMeta === 'function') {
      try {
        E.saveMeta();
        if (metaPersisted(m)) return true;
      } catch (e) {
        console.warn(LOG, '__EXP.saveMeta 调用失败', e);
      }
      // saveMeta 没落盘（例如存储被占满）：再尝试按默认 key 直接写一次并校验
      try {
        localStorage.setItem(META_KEY, JSON.stringify(m));
        if (metaPersisted(m)) return true;
      } catch (e2) {
        console.warn(LOG, 'meta 落盘失败', e2);
      }
      return false;
    }
    // 旧版 expansion.js 没有导出 saveMeta：按它的格式直接持久化同一份活对象
    try {
      localStorage.setItem(META_KEY, JSON.stringify(m));
      return metaPersisted(m);
    } catch (e) {
      console.warn(LOG, '写入 meta 失败', e);
      return false;
    }
  }

  function refreshLobbyWallet(m) {
    try {
      if (!m) m = getMeta();
      if (!m) return;
      var bs = document.querySelectorAll('#lobby .wallet b');
      if (bs && bs.length >= 2) {
        setText(bs[0], fmt(m.cp));
        setText(bs[1], fmt(m.gold));
      }
    } catch (e) { }
  }

  function syncExpWallet() {
    try {
      var E = window.__EXP;
      if (E && typeof E.refreshWallet === 'function') E.refreshWallet();
    } catch (e) { }
  }

  // 刷新本模块面板头部钱包 + 大厅钱包
  function refreshWalletUI() {
    var m = getMeta();
    setText(byId('v21-cp'), m ? fmt(m.cp) : '—');
    setText(byId('v21-gold'), m ? fmt(m.gold) : '—');
    if (m) refreshLobbyWallet(m);
  }

  /**
   * 发 CP / 金币。先改 __EXP.meta() 的活对象，再 __EXP.saveMeta() 落盘，最后刷新钱包。
   * 若持久化失败则把活对象恢复原值并返回 false，调用方可据此不推进领取状态。
   */
  function addCurrency(cp, gold) {
    cp = nonNegInt(cp);
    gold = nonNegInt(gold);
    if (!cp && !gold) return true;

    var m = getMeta();
    if (!m) {
      console.warn(LOG, 'meta 不可用，无法发放奖励');
      return false;
    }

    var oldCp = +m.cp || 0;
    var oldGold = +m.gold || 0;
    var hadTotals = !!(m.totals && typeof m.totals === 'object');
    var oldEarned = hadTotals ? (+m.totals.earned || 0) : 0;

    m.cp = oldCp + cp;
    m.gold = oldGold + gold;
    if (cp > 0) {
      if (!hadTotals) m.totals = {};
      m.totals.earned = oldEarned + cp;
    }

    if (!persistMeta(m)) {
      // 回滚内存里的活对象，避免"界面变了但存档没变"
      m.cp = oldCp;
      m.gold = oldGold;
      if (hadTotals) m.totals.earned = oldEarned;
      else { try { delete m.totals; } catch (e) { m.totals = null; } }
      return false;
    }

    syncExpWallet();
    refreshWalletUI();
    return true;
  }

  /* ====================================================================== *
   *  4. 每日签到逻辑
   * ====================================================================== */

  function rewardText(rw, signed) {
    var a = [];
    if (rw && rw.cp) a.push((signed ? '+' : '') + fmt(rw.cp) + ' CP');
    if (rw && rw.gold) a.push((signed ? '+' : '') + fmt(rw.gold) + ' 金币');
    return a.join(' + ');
  }

  /**
   * 根据存档和今天日期推算签到视图。纯函数，不改 state。
   * - 今天已签：day = 今天所在的循环日；claimed[0..day-1] = true。
   * - 昨天签过：day = cycleDay+1（cycleDay=7 则回到 1，开启新循环）；
   *             claimed = 本循环里今天之前已领的天数。
   * - 断签 / 首次：day = 1，claimed 全 false。
   * - 设备日期早于上次签到：clockAnomaly = true，canClaim = false。
   */
  function signInPlan() {
    var s = state.signin;
    var today = todayStr();
    var todayNo = dayNumber(today);
    var lastNo = dayNumber(s.lastDate);
    var diff = (lastNo == null || todayNo == null) ? null : (todayNo - lastNo);

    var claimedToday = diff === 0;
    var clockAnomaly = diff !== null && diff < 0;
    var continuing = diff === 1;
    var broken = diff !== null && diff > 1;

    var day;
    if (claimedToday) day = (s.cycleDay >= 1 && s.cycleDay <= 7) ? s.cycleDay : 1;
    else if (continuing) day = (s.cycleDay >= 1 && s.cycleDay < 7) ? (s.cycleDay + 1) : 1;
    else day = 1;

    var claimed = [false, false, false, false, false, false, false];
    var i;
    if (claimedToday) {
      for (i = 0; i < day; i++) claimed[i] = true;
    } else if (continuing) {
      for (i = 0; i < day - 1; i++) claimed[i] = true;
    }

    return {
      today: today,
      claimedToday: claimedToday,
      clockAnomaly: clockAnomaly,
      continuing: continuing,
      broken: broken,
      day: day,
      canClaim: !claimedToday && !clockAnomaly,
      claimed: claimed
    };
  }

  function claimSignIn() {
    if (claiming) return false;
    claiming = true;
    try {
      var plan = signInPlan();
      if (!plan.canClaim) {
        notify(plan.claimedToday ? '今日已签到，明天再来' : '设备时间异常，暂时无法签到', false);
        return false;
      }

      var rw = SIGNIN_REWARDS[plan.day - 1];
      var prev = {
        lastDate: state.signin.lastDate,
        cycleDay: state.signin.cycleDay,
        totalDays: state.signin.totalDays
      };

      // 先落签到状态，再发钱；发钱失败则完整回滚，避免重复领取
      state.signin.lastDate = plan.today;
      state.signin.cycleDay = plan.day;
      state.signin.totalDays = nonNegInt(state.signin.totalDays) + 1;
      if (!saveState()) {
        state.signin.lastDate = prev.lastDate;
        state.signin.cycleDay = prev.cycleDay;
        state.signin.totalDays = prev.totalDays;
        notify('签到记录写入失败，请检查存储空间', false);
        return false;
      }

      if (!addCurrency(rw.cp || 0, rw.gold || 0)) {
        state.signin.lastDate = prev.lastDate;
        state.signin.cycleDay = prev.cycleDay;
        state.signin.totalDays = prev.totalDays;
        saveState();
        notify('奖励发放失败，请稍后再试', false);
        return false;
      }

      justClaimedDay = plan.day;
      notify('签到成功 · 第 ' + plan.day + ' 天：' + rewardText(rw, true), true);
      if (isOverlayOpen()) renderCurrent();
      refreshWalletUI();
      syncLobbyEntries();
      return true;
    } catch (e) {
      console.error(LOG, 'claimSignIn failed', e);
      notify('签到失败，请稍后再试', false);
      return false;
    } finally {
      claiming = false;
    }
  }

  /* ====================================================================== *
   *  5. 武器精通逻辑
   * ====================================================================== */

  // 升到下一级所需 XP：Lv.1→2 = 100，之后每级 +50，Lv.9→10 = 500
  function xpNeeded(level) {
    if (level >= MAX_LEVEL) return 0;
    return 100 + (level - 1) * 50;
  }

  // 累计 XP → { level, isMax, into, need, total }
  function masteryInfo(xp) {
    var total = nonNegInt(xp);
    var left = total;
    var level = 1;
    var need;
    while (level < MAX_LEVEL) {
      need = xpNeeded(level);
      if (left < need) break;
      left -= need;
      level++;
    }
    var isMax = level >= MAX_LEVEL;
    return {
      level: level,
      isMax: isMax,
      into: isMax ? 0 : left,
      need: isMax ? 0 : xpNeeded(level),
      total: total
    };
  }

  // 到达 Lv.L 的一次性升级奖励（Lv.1 没有；Lv.2=100 … Lv.10=300）
  function rewardForLevel(level) {
    return level >= 2 ? 50 + 25 * level : 0;
  }

  // 已发到的 rewarded 等级对应的累计 CP（最多 1800 / 把）
  function earnedRewards(rewarded) {
    var top = Math.min(MAX_LEVEL, Math.max(1, Math.floor(+rewarded || 1)));
    var sum = 0;
    for (var l = 2; l <= top; l++) sum += rewardForLevel(l);
    return sum;
  }

  /** 当前军械库可见的武器顺序：PRIMARY → SECONDARY → knife；跳过 hidden / mounted。 */
  function trackedWeapons() {
    var G = window.GAME || {};
    var W = G.WEAPONS || {};
    var P = G.PRIMARY || [];
    var S = G.SECONDARY || [];
    var out = [];
    var seen = Object.create(null);

    function add(id, cat, cfg) {
      id = String(id);
      if (!id || seen[id]) return;
      if (!cfg || cfg.hidden) return;
      seen[id] = true;
      out.push({ id: id, cfg: cfg, cat: cat });
    }

    var i;
    for (i = 0; i < P.length; i++) add(P[i], 'primary', W[P[i]]);
    for (i = 0; i < S.length; i++) add(S[i], 'secondary', W[S[i]]);

    // 极端回退：GAME 没给出 PRIMARY/SECONDARY 时，从 WEAPONS 自建（排除炮台）
    if (!P.length && !S.length) {
      var keys = Object.keys(W);
      for (i = 0; i < keys.length; i++) {
        var key = keys[i];
        if (key === 'mounted') continue;
        var cfg = W[key];
        add(key, cfg && cfg.melee ? 'melee' : (cfg && cfg.class === 'secondary' ? 'secondary' : 'primary'), cfg);
      }
    }

    if (W.knife && !seen.knife) add('knife', 'melee', W.knife);
    return out;
  }

  function isTrackedId(id) {
    var G = window.GAME || {};
    var W = G.WEAPONS || {};
    var cfg = W[id];
    if (!cfg || cfg.hidden) return false;
    var P = G.PRIMARY || [];
    var S = G.SECONDARY || [];
    if (P.indexOf(id) >= 0 || S.indexOf(id) >= 0) return true;
    if (id === 'knife') return true;
    if (!P.length && !S.length) return id !== 'mounted';
    return false;
  }

  function masterySummary(list) {
    list = list || trackedWeapons();
    var totalKills = 0, trained = 0, best = null;
    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      var rec = state.mastery[item.id];
      if (!rec) continue;
      var kills = nonNegInt(rec.kills);
      var xp = nonNegInt(rec.xp);
      totalKills += kills; // 理论上可能超过 9 位，展示层再 fmt
      if (kills > 0) trained++;
      var lv = masteryInfo(xp).level;
      if (!best || lv > best.level || (lv === best.level && xp > best.xp)) {
        best = { level: lv, xp: xp, id: item.id, cfg: item.cfg || {} };
      }
    }
    if (!best) best = { level: 1, xp: 0, id: '', cfg: {} };
    return {
      total: list.length,
      trained: trained,
      totalKills: totalKills,
      topLevel: best.level,
      topXp: best.xp,
      topShort: best.cfg.short || best.cfg.name || best.id || '',
      hasProgress: totalKills > 0
    };
  }

  function weaponIdFromEvent(ev) {
    var raw = ev.weapon;
    var wid = '';
    if (typeof raw === 'string') wid = raw;
    else if (raw && typeof raw === 'object' && raw.id != null) wid = String(raw.id);
    if (!wid) {
      try {
        wid = String(ev.killer.loadoutId || (ev.killer.weapon && ev.killer.weapon.id) || '');
      } catch (e) { wid = ''; }
    }
    return wid;
  }

  /** GAME.on('kill', ev) —— 仅玩家击杀、且 weapon 是可见军械库武器时累计。 */
  function onKill(ev) {
    try {
      if (!ev || !ev.killer || !ev.killer.isPlayer) return;
      var wid = weaponIdFromEvent(ev);
      if (!wid) return;

      var G = window.GAME || {};
      var W = G.WEAPONS || {};
      var cfg = W[wid];
      if (!cfg || cfg.hidden) return; // 手雷、空袭、酸液、炮台、技能武器等都落在这里
      if (!isTrackedId(wid)) return;

      var rec = state.mastery[wid];
      if (!rec || typeof rec !== 'object') {
        rec = { xp: 0, kills: 0, headshots: 0, rewarded: 1 };
        state.mastery[wid] = rec;
      }

      var beforeLevel = masteryInfo(rec.xp).level;
      var headshot = !!ev.headshot;

      // 普通击杀 10 XP、爆头 +5；僵尸击杀 6 XP、爆头 +2
      var gain = ev.zombie ? (6 + (headshot ? 2 : 0)) : (10 + (headshot ? 5 : 0));
      rec.xp = nonNegInt(nonNegInt(rec.xp) + gain);
      rec.kills = nonNegInt(nonNegInt(rec.kills) + 1);
      if (headshot) rec.headshots = nonNegInt(nonNegInt(rec.headshots) + 1);

      var afterLevel = masteryInfo(rec.xp).level;
      var rewarded = Math.max(1, Math.min(MAX_LEVEL, Math.floor(Number(rec.rewarded)) || 1));
      rec.rewarded = rewarded;

      // 逐级发奖：只有 addCurrency 成功才推进 rewarded，失败下次击杀自动补发
      var paid = 0;
      for (var lv = Math.max(2, rewarded + 1); lv <= afterLevel; lv++) {
        var rw = rewardForLevel(lv);
        if (rw <= 0) { rec.rewarded = lv; continue; }
        if (!addCurrency(rw, 0)) break;
        rec.rewarded = lv;
        paid += rw;
      }

      saveState();

      var shortName = cfg.short || cfg.name || wid;
      if (afterLevel > beforeLevel) {
        var msg = shortName + ' 精通升至 Lv.' + afterLevel;
        if (paid > 0) msg += ' · +' + fmt(paid) + ' CP';
        notify(msg, true);
      } else if (paid > 0) {
        notify(shortName + ' 补发精通奖励 +' + fmt(paid) + ' CP', true);
      }

      if (isOverlayOpen() && activeView === 'mastery') renderCurrent();
      else if (!isOverlayOpen()) syncLobbyEntries();
    } catch (e) {
      console.error(LOG, 'onKill failed', e);
    }
  }

  function onWeaponRegistered() {
    try {
      if (isOverlayOpen() && activeView === 'mastery') renderCurrent();
      if (!isOverlayOpen()) syncLobbyEntries();
    } catch (e) { }
  }

  /* ====================================================================== *
   *  6. 样式（全部 v21- 前缀，自包含）
   * ====================================================================== */

  var V21_CSS = `
:root{--v21-orange:#f5a623;--v21-orange2:#ffc76a;--v21-lime:#d6ff64;--v21-bg:#080b10;--v21-panel:#0c1118;--v21-line:rgba(255,255,255,.10);--v21-muted:#7d8899;--v21-text:#e8eef6;}
#v21-overlay{position:fixed;inset:0;z-index:9300;display:flex;align-items:center;justify-content:center;background:rgba(4,6,9,.82);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);opacity:1;transition:opacity .16s ease;-webkit-tap-highlight-color:transparent;font-family:inherit;color:var(--v21-text);}
#v21-overlay.v21-hidden{display:none!important;}
#v21-overlay.v21-fade{opacity:0;}
#v21-overlay *{box-sizing:border-box;}
#v21-overlay button{font-family:inherit;}
.v21-panel{position:relative;width:calc(100vw - 36px);max-width:1180px;height:calc(100vh - 36px);max-height:880px;display:flex;flex-direction:column;min-height:0;background:radial-gradient(120% 90% at 78% 6%,rgba(245,166,35,.12),transparent 58%),linear-gradient(180deg,#10151d 0%,#0a0d12 100%);border:1px solid var(--v21-line);box-shadow:0 24px 70px rgba(0,0,0,.65);transform:translateY(0) scale(1);transition:transform .2s cubic-bezier(.2,.8,.3,1);outline:none;}
#v21-overlay.v21-fade .v21-panel{transform:translateY(10px) scale(.99);}
.v21-panel::before{content:'';position:absolute;left:0;top:0;width:190px;height:3px;background:linear-gradient(90deg,var(--v21-orange),var(--v21-lime),transparent);pointer-events:none;z-index:2;}
.v21-panel::after{content:'';position:absolute;right:0;bottom:0;width:86px;height:86px;border-right:1px solid rgba(245,166,35,.35);border-bottom:1px solid rgba(245,166,35,.35);pointer-events:none;}
.v21-head{display:flex;align-items:center;gap:16px;padding:14px 20px 12px;border-bottom:1px solid var(--v21-line);flex:0 0 auto;position:relative;z-index:1;}
.v21-brand{display:flex;flex-direction:column;gap:2px;min-width:0;}
.v21-brand small{font-size:10px;letter-spacing:3px;color:var(--v21-muted);text-transform:uppercase;white-space:nowrap;}
.v21-brand b{font-size:21px;letter-spacing:2px;color:var(--v21-text);font-weight:700;white-space:nowrap;}
.v21-wallet{margin-left:auto;display:flex;gap:8px;align-items:center;flex:0 0 auto;}
.v21-wallet>span{display:flex;align-items:baseline;gap:5px;padding:6px 12px;background:rgba(255,255,255,.05);border:1px solid var(--v21-line);}
.v21-wallet b{font-size:15px;color:var(--v21-lime);font-variant-numeric:tabular-nums;}
.v21-wallet .gold b{color:var(--v21-orange2);}
.v21-wallet small{font-size:9px;color:var(--v21-muted);}
.v21-x{flex:0 0 auto;width:36px;height:36px;display:flex;align-items:center;justify-content:center;font-size:15px;color:var(--v21-muted);background:rgba(255,255,255,.04);border:1px solid var(--v21-line);cursor:pointer;transition:.14s;}
.v21-x:hover{color:#fff;border-color:rgba(245,166,35,.6);background:rgba(245,166,35,.14);}
.v21-tabs{display:flex;align-items:center;gap:2px;padding:0 20px;border-bottom:1px solid var(--v21-line);flex:0 0 auto;min-height:42px;}
.v21-tab{display:flex;align-items:center;gap:7px;align-self:stretch;padding:0 18px;margin:0;background:transparent;border:0;border-bottom:2px solid transparent;color:var(--v21-muted);font-size:13px;letter-spacing:1px;cursor:pointer;transition:.14s;white-space:nowrap;}
.v21-tab i{font-style:normal;font-size:14px;opacity:.8;}
.v21-tab:hover{color:#fff;background:rgba(245,166,35,.08);}
.v21-tab.sel{color:var(--v21-orange2);border-bottom-color:var(--v21-orange);background:linear-gradient(180deg,transparent,rgba(245,166,35,.10));font-weight:700;}
.v21-tab.sel i{opacity:1;}
.v21-tabnote{margin-left:auto;color:var(--v21-muted);font-size:10.5px;letter-spacing:.8px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding-left:12px;}
.v21-body{flex:1 1 auto;min-height:0;overflow-y:auto;overflow-x:hidden;padding:16px 20px 18px;scrollbar-width:thin;scrollbar-color:rgba(245,166,35,.45) transparent;}
.v21-body::-webkit-scrollbar{width:8px;}
.v21-body::-webkit-scrollbar-thumb{background:rgba(245,166,35,.38);}
.v21-body::-webkit-scrollbar-track{background:rgba(255,255,255,.03);}
.v21-foot{flex:0 0 auto;display:flex;align-items:center;gap:10px;padding:8px 20px;border-top:1px solid var(--v21-line);font-size:10px;color:var(--v21-muted);letter-spacing:.7px;}
.v21-foot .v21-spacer{margin-left:auto;}
.v21-hero{position:relative;display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;padding:14px 16px 14px 20px;margin-bottom:12px;background:linear-gradient(100deg,rgba(245,166,35,.09),rgba(255,255,255,.025) 55%,rgba(214,255,100,.04));border:1px solid var(--v21-line);overflow:hidden;}
.v21-hero::before{content:'';position:absolute;left:0;top:0;bottom:0;width:3px;background:linear-gradient(180deg,var(--v21-orange),var(--v21-lime));}
.v21-hero-main{flex:1 1 420px;min-width:0;}
.v21-hero-main small{display:block;font-size:9.5px;letter-spacing:2.4px;color:var(--v21-muted);margin-bottom:4px;}
.v21-hero-main h3{margin:0;font-size:21px;line-height:1.3;letter-spacing:1px;color:var(--v21-text);font-weight:800;}
.v21-hero-main p{margin:5px 0 0;font-size:11.5px;line-height:1.65;color:var(--v21-muted);}
.v21-hero-stats{display:flex;gap:8px;flex:0 0 auto;flex-wrap:wrap;}
.v21-stat{min-width:92px;padding:8px 12px;text-align:center;background:rgba(6,9,13,.42);border:1px solid var(--v21-line);}
.v21-stat small{display:block;font-size:9px;letter-spacing:1.5px;color:var(--v21-muted);margin-bottom:2px;white-space:nowrap;}
.v21-stat div{display:flex;align-items:baseline;justify-content:center;}
.v21-stat b{font-size:21px;line-height:1.15;color:var(--v21-lime);font-weight:800;font-variant-numeric:tabular-nums;}
.v21-stat em{font-style:normal;font-size:10px;color:var(--v21-muted);margin-left:4px;white-space:nowrap;}
.v21-days{display:grid;grid-template-columns:repeat(6,minmax(0,1fr)) minmax(0,1.3fr);gap:8px;margin-bottom:12px;}
.v21-day{position:relative;display:flex;flex-direction:column;align-items:center;min-height:146px;padding:12px 4px 10px;text-align:center;background:linear-gradient(180deg,rgba(255,255,255,.045),rgba(255,255,255,.012));border:1px solid var(--v21-line);overflow:hidden;transition:border-color .16s,background .16s,transform .16s;}
.v21-day::before{content:'';position:absolute;left:0;right:0;top:0;height:2px;background:transparent;}
.v21-day-no{font-size:10px;font-weight:700;letter-spacing:1.8px;color:var(--v21-muted);line-height:1.2;}
.v21-day-state{margin-top:6px;padding:2px 7px;font-size:9px;line-height:1.4;letter-spacing:.6px;color:var(--v21-muted);border:1px solid rgba(255,255,255,.12);white-space:nowrap;}
.v21-day-rw{margin:auto 0;display:flex;flex-direction:column;align-items:center;gap:4px;width:100%;padding:6px 0 2px;}
.v21-rw{display:flex;align-items:baseline;justify-content:center;white-space:nowrap;}
.v21-rw b{font-size:19px;font-weight:800;line-height:1.1;font-variant-numeric:tabular-nums;letter-spacing:-.3px;}
.v21-rw small{font-size:9px;margin-left:3px;color:var(--v21-muted);}
.v21-rw.cp b{color:var(--v21-lime);}
.v21-rw.gold b{color:var(--v21-orange2);}
.v21-day-gift{font-style:normal;font-size:8px;letter-spacing:1.6px;color:var(--v21-orange2);margin-top:3px;white-space:nowrap;}
.v21-day-big{background:linear-gradient(180deg,rgba(255,199,106,.10),rgba(255,255,255,.015));border-color:rgba(255,199,106,.32);}
.v21-day-big .v21-day-no{color:var(--v21-orange2);}
.v21-day-big .v21-rw b{font-size:18px;}
.v21-day.claimed{border-color:rgba(214,255,100,.30);background:linear-gradient(180deg,rgba(214,255,100,.10),rgba(255,255,255,.02));}
.v21-day.claimed::before{background:var(--v21-lime);}
.v21-day.claimed .v21-day-state{color:var(--v21-lime);border-color:rgba(214,255,100,.35);background:rgba(214,255,100,.06);}
.v21-day.today{border-color:rgba(245,166,35,.78);background:linear-gradient(180deg,rgba(245,166,35,.17),rgba(255,255,255,.02));box-shadow:0 0 0 1px rgba(245,166,35,.22),0 0 24px rgba(245,166,35,.14);}
.v21-day.today::before{background:linear-gradient(90deg,var(--v21-orange),var(--v21-orange2));}
.v21-day.today .v21-day-state{color:#1a1205;font-weight:800;background:linear-gradient(90deg,var(--v21-orange),var(--v21-orange2));border-color:var(--v21-orange);}
.v21-day.today.claimed .v21-day-state{color:var(--v21-lime);background:rgba(214,255,100,.10);border-color:rgba(214,255,100,.4);}
.v21-day.locked{opacity:.55;}
.v21-day.v21-pop{animation:v21Pop .62s cubic-bezier(.2,.8,.3,1);}
@keyframes v21Pop{0%{transform:scale(.96);box-shadow:0 0 0 0 rgba(245,166,35,.55);}45%{transform:scale(1.045);box-shadow:0 0 0 8px rgba(245,166,35,0);}100%{transform:scale(1);}}
.v21-claimbar{display:flex;align-items:center;gap:16px;flex-wrap:wrap;padding:11px 14px 11px 16px;background:rgba(255,255,255,.028);border:1px solid var(--v21-line);}
.v21-claim-info{flex:1 1 240px;min-width:0;}
.v21-claim-info b{display:block;font-size:13.5px;color:var(--v21-text);letter-spacing:.5px;line-height:1.45;}
.v21-claim-info small{display:block;margin-top:3px;font-size:10.5px;line-height:1.55;color:var(--v21-muted);}
.v21-count{font-family:ui-monospace,Consolas,monospace;color:var(--v21-lime);font-size:11.5px;letter-spacing:.5px;font-variant-numeric:tabular-nums;}
.v21-btn{flex:0 0 auto;padding:12px 26px;font-size:13.5px;font-weight:800;letter-spacing:1.2px;line-height:1.2;border:1px solid transparent;cursor:pointer;transition:transform .12s,filter .15s,background .15s;white-space:nowrap;-webkit-tap-highlight-color:transparent;}
.v21-btn.primary{color:#1a1205;background:linear-gradient(90deg,var(--v21-orange),var(--v21-orange2));box-shadow:0 8px 26px rgba(245,166,35,.26);}
.v21-btn.primary:hover{filter:brightness(1.08);transform:translateY(-1px);}
.v21-btn.primary:active{transform:scale(.97);}
.v21-btn.done{color:var(--v21-lime);background:rgba(214,255,100,.09);border-color:rgba(214,255,100,.34);cursor:default;}
.v21-btn.ghost{color:var(--v21-muted);background:rgba(255,255,255,.05);border-color:var(--v21-line);cursor:not-allowed;}
.v21-rules{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-top:9px;font-size:10.5px;line-height:1.6;color:var(--v21-muted);letter-spacing:.3px;}
.v21-rules span:last-child{color:var(--v21-orange2);white-space:nowrap;}
.v21-listhead{display:flex;align-items:baseline;gap:10px;margin:2px 0 9px;flex-wrap:wrap;}
.v21-listhead b{font-size:13.5px;letter-spacing:1.5px;color:var(--v21-text);font-weight:700;}
.v21-listhead small{font-size:10px;letter-spacing:1px;color:var(--v21-muted);}
.v21-listhead span{margin-left:auto;font-size:10px;color:rgba(214,255,100,.75);}
.v21-mlist{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px;}
.v21-wcard{position:relative;display:flex;flex-direction:column;gap:7px;padding:11px 13px 10px 15px;background:linear-gradient(160deg,rgba(255,255,255,.042),rgba(255,255,255,.012));border:1px solid var(--v21-line);overflow:hidden;transition:border-color .16s,background .16s;}
.v21-wcard::before{content:'';position:absolute;left:0;top:0;bottom:0;width:2px;background:rgba(255,255,255,.08);}
.v21-wcard.high::before{background:linear-gradient(180deg,var(--v21-orange),rgba(245,166,35,.15));}
.v21-wcard.maxed{border-color:rgba(255,199,106,.40);background:linear-gradient(120deg,rgba(245,166,35,.10),rgba(255,255,255,.018));}
.v21-wcard.maxed::before{background:linear-gradient(180deg,#ffe7a8,var(--v21-orange));}
.v21-wtop{display:flex;align-items:center;gap:10px;min-width:0;}
.v21-wicon{flex:0 0 auto;min-width:54px;height:42px;padding:0 6px;display:flex;align-items:center;justify-content:center;font-family:ui-monospace,Consolas,"Courier New",monospace;font-size:15px;line-height:1;color:var(--v21-orange2);letter-spacing:-1px;white-space:nowrap;background:rgba(0,0,0,.26);border:1px solid rgba(255,255,255,.09);overflow:hidden;}
.v21-wname{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;gap:2px;}
.v21-wname b{font-size:14px;line-height:1.3;color:var(--v21-text);font-weight:700;letter-spacing:.3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.v21-wname small{font-size:9.5px;line-height:1.3;color:var(--v21-muted);letter-spacing:.8px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.v21-wlv{flex:0 0 auto;text-align:right;line-height:1.15;}
.v21-wlv small{display:block;font-size:8px;letter-spacing:1.6px;color:var(--v21-muted);margin-bottom:2px;}
.v21-wlv b{font-size:18px;font-weight:800;color:var(--v21-lime);font-variant-numeric:tabular-nums;white-space:nowrap;}
.v21-wlv b i{font-style:normal;font-size:9px;font-weight:700;letter-spacing:.5px;color:var(--v21-muted);margin-right:2px;}
.v21-wcard.maxed .v21-wlv b{color:var(--v21-orange2);}
.v21-wbar{height:6px;background:rgba(255,255,255,.08);overflow:hidden;position:relative;}
.v21-wbar i{display:block;height:100%;background:linear-gradient(90deg,#9fd43c,var(--v21-lime));transition:width .25s ease;}
.v21-wbar.max i{background:linear-gradient(90deg,var(--v21-orange),var(--v21-orange2));}
.v21-wmeta{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:10px;line-height:1.45;color:var(--v21-muted);letter-spacing:.2px;font-variant-numeric:tabular-nums;}
.v21-wmeta span:last-child{white-space:nowrap;}
.v21-wrwd{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding-top:6px;border-top:1px dashed rgba(255,255,255,.09);font-size:10px;line-height:1.45;color:var(--v21-muted);}
.v21-wrwd b{color:var(--v21-orange2);font-weight:700;font-variant-numeric:tabular-nums;}
.v21-wrwd .v21-maxnote{color:var(--v21-orange2);}
.v21-empty{padding:30px 18px;text-align:center;font-size:12px;color:var(--v21-muted);border:1px dashed var(--v21-line);background:rgba(255,255,255,.02);line-height:1.7;}
#v21-lobby-entries{display:flex;align-items:stretch;gap:8px;flex:0 0 auto;}
.v21-entry{position:relative;display:flex;align-items:center;gap:8px;height:42px;padding:0 12px 0 10px;border:1px solid rgba(255,255,255,.14);background:linear-gradient(180deg,rgba(24,31,42,.92),rgba(12,16,23,.92));color:var(--v21-text);cursor:pointer;text-align:left;font-family:inherit;transition:border-color .15s,background .15s,transform .1s;-webkit-tap-highlight-color:transparent;white-space:nowrap;}
.v21-entry:hover{border-color:rgba(245,166,35,.55);background:linear-gradient(180deg,rgba(42,35,22,.94),rgba(18,16,13,.94));}
.v21-entry:active{transform:scale(.96);}
.v21-entry-ic{font-style:normal;font-size:17px;line-height:1;color:var(--v21-orange);width:18px;text-align:center;flex:0 0 auto;}
.v21-entry-mastery .v21-entry-ic{color:var(--v21-lime);}
.v21-entry-txt{display:flex;flex-direction:column;gap:1px;line-height:1.15;}
.v21-entry-txt b{font-size:12px;font-weight:700;letter-spacing:1px;color:var(--v21-text);}
.v21-entry-txt small{font-size:9px;color:var(--v21-muted);letter-spacing:.5px;}
.v21-entry-dot{position:absolute;top:-3px;right:-3px;width:8px;height:8px;border-radius:50%;background:var(--v21-orange);box-shadow:0 0 0 2px rgba(10,13,18,.95),0 0 10px rgba(245,166,35,.85);display:none;}
.v21-entry.can-claim{border-color:rgba(245,166,35,.55);}
.v21-entry.can-claim .v21-entry-dot{display:block;animation:v21Dot 1.4s ease-in-out infinite;}
@keyframes v21Dot{0%,100%{opacity:1;transform:scale(1);}50%{opacity:.45;transform:scale(.8);}}
#v21-toast{position:fixed;left:50%;bottom:13%;transform:translateX(-50%) translateY(12px);z-index:9700;max-width:82vw;padding:11px 26px;background:rgba(10,14,19,.96);border:1px solid rgba(245,166,35,.55);border-left:3px solid var(--v21-orange);color:var(--v21-text);font-size:13px;letter-spacing:.8px;line-height:1.5;text-align:center;opacity:0;pointer-events:none;transition:opacity .2s,transform .2s;}
#v21-toast.show{opacity:1;transform:translateX(-50%) translateY(0);}
#v21-toast.ok{border-color:rgba(214,255,100,.6);border-left-color:var(--v21-lime);}
@media (max-width:1120px){
.v21-entry-txt{display:none;}
.v21-entry{height:34px;width:36px;padding:0 8px;gap:0;justify-content:center;}
.v21-entry-ic{font-size:16px;width:18px;}
}
@media (max-width:700px){
.v21-mlist{grid-template-columns:1fr;}
.v21-tabnote{display:none;}
.v21-hero-main h3{font-size:18px;}
}
@media (max-width:560px){
.v21-days{grid-template-columns:repeat(4,minmax(0,1fr));}
.v21-day-big{grid-column:span 2;}
.v21-day{min-height:126px;}
.v21-hero-main h3{font-size:16px;}
.v21-brand small{display:none;}
.v21-stat{min-width:78px;}
}
@media (max-height:560px){
.v21-panel{width:calc(100vw - 16px);height:calc(100vh - 16px);}
.v21-head{padding:8px 14px 7px;gap:10px;}
.v21-brand small{display:none;}
.v21-brand b{font-size:17px;}
.v21-x{width:30px;height:30px;}
.v21-wallet>span{padding:4px 8px;}
.v21-tabs{padding:0 14px;min-height:34px;}
.v21-tab{padding:0 12px;font-size:11.5px;}
.v21-tabnote{display:none;}
.v21-body{padding:10px 13px 12px;}
.v21-foot{padding:5px 14px;font-size:9px;}
.v21-hero{padding:9px 11px 9px 15px;margin-bottom:8px;gap:10px;}
.v21-hero-main{flex-basis:300px;}
.v21-hero-main h3{font-size:16px;}
.v21-hero-main p{font-size:10px;margin-top:3px;line-height:1.5;}
.v21-hero-main small{font-size:8px;margin-bottom:2px;letter-spacing:2px;}
.v21-stat{min-width:72px;padding:5px 8px;}
.v21-stat b{font-size:17px;}
.v21-days{gap:6px;margin-bottom:8px;}
.v21-day{min-height:116px;padding:8px 3px 6px;}
.v21-day-rw{padding:4px 0 0;gap:2px;}
.v21-rw b{font-size:16px;}
.v21-day-big .v21-rw b{font-size:15px;}
.v21-day-gift{margin-top:1px;}
.v21-claimbar{padding:8px 10px;}
.v21-btn{padding:9px 18px;font-size:12px;}
.v21-claim-info b{font-size:12px;}
.v21-claim-info small{font-size:9.5px;margin-top:1px;}
.v21-rules{margin-top:5px;font-size:9.5px;}
.v21-mlist{gap:6px;}
.v21-wcard{gap:5px;padding:8px 10px 7px 12px;}
.v21-wicon{height:36px;min-width:46px;font-size:13px;}
.v21-wname b{font-size:12.5px;}
.v21-wlv b{font-size:16px;}
.v21-wbar{height:5px;}
.v21-listhead{margin-bottom:6px;}
}
@media (prefers-reduced-motion:reduce){
.v21-entry.can-claim .v21-entry-dot,.v21-day.v21-pop{animation:none;}
#v21-overlay,.v21-panel,#v21-toast{transition:none;}
}
`;

  function ensureStyle() {
    if (byId('v21-extra-style')) return;
    var style = document.createElement('style');
    style.id = 'v21-extra-style';
    style.type = 'text/css';
    try { style.appendChild(document.createTextNode(V21_CSS)); }
    catch (e) { style.textContent = V21_CSS; }
    (document.head || document.documentElement).appendChild(style);
  }

  /* ====================================================================== *
   *  7. 提示条（优先用 expansion 的 toast，不可用时自建兜底）
   * ====================================================================== */

  function notify(msg, ok) {
    try {
      var E = window.__EXP;
      if (E && typeof E.toast === 'function') {
        E.toast(msg, !!ok);
        return;
      }
    } catch (e) { }
    try {
      if (!toastEl) {
        toastEl = document.createElement('div');
        toastEl.id = 'v21-toast';
        (document.body || document.documentElement).appendChild(toastEl);
      }
      toastEl.textContent = String(msg);
      toastEl.className = 'show' + (ok ? ' ok' : '');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(function () { if (toastEl) toastEl.className = ''; }, 2600);
    } catch (e) { }
  }

  /* ====================================================================== *
   *  8. 面板 DOM 与渲染
   * ====================================================================== */

  function ensureOverlay() {
    if (!document.body) return;
    var existing = byId('v21-overlay');
    if (existing) overlay = existing;
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'v21-overlay';
      overlay.className = 'v21-hidden';
      overlay.setAttribute('role', 'dialog');
      overlay.setAttribute('aria-modal', 'true');
      overlay.setAttribute('aria-labelledby', 'v21-title');
      overlay.innerHTML = [
        '<div class="v21-panel" tabindex="-1">',
        '  <header class="v21-head">',
        '    <div class="v21-brand"><small>FRONTLINE · V2.1 EXTRA OPS</small><b id="v21-title">每日签到</b></div>',
        '    <div class="v21-wallet" aria-label="当前资产">',
        '      <span><b id="v21-cp">0</b><small>CP</small></span>',
        '      <span class="gold"><b id="v21-gold">0</b><small>金币</small></span>',
        '    </div>',
        '    <button type="button" class="v21-x" data-v21-act="close" aria-label="关闭面板">✕</button>',
        '  </header>',
        '  <nav class="v21-tabs" aria-label="v2.1 模块">',
        '    <button type="button" class="v21-tab" data-v21-act="tab" data-v21-view="signin"><i>◈</i><span>每日签到</span></button>',
        '    <button type="button" class="v21-tab" data-v21-act="tab" data-v21-view="mastery"><i>✦</i><span>武器精通</span></button>',
        '    <span class="v21-tabnote" id="v21-tabnote"></span>',
        '  </nav>',
        '  <div class="v21-body" id="v21-body"></div>',
        '  <footer class="v21-foot"><span id="v21-footnote"></span><span class="v21-spacer"></span><span>ESC 关闭</span></footer>',
        '</div>'
      ].join('');
      document.body.appendChild(overlay);
    }
    if (overlay.getAttribute('data-v21-bound') !== '1') {
      overlay.setAttribute('data-v21-bound', '1');
      overlay.addEventListener('click', onOverlayClick);
    }
    bodyEl = byId('v21-body');
    panelEl = overlay.querySelector('.v21-panel');
  }

  function isOverlayOpen() {
    return !!(overlay && !hasClass(overlay, 'v21-hidden'));
  }

  function statBox(label, value, unit) {
    return '<div class="v21-stat"><small>' + esc(label) + '</small><div><b>' + esc(value) + '</b><em>' + esc(unit) + '</em></div></div>';
  }

  function renderSignIn() {
    ensureOverlay();
    if (!bodyEl) return;
    var plan = signInPlan();
    renderedDay = plan.today;
    var todayReward = SIGNIN_REWARDS[plan.day - 1];
    var pulse = justClaimedDay;
    justClaimedDay = 0;

    var heroTitle, heroNote;
    if (plan.clockAnomaly) {
      heroTitle = '系统时间异常 · 暂时无法签到';
      heroNote = '当前设备日期早于上次签到日期。请校准时间后再试，连续记录不会被清除。';
    } else if (plan.claimedToday) {
      heroTitle = '今日已签到 · 第 ' + plan.day + ' 天';
      heroNote = plan.day === 7
        ? '七日循环已完成，明日将从第 1 天开启新一轮。'
        : '明日签到将进入第 ' + (plan.day + 1) + ' 天；中断后从第 1 天重新开始。';
    } else if (plan.broken) {
      heroTitle = '今日可签到 · 第 1 天';
      heroNote = '上次签到已中断，今日从第 1 天重新开始。连续签到 7 天可领终极大礼。';
    } else if (plan.day === 1) {
      heroTitle = '今日可签到 · 第 1 天';
      heroNote = '新的 7 天循环开始。连续签到 7 天可领终极大礼；中断后从第 1 天重新开始。';
    } else {
      heroTitle = '今日可签到 · 第 ' + plan.day + ' 天';
      heroNote = '已连续签到 ' + (plan.day - 1) + ' 天，今日签到将解锁第 ' + plan.day + ' 天奖励。';
    }

    var html = '';
    html += '<div class="v21-hero">';
    html += '<div class="v21-hero-main"><small>DAILY CHECK-IN · 7-DAY CYCLE</small><h3>' + esc(heroTitle) + '</h3><p>' + esc(heroNote) + '</p></div>';
    html += '<div class="v21-hero-stats">';
    html += statBox('累计签到', fmt(state.signin.totalDays), '天');
    html += statBox('本轮进度', plan.clockAnomaly ? '—' : String(plan.day), '/ 7');
    html += '</div></div>';

    html += '<div class="v21-days">';
    for (var i = 0; i < SIGNIN_REWARDS.length; i++) {
      var day = i + 1;
      var rw = SIGNIN_REWARDS[i];
      var claimed = !!plan.claimed[i];
      var isToday = (day === plan.day) && !plan.clockAnomaly;
      var cls = 'v21-day';
      if (day === 7) cls += ' v21-day-big';
      if (claimed) cls += ' claimed';
      if (isToday) cls += ' today';
      if (!claimed && !isToday) cls += ' locked';
      if (pulse === day) cls += ' v21-pop';
      var stateText = claimed ? (isToday ? '✓ 今日已领' : '✓ 已领取') : (isToday ? '今日可领' : '待解锁');
      html += '<div class="' + cls + '">';
      html += '<span class="v21-day-no">DAY ' + day + '</span>';
      html += '<span class="v21-day-state">' + stateText + '</span>';
      html += '<span class="v21-day-rw">';
      if (rw.cp) html += '<span class="v21-rw cp"><b>' + fmt(rw.cp) + '</b><small>CP</small></span>';
      if (rw.gold) html += '<span class="v21-rw gold"><b>' + fmt(rw.gold) + '</b><small>金币</small></span>';
      html += '</span>';
      if (day === 7) html += '<em class="v21-day-gift">终极大礼</em>';
      html += '</div>';
    }
    html += '</div>';

    html += '<div class="v21-claimbar">';
    if (plan.canClaim) {
      html += '<div class="v21-claim-info"><b>今日奖励：' + esc(rewardText(todayReward)) + '</b><small>领取后立即到账，并计入累计签到天数 · 每日 00:00 刷新</small></div>';
      html += '<button type="button" class="v21-btn primary" data-v21-act="claim">领取今日奖励</button>';
    } else if (plan.claimedToday) {
      html += '<div class="v21-claim-info"><b>今日奖励已领取</b><small>下次签到倒计时 <span class="v21-count" id="v21-countdown">--:--:--</span> · 每日 00:00 刷新</small></div>';
      html += '<button type="button" class="v21-btn done" disabled>今日已领取</button>';
    } else {
      html += '<div class="v21-claim-info"><b>暂时无法签到</b><small>设备日期早于上次签到日期，请校准时间后再试。</small></div>';
      html += '<button type="button" class="v21-btn ghost" disabled>时间异常</button>';
    }
    html += '</div>';

    html += '<div class="v21-rules"><span>规则：每天可签到 1 次；连续签到进入下一天；断签后从第 1 天重新开始。</span><span>第 7 天终极大礼：' + esc(rewardText(SIGNIN_REWARDS[6])) + '</span></div>';

    bodyEl.innerHTML = html;
    updateCountdown();
  }

  function renderMastery() {
    ensureOverlay();
    if (!bodyEl) return;
    var list = trackedWeapons();
    var sum = masterySummary(list);

    var html = '';
    html += '<div class="v21-hero">';
    html += '<div class="v21-hero-main"><small>WEAPON MASTERY · FIELD LOG</small><h3>用每一把武器，打出自己的专精。</h3><p>普通击杀 +10 XP，爆头额外 +5 XP；僵尸击杀 +6 XP（爆头 +2）。升级自动发放 CP，等级上限 Lv.' + MAX_LEVEL + '。</p></div>';
    html += '<div class="v21-hero-stats">';
    html += statBox('已训练', String(sum.trained), '/ ' + sum.total + ' 把');
    html += statBox('累计击杀', fmt(sum.totalKills), '次');
    html += statBox('最高等级', 'Lv.' + sum.topLevel, sum.hasProgress ? (sum.topShort || '—') : '待出击');
    html += '</div></div>';

    html += '<div class="v21-listhead"><b>全部武器</b><small>ALL WEAPONS · 共 ' + list.length + ' 把 · 按军械库顺序</small><span>升级奖励自动到账</span></div>';

    if (!list.length) {
      html += '<div class="v21-empty">武器数据尚未就绪。请回到大厅稍候，再打开本面板。</div>';
      bodyEl.innerHTML = html;
      return;
    }

    html += '<div class="v21-mlist">';
    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      var cfg = item.cfg || {};
      var rec = state.mastery[item.id];
      var kills = rec ? nonNegInt(rec.kills) : 0;
      var hs = rec ? nonNegInt(rec.headshots) : 0;
      var info = masteryInfo(rec ? rec.xp : 0);
      var rewarded = rec ? Math.max(1, Math.min(MAX_LEVEL, Math.floor(Number(rec.rewarded)) || 1)) : 1;
      var pct = info.isMax ? 100 : Math.min(100, Math.round(info.into / info.need * 1000) / 10);
      var earned = earnedRewards(rewarded);
      var nextReward = info.isMax ? 0 : rewardForLevel(Math.min(MAX_LEVEL, info.level + 1));
      var name = cfg.name || cfg.short || item.id;
      var shortName = cfg.short || item.id;
      var icon = cfg.icon || '▰';
      var catLabel = CATEGORY_LABEL[item.cat] || '武器';
      var cardCls = 'v21-wcard' + (info.isMax ? ' maxed' : '') + (info.level >= 5 && !info.isMax ? ' high' : '');
      var xpText = info.isMax
        ? ('MAX · 累计 ' + fmt(info.total) + ' XP')
        : (fmt(info.into) + ' / ' + fmt(info.need) + ' XP · 还差 ' + fmt(info.need - info.into));
      var rwdLeft = info.isMax
        ? '<span class="v21-maxnote">已达最高等级 · 奖励已全部领取</span>'
        : ('<span>下一级奖励 <b>+' + fmt(nextReward) + ' CP</b></span>');

      html += '<div class="' + cardCls + '" data-v21-wid="' + esc(item.id) + '">';
      html += '<div class="v21-wtop">';
      html += '<span class="v21-wicon">' + esc(icon) + '</span>';
      html += '<div class="v21-wname"><b>' + esc(name) + '</b><small>' + esc(catLabel + ' · ' + shortName) + '</small></div>';
      html += '<div class="v21-wlv"><small>MASTERY</small><b><i>Lv.</i>' + info.level + '</b></div>';
      html += '</div>';
      html += '<div class="v21-wbar' + (info.isMax ? ' max' : '') + '"><i style="width:' + pct + '%"></i></div>';
      html += '<div class="v21-wmeta"><span>' + esc(xpText) + '</span><span>击杀 ' + fmt(kills) + ' · 爆头 ' + fmt(hs) + '</span></div>';
      html += '<div class="v21-wrwd">' + rwdLeft + '<span>已获 <b>' + fmt(earned) + ' CP</b></span></div>';
      html += '</div>';
    }
    html += '</div>';

    bodyEl.innerHTML = html;
  }

  function renderCurrent() {
    try {
      ensureOverlay();
      if (!bodyEl) return;
      if (activeView === 'mastery') renderMastery();
      else renderSignIn();
      refreshWalletUI();
    } catch (e) {
      console.error(LOG, 'render failed', e);
      if (bodyEl) bodyEl.innerHTML = '<div class="v21-empty">面板渲染失败：' + esc(e && e.message || e) + '</div>';
    }
  }

  function updateTabs() {
    if (!overlay) return;
    var tabs = overlay.querySelectorAll('[data-v21-view]');
    for (var i = 0; i < tabs.length; i++) {
      var on = tabs[i].getAttribute('data-v21-view') === activeView;
      if (on) tabs[i].classList.add('sel'); else tabs[i].classList.remove('sel');
      tabs[i].setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    setText(byId('v21-title'), activeView === 'mastery' ? '武器精通' : '每日签到');
    setText(byId('v21-tabnote'), activeView === 'mastery' ? '每把武器独立成长 · 满级 Lv.' + MAX_LEVEL : '7 天循环 · 每日 00:00 刷新');
    setText(byId('v21-footnote'), activeView === 'mastery' ? '击杀 XP 实时累计 · 升级 CP 自动到账' : '奖励直接计入 CP / 金币 · 数据保存在本机');
  }

  function setView(view) {
    activeView = view === 'mastery' ? 'mastery' : 'signin';
    updateTabs();
    renderCurrent();
  }

  function onOverlayClick(e) {
    if (e.target === overlay) { closeOverlay(); return; }
    var el = closestWith(e.target, 'data-v21-act');
    if (!el) return;
    var act = el.getAttribute('data-v21-act');
    if (act === 'close') {
      closeOverlay();
    } else if (act === 'tab') {
      setView(el.getAttribute('data-v21-view'));
      if (bodyEl) bodyEl.scrollTop = 0;
    } else if (act === 'claim') {
      if (el.disabled) return;
      claimSignIn();
    }
  }

  function openOverlay(view) {
    init();
    ensureStyle();
    ensureOverlay();
    if (!overlay) return;

    clearTimeout(closeTimer);
    closeTimer = 0;

    // 若扩展层面板正开着，先收起，避免两层遮罩叠在一起
    try {
      var eo = byId('exp-overlay');
      if (eo && !hasClass(eo, 'exp-hidden') && window.__EXP && typeof window.__EXP.close === 'function') {
        window.__EXP.close();
      }
    } catch (e) { }

    overlay.classList.remove('v21-hidden');
    // 强制重排，让过渡生效
    void overlay.offsetWidth;
    overlay.classList.remove('v21-fade');

    setView(view);
    if (bodyEl) bodyEl.scrollTop = 0;
    startCountdown();
    if (panelEl && panelEl.focus) { try { panelEl.focus(); } catch (e) { } }
    syncLobbyEntries();
  }

  function closeOverlay() {
    if (!overlay || hasClass(overlay, 'v21-hidden')) return;
    overlay.classList.add('v21-fade');
    stopCountdown();
    clearTimeout(closeTimer);
    closeTimer = setTimeout(function () {
      if (!overlay || !hasClass(overlay, 'v21-fade')) return;
      overlay.classList.add('v21-hidden');
      overlay.classList.remove('v21-fade');
      activeView = '';
    }, 170);
    syncLobbyEntries();
  }

  function updateCountdown() {
    // 跨天：如果面板一直开着且日期变了，重新渲染签到视图
    if (activeView === 'signin') {
      var t = todayStr();
      if (renderedDay && t !== renderedDay) {
        renderCurrent();
        return;
      }
    }
    var el = byId('v21-countdown');
    if (!el) return;
    var now = new Date();
    var next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
    var ms = Math.max(0, next.getTime() - now.getTime());
    var sec = Math.floor(ms / 1000);
    var h = Math.floor(sec / 3600);
    var m = Math.floor((sec % 3600) / 60);
    var s = sec % 60;
    setText(el, pad2(h) + ':' + pad2(m) + ':' + pad2(s));
  }

  function startCountdown() {
    if (countdownTimer) return;
    updateCountdown();
    countdownTimer = setInterval(function () {
      try { updateCountdown(); } catch (e) { }
    }, 1000);
  }

  function stopCountdown() {
    if (countdownTimer) { clearInterval(countdownTimer); countdownTimer = 0; }
  }

  function onKeyDown(e) {
    if ((e.key === 'Escape' || e.code === 'Escape') && isOverlayOpen()) {
      closeOverlay();
      if (e.preventDefault) e.preventDefault();
      if (e.stopImmediatePropagation) e.stopImmediatePropagation();
      else if (e.stopPropagation) e.stopPropagation();
    }
  }

  /* ====================================================================== *
   *  9. 大厅入口（签到 / 精通）
   * ====================================================================== */

  function ensureLobbyEntries() {
    if (!document.body) return null;
    var footer = document.querySelector('#lobby .cod-footer');
    if (!footer) return null;
    var box = byId('v21-lobby-entries');
    if (!box) {
      box = document.createElement('div');
      box.id = 'v21-lobby-entries';
      box.innerHTML = [
        '<button type="button" class="v21-entry v21-entry-signin" data-v21-entry="signin" aria-label="每日签到" title="每日签到">',
        '  <i class="v21-entry-ic">◈</i>',
        '  <span class="v21-entry-txt"><b>签到</b><small id="v21-entry-signin-sub">今日可领</small></span>',
        '  <em class="v21-entry-dot"></em>',
        '</button>',
        '<button type="button" class="v21-entry v21-entry-mastery" data-v21-entry="mastery" aria-label="武器精通" title="武器精通">',
        '  <i class="v21-entry-ic">✦</i>',
        '  <span class="v21-entry-txt"><b>精通</b><small id="v21-entry-mastery-sub">待出击</small></span>',
        '</button>'
      ].join('');
      box.addEventListener('click', function (e) {
        var btn = closestWith(e.target, 'data-v21-entry');
        if (!btn) return;
        if (e.preventDefault) e.preventDefault();
        if (e.stopPropagation) e.stopPropagation();
        if (btn.getAttribute('data-v21-entry') === 'signin') openOverlay('signin');
        else openOverlay('mastery');
      });
    }
    if (box.parentNode !== footer) {
      var anchor = footer.querySelector('#deploy-btn');
      if (anchor && anchor.parentNode === footer) footer.insertBefore(box, anchor);
      else footer.insertBefore(box, footer.firstChild);
    }
    return box;
  }

  function syncLobbyEntries() {
    try {
      var box = ensureLobbyEntries();
      if (!box) return;
      var plan = signInPlan();
      var signinBtn = box.querySelector('[data-v21-entry="signin"]');
      if (signinBtn) {
        if (plan.canClaim) signinBtn.classList.add('can-claim');
        else signinBtn.classList.remove('can-claim');
      }
      setText(byId('v21-entry-signin-sub'),
        plan.claimedToday ? '今日已签' : (plan.clockAnomaly ? '时间异常' : ('第' + plan.day + '天可领')));
      var sum = masterySummary(trackedWeapons());
      setText(byId('v21-entry-mastery-sub'), sum.hasProgress ? ('最高 Lv.' + sum.topLevel) : '待出击');
    } catch (e) { }
  }

  /* ====================================================================== *
   *  10. 初始化、轮询、事件
   * ====================================================================== */

  function attachHooks() {
    if (hooksAttached) return true;
    var G = window.GAME;
    if (!G || typeof G.on !== 'function') return false;
    try {
      G.on('kill', onKill);
      G.on('weaponRegistered', onWeaponRegistered);
      hooksAttached = true;
      return true;
    } catch (e) {
      console.warn(LOG, '注册 GAME hooks 失败', e);
      return false;
    }
  }

  function bindGlobals() {
    if (globalsBound) return;
    globalsBound = true;
    document.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('storage', onStorage);
  }

  function onStorage(e) {
    try {
      if (!e || (e.key !== null && e.key !== STORE_KEY)) return;
      var view = activeView;
      loadState();
      if (isOverlayOpen()) {
        activeView = view;
        renderCurrent();
      }
      syncLobbyEntries();
    } catch (err) { }
  }

  function tick() {
    try {
      if (!hooksAttached) attachHooks();
      var lobby = byId('lobby');
      if (lobby && !hasClass(lobby, 'hidden')) syncLobbyEntries();
    } catch (e) { }
  }

  function init() {
    if (!loaded) {
      try { loadState(); } catch (e) { state = defaultState(); console.warn(LOG, 'loadState failed', e); }
      loaded = true;
    }
    try { ensureStyle(); } catch (e) { console.warn(LOG, '注入样式失败', e); }
    try { bindGlobals(); } catch (e) { console.warn(LOG, '绑定全局事件失败', e); }
    try { attachHooks(); } catch (e) { console.warn(LOG, 'attachHooks failed', e); }
    try { syncLobbyEntries(); } catch (e) { }
    if (!tickTimer) tickTimer = setInterval(tick, 1500);
    inited = true;
    return true;
  }

  // 对外 API（保持最小面：init / openSignIn / openMastery）
  window.__V21_EXTRA = {
    init: function () { return init(); },
    openSignIn: function () {
      try { openOverlay('signin'); } catch (e) { console.error(LOG, 'openSignIn failed', e); }
    },
    openMastery: function () {
      try { openOverlay('mastery'); } catch (e) { console.error(LOG, 'openMastery failed', e); }
    },
    __signinMastery: true,
    version: VERSION
  };

  // 脚本加载后自动 init（若 DOM 还在解析则等 DOMContentLoaded）；init 幂等
  function autoInit() {
    try { init(); } catch (e) { console.error(LOG, 'auto init failed', e); }
  }
  try {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', autoInit);
    else autoInit();
  } catch (e) {
    console.error(LOG, 'auto init scheduling failed', e);
  }

  console.log(LOG, 'signin-mastery v' + VERSION + ' loaded');
})();
