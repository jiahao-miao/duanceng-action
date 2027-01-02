# 2.4 Beta 1 独立 QA 报告（qa-playtest / task-4）

- 被测对象：`D:\AndroidProjects\_v25\beta1\beta1.html`（5,764,013 B，与主交付同源；只读，未改任何产品代码）
- 时间：2027-01-02 19:35–20:15（Asia/Shanghai）；本机 headless Chrome + CDP（`_v25/tests_v2/cdp_common.py` 的 `Session`，所有输出重定向到 `qa_bot_shots/`）
- 写入范围：仅 `_v25/beta1/qa_bot_report.md` 与 `qa_bot_shots/`
- 说明：收到 lead「尽快收尾、不必继续穷举」后按当时已完成的实跑 + 代码证据成稿；未跑完的项目在 §5 明确列为“未验证”，不计入 bug。

---

## 1. 已报告门禁复跑（全部仍成立）

| 门禁 | 结果 | 证据 |
|---|---|---|
| 核心 30 项（`qa_beta1.py` 原脚本原断言，仅把截图/日志重定向到 `qa_bot_shots/`） | **30/30 PASS，0 FAIL，0 JS error** | `qa_bot_shots/recheck_core30.log`（`run_core30.py`） |
| LAN 双端 E2E 20 项（`qa_lan_e2e.py` 原脚本原断言，真启 `lan_server.py:8791` 两独立 Chrome） | **20/20 PASS，0 FAIL，0 JS error** | `qa_bot_shots/recheck_lan20.log`（`run_lan20.py`） |

结论：30/30、20/20 是真实且可复现的；但它们的断言口径较浅（例如 SSR/SSAO 只断言 `window.__SSR.enabled` 布尔值、触控只断言开火键宽高、LAN 只测两人一轮流程），不能覆盖下面发现的缺陷。

---

## 2. 本轮新做的实跑（通过项）

### 2.1 触控新版 CODM（移动端口径：`?notut=1&debug=1&q=-1&touch=1` + CDP 真 `Input.dispatchTouchEvent`）
**42/42 PASS**（`qa_bot_shots/t_touch_touch1.log`，截图 `shots/bot_touch_codm_layout.png`、`bot_touch_equip_open.png`、`bot_touch_3p_via_button.png`、`bot_touch_paused.png`）
- 12 个 CODM 按钮在各自中心均可命中（无 HUD/层遮挡、彼此无重叠）。
- 开火：按下 `trigger=true`、出弹、按钮 active；松开 `trigger=false`、`firePointer=null`、不再出弹；**按住后手指滑出按钮再抬起也能停火**（触摸隐式 pointer capture 生效）。
- 换弹、切枪、瞄准开关、跳跃离地、蹲切换、技能（扎啤：冷却 0→23.7s、buff 5.7、hp 60→84、armor 10→40）、视角 1p→3p→2p→1p（3p 显示玩家骨架）、交互（靠近拾取物只拾取不误放技能）。
- 装备面板：打开后 8 项全部可命中；急救针（hp 50→100、medkits 1→0）；粘弹 2→1、燃烧瓶 2→1、飞斧 3→2、破片 2→1、闪光 1→0、烟雾 1→0；面板内“交互”可拾取。
- 战绩键按住显示/松开隐藏、滑出后松开也正确隐藏；暂停键 → PAUSED + 暂停遮罩；恢复 PLAYING。全程 0 JS error。

### 2.2 旧版触控布局（同一移动端会话切 `touchScheme='classic'`）
**全部 PASS**：`#touch-controls` 可见、V26 覆盖层隐藏；真实触摸下 开火按住/松开（trigger true→false，shot 数 2→4 后不再增长）、换弹、跳跃、蹲切换、切枪、瞄准、暂停均生效；大小滑块 100→130% 使旧版开火键 82×82 → 106.6×106.6（`zoom` 生效）。截图 `shots/bot_touch_classic_layout.png`。

