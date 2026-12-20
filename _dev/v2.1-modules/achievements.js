/* ==========================================================================
 * 断层行动 v2.1 · 成就系统（独立模块）
 * 文件：_dev/v2.1-modules/achievements.js
 * 版本：2.1.0
 *
 * ── 集成方法 ─────────────────────────────────────────────────────────────
 * 1. 注入：把本文件原样内联到 script 标签（或 script src 外链），放在
 *    expansion.js 之后、body 结束之前即可。inject.py 会自动收集 v2.1-modules
 *    里的 *.js（按文件名排序，achievements.js 会排在其它 v2.1 模块之前）。
 * 2. 启动：集成层在页面就绪后调用一次
 *        window.__V21_ACH.init();
 *    幂等，返回 true=已就绪 / false=window.GAME 尚未出现（会每 200ms 自动重试）。
 *    兜底：若集成层没有调用，脚本在 DOM 就绪后会自动 init 一次；不想自动
 *    初始化可在加载前设置 window.__V21_ACH_NO_AUTO = 1。
 * 3. 入口按钮：大厅里自行放一个按钮，点击调用 window.__V21_ACH.openPanel()。
 *    例：<button onclick="__V21_ACH.openPanel()">成就</button>
 *    （本文件不自建大厅按钮，避免和集成层 / 其它 v2.1 模块的入口重复。）
 *    openPanel() 会自动关掉已打开的扩展层面板；ESC / 点遮罩 / ✕ 关闭。
 *    面板遮罩 z-index 9300（高于扩展层 9000），解锁 toast z-index 9700。
 * 4. 对 expansion.js 的要求（当前版本已满足，无需再改）：
 *      window.__EXP.meta()           → 活 meta 对象（发 CP 直接改）
 *      window.__EXP.saveMeta()       → 立即写回 fdc-meta-v1（v2.1 新导出）
 *      window.__EXP.refreshWallet()  → 立刻刷新大厅 / 扩展层钱包显示（v2.1 新导出）
 *    发 CP 流程：meta.cp += n; meta.totals.earned += n; __EXP.saveMeta();
 *    __EXP.refreshWallet(); 缺少 saveMeta 时回退为直接写 localStorage。
 * 5. 可选（建议集成）：expansion 设置里的“重置存档”不会清本模块的独立 key。
 *    若要连同成就一起清空，在它的重置分支里加：
 *        try { window.__V21_ACH.reset(); } catch (e) {}
 *    注意：仅重置成就而不重置 meta / career 的话，已满足的“经济 / 签到”类成就
 *    会在下一 tick 重新解锁并再次发奖；请只在“清空全部存档”这类完整重置时调用。
 * 6. “签到”类成就读签到精通模块的累计签到天数（见下方 SIGNIN_KEY）：模块已加载
 *    但还没签到过时按 0 天算；只有该模块完全不存在时才退化为本模块自己的
 *    “每日登录天数”兜底。签到是跨模块只读，不写对方的 key。
 *
 * ── 存档（localStorage）──────────────────────────────────────────────────
 * 本模块独占 key：'fdc-ach-v1'（schema v1，见 defaultState()）：
 *   {
 *     v: 1, createdAt, unlocked: { <成就id>: <解锁时间戳ms> },
 *     flags: { night, carryWin, pacifistWin, deaths8, tripleHead, goldenKill },
 *     weaponKills: { <武器id>: 击杀数 }, modeWins: { <模式id>: 胜场 },
 *     kills, headshots, zombieKills, wins, bestStreak, bestMatchKills,
 *     bestMatchHeadshots, bestWave, longestKill, longestHeadshot, longHeadshots,
 *     deaths, throws, sndPlants, taskClaims,
 *     taskRec: { date, counted },         // 当天已计入的每日任务领取数（去重）
 *     checkin: { last, days, streak },    // 每日登录兜底
 *     session: { active, started, mode, deaths, shots, headshotStreak }
 *   }
 * 为什么不塞进 meta？已读 expansion.js 的 loadMeta()：它按白名单逐字段拷贝
 * （cp/gold/owned/title/frame/day/claimed/settings/totals），未知字段在页面
 * 下次加载时会被丢弃，随后 saveMeta() 还会把它从 localStorage 抹掉。
 * 所以成就进度放独立 key；只读写 meta 的 cp / totals.earned（发奖用）、
 * cp / owned / totals.spent / totals.earned / totals.matches / day.* / claimed
 * （进度数据源），不往 meta 写入任何新字段。
 *
 * ── 数据口径 / 读到的 meta 字段 ──────────────────────────────────────────
 * - 击杀 / 爆头 / 僵尸 / 武器 / 连杀 / 单局峰值 / 波次 / 投掷 / 安包：由
 *   GAME.on 的 hook 实时累计。init 后会与 GAME.career 的 kills/wins/best
 *   取较大值做一次性衔接（历史生涯进度不丢，也不会重复计数）。
 *   仅统计 killer.isPlayer === true 且 victim !== killer 的击杀。
 * - 对局场次（match_*）读 meta.totals.matches（expansion 每次 matchEnd +1）。
 * - 胜场 / 模式胜场：本模块 matchEnd 里 winner === 0 且非 aborted 时自增
 *   （与 GAME.career.wins 口径一致；输了 / 平局 / 僵尸模式不计胜场）。
 * - 经济：meta.owned.length（已购商品数）、meta.totals.spent（消费）、
 *   meta.totals.earned（累计 CP 收入，含本模块发的成就奖励）、meta.cp（当前持有）。
 * - 每日任务领取次数：累计统计 meta.claimed 中 'YYYY-MM-DD:任务id' 的新增条目
 *   （meta.claimed 只保留今天，所以本模块自己累计并去重，见 taskRec）。
 * - 单日击杀 / 单日爆头：任意一天读取 meta.day.kills / meta.day.headshots 达标即永久解锁。
 * - 签到天数：优先读签到精通模块 localStorage['fdc-v21-signin-mastery-v1'].signin.totalDays
 *   （玩家在“签到”面板实际领取的累计天数）。该模块全局 window.__V21_EXTRA 已加载但
 *   还没签过到时按 0 天算（不会用登录天数冒充签到）；只有该模块完全不存在时才退化
 *   为每天进入游戏 +1 的本模块 checkin.days。签到是跨模块只读，不写对方的 key。
 *
 * ── 监听的 GAME 事件 ─────────────────────────────────────────────────────
 *   kill         { killer, victim, headshot, weapon, distance?, zombie? }
 *   death        { killer, victim, weapon }（victim.isPlayer 才处理）
 *   matchStart   { mode, map }
 *   matchEnd     { winner, mode, map, scores, kills, deaths, headshots, score, aborted? }
 *   wave         { wave }                         （僵尸模式新一波）
 *   throw        { type, remaining }              （手雷 / 闪光 / 烟雾）
 *   equipThrow   { type }                         （战斧 / 粘弹 / 燃烧瓶，index.html 8548）
 *   fire         { weapon, ads, hit, ... }        （只用于“和平主义者”的开火计数）
 *   ext-sndPlanted { mode:'snd', site }           （玩家成功安包；index.html 16816）
 * 另读 GAME.goldenActive 判断金色时刻击杀；不监听 hudTick / damage（太频繁且用不上）。
 * 说明：'throw' / 'fire' / 'ext-sndPlanted' 不在任务列出的 hooks 名单里，但
 * index.html 里确实由 fireEvt 发出，GAME.on 对任意事件名可用；已核对过调用点。
 *
 * ── 对外 API：window.__V21_ACH ────────────────────────────────────────────
 *   init()           挂 hook / 补签到 / 结算历史进度；幂等。
 *   openPanel()      创建并打开成就面板，返回 true/false。
 *   closePanel()     关闭面板。
 *   isOpen()         面板是否打开。
 *   stats()          返回当前快照（纯数据）：{ version, total, unlocked, percent,
 *                    cpEarned, cpPool, hiddenTotal, hiddenUnlocked, byCategory,
 *                    counters, list:[{ id, category, categoryName, hidden, unlocked,
 *                    unlockedAt, goal, progress, percent, reward, icon, name,
 *                    desc }] }；隐藏成就未解锁时 name/desc 已打码。
 *   refresh()        立即执行一次 tick（同步 meta / 每日任务 / 评估）并返回 stats()。
 *   reset()          清空 'fdc-ach-v1'（见上面集成第 5 条的注意）。
 *   storageKey       'fdc-ach-v1'
 *
 * ── 实现约定 ──────────────────────────────────────────────────────────────
 * - 以 ES5 语法为主（const/let/箭头函数均未使用；仅 CSS 字符串用模板字面量）；
 *   全部入口 try/catch 隔离，任何异常都不影响游戏主循环。
 * - 所有 DOM id 以 v21ach- 开头，样式只在 #v21ach-overlay / #v21ach-toasts /
 *   .v21ach-* 内生效；复用 expansion.css 的 --exp-* CSS 变量（带兜底色）。
 * - 解锁顺序：先写 state.unlocked 并发 CP（即时 saveMeta + saveState），
 *   再入 toast 队列（顶部居中，逐条播放，带成就名 + 奖励 CP）。
 * - 初次 init 的历史回顾解锁合并成一条 toast，避免刷屏；之后每次解锁单独 toast。
 * - 进度条 / 列表每次 stats() 即时从 state + meta 计算，不缓存冗余进度。
 * ========================================================================== */
