# 断层行动 × 金色时刻 —— Android 版

把微信里收到的单文件网页游戏 `断层行动.html`（Three.js / WebGL，约 1.3 MB）打包成的安卓 App。
游戏本体原封不动内置于 APK，由 WebView 全屏运行，已适配横屏 + 双摇杆触控。

> 这是上传到 GitHub 的公开版本：包含源码、文档、最新成品，以及历史版本、宣传视频和平台发布素材；不包含签名密钥与密码、构建缓存和浏览器配置。
> 本地另有 `_重要_不上传/` 与 `_不重要_归档/`，两者均已加入 `.gitignore`。

## 🔗 相关链接与支持

- 🎬 **B 站宣传视频（84 秒）**：[1.4MB 网页游戏，被我改成了硬核 FPS？！【断层行动 v2.2】【B站AI创造公开赛】](https://www.bilibili.com/video/BV1hZUHzXESj/)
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
| 单文件网页版 · **2.3 正式版（最新）** | `断层行动html 2.3正式版.html`（约 5.74 MB；React 18 UI · 四档画质 · 全屏 CODM 大厅） |
| 单文件网页版 · 2.3 预览版3 | `断层行动html 2.3预览版3.html`（约 12.3 MB；React 18 UI） |
| 包名 | `com.goldenhour.duanceng` |
| 应用名 | 断层行动 v2.2 |
| 版本 | 2.2 (versionCode 22) |
| 最低系统 | Android 7.0（API 24） |
| 目标系统 | Android 17（API 37） |
| 屏幕方向 | 横屏（sensorLandscape） |
| 签名 | 已用正式 keystore 签名（签名资料在本地 `_重要_不上传/`，不随仓库上传） |

> 历史版本（v1.0 / v1.5 / v1.7 / v2.0 / v2.1）的 HTML 和 APK 已按时间线整理在 [版本历史/README.md](版本历史/README.md)。

## 🎖️ 2.3 正式版 · CODM 化大厅 + 全链路修复（最新）

以 2.3 预览版3 为基线：全屏地图大厅、签到/设置/天气/军械库前置、真实战场地图预览、首次引导一次记忆、战术技能改名、军械库/开始/暂停/返回大厅导航修复；4 档画质 + SSAO/SSR/动态分辨率开关；修击杀栏重叠、成就 toast 顶撞分数、ADS 蓝框/准星、瞄具玻璃；内嵌贴图 1024 JPEG → 512 WebP，整体体积 **12.27 MB → 5.74 MB（-53%）**。

- 成品：`断层行动html 2.3正式版.html`（5.74 MB，单文件网页版）
- 交付说明：[2.3正式版-交付说明.md](2.3正式版-交付说明.md)
- 截图：`2.3正式版-截图/`
- 验证：主流程 / 首次引导 / 电影级设置 三套 CDP 自动化全部通过，0 JS error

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
├─ 宣传视频与图片/                  ← 发布片、苹果发布会版、分镜图与文案
├─ 发布素材-B站Toy/                 ← B站/Toy 申请文案、封面与配图
├─ AI学习/                           ← 视频学习记忆、逐字稿、土豆姐任务卡模板
├─ NOTES.md · AGENTS.md              ← 交接笔记 / 项目铁律（新会话先读 NOTES.md）
├─ v1.7~v2.2-交付说明.md · 项目结构说明.md
└─ icon_preview.png
```

> 本地另有 `_重要_不上传/`（签名密钥和密码）与 `_不重要_归档/`（构建缓存、开发截图、浏览器配置等），均不在 GitHub 仓库里。
