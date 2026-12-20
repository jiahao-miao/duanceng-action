#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""生成《断层行动》v2.1 版本进化报告（单文件 HTML，图片 base64 内嵌）。"""
import os
import base64

ROOT = r"D:\onedrive\Desktop\DuanCengAction"
SH_DEV = r"D:\AndroidProjects\_v21-shots"
SH_MAP = os.path.join(ROOT, "_dev", "v21-shots")
OUT = os.path.join(ROOT, "版本进化报告-v2.1.html")

IMGS = [
    (os.path.join(SH_DEV, "v21-ach.png"), "成就殿堂 · 53 项成就", "7 个分类（战斗/对局/武器/经济/日常/隐藏）· 进度条 · 解锁即发 CP（合计 9,620 CP）"),
    (os.path.join(SH_DEV, "v21-stats.png"), "生涯战绩", "总击杀 / K-D / 胜率 / 爆头率 / 命中率 / 总时长 / 最高连杀 · 武器排行 · 最近 20 场"),
    (os.path.join(SH_DEV, "v21-signin.png"), "每日签到 · 7 天循环", "50 CP → 80 金 → 100 CP → 120 金 → 150 CP → 180 金 → 第 7 天 500 CP + 300 金"),
    (os.path.join(SH_DEV, "v21-mastery.png"), "武器精通", "每把武器独立 XP / Lv.10，升级自动发 CP（Lv.10 单把共 1800 CP）"),
    (os.path.join(SH_DEV, "v21-weather.png"), "天气模式 · 晴 / 雨 / 雪 / 雾", "纯视觉覆盖：雨有 1400 条雨丝 + 闪电雷声 + SSR 湿地面反射增强"),
    (os.path.join(SH_DEV, "v21-rain.png"), "雨天实战（浏览器）", "密集雨丝、冷雾、湿地面反射"),
    (os.path.join(SH_DEV, "v21-lobby.png"), "新手引导 · 6 步", "移动 / 瞄准 / 开火 / 换弹 / 开镜 / 连杀奖励 —— 带 SVG 图标 + 触控/键鼠双提示"),
    (os.path.join(SH_DEV, "v21-settings.png"), "设置面板新增「内容」区块", "成就墙 / 生涯战绩 / 每日签到 / 武器精通 / 切换天气"),
    (os.path.join(SH_MAP, "v21-snow-overview.png"), "地图升级 · snow 雪岭研究所（俯瞰）", "障碍 82→103 · mesh 725→1024 · 三角面 20842→32350：哨所、附楼、检查站、补给棚、通讯塔、雪帽"),
    (os.path.join(SH_MAP, "v21-nuketown-street.png"), "地图升级 · nuketown 边境核爆镇（街道）", "障碍 25→45 · mesh 360→556：车库、候车亭、皮卡掩体、斑马线、路缘石、垃圾箱、花箱、秋树"),
    (os.path.join(SH_MAP, "v21-hotel-atrium.png"), "地图升级 · hotel 暮色酒店（中庭）", "障碍 83→96 · mesh 434→509：钢桁架、吊灯、行李车、酒吧卡座、布草柜、展示岛、雕塑花台"),
    ("D:\\AndroidProjects\\_v21-shots\\apk-v21-match-rain.png", "真机 v2.1 · 雨天比赛", "MuMu 真机截图：雨丝 + 新沙袋掩体 + 电影级后处理"),
]


def b64(path):
    with open(path, "rb") as f:
        return base64.b64encode(f.read()).decode("ascii")