### 2.3 PC 键 E / Q / FOV（`qa_bot_shots/t_keys_e_q.log`、`t_e_skill.log`）
- **E 靠近交互物只交互**：`spawnPickup('ak')` 后按 E（事件派发到 `body`，走真实 window capture 路径）→ 主武器 m4→ak，`operatorCd` 未被刷新、`opBuffT=0`、hp/armor 不变；载具旁 E 上车（vehicle HUD 出现），再按 E 下车，不触发技能。
- **E 无交互物走技能**：此时 `interactionCandidate()=null`，按 E 进入 `activateOperatorSkill()`；因开局 6s 冷却未过，base `#toast` 显示“冰镇扎啤 冷却中 · 5s”，冷却中不重复回血——即 E 确实调用的是技能而不是空操作。技能本体实际释放由同会话触控“技能”键验证（hp+24 / armor+30 / cd 24s / buff 生效）。注：`t_e_skill.log` 里 4 个 FAIL 是测试用墙钟等冷却、headless 游戏时钟慢导致前置条件未满足的脚本时序问题，不是产品缺陷。
- **Q 丢枪前两次一致**：Q(1) 主武器 m4→刀，切到副武器 P12，HUD 名称/弹药 12/60 与 `snapshot.player` 一致，`gunRig` 仍可见，掉落模型出现在脚前 ~0.95m；Q(2) 副武器→刀，`loadout=[knife,knife,knife]`，HUD 显示近战。→ 前两次正确；**第三次起有 bug，见 P2-1**。
- **FOV 滑块真生效**：65→95 时 `camera.fov` 与 `weaponState().fov` 实时变为 65/95。

---

## 3. Bug 列表

> 严重度口径：P0 阻断/崩溃；P1 核心功能不可用或流程死路/明显虚假生效；P2 局部错误、体验或“未落实”。  
> 证据等级：**[实跑]** = 本轮运行时复现；**[代码确证]** = 源码路径唯一且确定，时间原因未单独跑 E2E。

### P0
- 本轮已验证范围内未发现 P0（无崩溃、无启动失败、无 JS error；两份 30/30、20/20 与触控 42/42 均 0 JS error）。

### P1

#### P1-1 [实跑] 桌面型 UA 的触屏设备：V26 触控方案能显示、能点，但开火/瞄准/跳跃/蹲/切枪/暂停/战绩 7 个键全部无响应
- 复现：桌面版 Chrome（`pointer:fine`，不带 `?touch=1`）打开 `beta1.html?notut=1&debug=1&q=-1` → 设置 输入方案=触屏（或 auto 下手指触摸屏幕）→ 进入任意对局，CODM 布局显示。依次点按 开火/瞄准/跳跃/蹲/切枪/暂停/战绩：全部无效（`trigger` 恒 false、`shots` 0、`ads` false、不切换、不暂停）。同页“换弹/技能/视角/交互/装备面板投掷”却正常。
- 关键对照（同一脚本）：末尾“classic 旧版”也全部失效；而带 `?touch=1`（加载时 `MOBILE=true`）重跑 **42/42 全 PASS**（`t_touch.log` 25/42 → `t_touch_touch1.log` 42/42）。
- 期望：玩家说明 §9 承诺“自动：手指碰屏幕 → 显示触控方案”“iPad+妙控键盘+鼠标也可用”；显示触控方案后全部按钮应可用。
- 根因：
  - 底座 `base_v25final.html:3450` 在**页面加载时**一次性计算 `MOBILE`（UA / `(pointer:coarse)` / `?touch=1`）；
  - `base_v25final.html:13212-13213` `initTouchControls()` 开头 `if (!MOBILE) return;`，桌面 UA 下 base 从未给 `#touch-fire/#touch-ads/#touch-jump/#touch-crouch/#touch-weapon/#touch-pause/#touch-score` 绑定任何事件；
  - V26 的 `ui.js:266-289` 对上述 7 键只是 `sendDown/sendUp` 向这些旧按钮合成 `pointerdown/pointerup`，没有任何直接调用引擎的兜底；而换弹/技能/交互/视角走 `I.startReload()/I.activateOperatorSkill()/I.interact()/switchPerspective()` 直接调用所以正常。
