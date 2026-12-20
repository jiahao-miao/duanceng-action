#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""生成《断层行动》v2.0 版本进化报告（单文件 HTML，图片 base64 内嵌）。"""
import os
import base64

ROOT = r"D:\onedrive\Desktop\DuanCengAction"
IMGDIR = os.path.join(ROOT, "_dev", "compare-out-v2")
OUT = os.path.join(ROOT, "版本进化报告-v2.0.html")

IMGS = [
    ("01-v17-vs-v20.png", "v1.7 → v2.0：同场景同参数对比", "左：v1.7 极致档（地面平整、无反射）。右：v2.0 电影级（地面倒影 + 接触阴影 + 更细贴图）。"),
    ("02-v20-q3-vs-q4.png", "v2.0 内：极致档 vs 电影级", "同一份 v2.0：左边只到极致档（Q3），右边开电影级（Q4）。多出来的就是 SSAO + SSR + 增强 AA。"),
    ("03-设置五档.png", "设置面板：新增第 5 档「电影级」", "流畅 / 标准 / 高清 / 极致 / 电影级（真机截图）"),
    ("04-真机v2电影级.png", "真机 v2.0 电影级（MuMu 实测 34 FPS）", "2560×1440 真机截图，SSAO + SSR + 增强 AA 全开"),
    ("05-单文件v2.png", "单文件 HTML v2.0（双击即玩）", "38 张贴图（19 颜色 + 19 法线）全部 base64 内嵌"),
]


def b64(path):
    with open(path, "rb") as f:
        return base64.b64encode(f.read()).decode("ascii")


