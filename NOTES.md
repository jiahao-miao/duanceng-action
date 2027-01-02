# NOTES — 《断层行动》交接笔记（新会话先读我）

> 用法：新会话第一句「**读 NOTES.md 继续**」。
> 上次更新：2027-01-02 19:35 (Asia/Shanghai) · 维护者 lead
> 当前 cwd：`D:\deh工作区` ｜ 项目根：`D:\onedrive\Desktop\DuanCengAction`

## 1. 一句话现状
《断层行动》单文件 3D 射击小游戏的 2.3 正式版已归档为稳定基线；**2.4 Beta 1（2027-01-02）已产出首版可玩 HTML（见 §3.11）**，2.3 正式版仍是原文件未被改动（稳定文件 `断层行动html 2.3正式版.html`，5,535,161 B / 5.54 MB，未改动）。
第二轮由 8 个 bot 分工落地；随后 4 个 bot（qa/style/modes/input）+ lead 真浏览器复审，修了结算裁切、React 大厅 Enter/1-2 失效、首次成就 toast 无底板、SND 的 C4 白板/banner/CT Bot 不拆包/CT 奖金结算、画质默认不一致、右栏折叠、模式名截断等；最终 `tests_v2` 8 套 **204 项 ALL PASS**。2.3 正式版宣传片上一版（150s 手绘 + 84s 苹果发布会版）因“与 v2.2 太像、沿用旧 BGM”被否；2026-12-28 曾整体重做为 91.2s 暗黑 HUD/phonk 新版本发布会片；2027-01-02 先重做“逐项专属图版”v3（88 图位零重复），随后用户继续指出“标题和图对不上、没有目的性”，又整体重做为证据板版 v4（21 板 / 97 张唯一源图，每个小标题只展示自己的证据，见 §3.10）；初版和 v3 均已归档。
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

