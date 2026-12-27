# NOTES — 《断层行动》交接笔记（新会话先读我）

> 用法：新会话第一句「**读 NOTES.md 继续**」。
> 上次更新：2026-12-27 09:30 (Asia/Shanghai) · 维护者 lead
> 当前 cwd：`D:\deh工作区` ｜ 项目根：`D:\onedrive\Desktop\DuanCengAction`

## 1. 一句话现状
《断层行动》单文件 3D 射击小游戏的 2.3 预览版三份 HTML 已交付；最新 **预览版 3 = React 18 UI 重写**。
微信「游戏开发 project1 (18)」群已发三版文件+说明；今早还让发过一条短简介（见待确认）。
上下文方法已落地（AGENTS.md / NOTES.md / dsh-ops / 子代理，见 §4）；2026-12-27 已整理并同步 GitHub。

## 2. 三份预览版（都在项目根）
| 版本 | 文件 | 大小 (B) | 方案 |
|---|---|---:|---|
| 预览版 1 | `断层行动html 2.3预览版1.html` | 12,266,076 | CODM 侧边栏 + 统一页面栈（另一分支） |
| 预览版 2 | `断层行动html 2.3预览版2.html` | 11,328,757 | 统一「全部功能」Hub（原 v2.3） |
| 预览版 3 | `断层行动html 2.3预览版3.html` | 12,275,934 | React 18 UI（原未编号 `2.3预览版`） |

- `2.3预览版3-交付说明.md`（React 版）/ `2.3预览版1-交付说明.md` / `2.3预览版2-交付说明.md`（原 v2.3）
- AI 学习：`AI学习/AI-视频学习-记忆.md` · `AI学习/AI-视频学习-转写/观看证明.md` · `AI学习/土豆姐-任务卡模板.md`
- 截图：`2.3预览版-截图/`、`v2.3-截图/`；微信群发送证据：`2.3预览版-微信群发送记录.md` + `2.3预览版-微信群发送记录/`
- GitHub: `jiahao-miao/duanceng-action` main；改名 commit `7458dfe9…`（v2.4→2.3预览版），此前 `5a271c05…`（React版）、`8431ad24…`（v2.3）
- 最新 React 版 SHA256 `8CBF1D87ECD77286B77EF3216EDF1B042FAC66FA545851C717A1E263FD743DE5`

## 3. 改代码的入口
- React 源码：`D:\AndroidProjects\_v24\ui\src\main.jsx`（+ `src/index.css`，`build.mjs`）
- 构建：cwd 到 `D:\AndroidProjects\_v24\ui`，跑 `node build.mjs` → dist/v24.js(≈909KB)+v24.css(≈15KB)
- 注入：`python D:\AndroidProjects\_v24\inject_v24.py` → 读项目根 `断层行动html 2.3预览版2.html` → 写 `_v24\v24.html`
- 再把 `_v24\v24.html` 复制成项目根 `断层行动html 2.3预览版3.html`
- 测试（CDP, Chrome headless）：`python D:\AndroidProjects\_v24\v24_test_a.py` / `v24_test_b.py`
  - 用 `?notut=1&debug=1`，要求 0 JS error；`_dev\test_v22_modes.py` 提供 CDP 封装
- 关键样式作用域：`#v24-root` / `body.v24-on` / `.v24-dlg`。已关 Tailwind preflight，手补 `--tw-*` 变量（否则 transform/gradient 失效）。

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
