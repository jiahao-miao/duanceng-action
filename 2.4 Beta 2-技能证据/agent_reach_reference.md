# Agent-Reach · 公开参考只读记录（Super Bunny Man）

- 抓取时间：2027-01-02 21:53–21:55（Asia/Shanghai）
- 目标：为 Beta2 MVP 结算（群舞 / 多机位）与地图玩法提供一条公开、可追溯的参考，不复制原作资产与台词。
- 范围：只读公开商店页；不登录、不写评论、不抓取非公开接口。

## 1. 工具调用与结果（如实记录）

| 步骤 | 命令 | 结果 |
|---|---|---|
| 版本 | `source ai-skill-lab/env.sh; "$VENV/Scripts/agent-reach.exe" version` | `{"ok": true, "version": "1.6.3", "install_method": "other"}` → `agent_reach_version.json` |
| Agent-Reach 读 Steam | `agent-reach read "https://store.steampowered.com/app/673750/Super_Bunny_Man/"` | `ok:false, code:TIMEOUT`：web 渠道 jina 后端 30s 无响应、exa 后端也超时（31,047 ms）。原始输出 `agent_reach_steam.json` / `.err`。属本机出网环境限制，不是页面不存在。 |
| 回退：原生 web_fetch | 读取同一 URL | HTTP 200，返回商店页正文（2027-01-02 21:54 获取） |

> 结论：Agent-Reach 的 GitHub API 渠道此前实测可用（见 `ai-skill-lab/demo/agent-reach-demo.md`），`web` 渠道在本机超时；本次公开参考改由原生只读抓取完成，来源与时间已记录。没有绕行登录墙或限流。

## 2. 来源摘要（只写页面/检索结果里出现的事实）

- 页面：<https://store.steampowered.com/app/673750/Super_Bunny_Man/>（Steam 商店，HTTP 200，抓取于 2027-01-02 21:54 CST）。
- 官方简介（页面原文要点）："A physics-based co-op platformer about a guy in a rabbit costume! Team up with a friend or three (local or online) to beat levels, find hidden carrots and race against the clock." 页面还写到 "Experience bunny madness. Embrace carrot chaos."
- 发行信息（页面）：Release Date 16 May 2023；Developer Catobyte；Publisher Catobyte Ltd。
- 评测摘要（页面）：Recent Reviews Very Positive（129 条，83%）；English Reviews Very Positive（1,464 条，89%）。
- 检索结果补充（SteamDB / 百度百科条目，2027-01-02 检索）：支持本地/在线最多 4 人；派对模式含 deathmatch、basketball、carrot 抓取等子模式；角色动作由物理驱动，带夸张舞蹈动作。以上为二手条目，仅作交叉核对，不当作商店页原文。

## 3. 用到哪里（设计引用，不是照搬）

| 参考事实 | Beta2 对应设计 | 落点 |
|---|---|---|
| 物理驱动的笨拙动作（滚、跳、抓）带来喜剧感 | 结算不回到静态表格：6 名干员在 3D 舞台实时跳 4 套职业庆祝动作，错拍 0.11s | `rig.js:379` 舞步；`ui.js` MVP 舞台；`beta2_mvp.js`（待交付） |
| 合作 / 派对氛围：混乱但每个人都被看见 | 6 干员错层站位 + C 位 MVP 放 1.22 倍；多机位扫过每个人 | `storyboard_mvp.md` S1–S6 |
| 时间挑战与隐藏收集物 | 地图/模式保留计时与目标点；不新增照搬原作的胡萝卜或兔子皮肤 | `maps.js` / `beta2_maps.js`（地图目标） |
| 物理翻滚与抓取作为移动语汇 | 只借用「重量感 / 过冲 / 落地缓冲」的判断规则，写成审美准则 | `style_rules_bunny.md` M4 |

## 4. 不复刻声明

未下载或使用原作角色模型、贴图、音频、台词。`beta2_assets/super_bunny_man_trailer.mp3` 为公开预告音频参考，仅内部气质对照，不混入产品音轨；产品内舞蹈由 `rig.js` 程序化骨骼动作实时生成。