## 3.8 2.3 正式版新版本发布会宣传片（2026-12-28 初版，已归档）
- 用户反馈上一版 150s 手绘 + 84s 苹果发布会版“和 v2.2 太像、沿用旧 BGM”，要求整片与封面重做、换更劲爆音乐、按音乐卡点、用提示词文件夹。旧版已移入本地 `_不重要_归档\2.3宣传片-手绘与苹果版-20261228\`（GitHub 历史保留）。
- 方案：91.2s 暗黑战术 HUD/phonk 卡点发布会片。提示词：`X5_卡点素材剪辑` 做主骨架 + `V8_赛博朋克界面` HUD 皮，参考 `M7` 节拍原则与 `X30` 预告片结构。外部效果研究：17173 高燃剪辑、editsmaker edits-tricks、shv63/phonk-edit。
- 成片：`宣传视频与图片\断层行动-2.3正式版-新版本发布会-1080p.mp4`，91.20s，1920×1080 / 30fps / H.264 High + AAC 193k / 37,433,363 B；SHA256 `42d5cdc22196425f04734d78d43290368618a4bd994661a22894fc98693a9e5d`。
- 音乐：Metaphonk — Alex-Productions（Free Stock Music，CC BY 3.0，非原创）；从原曲 0.16s 起截取 88.0s + 3.2s 原创 stinger，叠加原创 SFX；150 BPM，拍 0.4s；drop 12.8s / break 51.2s / drop2 62.4s / 片尾 88.0s。成片 mean -14.4 dB / peak -0.5 dB；0 decode error；2736 帧。
- 封面：`断层行动-2.3正式版-新版本发布会-封面-1146x717.png`（422,394 B，SHA256 `eadf42b3…`）/ `-1920x1200.png`（660,344 B）/ `-1920x1080.png`（599,510 B）；`断层行动-2.3正式版-新版本发布会-分镜联系表.png`（成片抽 32 帧，带时间码）。
- 文档：`宣传视频与图片\断层行动-2.3正式版-新版本发布会-脚本.md`、`-B站发布文案.md`、`-自检与音乐许可.md`。
- 制作：源工程 `D:\AndroidProjects\_promo23\launch`（`launch_core.py` / `make_launch23.py` / `make_audio_launch.py` / `make_cover_launch.py`）。3 段 × 912 帧并行渲染（内存紧张，3 段）；ffmpeg 无损 concat + 混音 + faststart。
- 内容：5 模式；5 图 +254 掩体（总 745）；三张大图缩小；可跳高台；4 档画质 SSAO/SSR/动态分辨率；53 成就；6 步 React 教学；商店中心 5 入口/到账；军械库 14 枪未解锁不可点；204 项验收 0 JS error；8 AI 子代理 + 4 复审 bot。无 v2.4、无 APK、无 9620 CP、无 Claude 吉祥物。
- 视觉：暗黑青黑 + 金色主强调 + 青色 HUD + 红警；巨型 Impact/思源黑标题；逐拍硬切；底鼓 zoom；军鼓 RGB split；重拍白闪/抖动；故障切片；终端修复日志；8 节点图；204 数字滚动；UI 截图统一右侧 LIVE UI 面板；片尾 CTA/署名。双语字幕 31 条覆盖 0.8–88.0s。
- 预览修正：标题按真实 textbbox 排；取消全屏 UI 压标题，改右侧面板；标题卡/片头/片尾背景裁到干员 + 暗幕；封面 S&D 标签/面板重排。
- 已知限制：画面为最终 2.3 实机截图 + 程序化动效，不是真实操作录屏；部分旧 v21 面板（成就/签到/天气）沿用；未做竖屏/30s 短版；含快速白闪，简介已加警告。
- 旧版归档：`_不重要_归档\2.3宣传片-手绘与苹果版-20261228\`（150s/84s 旧片、3 张旧封面、2 张旧联系表、4 份旧文档 + 说明.txt）。
- GitHub：本轮新片/封面/联系表/文档已同步，旧 2.3 手绘/苹果文件从 main 删除（历史保留）；README/NOTES 已更新。

## 3.9 2.3 正式版新版本发布会宣传片 · 逐项专属图版 v3（2027-01-02，已归档）
- 用户反馈初版“多张图片重复，每个介绍的东西要有自己独特照片”。初版 96 个图文镜头只用 20 个图片文件，`lobby_1920.png` 最多复用 14 次。
- 审计：新版 88 个图片位 = 88 个唯一文件；`audit_assets()` used=88 / unique=88 / dup=0 / missing=0；88 个最终图片 SHA256 全不同。D1 48 镜头 = 47 图 + 1 纯文字；D2 48 镜头 = 35 图 + 13 纯文字；片头 3 图 + break 2 图 + 片尾 1 图。五模式拼图用 5 张独占模式卡（`g_modecard_*`），源照片共 92 张全部不同。逐项清单 `宣传视频与图片\断层行动-2.3正式版-新版本发布会-逐项配图清单.md`。
- 成片：`宣传视频与图片\断层行动-2.3正式版-新版本发布会-1080p.mp4`，91.20s，36,894,279 B，SHA256 `ad0b96d61a360e5ce4e99556ca09a68d6bd07fa1f0e6a8dfdf2aacd30ce78749`；2 段×1368 帧渲染；mean -14.4 dB / peak -0.5 dB；0 decode error。
- 新封面：`...-封面-1146x717.png`（435,090 B，SHA256 `9f52bfc2…`）、`-1920x1200.png`（681,331 B）、`-1920x1080.png`（620,882 B）；只用片中未使用的 `raw_lobby_A_modes` + `cand_snd_site_desert`，封面/片中零撞图。联系表：成片抽 32 帧。
- 修正：五模式拼图（FFA 模式卡重拍）；终极/连杀 focus 右移取全；军械库列表提亮+取景；锁定镜头拉到 toast；画质 8 状态独立截屏；原“作战手册”截图实际只见大厅→改教学第 2 步“随时可重看”；按键布局取景含标题/控件；旧图仅 `frame_bought_1256.png`（头像框）与 `armory_crimson_1256.png`（猩红）各用一次。
- 素材：新拍 80+ 张（大厅 9 态、军械库、商店六页、设置 8 态、签到/天气/灵敏度/布局/教学/每日行动、SND 16、地图净图/高台、D2 SND/地图/模式/动作/蒙太奇）；原始在 `_promo23\launch\assets_raw`，最终 88 张在 `assets_unique`；源脚本 `make_launch23_unique.py` / `prepare_assets_unique.py` / `cap_*.py`。
- 文档：`...-脚本.md`、`-B站发布文案.md`、`-自检与音乐许可.md`、`-逐项配图清单.md`；README 已更新。
- 旧版归档：初版 91.2s（SHA256 `42d5cdc2…`）及旧封面/联系表/文档 → `_不重要_归档\2.3新版本发布会-初版-20261228\`；150s/84s → `_不重要_归档\2.3宣传片-手绘与苹果版-20261228\`。GitHub 历史保留。
- GitHub：本轮新版/封面/联系表/文档/清单已同步（见 main 最新 commit）。

## 3.10 2.3 正式版新版本发布会宣传片 · 证据板版 v4（2027-01-02 16:45，最新）
- 用户反馈 v3：“一点都没有目的性；比如地图重改，就展示几张照片拼图，里面放能对观众展示的东西；标题放一个‘一’不要放‘二’。” 研究 B 站《明日方舟：终末地》2.0 实机展示、洛克王国 S6 实机展示，以及《僵尸危机：方块头》更新宣发片复盘（只拍真实机制、真实游戏逻辑）和 game-trailer-production 指南（update trailer 真实采集、1–3s 镜头）。
- 方案：每个带图小标题一张“证据板”，左大标题 + 右 2–8 格带标签实拍拼图。D1 12 板（SND 核心、SND 规则、5 图+3 高台、5 模式、干员大厅 4 格、军械库、商店中心、成就与外观、4 档画质同机位、SSAO/SSR/动态、每日功能、6 步教学）；break 2 板（修复证据、8 套 204 项复审数据）；D2 7 板（SND/地图/模式/交火实机、204 数据、5.5MB 规格、蒙太奇）；D2 使用与 D1 不同的一组源图（部分为此前采集）。break 后段纯文字日志，无 AI 用错图。
- 唯一性：`v4_boards.src_all()` 硬校验 21 板、97 张源照片（路径与 SHA256 都不同，D1 57 + break 4 + D2 32 + 片头/片尾 4）；每张只用一次；板内每格不重复；封面只用三张片中未出现的原图 `raw_lobby_F_full` / `cand_snd_site_desert` / `cand_clean_nuketown_high_a`。
- 成片：`宣传视频与图片\断层行动-2.3正式版-新版本发布会-1080p.mp4`，91.20s，20,926,290 B，SHA256 `1186f4081a6788e9745f5fdb88dd9e1e40dc62ba6dc6954a835be03acb52956c`；2736 帧，mean -14.4 dB / peak -0.5 dB，0 decode error；2 段×1368 帧。
- 封面：`...-封面-1146x717.png`（419,652 B，SHA256 `85e48b28…`）；`-1920x1200.png`（628,192 B）；`-1920x1080.png`（562,754 B）；4:3 备用 `-封面-1440x1080.png`（423,883 B，SHA256 `333e0b0e…`）与 `-封面-1920x1440.png`（626,431 B）；新封面用 3 张未入片源图，标题/标签/三块证据面板。
- 修正：v3 的“超流畅”用了 Q0（流畅档）→ v4 用 Q-1；主标题 tag 及数据格中文全部换中文字体/英文（不再出现字库方框）；教学第 3–6 步真实抓取；Gun Game 重拍正常画面；结算强制结束真实面板；买枪/记分 HUD 特写；SND A/B 双点、C4 装/拆实际抓取。
- 文档：`...-脚本.md`、`-B站发布文案.md`、`-自检与音乐许可.md`、`-逐项配图清单.md`（21 板逐格列源图）；README/NOTES 更新。
- 归档：v3（88 图位）→ `_不重要_归档\2.3新版本发布会-逐项专属图版-20270102\`；初版（20 图重复）→ `...初版-20261228\`；更早 150s/84s → `...手绘与苹果版-20261228\`。
- GitHub：同步见 main 最新 commit（如果尚未同步，下一步为 `_opwork\_sync_promo23_v4.py`）。

## 3.11 2027-01-02 2.4 Beta 1（最新，持续打磨中）

- 用户明确开启 2.4 Beta 1（名字直接叫 Beta 1，先 HTML），列 11+ 组需求（兔子人 MVP、全员骨架、皮肤导入、三种人称、枪械精修、PC 键位、开局动画、触控缩放/CODM、设置丰富/默认 RT、防闪烁、地图导入、LAN 大厅/房间/同步、苹果液态玻璃 UI、用旧资料）。旧 AGENTS 里“v2.4 不要再出现”已被用户新指令覆盖。
- 源码/构建（不碰 2.3 成品）：`D:\AndroidProjects\_v25\beta1\`：`base_v25final.html`（2.3 最终基线副本）+ `beta1_inject.py` 注入 `rig.js`（15 骨/4 职业×7 动画/皮肤合批）、`ui.js`（视角/设置/外观/键位/触控/部署/MVP）、`maps.js`（地图工坊）、`lan.js`（LAN 客户端）、`beta1.css`；`lan_server.py`（Python stdlib，自测 199 项）由子代理产出。
- 主交付：`断层行动html 2.4 Beta 1.html`（5,764,013 B；SHA256 `99ae5a88b02326c0ac200f5c816e6201753f8126560a218539095e4c8fc459ab`）；`2.4 Beta 1-玩家说明.md`、`2.4 Beta 1-技术与自检.md`、`2.4 Beta 1-局域网联机/`、`2.4 Beta 1-地图包示例.json`、`2.4 Beta 1-截图/`。
- 已实现且实机验证（QA）：核心 30/30（`beta1/qa_beta1.log`）——15 骨/7 动作、骨骼真的动、10 皮肤、导入贴图、自定义地图开局、部署动画、SSR/SSAO 开关真联动、亮度滤镜、触控 92→119.6px@130%、旧版布局、Q丢枪、5粘雷、三视角、输入自动切换、MVP 结算（旧 result 隐藏，MVP/阵容/击杀显示，返回大厅）。
- LAN：真启动 `lan_server.py` + 两独立 Chrome E2E 20/20（`qa_lan_e2e.py/log`：建房/加入/聊天/准备/开始/双方各 1 远端骨架、出生点分开、HUD、hit 100→76、结束回大厅、0 JS error）；服务器 selftest 199/199；协议 `LAN_PROTOCOL.md`（HTTP 轮询 ~95ms，无持久化/无权威仲裁，仅 TDM/FFA）。
- 重要限制（下轮优先）：① 外部人物模型/动画下载失败（工作区无 glb/gltf/fbx，raw.githubusercontent/jsDelivr 被 reset；npmmirror/ghproxy HEAD 可用），骨架/动画为代码原创，未用第三方动画文件；② UI 只玻璃化了新模态/dock/部分 HUD，原 React 大厅主体仍 2.3 金属切角；用户提到的具体 UI GitHub 仓库链接未找到，已用 `ai-skill-lab` 前端栈与技能；③ 真机 GPU 性能/闪烁未验证，只做 antiFlicker 开关/阴影降频，按要求写 100 字检讨；④ 2P 仅观察/合影，不用于瞄准；⑤ LAN 仅 TDM/FFA、无加密/权威反作弊；⑥ 地图只支持本游戏 JSON 包；⑦ 未做 APK；⑧ 2.3 tests_v2 204 gate 未整套重跑（2.3 源未改）。
- 下一步：拿到用户 UI 仓库链接后主体大厅玻璃化；真机 iPad/GPU 验；可继续优化角色网格 draw call（当前 19 具骨架约 866 个 mesh）、补更多 LAN 规则/地图规则、外部模型/动画（若网络可用）。

## 3.12 2027-01-02 20:55 2.4 Beta 1 第二轮（最新）：现代渲染 + 玻璃大厅 + 多 bot 清理

- 当前主交付仍是 `断层行动html 2.4 Beta 1.html`，但已更新为 **5,834,433 B / SHA256 `3a54fccf222e3f7798803337c96882c199a0655eb26e6f47e489a7cc17e7ea6c`**；同一天第一轮的 99ae… 已被覆盖。
- 新增现代渲染：默认高清 Q2 真实初始化 SSR/SSAO（注入器把 `QUALITY>=4` 门槛改为 `>=2` 并默认开启 SSR）；`rtStrength/aoStrength` 滑块直接改 `__SSR.intensity`/`__SSAO.intensity`（默认 .3825/.72，实测 80/30→.68/.30）；**FSR 风格超分** `superRes`（off/quality .85/balanced .72/performance .60，默认 quality）+ SVG 锐化（`v26-sr-sharpen`, `sharpen` 60）；实测内部分辨率 1067×527→CSS 1256×621、performance 753×372、off 恢复原生且无滤镜。注意：WebGL 无硬件 RTX/DLSS，文档已明确为屏幕空间 RT + 空间超分，不是 AI 帧生成。
- 多 bot 产出（4 个并行）：cleanup-bot `cleanup_report.md`（并已永久清理 270.21 MiB 旧截图/分析/test profiles，清单 `_opwork/v24_beta1_deleted_manifest.json`）；ui-glass `ui_overrides.css`（55,994 B，React 大厅/军械库/商店/设置玻璃化，1256/1600 两视口 **82/82**）；rig-perf `rig.js`（19 具骨架 Mesh **866→311 −64.1%**，draw calls 1P −22.8%/3P −28.3%，MVP/部署 GL draw −69%~−76%，三角面/零件保留）；qa-playtest `qa_bot_report.md`（触控移动口径 42/42；报 3 个 P1 + 4 个 P2）。
- 修复（最终构建已实测）：
  * P1-1 桌面-UA 触屏：`initTouchControls(force)` + `__V26_INTERNALS.initTouchControls`，`ensureTouchBound()` 首触延迟绑定；无 `?touch=1` 的桌面 UA 切触控后 `__V26_TOUCH_BOUND=true`，新开火键实测弹药 30→29。
  * P1-2 LAN：server 新增 host-only `rematch`（ended→lobby 重置 ready），lan.js ended 显示“再来一局/等待房主”，`leaveRoom()` 中途离房 `I.returnLobby()`；`qa_lan_fixes.py` 15/15（同房二局成功、非房主离房回大厅、host 留场看到 remote 消失）。
  * P1-3 RT/SSAO 默认档：已真实初始化（`__SSR.ready=true`，默认 Q2 实测）。
  * P2：touchAlpha 真 opacity（35%→0.35）；移除假 weaponHQ 开关（贴图固定高精度）；Q 不丢刀；LAN 远端皮肤 `some(s=>s.id===p.skin)`；导入皮肤重载/清除回退修复；恢复 `#fdc-cluster`/`#fdc-touch` 可见；删 `initHudExtras` 死代码。
