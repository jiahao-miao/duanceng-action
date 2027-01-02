# 2.4 Beta 1 · React 大厅液态玻璃升级报告（task-2）

日期：2027-01-02 20:20（Asia/Shanghai）
负责人：ui-glass（子代理）
状态：**已完成，CDP 自动验收 82/82 PASS，0 FAIL，0 JS error**

## 1. 交付物

| 文件 | 说明 |
| --- | --- |
| `D:\AndroidProjects\_v25\beta1\ui_overrides.css` | **主交付**。55,994 B；SHA256 `92df647d0096d786f59b37e4ca420f106a3f049c25e0a53bd954d55fcb64a4bd`。纯 CSS 视觉覆层，注入到 `</body></html>` 前、`beta1.css` 之后即可生效。 |
| `D:\AndroidProjects\_v25\beta1\ui_glass_report.md` | 本报告。 |
| `D:\AndroidProjects\_v25\beta1\ui_glass_test\` | 测试输出目录：测试脚本、临时测试 HTML、CDP 日志、结果 JSON、全部截图。 |
| `ui_overrides.js` | **未创建**（无需 JS；React 结构、事件、状态完全未动）。 |

未改动：`ui.js` / `rig.js` / `maps.js` / `lan.js` / `beta1.css` / `beta1_inject.py` / 根交付 / 任何正式 HTML。
`_v25\beta1\beta1.html` 测试前后 SHA256 均为 `5b815fad2cec0489a5bcb962810b5c73fec2b00456ab6d162bbcd105ad66a459`（未变）。
测试用临时副本：`ui_glass_test\beta1_glass_test.html`（把 `ui_overrides.css` 以 `<style id="v26-ui-overrides">` 注入到 `</body></html>` 前；仅测试用，不是正式交付）。主代理把 `ui_overrides.css` 加进 `beta1_inject.py` 即可。

## 2. 改了什么（Apple 圆角液态玻璃）

设计语言：深空蓝底 + 暖金/冷蓝极光环境光；大面板用“较厚”玻璃（blur 24–32px + saturate 160–175%），小控件用半透明渐变 + 内高光 + 细边，避免浅玻璃叠浅玻璃。圆角：主面板 22–24px、卡片 15–18px、按钮 10–16px、开始按钮 18px。所有旧的 `fdc-cut / fdc-cut-sm` 多边形切角在大厅与旧弹层内改为 `clip-path:none` + 圆角。

- **大厅底图**：`#v24-root > .v24-app` 换成蓝/金/青极光渐变 + 深蓝底；背景图略提亮（opacity .27、blur 16px）；压暗层减淡并带蓝调，为玻璃提供可折射的环境光。
- **顶栏**：通栏磨砂条（blur 26px saturate 170%，内高光、细底边）；左上徽标改琥珀玻璃圆角块；干员胶囊、货币胶囊、每日签到（暖金玻璃）、帮助、设置全部圆角玻璃；签到「可领」小徽标改金色胶囊。
- **左模式栏**：5 张模式卡改 17px 圆角玻璃卡（半透明渐变、blur 20px、内高光、柔和阴影）；选中项为暖金玻璃 + 金色图标块 + 圆角发光灯条 + 金色「出战」徽标；图标块去切角改 12px 圆角；底部「键位速查」改 18px 玻璃卡并提亮按键字色。
- **中干员区**：主展示面板改 24px 圆角大玻璃（去切角，blur 26px，暖金描边，斜向高光 + 底部暗角提升名牌可读性）；原不透明内层氛围改半透明金/蓝光晕；面板内铭牌/干员槽位玻璃化；地图 5 卡改 13px 圆角玻璃缩略卡（未选中图透明度 .35→.62、选中 .70→.90，选中金边更亮）；战术技能两卡 15px 玻璃卡（选中暖金玻璃 + 金色图标块）；AI 难度条 14px 玻璃条 + 圆角胶囊按钮，选中金玻璃。
- **右配装/技能/连杀栏**：军械库/商店两入口改 16px 圆角玻璃卡（军械库暖金玻璃，商店中性玻璃，图标块圆角）；3 张配装卡改 18px 玻璃卡（blur 20px saturate 158%，内高光）；主/副武器、终极技能、连杀奖励按钮与槽位统一 10px 圆角、半透明渐变内高光，选中项暖金玻璃；所有连杀 9 行都完整可见可点。
- **底部 CTA**：页脚改顶部 24px 圆角玻璃 dock 条（blur 28px saturate 170%，上内高光、上方柔和阴影）；「全部功能」/天气按钮圆角玻璃（天气为青蓝玻璃）；「开始游戏」改 18px 液态金圆角按钮（多层金色渐变 + 斜向柔光 + 内高光/内描边 + 暖金辉光），hover 轻微上浮、active 缩放。
- **Beta 悬浮 dock**：统一 15px 玻璃质感与内高光；在 `1200–1480px` 宽或高度 `≤841px`（含 1256×621）时，从右侧竖排改为页脚中央的双排玻璃托盘（330×58px，位于 3 处 footer 空白区），**不再遮挡右列连杀奖励列表**；在 1600×900（宽 >1480 且高 >841）保持原右下竖排（内容底部 y≈538，dock 顶 y≈596，不重叠任何交互项）。军械库/枪匠工坊打开时（`body:has(#gunsmith:not(.hidden))`）dock 自动回到右下角，避免压住属性数值。
- **文本可读性**：仅调色不改字号/字重/布局：大厅内 `text-zinc-600/500/400`、`text-amber-100/60`、`text-amber-200/80` 适度提亮；弹层内 `text-zinc-600/500/400` 同步提亮。标题细线改渐隐渐变。
- **React 旧弹层（`.v24-dlg`：商店中心 / 设置 / 全部功能）**：外层 28px 圆角加厚玻璃（径向暖金 + 155° 蓝灰渐变，blur 32px saturate 175%，双层阴影 + 内高光）；头部斜向柔光；商店五张入口卡去切角改 17px 玻璃卡（首张暖金强调）；设置内 10 张 `rounded-md` 卡改 16px 玻璃卡；按钮 11px 圆角玻璃；**设置画质档位选中项保持亮金实底**（修掉了半透明规则误洗选中态的问题，回归检查已通过）；货币/关闭/提示条圆角玻璃。注意：Radix 把 `.v24-dlg` portal 到 `BODY` 直接子节点（不在 `#v24-root` 内），因此选择器直接匹配 `.v24-dlg`，不依赖根容器。
- **旧军械库/枪匠工坊（`#gunsmith`）**：从整屏不透明墨绿改为四周 12px 留白的 24px 圆角悬浮玻璃工坊（外圈 100vmax 暗化遮罩 + 30px blur，深蓝玻璃底 + 蓝/暖光晕）；标题栏玻璃化 + 琥珀标题；返回按钮、配件/迷彩页签圆角玻璃（选中暖金）；左侧 14 张武器卡改 14px 圆角玻璃卡（选中暖金玻璃，稀有度色条/徽标保留原色，仅去切角改 7px 圆角）；配件槽位 14px 玻璃行 + 10px 琥珀玻璃「更换」按钮；属性行改小玻璃药丸（只加左右内边距，行高不变）；迷彩色板 12px 圆角玻璃块。
- **旧扩展商店/生涯/成就总览（`#exp-overlay .exp-panel`）**：面板改 26px 圆角加厚玻璃（blur 30px）；`.exp-card` / `.v23-wcard` 16/14px 圆角玻璃卡；`.exp-btn` / `.v23-wbuy` 圆角金玻璃；`.exp-me`、钱包、圆形关闭按钮、页脚同步玻璃化。
- **滚动条**：大厅/弹层/军械库/扩展总览统一 7px 细圆角半透明拇指（`::-webkit-scrollbar` + 标准属性）。
- **无障碍**：`prefers-reduced-transparency: reduce` 关闭主要面板 blur 并提高底色不透明度；`prefers-reduced-motion: reduce` 关闭过渡与 hover 位移。
- **特异性**：主要用 `#v24-root .v24-app …` + 属性选择器（`[class~="rounded-[3px]"]`、`[class*="border-amber-300"]` 等）压过 Tailwind 原子类；仅在覆盖 `beta1.css` 既有的 `!important`（app 背景、`.v24-dlg` 外框）时少量使用 `!important`。

