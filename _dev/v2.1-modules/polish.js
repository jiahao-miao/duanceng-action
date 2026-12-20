/* ==========================================================================
 * 断层行动 v2.2 · 打磨模块（UI / 玩法）
 * 文件：_dev/v2.1-modules/polish.js
 * 独立 IIFE，自建 DOM / CSS / 存档，不改 index.html、不改 expansion.js。
 * 由 _dev/inject.py 自动注入（按文件名排序，位于 expansion.js 之后）。
 *
 * 内容（3 件）：
 *   A. 模式简报 —— 大厅模式列表下方显示当前模式的一行玩法说明；
 *      切换 .mode-btn 立即更新；点「怎么玩」弹出完整规则（9 个模式）。
 *   B. 每日幸运转盘 —— 每天 1 次免费抽奖，10 档奖池
 *      （20~200 CP / 50~200 金币，权重不同），带转动 / 中奖 / 彩纸动画；
 *      结果存 localStorage['fdc-v22-lucky-wheel-v1']；
 *      发钱走 __EXP.meta() → 改道具活对象 → __EXP.saveMeta() → __EXP.refreshWallet()。
 *      入口：大厅底部「转盘」按钮 + 设置「内容」区块新增一行。
 *   C. UI 小打磨 —— 大厅模式列表可滚动（9 个模式不再被裁掉）、
 *      钱包数字滚动计数 + 闪光、模式/开始按钮 hover 与呼吸光晕。
 *
 * 对外入口：
 *   window.__V22_POLISH.openWheel()         打开每日幸运转盘
 *   window.__V22_POLISH.openGuide(modeId?)  打开当前（或指定）模式的玩法说明
 *   window.__V22_POLISH.getWheelState()     调试：只读当前抽奖存档
 *   window.__V22_POLISH.init()              幂等初始化（脚本加载后会自动执行）
 *
 * 依赖：window.GAME.getMode()/setMode()、window.__EXP.{meta,saveMeta,refreshWallet,toast,close}。
 * 所有 hook / 存储 / DOM 异常都在 try/catch 内，不影响游戏本体。
 * 不触网、无外部资源；DOM id 全部 v22 前缀；只有一个 800ms 的低成本 tick。
 * ========================================================================== */
