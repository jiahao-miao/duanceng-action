/* ==========================================================================
   断层行动 · 大厅扩展层
   —— 货币经济 / 商店 / 活动 / 排行 / 设置 / 赛后奖励 / 导航接线
   依赖游戏内置 window.GAME (API v2.0)
   设计原则：全部在 try/catch 内运行，任何异常都不能影响游戏本体
   ========================================================================== */
(function () {
  'use strict';

  var META_KEY = 'fdc-meta-v1';
  var CAREER_KEY = 'frontline-career-v1';
  var LOG = '[EXP]';
  var booted = false;

  /* ------------------------------------------------------------------ 存档 */

  function todayStr() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function defaultMeta() {
    return {
      v: 1,
      cp: 2500,
      gold: 1250,
      owned: [],            // 已购买商品 id
      title: '',            // 已装备称号
      frame: '',            // 已装备头像框
      day: { date: todayStr(), kills: 0, wins: 0, matches: 0, headshots: 0 },
      claimed: [],          // 已领取任务 id（按日期+id）
      settings: {
        touchAlpha: 1,
        touchScale: 1,
        vibrate: true,
        showFps: false,
        brightness: 1.0,
        sellConfirm: true
      },
      totals: { earned: 0, spent: 0, matches: 0 }
    };
  }

  var meta = loadMeta();

  function loadMeta() {
    var d = defaultMeta();
    try {
      var raw = JSON.parse(localStorage.getItem(META_KEY) || '{}');
      if (raw && typeof raw === 'object') {
        if (typeof raw.cp === 'number') d.cp = raw.cp;
        if (typeof raw.gold === 'number') d.gold = raw.gold;
        if (Array.isArray(raw.owned)) d.owned = raw.owned;
        if (typeof raw.title === 'string') d.title = raw.title;
        if (typeof raw.frame === 'string') d.frame = raw.frame;
        if (raw.day && typeof raw.day === 'object') d.day = Object.assign(d.day, raw.day);
        if (Array.isArray(raw.claimed)) d.claimed = raw.claimed;
        if (raw.settings && typeof raw.settings === 'object') Object.assign(d.settings, raw.settings);
        if (raw.totals && typeof raw.totals === 'object') Object.assign(d.totals, raw.totals);
      }
    } catch (e) { }
    // 跨天重置每日进度
    if (!d.day || d.day.date !== todayStr()) {
      d.day = { date: todayStr(), kills: 0, wins: 0, matches: 0, headshots: 0 };
      d.claimed = (d.claimed || []).filter(function (k) { return k.indexOf(todayStr()) !== 0; });
    }
    return d;
  }

  function saveMeta() {
    try { localStorage.setItem(META_KEY, JSON.stringify(meta)); } catch (e) { }
  }

  function career() {
    try {
      var c = JSON.parse(localStorage.getItem(CAREER_KEY) || '{}');
      return {
        kills: +c.kills || 0, wins: +c.wins || 0, best: +c.best || 0,
        xp: +c.xp || 0, rank: +c.rank || 0, matches: +c.matches || 0
      };
    } catch (e) { return { kills: 0, wins: 0, best: 0, xp: 0, rank: 0, matches: 0 }; }
  }

  /* ------------------------------------------------------------- 工具函数 */

  function $(id) { return document.getElementById(id); }
  function q(sel, root) { return (root || document).querySelector(sel); }
  function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function fmt(n) { return (+n || 0).toLocaleString('en-US'); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  var toastEl = null, toastTimer = 0;
  function toast(msg, ok) {
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.id = 'exp-toast';
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = msg;
    toastEl.className = 'show' + (ok ? ' ok' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.className = ''; }, 2400);
  }

  function buzz(ms) {
    if (!meta.settings.vibrate) return;
    try { if (navigator.vibrate) navigator.vibrate(ms || 18); } catch (e) { }
  }

  /* --------------------------------------------------------- 静态商品目录 */

  // 涂装：id 与游戏 CAMOS 对应，购买后可写入 loadoutCamo 真正生效
  var CAMO_OFFERS = [
    { id: 'dragon', name: '龙焰', desc: '赤红龙纹 · 金属拉丝', price: 900, swatch: 'repeating-linear-gradient(115deg,#7a1c12 0 7px,#c8452a 7px 14px,#3d0d08 14px 21px)' },
    { id: 'arctic', name: '极地', desc: '寒霜白迷彩 · 低可视度', price: 750, swatch: 'repeating-linear-gradient(60deg,#e8eef4 0 9px,#b9c6d2 9px 18px,#93a2b1 18px 27px)' },
    { id: 'gold', name: '黄金', desc: '镜面镀金 · 战术奢华', price: 1500, swatch: 'linear-gradient(120deg,#8a6314,#f7d774,#a97f22,#ffe9a8)' },
    { id: 'carbon2', name: '碳纤', desc: '碳纤维编织 · 轻量化', price: 600, swatch: 'repeating-linear-gradient(45deg,#1c1f22 0 5px,#2f3337 5px 10px)' },
    { id: 'neon', name: '霓虹', desc: '赛博荧光 · 夜战特效', price: 1200, swatch: 'linear-gradient(100deg,#0d2b33,#2ee6d0,#7a3cff,#0d2b33)' },
    { id: 'crimson', name: '猩红', desc: '血债血偿 · 战损涂装', price: 1050, swatch: 'linear-gradient(120deg,#4a0b12,#b32236,#6d0f1c)' }
  ];

  var TITLE_OFFERS = [
    { id: 'title_ghost', name: '幽灵', desc: '大厅称号 · 无声潜入', price: 0, gold: 380 },
    { id: 'title_breaker', name: '破阵者', desc: '大厅称号 · 正面强攻', price: 0, gold: 420 },
    { id: 'title_marksman', name: '神射手', desc: '大厅称号 · 一枪一个', price: 600, gold: 0 },
    { id: 'title_ember', name: '余烬', desc: '大厅称号 · 最高军衔致敬', price: 0, gold: 900 },
    { id: 'title_veteran', name: '老兵', desc: '大厅称号 · 百战余生', price: 800, gold: 0 }
  ];

  var FRAME_OFFERS = [
    { id: 'frame_gold', name: '黄金头像框', desc: '金色描边 · 荣耀', price: 0, gold: 260, cls: 'exp-frame-gold' },
    { id: 'frame_ember', name: '余烬头像框', desc: '赤焰描边 · 炽烈', price: 700, gold: 0, cls: 'exp-frame-ember' },
    { id: 'frame_toxic', name: '剧毒头像框', desc: '荧光绿描边 · 生化', price: 700, gold: 0, cls: 'exp-frame-toxic' }
  ];

  /* ------------------------------------------------------------- 每日任务 */

  var DAILY_TASKS = [
    { id: 'k15', name: '压制火力', desc: '今日累计击杀 15 名敌人', goal: 15, key: 'kills', cp: 500, gold: 0 },
    { id: 'm2', name: '常驻战力', desc: '今日完成 2 场对局', goal: 2, key: 'matches', cp: 350, gold: 0 },
    { id: 'w1', name: '首胜奖励', desc: '今日赢下 1 场对局', goal: 1, key: 'wins', cp: 0, gold: 150 },
    { id: 'h5', name: '精准打击', desc: '今日累计 5 次爆头', goal: 5, key: 'headshots', cp: 400, gold: 0 }
  ];

  function taskKey(t) { return todayStr() + ':' + t.id; }
  function taskProgress(t) { return Math.min(meta.day[t.key] || 0, t.goal); }
  function taskDone(t) { return taskProgress(t) >= t.goal; }
  function taskClaimed(t) { return meta.claimed.indexOf(taskKey(t)) >= 0; }

  /* --------------------------------------------------------------- 排行榜 */

  function buildRanking() {
    // 固定的模拟对手（种子固定，跨会话稳定）
    var bots = [
      ['残响', 41200, 1840, 3.4], ['白狼', 38650, 1620, 3.1], ['爆头', 35100, 1480, 2.9],
      ['毒刺', 32800, 1355, 2.7], ['苍岚', 29400, 1210, 2.4], ['铁幕', 26700, 1080, 2.2],
      ['夜莺', 23100, 940, 2.0], ['灰烬', 19800, 810, 1.8], ['游隼', 16400, 700, 1.6],
      ['断刃', 12900, 540, 1.4], ['静默', 9500, 420, 1.2], ['沙暴', 6200, 300, 1.0]
    ];
    var c = career();
    var rows = bots.map(function (b) {
      return { name: b[0], xp: b[1], kills: b[2], kd: b[3], me: false };
    });
    rows.push({
      name: '苍鹰 01', xp: c.xp, kills: c.kills,
      kd: c.kills && c.matches ? +(c.kills / Math.max(1, c.matches)).toFixed(1) : 0,
      me: true
    });
    rows.sort(function (a, b) { return b.xp - a.xp; });
    return rows;
  }

  /* ----------------------------------------------------------- 面板框架 */

  var PANEL = null, overlay = null, bodyEl = null, titleEl = null, cpEl = null, goldEl = null;
  var currentView = '';

  var VIEWS = {
    shop: { title: '商店', en: 'ARMORY STORE', render: renderShop },
    events: { title: '活动', en: 'LIVE EVENTS', render: renderEvents },
    rank: { title: '排行', en: 'LEADERBOARD', render: renderRank },
    settings: { title: '设置', en: 'SETTINGS', render: renderSettings }
  };

  function ensurePanel() {
    if (overlay) return;
    overlay = document.createElement('div');
    overlay.id = 'exp-overlay';
    overlay.className = 'exp-hidden';
    overlay.innerHTML =
      '<div class="exp-panel">' +
      '  <header class="exp-head">' +
      '    <div class="exp-title"><small id="exp-title-en">ARMORY STORE</small><b id="exp-title">商店</b></div>' +
      '    <div class="exp-wallet">' +
      '      <span><b id="exp-cp">0</b><small>CP</small></span>' +
      '      <span class="gold"><b id="exp-gold">0</b><small>金币</small></span>' +
      '    </div>' +
      '    <button class="exp-x" id="exp-close" aria-label="关闭">✕</button>' +
      '  </header>' +
      '  <div class="exp-main">' +
      '    <nav class="exp-tabs" id="exp-tabs">' +
      '      <button class="exp-tab" data-view="shop"><i>▤</i><span>商店</span></button>' +
      '      <button class="exp-tab" data-view="events"><i>✦</i><span>活动</span></button>' +
      '      <button class="exp-tab" data-view="rank"><i>♛</i><span>排行</span></button>' +
      '      <button class="exp-tab" data-view="settings"><i>⚙</i><span>设置</span></button>' +
      '    </nav>' +
      '    <div class="exp-body" id="exp-body"></div>' +
      '  </div>' +
      '  <div class="exp-foot"><span id="exp-foot-note">CP / 金币通过完成对局与活动获得</span><span class="exp-spacer"></span><span id="exp-foot-right"></span></div>' +
      '</div>';
    document.body.appendChild(overlay);

    bodyEl = $('exp-body');
    titleEl = $('exp-title');
    cpEl = $('exp-cp');
    goldEl = $('exp-gold');

    $('exp-close').addEventListener('click', closePanel);
    overlay.addEventListener('click', function (e) {
      if (e.target === overlay) closePanel();
    });
    overlay.querySelectorAll('.exp-tab').forEach(function (b) {
      b.addEventListener('click', function () { openPanel(b.dataset.view); });
    });
  }

  function refreshWallet() {
    if (cpEl) cpEl.textContent = fmt(meta.cp);
    if (goldEl) goldEl.textContent = fmt(meta.gold);
    syncLobbyWallet();
  }

  // 大厅顶栏的钱包原本是写死的静态文字，这里接管成真实数值
  function syncLobbyWallet() {
    try {
      var w = q('#lobby .wallet');
      if (!w) return;
      var bs = w.querySelectorAll('b');
      if (bs.length >= 2) {
        bs[0].textContent = fmt(meta.cp);
        bs[1].textContent = fmt(meta.gold);
      }
    } catch (e) { }
  }

  function openPanel(view) {
    ensurePanel();
    if (!VIEWS[view]) view = 'shop';
    currentView = view;
    overlay.classList.remove('exp-hidden');
    // 强制重排，让过渡生效
    void overlay.offsetWidth;
    overlay.classList.remove('exp-fade');

    titleEl.textContent = VIEWS[view].title;
    $('exp-title-en').textContent = VIEWS[view].en;
    overlay.querySelectorAll('.exp-tab').forEach(function (b) {
      b.classList.toggle('sel', b.dataset.view === view);
    });
    refreshWallet();
    renderCurrent();
    setNavActive(view);
    $('exp-foot-right').textContent = 'ESC 关闭';
    buzz(12);
  }

  function renderCurrent() {
    if (!currentView || !bodyEl) return;
    bodyEl.scrollTop = 0;
    try {
      VIEWS[currentView].render(bodyEl);
    } catch (e) {
      console.error(LOG, 'render failed', e);
      bodyEl.innerHTML = '<div class="exp-section-title">渲染出错</div><div class="exp-desc">' + String(e && e.message || e) + '</div>';
    }
    refreshWallet();
  }

  function closePanel() {
    if (!overlay) return;
    overlay.classList.add('exp-fade');
    setTimeout(function () {
      overlay.classList.add('exp-hidden');
      overlay.classList.remove('exp-fade');
    }, 170);
    setNavActive('home');
    currentView = '';
    buzz(10);
  }

  function isOpen() {
    return !!(overlay && !overlay.classList.contains('exp-hidden'));
  }

  /* ------------------------------------------------------------- 商店渲染 */

  function renderShop(root) {
    var html = '';

    html += '<div class="exp-section-title">武器涂装 <em>WEAPON CAMOS · 购买后立即应用到当前主武器</em></div>';
    html += '<div class="exp-grid">';
    CAMO_OFFERS.forEach(function (o) {
      var owned = meta.owned.indexOf(o.id) >= 0;
      html += '<div class="exp-card' + (owned ? ' owned' : '') + '">' +
        (owned ? '<span class="exp-flag">已拥有</span>' : '') +
        '<div class="exp-swatch"><i style="background:' + o.swatch + '"></i></div>' +
        '<div class="exp-name">' + o.name + '</div>' +
        '<div class="exp-desc">' + o.desc + '</div>' +
        '<div class="exp-buy">' +
        '<span class="exp-price">' + fmt(o.price) + '<small>CP</small></span>' +
        (owned
          ? '<button class="exp-btn ghost" data-act="apply-camo" data-id="' + o.id + '">应用</button>'
          : '<button class="exp-btn' + (meta.cp < o.price ? ' dis' : '') + '" data-act="buy" data-kind="camo" data-id="' + o.id + '">购买</button>') +
        '</div></div>';
    });
    html += '</div>';

    html += '<div class="exp-section-title">称号 <em>TITLES · 显示在大厅昵称旁</em></div>';
    html += '<div class="exp-grid">';
    TITLE_OFFERS.forEach(function (o) {
      var owned = meta.owned.indexOf(o.id) >= 0;
      var equipped = meta.title === o.id;
      var useGold = o.gold > 0;
      var afford = useGold ? meta.gold >= o.gold : meta.cp >= o.price;
      html += '<div class="exp-card' + (owned ? ' owned' : '') + '">' +
        (equipped ? '<span class="exp-flag used">使用中</span>' : (owned ? '<span class="exp-flag">已拥有</span>' : '')) +
        '<div class="exp-name">' + o.name + '</div>' +
        '<div class="exp-desc">' + o.desc + '</div>' +
        '<div class="exp-buy">' +
        '<span class="exp-price' + (useGold ? ' gold' : '') + '">' + fmt(useGold ? o.gold : o.price) + '<small>' + (useGold ? '金币' : 'CP') + '</small></span>' +
        (owned
          ? '<button class="exp-btn ghost" data-act="equip-title" data-id="' + o.id + '"' + (equipped ? ' disabled' : '') + '>' + (equipped ? '已装备' : '装备') + '</button>'
          : '<button class="exp-btn' + (afford ? '' : ' dis') + '" data-act="buy" data-kind="title" data-id="' + o.id + '">购买</button>') +
        '</div></div>';
    });
    html += '</div>';

    html += '<div class="exp-section-title">头像框 <em>AVATAR FRAMES</em></div>';
    html += '<div class="exp-grid">';
    FRAME_OFFERS.forEach(function (o) {
      var owned = meta.owned.indexOf(o.id) >= 0;
      var equipped = meta.frame === o.id;
      var useGold = o.gold > 0;
      var afford = useGold ? meta.gold >= o.gold : meta.cp >= o.price;
      html += '<div class="exp-card' + (owned ? ' owned' : '') + '">' +
        (equipped ? '<span class="exp-flag used">使用中</span>' : (owned ? '<span class="exp-flag">已拥有</span>' : '')) +
        '<div class="exp-name">' + o.name + '</div>' +
        '<div class="exp-desc">' + o.desc + '</div>' +
        '<div class="exp-buy">' +
        '<span class="exp-price' + (useGold ? ' gold' : '') + '">' + fmt(useGold ? o.gold : o.price) + '<small>' + (useGold ? '金币' : 'CP') + '</small></span>' +
        (owned
          ? '<button class="exp-btn ghost" data-act="equip-frame" data-id="' + o.id + '"' + (equipped ? ' disabled' : '') + '>' + (equipped ? '已装备' : '装备') + '</button>'
          : '<button class="exp-btn' + (afford ? '' : ' dis') + '" data-act="buy" data-kind="frame" data-id="' + o.id + '">购买</button>') +
        '</div></div>';
    });
    html += '</div>';

    root.innerHTML = html;
    bindShopEvents(root);
  }

  function bindShopEvents(root) {
    qa('[data-act]', root).forEach(function (btn) {
      btn.addEventListener('click', function () {
        var act = btn.dataset.act, id = btn.dataset.id, kind = btn.dataset.kind;
        if (act === 'buy') {
          var offer = null;
          if (kind === 'camo') offer = CAMO_OFFERS.filter(function (o) { return o.id === id; })[0];
          if (kind === 'title') offer = TITLE_OFFERS.filter(function (o) { return o.id === id; })[0];
          if (kind === 'frame') offer = FRAME_OFFERS.filter(function (o) { return o.id === id; })[0];
          if (!offer) return;
          buy(kind, offer);
        } else if (act === 'apply-camo') {
          applyCamo(id);
        } else if (act === 'equip-title') {
          meta.title = id; saveMeta(); applyLobbyCosmetics(); toast('称号已装备', true); buzz(20);
          renderCurrent();
        } else if (act === 'equip-frame') {
          meta.frame = id; saveMeta(); applyLobbyCosmetics(); toast('头像框已装备', true); buzz(20);
          renderCurrent();
        }
      });
    });
  }

  function buy(kind, offer) {
    var useGold = offer.gold > 0;
    var cost = useGold ? offer.gold : offer.price;
    if (useGold) {
      if (meta.gold < cost) { toast('金币不足，还差 ' + fmt(cost - meta.gold), false); buzz(40); return; }
      meta.gold -= cost;
    } else {
      if (meta.cp < cost) { toast('CP 不足，还差 ' + fmt(cost - meta.cp), false); buzz(40); return; }
      meta.cp -= cost;
    }
    meta.totals.spent = (meta.totals.spent || 0) + cost;
    if (meta.owned.indexOf(offer.id) < 0) meta.owned.push(offer.id);

    if (kind === 'title') meta.title = offer.id;
    if (kind === 'frame') meta.frame = offer.id;
    saveMeta();

    if (kind === 'camo') applyCamo(offer.id);

    toast('已购买：' + offer.name, true);
    buzz(30);
    applyLobbyCosmetics();
    renderCurrent();
  }

  // 真正把涂装写回游戏：GAME.setCamo(武器id, 涂装id)
  function currentWeaponId() {
    try {
      var el = q('#weapon-list .weapon-card.active');
      if (el && el.dataset && el.dataset.weapon) return el.dataset.weapon;
    } catch (e) { }
    try {
      var G = window.GAME;
      if (G && G.PRIMARY && G.PRIMARY.length) return G.PRIMARY[0];
    } catch (e) { }
    return 'm4';
  }

  function applyCamo(camoId) {
    try {
      var G = window.GAME;
      if (!G || typeof G.setCamo !== 'function') { toast('涂装接口不可用', false); return; }
      var wid = currentWeaponId();
      G.setCamo(wid, camoId);
      var wname = '';
      try { wname = (G.WEAPONS[wid] && G.WEAPONS[wid].name) || wid; } catch (e) { wname = wid; }
      toast('已将「' + camoId + '」应用到 ' + wname, true);
      buzz(20);
    } catch (e) {
      console.error(LOG, 'applyCamo', e);
      toast('应用涂装失败', false);
    }
  }

  /* ------------------------------------------------------------- 活动渲染 */

  function renderEvents(root) {
    var html = '';
    var doneCount = DAILY_TASKS.filter(taskDone).length;

    html += '<div class="exp-section-title">每日行动 <em>DAILY OPS · ' + todayStr() + ' · 已完成 ' + doneCount + '/' + DAILY_TASKS.length + '</em></div>';
    html += '<div class="exp-tasks">';
    DAILY_TASKS.forEach(function (t) {
      var p = taskProgress(t), done = taskDone(t), claimed = taskClaimed(t);
      var pct = clamp(p / t.goal, 0, 1) * 100;
      var rwd = [];
      if (t.cp) rwd.push(fmt(t.cp) + ' CP');
      if (t.gold) rwd.push(fmt(t.gold) + ' 金币');
      html += '<div class="exp-task' + (done ? ' done' : '') + (claimed ? ' claimed' : '') + '">' +
        '<div class="exp-task-main">' +
        '<b>' + t.name + '</b>' +
        '<small>' + t.desc + ' · ' + p + '/' + t.goal + '</small>' +
        '<div class="exp-bar"><i style="width:' + pct + '%"></i></div>' +
        '</div>' +
        '<div class="exp-reward">' +
        '<span class="exp-rwd">' + rwd.join(' + ') + '</span>' +
        (claimed
          ? '<button class="exp-btn dis" disabled>已领取</button>'
          : (done
            ? '<button class="exp-btn lime" data-claim="' + t.id + '">领取</button>'
            : '<button class="exp-btn dis" disabled>进行中</button>')) +
        '</div></div>';
    });
    html += '</div>';

    var c = career();
    html += '<div class="exp-section-title">本期战报 <em>SEASON STATS</em></div>';
    html += '<div class="exp-grid">' +
      statCard('总击杀', fmt(c.kills)) +
      statCard('总胜场', fmt(c.wins)) +
      statCard('最佳单局击杀', fmt(c.best)) +
      statCard('总场次', fmt(c.matches)) +
      statCard('累计获得 CP', fmt(meta.totals.earned || 0)) +
      statCard('累计消费', fmt(meta.totals.spent || 0)) +
      '</div>';

    root.innerHTML = html;

    qa('[data-claim]', root).forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.dataset.claim;
        var t = DAILY_TASKS.filter(function (x) { return x.id === id; })[0];
        if (!t || !taskDone(t) || taskClaimed(t)) return;
        meta.claimed.push(taskKey(t));
        if (t.cp) { meta.cp += t.cp; meta.totals.earned = (meta.totals.earned || 0) + t.cp; }
        if (t.gold) meta.gold += t.gold;
        saveMeta();
        toast('奖励已领取：' + [t.cp ? fmt(t.cp) + ' CP' : '', t.gold ? fmt(t.gold) + ' 金币' : ''].filter(Boolean).join(' + '), true);
        buzz(35);
        renderCurrent();
      });
    });
  }

  function statCard(label, val) {
    return '<div class="exp-card"><div class="exp-name">' + val + '</div><div class="exp-desc">' + label + '</div></div>';
  }

  /* ------------------------------------------------------------- 排行渲染 */

  function renderRank(root) {
    var rows = buildRanking();
    var myIndex = -1;
    for (var i = 0; i < rows.length; i++) if (rows[i].me) { myIndex = i; break; }

    var html = '<div class="exp-section-title">全球排行 <em>GLOBAL · 按 XP 排序 · 共 ' + rows.length + ' 名</em></div>';
    html += '<div>';
    rows.forEach(function (r, i) {
      html += '<div class="exp-rank-row' + (r.me ? ' me' : '') + '">' +
        '<span class="exp-rank-no">' + (i + 1) + '</span>' +
        '<span class="exp-rank-name">' + r.name + (r.me ? '<em>YOU</em>' : '') + '</span>' +
        '<span class="exp-rank-kd">击杀 ' + fmt(r.kills) + '</span>' +
        '<span class="exp-rank-xp">' + fmt(r.xp) + ' XP</span>' +
        '</div>';
    });
    html += '</div>';

    html += '<div class="exp-section-title">你的位置 <em>YOUR RANK</em></div>';
    html += '<div class="exp-grid">' +
      statCard('第 ' + (myIndex + 1) + ' 名', '当前排名') +
      statCard(fmt(career().xp) + ' XP', '总经验') +
      statCard(fmt(career().kills), '总击杀') +
      '</div>';

    root.innerHTML = html;
  }

  /* ------------------------------------------------------------- 设置渲染 */

  function renderSettings(root) {
    var s = meta.settings;
    var muted = false;
    try {
      var m = $('mute');
      muted = !!(m && m.textContent.trim() === '×');
    } catch (e) { }

    var html = '';

    // ---------- 画质档位 ----------
    var Q = 1;
    try {
      if (typeof window.__QUALITY === 'number') Q = window.__QUALITY;
      else {
        var qs = parseInt(localStorage.getItem('fdc-quality') || '', 10);
        if (!isNaN(qs)) Q = qs; else Q = 1;
      }
    } catch (e) { Q = 1; }
    var Q_NAMES = ['流畅', '标准', '高清', '极致', '电影级'];
    var Q_DESC = [
      '最低画质 · 无抗锯齿、无阴影，最省电',
      '开启抗锯齿 + 实时阴影，画面立刻立体',
      '再加 FXAA 抗锯齿 + 高清阴影 + 电影暗角',
      '再加 Bloom 泛光，最接近桌面级效果',
      '电影级：SSAO 环境光遮蔽 + 屏幕空间反射 + 电影锐化 + 更高精度抗锯齿（最吃性能）'
    ];
    var Q_TIP = Q >= 2 ? '后处理已生效' : '切换后会自动重载游戏';

    html += '<div class="exp-section-title">画面 <em>GRAPHICS · 当前：' + Q_NAMES[Q] + '</em></div>';
    html += '<div class="exp-set-row"><div class="exp-set-label"><b>画质档位</b><small>' + Q_DESC[Q] + '（' + Q_TIP + '）</small></div>' +
      '<div class="exp-qseg">' +
      Q_NAMES.map(function (n, i) {
        return '<button class="exp-qbtn' + (i === Q ? ' sel' : '') + '" data-q="' + i + '">' + n + '</button>';
      }).join('') +
      '</div></div>';

    /* @V22-LIGHT 画面亮度滑块（后处理档位 Q2-Q4 生效；100% = v2.2 晴天曝光基准） */
    var __v22b = Math.round(clamp(Number(s.brightness) || 1, .8, 1.4) * 100);
    html += setRow('画面亮度', '电影级/后处理档位生效 · 100% 为 v2.2 晴天基准，按需微调',
      '<div class="exp-range"><input type="range" min="80" max="140" step="5" value="' + __v22b + '" data-range="brightness"><output>' + __v22b + '%</output></div>');

    // 设备信息：帮用户判断该选哪档画质
    var info = [];
    try {
      info.push('CPU ' + (navigator.hardwareConcurrency || '?') + ' 核');
      if (navigator.deviceMemory) info.push('内存 ' + navigator.deviceMemory + ' GB');
      info.push('屏幕 ' + Math.round(window.screen.width) + '×' + Math.round(window.screen.height));
      info.push('DPR ' + (window.devicePixelRatio || 1).toFixed(2));
      if (typeof window.__PIXEL_RATIO === 'number') info.push('渲染倍率 ' + window.__PIXEL_RATIO.toFixed(2));
      if (window.__PP && window.__PP.active) info.push('后处理 开');
      else info.push('后处理 关');
    } catch (e) { }
    html += '<div class="exp-set-row"><div class="exp-set-label"><b>设备信息</b><small>' +
      info.join(' · ') + '</small></div>' +
      '<span class="exp-price" style="font-size:11px;color:var(--exp-muted)">参考</span></div>';

    html += '<div class="exp-section-title">游戏体验 <em>GAMEPLAY</em></div>';

    html += setRow('音效', '战斗音效与背景音开关',
      '<div class="exp-switch' + (muted ? '' : ' on') + '" data-set="sfx"></div>');

    html += setRow('震动反馈', '触控按钮点击时轻微震动',
      '<div class="exp-switch' + (s.vibrate ? ' on' : '') + '" data-set="vibrate"></div>');

    html += setRow('显示帧率', '屏幕右上角显示实时 FPS',
      '<div class="exp-switch' + (s.showFps ? ' on' : '') + '" data-set="fps"></div>');

    html += setRow('触控按钮透明度', '比赛中触控按钮的不透明度',
      '<div class="exp-range"><input type="range" min="35" max="100" step="5" value="' + Math.round(s.touchAlpha * 100) + '" data-range="touchAlpha"><output>' + Math.round(s.touchAlpha * 100) + '%</output></div>');

    html += setRow('触控按钮大小', '比赛中触控按钮的缩放比例',
      '<div class="exp-range"><input type="range" min="85" max="125" step="5" value="' + Math.round(s.touchScale * 100) + '" data-range="touchScale"><output>' + Math.round(s.touchScale * 100) + '%</output></div>');

    /* @V21-CONTENT */
    html += '<div class="exp-section-title">内容 <em>V2.1 CONTENT · 新玩法</em></div>';
    html += setRow('成就', '达成条件解锁成就，领 CP 奖励', '<button class="exp-btn" data-v21="ach">成就墙</button>');
    html += setRow('生涯战绩', '总击杀 / K-D / 胜率 / 爆头率 / 命中率 / 武器排行', '<button class="exp-btn" data-v21="stats">查看</button>');
    html += setRow('每日签到', '7 天连续签到奖励（每天可领一次）', '<button class="exp-btn" data-v21="signin">签到</button>');
    html += setRow('武器精通', '每把武器攒经验升级', '<button class="exp-btn" data-v21="mastery">查看</button>');
    html += setRow('天气', '晴 / 雨 / 雪 / 雾 —— 雨天带闪电 + 湿地面反射', '<button class="exp-btn" data-v21="weather">切换天气</button>');

    html += '<div class="exp-section-title">数据 <em>DATA</em></div>';
    html += '<div class="exp-set-row"><div class="exp-set-label"><b>重置扩展数据</b><small>清空 CP / 金币 / 已购物品与设置（不影响游戏生涯战绩）</small></div>' +
      '<button class="exp-btn danger" data-act2="reset-meta">重置</button></div>';
    html += '<div class="exp-set-row"><div class="exp-set-label"><b>清空全部存档</b><small>同时清空游戏生涯（等级 / 战绩 / 涂装），重置为全新账号</small></div>' +
      '<button class="exp-btn danger" data-act2="reset-all">清空</button></div>';

    var __fm = (/[?&]f=(a\d+)/.exec(location.search) || [])[1] || '';
    var __verLabel = 'v2.2';
    var __osLabel = '通用适配（Android 10–14+）';
    html += '<div class="exp-section-title">关于 <em>ABOUT</em></div>';
    html += '<div class="exp-set-row"><div class="exp-set-label"><b>断层行动 × 金色时刻 · ' + __verLabel + '</b>' +
      '<small>' + __osLabel + ' · 大厅扩展层 v1 · WebView 运行</small></div>' +
      '<button class="exp-btn ghost" data-act2="guide">作战手册</button></div>';

    root.innerHTML = html;

    /* @V21-CONTENT-WIRE */
    qa('[data-v21]', root).forEach(function (el) {
      el.addEventListener('click', function (e) {
        e.stopPropagation();
        var a = el.dataset.v21;
        try {
          if (a === 'ach' && window.__V21_ACH) window.__V21_ACH.openPanel();
          else if (a === 'stats' && window.__V21_STATS) window.__V21_STATS.openPanel();
          else if (a === 'signin' && window.__V21_EXTRA) window.__V21_EXTRA.openSignIn();
          else if (a === 'mastery' && window.__V21_EXTRA) window.__V21_EXTRA.openMastery();
          else if (a === 'weather' && window.__V21_WEATHER) window.__V21_WEATHER.openPanel();
          else if (a === 'tutorial' && window.__V21_CONTROLS) window.__V21_CONTROLS.startTutorial();
          else if (a === 'layout' && window.__V21_CONTROLS) window.__V21_CONTROLS.openLayoutEditor();
          else if (a === 'sensitivity' && window.__V21_CONTROLS) window.__V21_CONTROLS.openSensitivity();
        } catch (err) { console.warn(LOG, 'v21 action failed', err); }
      });
    });

    // 画质档位切换（写 localStorage 后重载，QUALITY 在启动时求值）
    qa('[data-q]', root).forEach(function (el) {
      el.addEventListener('click', function () {
        var n = +el.dataset.q;
        if (n === Q) return;
        try { localStorage.setItem('fdc-quality', String(n)); } catch (e) { }
        toast('画质切换为「' + Q_NAMES[n] + '」，正在重载…', true);
        buzz(25);
        setTimeout(function () { location.reload(); }, 900);
      });
    });

    // 开关
    qa('[data-set]', root).forEach(function (el) {
      el.addEventListener('click', function () {
        var k = el.dataset.set;
        if (k === 'sfx') {
          var btn = $('mute');
          if (btn) btn.click();
          var nowMuted = !!(btn && btn.textContent.trim() === '×');
          el.classList.toggle('on', !nowMuted);
          toast(nowMuted ? '音效已关闭' : '音效已开启', true);
        } else if (k === 'vibrate') {
          s.vibrate = !s.vibrate; el.classList.toggle('on', s.vibrate);
          saveMeta(); toast('震动反馈' + (s.vibrate ? '已开启' : '已关闭'), true); buzz(18);
        } else if (k === 'fps') {
          s.showFps = !s.showFps; el.classList.toggle('on', s.showFps);
          saveMeta(); applyFpsSetting();
        }
      });
    });

    // 滑块
    qa('[data-range]', root).forEach(function (el) {
      el.addEventListener('input', function () {
        var k = el.dataset.range;
        var v = +el.value;
        var out = el.parentNode.querySelector('output');
        if (out) out.textContent = v + '%';
        if (k === 'touchAlpha') s.touchAlpha = v / 100;
        if (k === 'touchScale') s.touchScale = v / 100;
        if (k === 'brightness') s.brightness = clamp(v / 100, .8, 1.4);
        applyTouchSettings();
        if (k === 'brightness') applyLightSettings();
        saveMeta();
      });
    });

    // 危险操作
    qa('[data-act2]', root).forEach(function (el) {
      el.addEventListener('click', function () {
        var a = el.dataset.act2;
        if (a === 'guide') {
          var g = $('guide');
          if (g) { g.classList.remove('hidden'); closePanel(); }
          return;
        }
        if (a === 'reset-meta') {
          if (!confirm('确定要重置扩展数据吗？CP / 金币 / 已购物品会清空。')) return;
          try { localStorage.removeItem(META_KEY); localStorage.removeItem('fdc-v21-signin-mastery-v1'); } catch (e) { }
          meta = defaultMeta(); saveMeta();
          applyLobbyCosmetics(); applyTouchSettings(); applyFpsSetting(); applyLightSettings();
          toast('扩展数据已重置', true);
          renderCurrent();
        } else if (a === 'reset-all') {
          if (!confirm('确定要清空全部存档吗？游戏生涯战绩也会一并清空！')) return;
          try {
            localStorage.removeItem(META_KEY);
            localStorage.removeItem(CAREER_KEY);
            /* @V21-RESET */
            try { localStorage.removeItem('fdc-ach-v1'); localStorage.removeItem('fdc-v21-signin-mastery-v1'); localStorage.removeItem('fdc-career-stats-v1'); localStorage.removeItem('fdc-v21-controls'); } catch (e) { }
            // 清掉技能存档
            for (var i = localStorage.length - 1; i >= 0; i--) {
              var k = localStorage.key(i);
              if (k && k.indexOf('fdc_perk_') === 0) localStorage.removeItem(k);
            }
          } catch (e) { }
          meta = defaultMeta(); saveMeta();
          toast('全部存档已清空，正在重载…', true);
          setTimeout(function () { location.reload(); }, 700);
        }
      });
    });
  }

  function setRow(label, desc, ctrl) {
    return '<div class="exp-set-row"><div class="exp-set-label"><b>' + label + '</b><small>' + desc + '</small></div>' + ctrl + '</div>';
  }

  /* --------------------------------------------------- 设置的实际生效逻辑 */

  function applyTouchSettings() {
    try {
      var root = document.documentElement;
      root.style.setProperty('--exp-touch-alpha', String(meta.settings.touchAlpha));
      root.style.setProperty('--exp-touch-scale', String(meta.settings.touchScale));
      var tc = $('touch-controls');
      if (tc) tc.classList.add('exp-touch-fx');
    } catch (e) { }
  }

  var fpsRaf = 0, fpsLast = 0, fpsFrames = 0, fpsEl = null;
  function applyFpsSetting() {
    try {
      if (!fpsEl) {
        fpsEl = document.createElement('div');
        fpsEl.id = 'exp-fps';
        fpsEl.textContent = '-- FPS';
        document.body.appendChild(fpsEl);
      }
      fpsEl.classList.toggle('show', !!meta.settings.showFps);
      if (meta.settings.showFps && !fpsRaf) loopFps();
      if (!meta.settings.showFps && fpsRaf) { cancelAnimationFrame(fpsRaf); fpsRaf = 0; }
    } catch (e) { }
  }

  function loopFps() {
    fpsRaf = requestAnimationFrame(function (t) {
      if (!fpsLast) fpsLast = t;
      fpsFrames++;
      if (t - fpsLast >= 500) {
        var fps = Math.round(fpsFrames * 1000 / (t - fpsLast));
        if (fpsEl) fpsEl.textContent = fps + ' FPS';
        fpsFrames = 0; fpsLast = t;
      }
      if (meta.settings.showFps) loopFps();
    });
  }

  /* ------------------------------------------------------- 大厅外观与导航 */

  function applyLobbyCosmetics() {
    try {
      // 称号徽章
      var prow = q('#lobby .prow');
      if (prow) {
        var badge = $('exp-title-badge');
        if (!badge) {
          badge = document.createElement('span');
          badge.id = 'exp-title-badge';
          prow.appendChild(badge);
        }
        var t = TITLE_OFFERS.filter(function (o) { return o.id === meta.title; })[0];
        badge.textContent = t ? t.name : '';
        badge.style.display = t ? 'inline-block' : 'none';
      }
      // 头像框
      var av = q('#lobby .cod-player .avatar');
      if (av) {
        av.classList.remove('exp-frame-gold', 'exp-frame-ember', 'exp-frame-toxic');
        var f = FRAME_OFFERS.filter(function (o) { return o.id === meta.frame; })[0];
        if (f && f.cls) av.classList.add(f.cls);
      }
      syncLobbyWallet();
    } catch (e) { }
  }

  var NAV_MAP = [
    { text: '主页', view: 'home' },
    { text: '军械库', view: 'gunsmith' },
    { text: '商店', view: 'shop' },
    { text: '活动', view: 'events' },
    { text: '排行', view: 'rank' },
    { text: '设置', view: 'settings' }
  ];

  function navItems() {
    try { return qa('#lobby .cod-nav-item'); } catch (e) { return []; }
  }

  function setNavActive(view) {
    if (view === 'gunsmith') view = 'home'; // 军械库走游戏原面板
    navItems().forEach(function (btn) {
      var txt = (btn.querySelector('span') || {}).textContent || btn.textContent;
      var m = NAV_MAP.filter(function (x) { return txt.indexOf(x.text) >= 0; })[0];
      btn.classList.toggle('active', !!(m && m.view === view));
    });
  }

  function wireNav() {
    var items = navItems();
    if (!items.length) return;

    items.forEach(function (btn) {
      if (btn.dataset.expWired === '1') return;
      btn.dataset.expWired = '1';
      btn.classList.add('exp-wired');

      var txt = (btn.querySelector('span') || {}).textContent || btn.textContent;
      var m = NAV_MAP.filter(function (x) { return txt.indexOf(x.text) >= 0; })[0];
      if (!m) return;

      // 军械库保留游戏原本的绑定，不重复处理
      if (m.view === 'gunsmith') return;

      btn.addEventListener('click', function (e) {
        // "设置"原本错绑到作战手册，这里拦掉并改为真设置面板
        if (m.view === 'settings') {
          e.stopImmediatePropagation();
          e.preventDefault();
        }
        if (m.view === 'home') {
          closePanel();
          setNavActive('home');
          return;
        }
        openPanel(m.view);
      }, true);
    });

    // 设置按钮原本绑定的是"作战手册"，把它摘掉避免误开
    try {
      var guideBtn = $('guide-btn');
      if (guideBtn && !guideBtn.dataset.expGuideFixed) {
        guideBtn.dataset.expGuideFixed = '1';
      }
    } catch (e) { }
  }

  // 底部三个工具按钮：▣ 设置 / 👥 排行 / ♪ 音效
  function wireTools() {
    var tools = qa('#lobby .cod-tools button');
    if (!tools.length) return;
    tools.forEach(function (btn, i) {
      if (btn.dataset.expWired === '1') return;
      btn.dataset.expWired = '1';
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        if (i === 0) { openPanel('settings'); }
        else if (i === 1) { openPanel('rank'); }
        else {
          var m = $('mute');
          if (m) m.click();
          var nowMuted = !!(m && m.textContent.trim() === '×');
          toast(nowMuted ? '音效已关闭' : '音效已开启', true);
        }
      });
    });
  }

  /* ------------------------------------------------------------- 赛后奖励 */

  function grantMatchRewards(p) {
    try {
      var aborted = !!p.aborted;
      var kills = +p.kills || 0;
      var headshots = +p.headshots || 0;
      var win = p.winner === 0;

      var cp = 60 + kills * 12 + headshots * 15 + (win ? 150 : 0);
      var gold = win ? 80 : 0;
      if (aborted) { cp = Math.round(cp * 0.4); gold = 0; }

      meta.cp += cp;
      meta.gold += gold;
      meta.totals.earned = (meta.totals.earned || 0) + cp;
      meta.totals.matches = (meta.totals.matches || 0) + 1;

      // 每日进度
      if (!meta.day || meta.day.date !== todayStr()) {
        meta.day = { date: todayStr(), kills: 0, wins: 0, matches: 0, headshots: 0 };
        meta.claimed = (meta.claimed || []).filter(function (k) { return k.indexOf(todayStr()) !== 0; });
      }
      if (!aborted) {
        meta.day.kills += kills;
        meta.day.headshots += headshots;
        meta.day.matches += 1;
        if (win) meta.day.wins += 1;
      }
      saveMeta();
      syncLobbyWallet();

      if (!aborted) {
        var msg = '对局奖励 +' + fmt(cp) + ' CP' + (gold ? ' · +' + fmt(gold) + ' 金币' : '');
        setTimeout(function () { toast(msg, true); }, 1200);
      }
    } catch (e) {
      console.error(LOG, 'grantMatchRewards', e);
    }
  }

  /* ------------------------------------------------ 后处理：FXAA + Bloom */

  // three.js 只打包了核心（没有 EffectComposer/FXAAShader），这里手写一套。
  // 档位 2：FXAA 抗锯齿 + 电影暗角
  // 档位 3：再加 Bloom 泛光（枪口火焰、霓虹、天空都会发光）
  var PP = null;

  /* @V22-LIGHT 画面提亮：为后处理合成 shader 接入显式 ACES 曝光。
     Three r158 渲染到 sceneRT 时会关闭材质 tone mapping，故原
     renderer.toneMappingExposure 在 Q2-Q4 不生效；这里由 uV22Exposure 接回。 */
  function v22LightApplyShader(mat) {
    try {
      if (!mat || !mat.fragmentShader) return false;
      if (!mat.uniforms.uV22Exposure) mat.uniforms.uV22Exposure = { value: 1.18 };
      var fs = mat.fragmentShader;
      if (fs.indexOf('v22AcesFilm') >= 0) return false;
      var aces = [
        'uniform float uV22Exposure;',
        '// @V22-LIGHT-ACES',
        'vec3 v22AcesFilm(vec3 color) {',
        '  color *= max(uV22Exposure, 0.05) / 0.6;',
        '  const mat3 v22In = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);',
        '  const mat3 v22Out = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);',
        '  color = v22In * color;',
        '  vec3 a = color * (color + 0.0245786) - 0.000090537;',
        '  vec3 b = color * (0.983729 * color + 0.4329510) + 0.238081;',
        '  color = v22Out * (a / b);',
        '  return clamp(color, 0.0, 1.0);',
        '}',
        ''
      ].join('\n');
      var at = fs.indexOf('void main()');
      if (at < 0) return false;
      fs = fs.slice(0, at) + aces + fs.slice(at);
      var pos = fs.indexOf('  // 线性 → sRGB 编码');
      if (pos < 0) pos = fs.indexOf('  col = max(col, vec3(0.0));');
      if (pos < 0) return false;
      fs = fs.slice(0, pos) + '  // @V22-LIGHT 电影级 ACES 曝光（补回 render target 被关闭的 tone mapping）\n  col = v22AcesFilm(col);\n' + fs.slice(pos);
      mat.fragmentShader = fs;
      mat.needsUpdate = true;
      return true;
    } catch (e) {
      console.warn(LOG, 'v22LightApplyShader', e);
      return false;
    }
  }

  function v22LightExposure() {
    try {
      var ctx = window.__V22_LIGHT_CTX;
      var base = (ctx && typeof ctx.exposure === 'number') ? ctx.exposure : 1.08;
      var user = (typeof window.__V22_LIGHT_BRIGHTNESS === 'number') ? window.__V22_LIGHT_BRIGHTNESS : 1;
      return Math.max(0.3, Math.min(2.4, base * user));
    } catch (e) { return 1.08; }
  }

  function applyLightSettings() {
    try {
      var b = clamp(Number(meta.settings.brightness) || 1, .8, 1.4);
      meta.settings.brightness = b;
      window.__V22_LIGHT_BRIGHTNESS = b;
    } catch (e) { }
  }


  function initPostProcessing() {
    try {
      var core = window.__RENDER_CORE;
      if (!core || !core.renderer || !core.THREE) return false;
      var THREE = core.THREE;
      var Q = core.quality || 0;
      if (Q < 2) {
        var __qdesc = Q <= 0 ? '无抗锯齿 / 无阴影 / 后处理关'
          : Q === 1 ? '原生 MSAA + 阴影 1024 / 后处理关'
            : Q === 2 ? 'MSAA + FXAA + 阴影 2048 / 暗角调色'
              : 'MSAA + FXAA + Bloom + 阴影 2048 / 全套后处理';
        console.log(LOG, '画质档位 ' + Q + '：' + __qdesc);
        return true;
      }
      if (PP) return true;

      var renderer = core.renderer;
      var sz = renderer.getSize(new THREE.Vector2());
      var pr = renderer.getPixelRatio() || 1;
      var W = Math.max(2, Math.floor(sz.x * pr));
      var H = Math.max(2, Math.floor(sz.y * pr));

      var rtOpt = {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        format: THREE.RGBAFormat,
        type: THREE.UnsignedByteType,
        depthBuffer: true,
        stencilBuffer: false
      };

      var sceneRT = new THREE.WebGLRenderTarget(W, H, rtOpt);
      sceneRT.texture.generateMipmaps = false;

      var useBloom = Q >= 3;
      var bloomA = null, bloomB = null, BW = 0, BH = 0;
      if (useBloom) {
        BW = Math.max(2, W >> 1);
        BH = Math.max(2, H >> 1);
        bloomA = new THREE.WebGLRenderTarget(BW, BH, rtOpt);
        bloomB = new THREE.WebGLRenderTarget(BW, BH, rtOpt);
        bloomA.texture.generateMipmaps = false;
        bloomB.texture.generateMipmaps = false;
      }

      var quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      var quadGeo = new THREE.PlaneGeometry(2, 2);

      var VS = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

      // 亮度提取（用于 Bloom）
      var brightMat = new THREE.ShaderMaterial({
        uniforms: { tDiffuse: { value: null }, threshold: { value: 0.95 } },
        vertexShader: VS,
        fragmentShader: [
          'varying vec2 vUv;',
          'uniform sampler2D tDiffuse;',
          'uniform float threshold;',
          'void main() {',
          '  vec3 c = texture2D(tDiffuse, vUv).rgb;',
          '  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));',
          '  float k = smoothstep(threshold, threshold + 0.10, l);',
          '  gl_FragColor = vec4(c * k, 1.0);',
          '}'
        ].join('\n'),
        depthTest: false, depthWrite: false
      });

      // 可分离高斯模糊（9-tap）
      var blurMat = new THREE.ShaderMaterial({
        uniforms: { tDiffuse: { value: null }, direction: { value: new THREE.Vector2(1, 0) } },
        vertexShader: VS,
        fragmentShader: [
          'varying vec2 vUv;',
          'uniform sampler2D tDiffuse;',
          'uniform vec2 direction;',
          'void main() {',
          '  vec3 s = texture2D(tDiffuse, vUv).rgb * 0.2270270270;',
          '  s += texture2D(tDiffuse, vUv + direction * 1.3846153846).rgb * 0.3162162162;',
          '  s += texture2D(tDiffuse, vUv - direction * 1.3846153846).rgb * 0.3162162162;',
          '  s += texture2D(tDiffuse, vUv + direction * 3.2307692308).rgb * 0.0702702703;',
          '  s += texture2D(tDiffuse, vUv - direction * 3.2307692308).rgb * 0.0702702703;',
          '  gl_FragColor = vec4(s, 1.0);',
          '}'
        ].join('\n'),
        depthTest: false, depthWrite: false
      });

      // 最终合成：FXAA 3.11 + Bloom 叠加 + 电影暗角
      var compMat = new THREE.ShaderMaterial({
        uniforms: {
          tDiffuse: { value: null },
          tBloom: { value: null },
          resolution: { value: new THREE.Vector2(W, H) },
          bloomIntensity: { value: 0.22 },
          vignette: { value: 0.08 },
          /* @V22-LIGHT */
          uV22Exposure: { value: 1.18 },
          /* @V2-INTEGRATE */
          // v2.0 电影级：SSAO 环境光遮蔽 + SSR 屏幕空间反射
          tAO: { value: null },
          aoIntensity: { value: 0 },
          tSSR: { value: null },
          ssrEnabled: { value: 0 }
        },
        vertexShader: VS,
        fragmentShader: [
          'varying vec2 vUv;',
          'uniform sampler2D tDiffuse;',
          'uniform sampler2D tBloom;',
          'uniform vec2 resolution;',
          'uniform float bloomIntensity;',
          'uniform float vignette;',
          'uniform sampler2D tAO;',
          'uniform float aoIntensity;',
          'uniform sampler2D tSSR;',
          'uniform float ssrEnabled;',
          'float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }',
          'void main() {',
          '  vec2 inv = 1.0 / resolution;',
          '  vec3 nw = texture2D(tDiffuse, vUv + vec2(-1.0, -1.0) * inv).rgb;',
          '  vec3 ne = texture2D(tDiffuse, vUv + vec2( 1.0, -1.0) * inv).rgb;',
          '  vec3 sw = texture2D(tDiffuse, vUv + vec2(-1.0,  1.0) * inv).rgb;',
          '  vec3 se = texture2D(tDiffuse, vUv + vec2( 1.0,  1.0) * inv).rgb;',
          '  vec3 mid = texture2D(tDiffuse, vUv).rgb;',
          '  float lNW = luma(nw), lNE = luma(ne), lSW = luma(sw), lSE = luma(se), lM = luma(mid);',
          '  float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE)));',
          '  float lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));',
          '  vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), ((lNW + lSW) - (lNE + lSE)));',
          '  float dirReduce = max((lNW + lNE + lSW + lSE) * 0.03125, 0.0078125);',
          '  float rcpMin = 1.0 / (min(abs(dir.x), abs(dir.y)) + dirReduce);',
          '  dir = clamp(dir * rcpMin, vec2(-8.0), vec2(8.0)) * inv;',
          '  vec3 rgbA = 0.5 * (texture2D(tDiffuse, vUv + dir * (1.0/3.0 - 0.5)).rgb',
          '                   + texture2D(tDiffuse, vUv + dir * (2.0/3.0 - 0.5)).rgb);',
          '  vec3 rgbB = rgbA * 0.5 + 0.25 * (texture2D(tDiffuse, vUv - dir * 0.5).rgb',
          '                                 + texture2D(tDiffuse, vUv + dir * 0.5).rgb);',
          '  float lB = luma(rgbB);',
          '  vec3 col = (lB < lMin || lB > lMax) ? rgbA : rgbB;',
          '  if (bloomIntensity > 0.001) col += texture2D(tBloom, vUv).rgb * bloomIntensity;',
          '  // ---- v2.0 电影级：SSAO 环境光遮蔽（接触阴影，让角落和缝隙沉下去）----',
          '  if (aoIntensity > 0.001) {',
          '    float aoS = texture2D(tAO, vUv).r;',
          '    col *= mix(1.0, aoS, aoIntensity);',
          '  }',
          '  // ---- v2.0 电影级：SSR 屏幕空间反射（类光追：地面反射环境）----',
          '  if (ssrEnabled > 0.001) col += texture2D(tSSR, vUv).rgb * ssrEnabled;',
          '  // ---- 电影级色彩分级 ----',
          '  col *= 1.16;',
          '  col += vec3(0.012, 0.016, 0.022);',
          '  float grey = dot(col, vec3(0.2126, 0.7152, 0.0722));',
          '  col = mix(vec3(grey), col, 1.14);',
          '  // 青橙分离色调：暗部压青、亮部提暖，典型的电影调色',
          '  float luma2 = dot(col, vec3(0.2126, 0.7152, 0.0722));',
          '  vec3 tintS = vec3(0.90, 0.99, 1.10);',
          '  vec3 tintH = vec3(1.08, 1.01, 0.92);',
          '  col *= mix(tintS, tintH, smoothstep(0.12, 0.78, luma2));',
          '  // 轻微锐化（unsharp），让贴图细节更"实"',
          '  vec3 n1 = texture2D(tDiffuse, vUv + vec2(inv.x, 0.0)).rgb;',
          '  vec3 n2 = texture2D(tDiffuse, vUv - vec2(inv.x, 0.0)).rgb;',
          '  vec3 n3 = texture2D(tDiffuse, vUv + vec2(0.0, inv.y)).rgb;',
          '  vec3 n4 = texture2D(tDiffuse, vUv - vec2(0.0, inv.y)).rgb;',
          '  vec3 soft = (n1 + n2 + n3 + n4) * 0.25;',
          '  col += (col - soft) * 0.22;',
          '  float d = distance(vUv, vec2(0.5));',
          '  col *= 1.0 - smoothstep(0.52, 1.18, d) * vignette;',
          '  // 线性 → sRGB 编码（render target 里是线性值，不编码会整体变暗）',
          '  col = max(col, vec3(0.0));',
          '  vec3 lo = col * 12.92;',
          '  vec3 hi = 1.055 * pow(col, vec3(0.41666)) - 0.055;',
          '  col = mix(lo, hi, step(vec3(0.0031308), col));',
          '  gl_FragColor = vec4(col, 1.0);',
          '}'
        ].join('\n'),
        depthTest: false, depthWrite: false
      });

      v22LightApplyShader(compMat);
      var quadMesh = new THREE.Mesh(quadGeo, compMat);
      var quadScene = new THREE.Scene();
      quadScene.add(quadMesh);

      PP = {
        active: true,
        THREE: THREE,
        renderer: renderer,
        sceneRT: sceneRT,
        bloomA: bloomA,
        bloomB: bloomB,
        compMat: compMat,
        brightMat: brightMat,
        blurMat: blurMat,
        quadScene: quadScene,
        quadMesh: quadMesh,
        quadCam: quadCam,
        useBloom: useBloom,
        W: W, H: H, BW: BW, BH: BH,

        render: function (r, scene, camera) {
          // 1) 场景 → sceneRT
          r.setRenderTarget(sceneRT);
          r.clear();
          r.render(scene, camera);

          // v2.0 电影级：SSAO（读深度）+ SSR（读颜色+深度）
          if (window.__SSAO && window.__SSAO.enabled) {
            try { window.__SSAO.render(r, this, camera); } catch (e) { console.warn('SSAO render', e); window.__SSAO.enabled = false; }
          }
          if (window.__SSR && window.__SSR.enabled) {
            try { window.__SSR.render(camera); } catch (e) { console.warn('SSR render', e); window.__SSR.enabled = false; }
          }

          if (this.useBloom) {
            // 2) 亮度提取 → bloomA
            quadMesh.material = brightMat;
            brightMat.uniforms.tDiffuse.value = sceneRT.texture;
            r.setRenderTarget(bloomA);
            r.clear();
            r.render(quadScene, quadCam);

            // 3) 水平模糊 → bloomB
            quadMesh.material = blurMat;
            blurMat.uniforms.tDiffuse.value = bloomA.texture;
            blurMat.uniforms.direction.value.set(1 / BW, 0);
            r.setRenderTarget(bloomB);
            r.clear();
            r.render(quadScene, quadCam);

            // 4) 垂直模糊 → bloomA
            blurMat.uniforms.tDiffuse.value = bloomB.texture;
            blurMat.uniforms.direction.value.set(0, 1 / BH);
            r.setRenderTarget(bloomA);
            r.clear();
            r.render(quadScene, quadCam);

            compMat.uniforms.tBloom.value = bloomA.texture;
            compMat.uniforms.bloomIntensity.value = 0.22;
          } else {
            compMat.uniforms.tBloom.value = null;
            compMat.uniforms.bloomIntensity.value = 0;
          }

          // 5) 合成 → 屏幕
          quadMesh.material = compMat;
          compMat.uniforms.tDiffuse.value = sceneRT.texture;
          /* @V22-LIGHT 每帧地图曝光 × 用户亮度 */
          if (compMat.uniforms.uV22Exposure) compMat.uniforms.uV22Exposure.value = v22LightExposure();
          if (window.__SSAO) { try { window.__SSAO.bind(compMat); } catch (e) { } }
          r.setRenderTarget(null);
          r.render(quadScene, quadCam);
        },

        resize: function () {
          var s = renderer.getSize(new THREE.Vector2());
          var pr2 = renderer.getPixelRatio() || 1;
          var w = Math.max(2, Math.floor(s.x * pr2)), h = Math.max(2, Math.floor(s.y * pr2));
          if (w === this.W && h === this.H) return;
          this.W = w; this.H = h;
          sceneRT.setSize(w, h);
          compMat.uniforms.resolution.value.set(w, h);
          if (this.useBloom) {
            this.BW = Math.max(2, w >> 1);
            this.BH = Math.max(2, h >> 1);
            bloomA.setSize(this.BW, this.BH);
            bloomB.setSize(this.BW, this.BH);
          }
          try { if (window.__SSAO && window.__SSAO.resize) window.__SSAO.resize(w, h); } catch (e) { }
          try { if (window.__SSR && window.__SSR.resize) window.__SSR.resize(); } catch (e) { }
        },

        dispose: function () {
          this.active = false;
          try {
            sceneRT.dispose();
            if (bloomA) bloomA.dispose();
            if (bloomB) bloomB.dispose();
            compMat.dispose(); brightMat.dispose(); blurMat.dispose();
            quadGeo.dispose();
          } catch (e) { }
        }
      };

      window.__PP = PP;

      // v2.0：只有「电影级」档位（QUALITY >= 4）才启用 SSAO / SSR
      try {
        var __cine = (core.quality || 0) >= 4;
        if (__cine && window.__SSAO) {
          window.__SSAO.init(core, PP);
          if ('intensity' in window.__SSAO) window.__SSAO.intensity = 0.72;
        }
        if (__cine && window.__SSR) {
          window.__SSR.init(core, PP);
          // 0.85 默认太像镜面了，调到"雨后湿沥青"的程度
          if ('intensity' in window.__SSR) window.__SSR.intensity = 0.32;
        }
        /* @V2-SMAA */
        if (__cine && window.__SMAA && window.__SMAA.install) {
          try {
            window.__SMAA.install(PP);
            // SMAA-lite 的 shader 不含 AO/SSR 合成 —— 补回去
            var __fs = PP.compMat.fragmentShader;
            if (__fs.indexOf('tAO') < 0) {
              __fs = __fs.replace('uniform float vignette;',
                'uniform float vignette;\nuniform sampler2D tAO;\nuniform float aoIntensity;\nuniform sampler2D tSSR;\nuniform float ssrEnabled;');
              __fs = __fs.replace(
                'if (bloomIntensity > 0.001) col += texture2D(tBloom, vUv).rgb * bloomIntensity;',
                'if (bloomIntensity > 0.001) col += texture2D(tBloom, vUv).rgb * bloomIntensity;\n' +
                '  if (aoIntensity > 0.001) { float aoS = texture2D(tAO, vUv).r; col *= mix(1.0, aoS, aoIntensity); }\n' +
                '  if (ssrEnabled > 0.001) col += texture2D(tSSR, vUv).rgb * ssrEnabled;');
              PP.compMat.fragmentShader = __fs;
              PP.compMat.needsUpdate = true;
            }
            console.log(LOG, '电影级抗锯齿：FXAA 质量增强版（形态学 AA，最多 16 采样）已启用');
          } catch (e) { console.warn(LOG, 'SMAA 安装失败（保持原 FXAA）', e); }
        }
        /* @V22-LIGHT SMAA 的 shader 会覆写 compMat，安装完成后重新接回 ACES 曝光 */
        v22LightApplyShader(PP.compMat);
        if (__cine) console.log(LOG, '电影级后处理：SSAO + SSR 已挂载');
      } catch (e) { console.warn(LOG, 'v2 模块初始化失败', e); }

      window.addEventListener('resize', function () { try { PP.resize(); } catch (e) { } });
      console.log(LOG, '后处理已启用：FXAA' + (useBloom ? ' + Bloom + 暗角' : ' + 暗角') + ((core.quality || 0) >= 4 ? ' + SSAO + SSR（电影级）' : '') + ' @ ' + W + 'x' + H);
      return true;
    } catch (e) {
      console.error(LOG, 'initPostProcessing failed', e);
      return false;
    }
  }

  // 等游戏把 renderer 建好再挂后处理
  var ppTries = 0;
  var ppTimer = setInterval(function () {
    ppTries++;
    if (window.__RENDER_CORE && window.__RENDER_CORE.renderer) {
      if (initPostProcessing()) { clearInterval(ppTimer); }
    }
    if (ppTries > 120) { clearInterval(ppTimer); }
  }, 250);

  /* ------------------------------------------------------------------ 启动 */

  // ---- 修复游戏本体 bug：扩展涂装颜色是数字，camoTex() 却按字符串处理 ----
  // 扩展模块（第 13 段脚本）用 GAME.registerCamo(id, name, 0xRRGGBB) 注册，
  // 但主引擎 camoTex()（约 4626 行）执行 base.replace('#','') 会抛
  // "base.replace is not a function"，直接导致进入比赛时崩溃退回大厅。
  // 这里把所有数字色统一规范成 '#rrggbb'，对整个涂装系统都安全。
  function normalizeCamoColors() {
    try {
      var C = window.GAME && window.GAME.CAMOS;
      if (!C || !C.length) return;
      var fixed = 0;
      for (var i = 0; i < C.length; i++) {
        var c = C[i];
        if (!c || typeof c[2] !== 'number') continue;
        c[2] = '#' + ('000000' + (c[2] & 0xffffff).toString(16)).slice(-6);
        fixed++;
      }
      if (fixed) console.log(LOG, '已修正 ' + fixed + ' 个扩展涂装的颜色格式（数字 → #rrggbb）');
    } catch (e) {
      console.warn(LOG, 'normalizeCamoColors failed', e);
    }
  }

  function boot() {
    if (booted) return;
    booted = true;

    var G = window.GAME;
    console.log(LOG, '扩展层启动，GAME v' + (G && G.VERSION));

    // 0. 先修游戏本体的涂装色 bug，否则一进比赛就崩
    normalizeCamoColors();

    // 1. 注入面板容器（懒加载，首次打开时创建）
    // 2. 大厅接线
    wireNav();
    wireTools();
    applyLobbyCosmetics();
    applyTouchSettings();
    applyFpsSetting();
    applyLightSettings();
    refreshWallet();

    // 3. 赛后奖励挂钩
    if (G && typeof G.on === 'function') {
      G.on('matchEnd', grantMatchRewards);
    } else {
      console.warn(LOG, 'GAME.on 不可用，赛后奖励未启用');
    }

    // 4. 大厅每次显示时同步一次（游戏可能重写 DOM）
    setInterval(function () {
      try {
        var lobby = $('lobby');
        if (lobby && !lobby.classList.contains('hidden')) {
          wireNav();
          wireTools();
          syncLobbyWallet();
        }
      } catch (e) { }
    }, 1500);

    // 5. 键盘 ESC / 安卓返回键（合成的 Escape）关闭面板
    document.addEventListener('keydown', function (e) {
      if (e.code === 'Escape' && isOpen()) {
        closePanel();
        e.stopPropagation();
      }
    }, true);

    console.log(LOG, '就绪：商店/活动/排行/设置 已接入');

    /* @V22-MODE-FIX */
    // v2.2：扩展模式按钮（snd/ffa/gungame/hardpoint/killconfirmed）是后加的，
    // initLobby 的 _bound 只绑一次，导致点它们没有反应。用事件委托补上。
    try {
      var __modeBox = document.querySelector('.cod-modes');
      if (__modeBox && !__modeBox.dataset.v22ModeFix) {
        __modeBox.dataset.v22ModeFix = '1';
        __modeBox.addEventListener('click', function (e) {
          var b = e.target && e.target.closest ? e.target.closest('.mode-btn') : null;
          if (!b || !b.dataset.mode) return;
          try { if (window.GAME && window.GAME.setMode) window.GAME.setMode(b.dataset.mode); } catch (err) { }
          __modeBox.querySelectorAll('.mode-btn').forEach(function (x) { x.classList.toggle('active', x === b); });
        });
        console.log(LOG, 'v2.2 模式按钮委托已挂载（修复扩展模式点不动）');
      }
    } catch (e) { console.warn(LOG, 'v22 mode fix', e); }

    /* @V21-INIT */
    try {
      if (window.__V21_ACH && window.__V21_ACH.init) window.__V21_ACH.init();
      if (window.__V21_STATS && window.__V21_STATS.init) window.__V21_STATS.init();
      if (window.__V21_WEATHER && window.__V21_WEATHER.init) window.__V21_WEATHER.init();
      if (window.__V21_CONTROLS && window.__V21_CONTROLS.init) window.__V21_CONTROLS.init();
      if (window.__V21_BGM && window.__V21_BGM.init) window.__V21_BGM.init();
      if (window.__V21_EXTRA && window.__V21_EXTRA.init) window.__V21_EXTRA.init();
      console.log(LOG, 'v2.1 内容模块已初始化');
    } catch (e) { console.warn(LOG, 'v2.1 modules init', e); }

    // 调试入口：index.html?exp=shop|events|rank|settings 可直接打开对应面板
    try {
      var mm = /[?&]exp=([a-z]+)/.exec(location.search);
      if (mm && VIEWS[mm[1]]) {
        setTimeout(function () { openPanel(mm[1]); }, 1000);
      }
      // 调试入口：index.html?auto=1 自动开局（画质调试用）
      if (/[?&]auto=1/.test(location.search)) {
        setTimeout(function () {
          var b = $('deploy-btn');
          if (b) b.click();
        }, 1600);
      }
      /* @V21-DEBUG */
      var wxm = /[?&]wx=([a-z]+)/.exec(location.search);
      if (wxm) setTimeout(function () {
        try { if (window.__V21_WEATHER) window.__V21_WEATHER.setWeather(wxm[1]); } catch (e) { }
      }, 2200);
      var mm21 = /[?&]v21=([a-z]+)/.exec(location.search);
      if (mm21) setTimeout(function () {
        try {
          var k = mm21[1];
          if (k === 'ach' && window.__V21_ACH) window.__V21_ACH.openPanel();
          else if (k === 'stats' && window.__V21_STATS) window.__V21_STATS.openPanel();
          else if (k === 'signin' && window.__V21_EXTRA) window.__V21_EXTRA.openSignIn();
          else if (k === 'mastery' && window.__V21_EXTRA) window.__V21_EXTRA.openMastery();
          else if (k === 'weather' && window.__V21_WEATHER) window.__V21_WEATHER.openPanel();
          else if (k === 'tutorial' && window.__V21_CONTROLS) window.__V21_CONTROLS.startTutorial();
          else if (k === 'layout' && window.__V21_CONTROLS) window.__V21_CONTROLS.openLayoutEditor();
          else if (k === 'sensitivity' && window.__V21_CONTROLS) window.__V21_CONTROLS.openSensitivity();
        } catch (e) { console.warn('v21 debug', e); }
      }, 1500);
    } catch (e) { }
  }

  // GAME 可能还没就绪，轮询等待（最多 15 秒）
  var waited = 0;
  var timer = setInterval(function () {
    waited += 100;
    if (window.GAME && typeof window.GAME.on === 'function') {
      clearInterval(timer);
      try { boot(); } catch (e) { console.error(LOG, 'boot failed', e); }
    } else if (waited > 15000) {
      clearInterval(timer);
      console.warn(LOG, 'GAME 未就绪，扩展层放弃启动');
    }
  }, 100);

  // 暴露给外部调试
  window.__EXP = {
    open: openPanel,
    close: closePanel,
    meta: function () { return meta; },
    grant: grantMatchRewards,
    // v2.1: exposed for v2.1 modules
    saveMeta: saveMeta,
    refreshWallet: refreshWallet,
    toast: toast
  };
})();
