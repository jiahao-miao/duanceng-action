# NOTES — 《断层行动》交接笔记（新会话先读我）

> 用法：新会话第一句「**读 NOTES.md 继续**」。
> 上次更新：2026-12-27 11:40 (Asia/Shanghai) · 维护者 lead
> 当前 cwd：`D:\deh工作区` ｜ 项目根：`D:\onedrive\Desktop\DuanCengAction`

## 1. 一句话现状
《断层行动》单文件 3D 射击小游戏的 **2.3 正式版已完成并同步 GitHub**（基于预览版3 React 18 UI；最新文件 `断层行动html 2.3正式版.html`，5.74MB）。
微信「游戏开发 project1 (18)」群已发三版文件+说明；今早还让发过一条短简介（见待确认）。
上下文方法已落地（AGENTS.md / NOTES.md / dsh-ops / 子代理，见 §4）；2026-12-27 已整理并同步 GitHub。

## 2. 版本一览（都在项目根）
| 版本 | 文件 | 大小 (B) | 方案 |
|---|---|---:|---|
| 预览版 1 | `断层行动html 2.3预览版1.html` | 12,266,076 | CODM 侧边栏 + 统一页面栈（另一分支） |
| 预览版 2 | `断层行动html 2.3预览版2.html` | 11,328,757 | 统一「全部功能」Hub（原 v2.3） |
| **正式版** | `断层行动html 2.3正式版.html` | 5,740,576 | **基于预览版3；CODM 化全屏大厅+导航/ADS/HUD修复+4档设置+贴图WebP瘦身** |
| 预览版 3 | `断层行动html 2.3预览版3.html` | 12,275,934 | React 18 UI（原未编号 `2.3预览版`） |

- **`2.3正式版-交付说明.md`（最新，含逐条反馈/体积/验收）** / `2.3预览版3-交付说明.md` / `2.3预览版1-交付说明.md` / `2.3预览版2-交付说明.md`
- 正式版截图：`2.3正式版-截图/`（11 张）
- AI 学习：`AI学习/AI-视频学习-记忆.md` · `AI学习/AI-视频学习-转写/观看证明.md` · `AI学习/土豆姐-任务卡模板.md`
- 截图：`2.3预览版-截图/`、`v2.3-截图/`；微信群发送证据：`2.3预览版-微信群发送记录.md` + `2.3预览版-微信群发送记录/`
- GitHub: `jiahao-miao/duanceng-action` main；改名 commit `7458dfe9…`（v2.4→2.3预览版），此前 `5a271c05…`（React版）、`8431ad24…`（v2.3）
- 预览版3 SHA256 `8CBF1D87ECD77286B77EF3216EDF1B042FAC66FA545851C717A1E263FD743DE5`
- 2.3 正式版 SHA256 `F607261764ED5BB176D8A13AF7AC265996C3C4F6D212798586E33F91409A6F09`

## 3. 改代码的入口
- **2.3 正式版源码：`D:\AndroidProjects\_v25`**（`blocks/*.jsx` 拼 `ui\src\main.jsx`；`ui\src\previews.js` 5 张地图预览；`v25_final.css`）
- 构建：`python D:\AndroidProjects\_v25\build_main.py` → `node D:\AndroidProjects\_v25\ui\build.mjs` → `python D:\AndroidProjects\_v25\inject_v25.py` → `_v25\v25final.html`（贴图 512 WebP 缓存 `tex_webp_cache.json`）
- `_v25\ui\node_modules` 是指向 `_v24\ui\node_modules` 的 junction（cp 会破坏 pnpm 链接，别直接复制依赖）
- 基线：`_v25\base.html` = 归档的 `_不重要_归档` 原始 v2.3（无 React）；旧 `_v24\inject_v24.py` 的基线路径已失效，不要直接跑
- 测试（CDP, Chrome headless）：`python D:\AndroidProjects\_v25\test_v25.py` / `test_onboard.py` / `test_q4.py`；`_v25\bench.py` 为体积/启动基准
  - 用 `?notut=1&debug=1`（引导专项不带 notut）；要求 0 JS error；`_dev\test_v22_modes.py` 提供 CDP 封装
- 预览版3 源码仍在 `_v24`（保留不动）
- 关键样式作用域：`#v24-root` / `body.v24-on` / `.v24-dlg`。已关 Tailwind preflight，手补 `--tw-*` 变量（否则 transform/gradient 失效）。