### 范围控制
- 未动 `.v26-modal` / `.v26-sheet` / `.v26-*` 规则（Beta 外观工坊、高级设置、按键、地图工坊、LAN 模态保持原玻璃样式，实测回归通过）。
- 未改任何 React DOM、事件、状态、文案、Tailwind 尺寸/间距/栅格；未隐藏任何功能元素。
- 颜色仍是「金色时刻」暖金主调，只把材质从金属切角换成圆角液态玻璃。

## 3. 测试方法与结果

脚本：`ui_glass_test\run_glass_test.py`（Chrome headless + 原生 CDP，`Emulation.setDeviceMetricsOverride` 精确设 1256×621 / 1600×900，复用 `_v25\tests_v2\cdp_common.py` / `_dev\test_v22_modes.py` 的 Chrome 启动与 CDP 封装；不写 `tests_v2/`）。
日志：`ui_glass_test\glass_test.log`；结构化结果：`ui_glass_test\glass_test_result.json`。
最终运行：2027-01-02 20:20:12，**82/82 PASS，0 FAIL**；每个视口所有步骤结束后 `window.__ERR = []` 且 CDP console 无 error。

### 1256×621 关键实测
- `documentElement.scrollWidth = body.scrollWidth = 1256`（=视口宽，无横向溢出）；`main.scrollWidth ≤ clientWidth`，左/中/右三列 `scrollWidth-clientWidth` 均为 `0`。注：`.v24-app` 自身 `scrollWidth=1319` 来自其既有的 `scale-110` 模糊背景图，容器本身 `overflow:hidden`，不产生页面滚动（基线同样存在）。
- 开始按钮：rect `[1008, 565, 228, 52]`，中心点 `elementFromPoint` 命中自身，文本 `START · ENTER ↵ 开始游戏`，`border-radius:18px`、`clip-path:none`、金色渐变生效，`overflow:hidden` 内无遮挡。
- 5 个模式按钮全部可见、可点（中心点命中各自）：团队死斗/据点争夺/搜索与摧毁/自由混战/枪战升级；均 `border-radius:17px`、`clip-path:none`、`backdrop-filter: blur(20px) saturate(1.6)`。
- 顶栏 `backdrop-filter: blur(26px) saturate(1.7)`；页脚 `blur(28px) saturate(1.7)`、顶部圆角 `24px`。
- 干员主面板：`border-radius:24px`、`clip-path:none`、`backdrop-filter: blur(26px) saturate(1.65)`。
- 右列 3 张卡：`border-radius:18px`、`backdrop-filter: blur(20px) saturate(1.58)`；rect 分别为 `[935,142,297,114]` / `[935,262,297,114]` / `[935,382,297,156]`，全部在视口内且不被 dock 覆盖。
- Beta dock：5 个页签全部可见可点，玻璃圆角 10px；整体 rect `[463,560,330,58]`，`flex-direction:row`，两排（3+2），完全位于 footer `[0,559,1256,62]` 内；**与右列交互元素重叠数 = 0**。最后一行连杀「轨道激光」按钮中心点命中自身（rect `[1085,489,140,23]`）。
- 军械库：`#gunsmith` rect `[12,12,1232,597]`、`border-radius:24px`、`backdrop-filter: blur(30px) saturate(1.6)`、`overflow:hidden`；武器卡 14 张圆角 14px；配件槽 14px、更换按钮 10px、属性行玻璃药丸、返回按钮 13px 圆角且 `clip-path:none` 可点；`docSW=1256`。功能验证：点选 AK-47 后标题变为「AK-47 战斗步枪」；切到「迷彩」页签显示 15 个 12px 圆角色板；点「∨ 返回大厅」0.02s 内关闭并恢复 React 大厅。
- 商店中心：`.v24-dlg` 圆角 28px、`backdrop-filter: blur(32px) saturate(1.75) brightness(1.04)`、渐变生效；5 张入口卡 `clip-path:none`、圆角 17px；对话框 `scrollWidth ≤ clientWidth`；关闭按钮 11px 圆角可点。
- 旧商店（点入口卡「商店 ARMORY STORE」）：`#exp-overlay .exp-panel` 圆角 26px + blur 30px；`.exp-card` 16px、`.v23-wcard` 14px；`docSW=1256`；点 `.exp-x` 关闭正常。
- 设置：`.v24-dlg` 圆角 28px + blur 32px；标题「设置」；8+ 张 `rounded-md` 卡全部圆角 16px + 玻璃渐变；对话框无横向溢出，关闭按钮可点并能回到大厅；**画质选中项「超流畅」= `linear-gradient(rgb(255,233,171), rgb(255,209,102) 38%, rgb(243,172,60))`、文字 `rgb(27,19,5)`、圆角 16px**（亮金选中态保留）。
- 额外：全部功能 `.v24-dlg` 圆角 28px + blur、标题「全部功能」、无溢出。
- Beta 模态回归：点 dock「外观皮肤」打开 `#v26-appearance` → `.v26-sheet` 仍为 `border-radius:28px`、`backdrop-filter: blur(32px) saturate(1.7)`（自身样式未被覆盖）；`V26.closeModal` 正常。点「高级设置」打开 `#v26-settings` → 同样 28px + blur(32px) 正常；关闭正常。
- JS 错误：全程 `window.__ERR=[]`，CDP `Log/Runtime` 无 error。

