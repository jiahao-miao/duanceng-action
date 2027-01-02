# 2.4 Beta 1 清理审计报告（cleanup-bot / task-1）

- 审计时间：2027-01-02 19:35–20:07 (Asia/Shanghai)。只读审计；未改任何产品代码、根交付、2.3 稳定版、旧交付物、签名资料；未永久删除任何文件。
- 唯一写入：本报告 + 下节列出的待删区移动。
- **快照基准**：`_v25/beta1/beta1.html` 19:26 版（5,764,013 B，SHA256 `99ae5a88…c459ab`），与项目根 `D:\onedrive\Desktop\DuanCengAction\断层行动html 2.4 Beta 1.html` **字节一致**；`beta1.css` SHA256 `f068734a…15a98`；`ui.js` SHA256 `f16fdcc4…3b4c0`。本文 beta1.html 行号均指该快照（`beta1.css` 第 N 行 = 快照 `40555+N`；`ui.js` 第 N 行 = 快照 `41534+N`）。
- **并发提醒**：审计期间其他 bot 仍在写 `_v25/beta1`：20:00:15 已重建出新的 `beta1.html`（5,772,850 B，SHA256 `d05f3b2a…53799`，rig.js 19:59 更新为 41,606 B），并新增 `perf_probe.py/perf_*.json/perf_*.log/perf_shots/`、`qa_bot_shots/`、`ui_glass_test/`（后两者共约 106 MB Chrome 配置/截图，属在用产物）。这些**均未移动**；新 `beta1.html` 尚未同步到根交付（根仍是 19:30 的 99ae… 版）。`beta1.css`/`ui.js` 到 20:07 仍是上表哈希，CSS 注入段行号（40555 偏移）未变；ui.js 段在新 beta1.html 中整体后移 170 行（新偏移 41704）。
- `base_v25final.html`、`_v25/v25final.html`、根 `断层行动html 2.3正式版.html` 三者 SHA256 同为 `9daa718a…01fac`（5,535,161 B），2.3 稳定版未被改动。

## A) 已移到待删区（可回滚，未永久删除）