- 影响：Windows 触屏笔记本、或 iPad 开“请求桌面站点”时，进入触控布局后**完全无法开火**。修法建议：V26 处理函数直接调用 internals（`tryFire`/`trigger`、`ads` 状态、`switchSlot`、`pauseMatch` 等）或在 `initTouchControls` 里把绑定与 `MOBILE` 解耦。
- 证据：`qa_bot_shots/t_touch.log`（桌面 UA：FAIL fire/swap/ads/jump/crouch/score/pause，截图 `shots/bot_touch_codm_layout.png` 显示 UI 确实可见）、`qa_bot_shots/t_touch_touch1.log`（移动口径全过）。

#### P1-2 [代码确证] LAN 一局结束后房间进入 `ended` 死状态，无法开第二局；非房主点“结束”只离房不回大厅
- 复现 A（第二局）：房主开一局 → 点 HUD“结束”→ 双方回本地大厅。此时房间 `state='ended'`；`lan_server.py:706-711` `start` 只允许 `state=='lobby'`（否则 409 仅大厅状态可以开始）；`lan.js:234-241` 只在 `state==='lobby'` 渲染准备/开始按钮，`ended` 落入 else“已进入对局 · 关闭本窗口继续玩”，房主按钮变为“关闭房间”。→ 想再玩只能关房重建，其他玩家被一起踢回设置页。`finish` 置 `ended` 见 `lan_server.py:727-736`（`room["state"]="ended"`）。
- 复现 B（非房主离开）：联机对局中非房主点 HUD“结束”→ `lan.js:88` 调用 `leaveRoom()` → `lan.js:131-134` 只 `stopPolling/exitLanMatch()/showSetup()`；`exitLanMatch()`（`lan.js:307-314`）只移除远端、隐藏 HUD，**不调用 `I.returnLobby()`** → 该玩家停在 `GAME.state==='PLAYING'` 的本地对局里（AI 已被 strip，只剩空图），需再按 ESC 手动退出。
- 期望：玩家说明“房主点 HUD 上的结束结束对局”“结束回大厅”；至少应能回到房间大厅并再来一局；非房主离开应回到大厅。
- 证据：`qa_bot_shots/recheck_lan20.log` 只断言 `GAME.state==='LOBBY'`，未检查房间状态；源码行号如上。建议服务器 `finish` 后回 `lobby` 并清 ready，或客户端 `ended` 状态提供“返回房间/再来一局”。

#### P1-3 [代码确证 + 旧门禁口径核对] RT/SSR、SSAO 在默认画质下只改标志，不影响渲染；与“每一项都真正生效/默认开即生效”不符
- 事实链：
  - 引擎只在 `QUALITY>=4`（电影级）才初始化 SSAO/SSR：`base_v25final.html:28992-29004`（`var __cine=(core.quality||0)>=4; if(__cine&&__SSAO) __SSAO.init(...); if(__cine&&__SSR) __SSR.init(...)`）；桌面无存档时默认 `QUALITY=2`（`base:3454-3464`，`if(!MOBILE) return 2`），即默认“高清”档。
  - 只有后处理 `PP.render` 在 `__SSAO.enabled/__SSR.enabled` 为真时才调用其 pass（`base:28910-28917`）；未 `init` 的模块 `enabled=true` 也不会产生任何画面效果。
  - V26 `ui.js:84-87` 只把 `window.__SSR.enabled/__SSAO.enabled = !!S.ssr/!!S.ssao`，并在 `ui.js:521` 每帧强制写回；`qa_beta1.py` 的 “RT/SSR switch turns engine SSR off/on” 只读这两个布尔值，因此 30/30 通过不代表画面变化。
