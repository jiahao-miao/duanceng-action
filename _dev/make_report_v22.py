#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""生成《断层行动》v2.2 版本进化报告（单文件 HTML，图片 base64 内嵌）。"""
import os, base64
from PIL import Image, ImageDraw, ImageFont

ROOT = r"D:\onedrive\Desktop\DuanCengAction"
DEV = os.path.join(ROOT, "_dev", "v22-shots")
AP = r"D:\AndroidProjects\_v22-shots"
OUT = os.path.join(ROOT, "版本进化报告-v2.2.html")

# ---- 1) 做一张"亮度前后"并排图 ----
try:
    before = Image.open(os.path.join(DEV, "clean-before-q4-harbor.png")).convert("RGB")
    after = Image.open(os.path.join(DEV, "clean-after-q4-harbor.png")).convert("RGB")
    w = 860
    bh = int(before.height * w / before.width)
    ah = int(after.height * w / after.width)
    W = w * 2 + 54
    H = 76 + max(bh, ah) + 20
    canvas = Image.new("RGB", (W, H), (10, 13, 18))
    d = ImageDraw.Draw(canvas)
    try:
        F = ImageFont.truetype("C:/Windows/Fonts/msyhbd.ttc", 26)
    except Exception:
        F = ImageFont.load_default()
    d.text((18, 18), "v2.1  q4（改前）", font=F, fill=(150, 160, 172))
    d.text((w + 36, 18), "v2.2  q4（改后）", font=F, fill=(214, 255, 100))
    canvas.paste(before.resize((w, bh), Image.LANCZOS), (18, 62))
    canvas.paste(after.resize((w, ah), Image.LANCZOS), (w + 36, 62))
    cmp = os.path.join(DEV, "v22-brightness-compare.png")
    canvas.save(cmp)
    print("compare shot:", cmp)
except Exception as e:
    print("compare shot failed", e)

IMGS = [
    (os.path.join(DEV, "v22-brightness-compare.png"), "亮度对比：v2.1 → v2.2（同一个 q4  harbor 场景）",
     "左：v2.1 天空灰蓝、地面偏暗。右：v2.2 天空通透浅蓝，整体更亮。"),
    (os.path.join(AP, "apk-v22-lobby.png"), "v2.2 大厅（真机 · 通用包）",
     "顶部新增「模式简报」+ 怎么玩；9 个模式全部可滚动；底部新增「转盘」入口"),
    (os.path.join(AP, "apk-v22-mode-snd.png"), "修复：点不动的模式现在能选了（真机）",
     "点「搜索与摧毁」→ 高亮选中 + 模式简报切到它的说明。之前扩展的 5 个模式都没绑事件"),
    (os.path.join(AP, "apk-v22-match-snd.png"), "真机：搜索与摧毁 成功开局",
     "HUD 显示「搜索与摧毁 0:0 / 回合 1/7 / 准备阶段 / 目标点 B」"),
    (os.path.join(DEV, "v22-wheel-ready-1600.png"), "每日幸运转盘（新增玩法）",
     "每天 1 次免费抽奖，10 档奖池（20~200 CP / 50~200 金币），带转动动画"),
    (os.path.join(DEV, "v22-guide-ffa-1600.png"), "「怎么玩」模式指南",
     "9 个模式各自的目标 + 规则说明"),
    (os.path.join(DEV, "v22-settings-1600.png"), "设置：画面亮度滑块（新增）",
     "80% ~ 140%，默认 100%，可即时调整曝光"),
]


def b64(p):
    with open(p, "rb") as f:
        return base64.b64encode(f.read()).decode("ascii")