(function () {
  'use strict';

  if (window.__V22_POLISH && window.__V22_POLISH.__polish) return;

  var VERSION = '2.2.0';
  var LOG = '[V22-POLISH]';
  var WHEEL_KEY = 'fdc-v22-lucky-wheel-v1';
  var META_KEY = 'fdc-meta-v1';

  /* ====================================================================== *
   *  0. 基础工具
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
  function q(sel, root) { try { return (root || document).querySelector(sel); } catch (e) { return null; } }
  function qa(sel, root) { try { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); } catch (e) { return []; } }
  function closestEl(el, sel) {
    try { return el && el.closest ? el.closest(sel) : null; } catch (e) { return null; }
  }
  function setText(el, txt) {
    if (el && el.textContent !== txt) el.textContent = txt;
  }
  function todayStr(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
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
  function msToMidnight() {
    var n = new Date();
    var t = new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1, 0, 0, 0, 0);
    return Math.max(0, t.getTime() - n.getTime());
  }
  function fmtCountdown(ms) {
    var s = Math.max(0, Math.floor(ms / 1000));
    return pad2(Math.floor(s / 3600)) + ':' + pad2(Math.floor(s % 3600 / 60)) + ':' + pad2(s % 60);
  }
  function notify(msg, ok) {
    try {
      if (window.__EXP && typeof window.__EXP.toast === 'function') { window.__EXP.toast(String(msg), !!ok); return; }
    } catch (e) { }
  }
  function sfx(name) {
    try { if (window.GAME && typeof window.GAME.sfx === 'function') window.GAME.sfx(name); } catch (e) { }
  }
  function buzz(ms) {
    try { if (navigator.vibrate) navigator.vibrate(ms || 18); } catch (e) { }
  }

  /* ====================================================================== *
   *  1. 模式玩法数据（9 个模式，规则与 index.html 中的实现保持一致）
   * ====================================================================== */

  var MODE_ORDER = ['tdm', 'domination', 'zombie', 'training', 'snd', 'ffa', 'gungame', 'hardpoint', 'killconfirmed'];

  var MODE_GUIDE = {
    tdm: {
      name: '团队死斗', en: 'TEAM DEATHMATCH',
      line: '和队友并肩推进，率先达到目标击杀数（默认 60）获胜。',
      goal: '团队击杀率先达到目标分数（默认 60，部分地图不同）。',
      steps: [
        '击杀敌人给团队 +1 分，先到目标分数的一方获胜。',
        '阵亡 3 秒后复活，和队友一起推进战线。',
        '占住掩体和咽喉要道，连杀还能呼叫侦察与空袭。'
      ],
      tip: '正面打不动就走边路绕后，别在开阔地停留。'
    },
    domination: {
      name: '据点争夺', en: 'DOMINATION',
      line: '占领并守住 A / B / C 三处据点，率先拿到 200 分获胜。',
      goal: '率先达到 200 分。',
      steps: [
        '走进据点圈内停留即可占领，圈里己方人数越多占得越快。',
        '己方占领的据点每秒 +1 分，占得越多涨得越快。',
        '双方同时在圈内会进入争夺状态；阵亡后从己方基地复活。'
      ],
      tip: '得分靠的是占领时间——别只追人头，先抢 B 点。'
    },
    zombie: {
      name: '僵尸尸潮', en: 'ZOMBIES',
      line: '和队友合作顶住一波波僵尸，看你能撑到第几波。',
      goal: '无尽波次生存：清完一波立刻进入下一波。',
      steps: [
        '每波僵尸会更多、更强；清空当波所有僵尸即进入下一波。',
        '清完一波会获得额外经验，和队友交叉火力守住阵地。',
        '留意弹药与补给，别被尸群堵在死角。'
      ],
      tip: '别单独冲进尸群，和队友站在一起集火。'
    },
    training: {
      name: '单人训练', en: 'TRAINING',
      line: '1 对 5 离线人机，没有队友打扰，安心练枪与跑图。',
      goal: '单人离线对练：熟悉武器、地图和操作。',
      steps: [
        '地图里只有你和 5 名敌方 AI，没有队友。',
        '自由选择武器、地图与 AI 强度，练手感、压枪和身法。',
        '按 Esc / P 可暂停，随时回大厅换配置。'
      ],
      tip: '先在训练里摸清新武器的后坐力，再上多人对战。'
    },
    snd: {
      name: '搜索与摧毁', en: 'SEARCH & DESTROY',
      line: '回合制爆破：进攻方装包、防守方拆包，先赢 4 回合。',
      goal: '先赢下 4 个回合。',
      steps: [
        '每回合 10 秒准备；进攻方在 A / B 炸弹点内站 3 秒自动装包。',
        '装包后引信 40 秒；防守方在包点内站 5 秒即可拆包。',
        '全歼对手、炸弹爆炸（攻方）或拆包（守方）都能拿下回合。'
      ],
      tip: '回合制里活下来最重要，装包后记得守点别乱冲。'
    },
    ffa: {
      name: '自由混战', en: 'FREE FOR ALL',
      line: '没有队友，见人就打：个人击杀率先达到 25 或时间结束领先者胜。',
      goal: '个人击杀率先达到 25 杀，或计时结束时击杀最多。',
      steps: [
        '所有其他战斗员都是敌人，包含原本的“队友”。',
        '每次击杀 +1，阵亡后重新部署；25 杀或时间结束领先即胜。',
        '每个人都可能从背后开枪，别在开阔地久留。'
      ],
      tip: '打完就换位置，多用掩体和近距离武器。'
    },
    gungame: {
      name: '枪战升级', en: 'GUN GAME',
      line: '每 2 杀自动换下一把枪，按顺序打完全部武器循环即获胜。',
      goal: '完成全部武器循环（每 2 杀换一把枪）。',
      steps: [
        '每击杀 2 人，自动换成武器列表里的下一把枪。',
        '把全部武器依次打完（最后一把也要 2 杀）即达目标。',
        '时间耗尽时，击杀数领先的一方获胜。'
      ],
      tip: '不熟的枪先稳住准星，换枪后别忘了重新换弹。'
    },
    hardpoint: {
      name: '硬点', en: 'HARDPOINT',
      line: '据点每 45 秒轮换；站进圈内 3 秒开始得分，先到 150 分。',
      goal: '率先达到 150 分。',
      steps: [
        '金色据点每 45 秒轮换一次，小地图和场景里都有高亮。',
        '站进据点 3 米内并停留 3 秒，己方开始每秒 +1 分。',
        '先到 150 分的一方获胜；时间耗尽则比分高者胜。'
      ],
      tip: '离开据点会重置占领进度，守点比冲点更重要。'
    },
    killconfirmed: {
      name: '击杀确认', en: 'KILL CONFIRMED',
      line: '击杀敌人会掉落狗牌，捡到才算分：先到 65 分获胜。',
      goal: '率先达到 65 分（狗牌确认数）。',
      steps: [
        '击杀敌人会在原地掉落狗牌，走近 1.6 米自动拾取并 +1 分。',
        '狗牌 20 秒后消失；捡起己方的狗牌能阻止敌方得分。',
        '先到 65 分的一方获胜，时间耗尽则比分高者胜。'
      ],
      tip: '别只顾击杀：捡牌才是分数，小心捡牌时被反杀。'
    }
  };

  /* ====================================================================== *
   *  2. 幸运转盘数据 / 存档 / 货币
   * ====================================================================== */

  // 10 档奖池（权重合计 100）：CP 20~200，金币 50~200；数值越大权重越低。
  var PRIZES = [
    { kind: 'cp', amount: 20, weight: 18, color: '#243044', ink: '#f4f8ff' },
    { kind: 'gold', amount: 50, weight: 16, color: '#f6a623', ink: '#231405' },
    { kind: 'cp', amount: 40, weight: 14, color: '#2c3a52', ink: '#f4f8ff' },
    { kind: 'gold', amount: 80, weight: 13, color: '#ffbf4d', ink: '#231405' },
    { kind: 'cp', amount: 60, weight: 12, color: '#243044', ink: '#f4f8ff' },
    { kind: 'gold', amount: 100, weight: 10, color: '#ff8f2e', ink: '#1f1000' },
    { kind: 'cp', amount: 100, weight: 7, color: '#2c3a52', ink: '#f4f8ff' },
    { kind: 'gold', amount: 150, weight: 5, color: '#ffd166', ink: '#231405' },
    { kind: 'cp', amount: 200, weight: 3, color: '#c8372d', ink: '#ffffff' },
    { kind: 'gold', amount: 200, weight: 2, color: '#ff7a00', ink: '#1f1000' }
  ];
  var WHEEL_STEP = 360 / PRIZES.length;

  function prizeText(p) {
    if (!p) return '';
    return fmt(p.amount) + (p.kind === 'cp' ? ' CP' : ' 金币');
  }
  function prizeUnit(p) { return p.kind === 'cp' ? 'CP' : '金币'; }

  function defaultWheelState() {
    return { v: 1, lastDate: '', lastIndex: -1, lastKind: '', lastAmount: 0, totalSpins: 0, totalCp: 0, totalGold: 0 };
  }
  function sanitizeWheelState(raw) {
    var s = defaultWheelState();
    if (!raw || typeof raw !== 'object') return s;
    if (typeof raw.lastDate === 'string' && dayNumber(raw.lastDate) !== null) s.lastDate = raw.lastDate;
    var li = Math.floor(Number(raw.lastIndex));
    if (isFinite(li) && li >= 0 && li < PRIZES.length) {
      s.lastIndex = li;
      s.lastKind = PRIZES[li].kind;
      s.lastAmount = PRIZES[li].amount;
    }
    s.totalSpins = nonNegInt(raw.totalSpins);
    s.totalCp = nonNegInt(raw.totalCp);
    s.totalGold = nonNegInt(raw.totalGold);
    return s;
  }
  var wheelState = defaultWheelState();
  function loadWheelState() {
    var raw = null;
    try { raw = JSON.parse(localStorage.getItem(WHEEL_KEY) || 'null'); } catch (e) { raw = null; }
    wheelState = sanitizeWheelState(raw);
    return wheelState;
  }
  function saveWheelState() {
    try { localStorage.setItem(WHEEL_KEY, JSON.stringify(wheelState)); return true; }
    catch (e) { console.warn(LOG, '写入抽奖存档失败', e); return false; }
  }
  function cloneWheelState(s) {
    return { v: 1, lastDate: s.lastDate, lastIndex: s.lastIndex, lastKind: s.lastKind, lastAmount: s.lastAmount, totalSpins: s.totalSpins, totalCp: s.totalCp, totalGold: s.totalGold };
  }

  function wheelPlan() {
    var today = todayStr();
    var tNo = dayNumber(today), lNo = dayNumber(wheelState.lastDate);
    var diff = (tNo == null || lNo == null) ? null : (tNo - lNo);
    var anomaly = diff !== null && diff < 0;
    var claimed = diff === 0;
    return { today: today, claimed: claimed, anomaly: anomaly, canSpin: !claimed && !anomaly };
  }

  function pickPrizeIndex() {
    var r = Math.random() * 100, acc = 0;
    for (var i = 0; i < PRIZES.length; i++) {
      acc += PRIZES[i].weight;
      if (r < acc) return i;
    }
    return 0;
  }

  function getMeta() {
    try { if (window.__EXP && typeof window.__EXP.meta === 'function') return window.__EXP.meta(); } catch (e) { }
    return null;
  }
  function metaPersisted(m) {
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
      } catch (e) { console.warn(LOG, '__EXP.saveMeta 调用失败', e); }
      try {
        localStorage.setItem(META_KEY, JSON.stringify(m));
        if (metaPersisted(m)) return true;
      } catch (e2) { console.warn(LOG, 'meta 直接落盘失败', e2); }
      return false;
    }
    try { localStorage.setItem(META_KEY, JSON.stringify(m)); return metaPersisted(m); }
    catch (e3) { console.warn(LOG, '写入 meta 失败', e3); return false; }
  }
  function syncExpWallet() {
    try { if (window.__EXP && typeof window.__EXP.refreshWallet === 'function') window.__EXP.refreshWallet(); } catch (e) { }
  }
  /**
   * 发 CP / 金币：改 __EXP.meta() 的活对象 → __EXP.saveMeta() 落盘 → __EXP.refreshWallet()。
   * 落盘失败时完整回滚活对象并返回 false（调用方据此回滚抽奖状态）。
   */
  function addCurrency(cp, gold) {
    cp = nonNegInt(cp); gold = nonNegInt(gold);
    if (!cp && !gold) return true;
    var m = getMeta();
    if (!m) { console.warn(LOG, 'meta 不可用，无法发放奖励'); return false; }
    var oldCp = +m.cp || 0, oldGold = +m.gold || 0;
    var hadTotals = !!(m.totals && typeof m.totals === 'object');
    var oldEarned = hadTotals ? (+m.totals.earned || 0) : 0;
    m.cp = oldCp + cp;
    m.gold = oldGold + gold;
    if (cp > 0) {
      if (!hadTotals) m.totals = {};
      m.totals.earned = oldEarned + cp;
    }
    if (!persistMeta(m)) {
      m.cp = oldCp; m.gold = oldGold;
      if (hadTotals) m.totals.earned = oldEarned;
      else { try { delete m.totals; } catch (e) { m.totals = null; } }
      return false;
    }
    syncExpWallet();
    return true;
  }

  /* ====================================================================== *
   *  3. 样式（#v22-polish-style，全部 v22 前缀，自包含）
   * ====================================================================== */

  var V22_CSS = `
/* ===== v2.2 polish: 大厅模式简报 ===== */
#v22-mode-brief{position:relative;display:flex;align-items:center;gap:12px;flex:0 0 auto;min-height:46px;padding:7px 9px 7px 14px;background:linear-gradient(90deg,rgba(245,166,35,.15),rgba(245,166,35,.035) 48%,rgba(14,18,26,.5));border:1px solid rgba(245,166,35,.26);overflow:hidden;-webkit-tap-highlight-color:transparent;}
#v22-mode-brief::before{content:'';position:absolute;left:0;top:0;bottom:0;width:3px;background:linear-gradient(180deg,#ffd37a,#f5a623);}
#v22-mode-brief::after{content:'';position:absolute;right:-30px;top:-50px;width:130px;height:130px;background:radial-gradient(circle,rgba(245,166,35,.15),transparent 65%);pointer-events:none;}
.v22-mb-tag{display:flex;align-items:center;gap:5px;flex:0 0 auto;font-size:9px;line-height:1;letter-spacing:1.5px;font-weight:800;color:#f5a623;white-space:nowrap;}
.v22-mb-tag i{font-style:normal;font-size:9px;}
.v22-mb-tag em{font-style:normal;font-size:8px;letter-spacing:1.6px;color:#7d8899;font-weight:600;}
.v22-mb-main{flex:1 1 auto;min-width:0;display:flex;align-items:baseline;gap:9px;line-height:1.35;}
.v22-mb-name{flex:0 0 auto;font-size:14px;font-weight:800;letter-spacing:1px;color:#fff;white-space:nowrap;}
.v22-mb-sep{flex:0 0 auto;width:1px;height:12px;background:rgba(255,255,255,.18);align-self:center;}
.v22-mb-line{flex:1 1 auto;min-width:0;font-size:11.5px;color:#b9c3d1;letter-spacing:.2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.v22-mb-more{position:relative;z-index:1;flex:0 0 auto;height:28px;padding:0 11px;border:1px solid rgba(245,166,35,.5);background:rgba(245,166,35,.12);color:#ffd37a;font-size:11px;font-weight:700;letter-spacing:.8px;font-family:inherit;cursor:pointer;white-space:nowrap;transition:background .15s,border-color .15s,transform .1s;-webkit-tap-highlight-color:transparent;}
.v22-mb-more:hover{background:rgba(245,166,35,.26);border-color:#f5a623;color:#fff;}
.v22-mb-more:active{transform:scale(.95);}
#v22-mode-brief.v22-mb-flash .v22-mb-main{animation:v22MbIn .32s cubic-bezier(.2,.8,.3,1);}
#v22-mode-brief.v22-mb-flash .v22-mb-name{animation:v22MbGlow .5s ease;}
@keyframes v22MbIn{from{opacity:.25;transform:translateX(-6px);}to{opacity:1;transform:translateX(0);}}
@keyframes v22MbGlow{0%{color:#ffd37a;text-shadow:0 0 14px rgba(245,166,35,.65);}100%{color:#fff;text-shadow:none;}}
@media (max-width:1100px){.v22-mb-tag em{display:none;}}
@media (max-width:820px){.v22-mb-tag{display:none;}#v22-mode-brief{min-height:38px;padding:5px 7px 5px 11px;gap:8px;}.v22-mb-line{font-size:10.5px;}.v22-mb-name{font-size:12.5px;}.v22-mb-more{height:26px;padding:0 8px;font-size:10px;}}
@media (max-width:600px){.v22-mb-line,.v22-mb-sep{display:none;}.v22-mb-main{gap:0;}}

/* ===== v2.2 polish: 大厅微交互（只加在原有元素上，不改布局数值） ===== */
#lobby .cod-modes{min-height:0;overflow-y:auto;overflow-x:hidden;padding-right:4px;scrollbar-width:thin;scrollbar-color:rgba(245,166,35,.5) transparent;overscroll-behavior:contain;}
#lobby .cod-modes>.mode-btn{flex:0 0 auto;}
#lobby .cod-modes::-webkit-scrollbar{width:4px;}
#lobby .cod-modes::-webkit-scrollbar-thumb{background:rgba(245,166,35,.5);border-radius:2px;}
#lobby .cod-modes::-webkit-scrollbar-track{background:transparent;}
#lobby .cod-modes>.mode-btn:hover:not(.active){border-color:rgba(245,166,35,.38);background:rgba(245,166,35,.075);transform:translateX(2px);}
#lobby .cod-modes>.mode-btn:active{transform:scale(.97);}
#lobby .cod-modes>.mode-btn.active{box-shadow:inset 0 0 22px rgba(245,166,35,.08);}
@keyframes v22StartBreath{0%,100%{box-shadow:0 6px 28px rgba(255,122,0,.32);}50%{box-shadow:0 8px 40px rgba(255,122,0,.55),0 0 0 1px rgba(255,190,90,.22);}}
#lobby .cod-start{animation:v22StartBreath 3.4s ease-in-out infinite;}
@keyframes v22WalletUp{0%{color:#fff;text-shadow:0 0 14px rgba(214,255,100,.9);}100%{text-shadow:none;}}
.v22-wallet-up{animation:v22WalletUp .6s ease;}

/* ===== v2.2 polish: 每日幸运转盘 ===== */
#v22-wheel-overlay{position:fixed;inset:0;z-index:9350;display:flex;align-items:center;justify-content:center;padding:14px;background:radial-gradient(70% 75% at 50% 42%,rgba(245,166,35,.17),transparent 60%),rgba(3,5,8,.88);-webkit-backdrop-filter:blur(5px);backdrop-filter:blur(5px);opacity:1;transition:opacity .18s ease;color:#e8eef6;font-family:inherit;-webkit-tap-highlight-color:transparent;overflow:hidden;}
#v22-wheel-overlay.v22w-hidden{display:none!important;}
#v22-wheel-overlay.v22w-fade{opacity:0;}
#v22-wheel-overlay *,#v22-guide-overlay *{box-sizing:border-box;}
#v22-wheel-overlay button,#v22-guide-overlay button{font-family:inherit;}
.v22w-panel{position:relative;width:min(980px,96vw);max-height:96vh;display:flex;flex-direction:column;background:radial-gradient(120% 105% at 20% 0%,rgba(245,166,35,.15),transparent 55%),linear-gradient(180deg,#121822 0%,#080b10 100%);border:1px solid rgba(245,166,35,.24);box-shadow:0 28px 90px rgba(0,0,0,.7),inset 0 1px 0 rgba(255,255,255,.05);transform:translateY(0) scale(1);transition:transform .22s cubic-bezier(.2,.8,.3,1);overflow:hidden;}
#v22-wheel-overlay.v22w-fade .v22w-panel{transform:translateY(12px) scale(.985);}
.v22w-panel::before{content:'';position:absolute;left:0;top:0;width:230px;height:3px;background:linear-gradient(90deg,#ffd37a,#f5a623,#d6ff64,transparent);z-index:3;}
.v22w-head{display:flex;align-items:center;gap:14px;flex-wrap:wrap;padding:15px 20px 12px;border-bottom:1px solid rgba(255,255,255,.08);flex:0 0 auto;position:relative;z-index:2;}
.v22w-brand{display:flex;flex-direction:column;gap:3px;min-width:0;}
.v22w-brand small{font-size:9px;letter-spacing:2.4px;color:#8a94a5;white-space:nowrap;}
.v22w-brand b{font-size:22px;letter-spacing:2px;font-weight:800;color:#fff;white-space:nowrap;}
.v22w-wallet{margin-left:auto;display:flex;gap:8px;}
.v22w-wallet span{display:flex;align-items:baseline;gap:5px;padding:6px 12px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.1);}
.v22w-wallet b{font-size:15px;color:#d6ff64;font-variant-numeric:tabular-nums;}
.v22w-wallet .gold b{color:#ffc76a;}
.v22w-wallet small{font-size:9px;color:#7d8899;}
.v22w-x{width:36px;height:36px;flex:0 0 auto;display:flex;align-items:center;justify-content:center;font-size:15px;color:#8a94a5;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.1);cursor:pointer;transition:.14s;}
.v22w-x:hover{color:#fff;border-color:rgba(245,166,35,.6);background:rgba(245,166,35,.14);}
.v22w-body{flex:1 1 auto;min-height:0;overflow-y:auto;overflow-x:hidden;display:grid;grid-template-columns:minmax(0,1.08fr) minmax(0,.92fr);gap:8px;padding:6px 20px 12px;scrollbar-width:thin;scrollbar-color:rgba(245,166,35,.45) transparent;}
.v22w-stage{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:14px 0 2px;min-width:0;}
.v22w-wrap{--v22w-d:min(368px,44vh,42vw);position:relative;width:var(--v22w-d);height:var(--v22w-d);flex:0 0 auto;cursor:pointer;border-radius:50%;margin-top:6px;}
.v22w-wrap:active{transform:scale(.985);}
.v22w-rays{position:absolute;left:50%;top:50%;width:142%;height:142%;transform:translate(-50%,-50%);background:repeating-conic-gradient(from 0deg,rgba(245,166,35,.085) 0deg 6deg,transparent 6deg 18deg);border-radius:50%;-webkit-mask-image:radial-gradient(circle,#000 0%,rgba(0,0,0,.55) 38%,transparent 68%);mask-image:radial-gradient(circle,#000 0%,rgba(0,0,0,.55) 38%,transparent 68%);animation:v22wRays 40s linear infinite;pointer-events:none;z-index:0;}
@keyframes v22wRays{from{transform:translate(-50%,-50%) rotate(0);}to{transform:translate(-50%,-50%) rotate(360deg);}}
.v22w-rim{position:absolute;inset:-3.2%;border-radius:50%;background:repeating-conic-gradient(from 0deg,#ffe29a 0deg 4deg,#c17714 4deg 8deg);box-shadow:0 0 0 2px rgba(20,10,0,.65),0 16px 50px rgba(0,0,0,.55),0 0 60px rgba(245,166,35,.22);z-index:1;}
.v22w-wheel{position:absolute;inset:0;border-radius:50%;overflow:hidden;background:#141923;box-shadow:inset 0 0 0 2px rgba(255,255,255,.14),inset 0 0 42px rgba(0,0,0,.5);transform:rotate(0deg);will-change:transform;transition:transform 4.2s cubic-bezier(.12,.72,.1,1);z-index:2;}
.v22w-wheel::after{content:'';position:absolute;inset:0;border-radius:50%;background:radial-gradient(circle,rgba(255,255,255,.07) 0%,transparent 42%,rgba(0,0,0,.32) 100%);pointer-events:none;z-index:1;}
.v22w-sectors{position:absolute;inset:0;border-radius:50%;}
.v22w-spoke{position:absolute;left:50%;top:0;width:0;height:50%;transform-origin:50% 100%;pointer-events:none;z-index:2;}
.v22w-lab{position:absolute;left:0;top:11%;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;line-height:1.05;white-space:nowrap;text-shadow:0 1px 2px rgba(0,0,0,.35);}
.v22w-lab b{font-size:clamp(12px,2.5vmin,20px);font-weight:900;letter-spacing:.4px;}
.v22w-lab small{font-size:clamp(8px,1.5vmin,11px);font-weight:700;letter-spacing:.8px;opacity:.86;margin-top:1px;}
.v22w-pointer{position:absolute;left:50%;top:-5.6%;width:0;height:0;transform:translateX(-50%);border-left:14px solid transparent;border-right:14px solid transparent;border-top:30px solid #ffe29a;filter:drop-shadow(0 3px 5px rgba(0,0,0,.6));z-index:6;}
.v22w-pointer::before{content:'';position:absolute;left:-8px;top:-24px;width:16px;height:16px;border-radius:50%;background:#ffe29a;box-shadow:0 0 14px rgba(255,210,110,.8);}
.v22w-hub{position:absolute;left:50%;top:50%;width:22%;height:22%;transform:translate(-50%,-50%);border-radius:50%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;background:radial-gradient(circle at 35% 28%,#fff5d4,#ffce63 46%,#b15c09 100%);box-shadow:0 0 0 3px rgba(40,20,0,.55),0 0 0 6px rgba(255,220,140,.35),0 8px 22px rgba(0,0,0,.5);color:#3a1c00;z-index:5;pointer-events:none;user-select:none;}
.v22w-hub span{font-size:clamp(14px,2.5vmin,21px);font-weight:900;letter-spacing:1px;line-height:1;}
.v22w-hub small{font-size:clamp(6px,1vmin,9px);font-weight:700;letter-spacing:.5px;opacity:.75;}
.v22w-wrap.can-spin .v22w-rim{animation:v22wRimPulse 2.2s ease-in-out infinite;}
@keyframes v22wRimPulse{0%,100%{box-shadow:0 0 0 2px rgba(20,10,0,.65),0 16px 50px rgba(0,0,0,.55),0 0 40px rgba(245,166,35,.18);}50%{box-shadow:0 0 0 2px rgba(20,10,0,.65),0 16px 50px rgba(0,0,0,.55),0 0 76px rgba(245,166,35,.48);}}
.v22w-wrap.is-spinning .v22w-rays{animation-duration:6s;}
.v22w-result{display:flex;align-items:baseline;gap:8px;min-height:30px;margin-top:8px;visibility:hidden;opacity:0;transform:translateY(4px);transition:opacity .25s,transform .25s;white-space:nowrap;}
.v22w-result.show{visibility:visible;opacity:1;transform:none;}
.v22w-result small{font-size:10px;letter-spacing:2px;color:#7d8899;}
.v22w-result b{font-size:20px;font-weight:900;letter-spacing:.5px;color:#d6ff64;text-shadow:0 0 18px rgba(214,255,100,.35);}
.v22w-result.gold b{color:#ffc76a;text-shadow:0 0 18px rgba(255,199,106,.35);}
.v22w-result.v22w-pop b{animation:v22wPop .55s cubic-bezier(.2,.8,.3,1);}
@keyframes v22wPop{0%{transform:scale(.7);opacity:.3;}55%{transform:scale(1.16);}100%{transform:scale(1);opacity:1;}}
.v22w-spinbtn{appearance:none;-webkit-appearance:none;min-width:210px;margin-top:8px;padding:13px 30px;border:0;background:linear-gradient(90deg,#ffbd4a,#ff7a00);color:#221100;font-size:15px;font-weight:900;letter-spacing:2px;cursor:pointer;clip-path:polygon(10px 0,100% 0,100% calc(100% - 10px),calc(100% - 10px) 100%,0 100%,0 10px);box-shadow:0 10px 26px rgba(255,122,0,.28);transition:transform .12s,filter .15s;position:relative;z-index:2;}
.v22w-spinbtn:hover:not(:disabled){filter:brightness(1.08);transform:translateY(-1px);}
.v22w-spinbtn:active:not(:disabled){transform:scale(.97);}
.v22w-spinbtn:disabled{cursor:default;background:linear-gradient(90deg,rgba(255,255,255,.14),rgba(255,255,255,.07));color:#8b95a6;box-shadow:none;}
.v22w-spinbtn.is-spinning{background:linear-gradient(90deg,#ffd37a,#f5a623);color:#221100;}
.v22w-note{margin:9px 0 0;font-size:10.5px;line-height:1.5;letter-spacing:.4px;color:#8b95a6;text-align:center;min-height:16px;}
.v22w-side{display:flex;flex-direction:column;justify-content:center;gap:10px;min-width:0;padding:6px 0 6px 10px;}
.v22w-sidehead{display:flex;align-items:baseline;justify-content:space-between;gap:8px;flex-wrap:wrap;}
.v22w-sidehead b{font-size:14px;font-weight:800;letter-spacing:2px;color:#fff;}
.v22w-sidehead small{font-size:9px;color:#7d8899;letter-spacing:.6px;}
.v22w-prizes{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;}
.v22w-p{position:relative;display:flex;align-items:center;gap:7px;min-height:34px;padding:5px 9px;background:rgba(255,255,255,.035);border:1px solid rgba(255,255,255,.08);transition:border-color .2s,background .2s;}
.v22w-p i{flex:0 0 auto;width:9px;height:9px;border-radius:50%;box-shadow:0 0 0 2px rgba(255,255,255,.06);}
.v22w-p b{font-size:13px;font-weight:800;color:#e8eef6;font-variant-numeric:tabular-nums;}
.v22w-p small{font-size:9px;color:#8b95a6;letter-spacing:.4px;}
.v22w-p em{margin-left:auto;font-style:normal;font-size:8px;font-weight:800;letter-spacing:.6px;color:#1c0e00;background:linear-gradient(90deg,#ffd37a,#ffa724);padding:2px 5px;line-height:1.2;}
.v22w-p.hit{border-color:rgba(214,255,100,.55);background:rgba(214,255,100,.08);}
.v22w-p.hit b{color:#d6ff64;}
.v22w-stats{display:flex;gap:8px;}
.v22w-stats>div{flex:1 1 0;min-width:0;padding:7px 10px;background:rgba(6,9,13,.4);border:1px solid rgba(255,255,255,.08);}
.v22w-stats small{display:block;font-size:8.5px;letter-spacing:1.4px;color:#7d8899;margin-bottom:2px;}
.v22w-stats b{display:block;font-size:13px;font-weight:800;color:#e8eef6;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.v22w-stats .ok b{color:#d6ff64;}
.v22w-cdrow{display:flex;justify-content:space-between;gap:8px;align-items:baseline;flex-wrap:wrap;font-size:9.5px;letter-spacing:.5px;color:#7d8899;}
.v22w-cdrow b{font-family:ui-monospace,Consolas,monospace;font-size:11px;letter-spacing:.6px;color:#ffc76a;font-variant-numeric:tabular-nums;}
.v22w-rules{margin:0;padding:8px 0 0 15px;border-top:1px dashed rgba(255,255,255,.1);font-size:9.5px;line-height:1.75;color:#7d8899;letter-spacing:.2px;}
.v22w-rules li::marker{color:rgba(245,166,35,.75);}
.v22w-foot{display:flex;align-items:center;gap:10px;padding:7px 20px;border-top:1px solid rgba(255,255,255,.08);font-size:9px;letter-spacing:1.2px;color:#647082;flex:0 0 auto;}
.v22w-foot .sp{flex:1;}
.v22w-confetti{position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:8;}
.v22w-conf{position:absolute;display:block;width:6px;height:10px;border-radius:1px;opacity:0;animation:v22wConf 1.4s cubic-bezier(.2,.6,.3,1) forwards;}
@keyframes v22wConf{0%{opacity:1;transform:translate(0,0) rotate(0);}70%{opacity:1;}100%{opacity:0;transform:translate(var(--dx),var(--dy)) rotate(var(--rot));}}

/* v2.2 polish: 大厅转盘入口 */
#v22-wheel-entry{position:relative;display:flex;align-items:center;gap:8px;height:42px;padding:0 12px 0 10px;border:1px solid rgba(255,255,255,.14);background:linear-gradient(180deg,rgba(24,31,42,.92),rgba(12,16,23,.92));color:#e8eef6;cursor:pointer;text-align:left;font-family:inherit;transition:border-color .15s,background .15s,transform .1s;-webkit-tap-highlight-color:transparent;white-space:nowrap;flex:0 0 auto;}
#v22-wheel-entry:hover{border-color:rgba(245,166,35,.55);background:linear-gradient(180deg,rgba(42,35,22,.94),rgba(18,16,13,.94));}
#v22-wheel-entry:active{transform:scale(.96);}
.v22-entry-ic{flex:0 0 auto;display:flex;align-items:center;justify-content:center;width:18px;}
.v22-entry-wheel{display:block;width:16px;height:16px;border-radius:50%;border:1px solid #ffd37a;background:conic-gradient(#f5a623 0 45deg,#3a2b13 45deg 90deg,#f5a623 90deg 135deg,#3a2b13 135deg 180deg,#f5a623 180deg 225deg,#3a2b13 225deg 270deg,#f5a623 270deg 315deg,#3a2b13 315deg 360deg);box-shadow:0 0 10px rgba(245,166,35,.35);}
.v22-entry-txt{display:flex;flex-direction:column;gap:1px;line-height:1.15;}
.v22-entry-txt b{font-size:12px;font-weight:700;letter-spacing:1px;color:#e8eef6;}
.v22-entry-txt small{font-size:9px;color:#7d8899;letter-spacing:.5px;}
.v22-entry-dot{position:absolute;top:-3px;right:-3px;width:8px;height:8px;border-radius:50%;background:#f5a623;box-shadow:0 0 0 2px rgba(10,13,18,.95),0 0 10px rgba(245,166,35,.85);display:none;}
#v22-wheel-entry.can-spin{border-color:rgba(245,166,35,.55);}
#v22-wheel-entry.can-spin .v22-entry-dot{display:block;animation:v22Dot 1.4s ease-in-out infinite;}
@keyframes v22Dot{0%,100%{opacity:1;transform:scale(1);}50%{opacity:.45;transform:scale(.8);}}
@media (max-width:1120px){.v22-entry-txt{display:none;}#v22-wheel-entry{height:34px;width:36px;padding:0 8px;gap:0;justify-content:center;}}

/* v2.2 polish: 模式玩法弹层 */
#v22-guide-overlay{position:fixed;inset:0;z-index:9340;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(3,5,8,.86);-webkit-backdrop-filter:blur(5px);backdrop-filter:blur(5px);opacity:1;transition:opacity .16s ease;color:#e8eef6;font-family:inherit;-webkit-tap-highlight-color:transparent;}
#v22-guide-overlay.v22g-hidden{display:none!important;}
#v22-guide-overlay.v22g-fade{opacity:0;}
.v22g-panel{position:relative;width:min(560px,94vw);max-height:92vh;overflow-y:auto;padding:26px 28px 20px;background:radial-gradient(110% 90% at 100% 0%,rgba(245,166,35,.16),transparent 58%),linear-gradient(180deg,#111720 0%,#090c12 100%);border:1px solid rgba(245,166,35,.28);box-shadow:0 24px 70px rgba(0,0,0,.65);transform:translateY(0) scale(1);transition:transform .2s cubic-bezier(.2,.8,.3,1);}
#v22-guide-overlay.v22g-fade .v22g-panel{transform:translateY(10px) scale(.985);}
.v22g-panel::before{content:'';position:absolute;left:0;top:0;width:150px;height:3px;background:linear-gradient(90deg,#ffd37a,#f5a623,transparent);}
.v22g-x{position:absolute;right:14px;top:14px;width:32px;height:32px;display:flex;align-items:center;justify-content:center;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.04);color:#8b95a6;font-size:14px;cursor:pointer;transition:.14s;}
.v22g-x:hover{color:#fff;border-color:rgba(245,166,35,.6);background:rgba(245,166,35,.14);}
.v22g-head{padding-right:30px;}
.v22g-kicker{display:block;font-size:9px;letter-spacing:2.4px;color:#f5a623;font-weight:800;margin-bottom:6px;}
.v22g-head h2{margin:0;font-size:31px;font-weight:900;letter-spacing:2px;color:#fff;line-height:1.2;}
.v22g-en{display:block;margin-top:4px;font-size:9px;letter-spacing:2.4px;color:#7d8899;}
.v22g-line{margin:10px 0 0;font-size:12.5px;line-height:1.7;color:#b9c3d1;}
.v22g-goal{display:flex;align-items:baseline;gap:12px;margin-top:16px;padding:10px 14px;background:linear-gradient(90deg,rgba(245,166,35,.14),rgba(245,166,35,.025));border-left:3px solid #f5a623;}
.v22g-goal small{flex:0 0 auto;font-size:9px;letter-spacing:1.6px;color:#f5a623;font-weight:800;white-space:nowrap;}
.v22g-goal b{font-size:12.5px;line-height:1.55;font-weight:700;color:#fff;}
.v22g-steps{list-style:none;margin:14px 0 0;padding:0;display:flex;flex-direction:column;gap:8px;counter-reset:v22g;}
.v22g-steps li{position:relative;padding:8px 10px 8px 40px;background:rgba(255,255,255,.03);border:1px solid rgba(255,255,255,.075);font-size:12px;line-height:1.65;color:#cbd4df;counter-increment:v22g;}
.v22g-steps li::before{content:counter(v22g);position:absolute;left:10px;top:50%;transform:translateY(-50%);width:21px;height:21px;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:900;color:#1c0e00;background:linear-gradient(180deg,#ffd37a,#f5a623);}
.v22g-tip{display:flex;gap:10px;align-items:baseline;margin-top:12px;padding:8px 2px 0;font-size:11px;line-height:1.65;color:#9aa6b6;}
.v22g-tip b{flex:0 0 auto;color:#d6ff64;font-size:10px;letter-spacing:1px;}
.v22g-foot{display:flex;align-items:center;gap:12px;margin-top:16px;padding-top:12px;border-top:1px solid rgba(255,255,255,.08);}
.v22g-foot span{font-size:9px;letter-spacing:.6px;color:#647082;}
.v22g-btn{margin-left:auto;padding:9px 24px;border:0;background:linear-gradient(90deg,#ffbd4a,#ff7a00);color:#221100;font-weight:900;letter-spacing:1.5px;font-size:12px;cursor:pointer;clip-path:polygon(8px 0,100% 0,100% calc(100% - 8px),calc(100% - 8px) 100%,0 100%,0 8px);}
.v22g-btn:hover{filter:brightness(1.08);}
@media (max-width:560px){.v22g-panel{padding:20px 16px 14px;}.v22g-head h2{font-size:24px;}.v22g-foot span{display:none;}}
@media (max-height:520px){.v22g-panel{padding:14px 20px 12px;}.v22g-head h2{font-size:23px;}.v22g-goal{margin-top:8px;padding:6px 10px;}.v22g-steps{margin-top:8px;gap:5px;}.v22g-steps li{padding:5px 8px 5px 34px;}.v22g-foot{margin-top:8px;padding-top:8px;}}

/* v2.2 polish: 转盘自适应 */
@media (max-height:720px){.v22w-head{padding:10px 18px 8px;}.v22w-brand b{font-size:19px;}.v22w-body{padding:2px 18px 8px;}.v22w-spinbtn{padding:10px 26px;font-size:13.5px;margin-top:6px;}.v22w-result{margin-top:4px;min-height:24px;}.v22w-result b{font-size:17px;}.v22w-foot{padding:5px 18px;}.v22w-side{gap:7px;}.v22w-p{min-height:29px;padding:3px 8px;}.v22w-rules{padding-top:6px;line-height:1.6;}}
@media (max-width:760px){.v22w-panel{width:96vw;max-height:97vh;}.v22w-body{grid-template-columns:1fr;gap:2px;padding:2px 14px 8px;}.v22w-wrap{--v22w-d:min(270px,33vh,64vw);margin-top:2px;}.v22w-side{padding:2px 0 4px;}.v22w-rules{display:none;}.v22w-brand small{font-size:8px;letter-spacing:1.8px;}.v22w-brand b{font-size:18px;}.v22w-wallet span{padding:4px 8px;}.v22w-wallet b{font-size:12px;}.v22w-x{width:30px;height:30px;}.v22w-head{gap:8px;padding:10px 14px 8px;}.v22w-sidehead small{display:none;}}
@media (max-height:520px){.v22w-brand small{display:none;}.v22w-head{padding:6px 14px 5px;}.v22w-brand b{font-size:17px;}.v22w-wrap{--v22w-d:min(230px,52vh,40vw);}.v22w-spinbtn{padding:8px 24px;font-size:12.5px;}.v22w-note{margin-top:5px;font-size:9.5px;}.v22w-foot{display:none;}.v22w-prizes{gap:4px;}.v22w-p{min-height:25px;padding:2px 7px;}.v22w-p b{font-size:11.5px;}.v22w-side{gap:5px;}.v22w-stats{display:none;}}
@media (prefers-reduced-motion:reduce){.v22w-rays,.v22w-wrap.can-spin .v22w-rim,#lobby .cod-start,#v22-mode-brief.v22-mb-flash .v22-mb-main,#v22-mode-brief.v22-mb-flash .v22-mb-name{animation:none!important;}.v22w-conf{display:none;}#v22-wheel-overlay,.v22w-panel,#v22-guide-overlay,.v22g-panel{transition:none!important;}}
`;

  function ensureStyle() {
    if (byId('v22-polish-style')) return;
    var style = document.createElement('style');
    style.id = 'v22-polish-style';
    style.type = 'text/css';
    try { style.appendChild(document.createTextNode(V22_CSS)); } catch (e) { style.textContent = V22_CSS; }
    (document.head || document.documentElement).appendChild(style);
  }

  /* ====================================================================== *
   *  4. 模式简报 + 玩法弹层
   * ====================================================================== */

  var modeShownId = '';
  var briefFlashTimer = 0;
  var guideModeId = '';
  var guideOverlay = null;
  var guideHideTimer = 0;

  function currentGuideId() {
    var id = '';
    try { if (window.GAME && typeof window.GAME.getMode === 'function') id = String(window.GAME.getMode() || ''); } catch (e) { }
    if (!MODE_GUIDE[id]) {
      var b = q('.cod-modes .mode-btn.active');
      if (b && MODE_GUIDE[b.getAttribute('data-mode')]) id = b.getAttribute('data-mode');
    }
    if (!MODE_GUIDE[id]) id = 'tdm';
    return id;
  }

  function ensureModeBrief() {
    var box = q('#lobby .cod-center');
    if (!box) return null;
    var bar = byId('v22-mode-brief');
    if (!bar) {
      var maps = q('.cod-maps', box);
      var wrap = document.createElement('div');
      wrap.innerHTML = [
        '<section id="v22-mode-brief" aria-live="polite">',
        '  <span class="v22-mb-tag"><i>◆</i>模式简报<em>MODE BRIEF</em></span>',
        '  <div class="v22-mb-main">',
        '    <b class="v22-mb-name" id="v22-mb-name">团队死斗</b>',
        '    <i class="v22-mb-sep"></i>',
        '    <span class="v22-mb-line" id="v22-mb-line"></span>',
        '  </div>',
        '  <button type="button" class="v22-mb-more" data-v22-action="guide" aria-label="查看当前模式的玩法说明">怎么玩 ›</button>',
        '</section>'
      ].join('');
      bar = wrap.firstChild;
      if (maps && maps.parentNode === box) box.insertBefore(bar, maps);
      else box.insertBefore(bar, box.firstChild);
      modeShownId = '';
    }
    return bar;
  }

  function flashModeBrief() {
    var bar = byId('v22-mode-brief');
    if (!bar) return;
    bar.classList.remove('v22-mb-flash');
    void bar.offsetWidth;
    bar.classList.add('v22-mb-flash');
    clearTimeout(briefFlashTimer);
    briefFlashTimer = setTimeout(function () {
      var b = byId('v22-mode-brief');
      if (b) b.classList.remove('v22-mb-flash');
    }, 560);
  }

  function syncModeBrief(force) {
    var bar = ensureModeBrief();
    if (!bar) return;
    var id = currentGuideId();
    var g = MODE_GUIDE[id] || MODE_GUIDE.tdm;
    var changed = (modeShownId !== id);
    if (!changed && !force) return;
    setText(byId('v22-mb-name'), g.name);
    setText(byId('v22-mb-line'), g.line);
    bar.setAttribute('data-mode', id);
    var more = q('.v22-mb-more', bar);
    if (more) more.setAttribute('aria-label', g.name + ' 怎么玩');
    if (modeShownId && changed) flashModeBrief();
    modeShownId = id;
    if (!hasClass(guideOverlay, 'v22g-hidden') && guideModeId !== id) renderGuide(id);
  }

  function ensureGuideOverlay() {
    if (guideOverlay && guideOverlay.parentNode) return guideOverlay;
    guideOverlay = byId('v22-guide-overlay');
    if (guideOverlay) return guideOverlay;
    guideOverlay = document.createElement('div');
    guideOverlay.id = 'v22-guide-overlay';
    guideOverlay.className = 'v22g-hidden';
    guideOverlay.setAttribute('role', 'dialog');
    guideOverlay.setAttribute('aria-modal', 'true');
    guideOverlay.setAttribute('aria-labelledby', 'v22g-title');
    guideOverlay.innerHTML = [
      '<div class="v22g-panel" tabindex="-1">',
      '  <button type="button" class="v22g-x" data-v22g-act="close" aria-label="关闭玩法说明">✕</button>',
      '  <header class="v22g-head">',
      '    <span class="v22g-kicker" id="v22g-kicker">这个模式怎么玩 · HOW TO PLAY</span>',
      '    <h2 id="v22g-title">团队死斗</h2>',
      '    <span class="v22g-en" id="v22g-en">TEAM DEATHMATCH</span>',
      '    <p class="v22g-line" id="v22g-line"></p>',
      '  </header>',
      '  <div class="v22g-goal"><small>胜利条件</small><b id="v22g-goal"></b></div>',
      '  <ol class="v22g-steps" id="v22g-steps"></ol>',
      '  <div class="v22g-tip"><b>作战提示</b><span id="v22g-tip"></span></div>',
      '  <footer class="v22g-foot"><span>切换模式后简报会自动更新</span><button type="button" class="v22g-btn" data-v22g-act="close">知道了</button></footer>',
      '</div>'
    ].join('');
    document.body.appendChild(guideOverlay);
    guideOverlay.addEventListener('click', function (e) {
      if (e.target === guideOverlay) { closeGuide(); return; }
      var act = closestEl(e.target, '[data-v22g-act]');
      if (act && act.getAttribute('data-v22g-act') === 'close') closeGuide();
    });
    return guideOverlay;
  }

  function renderGuide(id) {
    if (!guideOverlay) return;
    var g = MODE_GUIDE[id] || MODE_GUIDE.tdm;
    guideModeId = id;
    guideOverlay.setAttribute('data-mode', id);
    setText(byId('v22g-title'), g.name);
    setText(byId('v22g-en'), g.en);
    setText(byId('v22g-line'), g.line);
    setText(byId('v22g-goal'), g.goal);
    setText(byId('v22g-tip'), g.tip);
    var steps = byId('v22g-steps');
    if (steps) {
      var html = '';
      for (var i = 0; i < g.steps.length; i++) html += '<li>' + esc(g.steps[i]) + '</li>';
      if (steps.innerHTML !== html) steps.innerHTML = html;
    }
  }

  function isGuideOpen() { return !!(guideOverlay && !hasClass(guideOverlay, 'v22g-hidden')); }

  function openGuide(modeId) {
    try {
      ensureStyle();
      ensureGuideOverlay();
      var id = (modeId && MODE_GUIDE[modeId]) ? modeId : currentGuideId();
      renderGuide(id);
      guideOverlay.classList.remove('v22g-hidden');
      void guideOverlay.offsetWidth;
      guideOverlay.classList.remove('v22g-fade');
      clearTimeout(guideHideTimer);
      buzz(10);
    } catch (e) { console.warn(LOG, 'openGuide failed', e); }
  }

  function closeGuide() {
    if (!guideOverlay) return;
    guideOverlay.classList.add('v22g-fade');
    clearTimeout(guideHideTimer);
    guideHideTimer = setTimeout(function () {
      if (guideOverlay) { guideOverlay.classList.add('v22g-hidden'); guideOverlay.classList.remove('v22g-fade'); }
    }, 170);
  }

  /* ====================================================================== *
   *  5. 每日幸运转盘：弹层
   * ====================================================================== */

  var wheelOverlay = null;
  var wheelHideTimer = 0;
  var spinTimer = 0;
  var confettiTimer = 0;
  var resultPopTimer = 0;
  var spinning = false;
  var wheelRot = 0;
  var reducedMotion = false;

  function wheelConic() {
    var parts = [];
    for (var i = 0; i < PRIZES.length; i++) {
      parts.push(PRIZES[i].color + ' ' + (i * WHEEL_STEP).toFixed(2) + 'deg ' + ((i + 1) * WHEEL_STEP).toFixed(2) + 'deg');
    }
    return 'conic-gradient(from 0deg,' + parts.join(',') + ')';
  }

  function buildWheelLabels() {
    var html = '';
    for (var i = 0; i < PRIZES.length; i++) {
      var p = PRIZES[i];
      var center = i * WHEEL_STEP + WHEEL_STEP / 2;
      html += '<div class="v22w-spoke" style="transform:rotate(' + center.toFixed(2) + 'deg)" aria-hidden="true">' +
        '<span class="v22w-lab" style="color:' + p.ink + '"><b>' + esc(fmt(p.amount)) + '</b><small>' + esc(prizeUnit(p)) + '</small></span></div>';
    }
    return html;
  }

  function buildPrizeList() {
    var html = '';
    for (var i = 0; i < PRIZES.length; i++) {
      var p = PRIZES[i];
      html += '<div class="v22w-p" data-i="' + i + '">' +
        '<i style="background:' + p.color + '"></i><b>' + esc(fmt(p.amount)) + '</b><small>' + esc(prizeUnit(p)) + '</small>' +
        (p.amount >= 200 ? '<em>大奖</em>' : '') + '</div>';
    }
    return html;
  }

  function ensureWheelOverlay() {
    if (wheelOverlay && wheelOverlay.parentNode) return wheelOverlay;
    wheelOverlay = byId('v22-wheel-overlay');
    if (wheelOverlay) return wheelOverlay;
    wheelOverlay = document.createElement('div');
    wheelOverlay.id = 'v22-wheel-overlay';
    wheelOverlay.className = 'v22w-hidden';
    wheelOverlay.setAttribute('role', 'dialog');
    wheelOverlay.setAttribute('aria-modal', 'true');
    wheelOverlay.setAttribute('aria-labelledby', 'v22w-title');
    wheelOverlay.innerHTML = [
      '<div class="v22w-panel" role="document">',
      '  <header class="v22w-head">',
      '    <div class="v22w-brand"><small>DAILY LUCKY SPIN · 每天 1 次免费</small><b id="v22w-title">每日幸运转盘</b></div>',
      '    <div class="v22w-wallet" aria-label="当前资产">',
      '      <span><b id="v22w-cp">0</b><small>CP</small></span>',
      '      <span class="gold"><b id="v22w-gold">0</b><small>金币</small></span>',
      '    </div>',
      '    <button type="button" class="v22w-x" data-v22w-act="close" aria-label="关闭转盘">✕</button>',
      '  </header>',
      '  <div class="v22w-body">',
      '    <div class="v22w-stage">',
      '      <div class="v22w-wrap" id="v22w-wrap" data-v22w-act="spin" role="button" aria-label="开始抽奖">',
      '        <div class="v22w-rays" aria-hidden="true"></div>',
      '        <div class="v22w-rim" aria-hidden="true"></div>',
      '        <div class="v22w-wheel" id="v22w-wheel" aria-hidden="true">',
      '          <div class="v22w-sectors" id="v22w-sectors"></div>',
      '          <div class="v22w-labels" id="v22w-labels"></div>',
      '        </div>',
      '        <div class="v22w-hub" aria-hidden="true"><span>GO</span><small>点击抽奖</small></div>',
      '        <div class="v22w-pointer" aria-hidden="true"></div>',
      '      </div>',
      '      <div class="v22w-result" id="v22w-result" aria-live="polite"><small>今日获得</small><b id="v22w-result-v">+0 CP</b></div>',
      '      <button type="button" class="v22w-spinbtn" id="v22w-spin" data-v22w-act="spin">免费抽奖</button>',
      '      <p class="v22w-note" id="v22w-status">今日免费次数 1 / 1</p>',
      '    </div>',
      '    <aside class="v22w-side">',
      '      <div class="v22w-sidehead"><b>奖池</b><small>100% 中奖 · 奖励立即到账</small></div>',
      '      <div class="v22w-prizes" id="v22w-prizes"></div>',
      '      <div class="v22w-stats">',
      '        <div id="v22w-today-box"><small>今日状态</small><b id="v22w-today">今日可抽</b></div>',
      '        <div><small>累计抽奖</small><b id="v22w-total">0 次</b></div>',
      '      </div>',
      '      <div class="v22w-cdrow"><span>距次日 00:00 刷新</span><b id="v22w-cd">--:--:--</b></div>',
      '      <ul class="v22w-rules">',
      '        <li>每天可免费抽奖 1 次，次日 00:00 刷新。</li>',
      '        <li>CP / 金币直接存入账户，可在商店使用。</li>',
      '        <li>抽奖结果保存在本机，同一天不会重复发奖。</li>',
      '      </ul>',
      '    </aside>',
      '  </div>',
      '  <footer class="v22w-foot"><span>FRONTLINE DAILY BONUS</span><span class="sp"></span><span>ESC 关闭</span></footer>',
      '</div>'
    ].join('');
    document.body.appendChild(wheelOverlay);

    var sectors = byId('v22w-sectors');
    if (sectors) sectors.style.background = wheelConic();
    var labels = byId('v22w-labels');
    if (labels) labels.innerHTML = buildWheelLabels();
    var prizes = byId('v22w-prizes');
    if (prizes) prizes.innerHTML = buildPrizeList();

    wheelOverlay.addEventListener('click', function (e) {
      if (e.target === wheelOverlay) { safeCloseWheel(); return; }
      var actEl = closestEl(e.target, '[data-v22w-act]');
      if (!actEl) return;
      var act = actEl.getAttribute('data-v22w-act');
      if (act === 'close') safeCloseWheel();
      else if (act === 'spin') pickSpin();
    });
    return wheelOverlay;
  }

  function isWheelOpen() { return !!(wheelOverlay && !hasClass(wheelOverlay, 'v22w-hidden')); }

  function safeCloseWheel() {
    if (spinning) { notify('转盘转动中，请稍候…', false); return; }
    closeWheel();
  }

  function closeWheel() {
    if (!wheelOverlay) return;
    wheelOverlay.classList.add('v22w-fade');
    clearTimeout(wheelHideTimer);
    wheelHideTimer = setTimeout(function () {
      if (wheelOverlay) { wheelOverlay.classList.add('v22w-hidden'); wheelOverlay.classList.remove('v22w-fade'); }
    }, 180);
    syncWheelEntry();
    syncSettingsRow();
  }

  function setWheelAngle(mod, animate, dur) {
    wheelRot = mod;
    var w = byId('v22w-wheel');
    if (!w) return;
    if (!animate) {
      w.style.transition = 'none';
      w.style.transform = 'rotate(' + mod + 'deg)';
      void w.offsetWidth;
      w.style.transition = '';
    } else {
      w.style.transitionDuration = (dur || 4200) + 'ms';
      void w.offsetWidth;
      w.style.transform = 'rotate(' + mod + 'deg)';
    }
  }

  function initialWheelAngle() {
    var plan = wheelPlan();
    if (plan.claimed && wheelState.lastIndex >= 0) {
      var center = wheelState.lastIndex * WHEEL_STEP + WHEEL_STEP / 2;
      return ((360 - center) % 360 + 360) % 360;
    }
    return 0;
  }

  function refreshWheelUI() {
    if (!wheelOverlay) return;
    var m = getMeta() || {};
    setText(byId('v22w-cp'), fmt(m.cp));
    setText(byId('v22w-gold'), fmt(m.gold));
    var plan = wheelPlan();
    var lastP = (plan.claimed && wheelState.lastIndex >= 0) ? PRIZES[wheelState.lastIndex] : null;

    qa('.v22w-p', wheelOverlay).forEach(function (el) {
      el.classList.toggle('hit', !!lastP && Number(el.getAttribute('data-i')) === wheelState.lastIndex);
    });

    var btn = byId('v22w-spin');
    var status = byId('v22w-status');
    var wrap = byId('v22w-wrap');
    var res = byId('v22w-result');
    var today = byId('v22w-today');
    var todayBox = byId('v22w-today-box');
    var total = byId('v22w-total');
    var cd = byId('v22w-cd');

    if (res) {
      var show = !!lastP;
      res.classList.toggle('show', show);
      if (show) {
        res.classList.toggle('gold', lastP.kind === 'gold');
        setText(byId('v22w-result-v'), '+' + prizeText(lastP));
      } else {
        res.classList.remove('gold');
      }
    }
    if (total) total.textContent = fmt(wheelState.totalSpins) + ' 次';

    if (btn) {
      btn.disabled = spinning || !plan.canSpin;
      btn.classList.toggle('is-spinning', spinning);
      btn.textContent = spinning ? '转盘转动中…' : (plan.anomaly ? '暂不可抽' : (plan.claimed ? '今日已抽 · 明日再来' : '免费抽奖'));
    }
    if (wrap) {
      wrap.classList.toggle('can-spin', plan.canSpin && !spinning);
      wrap.classList.toggle('is-spinning', spinning);
    }
    if (today && todayBox) {
      todayBox.classList.toggle('ok', plan.canSpin && !spinning);
      today.textContent = spinning ? '抽取中…' : (plan.anomaly ? '时间异常' : (plan.claimed ? '今日已抽' : '今日可抽'));
    }
    if (status) {
      var st;
      if (spinning) st = '转盘转动中 · 好运即将揭晓';
      else if (plan.anomaly) st = '设备时间异常，暂时无法抽奖';
      else if (plan.claimed) st = lastP ? ('今日已抽：+' + prizeText(lastP) + ' · 明天 00:00 刷新') : '今日已抽 · 明天 00:00 刷新';
      else st = '今日免费次数 1 / 1 · 抽中奖励立即到账';
      setText(status, st);
    }
    if (cd) setText(cd, fmtCountdown(msToMidnight()));
  }

  function openWheel() {
    try {
      ensureStyle();
      ensureWheelOverlay();
      loadWheelState();
      if (isGuideOpen()) closeGuide();
      try {
        var eo = byId('exp-overlay');
        if (eo && !hasClass(eo, 'exp-hidden') && window.__EXP && typeof window.__EXP.close === 'function') window.__EXP.close();
      } catch (e) { }
      if (!spinning) setWheelAngle(initialWheelAngle(), false);
      wheelOverlay.classList.remove('v22w-hidden');
      void wheelOverlay.offsetWidth;
      wheelOverlay.classList.remove('v22w-fade');
      clearTimeout(wheelHideTimer);
      refreshWheelUI();
      sfx('pickup');
      buzz(12);
    } catch (e) { console.warn(LOG, 'openWheel failed', e); }
  }

  function pickSpin() {
    if (spinning) return;
    if (isGuideOpen()) closeGuide();
    var plan = wheelPlan();
    if (!plan.canSpin) {
      notify(plan.anomaly ? '设备时间异常，暂时无法抽奖' : '今日已抽过，明天 00:00 再来', false);
      return;
    }
    ensureWheelOverlay();
    spinning = true;
    var idx = pickPrizeIndex();
    var center = idx * WHEEL_STEP + WHEEL_STEP / 2;
    var jitter = (Math.random() * 2 - 1) * (WHEEL_STEP / 2 - 6);
    var targetMod = ((360 - center + jitter) % 360 + 360) % 360;
    var curMod = ((wheelRot % 360) + 360) % 360;
    var delta = ((targetMod - curMod) % 360 + 360) % 360;
    var turns = reducedMotion ? 2 : 6;
    var dur = reducedMotion ? 900 : 4200;
    wheelRot += turns * 360 + delta;
    var w = byId('v22w-wheel');
    if (w) {
      w.style.transitionDuration = dur + 'ms';
      void w.offsetWidth;
      w.style.transform = 'rotate(' + wheelRot + 'deg)';
    }
    clearTimeout(spinTimer);
    spinTimer = setTimeout(function () { spinTimer = 0; settleSpin(idx); }, dur + 140);
    refreshWheelUI();
    sfx('pickup');
    buzz(18);
  }

  function settleSpin(idx) {
    var p = PRIZES[idx];
    var snapshot = cloneWheelState(wheelState);
    var today = todayStr();
    wheelState.lastDate = today;
    wheelState.lastIndex = idx;
    wheelState.lastKind = p.kind;
    wheelState.lastAmount = p.amount;
    wheelState.totalSpins = nonNegInt(wheelState.totalSpins) + 1;
    if (p.kind === 'cp') wheelState.totalCp = nonNegInt(wheelState.totalCp) + p.amount;
    else wheelState.totalGold = nonNegInt(wheelState.totalGold) + p.amount;

    var ok = false;
    if (saveWheelState()) {
      if (addCurrency(p.kind === 'cp' ? p.amount : 0, p.kind === 'gold' ? p.amount : 0)) ok = true;
      else { wheelState = snapshot; saveWheelState(); }
    }
    spinning = false;

    if (ok) {
      sfx(p.amount >= 200 ? 'win' : 'pickup');
      buzz(35);
      confettiBurst();
      notify('幸运转盘：+' + prizeText(p), true);
    } else {
      notify('抽奖失败，奖励未发放，请稍后再试', false);
    }
    refreshWheelUI();
    syncWheelEntry();
    syncSettingsRow();

    if (ok) {
      var res = byId('v22w-result');
      if (res) {
        res.classList.remove('v22w-pop');
        void res.offsetWidth;
        res.classList.add('v22w-pop');
        clearTimeout(resultPopTimer);
        resultPopTimer = setTimeout(function () { var r = byId('v22w-result'); if (r) r.classList.remove('v22w-pop'); }, 700);
      }
    }
  }

  function confettiBurst() {
    if (reducedMotion || !wheelOverlay) return;
    var layer = byId('v22w-confetti');
    if (!layer) {
      layer = document.createElement('div');
      layer.id = 'v22w-confetti';
      layer.className = 'v22w-confetti';
      wheelOverlay.appendChild(layer);
    }
    var cols = ['#ffd37a', '#f5a623', '#d6ff64', '#ff7a00', '#7cd8ff', '#ff5a6e', '#ffffff'];
    var html = '';
    for (var i = 0; i < 26; i++) {
      var dx = Math.round((Math.random() * 2 - 1) * 200);
      var dy = Math.round(130 + Math.random() * 260);
      var rot = Math.round((Math.random() * 2 - 1) * 720);
      html += '<i class="v22w-conf" style="left:' + (37 + Math.random() * 26).toFixed(1) + '%;top:' + (36 + Math.random() * 12).toFixed(1) +
        '%;background:' + cols[i % cols.length] + ';--dx:' + dx + 'px;--dy:' + dy + 'px;--rot:' + rot + 'deg;animation-delay:' + (Math.random() * 0.14).toFixed(2) + 's"></i>';
    }
    layer.innerHTML = html;
    clearTimeout(confettiTimer);
    confettiTimer = setTimeout(function () { if (layer) layer.innerHTML = ''; }, 2000);
  }

  /* ====================================================================== *
   *  6. 大厅入口 + 设置「内容」入口
   * ====================================================================== */

  function ensureWheelEntry() {
    if (!document.body) return null;
    var footer = q('#lobby .cod-footer');
    if (!footer) return null;
    var entry = byId('v22-wheel-entry');
    if (!entry) {
      var tmp = document.createElement('div');
      tmp.innerHTML = [
        '<button type="button" id="v22-wheel-entry" data-v22-action="wheel" aria-label="每日幸运转盘" title="每日幸运转盘">',
        '  <i class="v22-entry-ic"><span class="v22-entry-wheel"></span></i>',
        '  <span class="v22-entry-txt"><b>转盘</b><small id="v22-entry-sub">今日可抽</small></span>',
        '  <em class="v22-entry-dot"></em>',
        '</button>'
      ].join('');
      entry = tmp.firstChild;
    }
    var v21box = byId('v21-lobby-entries');
    var deploy = byId('deploy-btn');
    if (v21box && v21box.parentNode === footer) {
      if (v21box.nextElementSibling !== entry) footer.insertBefore(entry, v21box.nextSibling);
    } else if (entry.parentNode !== footer) {
      if (deploy && deploy.parentNode === footer) footer.insertBefore(entry, deploy);
      else footer.appendChild(entry);
    }
    return entry;
  }

  function syncWheelEntry() {
    var entry = byId('v22-wheel-entry');
    if (!entry) return;
    var plan = wheelPlan();
    entry.classList.toggle('can-spin', plan.canSpin);
    setText(byId('v22-entry-sub'), plan.anomaly ? '时间异常' : (plan.canSpin ? '今日可抽' : '今日已抽'));
  }

  function ensureSettingsRow() {
    var body = byId('exp-body');
    if (!body) return;
    var wRow = body.querySelector('[data-v21="weather"]');
    if (!wRow) return; // 当前渲染的不是设置页
    var row = byId('v22-set-wheel');
    if (!row) {
      var oldRow = closestEl(wRow, '.exp-set-row');
      if (!oldRow || !oldRow.parentNode) return;
      var tmp = document.createElement('div');
      tmp.innerHTML = [
        '<div class="exp-set-row v22-set-row" id="v22-set-wheel">',
        '  <div class="exp-set-label"><b>每日幸运转盘</b><small id="v22-set-note">每天 1 次免费抽奖 · CP / 金币</small></div>',
        '  <button type="button" class="exp-btn v22-set-btn" data-v22-action="wheel">去抽奖</button>',
        '</div>'
      ].join('');
      row = tmp.firstChild;
      oldRow.parentNode.insertBefore(row, oldRow.nextSibling);
    }
    syncSettingsRow();
  }

  function syncSettingsRow() {
    var row = byId('v22-set-wheel');
    if (!row) return;
    var plan = wheelPlan();
    var note = byId('v22-set-note');
    var btn = q('.exp-btn', row);
    if (plan.anomaly) {
      setText(note, '设备时间异常 · 暂时无法抽奖');
      if (btn) setText(btn, '暂不可抽');
      return;
    }
    if (plan.canSpin) {
      setText(note, '每天 1 次免费抽奖 · 今日可领');
      if (btn) setText(btn, '去抽奖');
    } else {
      var lastP = wheelState.lastIndex >= 0 ? PRIZES[wheelState.lastIndex] : null;
      setText(note, '今日已抽' + (lastP ? '：+' + prizeText(lastP) : '') + ' · 明天再来');
      if (btn) setText(btn, '查看');
    }
  }

  /* ====================================================================== *
   *  7. 钱包数字滚动 + 闪光（大厅 / 扩展层 / v21 面板 / 本转盘）
   * ====================================================================== */

  var walletStates = (typeof WeakMap === 'function') ? new WeakMap() : null;
  var WALLET_SEL = '#lobby .wallet b, #exp-overlay .exp-wallet b, #v21-cp, #v21-gold, #v22w-cp, #v22w-gold';

  function parseNum(txt) {
    var n = parseInt(String(txt || '').replace(/[^\d-]/g, ''), 10);
    return isFinite(n) ? n : 0;
  }

  function startWalletAnim(el, st, target) {
    st.from = st.shown;
    st.target = target;
    st.pending = null;
    st.start = 0;
    st.animating = true;
    if (target > st.from) {
      el.classList.remove('v22-wallet-up');
      void el.offsetWidth;
      el.classList.add('v22-wallet-up');
    }
    if (!st.raf) st.raf = requestAnimationFrame(function (ts) { walletStep(el, st, ts); });
  }

  function walletStep(el, st, ts) {
    st.raf = 0;
    if (!st.animating) return;
    if (!st.start) st.start = ts;
    var k = Math.min(1, (ts - st.start) / 560);
    var e = 1 - Math.pow(1 - k, 3);
    var cur = Math.round(st.from + (st.target - st.from) * e);
    if (cur !== st.shown) {
      st.shown = cur;
      st.lastWritten = fmt(cur);
      el.textContent = st.lastWritten;
    }
    if (k < 1) {
      st.raf = requestAnimationFrame(function (t2) { walletStep(el, st, t2); });
      return;
    }
    st.shown = st.target;
    st.lastWritten = fmt(st.target);
    if (el.textContent !== st.lastWritten) el.textContent = st.lastWritten;
    st.animating = false;
    setTimeout(function () { el.classList.remove('v22-wallet-up'); }, 640);
    if (st.pending != null && st.pending !== st.target && walletStates && walletStates.get(el) === st) {
      var p = st.pending; st.pending = null; startWalletAnim(el, st, p);
    } else st.pending = null;
  }

  function watchWallet(el) {
    if (!walletStates || !el) return;
    var txt = el.textContent || '';
    var val = parseNum(txt);
    var st = walletStates.get(el);
    if (!st) {
      walletStates.set(el, { shown: val, target: val, lastWritten: txt, animating: false, raf: 0, start: 0, from: val, pending: null });
      return;
    }
    if (txt === st.lastWritten) return;
    if (st.animating) {
      if (val === st.target) {
        // 外部（如 1.5s 钱包同步）已经把文本写成最终值：结束动画，避免数字倒跳
        st.animating = false; st.shown = val; st.lastWritten = txt; st.pending = null;
        return;
      }
      st.pending = val;
      return;
    }
    if (val === st.target && val === st.shown) { st.lastWritten = txt; return; }
    if (reducedMotion) {
      st.shown = val; st.target = val; st.lastWritten = txt; st.pending = null;
      return;
    }
    startWalletAnim(el, st, val);
  }

  function scanWallets() {
    var list = qa(WALLET_SEL);
    for (var i = 0; i < list.length; i++) {
      try { watchWallet(list[i]); } catch (e) { }
    }
  }

  function setupWalletObserver() {
    if (!window.MutationObserver) return;
    try {
      var mo = new MutationObserver(function (recs) {
        try {
          for (var i = 0; i < recs.length; i++) {
            var n = recs[i].target;
            var el = (n && n.nodeType === 3) ? n.parentNode : n;
            if (el && el.closest && el.closest('#lobby .wallet, #exp-overlay .exp-wallet, .v21-wallet, .v22w-wallet')) {
              scanWallets();
              return;
            }
          }
        } catch (e) { }
      });
      mo.observe(document.documentElement || document.body, { childList: true, subtree: true, characterData: true });
    } catch (e) { console.warn(LOG, 'wallet observer failed', e); }
  }

  /* ====================================================================== *
   *  8. 事件 / 轮询 / 初始化
   * ====================================================================== */

  var inited = false;
  var tickTimer = 0;
  var expBodyObserved = false;

  function onDocClick(e) {
    try {
      var t = e.target;
      if (!t || !t.closest) return;
      var actEl = closestEl(t, '[data-v22-action]');
      if (actEl) {
        var act = actEl.getAttribute('data-v22-action');
        if (act === 'wheel') {
          if (e.preventDefault) e.preventDefault();
          openWheel();
          return;
        }
        if (act === 'guide') {
          if (e.preventDefault) e.preventDefault();
          openGuide();
          return;
        }
      }
      if (closestEl(t, '.mode-btn')) {
        setTimeout(function () { try { syncModeBrief(false); } catch (err) { } }, 0);
      }
      if (closestEl(t, '.exp-tab') || closestEl(t, '#guide-btn')) {
        setTimeout(function () { try { ensureSettingsRow(); } catch (err) { } }, 0);
        setTimeout(function () { try { ensureSettingsRow(); } catch (err) { } }, 80);
      }
    } catch (err) { }
  }

  function onKeyDown(e) {
    if (e.key !== 'Escape' && e.key !== 'Esc' && e.keyCode !== 27) return;
    if (isWheelOpen()) {
      try { if (e.stopImmediatePropagation) e.stopImmediatePropagation(); else if (e.stopPropagation) e.stopPropagation(); } catch (err) { }
      if (e.preventDefault) e.preventDefault();
      safeCloseWheel();
      return;
    }
    if (isGuideOpen()) {
      try { if (e.stopImmediatePropagation) e.stopImmediatePropagation(); else if (e.stopPropagation) e.stopPropagation(); } catch (err) { }
      if (e.preventDefault) e.preventDefault();
      closeGuide();
    }
  }

  function onStorage(e) {
    try {
      if (!e || (e.key !== null && e.key !== WHEEL_KEY)) return;
      loadWheelState();
      if (isWheelOpen()) { if (!spinning) setWheelAngle(initialWheelAngle(), false); refreshWheelUI(); }
      syncWheelEntry();
      syncSettingsRow();
    } catch (err) { }
  }

  function observeExpBody() {
    if (expBodyObserved) return;
    var body = byId('exp-body');
    if (!body || !window.MutationObserver) return;
    expBodyObserved = true;
    try {
      var mo = new MutationObserver(function () {
        try { ensureSettingsRow(); } catch (e) { }
      });
      mo.observe(body, { childList: true });
    } catch (e) { }
  }

  function tick() {
    try {
      ensureModeBrief();
      syncModeBrief(false);
      ensureWheelEntry();
      syncWheelEntry();
      observeExpBody();
      ensureSettingsRow();
      scanWallets();
      if (isWheelOpen() && !spinning) refreshWheelUI();
      if (isGuideOpen()) {
        var id = currentGuideId();
        if (id !== guideModeId) renderGuide(id);
      }
    } catch (e) { }
  }

  function init() {
    if (inited) return true;
    inited = true;
    try { reducedMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { reducedMotion = false; }
    try { ensureStyle(); } catch (e) { console.warn(LOG, '注入样式失败', e); }
    try { loadWheelState(); } catch (e) { wheelState = defaultWheelState(); }
    try { document.addEventListener('click', onDocClick, false); } catch (e) { }
    try { document.addEventListener('keydown', onKeyDown, true); } catch (e) { }
    try { window.addEventListener('storage', onStorage); } catch (e) { }
    try { setupWalletObserver(); } catch (e) { }
    try { tick(); } catch (e) { }
    if (!tickTimer) tickTimer = setInterval(tick, 800);
    console.log(LOG, 'polish v' + VERSION + ' ready (mode brief · lucky wheel · UI polish)');
    return true;
  }

  window.__V22_POLISH = {
    init: function () { try { return init(); } catch (e) { console.error(LOG, 'init failed', e); return false; } },
    openWheel: function () { try { openWheel(); } catch (e) { console.error(LOG, 'openWheel failed', e); } },
    closeWheel: function () { try { safeCloseWheel(); } catch (e) { } },
    openGuide: function (id) { try { openGuide(id); } catch (e) { console.error(LOG, 'openGuide failed', e); } },
    getWheelState: function () { return cloneWheelState(wheelState); },
    version: VERSION,
    __polish: true
  };

  function autoInit() {
    try { init(); } catch (e) { console.error(LOG, 'auto init failed', e); }
  }
  try {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', autoInit);
    else autoInit();
  } catch (e) { console.error(LOG, 'auto init scheduling failed', e); }
})();
