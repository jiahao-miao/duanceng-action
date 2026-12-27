# NOTES — 《断层行动》交接笔记（新会话先读我）

> 用法：新会话第一句「**读 NOTES.md 继续**」。
> 上次更新：2026-12-27 22:50 (Asia/Shanghai) · 维护者 lead
> 当前 cwd：`D:\deh工作区` ｜ 项目根：`D:\onedrive\Desktop\DuanCengAction`

## 1. 一句话现状
《断层行动》单文件 3D 射击小游戏的 **2.3 正式版（第二轮 · 真浏览器复审版）已完成并同步 GitHub**（同一版本名，不叫 2.4；最新文件 `断层行动html 2.3正式版.html`，**5,535,161 B / 5.54 MB**）。
第二轮由 8 个 bot 分工落地；随后 4 个 bot（qa/style/modes/input）+ lead 真浏览器复审，修了结算裁切、React 大厅 Enter/1-2 失效、首次成就 toast 无底板、SND 的 C4 白板/banner/CT Bot 不拆包/CT 奖金结算、画质默认不一致、右栏折叠、模式名截断等；最终 `tests_v2` 8 套 **204 项 ALL PASS**。2.3 正式版宣传片（150s 手绘 + 84s 苹果发布会版）已于 22:33 成片。
微信「游戏开发 project1 (18)」群已发三版文件+说明；今早还让发过一条短简介（见待确认）。
上下文方法已落地（AGENTS.md / NOTES.md / dsh-ops / 子代理，见 §4）；2026-12-27 已整理并同步 GitHub。

## 2. 版本一览（都在项目根）
| 版本 | 文件 | 大小 (B) | 方案 |
|---|---|---:|---|
| 预览版 1 | `断层行动html 2.3预览版1.html` | 12,266,076 | CODM 侧边栏 + 统一页面栈（另一分支） |
| 预览版 2 | `断层行动html 2.3预览版2.html` | 11,328,757 | 统一「全部功能」Hub（原 v2.3） |
| **正式版（第二轮 · 复审修复）** | `断层行动html 2.3正式版.html` | **5,535,161** | **5 模式+CS 风 SND+干员大厅+商店中心+新教学+5 图加密/跳台；复审修结算/键盘/成就toast/SND/画质/UI** |
| 预览版 3 | `断层行动html 2.3预览版3.html` | 12,275,934 | React 18 UI（原未编号 `2.3预览版`） |