(function (global) {
  'use strict';

  var VERSION = '2.1.0';
  var LOG = '[V21-ACH]';
  var ACH_KEY = 'fdc-ach-v1';
  var META_KEY = 'fdc-meta-v1';
  var SIGNIN_KEY = 'fdc-v21-signin-mastery-v1';

  // 防重复加载：与 v2.1 其它模块约定一致，重复注入时直接复用已有实例
  if (global.__V21_ACH && global.__V21_ACH.version) {
    try { console.warn(LOG, 'achievements already loaded, skip duplicate'); } catch (e) { }
    return;
  }

  /* --------------------------------------------------------------------- *
   *  小工具
   * --------------------------------------------------------------------- */

  var WARNED = {};
  function warn(msg, err) {
    try {
      if (!WARNED[msg]) {
        WARNED[msg] = 1;
        console.warn(LOG, msg, err || '');
      }
    } catch (e) { }
  }
  function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function num(v) { var n = Number(v); return isFinite(n) && n >= 0 ? n : 0; }
  function int(v) { return Math.floor(num(v)); }
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function fmt(n) { return (Math.round(Number(n) || 0)).toLocaleString('en-US'); }
  function dateStr(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function todayStr() { return dateStr(new Date()); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      if (c === '&') return '&amp;';
      if (c === '<') return '&lt;';
      if (c === '>') return '&gt;';
      if (c === '"') return '&quot;';
      return '&#39;';
    });
  }

  /* --------------------------------------------------------------------- *
   *  成就定义（53 项）
   * --------------------------------------------------------------------- */

  var CATS = [
    { id: 'combat', name: '战斗' },
    { id: 'match', name: '对局' },
    { id: 'weapon', name: '武器' },
    { id: 'economy', name: '经济' },
    { id: 'daily', name: '日常' },
    { id: 'secret', name: '隐藏' }
  ];

  function catName(id) {
    for (var i = 0; i < CATS.length; i++) if (CATS[i].id === id) return CATS[i].name;
    return id || '';
  }

  var PISTOL_IDS = ['pistol', 'revolver', 'apistol', 'j358', 'g18'];
  var SNIPER_IDS = ['sniper', 'q33'];
  var SHOTGUN_IDS = ['shotgun', 'by15'];
  var EXPLOSIVE_IDS = ['frag', 'grenade', 'sticky', 'molotov', 'c4', 'airstrike', 'war', 'acid', 'gunship', 'orbital', 'explosive'];
  // “全能兵王”只统计真正的武器击杀，排除投掷物 / 技能 / 载具等 weapon 字段值
  var NON_GUN_IDS = ['frag', 'grenade', 'flash', 'smoke', 'sticky', 'molotov', 'c4', 'airstrike', 'war', 'acid', 'gunship', 'orbital', 'explosive', 'tomahawk', 'vehicle', 'k9', 'zombie', 'unknown', ''];

  function counter(key) {
    return function (s) { return Number(s[key]) || 0; };
  }
  function metaVal(fn) {
    return function (s, m) { return fn(m || {}); };
  }
  function flagVal(key) {
    return function (s) { return s.flags && s.flags[key] ? 1 : 0; };
  }
  function modeVal(id) {
    return function (s) { return (s.modeWins && Number(s.modeWins[id])) || 0; };
  }
  function wk(s, id) { return (s.weaponKills && Number(s.weaponKills[id])) || 0; }
  function weaponSum(ids) {
    return function (s) {
      var n = 0;
      for (var i = 0; i < ids.length; i++) n += wk(s, ids[i]);
      return n;
    };
  }

  var ACHS = [
    /* ── 战斗 (9) ────────────────────────────────────────────────────── */
    { id: 'kill_1', cat: 'combat', icon: '✦', name: '初露锋芒', desc: '累计击杀 1 名敌人', goal: 1, reward: 50, value: counter('kills') },
    { id: 'kill_10', cat: 'combat', icon: '✧', name: '十人斩', desc: '累计击杀 10 名敌人', goal: 10, reward: 80, value: counter('kills') },
    { id: 'kill_100', cat: 'combat', icon: '☠', name: '百人斩', desc: '累计击杀 100 名敌人', goal: 100, reward: 200, value: counter('kills') },
    { id: 'kill_1000', cat: 'combat', icon: '☠', name: '千人斩', desc: '累计击杀 1000 名敌人', goal: 1000, reward: 600, value: counter('kills') },
    { id: 'head_1', cat: 'combat', icon: '◎', name: '爆头入门', desc: '累计爆头击杀 1 次', goal: 1, reward: 50, value: counter('headshots') },
    { id: 'head_25', cat: 'combat', icon: '◎', name: '精准射手', desc: '累计爆头击杀 25 次', goal: 25, reward: 150, value: counter('headshots') },
    { id: 'head_100', cat: 'combat', icon: '◎', name: '爆头机器', desc: '累计爆头击杀 100 次', goal: 100, reward: 350, value: counter('headshots') },
    { id: 'zombie_50', cat: 'combat', icon: '☣', name: '尸潮克星', desc: '累计击杀 50 只僵尸', goal: 50, reward: 150, value: counter('zombieKills') },
    { id: 'longshot_3', cat: 'combat', icon: '➹', name: '百步穿杨', desc: '在 35 米外爆头击杀 3 次', goal: 3, reward: 180, value: counter('longHeadshots') },

    /* ── 对局 (19) ───────────────────────────────────────────────────── */
    { id: 'match_1', cat: 'match', icon: '▣', name: '初入战场', desc: '累计参与 1 场对局', goal: 1, reward: 40, value: metaVal(function (m) { return (m.totals && Number(m.totals.matches)) || 0; }) },
    { id: 'match_10', cat: 'match', icon: '▦', name: '常驻战力', desc: '累计参与 10 场对局', goal: 10, reward: 100, value: metaVal(function (m) { return (m.totals && Number(m.totals.matches)) || 0; }) },
    { id: 'match_50', cat: 'match', icon: '▤', name: '百战老兵', desc: '累计参与 50 场对局', goal: 50, reward: 300, value: metaVal(function (m) { return (m.totals && Number(m.totals.matches)) || 0; }) },
    { id: 'win_1', cat: 'match', icon: '★', name: '首战告捷', desc: '累计赢得 1 场对局', goal: 1, reward: 60, value: counter('wins') },
    { id: 'win_10', cat: 'match', icon: '★', name: '常胜将军', desc: '累计赢得 10 场对局', goal: 10, reward: 250, value: counter('wins') },
    { id: 'win_50', cat: 'match', icon: '★', name: '战场统帅', desc: '累计赢得 50 场对局', goal: 50, reward: 600, value: counter('wins') },
    { id: 'streak_3', cat: 'match', icon: '⚡', name: '连杀起步', desc: '单次存活内达成 3 连杀', goal: 3, reward: 80, value: counter('bestStreak') },
    { id: 'streak_5', cat: 'match', icon: '⚡', name: '杀红了眼', desc: '单次存活内达成 5 连杀', goal: 5, reward: 140, value: counter('bestStreak') },
    { id: 'streak_10', cat: 'match', icon: '⚡', name: '死神降临', desc: '单次存活内达成 10 连杀', goal: 10, reward: 300, value: counter('bestStreak') },
    { id: 'best_10', cat: 'match', icon: '✹', name: '单局十杀', desc: '单局击杀达到 10 人', goal: 10, reward: 120, value: counter('bestMatchKills') },
    { id: 'best_20', cat: 'match', icon: '✹', name: '单局二十杀', desc: '单局击杀达到 20 人', goal: 20, reward: 250, value: counter('bestMatchKills') },
    { id: 'wave_5', cat: 'match', icon: '≈', name: '波次幸存者', desc: '在僵尸尸潮中抵达第 5 波', goal: 5, reward: 120, value: counter('bestWave') },
    { id: 'wave_10', cat: 'match', icon: '≈', name: '尸潮主宰', desc: '在僵尸尸潮中抵达第 10 波', goal: 10, reward: 300, value: counter('bestWave') },
    { id: 'tdm_1', cat: 'match', icon: '⚑', name: '团队荣耀', desc: '赢得 1 场团队死斗', goal: 1, reward: 80, value: modeVal('tdm') },
    { id: 'dom_1', cat: 'match', icon: '⚑', name: '据点争夺者', desc: '赢得 1 场据点争夺', goal: 1, reward: 100, value: modeVal('domination') },
    { id: 'snd_plants_3', cat: 'match', icon: '✸', name: '爆破专家', desc: '在搜索与摧毁中成功安放炸弹 3 次', goal: 3, reward: 200, value: counter('sndPlants') },
    { id: 'mode_master_3', cat: 'match', icon: '❖', name: '全能模式王', desc: '在 3 种不同模式中获胜', goal: 3, reward: 300, value: function (s) { var n = 0, map = s.modeWins || {}; for (var k in map) if (has(map, k) && Number(map[k]) > 0) n++; return n; } },
    { id: 'throw_20', cat: 'match', icon: '✥', name: '投掷达人', desc: '累计投掷 20 枚手雷或战术装备', goal: 20, reward: 120, value: counter('throws') },
    { id: 'explosive_10', cat: 'match', icon: '✹', name: '爆破鬼才', desc: '使用爆炸物累计击杀 10 名敌人', goal: 10, reward: 180, value: weaponSum(EXPLOSIVE_IDS) },

    /* ── 武器 (6) ────────────────────────────────────────────────────── */
    { id: 'ak_25', cat: 'weapon', icon: 'AK', name: 'AK 信仰', desc: '使用 AK-47 累计击杀 25 人', goal: 25, reward: 160, value: weaponSum(['ak']) },
    { id: 'sniper_20', cat: 'weapon', icon: '狙', name: '狙击精英', desc: '使用狙击步枪累计击杀 20 人', goal: 20, reward: 180, value: weaponSum(SNIPER_IDS) },
    { id: 'knife_5', cat: 'weapon', icon: '刃', name: '利刃出鞘', desc: '使用 M9 战术刀击杀 5 人', goal: 5, reward: 150, value: weaponSum(['knife']) },
    { id: 'pistol_20', cat: 'weapon', icon: '枪', name: '手枪专家', desc: '使用手枪类武器击杀 20 人', goal: 20, reward: 150, value: weaponSum(PISTOL_IDS) },
    { id: 'shotgun_20', cat: 'weapon', icon: '霰', name: '霰弹行家', desc: '使用霰弹枪击杀 20 人', goal: 20, reward: 150, value: weaponSum(SHOTGUN_IDS) },
    { id: 'all_weapons_8', cat: 'weapon', icon: '全', name: '全能兵王', desc: '使用 8 种不同的武器取得击杀', goal: 8, reward: 300, value: function (s) { var n = 0, map = s.weaponKills || {}; for (var k in map) if (has(map, k) && Number(map[k]) > 0 && NON_GUN_IDS.indexOf(k) < 0) n++; return n; } },

    /* ── 经济 (6) ────────────────────────────────────────────────────── */
    { id: 'shop_1', cat: 'economy', icon: '◈', name: '首次购物', desc: '在商店购买任意 1 件商品', goal: 1, reward: 60, value: metaVal(function (m) { return Array.isArray(m.owned) ? m.owned.length : 0; }) },
    { id: 'shop_6', cat: 'economy', icon: '◈', name: '购物达人', desc: '累计拥有 6 件商店商品', goal: 6, reward: 180, value: metaVal(function (m) { return Array.isArray(m.owned) ? m.owned.length : 0; }) },
    { id: 'spend_3000', cat: 'economy', icon: '◈', name: '消费先锋', desc: '累计消费达到 3,000', goal: 3000, reward: 180, value: metaVal(function (m) { return (m.totals && Number(m.totals.spent)) || 0; }) },
    { id: 'earn_5000', cat: 'economy', icon: '◈', name: '收入达人', desc: '累计获得 5,000 CP', goal: 5000, reward: 200, value: metaVal(function (m) { return (m.totals && Number(m.totals.earned)) || 0; }) },
    { id: 'save_5000', cat: 'economy', icon: '◈', name: '小有积蓄', desc: '持有 CP 达到 5,000', goal: 5000, reward: 150, value: metaVal(function (m) { return Number(m.cp) || 0; }) },
    { id: 'save_10000', cat: 'economy', icon: '◈', name: '腰缠万贯', desc: '持有 CP 达到 10,000', goal: 10000, reward: 300, value: metaVal(function (m) { return Number(m.cp) || 0; }) },

    /* ── 日常 (7) ────────────────────────────────────────────────────── */
    { id: 'checkin_1', cat: 'daily', icon: '✓', name: '新兵报到', desc: '累计签到 1 天（每日签到面板 / 每日登录）', goal: 1, reward: 50, value: function (s) { return signinDaysValue(s); } },
    { id: 'checkin_3', cat: 'daily', icon: '✓', name: '坚持不懈', desc: '累计签到 3 天', goal: 3, reward: 120, value: function (s) { return signinDaysValue(s); } },
    { id: 'checkin_7', cat: 'daily', icon: '✓', name: '全勤一周', desc: '累计签到 7 天', goal: 7, reward: 300, value: function (s) { return signinDaysValue(s); } },
    { id: 'task_1', cat: 'daily', icon: '▦', name: '初次领奖', desc: '累计领取 1 次每日任务奖励', goal: 1, reward: 60, value: counter('taskClaims') },
    { id: 'task_10', cat: 'daily', icon: '▦', name: '任务达人', desc: '累计领取 10 次每日任务奖励', goal: 10, reward: 220, value: counter('taskClaims') },
    { id: 'day_kills_20', cat: 'daily', icon: '☀', name: '今日之星', desc: '在任意一天内击杀 20 名敌人', goal: 20, reward: 120, value: metaVal(function (m) { return (m.day && Number(m.day.kills)) || 0; }) },
    { id: 'day_headshots_10', cat: 'daily', icon: '◎', name: '今日准星', desc: '在任意一天内爆头击杀 10 次', goal: 10, reward: 100, value: metaVal(function (m) { return (m.day && Number(m.day.headshots)) || 0; }) },

    /* ── 隐藏 (6) ────────────────────────────────────────────────────── */
    { id: 'secret_night', cat: 'secret', icon: '☾', name: '夜猫子', desc: '在凌晨 0:00 至 4:59 之间完成一场对局', hint: '试试在凌晨 0:00 到 5:00 之间打完一场对局。', goal: 1, reward: 150, hidden: true, value: flagVal('night') },
    { id: 'secret_carry', cat: 'secret', icon: '☺', name: '躺赢', desc: '单局 0 击杀且赢得胜利', hint: '有时候，什么都不做也能赢下对局。', goal: 1, reward: 180, hidden: true, value: flagVal('carryWin') },
    { id: 'secret_pacifist', cat: 'secret', icon: '☮', name: '和平主义者', desc: '单局未开一枪且赢得胜利', hint: '一枪不开，也要赢下对局。', goal: 1, reward: 250, hidden: true, value: flagVal('pacifistWin') },
    { id: 'secret_deaths_8', cat: 'secret', icon: '☠', name: '人形自走经验包', desc: '单局阵亡 8 次', hint: '阵亡，也是战术的一部分……', goal: 1, reward: 120, hidden: true, value: flagVal('deaths8') },
    { id: 'secret_triple_head', cat: 'secret', icon: '◎', name: '爆头三连', desc: '单局内连续 3 次击杀均为爆头', hint: '连续三次爆头击杀，中间不能有普通击杀。', goal: 1, reward: 180, hidden: true, value: flagVal('tripleHead') },
    { id: 'secret_golden', cat: 'secret', icon: '★', name: '黄金猎手', desc: '在金色时刻中击杀敌人', hint: '金色时刻降临时，把握机会。', goal: 1, reward: 160, hidden: true, value: flagVal('goldenKill') }
  ];

  /* --------------------------------------------------------------------- *
   *  存档（独立 key，白名单清洗）
   * --------------------------------------------------------------------- */

  function defaultSession() {
    return { active: false, started: false, mode: '', deaths: 0, shots: 0, headshotStreak: 0 };
  }

  function defaultState() {
    return {
      v: 1,
      createdAt: 0,
      unlocked: {},
      flags: {},
      weaponKills: {},
      modeWins: {},
      kills: 0, headshots: 0, zombieKills: 0, wins: 0,
      bestStreak: 0, bestMatchKills: 0, bestMatchHeadshots: 0, bestWave: 0,
      longestKill: 0, longestHeadshot: 0, longHeadshots: 0,
      deaths: 0, throws: 0, sndPlants: 0, taskClaims: 0,
      taskRec: { date: '', counted: 0 },
      checkin: { last: '', days: 0, streak: 0 },
      session: defaultSession()
    };
  }

  var NUM_FIELDS = ['kills', 'headshots', 'zombieKills', 'wins', 'bestStreak', 'bestMatchKills',
    'bestMatchHeadshots', 'bestWave', 'longestKill', 'longestHeadshot', 'longHeadshots',
    'deaths', 'throws', 'sndPlants', 'taskClaims'];

  function loadState() {
    var d = defaultState();
    try {
      var raw = JSON.parse(localStorage.getItem(ACH_KEY) || 'null');
      if (!raw || typeof raw !== 'object') return d;

      d.createdAt = int(raw.createdAt);

      if (raw.unlocked && typeof raw.unlocked === 'object') {
        var keys = Object.keys(raw.unlocked);
        for (var i = 0; i < keys.length; i++) {
          var id = keys[i];
          if (id === '__proto__' || id === 'constructor' || id === 'prototype') continue;
          var at = Number(raw.unlocked[id]);
          if (isFinite(at) && at > 0) d.unlocked[id] = at;
        }
      }
      if (raw.flags && typeof raw.flags === 'object') {
        var fkeys = Object.keys(raw.flags);
        for (var f = 0; f < fkeys.length; f++) {
          if (fkeys[f] === '__proto__' || fkeys[f] === 'constructor' || fkeys[f] === 'prototype') continue;
          if (raw.flags[fkeys[f]]) d.flags[fkeys[f]] = 1;
        }
      }
      if (raw.weaponKills && typeof raw.weaponKills === 'object') {
        var wkeys = Object.keys(raw.weaponKills);
        for (var w = 0; w < wkeys.length; w++) {
          var wkId = wkeys[w];
          if (wkId === '__proto__' || wkId === 'constructor' || wkId === 'prototype') continue;
          var wv = int(raw.weaponKills[wkId]);
          if (wv > 0) d.weaponKills[wkId] = wv;
        }
      }
      if (raw.modeWins && typeof raw.modeWins === 'object') {
        var mkeys = Object.keys(raw.modeWins);
        for (var mi = 0; mi < mkeys.length; mi++) {
          var mk = mkeys[mi];
          if (mk === '__proto__' || mk === 'constructor' || mk === 'prototype') continue;
          var mv = int(raw.modeWins[mk]);
          if (mv > 0) d.modeWins[mk] = mv;
        }
      }
      for (var n = 0; n < NUM_FIELDS.length; n++) d[NUM_FIELDS[n]] = num(raw[NUM_FIELDS[n]]);

      if (raw.taskRec && typeof raw.taskRec === 'object') {
        d.taskRec.date = typeof raw.taskRec.date === 'string' ? raw.taskRec.date : '';
        d.taskRec.counted = int(raw.taskRec.counted);
      }
      if (raw.checkin && typeof raw.checkin === 'object') {
        d.checkin.last = typeof raw.checkin.last === 'string' ? raw.checkin.last : '';
        d.checkin.days = int(raw.checkin.days);
        d.checkin.streak = int(raw.checkin.streak);
      }
      if (raw.session && typeof raw.session === 'object') {
        d.session.active = !!raw.session.active;
        d.session.started = !!raw.session.started;
        d.session.mode = typeof raw.session.mode === 'string' ? raw.session.mode : '';
        d.session.deaths = int(raw.session.deaths);
        d.session.shots = int(raw.session.shots);
        d.session.headshotStreak = int(raw.session.headshotStreak);
      }
    } catch (e) {
      warn('读取成就存档失败，使用新档', e);
      return defaultState();
    }
    return d;
  }

  var state = loadState();

  function saveState() {
    try {
      localStorage.setItem(ACH_KEY, JSON.stringify(state));
      return true;
    } catch (e) {
      warn('写入成就存档失败', e);
      return false;
    }
  }

  /* --------------------------------------------------------------------- *
   *  meta / 签到（跨模块只读）
   * --------------------------------------------------------------------- */

  function getMeta() {
    try {
      var E = global.__EXP;
      if (E && typeof E.meta === 'function') {
        var m = E.meta();
        if (m && typeof m === 'object') return m;
      }
    } catch (e) { }
    try {
      var raw = JSON.parse(localStorage.getItem(META_KEY) || 'null');
      if (raw && typeof raw === 'object') return raw;
    } catch (e) { }
    return null;
  }

  // 签到精通模块的累计签到天数；读不到返回 -1
  function readSigninDays() {
    try {
      var raw = JSON.parse(localStorage.getItem(SIGNIN_KEY) || 'null');
      if (raw && raw.signin && typeof raw.signin === 'object') {
        var n = Number(raw.signin.totalDays);
        if (isFinite(n) && n >= 0) return Math.floor(n);
      }
    } catch (e) { }
    return -1;
  }

  // 签到精通模块是否已加载（它还没有存档时按 0 天算，不拿“登录天数”冒充签到）
  function signinModuleLoaded() {
    try {
      return !!(global.__V21_EXTRA && (global.__V21_EXTRA.__signinMastery || typeof global.__V21_EXTRA.openSignIn === 'function'));
    } catch (e) { return false; }
  }

  // 签到天数：优先真实签到；模块完全不存在时才退化为本模块的“每日登录天数”
  function signinDaysValue(s) {
    var n = readSigninDays();
    if (n >= 0) return n;
    if (signinModuleLoaded()) return 0;
    return (s.checkin && Number(s.checkin.days)) || 0;
  }

  /* --------------------------------------------------------------------- *
   *  CP 奖励 / 钱包刷新
   * --------------------------------------------------------------------- */

  function refreshWalletDom() {
    try {
      if (global.__EXP && typeof global.__EXP.refreshWallet === 'function') {
        global.__EXP.refreshWallet();
        return;
      }
    } catch (e) { }
    try {
      var m = getMeta();
      if (!m) return;
      var bs = document.querySelectorAll('#lobby .wallet b');
      if (bs && bs.length) bs[0].textContent = fmt(m.cp);
      var ce = document.getElementById('exp-cp');
      if (ce) ce.textContent = fmt(m.cp);
    } catch (e) { }
  }

  // 发奖：只改 expansion meta 已有的 cp / totals.earned，再让它自己的 saveMeta 落盘
  function grantCP(amount) {
    amount = Number(amount) || 0;
    if (amount <= 0) return;
    var E = global.__EXP;
    var live = null;
    try { if (E && typeof E.meta === 'function') live = E.meta(); } catch (e) { }

    if (live && typeof live === 'object') {
      live.cp = (Number(live.cp) || 0) + amount;
      if (!live.totals || typeof live.totals !== 'object') live.totals = {};
      live.totals.earned = (Number(live.totals.earned) || 0) + amount;
      var saved = false;
      try {
        if (E && typeof E.saveMeta === 'function') { E.saveMeta(); saved = true; }
      } catch (e) { }
      if (!saved) {
        try { localStorage.setItem(META_KEY, JSON.stringify(live)); } catch (e) { warn('发放 CP 写入失败', e); }
      }
    } else {
      try {
        var raw = JSON.parse(localStorage.getItem(META_KEY) || '{}') || {};
        raw.cp = (Number(raw.cp) || 0) + amount;
        if (!raw.totals || typeof raw.totals !== 'object') raw.totals = {};
        raw.totals.earned = (Number(raw.totals.earned) || 0) + amount;
        localStorage.setItem(META_KEY, JSON.stringify(raw));
      } catch (e) { warn('发放 CP 失败', e); }
    }
    refreshWalletDom();
  }

  /* --------------------------------------------------------------------- *
   *  进度读取 / 每日任务 / 签到
   * --------------------------------------------------------------------- */

  function progressOf(def, m) {
    try {
      var v = Number(def.value(state, m || getMeta()));
      if (!isFinite(v) || v < 0) return 0;
      return v;
    } catch (e) {
      warn('读取成就进度失败: ' + def.id, e);
      return 0;
    }
  }

  function doCheckin() {
    var today = todayStr();
    var c = state.checkin;
    if (!c || typeof c !== 'object') c = state.checkin = { last: '', days: 0, streak: 0 };
    if (c.last === today) return false;
    var y = dateStr(new Date(Date.now() - 86400000));
    c.streak = c.last === y ? (Number(c.streak) || 0) + 1 : 1;
    c.last = today;
    c.days = (Number(c.days) || 0) + 1;
    saveState();
    return true;
  }

  // meta.claimed 只保留当天：按当天前缀计数，与上次已计入数比较，只加新增
  function syncTaskClaims(m) {
    if (!m) return false;
    var today = todayStr();
    var claimed = Array.isArray(m.claimed) ? m.claimed : [];
    var cnt = 0;
    for (var i = 0; i < claimed.length; i++) {
      var k = claimed[i];
      if (typeof k === 'string' && k.indexOf(today + ':') === 0) cnt++;
    }
    var r = state.taskRec;
    if (!r || typeof r !== 'object') r = state.taskRec = { date: '', counted: 0 };
    var changed = false;
    if (r.date !== today) { r.date = today; r.counted = 0; changed = true; }
    var counted = Number(r.counted) || 0;
    if (cnt > counted) {
      state.taskClaims = (Number(state.taskClaims) || 0) + (cnt - counted);
      r.counted = cnt;
      changed = true;
    } else if (cnt < counted) {
      r.counted = cnt;
      changed = true;
    }
    if (changed) saveState();
    return changed;
  }

  /* --------------------------------------------------------------------- *
   *  评估 / 解锁 / 发放奖励
   * --------------------------------------------------------------------- */

  var evaluating = false;
  var evalPending = false;

  function countUnlocked() {
    var n = 0;
    for (var i = 0; i < ACHS.length; i++) if (state.unlocked[ACHS[i].id]) n++;
    return n;
  }

  // 循环扫描直到没有新解锁（奖励 CP 可能把“持有 CP / 累计收入”类成就顶过线）
  function evaluate(opts) {
    opts = opts || {};
    if (evaluating) { evalPending = true; return { unlocked: [], cp: 0 }; }
    evaluating = true;
    var newly = [], cp = 0;
    try {
      for (var pass = 0; pass < 6; pass++) {
        var m = getMeta();
        var any = false;
        for (var i = 0; i < ACHS.length; i++) {
          var def = ACHS[i];
          if (state.unlocked[def.id]) continue;
          if (progressOf(def, m) >= def.goal) {
            state.unlocked[def.id] = Date.now();
            newly.push(def);
            cp += def.reward;
            saveState();
            grantCP(def.reward);
            any = true;
          }
        }
        if (!any) break;
      }
    } catch (e) {
      warn('evaluate 失败', e);
    } finally {
      evaluating = false;
    }
    if (newly.length) {
      if (!opts.silent) {
        for (var j = 0; j < newly.length; j++) queueAchToast(newly[j]);
      }
      refreshPanelIfOpen();
    }
    if (evalPending) {
      evalPending = false;
      setTimeout(function () { evaluate(); }, 0);
    }
    return { unlocked: newly, cp: cp };
  }

  /* --------------------------------------------------------------------- *
   *  GAME hooks
   * --------------------------------------------------------------------- */

  function ensureSession() {
    var s = state.session;
    if (!s || typeof s !== 'object') s = state.session = defaultSession();
    if (!s.active) {
      s.active = true; s.started = false; s.mode = '';
      s.deaths = 0; s.shots = 0; s.headshotStreak = 0;
    }
    return s;
  }

  function resetStaleSession() {
    try {
      var gs = global.GAME && global.GAME.state;
      if (gs !== 'PLAYING' && gs !== 'PAUSED') state.session = defaultSession();
    } catch (e) {
      state.session = defaultSession();
    }
  }

  function seedFromCareer() {
    try {
      var G = global.GAME;
      var c = G && G.career;
      if (!c) return;
      var ck = int(c.kills), cw = int(c.wins), cb = int(c.best);
      if (ck > state.kills) state.kills = ck;
      if (cw > state.wins) state.wins = cw;
      if (cb > state.bestMatchKills) state.bestMatchKills = cb;
    } catch (e) { warn('career 数据读取失败', e); }
  }

  function normWeapon(w) {
    if (w && typeof w === 'object') w = w.id;
    if (typeof w !== 'string') return '';
    return w.replace(/^\s+|\s+$/g, '').toLowerCase();
  }

  function onKill(p) {
    if (!inited || !p) return;
    try {
      var k = p.killer, v = p.victim;
      if (!k || k.isPlayer !== true) return;
      if (!v || v === k) return;

      var s = ensureSession();
      var hs = !!p.headshot;
      var isZ = p.zombie === true || !!(v && v.role === 'zombie');

      state.kills = (Number(state.kills) || 0) + 1;
      if (isZ) state.zombieKills = (Number(state.zombieKills) || 0) + 1;

      if (hs) {
        state.headshots = (Number(state.headshots) || 0) + 1;
        s.headshotStreak = (Number(s.headshotStreak) || 0) + 1;
        if (s.headshotStreak >= 3) state.flags.tripleHead = 1;
      } else {
        s.headshotStreak = 0;
      }

      var wid = normWeapon(p.weapon);
      if (wid && wid !== '__proto__' && wid !== 'constructor' && wid !== 'prototype') {
        state.weaponKills[wid] = (Number(state.weaponKills[wid]) || 0) + 1;
      }

      if (typeof p.distance === 'number' && isFinite(p.distance) && p.distance > 0) {
        if (p.distance > (Number(state.longestKill) || 0)) state.longestKill = p.distance;
        if (hs) {
          if (p.distance > (Number(state.longestHeadshot) || 0)) state.longestHeadshot = p.distance;
          if (p.distance >= 35) state.longHeadshots = (Number(state.longHeadshots) || 0) + 1;
        }
      }

      var ks = Number(k.killstreak) || 0;
      if (ks > (Number(state.bestStreak) || 0)) state.bestStreak = ks;
      var mk = Number(k.kills) || 0;
      if (mk > (Number(state.bestMatchKills) || 0)) state.bestMatchKills = mk;

      try { if (global.GAME && global.GAME.goldenActive) state.flags.goldenKill = 1; } catch (e) { }

      saveState();
      evaluate();
    } catch (e) { warn('kill 处理失败', e); }
  }

  function onDeath(p) {
    if (!inited || !p) return;
    try {
      if (!p.victim || p.victim.isPlayer !== true) return;
      var s = ensureSession();
      s.deaths = (Number(s.deaths) || 0) + 1;
      state.deaths = (Number(state.deaths) || 0) + 1;
      s.headshotStreak = 0;
      if (s.deaths >= 8) state.flags.deaths8 = 1;
      saveState();
      evaluate();
    } catch (e) { warn('death 处理失败', e); }
  }

  function onMatchStart(p) {
    if (!inited) return;
    try {
      var s = defaultSession();
      s.active = true;
      s.started = true;
      s.mode = (p && p.mode) || '';
      state.session = s;
      saveState();
      evaluate();
    } catch (e) { warn('matchStart 处理失败', e); }
  }

  function onMatchEnd(p) {
    if (!inited) return;
    try {
      p = p || {};
      var s = state.session && typeof state.session === 'object' ? state.session : defaultSession();
      var aborted = !!p.aborted;
      var winner = Number(p.winner);
      var mode = p.mode ? String(p.mode) : '';
      if (!mode) {
        try { if (global.GAME && typeof global.GAME.getMode === 'function') mode = String(global.GAME.getMode() || ''); } catch (e) { }
      }

      if (!aborted) {
        if (winner === 0) {
          state.wins = (Number(state.wins) || 0) + 1;
          if (mode && mode !== '__proto__' && mode !== 'constructor' && mode !== 'prototype') {
            state.modeWins[mode] = (Number(state.modeWins[mode]) || 0) + 1;
          }
        }
        var pk = Math.max(0, Number(p.kills) || 0);
        var ph = Math.max(0, Number(p.headshots) || 0);
        if (pk > (Number(state.bestMatchKills) || 0)) state.bestMatchKills = pk;
        if (ph > (Number(state.bestMatchHeadshots) || 0)) state.bestMatchHeadshots = ph;

        var hour = new Date().getHours();
        if (hour >= 0 && hour < 5) state.flags.night = 1;
        if (winner === 0) {
          if (pk === 0) state.flags.carryWin = 1;
          if (s.started && (Number(s.shots) || 0) === 0) state.flags.pacifistWin = 1;
        }
        if ((Number(p.deaths) || 0) >= 8) state.flags.deaths8 = 1;
      }

      state.session = defaultSession();
      saveState();
      evaluate();
      // expansion 的 grantMatchRewards 可能后于本监听器执行；稍后再同步一次 meta
      setTimeout(function () { if (inited) tick(); }, 350);
    } catch (e) { warn('matchEnd 处理失败', e); }
  }

  function onWave(p) {
    if (!inited || !p) return;
    try {
      var w = Math.max(0, Number(p.wave) || 0);
      if (w > (Number(state.bestWave) || 0)) {
        state.bestWave = w;
        saveState();
        evaluate();
      }
    } catch (e) { warn('wave 处理失败', e); }
  }

  function onThrowCount() {
    if (!inited) return;
    try {
      state.throws = (Number(state.throws) || 0) + 1;
      saveState();
      evaluate();
    } catch (e) { warn('throw 处理失败', e); }
  }

  function onFire() {
    if (!inited) return;
    try {
      var s = ensureSession();
      s.shots = (Number(s.shots) || 0) + 1;
    } catch (e) { warn('fire 处理失败', e); }
  }

  function onSndPlanted() {
    if (!inited) return;
    try {
      state.sndPlants = (Number(state.sndPlants) || 0) + 1;
      saveState();
      evaluate();
    } catch (e) { warn('ext-sndPlanted 处理失败', e); }
  }

  var hooked = [];
  function bindHooks() {
    var G = global.GAME;
    if (!G || typeof G.on !== 'function') return false;
    var list = [
      ['kill', onKill],
      ['death', onDeath],
      ['matchStart', onMatchStart],
      ['matchEnd', onMatchEnd],
      ['wave', onWave],
      ['throw', onThrowCount],
      ['equipThrow', onThrowCount],
      ['fire', onFire],
      ['ext-sndPlanted', onSndPlanted]
    ];
    for (var i = 0; i < list.length; i++) {
      try {
        G.on(list[i][0], list[i][1]);
        hooked.push(list[i][0]);
      } catch (e) { warn('hook 绑定失败: ' + list[i][0], e); }
    }
    return true;
  }

  /* --------------------------------------------------------------------- *
   *  Toast（顶部居中，带成就名 + 奖励）
   * --------------------------------------------------------------------- */

  var toastLayer = null;
  var toastQueue = [];
  var toastBusy = false;

  function ensureToastLayer() {
    if (toastLayer && toastLayer.parentNode) return toastLayer;
    toastLayer = document.getElementById('v21ach-toasts');
    if (!toastLayer) {
      toastLayer = document.createElement('div');
      toastLayer.id = 'v21ach-toasts';
      toastLayer.setAttribute('aria-live', 'polite');
      document.body.appendChild(toastLayer);
    }
    return toastLayer;
  }

  function pushToast(item) {
    try { toastQueue.push(item); } catch (e) { return; }
    if (!toastBusy) showNextToast();
  }

  function showNextToast() {
    try {
      var item = toastQueue.shift();
      if (!item) { toastBusy = false; return; }
      toastBusy = true;
      var layer = ensureToastLayer();
      var el = document.createElement('div');
      el.className = 'v21ach-toast';
      el.innerHTML =
        '<div class="v21ach-toast-ico">' + esc(item.icon || '★') + '</div>' +
        '<div class="v21ach-toast-main"><small>' + esc(item.kicker || '成就解锁') + '</small><b>' + esc(item.name || '') + '</b><span>' + esc(item.desc || '') + '</span></div>' +
        '<div class="v21ach-toast-reward">+' + fmt(item.reward || 0) + '<small>CP</small></div>';
      layer.appendChild(el);
      setTimeout(function () { el.classList.add('show'); }, 20);
      try { if (navigator && typeof navigator.vibrate === 'function') navigator.vibrate(24); } catch (e) { }
      setTimeout(function () {
        el.classList.remove('show');
        el.classList.add('out');
        setTimeout(function () {
          if (el.parentNode) el.parentNode.removeChild(el);
          toastBusy = false;
          showNextToast();
        }, 300);
      }, 2900);
    } catch (e) {
      warn('toast 显示失败', e);
      toastBusy = false;
      toastQueue.length = 0;
    }
  }

  function queueAchToast(def) {
    pushToast({
      icon: def.icon,
      kicker: '成就解锁 · ' + catName(def.cat),
      name: def.name,
      desc: def.desc,
      reward: def.reward
    });
  }

  // 初次 init 时历史回顾合并成一条，避免一次刷十几条
  function queueRetroToast(defs, cp) {
    if (!defs || !defs.length) return;
    var names = [];
    for (var i = 0; i < defs.length && i < 3; i++) names.push(defs[i].name);
    var sub = names.join('、') + (defs.length > 3 ? ' 等' : '');
    pushToast({
      icon: '✦',
      kicker: '成就回顾 · 欢迎回来',
      name: '解锁 ' + defs.length + ' 项成就',
      desc: sub,
      reward: cp
    });
  }

  /* --------------------------------------------------------------------- *
   *  样式 / 面板 DOM
   * --------------------------------------------------------------------- */

  var STYLE_ID = 'v21ach-style';

  var CSS = `
/* 断层行动 v2.1 · 成就系统 —— 只作用于 #v21ach-overlay / #v21ach-toasts 与 .v21ach-* */
#v21ach-overlay{position:fixed;inset:0;z-index:9300;display:flex;align-items:stretch;justify-content:center;background:rgba(4,6,9,.82);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);opacity:1;transition:opacity .18s ease;-webkit-tap-highlight-color:transparent;color:var(--exp-text,#e8eef6);}
#v21ach-overlay.v21ach-hidden{display:none!important;}
#v21ach-overlay.v21ach-fade{opacity:0;}
#v21ach-overlay *{box-sizing:border-box;}
#v21ach-overlay .v21ach-panel{position:relative;display:flex;flex-direction:column;flex:1 1 auto;min-height:0;width:calc(100% - 36px);max-width:1180px;margin:18px auto;background:radial-gradient(120% 90% at 78% 6%,rgba(245,166,35,.12),transparent 58%),linear-gradient(180deg,#10151d 0%,#0a0d12 100%);border:1px solid var(--exp-line,rgba(255,255,255,.1));box-shadow:0 24px 70px rgba(0,0,0,.65);transform:translateY(0) scale(1);transition:transform .2s cubic-bezier(.2,.8,.3,1);overflow:hidden;}
#v21ach-overlay.v21ach-fade .v21ach-panel{transform:translateY(10px) scale(.99);}
#v21ach-overlay .v21ach-panel::before{content:'';position:absolute;left:0;top:0;width:168px;height:3px;background:linear-gradient(90deg,var(--exp-orange,#f5a623),transparent);z-index:2;}
.v21ach-head{display:flex;align-items:center;gap:14px;padding:13px 18px 11px;border-bottom:1px solid var(--exp-line,rgba(255,255,255,.1));flex:0 0 auto;}
.v21ach-title{display:flex;flex-direction:column;gap:2px;min-width:0;}
.v21ach-title small{font-size:10px;letter-spacing:3px;color:var(--exp-muted,#7d8899);text-transform:uppercase;white-space:nowrap;}
.v21ach-title b{font-size:21px;letter-spacing:2px;color:var(--exp-text,#e8eef6);font-weight:700;white-space:nowrap;line-height:1.15;}
.v21ach-x{width:38px;height:38px;margin-left:auto;flex:0 0 auto;display:flex;align-items:center;justify-content:center;font-size:16px;color:var(--exp-muted,#7d8899);background:rgba(255,255,255,.06);border:1px solid var(--exp-line,rgba(255,255,255,.1));cursor:pointer;transition:.14s;font-family:inherit;line-height:1;}
.v21ach-x:hover{color:#fff;background:rgba(255,80,80,.22);border-color:rgba(255,90,90,.5);}
.v21ach-summary{display:flex;align-items:center;gap:14px;padding:10px 18px;border-bottom:1px solid var(--exp-line,rgba(255,255,255,.1));flex:0 0 auto;background:rgba(0,0,0,.16);}
.v21ach-sum-text{flex:0 0 auto;display:flex;align-items:baseline;gap:5px;font-size:11px;letter-spacing:1px;color:var(--exp-muted,#7d8899);white-space:nowrap;}
.v21ach-sum-text b{font-size:19px;color:var(--exp-orange-2,#ffc76a);font-variant-numeric:tabular-nums;line-height:1;}
.v21ach-sum-text small{font-size:11px;color:var(--exp-muted,#7d8899);}
.v21ach-sum-text em{font-style:normal;margin-left:6px;font-size:11px;color:var(--exp-lime,#d6ff64);font-variant-numeric:tabular-nums;}
.v21ach-sum-bar{flex:1 1 auto;height:7px;min-width:40px;background:rgba(255,255,255,.08);overflow:hidden;}
.v21ach-sum-bar i{display:block;height:100%;background:linear-gradient(90deg,var(--exp-orange,#f5a623),var(--exp-lime,#d6ff64));transition:width .3s ease;}
.v21ach-sum-cp{flex:0 0 auto;font-size:10px;letter-spacing:1px;color:var(--exp-muted,#7d8899);white-space:nowrap;}
.v21ach-sum-cp b{font-size:14px;color:var(--exp-lime,#d6ff64);margin-left:4px;font-variant-numeric:tabular-nums;}
.v21ach-sum-cp small{font-size:9px;color:var(--exp-muted,#7d8899);margin-left:3px;}
.v21ach-tabs{display:flex;gap:6px;padding:10px 18px 0;border-bottom:1px solid var(--exp-line,rgba(255,255,255,.1));overflow-x:auto;overflow-y:hidden;flex:0 0 auto;background:rgba(0,0,0,.12);scrollbar-width:none;}
.v21ach-tabs::-webkit-scrollbar{display:none;}
.v21ach-tab{flex:0 0 auto;display:flex;align-items:center;gap:6px;padding:8px 12px;margin-bottom:8px;font-size:12px;letter-spacing:1px;color:var(--exp-muted,#7d8899);background:rgba(255,255,255,.045);border:1px solid var(--exp-line,rgba(255,255,255,.1));border-radius:0;cursor:pointer;white-space:nowrap;font-family:inherit;transition:.14s;line-height:1;}
.v21ach-tab small{font-size:9px;letter-spacing:0;opacity:.8;font-variant-numeric:tabular-nums;}
.v21ach-tab:hover{color:#fff;background:rgba(245,166,35,.15);}
.v21ach-tab.sel{color:#10150a;background:linear-gradient(90deg,var(--exp-orange,#f5a623),var(--exp-orange-2,#ffc76a));border-color:transparent;font-weight:700;}
.v21ach-tab.sel small{opacity:.75;}
.v21ach-list{flex:1 1 auto;min-height:0;overflow-y:auto;overflow-x:hidden;padding:14px 18px 18px;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;display:grid;grid-template-columns:repeat(auto-fill,minmax(292px,1fr));grid-auto-rows:max-content;gap:10px;align-content:start;}
.v21ach-list::-webkit-scrollbar{width:8px;}
.v21ach-list::-webkit-scrollbar-thumb{background:rgba(255,255,255,.16);}
.v21ach-empty{grid-column:1/-1;padding:30px 10px;text-align:center;color:var(--exp-muted,#7d8899);font-size:12px;letter-spacing:1px;}
.v21ach-card{position:relative;display:flex;align-items:flex-start;gap:10px;padding:11px 12px;min-height:98px;background:linear-gradient(180deg,rgba(255,255,255,.055),rgba(255,255,255,.015));border:1px solid var(--exp-line,rgba(255,255,255,.1));border-left:3px solid rgba(255,255,255,.14);transition:border-color .16s,transform .16s,background .16s;color:var(--exp-text,#e8eef6);}
.v21ach-card:hover{border-color:rgba(245,166,35,.4);border-left-color:var(--c,var(--exp-orange,#f5a623));transform:translateY(-1px);}
.v21ach-card.cat-combat{--c:#ff7d5c;}
.v21ach-card.cat-match{--c:#f5a623;}
.v21ach-card.cat-weapon{--c:#7fc8ff;}
.v21ach-card.cat-economy{--c:#d6ff64;}
.v21ach-card.cat-daily{--c:#c7a4ff;}
.v21ach-card.cat-secret{--c:#ff7ab3;}
.v21ach-card.unlocked{border-color:rgba(214,255,100,.45);border-left-color:var(--exp-lime,#d6ff64);background:linear-gradient(180deg,rgba(214,255,100,.09),rgba(214,255,100,.018));}
.v21ach-card.secret:not(.unlocked){background:linear-gradient(180deg,rgba(255,122,179,.07),rgba(255,255,255,.012));border-color:rgba(255,122,179,.3);border-left-color:rgba(255,122,179,.55);}
.v21ach-ico{flex:0 0 auto;width:42px;height:42px;display:flex;align-items:center;justify-content:center;font-size:18px;font-weight:700;line-height:1;letter-spacing:0;color:var(--c,var(--exp-orange-2,#ffc76a));background:rgba(255,255,255,.045);border:1px solid rgba(255,255,255,.09);text-align:center;}
.v21ach-card.unlocked .v21ach-ico{color:#10150a;background:linear-gradient(135deg,var(--exp-lime,#d6ff64),#a7ef5e);border-color:transparent;box-shadow:0 0 16px rgba(214,255,100,.24);}
.v21ach-main{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;}
.v21ach-row1{display:flex;align-items:center;flex-wrap:wrap;gap:6px;min-height:17px;}
.v21ach-row1 b{font-size:13px;font-weight:600;letter-spacing:.5px;color:var(--exp-text,#e8eef6);line-height:1.3;}
.v21ach-card.unlocked .v21ach-row1 b{color:#f2ffd2;}
.v21ach-tag{font-size:9px;letter-spacing:1px;color:var(--exp-muted,#7d8899);border:1px solid rgba(255,255,255,.1);padding:1px 5px;line-height:1.3;}
.v21ach-done{margin-left:auto;flex:0 0 auto;font-size:9px;font-weight:700;letter-spacing:1px;color:#10150a;background:var(--exp-lime,#d6ff64);padding:1px 6px;line-height:1.4;}
.v21ach-desc{margin:4px 0 8px;font-size:11px;line-height:1.45;color:var(--exp-muted,#7d8899);word-break:break-word;}
.v21ach-card.unlocked .v21ach-desc{color:#aebba8;}
.v21ach-prog{display:flex;align-items:center;gap:8px;margin-top:auto;}
.v21ach-prog>i{flex:1 1 auto;display:block;height:6px;background:rgba(255,255,255,.08);overflow:hidden;}
.v21ach-prog>i>em{display:block;height:100%;background:linear-gradient(90deg,var(--c,var(--exp-orange,#f5a623)),#ffd58a);transition:width .25s ease;}
.v21ach-card.unlocked .v21ach-prog>i>em{background:linear-gradient(90deg,var(--exp-lime,#d6ff64),#efffbf);}
.v21ach-prog>span{flex:0 0 auto;min-width:56px;text-align:right;font-size:10px;letter-spacing:.2px;color:var(--exp-muted,#7d8899);font-variant-numeric:tabular-nums;white-space:nowrap;}
.v21ach-card.unlocked .v21ach-prog>span{color:var(--exp-lime,#d6ff64);}
.v21ach-secret-line{margin-top:auto;padding:5px 0 0;font-size:10px;letter-spacing:1px;color:#ff9ac5;opacity:.85;}
.v21ach-award{flex:0 0 auto;padding-top:1px;text-align:right;line-height:1.15;white-space:nowrap;}
.v21ach-award b{display:block;font-size:13px;font-weight:700;color:var(--exp-orange-2,#ffc76a);font-variant-numeric:tabular-nums;}
.v21ach-card.unlocked .v21ach-award b{color:var(--exp-lime,#d6ff64);}
.v21ach-award small{display:block;margin-top:2px;font-size:9px;letter-spacing:1px;color:var(--exp-muted,#7d8899);}
.v21ach-foot{display:flex;align-items:center;gap:10px;padding:8px 18px;border-top:1px solid var(--exp-line,rgba(255,255,255,.1));flex:0 0 auto;font-size:10px;letter-spacing:1px;color:var(--exp-muted,#7d8899);white-space:nowrap;overflow:hidden;}
.v21ach-foot span{overflow:hidden;text-overflow:ellipsis;}
.v21ach-foot .v21ach-spacer{flex:1 1 auto;min-width:8px;}
/* 解锁 Toast */
#v21ach-toasts{position:fixed;left:50%;top:calc(12px + env(safe-area-inset-top,0px));transform:translateX(-50%);z-index:9700;display:flex;flex-direction:column;align-items:center;gap:8px;width:92vw;max-width:540px;pointer-events:none;}
.v21ach-toast{display:flex;align-items:center;gap:11px;width:100%;padding:9px 14px 9px 11px;background:linear-gradient(90deg,rgba(13,17,23,.98),rgba(20,25,18,.985));border:1px solid rgba(214,255,100,.5);border-left:3px solid var(--exp-lime,#d6ff64);box-shadow:0 12px 34px rgba(0,0,0,.55),0 0 26px rgba(214,255,100,.12);opacity:0;transform:translateY(-14px) scale(.97);transition:opacity .25s ease,transform .25s cubic-bezier(.2,.8,.3,1);color:var(--exp-text,#e8eef6);}
.v21ach-toast.show{opacity:1;transform:translateY(0) scale(1);}
.v21ach-toast.out{opacity:0;transform:translateY(-10px) scale(.98);}
.v21ach-toast-ico{flex:0 0 auto;width:38px;height:38px;display:flex;align-items:center;justify-content:center;background:linear-gradient(135deg,var(--exp-orange,#f5a623),#ffd27a);color:#10150a;font-size:18px;font-weight:700;line-height:1;}
.v21ach-toast-main{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;gap:2px;}
.v21ach-toast-main small{font-size:9px;letter-spacing:2px;color:var(--exp-lime,#d6ff64);text-transform:uppercase;line-height:1.2;}
.v21ach-toast-main b{font-size:14px;letter-spacing:1px;color:#fff;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;line-height:1.3;}
.v21ach-toast-main span{font-size:10px;color:#93a0ae;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;line-height:1.3;}
.v21ach-toast-reward{flex:0 0 auto;text-align:right;font-size:15px;font-weight:700;color:var(--exp-lime,#d6ff64);font-variant-numeric:tabular-nums;white-space:nowrap;line-height:1.15;}
.v21ach-toast-reward small{display:block;font-size:9px;font-weight:400;color:var(--exp-muted,#7d8899);letter-spacing:1px;margin-top:2px;}
@media (max-height:560px){
  #v21ach-overlay .v21ach-panel{width:calc(100% - 16px);margin:8px auto;}
  .v21ach-head{padding:8px 13px 7px;}
  .v21ach-title small{display:none;}
  .v21ach-title b{font-size:16px;}
  .v21ach-x{width:32px;height:32px;font-size:14px;}
  .v21ach-summary{padding:7px 13px;gap:10px;}
  .v21ach-sum-text b{font-size:16px;}
  .v21ach-tabs{padding:7px 13px 0;}
  .v21ach-tab{padding:6px 10px;margin-bottom:6px;font-size:11px;}
  .v21ach-list{padding:10px 13px 12px;gap:8px;grid-template-columns:repeat(auto-fill,minmax(248px,1fr));grid-auto-rows:max-content;}
  .v21ach-card{padding:9px 10px;min-height:68px;}
  .v21ach-ico{width:34px;height:34px;font-size:16px;}
  .v21ach-row1 b{font-size:12px;}
  .v21ach-desc{margin:3px 0 6px;font-size:10px;}
  .v21ach-foot{display:none;}
  #v21ach-toasts{top:6px;}
  .v21ach-toast{padding:7px 11px 7px 9px;}
  .v21ach-toast-ico{width:32px;height:32px;font-size:16px;}
  .v21ach-toast-main b{font-size:13px;}
}
@media (max-width:700px){
  .v21ach-list{grid-template-columns:1fr;}
}
`;

  var overlay = null, listEl = null, tabsEl = null, summaryEl = null;
  var currentFilter = 'all';
  var panelOpen = false;
  var closeTimer = 0;
  var docKeyBound = false;

  function injectStyle() {
    if (document.getElementById(STYLE_ID)) return;
    var st = document.createElement('style');
    st.id = STYLE_ID;
    st.type = 'text/css';
    if (st.styleSheet) st.styleSheet.cssText = CSS;
    else st.appendChild(document.createTextNode(CSS));
    (document.head || document.documentElement).appendChild(st);
  }

  function ensurePanel() {
    if (overlay && overlay.parentNode) return;
    injectStyle();
    overlay = document.getElementById('v21ach-overlay');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'v21ach-overlay';
      overlay.className = 'v21ach-hidden';
      overlay.setAttribute('role', 'dialog');
      overlay.setAttribute('aria-modal', 'true');
      overlay.setAttribute('aria-label', '成就');
      overlay.innerHTML =
        '<div class="v21ach-panel" role="document">' +
          '<header class="v21ach-head">' +
            '<div class="v21ach-title"><small>ACHIEVEMENTS · 断层行动 v2.1</small><b>成就殿堂</b></div>' +
            '<button type="button" class="v21ach-x" id="v21ach-close" aria-label="关闭成就面板">✕</button>' +
          '</header>' +
          '<div class="v21ach-summary" id="v21ach-summary"></div>' +
          '<nav class="v21ach-tabs" id="v21ach-tabs" aria-label="成就分类"></nav>' +
          '<div class="v21ach-list" id="v21ach-list"></div>' +
          '<footer class="v21ach-foot"><span>解锁即发放 CP 奖励 · 进度自动保存到本机</span><span class="v21ach-spacer"></span><span>ESC 关闭</span></footer>' +
        '</div>';
      document.body.appendChild(overlay);
      overlay.addEventListener('click', function (e) { if (e.target === overlay) closePanel(); });
      var x = document.getElementById('v21ach-close');
      if (x) x.addEventListener('click', function () { closePanel(); });
    }
    tabsEl = document.getElementById('v21ach-tabs');
    listEl = document.getElementById('v21ach-list');
    summaryEl = document.getElementById('v21ach-summary');
    if (tabsEl && !tabsEl.getAttribute('data-v21ach-bound')) {
      tabsEl.setAttribute('data-v21ach-bound', '1');
      tabsEl.addEventListener('click', function (e) {
        var t = e.target;
        while (t && t !== tabsEl && !(t.getAttribute && t.getAttribute('data-cat'))) t = t.parentNode;
        if (!t || t === tabsEl) return;
        currentFilter = t.getAttribute('data-cat') || 'all';
        renderPanel(false);
        if (listEl) listEl.scrollTop = 0;
      });
    }
    if (!docKeyBound) {
      docKeyBound = true;
      document.addEventListener('keydown', onDocKey, true);
    }
  }

  function onDocKey(e) {
    if (!panelOpen) return;
    var key = e.key || '';
    if (key === 'Escape' || e.code === 'Escape' || e.keyCode === 27) {
      try { e.preventDefault(); e.stopImmediatePropagation(); } catch (er) { }
      closePanel();
    }
  }

  function isOpen() {
    return !!(panelOpen && overlay && !overlay.classList.contains('v21ach-hidden'));
  }

  function openPanel() {
    try {
      if (!inited) init();
      if (!document.body) return false;
      ensurePanel();
      injectStyle();
      // 关掉可能叠在下面的扩展层面板
      try {
        var expOv = document.getElementById('exp-overlay');
        if (expOv && !expOv.classList.contains('exp-hidden') && global.__EXP && typeof global.__EXP.close === 'function') global.__EXP.close();
      } catch (e) { }
      clearTimeout(closeTimer);
      panelOpen = true;
      overlay.classList.remove('v21ach-hidden');
      try { void overlay.offsetWidth; } catch (e) { }
      overlay.classList.remove('v21ach-fade');
      renderPanel(false);
      try {
        var x = document.getElementById('v21ach-close');
        if (x && x.focus) x.focus({ preventScroll: true });
      } catch (e) { }
      return true;
    } catch (e) {
      warn('openPanel 失败', e);
      return false;
    }
  }

  function closePanel() {
    if (!overlay || !panelOpen) return;
    panelOpen = false;
    clearTimeout(closeTimer);
    overlay.classList.add('v21ach-fade');
    closeTimer = setTimeout(function () {
      if (overlay && !panelOpen) {
        overlay.classList.add('v21ach-hidden');
        overlay.classList.remove('v21ach-fade');
      }
    }, 170);
  }

  function refreshPanelIfOpen() {
    if (!panelOpen || !overlay) return;
    try { renderPanel(true); } catch (e) { warn('面板刷新失败', e); }
  }

  function tabHtml(id, label, u, t) {
    return '<button type="button" class="v21ach-tab' + (currentFilter === id ? ' sel' : '') + '" data-cat="' + esc(id) + '">' + esc(label) + '<small>' + u + '/' + t + '</small></button>';
  }

  function cardHtml(e) {
    var lockedSecret = e.hidden && !e.unlocked;
    var pct = e.unlocked ? 100 : Math.max(0, Math.min(100, Math.round((e.progress / (e.goal || 1)) * 100)));
    var cls = 'v21ach-card cat-' + e.category + (e.unlocked ? ' unlocked' : '') + (lockedSecret ? ' secret' : '');
    var h = '<article class="' + cls + '" data-ach="' + esc(e.id) + '">';
    h += '<div class="v21ach-ico" aria-hidden="true">' + esc(e.icon) + '</div>';
    h += '<div class="v21ach-main">';
    h += '<div class="v21ach-row1"><b>' + esc(e.name) + '</b><span class="v21ach-tag">' + esc(e.categoryName) + '</span>' + (e.unlocked ? '<span class="v21ach-done">已解锁</span>' : '') + '</div>';
    h += '<p class="v21ach-desc">' + esc(e.desc) + '</p>';
    if (lockedSecret) {
      h += '<div class="v21ach-secret-line">隐藏成就 · 达成条件未知</div>';
    } else if (e.unlocked) {
      h += '<div class="v21ach-prog"><i><em style="width:100%"></em></i><span>' + esc(e.unlockedAt ? dateStr(new Date(e.unlockedAt)) : '已达成') + '</span></div>';
    } else {
      h += '<div class="v21ach-prog"><i><em style="width:' + pct + '%"></em></i><span>' + fmt(e.progress) + ' / ' + fmt(e.goal) + '</span></div>';
    }
    h += '</div>';
    h += '<div class="v21ach-award"><b>' + (lockedSecret ? '???' : '+' + fmt(e.reward)) + '</b><small>CP</small></div>';
    h += '</article>';
    return h;
  }

  function renderPanel(keepScroll) {
    if (!overlay || !panelOpen) return;
    var st = computeStats();
    if (summaryEl) {
      summaryEl.innerHTML =
        '<div class="v21ach-sum-text">总进度 <b>' + st.unlocked + '</b><small>/ ' + st.total + '</small><em>' + st.percent + '%</em></div>' +
        '<div class="v21ach-sum-bar"><i style="width:' + st.percent + '%"></i></div>' +
        '<div class="v21ach-sum-cp">已领取<b>' + fmt(st.cpEarned) + '</b><small>CP</small></div>';
    }
    if (tabsEl) {
      var th = tabHtml('all', '全部', st.unlocked, st.total);
      for (var c = 0; c < CATS.length; c++) {
        var cs = st.byCategory[CATS[c].id] || { total: 0, unlocked: 0 };
        th += tabHtml(CATS[c].id, CATS[c].name, cs.unlocked, cs.total);
      }
      tabsEl.innerHTML = th;
    }
    if (listEl) {
      var scroll = keepScroll ? listEl.scrollTop : 0;
      var rows = '';
      for (var i = 0; i < st.list.length; i++) {
        if (currentFilter !== 'all' && st.list[i].category !== currentFilter) continue;
        rows += cardHtml(st.list[i]);
      }
      listEl.innerHTML = rows || '<div class="v21ach-empty">这个分类下暂无成就</div>';
      listEl.scrollTop = scroll;
    }
  }

  /* --------------------------------------------------------------------- *
   *  统计快照
   * --------------------------------------------------------------------- */

  function computeStats() {
    var m = getMeta();
    var st = {
      version: VERSION,
      total: ACHS.length,
      unlocked: 0,
      percent: 0,
      cpEarned: 0,
      cpPool: 0,
      hiddenTotal: 0,
      hiddenUnlocked: 0,
      byCategory: {},
      counters: {},
      list: []
    };
    for (var c = 0; c < CATS.length; c++) st.byCategory[CATS[c].id] = { total: 0, unlocked: 0 };

    for (var i = 0; i < ACHS.length; i++) {
      var def = ACHS[i];
      var at = state.unlocked[def.id] || 0;
      var isU = !!at;
      var raw = progressOf(def, m);
      var goal = def.goal;
      var prog = Math.min(goal, Math.max(0, raw));
      var revealed = !def.hidden || isU;
      var cn = catName(def.cat);

      var entry = {
        id: def.id,
        category: def.cat,
        categoryName: cn,
        hidden: !!def.hidden,
        unlocked: isU,
        unlockedAt: isU ? Number(at) || 0 : 0,
        goal: goal,
        progress: prog,
        percent: goal > 0 ? Math.min(100, Math.round((prog / goal) * 100)) : 0,
        reward: def.reward,
        icon: revealed ? def.icon : '?',
        name: revealed ? def.name : '隐藏成就',
        desc: revealed ? def.desc : (def.hint || '达成隐藏条件后解锁')
      };
      st.list.push(entry);
      st.cpPool += def.reward;
      if (isU) {
        st.unlocked++;
        st.cpEarned += def.reward;
      }
      if (def.hidden) {
        st.hiddenTotal++;
        if (isU) st.hiddenUnlocked++;
      }
      if (!st.byCategory[def.cat]) st.byCategory[def.cat] = { total: 0, unlocked: 0 };
      st.byCategory[def.cat].total++;
      if (isU) st.byCategory[def.cat].unlocked++;
    }
    st.percent = st.total ? Math.round((st.unlocked / st.total) * 100) : 0;

    var si = readSigninDays();
    var sLoaded = signinModuleLoaded();
    st.counters = {
      kills: state.kills,
      headshots: state.headshots,
      zombieKills: state.zombieKills,
      wins: state.wins,
      bestStreak: state.bestStreak,
      bestMatchKills: state.bestMatchKills,
      bestMatchHeadshots: state.bestMatchHeadshots,
      bestWave: state.bestWave,
      throws: state.throws,
      sndPlants: state.sndPlants,
      taskClaims: state.taskClaims,
      checkinDays: si >= 0 ? si : (sLoaded ? 0 : (state.checkin && state.checkin.days) || 0),
      checkinSource: (si >= 0 || sLoaded) ? 'signin-mastery' : 'login-fallback',
      longestKill: Math.round((Number(state.longestKill) || 0) * 10) / 10,
      longestHeadshot: Math.round((Number(state.longestHeadshot) || 0) * 10) / 10,
      longHeadshots: state.longHeadshots
    };
    return st;
  }

  function stats() {
    try { return computeStats(); }
    catch (e) {
      warn('stats 失败', e);
      return { version: VERSION, total: ACHS.length, unlocked: 0, percent: 0, cpEarned: 0, cpPool: 0, hiddenTotal: 0, hiddenUnlocked: 0, byCategory: {}, counters: {}, list: [] };
    }
  }

  /* --------------------------------------------------------------------- *
   *  启动 / 轮询 / 重置
   * --------------------------------------------------------------------- */

  var inited = false;
  var pollTimer = 0, retryTimer = 0, retryCount = 0;

  function tick() {
    if (!inited) return;
    try {
      doCheckin();
      var m = getMeta();
      syncTaskClaims(m);
      evaluate();
      if (panelOpen) renderPanel(true);
    } catch (e) { warn('tick 失败', e); }
  }

  function init() {
    if (inited) return true;
    var G = global.GAME;
    if (!G || typeof G.on !== 'function') {
      if (!retryTimer && retryCount < 75) {
        retryTimer = setTimeout(function () {
          retryTimer = 0;
          retryCount++;
          if (!inited) init();
        }, 200);
      }
      return false;
    }
    try {
      inited = true;
      if (!state.createdAt) state.createdAt = Date.now();
      doCheckin();
      syncTaskClaims(getMeta());
      seedFromCareer();
      resetStaleSession();
      bindHooks();

      var r1 = evaluate({ silent: true });
      if (r1.unlocked.length) queueRetroToast(r1.unlocked, r1.cp);
      evaluate(); // 奖励 CP 可能连锁顶过“持有 CP / 累计收入”等阈值
      saveState();
      if (!pollTimer) pollTimer = setInterval(tick, 1000);
      console.log(LOG, '就绪：' + ACHS.length + ' 项成就，已解锁 ' + countUnlocked() + ' 项');
      return true;
    } catch (e) {
      warn('init 失败', e);
      return false;
    }
  }

  function reset() {
    try { localStorage.removeItem(ACH_KEY); } catch (e) { }
    state = defaultState();
    state.createdAt = Date.now();
    saveState();
    if (panelOpen) { try { renderPanel(false); } catch (e) { } }
    return true;
  }

  /* --------------------------------------------------------------------- *
   *  对外 API / 自动初始化
   * --------------------------------------------------------------------- */

  global.__V21_ACH = {
    version: VERSION,
    storageKey: ACH_KEY,
    init: init,
    openPanel: openPanel,
    closePanel: closePanel,
    isOpen: isOpen,
    stats: stats,
    refresh: function () { tick(); return stats(); },
    reset: reset
  };

  function autoInit() {
    try { if (!global.__V21_ACH_NO_AUTO) init(); } catch (e) { console.error(LOG, 'auto init failed', e); }
  }
  try {
    if (document.body && document.readyState !== 'loading') setTimeout(autoInit, 0);
    else document.addEventListener('DOMContentLoaded', autoInit);
  } catch (e) { console.error(LOG, 'auto init scheduling failed', e); }

  console.log(LOG, 'achievements v' + VERSION + ' loaded (' + ACHS.length + ' achievements)');
})(window);