## 3.5 2.3 正式版（2026-12-27 11:40，最新）
- 文件：`断层行动html 2.3正式版.html`（5,740,576 B；由 `_v25\v25final.html` 复制）
- 对照：`2.3正式版-交付说明.md` 逐条对应用户吐槽；`2.3正式版-截图/` 11 张
- 核心改动：全屏地图大厅+真实地图预览、签到/设置/天气/军械库/开始外置、首次引导记忆、战术技能改名、军械库/开始/暂停三键/返回大厅全部修好、击杀栏合并、成就 toast 移出顶部、ADS 镜片透明/缩小/放大/隐藏准星、画质4档、SSAO/SSR/动态分辨率开关、动态分辨率默认关、SSR 默认关、38 张贴图 1024 JPEG→512 WebP。
- 验收：三套 CDP 全 PASS 0 JS error；1600×900 / 1920×1080 全屏无溢出。
- 体积：12.28M→5.74M（-53.2%）；主脚本 9.57M→2.96M（-69%）；内嵌图数据 9.15M→2.62M（-71%）。
- 诚实说明：纯逻辑代码没有砍 50%（功能保留）；headless 冷启动中位 11.02→11.27s 基本持平，不吹「提速100%」；墙/地闪动无头复现不稳，已关动态分辨率+SSR默认、调 shadow bias、贴图降采样，待真机体感。
- GitHub：已同步 2.3 正式版（main 最新 commit）；百度网盘 / 微信群未发。本会话已关闭 DSH 内置自动电脑操作（`ui-cua.enabled=false`），CUA 工具已不可用。

## 4. 最近做过的事
- 12-26 23:49–23:50 用本机微信向「游戏开发 project1 (18)」发解释长文+预览版1/2/3 三个 HTML（均显示「微信电脑版」）。
- 12-27 08:07 左右发过一条短简介（《断层行动》是一款…最新 2.3 预览版 3 欢迎试玩～）；**点了发送，但之后 C 盘满截图失败，未确认**（可查微信窗口）。
- 12-27 00:00–00:59：6 条视频完整看完（ASR/OCR），笔记 `AI学习/AI-视频学习-记忆.md`，逐字稿 `AI学习/AI-视频学习-转写/`。
- 12-27 09:10–09:30：✅ 落地 AGENTS.md + NOTES.md（cwd 和项目根各一份）。
  - ✅ 实测 `dsh-agent-instructions` 自动注入：新一轮消息出现 `<system-reminder> … Instructions from: AGENTS.md`（1827 B）。以后每个新会话都会自动读到。
  - ✅ 装好 `dsh-ops@0.5.11`（DSH 0.3.0-rc.4 兼容）。工具列表变为 `ops_*`：ops_bash / ops_inspect_local_file / ops_glob / ops_grep / ops_discover_tools。实测 ops_inspect 读本文件、ops_glob 找到 3 个 md。
  - ✅ 子代理 notes-fresh-check（全新上下文）只读 NOTES/AGENTS/README 就答出最新预览版3、三版方案和待办 → 交接验证通过。

- 12-27 09:26–09:30：🧹 整理并同步 GitHub：
  - 2.3 预览版1/2/3 为唯一正式名；`断层行动html v2.3.html`、未编号 `断层行动html 2.3预览版.html` 的重复副本移进 `_不重要_归档/重复旧名-20261227/`。
  - 交付说明改名：`2.3预览版1-交付说明.md` / `2.3预览版2-交付说明.md`（原 v2.3）/ `2.3预览版3-交付说明.md`（原未编号）。
  - 新建 `AI学习/`：记忆 + 逐字稿 + 土豆姐任务卡模板。
  - README 基于远端最新版更新；`.gitignore` 追加「微信群发送记录/」不上传（含私人聊天截图）。
  - GitHub 已推送整理 commit（见 GitHub main 最新提交）。

## 5. 下一步 / 待确认
- 2.3 正式版：GitHub 已同步；待用户真机试玩确认（尤其闪动/枪模/帧率体感）；如需可再传百度网盘 / 发微信群。
0. 2026-12-27 整理 + 上传已完成（详见 commit message）。
1. 微信短简介是否发出：当时点过发送（dispatched true）但 C 盘满没截到图。微信已自动更新并重新登录（窗口 1838576，1498×1089；当前打开「游戏开发_project1 (18)」群），但滚屏被 USER_ACTIVE 拦下，仍未确认那条简介；**没有重发**。
2. 回归：以后每次收工更新本文件；新会话第一句「读 NOTES.md 继续」。
3. 若想要更多省上下文：探索 dsh-ops 的渐进式工具（ops_discover_tools）与 PTC（run_code）。

## 6. 坑
- C 盘多次被占满：截图/临时文件要小心；清掉过我们自己的 attachment 缓存（2026-12-26 20:00 后 79 files 29MB）。
- 安装 dsh-ops 时有一条 `dsh-better-sidebar` import 警告（ERR_PACKAGE_PATH_NOT_EXPORTED）——不挡 ops 工具生效；若侧边栏不见了要留意。
- 带空格的路径要加引号（例如 `D:\deepseek h\...`）。
- 很多 md 里的旧名字：v2.4 是旧称，已统一改「2.3 预览版」；v2.3 原版仍保留。
- 对话久了上下文会「烂」：换任务就开新会话；先读本文件；细节看对应文档，别把所有全文贴进来。

- 2026-12-27 整理：21 个文件与远端只差 CRLF（内容相同）→ **没上传**，避免噪音；`local.properties` 被 gitignore 不上传；`2.3预览版-微信群发送记录*` 因含私人聊天截图留本地；B站素材封面与 Toy 配图里有一组原有重复（保留，属素材包）。
