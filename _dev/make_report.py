#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""生成《断层行动》版本进化报告 HTML（图片 base64 内嵌，单文件可分享）。"""
import os
import base64

ROOT = r"D:\onedrive\Desktop\DuanCengAction"
IMGDIR = os.path.join(ROOT, "_dev", "compare-out")
OUT = os.path.join(ROOT, "版本进化报告.html")

IMGS = [
    ("01-比赛画面.png", "比赛画面", "同一个战场，地面、光影、人物、武器全部换掉"),
    ("02-人物模型.png", "人物模型", "从「几个方块」到带护甲、头盔、背包的分层特战兵"),
    ("03-武器模型.png", "第一人称武器", "机匣、护木、握把改用八棱柱，瞄具加了镜框和发光镜片"),
    ("04-画质档位.png", "画质四档", "同一场景在「流畅」和「极致」下的差别"),
    ("05-大厅.png", "大厅", "左侧导航从 4 个死按钮变成真正可用的系统"),
]


def b64(path: str) -> str:
    with open(path, "rb") as f:
        return base64.b64encode(f.read()).decode("ascii")


def main() -> None:
    cards = []
    for fn, title, desc in IMGS:
        p = os.path.join(IMGDIR, fn)
        if not os.path.isfile(p):
            print(f"  [跳过] 缺图 {fn}")
            continue
        cards.append(f"""
    <section class="card">
      <div class="card-head">
        <h3>{title}</h3>
        <p>{desc}</p>
      </div>
      <img src="data:image/png;base64,{b64(p)}" alt="{title}">
    </section>""")
        print(f"  嵌入 {fn}  {os.path.getsize(p)/1024:.0f} KB")

    html = f"""<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>断层行动 · 版本进化报告 v1.7</title>
<style>
  :root {{
    --lime: #d6ff64; --orange: #f5a623; --bg: #0a0d12;
    --panel: #10151d; --line: rgba(255,255,255,.09);
    --text: #e8eef6; --muted: #8b96a6;
  }}
  * {{ box-sizing: border-box; }}
  body {{
    margin: 0; background: var(--bg); color: var(--text);
    font-family: "Microsoft YaHei", "PingFang SC", system-ui, sans-serif;
    line-height: 1.7; -webkit-font-smoothing: antialiased;
  }}
  .wrap {{ max-width: 1240px; margin: 0 auto; padding: 0 22px 90px; }}

  /* ---- 头部 ---- */
  header {{
    padding: 64px 0 42px;
    background:
      radial-gradient(120% 90% at 78% 6%, rgba(245,166,35,.14), transparent 58%),
      linear-gradient(180deg, #0f141c, #0a0d12);
    border-bottom: 1px solid var(--line);
  }}
  .eyebrow {{ font-size: 12px; letter-spacing: 5px; color: var(--muted); text-transform: uppercase; }}
  h1 {{ font-size: 44px; margin: 12px 0 10px; letter-spacing: 2px; }}
  h1 em {{ font-style: normal; color: var(--lime); }}
  .sub {{ color: var(--muted); font-size: 15px; max-width: 720px; }}

  .stats {{ display: grid; grid-template-columns: repeat(auto-fit, minmax(168px,1fr)); gap: 14px; margin-top: 34px; }}
  .stat {{ background: rgba(255,255,255,.04); border: 1px solid var(--line); padding: 16px 18px; }}
  .stat b {{ display: block; font-size: 26px; color: var(--lime); font-variant-numeric: tabular-nums; }}
  .stat span {{ font-size: 12px; color: var(--muted); letter-spacing: 1px; }}

  /* ---- 章节 ---- */
  h2 {{
    font-size: 25px; margin: 62px 0 8px; letter-spacing: 1px;
    padding-left: 14px; border-left: 4px solid var(--orange);
  }}
  h2 small {{ display: block; font-size: 12px; color: var(--muted); letter-spacing: 3px; font-weight: 400; margin-top: 4px; }}
  .lead {{ color: var(--muted); margin: 0 0 22px; font-size: 14px; }}

  /* ---- 时间线 ---- */
  .tl {{ position: relative; margin: 26px 0 0; padding-left: 28px; }}
  .tl::before {{ content: ''; position: absolute; left: 7px; top: 6px; bottom: 6px; width: 2px;
    background: linear-gradient(180deg, var(--orange), var(--lime), transparent); }}
  .tl-item {{ position: relative; margin-bottom: 30px; }}
  .tl-item::before {{ content: ''; position: absolute; left: -27px; top: 7px; width: 12px; height: 12px;
    border-radius: 50%; background: var(--orange); box-shadow: 0 0 0 3px rgba(245,166,35,.18); }}
  .tl-item.now::before {{ background: var(--lime); box-shadow: 0 0 0 3px rgba(214,255,100,.22); }}
  .tl-item h3 {{ margin: 0 0 4px; font-size: 19px; }}
  .tl-item .ver {{ color: var(--lime); font-size: 13px; letter-spacing: 2px; }}
  .tl-item ul {{ margin: 8px 0 0; padding-left: 20px; color: #c6d0dd; font-size: 14px; }}
  .tl-item li {{ margin: 3px 0; }}
  .tl-item li::marker {{ color: var(--orange); }}

  /* ---- 表格 ---- */
  table {{ width: 100%; border-collapse: collapse; margin: 16px 0 8px; font-size: 14px; }}
  th, td {{ text-align: left; padding: 11px 13px; border-bottom: 1px solid var(--line); vertical-align: top; }}
  th {{ color: var(--muted); font-weight: 500; font-size: 12px; letter-spacing: 2px; background: rgba(255,255,255,.03); }}
  td:first-child {{ color: #fff; white-space: nowrap; }}
  .tag {{ display: inline-block; padding: 1px 8px; font-size: 11px; border-radius: 2px;
    background: rgba(214,255,100,.14); color: var(--lime); margin-right: 4px; }}
  .tag.fix {{ background: rgba(255,90,90,.16); color: #ff8f8f; }}

  /* ---- 图卡 ---- */
  .card {{ background: var(--panel); border: 1px solid var(--line); margin: 22px 0; overflow: hidden; }}
  .card-head {{ padding: 16px 20px 12px; border-bottom: 1px solid var(--line); }}
  .card-head h3 {{ margin: 0; font-size: 17px; letter-spacing: 1px; }}
  .card-head p {{ margin: 4px 0 0; color: var(--muted); font-size: 13px; }}
  .card img {{ display: block; width: 100%; height: auto; }}

  /* ---- 性能 ---- */
  .perf td:nth-child(2) {{ color: var(--lime); font-variant-numeric: tabular-nums; font-weight: 700; }}
  .note {{ background: rgba(245,166,35,.07); border-left: 3px solid var(--orange);
    padding: 13px 17px; color: #cfd8e4; font-size: 13.5px; margin: 18px 0; }}

  footer {{ margin-top: 66px; padding-top: 22px; border-top: 1px solid var(--line);
    color: var(--muted); font-size: 12px; text-align: center; line-height: 1.9; }}
</style>
</head>
<body>

<header>
  <div class="wrap">
    <div class="eyebrow">CHANGELOG · 断层行动 × 金色时刻</div>
    <h1>版本进化报告 <em>v1.7</em></h1>
    <p class="sub">
      从「微信里收到的一个网页」到「能在手机上跑、有商店有排行、画质可调的完整 App」。
      下面每一张图左边是原来的样子，右边是现在的样子。
    </p>
    <div class="stats">
      <div class="stat"><b>1.96 → 3.49</b><span>APK 体积 MB</span></div>
      <div class="stat"><b>19</b><span>张 CC0 真实贴图</span></div>
      <div class="stat"><b>4</b><span>画质档位</span></div>
      <div class="stat"><b>0 → 4</b><span>大厅可用导航</span></div>
      <div class="stat"><b>40 → 70</b><span>人物模型部件数</span></div>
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
        <li>把单文件网页游戏装进 Android WebView，横屏全屏、触控自动启用</li>
        <li>用虚拟 HTTPS 源加载 assets，绕开 <code>file://</code> 下 localStorage 被禁的问题（存档要能用）</li>
        <li><span class="tag fix">修 BUG</span>启动即崩：<code>getInsetsController()</code> 在 DecorView 创建前被调用</li>
        <li><span class="tag fix">修 BUG</span>WebGL 渲染进程被回收时整个 App 跟着挂 → 改成自动重建 WebView</li>
      </ul>
    </div>

    <div class="tl-item">
      <div class="ver">v1.5</div>
      <h3>有内容了</h3>
      <ul>
        <li><b>大厅 4 个死按钮全部接通</b>：商店（6 涂装 / 5 称号 / 3 头像框）、活动（4 个每日任务）、排行（13 名榜单）、设置</li>
        <li><b>钱包变成真的</b>：原来顶栏「2,500 CP / 1,250 金币」是写死的文字，现在对局结束按表现发钱，可消费</li>
        <li><b>画质四档</b>：原游戏手机上被强制 <code>LOW</code> 模式（无抗锯齿、无阴影、细节全关），改成 QUALITY 0-3 四档</li>
        <li><b>手写后处理管线</b>：three.js 只打包了核心，没有 EffectComposer，自己用 ShaderMaterial 写了 FXAA + Bloom + 暗角 + 青橙调色</li>
        <li><b>19 张真实贴图</b>：从 Poly Haven 下的 CC0 免版权照片（沥青/沙/雪/混凝土/金属/砖/布料），压成 512px 内嵌</li>
        <li>环境反射（IBL）、程序化材质细节（噪点+划痕）</li>
        <li><b>Android 10 专项适配</b>：返回键三态、左右边缘手势排除、音频解锁、关掉系统强制深色</li>
        <li><span class="tag fix">修 BUG</span>买了扩展涂装就<b>进不了比赛</b>（着色器把数字色当字符串用 <code>base.replace</code> 崩溃）</li>
        <li><b>拆成两个版本</b>：「对安卓10适配」和「对安卓13适配」，默认画质不同，可共存安装</li>
      </ul>
    </div>

    <div class="tl-item now">
      <div class="ver">v1.7 · 当前</div>
      <h3>精致化</h3>
      <ul>
        <li><b>人物模型重写</b>：Box 方块换成 CapsuleGeometry 胶囊体，加头盔/护目镜/战术背心/弹药袋/背包/枪套/靴底，部件 40 → 70</li>
        <li><b>人物动画</b>：增加重心起伏 + 左右侧倾，静止时有呼吸感</li>
        <li><b>第一人称武器重做</b>：八棱柱替代方块做机匣/护木/握把/弹匣，导轨齿细化</li>
        <li><b>瞄具重做</b>：从实心方块变成「镜框 + 半透明发光镜片 + 中心红点 + 调节旋钮」</li>
        <li><b>建筑精细化</b>：混凝土基座、屋顶通风机组、天线障碍灯、外墙管道、女儿墙、第二层体量、门廊雨棚、墙面分缝</li>
        <li><b>天空更亮</b>：gamma 提亮 + 雾色抬高 + 半球光/环境光/太阳增强</li>
        <li><span class="tag fix">修 BUG</span>开镜时枪身糊满屏幕、准星被挡（枪在正中央且离相机太近）</li>
        <li><span class="tag fix">修 BUG</span>HUD「生命/护甲」看不见（文字只有 9px、颜色是灰绿）</li>
        <li><b>阴影优化</b>：太阳阴影相机 ±95 → ±68，阴影更锐利且更省</li>
        <li>面板导航统一到左侧竖排</li>
      </ul>
    </div>
  </div>

  <h2>改了什么（按模块）<small>WHAT CHANGED</small></h2>
  <p class="lead">「前后」指 v1.0 原始移植版 vs 现在的 v1.7。</p>
  <table>
    <tr><th>模块</th><th>修改前</th><th>现在</th></tr>
    <tr>
      <td>画质</td>
      <td>强制低画质：无抗锯齿、无阴影、大量细节分支被跳过、像素比锁 1</td>
      <td>四档可选（流畅/标准/高清/极致），抗锯齿 + 实时阴影 + 后处理全链路</td>
    </tr>
    <tr>
      <td>地面</td>
      <td>程序生成的纯色方块 + 网格线</td>
      <td>5 张地图各自对应真实照片贴图（沥青/沙/雪/地砖/沥青2）</td>
    </tr>
    <tr>
      <td>建筑</td>
      <td>一个长方体 + 几个霓虹条</td>
      <td>基座、屋顶设备、管道、女儿墙、第二层体量、门廊、墙面分缝</td>
    </tr>
    <tr>
      <td>人物</td>
      <td>约 40 个 Box 拼成的方块人，手机上细节还被 LOW 跳过</td>
      <td>胶囊肢体 + 分层战术装备，约 70 个部件，有起伏动画</td>
    </tr>
    <tr>
      <td>武器</td>
      <td>方块堆叠，导轨齿像积木，瞄具是黑方块</td>
      <td>八棱柱轮廓 + 散热槽 + 防滑纹 + 镜框镜片红点</td>
    </tr>
    <tr>
      <td>大厅</td>
      <td>6 个导航里 4 个是死的（点了没反应），「设置」还错绑到作战手册</td>
      <td>商店/活动/排行/设置全部可用，钱包真实结算</td>
    </tr>
    <tr>
      <td>HUD</td>
      <td>「生命 100 / 护甲 50」9px 灰绿字，亮天空下基本看不见</td>
      <td>白色 + 描边阴影 + 数值放大发光，一眼能读</td>
    </tr>
    <tr>
      <td>光效</td>
      <td>只有直接光，金属发黑，天空偏暗</td>
      <td>IBL 环境反射 + 天空提亮 + Bloom + 青橙电影调色 + 锐化</td>
    </tr>
  </table>

  <h2>前后对照<small>BEFORE / AFTER</small></h2>
  {''.join(cards)}

  <h2>性能实测<small>PERFORMANCE</small></h2>
  <p class="lead">MuMu 模拟器（Android 12，软件渲染）实测，同一地图、同样 20 名角色、比赛进行中。</p>
  <table class="perf">
    <tr><th>画质档位</th><th>FPS</th><th>渲染倍率</th><th>阴影</th><th>后处理</th></tr>
    <tr><td>流畅</td><td>39</td><td>1.0</td><td>关</td><td>关</td></tr>
    <tr><td>标准</td><td>33</td><td>≤1.25</td><td>1024</td><td>关</td></tr>
    <tr><td>极致</td><td>25</td><td>≤2.0</td><td>2048</td><td>FXAA+Bloom+暗角+调色</td></tr>
  </table>
  <div class="note">
    <b>两个反直觉的结论：</b><br>
    ① 阴影才是大头 —— 流畅→标准掉了 11 帧，而标准→极致把后处理全开只掉 3 帧。<br>
    ② 所以「想画面好又怕卡」该牺牲的是阴影不是后处理。<br><br>
    ⚠️ 这是软件渲染模拟器的数据，<b>不能代表你手机的真实帧率</b>。装上后进「设置 → 显示帧率」自己看，
    低于 30 就降到「流畅」。
  </div>

  <h2>怎么玩<small>HOW TO PLAY</small></h2>
  <table>
    <tr><th>你要的</th><th>装哪个</th></tr>
    <tr><td>vivo Y52s / 安卓 10 等中端机</td><td>断层行动-对安卓10适配-v1.7.apk（默认标准画质，稳帧优先）</td></tr>
    <tr><td>安卓 13 及以上</td><td>断层行动-对安卓13适配-v1.7.apk（默认高清画质）</td></tr>
    <tr><td>电脑上玩 / 发给朋友</td><td>断层行动html v1.7.html（单文件，贴图已内嵌，双击即开）</td></tr>
  </table>
  <div class="note">
    两个 APK 可以同时装在同一个手机上（包名不同），桌面名字分别是「对安卓10适配 v1.7」和「对安卓13适配 v1.7」。
    如果你之前装过旧版，直接覆盖安装即可，CP / 金币 / 等级 / 设置都保留。
  </div>

  <footer>
    断层行动 × 金色时刻 · 安卓移植 v1.7<br>
    游戏本体原始哈希 257611789F32E10E…（一个字节没改，所有改动都在外层注入）
  </footer>

</div>
</body>
</html>
"""

    with open(OUT, "w", encoding="utf-8", newline="") as f:
        f.write(html)

    print(f"\n输出: {OUT}")
    print(f"大小: {os.path.getsize(OUT)/1024/1024:.2f} MB")


if __name__ == "__main__":
    main()