def main():
    cards = []
    for p, title, desc in IMGS:
        if not os.path.isfile(p):
            print("  [缺图]", p); continue
        cards.append(f"""
    <section class="card">
      <div class="card-head"><h3>{title}</h3><p>{desc}</p></div>
      <img src="data:image/png;base64,{b64(p)}" alt="{title}">
    </section>""")
        print(f"  嵌入 {os.path.basename(p)}  {os.path.getsize(p)/1024:.0f} KB")

    html = f"""<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>断层行动 · 版本进化报告 v2.1</title>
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
  .tl-item {{ position:relative; margin-bottom:26px; }}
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
  .note {{ background:rgba(245,166,35,.07); border-left:3px solid var(--orange); padding:13px 17px; color:#cfd8e4; font-size:13.5px; margin:18px 0; }}
  footer {{ margin-top:66px; padding-top:22px; border-top:1px solid var(--line); color:var(--muted); font-size:12px; text-align:center; line-height:1.9; }}
</style>
</head>
<body>

<header>
  <div class="wrap">
    <div class="eyebrow">CHANGELOG · 断层行动 × 金色时刻</div>
    <h1>版本进化报告 <em>v2.1</em></h1>
    <p class="sub">
      v2.0 是画质（电影级）。v2.1 是「内容大更新」：成就、战绩、签到、天气、按键自定义、灵敏度、新手引导、
      武器精通、背景音乐 —— 再加上 5 张地图全部升级成"建筑一堆一坨"的复杂战场。
    </p>
    <div class="stats">
      <div class="stat"><b>10</b><span>项新内容</span></div>
      <div class="stat"><b>53</b><span>项成就</span></div>
      <div class="stat"><b>5</b><span>张地图升级</span></div>
      <div class="stat"><b>+300</b><span>个新碰撞体</span></div>
      <div class="stat"><b>8.68 → 9.12</b><span>APK 体积 MB</span></div>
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
        <li>单文件网页游戏装进 Android WebView；虚拟 HTTPS 源加载 assets（localStorage 可用）</li>
        <li>修：启动崩溃、WebGL 渲染进程回收后 App 挂掉</li>
      </ul>
    </div>
    <div class="tl-item">
      <div class="ver">v1.5</div>
      <h3>有内容了</h3>
      <ul>
        <li>大厅 4 个死按钮接通：商店 / 活动 / 排行 / 设置；钱包变成真的</li>
        <li>画质四档；手写后处理（FXAA + Bloom + 暗角 + 青橙调色）；19 张 CC0 真实贴图；IBL；Android 10 适配</li>
      </ul>
    </div>
    <div class="tl-item">
      <div class="ver">v1.7</div>
      <h3>精致化</h3>
      <ul>
        <li>人物模型重写（胶囊体 + 战术装备 40→70 部件）、人物动画、武器重做（八棱柱 + 瞄具镜片红点）、建筑精细化</li>
        <li>天空提亮；修：开镜糊屏、HUD 文字看不见；阴影相机优化</li>
      </ul>
    </div>
    <div class="tl-item">
      <div class="ver">v2.0</div>
      <h3>画质 2.0 · 电影级</h3>
      <ul>
        <li>19 张法线贴图、1024 贴图、PBR 统一、SSAO 环境光遮蔽、SSR 屏幕空间反射（类光追）、高质量抗锯齿</li>
        <li>新增第 5 档「电影级」；pixelRatio 降到 1.5 → MuMu 34 FPS</li>
      </ul>
    </div>
    <div class="tl-item now">
      <div class="ver">v2.1 · 当前</div>
      <h3>内容大更新</h3>
      <ul>
        <li><b>成就系统</b>：53 项成就 / 7 分类 / 进度条 / 解锁弹窗 + CP 奖励（合计 9,620 CP）</li>
        <li><b>生涯战绩</b>：总击杀 / K-D / 胜率 / 爆头率 / 命中率 / 时长 / 最高连杀 / 武器排行 / 最近 20 场</li>
        <li><b>每日签到</b>：7 天循环（50CP → 80金 → 100CP → … → 第 7 天 500CP+300金）</li>
        <li><b>天气系统</b>：晴 / 雨 / 雪 / 雾（雨 1400 雨丝 + 闪电雷声 + SSR 湿反射增强）</li>
        <li><b>触控按键自定义</b>：16 个控件拖拽改位 · 方向键微调 · 保存跨对局记住</li>
        <li><b>5 张地图升级</b>：harbor / desert / snow / hotel / nuketown —— 建筑、掩体、层次全部加码</li>
        <li><b>武器精通</b>：每把武器 XP / Lv.10，升级发 CP</li>
        <li><b>新手引导</b>：6 步（移动/瞄准/开火/换弹/开镜/连杀），可重看</li>
        <li><b>灵敏度</b>：0.50×–2.00×，触屏 + 鼠标立即生效</li>
        <li><b>背景音乐</b>：程序化 WebAudio —— 大厅 76 BPM / 战斗 128 BPM</li>
      </ul>
    </div>
  </div>

  <h2>v2.1 十大新内容（逐项）<small>WHAT'S NEW</small></h2>
  <table>
    <tr><th>#</th><th>功能</th><th>细节</th></tr>
    <tr><td>1</td><td>成就系统</td><td>53 项 / 6 类 + 全部：战斗 9、对局 19、武器 6、经济 6、日常 7、隐藏 6。进度条、解锁弹窗、CP 奖励。<br>数据独立 key <code>fdc-ach-v1</code></td></tr>
    <tr><td>2</td><td>生涯战绩</td><td>8 个数据卡：总击杀、K/D、胜率、爆头率、命中率、总时长、最高单场、最高连杀；Top5 武器榜 + 最近 20 场。命中率来自 <code>fire</code> 事件（仅常规枪械）</td></tr>
    <tr><td>3</td><td>每日签到</td><td>7 天循环：50CP / 80金 / 100CP / 120金 / 150CP / 180金 / 第 7 天 500CP+300金。断签重置、重复领取防护、倒计时</td></tr>
    <tr><td>4</td><td>天气</td><td>晴 / 雨 / 雪 / 雾；雨天 1400 雨丝 + 冷雾 + SSR 强度 0.32→0.528 + 闪电曝光 + WebAudio 雷声（尊重静音）；雪 1100 片带风摆动；雾 高浓度 + 110 个低空雾团</td></tr>
    <tr><td>5</td><td>触控按键自定义</td><td>16 个控件（14 核心 + 扩展键 + 摇杆）全屏编辑、拖拽改位、方向键微调 0.5%、保存/取消/恢复默认。位置按视口比例存，跨对局与旋转记住</td></tr>
    <tr><td>6</td><td>地图升级</td><td>5 张图：见下方数据表。新增建筑/掩体/废墟/哨塔/车库/候车亭/路灯/路牌/雪帽/冰棱/道路标线等。新增碰撞 111+48 个，导航全部连通</td></tr>
    <tr><td>7</td><td>武器精通</td><td>每把武器独立 XP/Lv.10（100/150/…/500 XP 满级 2700），普通击杀 +10、爆头 +5（僵尸 +6/+2），升级发 50+25×L CP（单把满级共 1800 CP）</td></tr>
    <tr><td>8</td><td>新手引导</td><td>6 步引导：移动/瞄准/开火/换弹/开镜/连杀。SVG 图标、触控+键鼠双提示、进度点、上一步/下一步/跳过/不再显示。大厅自动弹一次，设置里可重看</td></tr>
    <tr><td>9</td><td>灵敏度</td><td>0.50×–2.00×（步进 0.05）设置滑块 + 独立面板；触屏 #look-zone 与 PC mousemove 都被缩放（无侵入事件覆写）</td></tr>
    <tr><td>10</td><td>背景音乐</td><td>WebAudio 程序化两首：大厅《雾港静默》D 小调 76 BPM；战斗《断层突入》128 BPM（4 段能量曲线）。音量/开关/自动切歌</td></tr>
  </table>

  <h2>地图升级数据<small>MAP UPGRADES</small></h2>
  <table>
    <tr><th>地图</th><th>障碍数</th><th>mesh</th><th>三角面</th><th>新增了什么</th></tr>
    <tr><td>harbor 灰港物流区</td><td>+31</td><td>+202 部件</td><td>—</td><td>2 仓库、4 组双层集装箱、2 条架空管线、第二台龙门吊、6 矮墙、8 沙袋组、叠箱、路障、路灯、油桶</td></tr>
    <tr><td>desert 赤沙中继站</td><td>+80</td><td>+404 部件</td><td>—</td><td>6 处残墙废墟、2 哨塔、10 沙袋组、8 土坯墙、叠箱/油桶、2 三级阶梯补给高台、4 遮阳棚、2 路障</td></tr>
    <tr><td>snow 雪岭研究所</td><td>82→103</td><td>725→1024</td><td>20842→32350</td><td>北南门哨所、东西机务附楼、中段检查站岗亭×2、跨路门架、4 路障、补给棚、雪箱堆、通讯塔×2、服务器机柜、雪帽/冰棱/标线</td></tr>
    <tr><td>nuketown 边境核爆镇</td><td>25→45</td><td>360→556</td><td>8434→24330</td><td>NW/SE 两座车库 + 披屋、2 候车亭、2 皮卡掩体、垃圾箱、4 花箱、4 秋树、斑马线/路缘石/井盖/减速带、晾衣绳/空调外机</td></tr>
    <tr><td>hotel 暮色酒店</td><td>83→96</td><td>434→509</td><td>9318→29466</td><td>中庭钢桁架 + 灯槽 + 吊灯、2 行李车、酒杯卡座 + 酒墙、布草柜、展示岛、沙发、雕塑花台、2 石花台、地毯金边/柱脚铜环</td></tr>
  </table>
  <div class="note">
    所有地图新增内容都跑过导航连通性验证：所有自由格从双方出生点可达，所有占点 A/B/C、拾取点、出生点、车辆点路径仍通。
    低画质 LOW 分支零改动；新增点光只在 QUALITY≥2 生效。
  </div>

  <h2>新界面截图<small>SCREENSHOTS</small></h2>
  {''.join(cards)}

  <h2>验证与性能<small>VERIFICATION</small></h2>
  <table>
    <tr><th>验证</th><th>结果</th></tr>
    <tr><td>APK</td><td>versionCode 21 / versionName 2.1 / 应用名「对安卓10适配 v2.1」「对安卓13适配 v2.1」/ 签名 verify 通过</td></tr>
    <tr><td>真机（MuMu Android 12）</td><td>安装启动成功；日志：53 项成就就绪、签到精通就绪、操控就绪、天气就绪、v2.1 内容模块已初始化；无 JS 报错</td></tr>
    <tr><td>真机交互</td><td>新手引导 6 步可点、签到领取成功（CP 1672→1722，+50）、设置「内容」区块 + 「操控」区块可见、天气面板雨天选中（1400 粒子）</td></tr>
    <tr><td>Chrome headless</td><td>面板截图全过；雨/雪/雾切换无错；v2.1 模块全部加载</td></tr>
    <tr><td>模块自测</td><td>成就 114 断言通过；签到精通 146 PASS / 0 FAIL；控制 7 套脚本通过；天气 4 种模式 + 后处理链路通过；战绩、BGM 各自 Chrome 测试通过</td></tr>
  </table>
  <div class="note">
    <b>性能提醒：</b>v2.1 在 MuMu 上测试时宿主内存只剩 1.2 GB，电影级 + 雨天只有 5–8 FPS（v2.0 同档位是 34 FPS）。
    这是宿主机内存紧张导致的模拟器变慢，不是版本退化；低画质 Q0 同样只跑到 9 FPS。
    <b>真机帧率请自己开「显示帧率」看</b>，卡就切回「标准」或「高清」。
  </div>

  <h2>怎么玩<small>HOW TO PLAY</small></h2>
  <table>
    <tr><th>你要的</th><th>装哪个</th></tr>
    <tr><td>vivo Y52s / 安卓 10 等中端机</td><td>断层行动-对安卓10适配-v2.1.apk（默认标准档）</td></tr>
    <tr><td>安卓 13 及以上</td><td>断层行动-对安卓13适配-v2.1.apk</td></tr>
    <tr><td>电脑上玩 / 发给朋友</td><td>断层行动html v2.1.html（单文件 10.63 MB，38 张贴图内嵌）</td></tr>
  </table>
  <div class="note">
    <b>新功能在哪：</b>大厅设置 → 「内容 V2.1 CONTENT」：成就墙 / 查看战绩 / 签到 / 查看精通 / 切换天气。<br>
    设置往下还有「操控 CONTROLS · v2.1」：瞄准灵敏度滑块 / 编辑布局 / 重看引导。<br>
    大厅底部多了「签到」「精通」两个按钮；首次进大厅会自动弹 6 步新手引导。
  </div>

  <footer>
    断层行动 × 金色时刻 · 安卓移植 v2.1<br>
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