待删根：`D:\AndroidProjects\_opwork\trash_v24_beta1\20270102_200642\`（新建时间戳目录，确认不存在后创建，无覆盖）。逐文件 SHA256/大小/原 mtime 见 `…\20270102_200642\MANIFEST.json`；移动后已复核“目标存在、源不存在、哈希不变”。

### A1. `_v25\tests_v2\shots\` 的旧 v26_* 截图（32 个，15,259,592 B）
- 移动前：`D:\AndroidProjects\_v25\tests_v2\shots\<name>` → 移动后：`D:\AndroidProjects\_opwork\trash_v24_beta1\20270102_200642\tests_v2_shots\<name>`。
- 判定：均为 18:47–19:24 中间轮测试截图；全仓库文本（_v25/beta1、tests_v2、reports、_opwork、项目根文档）无引用；与根交付 `2.4 Beta 1-截图\` 11 张无哈希相同者。替换品为 19:27–19:29 的 v26final_*/v26qa_*。

| 文件名（前后同名） | 字节 | 原时间 |
|---|---:|---|
| v26_2p | 334,037 | 19:23:53 |
| v26_custom_map_game | 357,831 | 19:19:20 |
| v26_deploy | 503,936 | 18:48:45 |
| v26_deploy2 | 484,764 | 18:50:28 |
| v26_deploy3 | 310,634 | 18:53:38 |
| v26_gameplay_1p | 514,166 | 18:48:55 |
| v26_gameplay_2p | 425,152 | 18:49:05 |
| v26_gameplay_3p | 529,628 | 18:49:00 |
| v26_kbm_game | 483,241 | 18:53:47 |
| v26_lan_A2 | 530,776 | 19:03:21 |
| v26_lan_A3 | 571,751 | 19:08:37 |
| v26_lan_A4 | 334,153 | 19:15:11 |
| v26_lan_A5 | 369,898 | 19:21:47 |
| v26_lan_B2 | 500,640 | 19:03:38 |
| v26_lan_B3 | 571,381 | 19:08:55 |
| v26_lan_B4 | 314,577 | 19:15:16 |
| v26_lan_B5 | 339,616 | 19:21:53 |
| v26_lan_lobby_host | 534,341 | 18:58:28 |
| v26_lan_match_A | 545,598 | 18:59:15 |
| v26_lan_match_B | 539,333 | 18:59:30 |
| v26_lan_setup | 571,580 | 18:54:58 |
| v26_lan_setup2 | 571,868 | 18:55:39 |
| v26_lan_setup_ok | 496,090 | 18:58:00 |
| v26_maps_modal | 561,312 | 19:19:12 |
| v26_mvp | 627,081 | 18:49:11 |
| v26_settings | 569,503 | 18:47:47 |
| v26_skin | 547,504 | 18:47:53 |
| v26_skin_custom | 556,534 | 19:24:00 |
| v26_touch_130_fixed | 376,059 | 19:23:55 |
| v26_touch_classic | 411,258 | 19:19:58 |
| v26_touch_new_100 | 440,683 | 19:19:51 |
| v26_touch_new_130 | 434,667 | 19:19:55 |

- 保留未动（13 个）：`v26final_3p/appearance/deploy/lobby/maps/settings/touch130`（7 个；与根交付 `07/03/05/01/04/02/06_*.png` 逐字节相同）与 `v26qa_*` 6 个（2p、3p、deploy、lan_A、lan_B、mvp；qa_beta1.py/log、qa_lan_e2e.py/log 产出名，lan_A/B 与根交付 10/11 相同）。移动前 13 个中 11 个能与根交付哈希对上；`v26qa_2p`、`v26qa_3p`、`v26qa_deploy`、`v26qa_mvp` 在 20:03 被并发 QA 重跑覆盖（新哈希不再等同根交付 08/09，但同属 v26qa_*，按要求整组保留）。移动后 shots 里 v26* 恰余这 13 个。

### A2. `_opwork\v26_analysis` 旧分析导出（整目录 8 文件，155,769 B）
- 移动前：`D:\AndroidProjects\_opwork\v26_analysis\` → 移动后：`D:\AndroidProjects\_opwork\trash_v24_beta1\20270102_200642\v26_analysis\`。
- 判定：18:15 导出（GAME_object.js 15,912 / TEST_api.js 12,468 / buildMap.js 21,148 / createSoldier.js 21,298 / endMatch.js 21,954 / initShared.js 20,753 / startMatch.js 20,980 / updatePlayer.js 21,256）；全仓库文本（含 _opwork、beta1、项目根文档）无 `v26_analysis` 引用；`_v25/tests_v2/cdp_common.py` 及 beta1 源码不依赖它。哈希见 MANIFEST。

### A3. `_v25/beta1/` 内移动项：无
- 逐项核对（19:40–20:07 快照）：`base_v25final.html` 注入基线（beta1_inject.py:9-13）；`beta1_inject.py`、`beta1.css`、`rig.js`、`ui.js`、`maps.js`、`lan.js` 被注入/引用；`beta1.html` 为 qa_beta1.py/qa_lan_e2e.py 的 `V25_TEST_FILE` 且与根交付一致；`inject.log` 由注入器回写；`qa_beta1.py/.log`、`qa_lan_e2e.py/.log` 被 NOTES §3.11 与交付说明引用并已同步 GitHub（`_opwork\_v24_beta1_sync_result.json` 记录 `2.4 Beta 1-源码/` 下同哈希）；`lan_server.py`、`lan_selftest.py/.log`、`LAN_PROTOCOL.md` 已复制为根 `2.4 Beta 1-局域网联机\` 并被 qa_lan_e2e.py 调用；`perf_*`、`qa_bot_shots/`、`ui_glass_test/` 是其他 bot 正在写的产物。均不满足“明确无用”。

### A4. 审计自身临时物已清除
- 自建探针 `_opwork/_cleanup_probe_v26.py`、`_v25/reports/baseline_logs/chrome_cleanup_audit.log`、临时 Chrome profile `_v25/cleanup_audit-wshxbcaf` 已删除（不是产品文件）。

## B) “看起来没用但必须保留”（Beta1 CSS 隐藏 / 无直接入口，但引擎仍依赖）

| # | 对象（源码位置） | CSS 现状（运行时实测） | 为什么必须保留 |
|---|---|---|---|
| B1 | `#touch-controls` 容器 + `#look-zone`、`#move-zone`、`#move-base`、`#move-knob`（base_v25final.html:3403-3405；引擎 initTouchControls 13214-13350） | CODM：`#touch-controls` display:block 1256×621；`#look-zone` 804×621、`#move-zone` 200×205、`#move-base` 118×118、`#move-knob` 50×50 可见可点。beta1.css:226 只做 `display:block!important`；beta1.css:223 只隐藏直接子 `.touch-btn`，beta1.css:225 只隐藏 `#look-hint` | 新 CODM UI 只画按钮，不重写摇杆/滑动视角：探针在右侧屏中点命中 `look-zone`。引擎 `initTouchControls` 对 `move-zone/move-base/move-knob/look-zone` 直接 `addEventListener`（13244-13309，无判空）。删容器/摇杆/视角区 = 触屏不能移动/转视角。`#touch-controls` 同时是经典旧按钮的父容器 |
| B2 | 15 个固定旧 `.touch-btn`：`#touch-pause,#touch-score,#touch-fire,#touch-ads,#touch-jump,#touch-interact,#touch-reload,#touch-weapon,#touch-grenade,#touch-flash,#touch-smoke,#touch-medkit,#touch-crouch,#touch-streak,#touch-operator`（base:3406-3410） | CODM：16 个（含 #fdc-touch）全部 display:none（beta1.css:223/228；beta1.html:40778,40783），但仍在 DOM。旧版 classic：15 个全部 flex 可见（46×38 至 82×82），`#v26-touch-ui` 为 none | ① 新 CODM 按钮靠 `synthPointer(original(id),…)` 向原按钮派发 PointerEvent（ui.js:265-271,278-296）：fire→`touch-fire`、ads→`touch-ads`、jump→`touch-jump`、crouch→`touch-crouch`、swap→`touch-weapon`、pause→`touch-pause`、score→`touch-score`。删了就只剩空派发，开火/瞄准/跳/蹲/切枪/暂停/战绩失效。② 引擎 `initTouchControls` 的 `tap(id,fn)` 对 `touch-ads/reload/weapon/interact/grenade/flash/smoke/medkit/jump/crouch/streak/operator/pause` 直接 `$(id).addEventListener`（13336-13374，无判空），`touch-fire`（13318）、`touch-score`（13376）同理；缺一个即初始化抛错。③ `updateTouchHUD` 每帧无判空写 `touch-grenade/flash/smoke/medkit/streak-count`、`touch-streak/interact/fire/weapon/ads/crouch`（13184-13203）；`resetTouchState` 写 `touch-ads/touch-crouch`（13180-13181）。④ classic 布局就是显示这 15 个原按钮（beta1.css:263 仅缩放）。触控命中：CODM 下火键中心 elementFromPoint = `v26-tbtn fire`，其余屏面落在 `look-zone`。结论：只能隐藏/改造，不能从 DOM 删 |
| B3 | `#fdc-touch` 终极技能触控按钮（引擎注入 base:22880-22896；touchBtn 监听 22889 pointerdown→activate()） | 任何状态都 display:none：beta1.css:266 `body.v26-glass-ui … #fdc-touch{display:none!important}`。实测 classic 其余 15 个可见时它仍 none；CODM 全 none | 它是“终极技能”（战争机器/死亡机器/变形盾/动能装甲，充能条 `__FDCSKILL`，base:22515-22565）唯一触屏入口；新 CODM 的 skill 键只调 `activateOperatorSkill()`（H，ui.js:284），不是这个终极。删 DOM 后 `el.touchBtn` 永为 null，触屏终极永久不可用；现状已被 CSS 隐藏=触屏回归（就绪 toast 仍提示“点击终极按钮”，base:22653/22655 附近）。应保留 DOM 并恢复可见/加新入口，不能删 |
| B4 | `#fdc-cluster`（含 `#fdc-sel/#fdc-barwrap/#fdc-bar/#fdc-fill/#fdc-pct/#fdc-act/#fdc-act-icon/#fdc-act-key`；引擎 base:22858-22875 创建并 append 到 `#hud`） | display:none（beta1.css:266）；class 仍被引擎改（探针：matchStart 后 class=""，无 JS error） | 引擎 `render()` 无判空：`el.fill.style.width`（base:22724）、`el.pct.textContent`（22727）、`el.cluster.classList.toggle`（22728、22734）、`el.actBtn.classList.toggle`（22736）；`S.uiReady=true` 后每次 hudTick/addCharge/kill/death/matchStart 都走 render。删 DOM/创建代码 = 每次刷新抛 TypeError，连带 HUD 更新链风险。它同时是 PC `K` 释放、点击激活、终极选择面板入口的充能条；只能保留或整体重构（保留 id/引用），不可单独删 |
| B5 | `#ext-eq-wheel`、`#touch-grenade`、装备库存 `playerEquip` 与 `window.__V26_EQUIP`（base:18313-18352、18404-18425、18441-18506；beta1_inject.py:31-33；ui.js:164-171、313-318） | `#ext-eq-wheel` 平时 `class=hidden`（默认隐藏，非 Beta CSS 隐藏），开轮盘时显示；`#ext-eq-hud` 被 beta1.css:224/266 隐藏 | 粘雷/燃烧瓶/飞斧库存是引擎状态 `playerEquip`，Beta 触控装备盘（ui.js:315 `__V26_EQUIP.inventory`）、chooseEquip、PC G 长按轮盘、classic `#touch-grenade` 长按都共用。实测装备盘：手雷×2/黏弹×2/燃烧×2/飞斧×3/闪光×1/烟雾×1/急救×1，正常；`#ext-eq-hud` 才是可删的纯镜像（见 C2） |
| B6 | `_v25/beta1/base_v25final.html`（5,535,161 B，与 v25final.html 同哈希） | — | 虽是完全重复副本，但 beta1_inject.py:9-13 以它为基线（缺失时才回退复制 v25final.html）。保留可冻结基线；不算垃圾 |
| B7 | `_v25/beta1/beta1.html`、`inject.log`、`qa_beta1.py/.log`、`qa_lan_e2e.py/.log`、`lan_server.py`、`lan_selftest.py/.log`、`LAN_PROTOCOL.md` | — | beta1.html 是 QA 的 V25_TEST_FILE，且快照与根交付一致；日志被 NOTES/交付说明/同步脚本引用并已同步 GitHub；LAN 文件被 qa_lan_e2e.py 调用并复制到根 `2.4 Beta 1-局域网联机\`。保留 13 个 v26final_*/v26qa_* 见 A1；逐项明细见 A3 |

## C) 建议下轮删的死代码/死 UI（本轮未改）

| # | 文件/选择器/行号 | 证据与建议 |
|---|---|---|
| C1 | `_v25/beta1/ui.js:701-711` `initHudExtras()` + 调用 `ui.js:716`（快照 beta1.html:42235-42245、42247）；产物 `.v26-equip-extra` / `.equip` 三项（“E 交互/技能”“Q 丢枪”“5 粘雷·6 燃烧·7 飞斧”） | 它把提示 append 到 `.equipment` 内，而 `beta1.css:266`（beta1.html:40821）永远 `display:none!important` 隐藏整个 `.equipment`。运行时实测：`.v26-equip-extra` 存在、parentElement.className="equipment"、`.equipment` 在 kbm/CODM/classic 全部 display:none、0×0。纯死 DOM + 死函数；删函数与调用即可，无 CSS 依赖（注释 beta1.css:265 也说明已被新键位提示/新触控条取代） |
| C2 | `#ext-eq-hud` 纯徽章：创建代码 `base_v25final.html:18427-18438`（`const hud…hudEl=hud`）；其内联 CSS `base:18374-18383`、旧覆盖 `base:40205-40215`、`base:40271-40274`；Beta 引用 `beta1.css:224`（beta1.html:40779）与 `beta1.css:266`（beta1.html:40821） | 库存真身在 `playerEquip`/`#ext-eq-wheel`（B5）。`renderEquipUI` 里 `if (hudEl)`（base:18302-18308）、`equipHUDShow` 里 `if (hudEl)`（base:18524-18526）均已判空；隐藏后仅每帧多写 3 个不可见 `<b>`。可安全删除“创建 hud 徽章”这段及对应 CSS/选择器；**保留** wheel、tg、playerEquip、chooseEquip、__V26_EQUIP |
| C3 | `weaponHQ` 假开关：`ui.js:16`（DEFAULTS）、`ui.js:637`（高级设置 toggle、“高精度枪械材质”）；快照 beta1.html:41550、42171 | 全部 beta1 源码仅这 2 处出现；`applySettings()`（ui.js:71-99）不读它，rig.js/maps.js/lan.js 也不读；512 贴图/弹匣修正是 `beta1_inject.py:150-181` 无条件打上的。下轮二选一：真接入材质切换，或删掉这个无效开关避免误导玩家 |
| C4 | `touchAlpha` 假滑杆：`ui.js:18`（DEFAULTS 100）、`ui.js:651`（range “触控按钮不透明度 最低35%”）、`ui.js:660`（仅 Number 转换）；快照 beta1.html:41552、42185、42194 | `applySettings` 未写任何 opacity/变量；CSS 无对应 var。探针设 `S.touchAlpha=35` vs `100` 后 `.v26-tbtn.fire` computed opacity 均 1、background 相同。建议删滑杆+键或真正实现（注意 base:27799/28405/28484/28539 是 2.3 预览版自己的 `s.touchAlpha`（--exp-touch-alpha），与此无关，别误删） |
| C5 | `beta1.css:18`（beta1.html:40573）`--v26-scheme-tint: 108, 231, 255;` | 全仓库仅此一处声明/使用为 0，未定义 var() 消费者。可删 |
| C6 | `beta1.css:63` `body.v26-reduce-flash #flash-overlay, body.v26-reduce-flash #flash, body.v26-reduce-flash .flashbang-white` | DOM 只有 `#flash-overlay`（base:3356）；`id="flash"`、`.flashbang-white` 在 base/beta1 均 0 次（动态创建也无）。后两个选择器是死选择器；`#flash-overlay` 分支有效，保留 |
| C7 | `ui.js:361` `V26.replayDeploy = startDeploy;` | beta1 源码内无任何引用（除定义）；若 QA/控制台不依赖可删的冗余导出，非用户可见，低优先 |
| C8 | `.equipment` 旧 HUD 整块（可选，需产品确认）：`base_v25final.html:3363` 内 `<div class="equipment">…`（子 id `grenade-count/flash-count/smoke-count/medkit-count/kd/k9-count/streak-info`）；样式 base:1207-1211、2440、24456-24461；写入 base:13997-14005、14011、14065-14069 | Beta1 的 `body.v26-glass-ui .equipment`（beta1.css:266）把它全部隐藏。引擎写入均判空：`hudText` `if(el)`（base:13972-13979）、`streakEl` guarded（14010-14012）、`k9El` guarded（14065-14069），故删除 DOM 不会抛错，且删除时 C1 自动失效。但会永久失去旧版装备/连杀文字计数（当前已不可见、触屏改用新装备盘/局内图标）；建议与“是否保留非玻璃回退 UI”一起决定。非硬依赖，不等于 B1-B5 |