- **`2.3正式版-交付说明.md`（最新，含逐条反馈/体积/验收）** / `2.3预览版3-交付说明.md` / `2.3预览版1-交付说明.md` / `2.3预览版2-交付说明.md`
- 正式版截图：`2.3正式版-截图/`（11 张）
- AI 学习：`AI学习/AI-视频学习-记忆.md` · `AI学习/AI-视频学习-转写/观看证明.md` · `AI学习/土豆姐-任务卡模板.md`
- 截图：`2.3预览版-截图/`、`v2.3-截图/`；微信群发送证据：`2.3预览版-微信群发送记录.md` + `2.3预览版-微信群发送记录/`
- GitHub: `jiahao-miao/duanceng-action` main；改名 commit `7458dfe9…`（v2.4→2.3预览版），此前 `5a271c05…`（React版）、`8431ad24…`（v2.3）
- 预览版3 SHA256 `8CBF1D87ECD77286B77EF3216EDF1B042FAC66FA545851C717A1E263FD743DE5`
- 2.3 正式版（第二轮 · 复审修复）SHA256 `9DAA718AC470B299ED80FC9D881E545050709806320ACAD214F68CEBB2001FAC`（复审前 `FECBCEE3…` 归档到 `_不重要_归档\2.3正式版-第二轮-复审前-20261227\`；第一轮 `F6072617…` 归档到 `_不重要_归档\2.3正式版-第一轮-20261227\`）
- 成品截图：`2.3正式版-截图\`（19 张，含结算/成就 toast/SND banner/1600）；交付说明 `2.3正式版-交付说明.md`

## 3. 改代码的入口
- **2.3 正式版源码：`D:\AndroidProjects\_v25`**（`blocks/*.jsx` 拼 `ui\src\main.jsx`；`ui\src\previews.js` 5 张地图预览；`v25_final.css`）
- 构建：`python D:\AndroidProjects\_v25\build_main.py` → 在 `_v25\ui` 下 `node build.mjs` → `python D:\AndroidProjects\_v25\inject_v25.py` → `_v25\v25final.html`（贴图 512 WebP 缓存 `tex_webp_cache.json`）；`V25_OUT=spikes\xxx\out.html` 可输出到别处
- `_v25\ui\node_modules` 是指向 `_v24\ui\node_modules` 的 junction（cp 会破坏 pnpm 链接，别直接复制依赖）
- 基线：`_v25\base.html` = 归档的 `_不重要_归档` 原始 v2.3（无 React）；旧 `_v24\inject_v24.py` 的基线路径已失效，不要直接跑
- 测试（CDP, Chrome headless，**第二轮 gate**）：`python D:\AndroidProjects\_v25\tests_v2\run_all.py`（8 套：lobby/shop/modes/tutorial/visual/maps/regression/r2fix；204 项）；也可 `--only modes`。第一轮 `test_onboard.py` 旧教学断言已退场；`test_v25.py`/`test_q4.py` 保留作旧文案旁证但非本轮 gate
  - 用 `?notut=1&debug=1`（引导专项不带 notut）；要求 0 JS error；`_dev\test_v22_modes.py` 提供 CDP 封装；`tests_v2\shots\` 是最终截图，`reports\tests_v2_FINAL.log` 是最终全套日志
- 引擎补丁：`_v25\patches\*.py`（05_loadout_api / 10_shop / 20_input / 30_map / 40_modes），`inject_v25.py` 第 9.5 步自动 apply；各 bot 报告和 spike 在 `_v25\reports\`、`_v25\spikes\`
- 预览版3 源码仍在 `_v24`（保留不动）
- 关键样式作用域：`#v24-root` / `body.v24-on` / `.v24-dlg`。已关 Tailwind preflight，手补 `--tw-*` 变量（否则 transform/gradient 失效）。

## 3.5 2.3 正式版 · 第一轮（2026-12-27 11:40，已归档）
- 文件：`断层行动html 2.3正式版.html`（5,740,576 B；由 `_v25\v25final.html` 复制）
- 对照：`2.3正式版-交付说明.md` 逐条对应用户吐槽；`2.3正式版-截图/` 11 张
- 核心改动：全屏地图大厅+真实地图预览、签到/设置/天气/军械库/开始外置、首次引导记忆、战术技能改名、军械库/开始/暂停三键/返回大厅全部修好、击杀栏合并、成就 toast 移出顶部、ADS 镜片透明/缩小/放大/隐藏准星、画质4档、SSAO/SSR/动态分辨率开关、动态分辨率默认关、SSR 默认关、38 张贴图 1024 JPEG→512 WebP。
- 验收：三套 CDP 全 PASS 0 JS error；1600×900 / 1920×1080 全屏无溢出。
- 体积：12.28M→5.74M（-53.2%）；主脚本 9.57M→2.96M（-69%）；内嵌图数据 9.15M→2.62M（-71%）。
- 诚实说明：纯逻辑代码没有砍 50%（功能保留）；headless 冷启动中位 11.02→11.27s 基本持平，不吹「提速100%」；墙/地闪动无头复现不稳，已关动态分辨率+SSR默认、调 shadow bias、贴图降采样，待真机体感。
- GitHub：已同步 2.3 正式版（main 最新 commit）；百度网盘 / 微信群未发。本会话已关闭 DSH 内置自动电脑操作（`ui-cua.enabled=false`），CUA 工具已不可用。

## 3.6 2.3 正式版 · 第二轮（2026-12-27 15:30，复审前基线）
- 成品：`断层行动html 2.3正式版.html`（5,528,638 B；SHA256 `FECBCEE36F3BFDD524526C0AFA560B72DCBDE91AE6072A09E78C65CA82A24048`）；第一轮已归档 `_不重要_归档\2.3正式版-第一轮-20261227\`
- 8 个 bot：modes-bot / shop-bot / map-bot / input-bot / lobby-bot / tutorial-bot / qa-bot / style-bot；报告 `reports\modes.md`、`shop_armory.md`、`maps_physics.md`、`input_visual.md`、`lobby_ui.md`、`tutorial.md`、`qa_plan.md`、`qa_audit.md`、`style_research.md`
- 大厅：取消地图大预览，中央真实士兵模型干员展示位；左 5 模式；右军械库+商店/主副武器/终极技能 4 选 1/连杀 6 选 3；战术技能留在中央下方；商店中心收拢商店/生涯/精通/成就/排行
- 模式：只留团队死斗/据点争夺/搜索与摧毁/自由混战/枪战升级；SND 重做 CT/T、A/B 双点、C4 模型、长按 E 装 3.2s/拆 5s、无回合内复活、先胜 4、简化经济 1–8 买枪；hotel zones 补齐；删模式玩家入口清理
- 商店：头像框/称号在旧资料区+React 顶栏头像描边可见；6 款商店迷彩必须购买（含「猩红·赤红闪电」），`GAME.setCamo/selectWeapon` 守卫；重复购买幂等；军械库 14 把全显示，未解锁锁定不可点/不可改；7 把无获取途径的枪永远锁定（已告知用户）
- 地图：5 图全改。尺寸/障碍：harbor 75→70（100→164）、desert 80→77.5（146→210）、snow 75→72.5（104→156）、hotel 36（96→124）、nuketown 40（45→91）；跳跃初速 6.5→7.0，`collidePoint/moveEntity` 支持 feetY，下落顶面支撑，可站上/走下 0.92~0.96→1.76~1.88 两段高台
- 输入/视觉：mouse movement 尖峰过滤（260 底线/1000 单事件/3000 硬丢+连续高速自适应）、pointer lock 重锁 90ms 静默+丢首帧、轮盘开禁视角、yaw/heading 规整；纹理三线性/aniso16（移动 8/低画质 1）、37~38 个贴地材质 polygonOffset
- 教学：新 React 6 步 `blocks/tutorial.jsx`，`fdc-v25-tutorial-v2-done`；首次引导/?帮助的“开始新手教学”打开新教程，旧 `#v21c-tutorial` 不自动不入口
- 验收：`tests_v2\run_all.py` 最终全套 **183 PASS / 0 FAIL / 0 JS error**（lobby 22、shop 31、modes 27、tutorial 20、visual 15、maps 33、regression 35），work SHA256 前后均为 `fecbcee3…`；最终日志 `reports\tests_v2_FINAL.log`。各 bot 自测另有 modes 35、shop 68+9+39、input 54、lobby 59、tutorial 65、map 5 图两段跳全 PASS
- 诚实限制：真机 GPU 的贴图闪动/手感未验证（headless SwiftShader 只能验证参数/逻辑）；SND 是 CS 风简化版（无 MR12/半场换边/B 键买枪/拆弹器/C4 掉落，SND 未禁用终极/连杀）；hotel/nuketown 尺寸未再缩（小图只加密）；大厅地图小卡/背景预览图仍是第一轮图；1256 高下右栏连杀需滚约 140px；旧模式引擎代码保留但不可达；未做 APK、未发百度网盘/微信
- GitHub：本轮已同步（main 最新 commit，提交说明见 GitHub）；第一轮说明/截图只留本地归档，Git 历史保留

## 3.7 2.3 正式版 · 第二轮真浏览器复审（2026-12-27 17:20，最新）
- 成品：`断层行动html 2.3正式版.html`（5,535,161 B；SHA256 `9DAA718AC470B299ED80FC9D881E545050709806320ACAD214F68CEBB2001FAC`）；复审前版本 + 截图归档 `_不重要_归档\2.3正式版-第二轮-复审前-20261227\`
- 复审依据：用户要求重读学习笔记/提示词资料；采用 UI UX Pro Max / Taste Skill / Impeccable / Emil Kowalski 规则（文本不裁切、对比度、焦点/禁用、无 emoji 图标、distill 去重复、占位开发文案）。
- 复审 bot 报告：`reports\playtest_r2.md`（qa，389s+真实键鼠）、`reports\ui_audit_r2.md`（style，190 行）、`reports\modes_r2_fix.md`（modes）、`reports\input_visual_r2.md`（input）
- 修复清单（真浏览器实证）：
  1. 结算面板 1256×621 溢出裁切 → CSS max-height/滚动/矮屏压缩/sticky 按钮；真实 25 杀 FFA 面板 484 高全入屏。
  2. 结算 `#exp-toast`「对局奖励 +CP」盖按钮 → 结算时右上角定位；实测不重叠。
  3. 结算统计重复/平局 eyebrow → 隐藏 `.a-result-bars`；eyebrow 按 winner 显示 MISSION COMPLETE/FAILED/ENDED。
  4. **React 大厅 Enter 不开始、1/2 不切战术技能** → App useEffect 接管三键 + 鼠标点按钮后 blur；真实 CDP 键验证。
  5. 首次成就 toast 无底板 → `ensureToastLayer()` 调 `injectStyle()`；游戏内移到右上 top262/right22（body.playing），实测截图 `17`。
  6. 无存档画质引擎 Q3 / 面板高清 → 引擎回退改 2；`50_visual_fixes.py`。
  7. 1256 右栏连杀被折叠 → 去冗余说明、压缩卡片/按钮，6 个连杀全部可见。
  8. 模式英文截断 → 短码 TDM/DOM/S&D/FFA/GG；无截断。
  9. 开始按钮 hover/切角按钮焦点环/禁用光标 → CSS；开发文案（干员位/商店中心/footer）改玩家语言；emoji 装备图标隐藏、zinc 对比提亮、模式卡 max-h 112→92。
  10. SND 复审（`45_modes_r2.py`）：C4 大标签改小铭牌、banner 动态排 HUD 下方、CT Bot 回防拆包（A/B 点实测）、CT 玩家奖金按 playerSide、CT 结算/生涯口径修；modes gate 27/27、其自测 25 项 PASS。
  11. 鼠标过滤门槛 260→420px（627/5000 仍丢；300 不再误丢）；`r2fix` 验证。
  12. QA 脚本假阳性修正：商店 5 页按弹层标题（ARMORY STORE/SERVICE RECORD/MASTERY/ACHIEVEMENTS/LEADERBOARD）判定；模式规则 JS 包 IIFE；SND 拆包/清场/文案；测试本身也在本轮被审。
- 验收：`tests_v2\run_all.py` **8 套 204 PASS / 0 FAIL / 0 JS error**（lobby 27、shop 31、modes 27、tutorial 20、visual 15、maps 33、regression 35、r2fix 16）；最终日志 `reports\tests_v2_FINAL_R4.log`；`work sha256=9daa718a…`。
- 诚实限制：headless 拒 pointer lock；input-bot 用真 GPU（Intel Iris Xe/D3D11，宿主 1.2fps）确认 WebGL2/纹理/polygonOffset，但无法验时域闪烁/真手感；非 debug 真实 CDP 键鼠已验 WASD/开火/ADS/换弹/载具/轮盘/暂停。老军械库 lime 皮肤+45 处 <11px、旧 HUD 8–10px、小教程微字未全套重做；其余同 3.6（SND 简化、小图尺寸、7 锁枪、旧预览图、无 APK）。
- GitHub：已同步（main 最新 commit）。

## 3.8 2.3 正式版宣传片（2026-12-27 22:45，最新）
- 要求：用户「我要宣传片（要求和上次一样。）脚本自己想」→ 按 v2.2 两版规格重做，脚本自写，不介绍 APK、无 Claude 标识、中文为主。
- 两版规格：1920×1080 / 30fps / H.264 High / yuv420p / AAC 192k / 44.1k stereo / 中英双语字幕 / 无旁白 / 原创程序化 BGM。
  - 手绘发布片：`宣传视频与图片\断层行动-发布片-2.3正式版-1080p.mp4`，150.00s，25,355,111 B，SHA256 `6f8be17b8ccc4490f494839db57763b95c826cdbb040d29a9761af2367cf0b4c`；BGM `mix5.wav`。
  - 苹果发布会版：`宣传视频与图片\断层行动-苹果发布会版-2.3正式版-1080p.mp4`，84.00s，11,130,914 B，SHA256 `fe4f691a61dc6e29bd0e959ff8cdd1220635a13d008a525ba9785981af8550e9`；BGM `mix6.wav`。
  - 封面：`断层行动-2.3正式版-封面-手绘-1146x717.png` / `-1920x1200.png` / `断层行动-2.3正式版-封面-苹果-1920x1080.png`。
  - 联系表：`断层行动-2.3正式版-发布片-分镜联系表.png`（28 帧）/ `断层行动-2.3正式版-苹果发布会版-分镜联系表.png`（26 帧）。
- 文档：`宣传视频与图片\断层行动-2.3正式版-宣传片-脚本.md`、`-宣传片-B站发布文案.md`、`-苹果发布会版-说明.md`、`-宣传片-自检记录.md`。
- 内容：5.5 MB 单文件；5 模式；5 图 +254 掩体（实测 745 总障碍）；4 档画质；53 成就；新教学/商店中心/干员大厅；8 bots + 204 项验收；SND CS 风。
- 制作：前 v2.2 的 `_promo` 工程复制为 `_promo23`，两版时间轴/字幕重写；实机素材用最终 2.3 以 CDP 1920×1080 重拍（大厅、商店、设置、教学、5 图干净图、高台、SND 准备/拆包）。分段并行渲染 6+5 段，合入原配乐；手绘 G 删除未核实的“7 大分类/共 9620 CP”后重渲第 2/3 段；抽 28/26 帧成片联系表 + 所有切点前后帧复检；ffmpeg -i 校验规格。
- 数字核对：254 = harbor 64 + desert 64 + snow 52 + hotel 28 + nuketown 46（`reports\maps_physics.md`）；53 在最终 HTML；204 在 `tests_v2_FINAL_R4.log`；5.5 MB 与 SHA 来自根成品。
- 诚实限制：画面为实机截图+动效排版，不是真实操作录屏（与上次一致）；地图/画质图为展示隐藏 HUD/枪模/包点盘；成就/生涯/天气沿用旧面板截图；BGM 沿用同系列原曲、未重新作曲；无旁白；未做竖屏版。
- GitHub：本轮宣传片与文档已同步（见 main 最新 commit）；B 站尚未上传（由用户操作）。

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
- 2.3 正式版（第二轮 · 真浏览器复审版）：GitHub 已同步；待用户真机试玩确认（尤其 pointer lock 转视角/贴图时域闪动、SND 节奏、真机 GPU 帧率）；APK 未做，用户说之后再考虑；如需可再传百度网盘 / 发微信群。
- 2.3 正式版宣传片两版已成片（手绘 150s / 苹果 84s），文件在 `宣传视频与图片\`；待用户确认/上传 B 站。需要竖屏、全新 BGM 或更短版本可再做。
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
- 第二轮 QA 教训：测试脚本也必须有真实性审查——商店要走「大厅商店按钮→商店中心卡→旧商店」，不能直接对商店中心商品点购买；modes 规则 JS 要包 IIFE（`return` 不能裸跑）；SND 拆包要切 CT/等装包/清场，且 HUD 文案实际是「CT 正在拆包 x/5s」不是「拆包中」；地图验收用固定平台点，不要场景随机扫。
- 复审教训：`open_shop_entry` 的「排行榜」曾靠背景大厅文字假通过，改短 footer 后暴露——判定弹层必须用弹层自己的标题；`#v21ach-style` 只在开成就面板时注入，首次 toast 会裸奔；纯 debug 的 `lockPointer()` 被禁用，真 pointer lock 要用不带 debug 的 URL；React 大厅盖住旧大厅后，所有依赖旧 lobby 可见性的键盘快捷键都要在 React 层重接。
- 宣传片教训：`GAME.gunRig.visible=false` 会被同步逻辑写回，截干净图要缩放+隐藏子网格；PIL 字体 anchor 的 y 是 top，数字与说明标签需按 textbbox 算实际 ink 区间；片中文案数字必须回到源码/报告核实（本轮删掉了无法核实的 9620 CP）。

- 2026-12-27 整理：21 个文件与远端只差 CRLF（内容相同）→ **没上传**，避免噪音；`local.properties` 被 gitignore 不上传；`2.3预览版-微信群发送记录*` 因含私人聊天截图留本地；B站素材封面与 Toy 配图里有一组原有重复（保留，属素材包）。