- 影响：默认设置下“光追反射 RT/SSR 默认开”“默认设置已经开了 RT/SSAO”实际不起作用；只有用户另外把底座画质调到“电影级”才可能出效果。切画质需重载（`base:28340-28345`），重载后 V26 的 `applySettings()` 又按 `S.ssr/ssao`（持久化默认 1）强制 `enabled=true`，UI 仍显示开，但引擎档位<4 时无初始化 → “切画质后状态”与画面不一致。
- 未做：本轮未对开关前后做像素级截图 diff（受收尾时限），但上述条件在代码里是硬门控；建议修法：把 `fdc-quality` 纳入 V26 设置/在非电影级时禁用或降级说明，并把 SSR/SSAO 初始化与真实画面 diff 作为验收。
- 证据：`qa_bot_shots/recheck_core30.log` 中相关两行只打印 `{'s':0,'en':False}`；源码行号如上。

### P2

#### P2-1 [实跑] Q 丢枪：两把枪都丢完后按着刀继续按 Q，会把战术刀当枪“丢”——每次生成一把掉落刀模型并循环切槽
- 复现：本地对局按 Q 两次（主、副武器都变刀，`loadout=['knife','knife','knife']`，当前槽 0）→ 再按 Q 两次。
- 实际：`V26._dropped` 2→3→4；toast “已丢弃 M9 战术刀 · Q”；`currentSlot` 0↔1 来回切；每次多一个 5~6 网格的掉落模型；0 JS error。期望：手里只有近战武器时拒绝并提示“没有枪可丢”（只有 `slot===2` 才判断，槽 0/1 的刀漏判）。
- 根因：`ui.js:147-163` `dropCurrentGun()`：`if (slot === 2) { toast('手里只有近战武器，没有枪可丢'); return; }` 只判槽位不判武器；Q(2) 后当前槽是 0（`switchSlot(slot===0?1:0)` 传 0），且 `I.currentWeapon()` 为刀仍继续走 `createWeaponModel('knife')` 与 `loadout[slot]=knife`。
- 证据：`qa_bot_shots/t_keys_e_q.log` 的 `Q(3)`/`Q(4)` 行：`{'slot': 1, 'w': 'knife', 'dropped': 3, 'toast': '已丢弃 M9 战术刀 · Q'}`、`{'slot': 0, ..., 'dropped': 4}`。

#### P2-2 [实跑] 设置项“摆设”：触控按钮不透明度（touchAlpha）无效；高精度枪械材质（weaponHQ）开关无效
- 触控不透明度：设置里把 `touchAlpha` 拉到 35% → `V26.S.touchAlpha=35`，但 `.v26-tbtn.fire` 的 `getComputedStyle().opacity` 仍为 `1`（CODM 新按钮完全不引用该值）。`ui.js:71-99 applySettings()` 只设置 `--v26-touch-scale`、`--v26-blur`（`ui.js:77-78`），全仓 grep `touchAlpha` 仅在 DEFAULTS（`ui.js:18`）与滑块定义（`ui.js:651`）出现。旧版按钮的透明度由底座 `s.touchAlpha` 管，新 CODM 按钮不受控。
- 高精度枪械材质：关闭 `weaponHQ` 后（`V26.S.weaponHQ=0`）枪械材质仍为 512×512/256×256、对象/贴图 UUID 不变；再用 `__FRONTLINE_TEST__.weapon('m4')` 重建 viewmodel 仍 512/256。`ui.js` 中 `weaponHQ` 只出现在 DEFAULTS（`ui.js:16`）与开关文案（`ui.js:637`），无任何消费分支（`ui.js:718` 的注释提到“切换后下一次 rebuildViewmodel 生效”，但没有对应监听/实现）。
- 期望：玩家说明“每一项都真正生效”。证据：`qa_bot_shots/t_keys_e_q.log` 末段 `touchAlpha` 与 `weaponHQ OFF texture sizes before/after/after rebuild` 两行。