### 1600×900 关键实测
- 同套 40 项检查全部 PASS：`docSW=bodySW=1600`，三列无横向溢出；开始按钮 `[1352,844,228,52]` 可见可点；5 模式按钮可见可点、玻璃样式生效；右列 3 卡完整可见；dock 保持原右下竖排（媒体查询不命中），与右列交互项重叠数 = 0，5 个页签均可点；干员主面板、顶栏、页脚、入口按钮均玻璃生效。
- 军械库 1600×900：整屏玻璃工坊、14 武器卡、AK-47 选择、迷彩 15 色板、返回大厅均正常；设置/商店/旧商店/全部功能/Beta 模态在该分辨率同样通过，无 JS 错误。

## 4. 截图清单（全部在 `D:\AndroidProjects\_v25\beta1\ui_glass_test\`）

最终版（测试通过的 temp 注入版，1256×621 / 1600×900）：
- 主大厅：`lobby_1256x621.png`、`lobby_1600x900.png`
- 军械库（枪匠工坊）：`armory_1256x621.png`、`armory_1600x900.png`、`armory_camo_1256x621.png`、`armory_camo_1600x900.png`
- 设置：`settings_1256x621.png`、`settings_1600x900.png`
- 商店中心：`shop_1256x621.png`、`shop_1600x900.png`
- 旧商店（扩展总览）：`shop_store_1256x621.png`、`shop_store_1600x900.png`
- 全部功能：`allfunc_1256x621.png`
- Beta 模态回归：`beta_appearance_1256x621.png`、`beta_appearance_1600x900.png`、`beta_settings_1256x621.png`、`beta_settings_1600x900.png`