> 明确不建议删：B1–B5 全部；尤其不能因“被 CSS 隐藏”就删旧 `.touch-btn`、`#fdc-touch`、`#fdc-cluster`、`#touch-controls` 内部摇杆/视角区。若下轮要做纯新触控/新终极 UI，应先改引擎为可选绑定+空值保护并补回归，再删旧 DOM。

## D) 释放字节数

- **本轮实际移入待删区：15,415,361 B（14.70 MiB，逻辑字节）**：旧 v26_* 截图 32 个 = 15,259,592 B；`v26_analysis` 8 文件 = 155,769 B。尚未永久删除，确认后再删才真正释放磁盘；`MANIFEST.json` 可逐文件回滚。
- 本轮未改代码，未释放其他字节。
- 下轮可回收（估算/仅记录，不在本轮待删区）：C1 `.v26-equip-extra` 约 0.2 KB DOM+死函数 ~0.6 KB；C2 `#ext-eq-hud` 约 0.9 KB DOM + ~2 KB CSS/JS；C3/C4 约 1–2 KB 代码/UI 文案；`.equipment` 旧 HUD 约 1 KB 标记 + 若干写入语句（相对 5.7 MB 单文件均属代码卫生量级，远小于 A 的 14.7 MiB）。
- 仅登记、未移动（超出给定清单或正被其他 bot 使用）：`_v25\` 根下 Beta1 测试遗留 Chrome profile `v26*` 目录 15 个（如 `v26probe-aw4i393b` 15.8 MB、`v26rigtest-_dq30iy6` 10.9 MB、`v26ui1-pgfw77l6` 11.7 MB、`v26lan*`/`v26lanqaA`/`v26perf_*`；旧的 10 个合计约 37.9 MB，`v26perf_*` 5 个约 4.4 MB 且 19:41–20:00 仍在写）；`_v25\reports\baseline_logs\chrome_v26*.log` 33 个 34,081 B。建议下一轮待无进程占用时统一移入待删区。`beta1\ui_glass_test`（约 101 MB）、`qa_bot_shots`（约 5.7 MB）、`perf_shots`（约 5.6 MB）是同事在用/在写产物，**不要当旧垃圾清**。
