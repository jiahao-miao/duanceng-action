#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""v2.1 集成：把 6 个新模块接进 expansion.js。

1. renderSettings：在「数据」之前插入「内容」区块（成就/战绩/签到/精通/天气）
2. root.innerHTML = html 之后：给 [data-v21] 按钮接事件
3. boot()：初始化 6 个模块
4. 调试入口：?v21=ach|stats|signin|mastery|weather|tutorial|layout|sensitivity
"""
import os
import shutil
import datetime

ROOT = r"D:\onedrive\Desktop\DuanCengAction"
JS = os.path.join(ROOT, "_dev", "expansion.js")
BAK = os.path.join(ROOT, "_dev", "backup")
MARK = "/* @V21-CONTENT */"

P = []

P.append(("设置面板内容区块",
    """    html += '<div class="exp-section-title">数据 <em>DATA</em></div>';""",
    """    /* @V21-CONTENT */
    html += '<div class="exp-section-title">内容 <em>V2.1 CONTENT · 新玩法</em></div>';
    html += setRow('成就', '达成条件解锁成就，领 CP 奖励', '<button class="exp-btn" data-v21="ach">成就墙</button>');
    html += setRow('生涯战绩', '总击杀 / K-D / 胜率 / 爆头率 / 命中率 / 武器排行', '<button class="exp-btn" data-v21="stats">查看</button>');
    html += setRow('每日签到', '7 天连续签到奖励（每天可领一次）', '<button class="exp-btn" data-v21="signin">签到</button>');
    html += setRow('武器精通', '每把武器攒经验升级', '<button class="exp-btn" data-v21="mastery">查看</button>');
    html += setRow('天气', '晴 / 雨 / 雪 / 雾 —— 雨天带闪电 + 湿地面反射', '<button class="exp-btn" data-v21="weather">切换天气</button>');

    html += '<div class="exp-section-title">数据 <em>DATA</em></div>';"""))

P.append(("内容按钮接线",
    """    root.innerHTML = html;

    // 画质档位切换（写 localStorage 后重载，QUALITY 在启动时求值）""",
    """    root.innerHTML = html;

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

    // 画质档位切换（写 localStorage 后重载，QUALITY 在启动时求值）"""))

P.append(("boot 初始化 v2.1 模块",
    """    console.log(LOG, '就绪：商店/活动/排行/设置 已接入');""",
    """    console.log(LOG, '就绪：商店/活动/排行/设置 已接入');

    /* @V21-INIT */
    try {
      if (window.__V21_ACH && window.__V21_ACH.init) window.__V21_ACH.init();
      if (window.__V21_STATS && window.__V21_STATS.init) window.__V21_STATS.init();
      if (window.__V21_WEATHER && window.__V21_WEATHER.init) window.__V21_WEATHER.init();
      if (window.__V21_CONTROLS && window.__V21_CONTROLS.init) window.__V21_CONTROLS.init();
      if (window.__V21_BGM && window.__V21_BGM.init) window.__V21_BGM.init();
      if (window.__V21_EXTRA && window.__V21_EXTRA.init) window.__V21_EXTRA.init();
      console.log(LOG, 'v2.1 内容模块已初始化');
    } catch (e) { console.warn(LOG, 'v2.1 modules init', e); }"""))

P.append(("调试入口 ?v21=",
    """      // 调试入口：index.html?auto=1 自动开局（画质调试用）
      if (/[?&]auto=1/.test(location.search)) {
        setTimeout(function () {
          var b = $('deploy-btn');
          if (b) b.click();
        }, 1600);
      }""",
    """      // 调试入口：index.html?auto=1 自动开局（画质调试用）
      if (/[?&]auto=1/.test(location.search)) {
        setTimeout(function () {
          var b = $('deploy-btn');
          if (b) b.click();
        }, 1600);
      }
      /* @V21-DEBUG */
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
      }, 1500);"""))


def main() -> None:
    with open(JS, "r", encoding="utf-8") as f:
        doc = f.read()

    if MARK in doc:
        print("已集成过 v2.1，跳过"); return

    shutil.copy2(JS, os.path.join(BAK, "pre-v21integrate-" + datetime.datetime.now().strftime("%Y%m%d-%H%M%S") + ".js"))

    ok = 0
    for desc, old, new in P:
        if old in doc:
            doc = doc.replace(old, new, 1); ok += 1
            print(f"  [OK] {desc}")
        else:
            print(f"  [跳过] 未匹配: {desc}")

    with open(JS, "w", encoding="utf-8", newline="") as f:
        f.write(doc)
    print(f"\n替换 {ok}/{len(P)}，{os.path.getsize(JS):,} 字节")


if __name__ == "__main__":
    main()
