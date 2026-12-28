# 断层行动 × 金色时刻 —— Android 版

把微信里收到的单文件网页游戏 `断层行动.html`（Three.js / WebGL，约 1.3 MB）打包成的安卓 App。
游戏本体原封不动内置于 APK，由 WebView 全屏运行，已适配横屏 + 双摇杆触控。

> 这是上传到 GitHub 的公开版本：包含源码、文档、最新成品，以及历史版本、宣传视频和平台发布素材；不包含签名密钥与密码、构建缓存和浏览器配置。
> 本地另有 `_重要_不上传/` 与 `_不重要_归档/`，两者均已加入 `.gitignore`。

## 🔗 相关链接与支持

- 🎬 **B 站宣传视频（84 秒）**：[1.4MB 网页游戏，被我改成了硬核 FPS？！【断层行动 v2.2】【B站AI创造公开赛】](https://www.bilibili.com/video/BV1hZUHzXESj/)
- 🎬 **2.3 正式版新版本发布会宣传片（91.2s，文件，待上传 B 站）**：[暗黑 HUD/phonk 发布会片](宣传视频与图片/断层行动-2.3正式版-新版本发布会-1080p.mp4) ｜ [新封面](宣传视频与图片/断层行动-2.3正式版-新版本发布会-封面-1146x717.png) ｜ [B站发布文案](宣传视频与图片/断层行动-2.3正式版-新版本发布会-B站发布文案.md)
- 📝 **B 站图文帖**：[【入站申请】1.4MB 网页硬核 FPS：5 档画质、9 种模式、53 项成就，单文件 HTML 双击就玩](https://www.bilibili.com/opus/1283772257478377511)
- 📥 **百度网盘下载（单文件 HTML，会持续更新）**：[断层行动v2.2](https://pan.baidu.com/s/1kyr3UL1l98CaN_X16fIWKg?pwd=jh66)　提取码：`jh66`
- 🐙 **GitHub 仓库**：[jiahao-miao/duanceng-action](https://github.com/jiahao-miao/duanceng-action)
- 👤 **B 站 UP 主**：[Dalizi123_](https://space.bilibili.com/3690995176704286)

> 喜欢《断层行动 × 金色时刻》的话，欢迎去 B 站看宣传片，给 **视频点赞、投币、收藏、转发**，给 **图文帖点赞、评论**，也欢迎关注 UP 主 **Dalizi123_**，后续版本会继续更新。你的每一个三连和评论都是继续做下去的动力！

## 成品

| 项目 | 值 |
| --- | --- |
| 安装包 | `断层行动-通用版-v2.2.apk`（约 9.2 MB，仓库根目录） |
| 单文件网页版 | `断层行动html v2.2.html`（约 10.7 MB，双击即玩） |
| 单文件网页版 · 2.3 预览版1 | `断层行动html 2.3预览版1.html`（约 12.3 MB；CODM 侧边栏大厅） |
| 单文件网页版 · 2.3 预览版2 | `断层行动html 2.3预览版2.html`（约 11.3 MB；统一 Hub UI，即原 v2.3） |
| 单文件网页版 · **2.3 正式版（最新，第二轮 · 真浏览器复审版）** | `断层行动html 2.3正式版.html`（约 5.54 MB；5 模式 + CS 风搜索摧毁 · 干员大厅 · 商店中心 · 新 React 教学 · 5 图加密/跳台 · 结算/键盘/SND 复审修复） |
| 单文件网页版 · 2.3 预览版3 | `断层行动html 2.3预览版3.html`（约 12.3 MB；React 18 UI） |
| 包名 | `com.goldenhour.duanceng` |
| 应用名 | 断层行动 v2.2 |
| 版本 | 2.2 (versionCode 22) |
| 最低系统 | Android 7.0（API 24） |
| 目标系统 | Android 17（API 37） |
| 屏幕方向 | 横屏（sensorLandscape） |
| 签名 | 已用正式 keystore 签名（签名资料在本地 `_重要_不上传/`，不随仓库上传） |

> 历史版本（v1.0 / v1.5 / v1.7 / v2.0 / v2.1）的 HTML 和 APK 已按时间线整理在 [版本历史/README.md](版本历史/README.md)。

## 🎖️ 2.3 正式版（第二轮 · 真浏览器复审版，最新）· CODM 干员大厅 + CS 风搜索摧毁 + 5 图改造

第二轮使用 8 个子 bot 分工（模式 / 商店 / 地图 / 输入 / 大厅 / 教程 / QA / 风格研究），随后又用 4 个 bot + lead 真浏览器复审；同一版本名 **2.3 正式版**：

- **大厅**：取消地图大预览，中央改为真实士兵模型渲染的「干员展示位」；左栏只留 5 个模式；右栏「军械库 + 商店」并排，补齐主/副武器、终极技能 4 选 1、连续得分奖励 6 选 3；战术技能（扎啤/滚木）仍在中央下方。
- **商店**：右栏商店打开「商店中心」（商店 / 生涯战绩 / 武器精通 / 成就殿堂 / 排行榜）；修复 CP 买头像框/猩红迷彩不生效、名字对不上、可白嫖、重复扣费；军械库 14 把枪全显示，未解锁锁定不可点/不可改。
- **模式**：只保留团队死斗、据点争夺、搜索与摧毁、自由混战、枪战升级；搜索与摧毁重做为 CS 风回合爆破（CT/T、A/B 双点、C4 模型、长按装/拆包、先胜 4 回合、回合内不复活、简化经济 1–8 买枪），并在 5 图上可玩。
- **地图**：5 张全部改：灰港 75→70、赤沙 80→77.5、雪线 75→72.5；障碍 164/210/156/124/91；每图新增可跳平台，物理支持站上/走下高台（跳跃初速 7.0）。
- **操控/画面**：过滤鼠标异常 movement 尖峰、pointer lock 重锁静默、轮盘开时不转镜头、yaw 规整；世界纹理三线性 + 各向异性拉满，贴地共面材质加 polygonOffset。
- **教学**：新 React 6 步「新兵训练营」，替换旧 `#v21c-tutorial` 入口；首次引导/帮助里可再开，进度记忆。
- **复审修复**（按学习笔记点名的 UI UX Pro Max / Taste Skill / Impeccable / Emil Kowalski 规则）：结算面板在 1256×621 不再裁切、按钮完整且奖励 toast 移到右上；**React 大厅 Enter 开始 / 1-2 切战术技能**补上；首次成就 toast 有底板并移到右上；无存档默认画质与设置面板一致（高清）；右栏 6 个连杀奖励在 1256 全可见；模式英文改短码不截断；SND 的 C4 白板标牌/banner 压 HUD/CT Bot 不拆包/CT 奖励与结算口径修复；输入 260→420px 阈值避免误丢极快甩枪首帧；开始按钮 hover/焦点环、禁用光标、开发话术清理。
- **验收**：`tests_v2` **8 套独立 CDP 验收 204 项 PASS / 0 FAIL / 0 JS error**（lobby 27、shop 31、modes 27、tutorial 20、visual 15、maps 33、regression 35、r2fix 16），含 5 图跳台、商店真到账、SND 全流程、新教程、输入尖峰、结算/成就 toast 位置。

- 成品：`断层行动html 2.3正式版.html`（5,535,161 B / 5.54 MB，单文件网页版，SHA256 `9DAA718AC470B299ED80FC9D881E545050709806320ACAD214F68CEBB2001FAC`）
- 交付说明：[2.3正式版-交付说明.md](2.3正式版-交付说明.md)
- 截图：`2.3正式版-截图/`（19 张，新增结算/成就 toast/SND banner/1600 大厅等复审证据）
- 验证：`_v25\tests_v2\run_all.py`（本地源码目录，不在仓库内）；最终日志 `_v25\reports\tests_v2_FINAL_R4.log`
- 第一轮与复审前第二轮成品已归档到本地 `_不重要_归档\2.3正式版-第一轮-20261227\`、`_不重要_归档\2.3正式版-第二轮-复审前-20261227\`；主要改动保留在 Git 历史中。
- 说明：本轮未做 APK；APK 仍是 v2.2 通用版。

## 🎬 2.3 正式版新版本发布会宣传片（2026-12-28 重做）

上一版 150s 手绘 + 84s 苹果发布会版因“和 v2.2 太像、沿用旧 BGM”被否，本次整片重做为 **暗黑战术 HUD / phonk 卡点发布会片**：**1920×1080 / 30fps / H.264 + AAC / 91.2s / 中英双语字幕 / 无旁白**；全片只讲单文件 HTML，不介绍 APK。

- **成片**：[断层行动-2.3正式版-新版本发布会-1080p.mp4](宣传视频与图片/断层行动-2.3正式版-新版本发布会-1080p.mp4)（37,433,363 B；SHA256 `42d5cdc2…`；150 BPM；drop 12.8s / break 51.2s / drop2 62.4s / 片尾 88.0s）
- **封面**：[1146×717](宣传视频与图片/断层行动-2.3正式版-新版本发布会-封面-1146x717.png) / `-1920x1200.png`（16:10）/ [1920×1080](宣传视频与图片/断层行动-2.3正式版-新版本发布会-封面-1920x1080.png)（16:9）——巨型金色 2.3 + 干员大厅面板 + SND 面板 + 规格标签
- **分镜联系表**：[断层行动-2.3正式版-新版本发布会-分镜联系表.png](宣传视频与图片/断层行动-2.3正式版-新版本发布会-分镜联系表.png)（成片抽 32 帧，带时间码）
- **脚本/卡点表**：[断层行动-2.3正式版-新版本发布会-脚本.md](宣传视频与图片/断层行动-2.3正式版-新版本发布会-脚本.md)（风格来源 X5+V8、逐拍结构、完整双语字幕、事实核对）
- **B 站发布文案**：[断层行动-2.3正式版-新版本发布会-B站发布文案.md](宣传视频与图片/断层行动-2.3正式版-新版本发布会-B站发布文案.md)（标题/简介/章节/标签/上传设置/信息核对；含必要配乐署名）
- **自检与音乐许可**：[断层行动-2.3正式版-新版本发布会-自检与音乐许可.md](宣传视频与图片/断层行动-2.3正式版-新版本发布会-自检与音乐许可.md)（规格/哈希/预览修正/来源/已知限制/CC BY 署名）
- **配乐**：《Metaphonk》— Alex-Productions，**CC BY 3.0 第三方授权**（非原创；从原曲 0.16s 起截取 88.0s，叠加原创 SFX 与 3.2s 收尾 stinger；署名与许可见上两链接）。
- **风格**：`X5_卡点素材剪辑` 骨架 + `V8_赛博朋克界面` HUD 皮；150 BPM 逐拍硬切、底鼓 zoom、军鼓 RGB split、重拍白闪/抖动、故障切片、终端日志、节点图、HUD 面板、双语字幕；不再使用米色手绘/白底苹果舞台/旧 BGM。
- **制作**：源工程 `D:\AndroidProjects\_promo23\launch`（Pillow + NumPy 分段渲染，3×912 帧；ffmpeg 拼接与混音）；画面为最终 2.3 实机截图 + 程序化动效，不是真实操作录屏。
- **旧版**：手绘 150s / 苹果 84s、旧封面/联系表/文档已移到本地 `_不重要_归档/2.3宣传片-手绘与苹果版-20261228/`；GitHub 历史保留。当前正式目录只保留新版。

## ⚛️ 2.3 预览版3 · React UI 重写

大厅 / 导航 / 设置 / 战绩 换成 **React 18 应用**：Radix Dialog·Switch·Slider、Lucide 图标、Motion 动效、Sonner toast、Floating UI tooltip、dnd-kit 拖拽排序、Recharts 柱状图、Tailwind CSS；旧大厅整块隐藏，GAME 引擎与 v2.3 的所有修复保留。

- 成品：`断层行动html 2.3预览版3.html`（12.28 MB，单文件网页版）
- 交付说明：[2.3预览版3-交付说明.md](2.3预览版3-交付说明.md)
- 截图：`2.3预览版-截图/`

## 🏆 2.3 预览版2 · 统一 Hub（原 v2.3）

「三重导航 → 一个全部功能 Hub」：18 张卡 4 组，16 个入口全部实测可开；商店→仓库持久化修复（买枪→装配→刷新→开局全链路）、6 档画质（含超流畅）、设置真开关、电影级 2.44× 性能提升。

- 成品：`断层行动html 2.3预览版2.html`（11.33 MB，单文件网页版）
- 交付说明：[2.3预览版2-交付说明.md](2.3预览版2-交付说明.md)
- 100× 性能实测记录：[v2.3-120分目标-实测记录.md](v2.3-120分目标-实测记录.md)
- 截图：`v2.3-截图/`
- 说明：v2.3 只改 UI/交互/性能，未改 APK（APK 仍是 v2.2 通用版）

## 🧭 2.3 预览版1 · CODM 侧边栏版

另一条 2.3 分支：左侧 10 项图标导航 + 统一页面栈（V23.router），设置真生效、商店→仓库联动修复、性能自动降档、移动端横屏适配。

- 成品：`断层行动html 2.3预览版1.html`（12.27 MB，单文件网页版）
- 交付说明：[2.3预览版1-交付说明.md](2.3预览版1-交付说明.md)

## 🗂️ 2026-12-27 整理：唯一正式名 & AI 学习

- 2.3 正式版 / 预览版 1 / 2 / 3 是唯一正式名（旧 `v2.3.html`、未编号 `2.3预览版.html` 已改名；重复副本只留在本地归档，不入库）。
- 新会话先读 [NOTES.md](NOTES.md)；项目铁律 [AGENTS.md](AGENTS.md)（由 agent-instructions 自动注入）。
- AI 视频学习记忆：[AI学习/AI-视频学习-记忆.md](AI学习/AI-视频学习-记忆.md)
- 6 条视频逐字稿 + 观看证明：[AI学习/AI-视频学习-转写/观看证明.md](AI学习/AI-视频学习-转写/观看证明.md)
- 土豆姐式许愿→任务卡模板：[AI学习/土豆姐-任务卡模板.md](AI学习/土豆姐-任务卡模板.md)
- 二创搞笑版点评：[断层行动-二创搞笑版-点评.md](断层行动-二创搞笑版-点评.md)

## 🎭 干员搞笑版（v2.2 干员版）

社区二创的「干员」创意重制版：在完整 v2.2 的基础上加入 **扎啤 / 滚木** 两位干员（主动技能 + 被动），并补上 3D 建模、bot 技能与平衡修复。

- 成品：`断层行动html v2.2 干员搞笑版.html`（约 10.8 MB，单文件网页版，双击即玩）
- 说明：[断层行动-v2.2-干员搞笑版-说明.md](断层行动-v2.2-干员搞笑版-说明.md)
- 截图：`干员搞笑版-截图/`
- 玩法：大厅「干员编队」选 扎啤 / 滚木（或按 `1` / `2` 切换），局内按 `H` 放技能；bot 也会使用干员技能。

## 环境

- Android Studio `2026.2.3`（自带 JBR）
- Android SDK：platform `android-37.0`、build-tools `36.0.0`
- Gradle `9.6.1`（wrapper 已配好，走腾讯云镜像）
- AGP `9.5.3`、JDK 25

> 建议把 Gradle 缓存（`GRADLE_USER_HOME`）放在空间充足的盘，别放 C 盘：
> ```powershell
> $env:JAVA_HOME='<你的 Android Studio 自带 JBR 路径>'
> $env:GRADLE_USER_HOME='<空间充足的目录，例如 D:\AndroidProjects\_gradle-home>'
> ```

## 怎么编译

用 Android Studio 打开仓库根目录即可，Gradle 会同步。或者命令行（路径按本机实际位置调整）：

```powershell
$env:JAVA_HOME='<你的 Android Studio 自带 JBR 路径>'
$env:GRADLE_USER_HOME='<空间充足的目录，例如 D:\AndroidProjects\_gradle-home>'
.\gradlew.bat assembleRelease
```

默认构建目录由 `app/build.gradle.kts` 末尾的 `layout.buildDirectory` 指定，可按本机情况修改或删除该行。

> 国内网络：`services.gradle.org` 可能连不上，所以 wrapper 的
> `distributionUrl` 已改指 `https://mirrors.cloud.tencent.com/gradle/`，
> `settings.gradle.kts` 里也加了阿里云 Maven 镜像。

## 怎么安装

```powershell
adb install -r <构建出的 APK 路径>
```

或把 APK 拷到手机，点开安装（需允许“未知来源”）。

## 为什么要套 WebView（而不是改写游戏）

游戏是**完全自包含**的一个 HTML：14 段内联脚本、内联 CSS、图标是 data URI，
没有任何外部请求。所以最稳的做法是不动游戏代码，只做外壳。

关键实现点（`MainActivity.java`）：

1. **虚拟 HTTPS 源**：HTML 放在 `assets/index.html`，通过
   `shouldInterceptRequest` 在 `https://appassets.androidplatform.net/index.html`
   这个源上返回。没用 `file://`，因为 `file://` 下 `localStorage` 会被浏览器
   拒绝（游戏用 localStorage 存档），而且相对路径行为也不一致。
2. **触控自动生效**：游戏自己会按 UA 判断
   （`/Android|iPhone|iPad|iPod|Mobile/`），WebView 的 UA 含 `Android`，
   所以进入 `is-mobile` 分支：双摇杆移动/瞄准 + 开火、跳跃、蹲伏、换弹、
   切枪、手雷、急救等按钮，全部自动出现，**没有改动 HTML 一行**。
3. **横屏 + 全屏沉浸**：锁定 `sensorLandscape`，隐藏状态栏/导航栏，
   开启刘海区（`LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES`），
   这样游戏里的 `env(safe-area-inset-*)` 才有意义。
4. **防止被杀**：实现 `onRenderProcessGone`，WebGL 渲染进程被系统回收时
   自动重建 WebView 并重新加载，而不是整个 App 崩溃。
5. **音频**：`setMediaPlaybackRequiresUserGesture(false)`，避免 Web Audio
   因为没有"用户手势"被静音。
6. 返回键点击两次才退出，避免误触退出。

## 已做的验证

- 在 MuMu 模拟器（Android 12 / API 32）上真机安装运行通过：
  启动无崩溃、Three.js 正常初始化、WebGL 3D 场景正常渲染、触控按钮可用、
  进程稳定无 JS 报错。
- `assets/index.html` 与原始 `断层行动.html` SHA-256 完全一致
  （`257611789F32E10E...`），确认游戏本体没被改动、没被压缩损坏。
- APK 签名校验通过（`apksigner verify`）。

> 验证过程中发现并修掉一个真实崩溃：`applyImmersiveMode()` 在
> `setContentView()` 之前调用，`getInsetsController()` 会因 DecorView
> 尚未创建而 NPE。已改为先 `buildUi()` 再进入沉浸模式，并加 `getDecorView()`
> 兜底。

## 签名信息

正式签名所需的 keystore、alias 和密码放在本地 `_重要_不上传/` 目录
（`keystore/duanceng.jks`、`keystore.properties`、`签名信息.txt`），**不随仓库上传**。
`app/build.gradle.kts` 会在构建时读取 `_重要_不上传/keystore.properties`（不入库）；若文件不存在，release 包将不签名。

> 升级同一个 App 必须使用同一个 keystore，否则无法覆盖安装。请自行离线备份签名资料。

## 目录结构

```
DuanCengAction/
├─ app/
│  ├─ build.gradle.kts
│  └─ src/main/
│     ├─ AndroidManifest.xml
│     ├─ assets/index.html          ← 游戏本体
│     ├─ java/com/goldenhour/duanceng/MainActivity.java
│     └─ res/                       ← 图标、主题、字符串
├─ _dev/                            ← 开发辅助脚本与模块（不参与打包）
├─ gradle/ · gradlew · gradlew.bat
├─ settings.gradle.kts / build.gradle.kts / gradle.properties / local.properties
├─ 断层行动-通用版-v2.2.apk          ← 安卓成品（APK 仍是 v2.2 通用版）
├─ 断层行动html 2.3预览版1.html       ← 2.3 预览版1 · CODM 侧边栏
├─ 断层行动html 2.3预览版2.html       ← 2.3 预览版2 · 统一 Hub（原 v2.3）
├─ 断层行动html 2.3预览版3.html       ← 2.3 预览版3 · 最新：React 18 UI
├─ 2.3预览版1/2/3-交付说明.md · 2.3预览版-截图/
├─ 断层行动html v2.2.html            ← v2.2 单文件网页版
├─ 断层行动html v2.2 干员搞笑版.html   ← 干员搞笑版（扎啤 / 滚木）
├─ 干员搞笑版-截图/                  ← 干员搞笑版实机截图
├─ 版本进化报告-v2.2.html / 版本对照图-v2.0/
├─ 版本历史/                        ← v1.0～v2.1 的 HTML、APK、版本报告与说明（详见 版本历史/README.md）
├─ 宣传视频与图片/                  ← 2.3 新版本发布会片、v2.2 历史片、分镜图与文案
├─ 发布素材-B站Toy/                 ← B站/Toy 申请文案、封面与配图
├─ AI学习/                           ← 视频学习记忆、逐字稿、土豆姐任务卡模板
├─ NOTES.md · AGENTS.md              ← 交接笔记 / 项目铁律（新会话先读 NOTES.md）
├─ v1.7~v2.2-交付说明.md · 项目结构说明.md
└─ icon_preview.png
```

> 本地另有 `_重要_不上传/`（签名密钥和密码）与 `_不重要_归档/`（构建缓存、开发截图、浏览器配置等），均不在 GitHub 仓库里。