def main():
    cards = []
    for fn, title, desc in IMGS:
        p = os.path.join(IMGDIR, fn)
        if not os.path.isfile(p):
            print("  缺图", fn); continue
        cards.append(f"""
    <section class="card">
      <div class="card-head"><h3>{title}</h3><p>{desc}</p></div>
      <img src="data:image/png;base64,{b64(p)}" alt="{title}">
    </section>""")
        print(f"  嵌入 {fn}  {os.path.getsize(p)/1024:.0f} KB")

    html = f"""<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>断层行动 · 版本进化报告 v2.0</title>
<style>
  :root {{ --lime:#d6ff64; --orange:#f5a623; --bg:#0a0d12; --panel:#10151d; --line:rgba(255,255,255,.09); --text:#e8eef6; --muted:#8b96a6; }}
  * {{ box-sizing:border-box; }}
  body {{ margin:0; background:var(--bg); color:var(--text); font-family:"Microsoft YaHei","PingFang SC",system-ui,sans-serif; line-height:1.7; -webkit-font-smoothing:antialiased; }}
  .wrap {{ max-width:1240px; margin:0 auto; padding:0 22px 90px; }}
  header {{ padding:64px 0 42px; background:radial-gradient(120% 90% at 78% 6%, rgba(245,166,35,.16), transparent 58%),linear-gradient(180deg,#0f141c,#0a0d12); border-bottom:1px solid var(--line); }}
  .eyebrow {{ font-size:12px; letter-spacing:5px; color:var(--muted); text-transform:uppercase; }}
  h1 {{ font-size:44px; margin:12px 0 10px; letter-spacing:2px; }}
  h1 em {{ font-style:normal; color:var(--lime); }}
  .sub {{ color:var(--muted); font-size:15px; max-width:760px; }}
  .stats {{ display:grid; grid-template-columns:repeat(auto-fit,minmax(168px,1fr)); gap:14px; margin-top:34px; }}
  .stat {{ background:rgba(255,255,255,.04); border:1px solid var(--line); padding:16px 18px; }}
  .stat b {{ display:block; font-size:26px; color:var(--lime); font-variant-numeric:tabular-nums; }}
  .stat span {{ font-size:12px; color:var(--muted); letter-spacing:1px; }}
  h2 {{ font-size:25px; margin:62px 0 8px; letter-spacing:1px; padding-left:14px; border-left:4px solid var(--orange); }}
  h2 small {{ display:block; font-size:12px; color:var(--muted); letter-spacing:3px; font-weight:400; margin-top:4px; }}
  .lead {{ color:var(--muted); margin:0 0 22px; font-size:14px; }}
  .tl {{ position:relative; margin:26px 0 0; padding-left:28px; }}
  .tl::before {{ content:''; position:absolute; left:7px; top:6px; bottom:6px; width:2px; background:linear-gradient(180deg,var(--orange),var(--lime),transparent); }}
  .tl-item {{ position:relative; margin-bottom:28px; }}
  .tl-item::before {{ content:''; position:absolute; left:-27px; top:7px; width:12px; height:12px; border-radius:50%; background:var(--orange); box-shadow:0 0 0 3px rgba(245,166,35,.18); }}
  .tl-item.now::before {{ background:var(--lime); box-shadow:0 0 0 3px rgba(214,255,100,.22); }}
  .tl-item h3 {{ margin:0 0 4px; font-size:19px; }}
  .tl-item .ver {{ color:var(--lime); font-size:13px; letter-spacing:2px; }}
  .tl-item ul {{ margin:8px 0 0; padding-left:20px; color:#c6d0dd; font-size:14px; }}
  .tl-item li {{ margin:3px 0; }}
  .tl-item li::marker {{ color:var(--orange); }}
  table {{ width:100%; border-collapse:collapse; margin:16px 0 8px; font-size:14px; }}
  th,td {{ text-align:left; padding:11px 13px; border-bottom:1px solid var(--line); vertical-align:top; }}
  th {{ color:var(--muted); font-weight:500; font-size:12px; letter-spacing:2px; background:rgba(255,255,255,.03); }}
  td:first-child {{ color:#fff; white-space:nowrap; }}
  .tag {{ display:inline-block; padding:1px 8px; font-size:11px; border-radius:2px; background:rgba(214,255,100,.14); color:var(--lime); margin-right:4px; }}
  .tag.new {{ background:rgba(245,166,35,.18); color:#ffc46a; }}
  .card {{ background:var(--panel); border:1px solid var(--line); margin:22px 0; overflow:hidden; }}
  .card-head {{ padding:16px 20px 12px; border-bottom:1px solid var(--line); }}
  .card-head h3 {{ margin:0; font-size:17px; letter-spacing:1px; }}
  .card-head p {{ margin:4px 0 0; color:var(--muted); font-size:13px; }}
  .card img {{ display:block; width:100%; height:auto; }}
  .perf td:nth-child(2) {{ color:var(--lime); font-variant-numeric:tabular-nums; font-weight:700; }}
  .note {{ background:rgba(245,166,35,.07); border-left:3px solid var(--orange); padding:13px 17px; color:#cfd8e4; font-size:13.5px; margin:18px 0; }}
  footer {{ margin-top:66px; padding-top:22px; border-top:1px solid var(--line); color:var(--muted); font-size:12px; text-align:center; line-height:1.9; }}
</style>
</head>
<body>

<header>
  <div class="wrap">
    <div class="eyebrow">CHANGELOG · 断层行动 × 金色时刻</div>
    <h1>版本进化报告 <em>v2.0</em></h1>
    <p class="sub">
      v2.0 是「画质 2.0」：法线贴图、1024 贴图、PBR 统一、SSAO、电影级抗锯齿、屏幕空间反射（类光追）全上。
      还多了一个新档位「电影级」——所有新效果都只在这一档才开，低端机随时能切回去。
    </p>
    <div class="stats">
      <div class="stat"><b>3.49 → 8.68</b><span>APK 体积 MB</span></div>
      <div class="stat"><b>512 → 1024</b><span>贴图分辨率</span></div>
      <div class="stat"><b>0 → 19</b><span>法线贴图</span></div>
      <div class="stat"><b>4 → 5</b><span>画质档位</span></div>
      <div class="stat"><b>12</b><span>Lambert → PBR</span></div>
    </div>
  </div>
</header>

<div class="wrap">

  <h2>版本时间线<small>TIMELINE</small></h2>
  <div class="tl">
    <div class="tl-item">
      <div class="ver">v1.0</div>
      <h3>能跑起来</h3>
      <ul>
        <li>单文件网页游戏装进 Android WebView，横屏全屏、触控自动启用</li>
        <li>虚拟 HTTPS 源加载 assets（绕开 file:// 下 localStorage 被禁）</li>
        <li><span class="tag">修 BUG</span>启动即崩：getInsetsController() 在 DecorView 创建前调用</li>
        <li><span class="tag">修 BUG</span>WebGL 渲染进程回收时 App 跟着挂 → 自动重建 WebView</li>
      </ul>
    </div>
    <div class="tl-item">
      <div class="ver">v1.5</div>
      <h3>有内容了</h3>
      <ul>
        <li>大厅 4 个死按钮接通：商店 / 活动 / 排行 / 设置；钱包变成真的</li>
        <li>画质四档；手写后处理（FXAA + Bloom + 暗角 + 青橙调色）</li>
        <li>19 张 CC0 真实贴图（512）；IBL 环境反射；Android 10 适配</li>
        <li><span class="tag">修 BUG</span>买涂装后进不了比赛；<span class="tag">修 BUG</span>全息网格过亮</li>
      </ul>
    </div>
    <div class="tl-item">
      <div class="ver">v1.7</div>
      <h3>精致化</h3>
      <ul>
        <li>人物模型重写（CapsuleGeometry 胶囊体 + 战术装备）<b>40 → 70 部件</b></li>
        <li>人物动画（重心起伏 + 侧倾）；第一人称武器重做（八棱柱 + 瞄具镜片红点）</li>
        <li>建筑精细化（基座 / 通风机组 / 女儿墙 / 第二层体量 / 门廊）</li>
        <li>天空提亮 + 光影增强；<span class="tag">修 BUG</span>开镜糊屏；<span class="tag">修 BUG</span>HUD 文字看不见</li>
        <li>阴影优化（±95 → ±68，标准档 ~28 → ~33 FPS）；面板导航统一到左侧</li>
      </ul>
    </div>
    <div class="tl-item now">
      <div class="ver">v2.0 · 当前</div>
      <h3>画质 2.0 · 电影级</h3>
      <ul>
        <li><b>A 法线贴图</b>：19 张真 normal map（同纹理 Poly Haven 源）+ 灰度 bump 保留给低档</li>
        <li><b>B 贴图 1024</b>：颜色贴图 512 → 1024（原始分辨率，没再被压）</li>
        <li><b>C PBR 统一</b>：12 处 MeshLambertMaterial → MeshStandardMaterial（吃 IBL 反射）</li>
        <li><b>D SSAO</b>：半分辨率 12 采样半球 + 3×3 深度感知双边模糊 → 接触阴影</li>
        <li><b>E 抗锯齿增强</b>：简化 FXAA → FXAA Quality Enhanced（形态学 AA，PSNR 27.89 → 30.20 dB）</li>
        <li><b>F SSR 屏幕空间反射</b>：「类光追」—— 地面反射环境（24 步 ray march + 4 次二分）</li>
        <li><b>新档位「电影级」</b>：以上只在 Q4 开；pixelRatio 1.5（从 2.0 降），MuMu 实测 34 FPS</li>
        <li>版本号 v2.0；单文件 HTML 贴图内嵌修复（19 颜色 + 19 法线 = 38 张）</li>
      </ul>
    </div>
  </div>

  <h2>v2.0 六大升级（逐项对照）<small>WHAT CHANGED</small></h2>
  <table>
    <tr><th>升级</th><th>v1.7 之前</th><th>v2.0 现在</th><th>能看出的效果</th></tr>
    <tr><td>A 法线贴图</td><td>只有灰度 bumpMap —— 只有"高度"没有"方向"</td><td>19 张真实 normal map（Poly Haven 同纹理 _nor_gl_1k）</td><td>凹凸按光照方向正确亮暗；墙/地/金属手感</td></tr>
    <tr><td>B 贴图 1024</td><td>512×512 压缩版</td><td>1024×1024 原生分辨率（q80）</td><td>近景更清晰；地面颗粒感明显</td></tr>
    <tr><td>C PBR 统一</td><td>12 处 MeshLambertMaterial 不吃 IBL（发冷发平）</td><td>全部 MeshStandardMaterial（roughness/metalness 分材质）</td><td>连杀装置（哨戒机枪/空投箱/直升机）、近战武器也有环境反射</td></tr>
    <tr><td>D SSAO</td><td>无（物体"浮"在场景上）</td><td>半分辨率 12 采样半球 + IGN 旋转 + 3×3 双边模糊；12 个采样上限 16；深度重建法线</td><td>物体接触处/墙角自然变暗 → 立体感</td></tr>
    <tr><td>E 高质量 AA</td><td>简化 FXAA 3.11（4 角 luma，无条件模糊）</td><td>FXAA Quality Enhanced：5-tap 十字 + 感知空间对比度 + 阈值早退 + 45° 对角裁决 + 边缘切线端点搜索</td><td>边缘更干净；平坦区不动（不糊贴图）。PSNR 27.89 → 30.20 dB</td></tr>
    <tr><td>F SSR（类光追）</td><td>无</td><td>半分辨率 SSR：世界法线重建 → 只反射朝上平面 → 24 步 ray march + 4 次二分细化 → 采样 sceneRT 颜色</td><td>地面反射人物/建筑/光条 → "光追感"（强度 0.32，湿沥青）</td></tr>
  </table>

  <h2>前后对照<small>BEFORE / AFTER</small></h2>
  {''.join(cards)}

  <h2>性能实测<small>PERFORMANCE</small></h2>
  <p class="lead">MuMu 模拟器（Android 12，软件渲染）实测，2560×1440 窗口。</p>
  <table class="perf">
    <tr><th>配置</th><th>FPS</th><th>说明</th></tr>
    <tr><td>电影级 Q4（pixelRatio 1.5，SSAO+SSR+SMAA+Bloom）</td><td>34</td><td>最终版本；半分辨率 SSAO/SSR 生效</td></tr>
    <tr><td>电影级 Q4 首次（pixelRatio 2.0）</td><td>6</td><td>太高了 → 把电影级 pixelRatio 降到 1.5 才救回来</td></tr>
    <tr><td>v1.7 极致 Q3</td><td>25</td><td>对照（v1.7 数据）</td></tr>
    <tr><td>v1.7 标准 Q1</td><td>33</td><td>对照（v1.7 数据）</td></tr>
  </table>
  <div class="note">
    <b>关键取舍：</b>电影级很吃性能。第一次跑 pixelRatio 2.0 时只有 6 FPS → 降到 1.5 后回到 34 FPS。<br>
    在 MuMu 上 34 FPS 能玩；真机（Mali-G57 GPU）应该更好。<br>
    ⚠️ 这是软件渲染模拟器的数据，<b>不代表你手机的真实帧率</b>——装上后进「设置 → 显示帧率」自己看。
    如果电影级卡：切「极致」（没有 SSAO/SSR，但 1024 贴图 + 法线贴图 + PBR 还在）。
  </div>

  <h2>各档位都得到了什么<small>TIER FEATURE MATRIX</small></h2>
  <table>
    <tr><th>效果</th><th>流畅 Q0</th><th>标准 Q1</th><th>高清 Q2</th><th>极致 Q3</th><th>电影级 Q4</th></tr>
    <tr><td>1024 贴图</td><td>—</td><td>✓</td><td>✓</td><td>✓</td><td>✓</td></tr>
    <tr><td>法线贴图</td><td>—</td><td>—</td><td>✓</td><td>✓</td><td>✓</td></tr>
    <tr><td>PBR 环境反射</td><td>✓</td><td>✓</td><td>✓</td><td>✓</td><td>✓</td></tr>
    <tr><td>后处理（FXAA+暗角）</td><td>—</td><td>—</td><td>—</td><td>✓</td><td>✓ 增强 AA</td></tr>
    <tr><td>Bloom</td><td>—</td><td>—</td><td>—</td><td>✓</td><td>✓</td></tr>
    <tr><td>SSAO</td><td>—</td><td>—</td><td>—</td><td>—</td><td>✓</td></tr>
    <tr><td>SSR 反射</td><td>—</td><td>—</td><td>—</td><td>—</td><td>✓</td></tr>
    <tr><td>像素倍率</td><td>1.0</td><td>≤1.25</td><td>≤1.5</td><td>≤2.0</td><td>≤1.5</td></tr>
  </table>

  <h2>怎么用<small>HOW TO USE</small></h2>
  <table>
    <tr><th>你要的</th><th>装哪个</th></tr>
    <tr><td>vivo Y52s / 安卓 10 等中端机</td><td>断层行动-对安卓10适配-v2.0.apk（默认标准档，稳帧优先）</td></tr>
    <tr><td>安卓 13 及以上</td><td>断层行动-对安卓13适配-v2.0.apk（默认高清档）</td></tr>
    <tr><td>电脑上玩 / 发给朋友</td><td>断层行动html v2.0.html（单文件 10.19 MB，贴图全内嵌）</td></tr>
  </table>
  <div class="note">
    <b>想看最好的画面：</b>装好 → 设置 → 画质档位 → 「电影级」。<br>
    如果卡：切回「极致」（还在 v2.0 的新贴图和法线贴图，只是没有 SSAO/SSR）。<br>
    两个 APK 可同时装（包名不同）；旧版覆盖安装保留存档。
  </div>

  <footer>
    断层行动 × 金色时刻 · 安卓移植 v2.0<br>
    游戏本体原始哈希 257611789F32E10E…（一个字节没改，所有改动都在外层注入）
  </footer>
</div>
</body>
</html>
"""

    with open(OUT, "w", encoding="utf-8", newline="") as f:
        f.write(html)
    print(f"输出: {OUT}")
    print(f"大小: {os.path.getsize(OUT)/1024/1024:.2f} MB")


if __name__ == "__main__":
    main()