- 最终门禁：核心 **34/34**（`beta1/qa_beta1.log`，新增 4 项超分检查）；现代渲染/桌面UA触屏 **11/11**（`qa_modern_rt.log`）；LAN E2E **20/20**；LAN fixes **15/15**；lan_selftest **199/199**；UI 玻璃 **82/82**；均 0 FAIL。
- 仍限制：外网模型/动画未下载（无 glb，GitHub raw/jsDelivr 重置）；未知 UI 仓库未拿到（当前 ui_overrides.css 是自做玻璃覆层）；真机 GPU 性能/闪烁未验（100 字检讨仍在）；2P 观察视角；LAN TDM/FFA；地图本游戏 JSON；无 APK。SSR/SSAO/超分在真机上的 FPS 未测。
- 根交付同步：主 HTML、玩家说明、技术自检、LAN 目录（lan_server.py 含 rematch、selftest/qa_lan_e2e/qa_lan_fixes 日志）、截图（新增 02 更新、12-16）、示例地图、清理/性能/试玩报告；GitHub 需在最终同步后再推一次（第二轮 commit）。

## 3.13 2027-01-02 22:35 2.4 Beta 2 收尾（最新）

- 用户要求：恢复全部功能、不要砍功能、取消“砍50%代码/提速100%”硬指标；默认首页回 Beta1 效果；GitHub 全量同步；版本进化报告 HTML 跟进。
- 最终主文件 `断层行动html 2.4 Beta 2.html` 7,489,624 B / SHA256 `ac2838dc5baf21039e9b993501cf98df09c271b6bdf7a4cde481f9a6049b1068`：默认 Beta1 React 大厅；新统一主页改为 dock “✦ Beta2 主页”按需打开，不自动渲染；恢复加载 beta2_mc/maps/lan/mvp/extra/mech；默认首页实测 root visible/dock flex/homeShow false/0 JS error；点击可选主页 `.show=true`，关闭回 Beta1。
- Beta2 模块：可选统一主页（资料/头像框/唯一金币/签到/商店/精通/档案/军械库 14 把 SVG 枪 + 实时配件迷彩），新 MVP（6 干员兔耳群舞/多机位/内嵌 SBMan Steam 预告片音轨），人物模型工坊（照片自动识别→自定义干员，非双模式），地图工坊 2.0（图形化编辑 + OBJ/GLB/GLTF），纯单文件联机（BroadcastChannel + WebRTC 邀请码），训练场/拍照，动能机甲（已实测护盾 50→110/mechT 7.9/22s），2P 移除，滚木 10 次，跳跃 8.4。源码来自子代理配额中断前落盘/部分由 lead 补写。
- 未完成：全枪模 3D 重做/M4A1 偏移/3P 枪模、AI/手雷削弱、真实部署进度、枪战升级缩短、动作自然化、端到端验收（MC/地图/联机/新 MVP 音轨）等；详见交付与自检。
- 持续模式：运行时拒绝重开（提示用户已手动关闭）；已建立并恢复长期目标 goal-0fd33c1a…。版本进化报告 `版本进化报告-v2.2.html` 已插入 2.3/2.4 Beta1/Beta2 新章节并改标题为 2.4 Beta 2。GitHub 全量同步本轮完成，结果见 sync 日志。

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
- 2.3 新版本发布会宣传片“证据板版 v4”（91.2s，21 板 / 97 张唯一源图）已写入正式目录；旧 v3 逐项专属图版与初版已归档。待用户确认/上传 B 站；如需竖屏/30s 短版可再做。
- **2.4 Beta 1 已出首版并实测（§3.11）；持续目标进行中**：待补 UI 仓库对齐、真机 GPU/iPad、外部动画/模型、LAN 更多规则。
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
- 新片教训：PIL 标题英文位置要用 textbbox 的 ink bottom，不要用字号比例；UI 截图不要全屏铺再压大标题，放右侧独立面板；封面装饰标签与面板边框要留间距；多文件 `tail -1` 在 MSYS 下会报 option used in invalid context。
- 图片唯一性教训：不要拿十几张素材反复撑 90s 长片；先按镜头建素材清单、逐项重拍独立界面/机位，再用 `audit_assets()` 断言 used==unique，且把 SHA256 互异作为第二道校验。UI 截图用 focus/zoom 命中对应面板，但源文件必须每镜头一张。
- 目的性教训：素材不能重复只是底线；标题必须配“能证明这件事”的证据板（多图拼图+标签）。先设计标题→证据点→每板格子→源图，再渲染；不要先堆 88 张不重复但无信息的图。

- 2026-12-27 整理：21 个文件与远端只差 CRLF（内容相同）→ **没上传**，避免噪音；`local.properties` 被 gitignore 不上传；`2.3预览版-微信群发送记录*` 因含私人聊天截图留本地；B站素材封面与 Toy 配图里有一组原有重复（保留，属素材包）。