#### P2-3 [代码确证] LAN 远端玩家皮肤永远显示青铜：`R.SKINS.includes(p.skin)` 判断对象数组
- `lan.js:318`：`skinId: R.SKINS.includes(p.skin) ? p.skin : (p.skin === 'custom' ? 'bronze' : 'bronze')`。`R.SKINS` 是 `{id,name,...}[]`（`rig.js:12-23`），`p.skin` 是字符串（`lanStatePayload` 里 `skin: R.activeSkinId`，`lan.js:169`）→ `includes` 恒 false，三元两边都返回 `'bronze'`。结果：A 选赤焰/极光/导入皮肤进 LAN 对局，B 看到的 A 永远是青铜；联机皮肤同步等于未实现。修法：`R.SKINS.some(s=>s.id===p.skin)`，custom 需传贴图/或明确降级。
- 证据：源码行号如上；本轮 20/20 E2E 未设置皮肤、未断言远端 `rig.userData.v26Rig.skin`，故未实跑捕获。

#### P2-4 [代码确证] 导入皮肤持久化后重开页面：第三人称/第二人称的“自己”回退青铜；清除导入后 activeSkinId 仍为 'custom'
- 重载回退：`rig.js:65-70` 启动时用 `Image` 异步解码 `v26_custom_skin_data`，无回调；`ui.js:715-716 init()` 同步 `ensurePlayerRig(false)` → `rig.js:469-471 createPlayerRig()` 传 `skinId: activeSkinId`（='custom'）且 `useActiveSkin:true`；`rig.js:294-296` 因 `opts.skinId` 为真走第一分支，此时 `customTex` 尚为 null → `SKIN_BY_ID['custom']||SKIN_BY_ID.bronze` → 青铜。之后图片 onload 只设置 `customTex`，未触发 `V26.onSkinChanged/refreshSkinCards/ensurePlayerRig(true)`，所以本次会话一直青铜，直到玩家再次手动点皮肤。
- 清除导入：`rig.js:505-513 setCustomSkin(null)` 里只 removeItem/置空纹理，**不重置 `activeSkinId`**（仍 'custom' 且 localStorage `v26_active_skin='custom'`），`ui.js:577` 只刷新卡片；之后 `currentSkin()` 仍走 custom 分支但无贴图，`buildRig` 落回青铜，界面无任何内置皮肤卡片高亮。
- 证据：源码行号如上；MVP 中心位 `ui.js:438` 用 `R.activeSkinId`，等纹理加载完后通常可用，但“非 MVP 的玩家自己”在舞台两侧永远只用内置皮肤（`R.SKINS[(i*3+1)%len].id`）。本轮未及做“导入→重载→3P→MVP”整链实跑。

#### P2-5 [代码确证] 新 HUD 键位提示（E 交互/技能、Q 丢枪、5 粘雷…）被自己的 CSS 隐藏，玩家永远看不到
- `ui.js:701-711 initHudExtras()` 把 `E 交互/技能 / Q 丢枪 / 5 粘雷 · 6 燃烧 · 7 飞斧` 插进 `#hud .equipment`；`beta1.css:267` `body.v26-glass-ui .equipment, body.v26-glass-ui #ext-eq-hud { display: none !important; }`。`body.v26-glass-ui` 在 `applySettings` 首行必加（`ui.js:73`）→ 这些提示（以及原装备栏的手雷/闪光/烟雾/急救计数）恒不可见。与 2.3 的“装备文字条由新触控条取代”一脉相承，但 V26 新加的键位提示属于无效 DOM。
- 证据：源码行号如上；实跑 `t_touch_touch1.log` 的 equip 面板计数仍正常（面板自绘）。

---

## 4. 不是新 bug / 已知限制（未计入）