def main():
    cards = []
    for p, title, desc in IMGS:
        if not os.path.isfile(p):
            print("  缺图", p); continue
        cards.append(f"""
    <section class="card">
      <div class="card-head"><h3>{title}</h3><p>{desc}</p></div>
      <img src="data:image/png;base64,{b64(p)}" alt="{title}">
    </section>""")
        print("  嵌入", os.path.basename(p), f"{os.path.getsize(p)/1024:.0f} KB")

    html = f"""<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>断层行动 · 版本进化报告 v2.2</title>
<style>
:root{{--lime:#d6ff64;--orange:#f5a623;--bg:#0a0d12;--panel:#10151d;--line:rgba(255,255,255,.09);--text:#e8eef6;--muted:#8b96a6;}}
*{{box-sizing:border-box;}}
body{{margin:0;background:var(--bg);color:var(--text);font-family:"Microsoft YaHei","PingFang SC",system-ui,sans-serif;line-height:1.7;-webkit-font-smoothing:antialiased;}}
.wrap{{max-width:1240px;margin:0 auto;padding:0 22px 90px;}}
header{{padding:64px 0 42px;background:radial-gradient(120% 90% at 78% 6%,rgba(245,166,35,.16),transparent 58%),linear-gradient(180deg,#0f141c,#0a0d12);border-bottom:1px solid var(--line);}}
.eyebrow{{font-size:12px;letter-spacing:5px;color:var(--muted);text-transform:uppercase;}}
h1{{font-size:44px;margin:12px 0 10px;letter-spacing:2px;}}
h1 em{{font-style:normal;color:var(--lime);}}
.sub{{color:var(--muted);font-size:15px;max-width:780px;}}
.stats{{display:grid;grid-template-columns:repeat(auto-fit,minmax(168px,1fr));gap:14px;margin-top:34px;}}
.stat{{background:rgba(255,255,255,.04);border:1px solid var(--line);padding:16px 18px;}}
.stat b{{display:block;font-size:26px;color:var(--lime);font-variant-numeric:tabular-nums;}}
.stat span{{font-size:12px;color:var(--muted);letter-spacing:1px;}}
h2{{font-size:25px;margin:62px 0 8px;letter-spacing:1px;padding-left:14px;border-left:4px solid var(--orange);}}
h2 small{{display:block;font-size:12px;color:var(--muted);letter-spacing:3px;font-weight:400;margin-top:4px;}}
table{{width:100%;border-collapse:collapse;margin:16px 0 8px;font-size:14px;}}
th,td{{text-align:left;padding:11px 13px;border-bottom:1px solid var(--line);vertical-align:top;}}
th{{color:var(--muted);font-weight:500;font-size:12px;letter-spacing:2px;background:rgba(255,255,255,.03);}}
td:first-child{{color:#fff;white-space:nowrap;}}
.card{{background:var(--panel);border:1px solid var(--line);margin:22px 0;overflow:hidden;}}
.card-head{{padding:16px 20px 12px;border-bottom:1px solid var(--line);}}
.card-head h3{{margin:0;font-size:17px;letter-spacing:1px;}}
.card-head p{{margin:4px 0 0;color:var(--muted);font-size:13px;}}
.card img{{display:block;width:100%;height:auto;}}
.note{{background:rgba(245,166,35,.07);border-left:3px solid var(--orange);padding:13px 17px;color:#cfd8e4;font-size:13.5px;margin:18px 0;}}
footer{{margin-top:66px;padding-top:22px;border-top:1px solid var(--line);color:var(--muted);font-size:12px;text-align:center;line-height:1.9;}}
</style></head><body>
<header><div class="wrap">
<div class="eyebrow">CHANGELOG · 断层行动 × 金色时刻</div>
<h1>版本进化报告 <em>v2.2</em></h1>
<p class="sub">v2.2 是「修复 + 提亮 + 性能 + 合成一个通用包」。修了扩展模式点不动的 bug，画面不再像阴天，卡顿用自适应分辨率兜底，
从此只有一个 APK 通吃 Android 10–14+。</p>
<div class="stats">
<div class="stat"><b>9 / 9</b><span>模式可点可玩</span></div>
<div class="stat"><b>1</b><span>通用 APK（不再分 a10/a13）</span></div>
<div class="stat"><b>自适应</b><span>分辨率（FPS 低自动降）</span></div>
<div class="stat"><b>80–140%</b><span>画面亮度滑块</span></div>
<div class="stat"><b>9.2</b><span>APK MB · v2.2</span></div>
</div></div></header>
<div class="wrap">

<h2>v2.2 改了什么<small>WHAT CHANGED</small></h2>
<table>
<tr><th>项</th><th>改前</th><th>改后</th></tr>
<tr><td>模式点不动</td><td>扩展的 5 个模式（搜索与摧毁/自由混战/枪战升级/硬点/击杀确认）点了没反应 —— initLobby 的 _bound 只绑一次，后加的按钮没监听</td><td>.cod-modes 事件委托 + GAME.setMode() —— 9/9 模式点击 active 均生效（Chrome 测试 + 真机「搜索与摧毁」开局成功）</td></tr>
<tr><td>晴天像阴天</td><td>Q2–Q4 后处理管线里 tone mapping 没接回（渲染到 sceneRT 时曝光对电影级无效）；天空灰蓝、整体偏暗</td><td>compMat / SMAA 合成 shader 显式接回 ACES + 地图曝光；天空改亮蓝；雾/日光/半球光调亮；新增「画面亮度」滑块 80–140%</td></tr>
<tr><td>帧率低 / 卡顿</td><td>固定 pixelRatio，Q4 1.5 / Q3 2.0；SSR 0.5 分辨率 / 24 步；SSAO 12 采样；Q4 阴影 2048</td><td>①自适应分辨率（FPS<27 连续 2 窗 → 降档 1→0.9→…→0.5，>50 连续 8 窗 → 回升）②SSR 0.4 / 16 步 / fade 10 ③SSAO 8 采样 ④Q4 阴影 1536 ⑤pixelRatio 上限 Q4 1.25 / Q3 1.5 / Q2 1.25 / Q1 1.0</td></tr>
<tr><td>玩法/UI</td><td>选模式没有任何说明；没有每日抽奖</td><td>模式简报 + 怎么玩（9 模式说明）、每日幸运转盘（10 档奖池）、大厅模式列表可滚动、钱包数字滚动动画 + hover 光晕</td></tr>
<tr><td>版本分裂</td><td>a10 / a13 两个 APK（对安卓10适配 / 对安卓13适配）</td><td><b>合并成一个通用包</b>：包名 com.goldenhour.duanceng · versionCode 22 · 应用名「断层行动 v2.2」· 不再传 q，画质按设备自动选（用户设置仍优先）</td></tr>
<tr><td>模式规则 bug</td><td>killconfirmed：team1 bot 去捡自己队的红牌 → 白跑+denied；ffa 最后一击杀结算比分差 1</td><td>team1 bot 只捡 team0 蓝牌；ffa checkEnd 前同步最终比分</td></tr>
</table>

<h2>截图<small>SCREENSHOTS</small></h2>
{''.join(cards)}

<h2>验证<small>VERIFICATION</small></h2>
<table>
<tr><th>验证</th><th>结果</th></tr>
<tr><td>模式可点</td><td>iframe 测试页：9 个 .mode-btn 点击后 active 全 true（改前后 5 个 false）；Chrome + CDP 每个模式都进 PLAYING，mode-label/HUD 正确、无 console.error</td></tr>
<tr><td>真机（MuMu · 通用包）</td><td>v2.2 启动成功；日志：[V22-PERF] 自适应分辨率已就绪（base 1.25）、[V22-POLISH] v2.2.0 ready、v2.2 模式按钮委托已挂载；点「搜索与摧毁」选中 → 开始 → HUD「搜索与摧毁 / 回合 1/7 / 准备阶段 / 目标点 B」</td></tr>
<tr><td>亮度</td><td>Chrome 同场景 q4 改前/改后对比（见上图）；真机画面已明显更亮更通透</td></tr>
<tr><td>自适应分辨率</td><td>真机日志可见逐级下调：1.25 → 1.13 → 1.00 → 0.88 → 0.75 → 0.63（scale 0.5），因为 MuMu 很慢时会自动降</td></tr>
<tr><td>APK</td><td>aapt2：package com.goldenhour.duanceng versionCode 22 versionName 2.2；label「断层行动 v2.2」；apksigner verify 通过</td></tr>
<tr><td>单文件 HTML</td><td>断层行动html v2.2.html 10.71 MB（38 张贴图内嵌，含 v2.2 全部补丁）</td></tr>
</table>
<div class="note"><b>说明：</b>v2.2 测试时宿主机内存依旧吃紧，MuMu 上自适应分辨率一路降到 0.5 倍；这是模块按「FPS 低就降分辨率」的正常行为。
在正常手机上如果帧率够，倍率会保持在接近原始倍率并逐步回升。<br>
旧的 a10/a13 分版 APK 已移到 _dev\\old\\split-versions-v2.0-v2.1\\。</div>

<h2>怎么用<small>HOW TO USE</small></h2>
<table>
<tr><th>你要的</th><th>文件</th></tr>
<tr><td>手机安装（Android 10–14+ 通用）</td><td>断层行动-通用版-v2.2.apk</td></tr>
<tr><td>电脑 / 发朋友</td><td>断层行动html v2.2.html</td></tr>
<tr><td>想要最好的画面</td><td>设置 → 画质档位 → 电影级（然后可以调「画面亮度」滑块）</td></tr>
</table>
<footer>断层行动 × 金色时刻 · v2.2 · 通用适配<br>游戏本体原始哈希 257611789F32E10E…（一个字节没改，所有改动都在外层注入）</footer>
</div></body></html>"""

    with open(OUT, "w", encoding="utf-8", newline="") as f:
        f.write(html)
    print("输出:", OUT, f"{os.path.getsize(OUT)/1024/1024:.2f} MB")


if __name__ == "__main__":
    main()