改造前基线（同一套 CDP 环境，供对比）：`base_lobby_1256x621.png`、`base_lobby_1600x900.png`、`base_armory_1256x621.png`、`base_armory_camo_1256x621.png`、`base_shop_1256x621.png`、`base_shopstore_1256x621.png`、`base_settings_1256x621.png`、`base_allfunc_1256x621.png`（及 `base_expstore_1256x621.png`）。

## 5. 交接备注 / 已知事项
- 接入：在 `beta1_inject.py` 中把 `ui_overrides.css` 追加到 `beta1.css` 之后（或单独 `<style id="v26-ui-overrides">` 注入到 `</body>` 前）即可；不要改选择器顺序到 `beta1.css` 之前，否则对 `.v24-dlg` 等既有 `!important` 的覆盖会失效。
- `.v24-dlg` 是 BODY 直接子节点（Radix portal），不是 `#v24-root` 后代；后续若再写弹层样式请直接用 `.v24-dlg`。
- dock 收进页脚的媒体查询条件为 `(min-width:1200px) and (max-width:1480px)` 或 `(min-width:1200px) and (max-height:841px)`；如果主代理后续改右列卡片高度/内容量，请按实际重叠重新核对阈值（当前 1256×621 重叠 0 项、1600×900 仍为原右下布局且重叠 0 项）。
- 1600×900 截图里开始按钮左侧的「即将进入 团队死斗·灰港物流区」小提示是基线旧行为（baseline 截图同位置亦有），未改动。
- 基线 `#gunsmith` 打开时 React 根会清空、其后是游戏画布；新样式用深色玻璃底 + 外圈暗化遮罩确保对比度，不依赖 React 内容透出。
- 未做 git 提交；未改 NOTES.md（留给主代理汇总）。