- 2P 不用于瞄准、第三人称可能穿墙；外部 glb/动画未引入；UI 仅部分玻璃化；无 APK；LAN 仅 TDM/FFA、轮询 95–160ms、无权威仲裁/加密/持久化；地图仅本游戏 JSON：均属玩家说明“已知不足”，不计新 bug。
- 机器人/AI 皮肤固定按名字哈希从 10 款内置里选（`rig.js:463`），导入皮肤只影响玩家自己，符合说明。
- `t_touch.log`（桌面 UA 首轮）中 “8 个装备项 hit-test”“飞斧 2→1” 的 FAIL 是本测试脚本的断言写错（实际飞斧初始库存 3、命中返回 BUTTON 文本），已在 `t_touch_touch1.log` 修正并全部 PASS，不是产品问题。
- `t_e_skill.log` 中 4 个 FAIL 是墙钟等 6 秒冷却、headless 游戏时钟慢导致（见 §2.3），不是 E 键缺陷。

## 5. 未完成 / 未验证（受收尾时限，未计入 bug 结论）

1. **皮肤导入全链实跑**：真实 `<input type=file>` 选图 → 开局 3p/2p 自己 → MVP C 位/两侧；仅完成代码路径审查（P2-4 即由此得出），未跑重载后实拍。
2. **LAN 3 人实跑**：三 Session/两浏览器+API 的三人对局、非房主/房主离开、踢人时各端 UI 状态；仅完成服务器/客户端代码走查（P1-2、P2-3）与既有 2 人 20/20。
3. **LAN 中对局中切视角/触控/ESC/计时结束/MVP**：未实跑；代码上 `G.on('matchEnd')` 房主发 finish、非房主仅 `exitLanMatch()`（`lan.js:388`），存在非房主独自弹 MVP / 计时与房主结束竞态的可能，待下轮验证。
4. **自定义地图 AI 导航/碰撞/2P**：只确认 30/30 中 custom 图能开局并生成 19 具骨架；AI 是否绕障、卡墙、子弹被自定义障碍阻挡、2P 在自定义图的表现未跑。
5. **RT/SSAO 像素级对比、切画质重载后的实际状态**：只完成源码门控核对（P1-3），未截图 diff。
6. **僵尸模式**：未验证是否仍可进入（2.3 门禁已把“僵尸尸潮”列为 REMOVED_MODES）；未跑。
7. **反闪烁 antiFlicker**：代码确实把 `renderer.shadowMap.autoUpdate=false` 并每 6 帧 `needsUpdate=true`（`ui.js:522-525`），关闭时恢复 `autoUpdate=true`；未做帧间像素闪烁量化。

## 6. 证据文件索引（均在 `_v25/beta1/qa_bot_shots/`）

- `recheck_core30.log` / `run_core30.py`：核心 30/30 复跑
- `recheck_lan20.log` / `run_lan20.py`：LAN 20/20 复跑
- `t_keys_e_q.log` / `t_keys_e_q.py`：E/Q/FOV/touchAlpha/weaponHQ 实跑（Q(3)(4)、touchAlpha、weaponHQ 为真实缺陷；E 两项为测试脚本冷却假设问题，见 §2.3）
- `t_e_skill.log` / `t_e_skill.py`：E 键技能路径补充
- `t_touch.log` / `t_touch.py`：桌面 UA 口径（暴露 P1-1）与脚本断言问题
- `t_touch_touch1.log`：移动口径 42/42（CODM 全按钮 + 旧版触控全通过）
- `shots/bot_touch_codm_layout.png`、`bot_touch_equip_open.png`、`bot_touch_3p_via_button.png`、`bot_touch_paused.png`、`bot_touch_classic_layout.png`；核心 30 项重拍 `shots/v26qa_*.png`
- `logs/`：各 Session 的 Chrome 日志（未改动 `tests_v2/shots`、`reports/`、产品源码与根交付）
