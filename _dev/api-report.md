# 《断层行动 × 金色时刻》内部 API 清单（只读分析报告）

- **目标文件**：`D:\onedrive\Desktop\DuanCengAction\app\src\main\assets\index.html`
- **规模**：1,353,881 字节 / 19,779 行（read 工具口径）
- **结构**：14 个 `<script>` 块，行号分别为 `3382 / 3392 / 11822 / 12411 / 12772 / 13914 / 14832 / 15256 / 15354 / 15888 / 17037 / 17960 / 18464 / 19492`
- **行号口径**：全部为 `index.html` 的真实物理行号（grep/read 工具口径）。**大厅 HTML 被压成一整行（第 3373 行，约 4.4k 字符）**，凡属大厅的元素，除行号外另给出该行内的字符偏移（char offset）以便定位。
- **分析方式**：grep 定位 + 定点 read，未执行游戏、未修改任何文件（仅新增本报告）。

---

## 〇、先看这三条（最影响实现）

| # | 结论 | 证据 |
|---|---|---|
| 1 | **赛后发奖励的唯一稳定钩子是 `GAME.on('matchEnd', cb)`**，且它在 `saveCareer()` **之后**才触发 —— 监听器里改 `career` 不会自动落盘，必须自行写 `localStorage` | `10515` 先 `saveCareer()`，`10517` 才 `fireEvt('matchEnd')` |
| 2 | **`career` 存档只有 6 个字段，多余字段会被下一次 `loadCareer()` 丢掉**（它 new 一个只含 6 字段的对象返回）。货币/皮肤持有量**不能**塞进 career | `10013-10034`，返回对象 `10016-10023` |
| 3 | **大厅里 `toast()` / `announce()` 都看不见**：`#toast`、`#announcement` 都在 `#hud` 内部（`3358` 开 → `3365` 闭），大厅时 `#hud` 带 `.hidden`（`display:none !important`，`46`） | div 配平：`3362` 深度=1，即位于 hud 内 |

---

## 一、全局 API（可调用什么）

### 1.1 唯一的正式导出：`window.GAME`

| 项 | 行号 | 说明 |
|---|---|---|
| `const GAME = {` 定义 | `11444` | 全部字段/方法的大对象字面量 |
| `window.GAME = GAME;` | `11813` | 唯一挂载点；`GAME.VERSION = '2.0'`（`11445`） |
| 事件总线 `evtBus` / `fireEvt` | `11433` / `11434-11443` | 每个监听器 try/catch 包裹，异常不打断游戏 |
| 扩展模式表 `MODES_EXT` | `11432` | `Object.create(null)` |

> 线索核对：第 `11448` 行的 `CAMOS,` 属于 `GAME` 字面量的简写属性，`11446` 是 `WEAPONS`，`11447` 是 `ATTACH`。

### 1.2 `GAME` 数据字段（读取用）

| 字段 | 行号 | 类型 / 内容 |
|---|---|---|
| `GAME.VERSION` | `11445` | `'2.0'` |
| `GAME.WEAPONS` | `11446`（定义 `3407`） | 武器字典，见第三节 |
| `GAME.ATTACH` | `11447`（定义 `3648`） | 配件字典 |
| `GAME.CAMOS` | `11448`（定义 `3758`） | `[id, 中文名, '#hex']` 数组，**运行时会追加到 15 条** |
| `GAME.PRIMARY` | `11449`（定义 `3645`） | 主武器 id 数组，运行时 **14 个**（8 原生 + 6 扩展；`warmachine/deathmachine` 带 `hidden:true` 被 `11456` 提前 return，不入列） |
| `GAME.SECONDARY` | `11450`（定义 `3646`） | 副武器 id 数组，运行时 **5 个**（3 原生 + `j358/g18`，`18628/18634`） |
| `GAME.MAPS` | `11451`（定义 `3839`） | 地图配置 |
| `GAME.MODES` | `11452` | **不是原生模式表**，是 `MODES_EXT`；原生模式在闭包里的 `selectedMode` |
| `GAME.hooks` | `11453` | `Object.create(null)`，扩展接管点，见 1.5 |
| `GAME.state` | `11493` | getter → 闭包 `state`（`3960`） |
| `GAME.player` | `11499` | getter → 当前 `player` 对象（`10313` 起构造） |
| `GAME.combatants` | `11502` | 全部战斗单位数组（含 bot） |
| `GAME.career` | `11523` | getter → `career` 活对象（`10011`），**可直接改，但不会自动存** |
| `GAME.match` | `11538-11548` | getter，返回**快照对象** `{mode,map,time,timeLeft,scores,wave,winner}` |
| `GAME.loadoutAttach` | `11589` | getter → 每把枪的配件选择（内存态，不落盘） |
| `GAME.loadoutCamo` | `11592` | getter → 每把枪的涂装选择（内存态，不落盘） |
| `GAME.scene` / `GAME.mapGroup` / `GAME.camera` | `11628` / `11631` / `11634` | Three.js 场景对象（`camera` 在 `11511` 也定义了一次，后者覆盖前者，实际生效 `11634`） |
| `GAME.zones` | `11505` | 据点数组（A/B/C） |
| `GAME.pickups` | `11526` | 地面掉落物 |
| `GAME.onGround` / `GAME.slideTime` / `GAME.ads` / `GAME.goldenActive` | `11514` / `11517` / `11496` / `11520` | 只读遥测 |
| `GAME.difficulty` | `11648-11653` | getter + setter |
| `GAME.fmtTime` | `11654`（定义 `3405`） | `s => 'MM:SS'` |

### 1.3 `GAME` 方法（可调用）

| 方法 | 行号 | 作用 / 备注 |
|---|---|---|
| `GAME.on(ev, fn)` | `11482-11484` | 订阅事件，**无返回值、无 once** |
| `GAME.off(ev, fn)` | `11485-11491` | 取消订阅 |
| `GAME.emit(ev, ...args)` | `11492` | 即 `fireEvt`，可发自定义事件（扩展已用 `ext-roundEnd` 等） |
| `GAME.registerWeapon(id, cfg)` | `11454-11465` | 注册新枪：写入 `WEAPONS`，按 `cfg.class==='secondary'` 决定 push 到 `PRIMARY` 还是 `SECONDARY` |
| `GAME.registerAttachment(slot,id,def)` | `11466-11474` | 注册配件 |
| `GAME.registerCamo(id,name,color)` | `11475-11477` | 追加到 `CAMOS`（无去重外的其它副作用） |
| `GAME.registerMode(id,def)` | `11478-11481` | 注册玩法，触发 `modeRegistered` |
| `GAME.selectWeapon(id, secondary)` | `11552-11570` | 选枪，同步大厅卡片 `.active`、触发 `weaponSelected` |
| `GAME.giveWeapon(id)` | `11574-11583` | **换枪并立即重建第一人称模型**（内部调 `rebuildViewmodel()`，`11580`） |
| `GAME.setCamo(id, camoId)` | `11662-11670` | 只写 `loadoutCamo[id]` + 发 `camoChange`，**不会立刻重建模型** |
| `GAME.setAttach(id, slot, attachId)` | `11595-11599` | 写 `loadoutAttach`，返回 `true` |
| `GAME.setMode(id)` / `getMode()` | `11549` / `11647` | 写/读 `selectedMode` |
| `GAME.setBotCount(n)` | `11571-11573` | 下一局生效 |
| `GAME.setTime(s)` | `11655-11661` | 改写 `timeLeft` |
| `GAME.setScore(team,v)` | `11775-11777` | 直接写 `scores[team]` |
| `GAME.roundReset()` | `11584-11588` | 全员复活 |
| `GAME.damage(c,amt,killer,headshot,weapon)` | `11671-11673` | 走原生 `damageCombatant` |
| `GAME.explosion(...)` / `GAME.knockback(...)` / `GAME.hasLOS` | `11748` / `11740` / `11747` | 战斗工具 |
| `GAME.spawnZombie(variant,pos)` | `11674-11712` | 支持 `runner/brute/spitter/alpha` |
| `GAME.spawnPickup` / `spawnPickupCustom` | `11751` / `11754-11774` | 后者支持 `onPick` 回调（扩展做狗牌就是用它） |
| `GAME.medalAdd(name,desc)` | `11781-11783` | 奖章（去重，`7452-7458`） |
| `GAME.sfx(name)` | `11637-11641` | 播放音效名（`click/win/hurt/pickup` 等，见 `4145` 的 `play`） |
| `GAME.tone(freq,dur,wave,vol,end)` | `11642-11646` | 直接合成音 |
| `GAME.refreshLobby()` | `11810` | → `initLobby()`，**会重跑一遍绑定逻辑**，见 5.4 风险 |
| `GAME.reload()` | `11811` | `location.reload()` |

### 1.4 事件清单（`GAME.on` 可订阅）

| 事件 | 触发行 | payload 关键字段 |
|---|---|---|
| `matchStart` | `10423-10426` | `{mode, map}` |
| `matchEnd` | `10517-10526`（正常）/ `10431-10441`（中途退出） | `{winner, mode, map, scores, kills, deaths, headshots, score}`；退出时多 `aborted:true` |
| `kill` | `7571` / `7613` | 击杀双方对象 |
| `death` | `7637` | 阵亡 |
| `damage` | `7525` | 伤害结算 |
| `respawn` | `7731` | 复活 |
| `fire` | `8514` | 开火 |
| `weaponChange` | `8394` | `{slot, id}` |
| `weaponSelected` | `11565` | `{id, secondary}` |
| `weaponRegistered` | `11457` / `11464` | 新枪 id |
| `camoChange` | `11665` | `{id, camoId}` |
| `adsChange` | `9621` | 开镜状态 |
| `hudTick` | `10621-10629` | 约 10Hz，`{hp,armor,kills,deaths,streak,ammo,reserve}` |
| `wave` | `8176` | 尸潮波次 |
| `streak` | `8220` | 连杀奖励 |
| `goldenStart` / `goldenEnd` | `8298` / `8307` | 金色时刻 |
| `throw` / `equipThrow` | `7785` / `8164` | 投掷物 |
| `customPickup` | `8581` / `9511` | 自定义掉落被拾取 |
| `zombieSpawn` | `11706` | `{zombie,variant,wave}` |
| `modeRegistered` | `11480` | 新模式 id |

`matchEnd` 已被 11 处扩展消费（可作接入范本）：`12402`、`12756`、`13883`、`13901`、`14072`、`15240`、`15884`、`17002`、`17924`、`18182`、`19764`。

### 1.5 `GAME.hooks`（引擎预留接管点）

| hook | 被调用行 | 签名 / 语义 |
|---|---|---|
| `hooks.buildMap` | `10100`、`10277`、`11000` | `(mapId) => void`，接管地图构建 |
| `hooks.createWeaponModel` | `6361-6363` | `(id) => THREE.Group\|falsy`，接管枪模 |
| `hooks.updateBot` | `9237` | `(bot, dt) => truthy 表示已接管`（多处链式包装：`14663`、`16043`、`19770`） |
| `hooks.activateKillstreak` | `8216-8218` | `(ks) => void`，接管连杀奖励 |
| `hooks.updateHUD` | `10531` | `(force) => void`，每帧 HUD 之后追加 |
| `hooks.initGunsmith` | `10155-10157` | 接管枪匠初始化（**会 return，跳过原生**） |
| `hooks.renderGunsmith` | `10187-10189` | 接管枪匠渲染（会 return） |
| `hooks.renderCamos` | `10230-10232` | 接管涂装渲染（会 return） |

### 1.6 其它 `window.*` 全局（非 API，但可探测）

| 全局 | 行号 | 用途 |
|---|---|---|
| `window.__FRONTLINE_TEST__` | `11121` | 仅 `?debug` 时存在（`DEBUG = PARAMS.has('debug')`，`3397`），含 `snapshot/start/advance/fire/...` |
| `window.__ARMORY_UI__` | `12807` | 军械库模块装载标志 |
| `window.__FDCMOVE__` | `12428` | 滑铲/落地模块 |
| `window.__FDCBOTS__` | `13975` | bot 增强模块 |
| `window.__FDCPERKS__` | `14843` | Perk 模块 |
| `window.__FDCMODES__` | `15949` | 玩法扩展模块（snd/ffa/gungame/hardpoint/killconfirmed） |
| `window.__FDCSTREAK__` | `17050` | 连杀奖励接管 |
| `window.__FDCSKILL__` | `17982` | 终极技能模块 |
| `window.__EXT_LOADOUT` / `window.__EXT_WEAPON` | `19360` / `19473` | 扩展武器/配装桥 |

> **未找到**：`window.GAME` 之外的通用 `window.Game` / `window.APP` / `window.API` 导出；也无任何 `export` 语句（整文件是 IIFE + 扩展 IIFE 拼接）。

---

## 二、存档与货币

### 2.1 生涯存档（唯一持久化玩家数据）

| 函数 | 行号 | 说明 |
|---|---|---|
| `const career = loadCareer()` | `10011` | 全局唯一实例，闭包内 `const` |
| `loadCareer()` | `10013-10034` | `localStorage.getItem('frontline-career-v1')`（`10015`），**只返回 6 个字段**，异常时返回全 0 对象（`10024-10033`） |
| `saveCareer()` | `10036-10041` | `localStorage.setItem('frontline-career-v1', JSON.stringify(career))`（`10038`），随后 `updateCareer()`（`10040`） |
| `updateCareer()` | `10043-10054` | 把数据刷进 DOM：`#career-rank/#career-kills/#career-wins/#career-best/#xp-fill/#xp-text` |
| `awardXp(amount)` | `7479-7487` | 加 XP + 自动升段循环（`7482`）+ 升段奖章（`7483-7486`） |

**数据结构（`10016-10023`）**

| 字段 | 类型 | 含义 | DOM 映射 |
|---|---|---|---|
| `kills` | number | 累计击杀 | `#career-kills`（`10045`） |
| `wins` | number | 胜场 | `#career-wins`（`10046`） |
| `best` | number | 单场最佳击杀 | `#career-best`（`10047`） |
| `xp` | number | 总经验 | `#xp-fill` 宽度 / `#xp-text`（`10052-10053`） |
| `rank` | number | 军衔索引（0 起） | `#career-rank`（`10044`） |
| `matches` | number | 总场次 | 无 DOM，仅统计 |

**写入时机（全文件仅此一处 `saveCareer()` 调用）**：`endMatch()` 内 `10515`。`10036` 是定义。

### 2.2 军衔表

| 常量 | 行号 | 内容 |
|---|---|---|
| `RANKS` | `3769` | `['新兵','干员','专精','中士','中尉','上尉','少校','上校','指挥官','先锋','传奇','余烬']`（12 项） |
| `RANK_XP` | `3770` | `[0,300,900,1800,3200,5200,7800,11200,15600,21200,28000,36000]`（12 项） |

> 军械库模块另有一份**同值副本**：`RANKS` `12824`、`RANK_XP` `12825`，并额外补了 `deaths` 字段默认 0（`12836`）。**两处不共享引用**，改一处不会同步。

### 2.3 钱包（CP / 金币）

| 项 | 位置 | 结论 |
|---|---|---|
| 元素 | **第 `3373` 行，char offset ≈ 983** | `<div class="wallet"><b>2,500</b><small>CP</small><b class="gold">1,250</b><small>金币</small></div>` |
| id | **无** | 两个 `<b>` 都没有 id / class（第二个仅有 `class="gold"`） |
| CSS | `2785-2810`（`.wallet`）、`2801`（`.wallet b.gold`）、`3156`（`.is-mobile .wallet`） | 仅样式 |
| JS | **未找到** | 全文件 grep `wallet` 只命中 CSS（`2785/2795/2801/2806/3156`）+ 该行 HTML；grep `CP` 只命中 `3373` 与 `14842`（`__FDCPERKS__`，无关） |

> **明确结论：钱包只有静态文字。** 数值写死在 HTML，无任何 JS 读写、无持久化、无增减逻辑、无 id 供 `$()` 抓取。要实现商店必须先自建货币层（见 7.2）。

### 2.4 其它 `localStorage` 键（全文件仅 7 处读写）

| 键 | 行号 | 用途 |
|---|---|---|
| `frontline-career-v1` | `10015` / `10038` / `12809`(常量) / `12828` | 生涯（唯一玩家存档） |
| `fdc_perk_<slot>` | `14898` / `14904` | Perk 选择 |
| `LS_KEY`（技能选择） | `18032` / `18262` | 终极技能选择 |

---

## 三、武器 / 涂装数据

### 3.1 `WEAPONS` 定义与结构

- 定义：`const WEAPONS = {` 在 **`3407`**，结束于 **`3644`**（`};`）。
- 访问：`GAME.WEAPONS`（`11446`）。

**字段表（以 `m4` `3408-3425` 为准）**

| 字段 | 示例 | 含义 |
|---|---|---|
| `name` | `'M4A1 突击步枪'` | 全名 |
| `short` | `'M4A1'` | 短名（HUD/卡片） |
| `icon` | `'━┳═'` | 字符图标 |
| `damage` | `26` | 单发伤害 |
| `head` | `1.75` | 爆头倍率 |
| `interval` | `.083` | 射击间隔（秒） |
| `mag` | `30` | 弹匣（`knife/mounted` 为 `Infinity`） |
| `reserve` | `120` | 备弹 |
| `reload` | `1.65` | 换弹秒数 |
| `spread` | `.008` | 腰射扩散 |
| `ads` | `.0028` | 机瞄扩散 |
| `range` | `90` | 射程（米） |
| `control` | `78` | 操控（UI 条） |
| `rpm` | `720` | 射速 |
| `auto` | `true` | 全自动 |
| `model` | `'m4'` | 3D 模型键 |
| 可选 | `pellets: 9`（`shotgun 3478`）、`scope: true`（`sniper 3497`）、`melee: true`（`knife 3624`） | 特殊行为 |

> **注意**：武器对象**没有 `id` 字段**（id 是字典的 key）、**没有 `class` 字段**（原生的 primary/secondary 由 `PRIMARY`/`SECONDARY` 数组决定；`class` 只在 `registerWeapon` 入参里用，`11460`）。

**全部武器 id（含定义行）**

| id | 行号 | 名称 | 分类 |
|---|---|---|---|
| `m4` | `3408` | M4A1 突击步枪 | PRIMARY |
| `ak` | `3426` | AK-47 战斗步枪 | PRIMARY |
| `smg` | `3444` | MP7 冲锋枪 | PRIMARY |
| `shotgun` | `3462` | M870 战术霰弹枪 | PRIMARY |
| `sniper` | `3481` | AWM 狙击步枪 | PRIMARY |
| `lmg` | `3500` | M249 轻机枪 | PRIMARY |
| `dmr` | `3518` | MK14 精确步枪 | PRIMARY |
| `pdw` | `3536` | P90 个人防卫武器 | PRIMARY |
| `pistol` | `3554` | P12 战术手枪 | SECONDARY |
| `revolver` | `3572` | R8 转轮手枪 | SECONDARY |
| `apistol` | `3590` | G18 自动手枪 | SECONDARY |
| `knife` | `3608` | M9 战术刀 | 特殊（`melee`） |
| `mounted` | `3627` | M2HB 重机枪 | 特殊（载具/固定） |

运行时另有 **8 把扩展枪**由 `registerWeapons()`（`18585`）循环 `G.registerWeapon(w.id, cfg)` 注册（调用点 `18654`）；id 可由 `CAMO_BASE` 的键确证（`18669-18670`）：`type25 / ak117 / asm10 / rpd / q33 / by15 / j358 / g18`。其中 6 把 `class:'primary'`（`18589/18595/18601/18607/18614/18622`），`j358`、`g18` 为 `class:'secondary'`（`18628/18634`）。

> 另有 2 把**隐藏技能武器** `warmachine`（`17992`）/`deathmachine`（`17999`），带 `hidden:true`，`registerWeapon` 在 `11456-11459` 直接 return，**不进 `PRIMARY`/`SECONDARY`**，只存在于 `WEAPONS` 字典里。

**遍历方式**

```js
// 全部武器键（13 原生 + 8 扩展 + 2 隐藏技能枪 = 23）
Object.keys(window.GAME.WEAPONS)
// 只列可装备主武器（运行时 14 个）
window.GAME.PRIMARY
// 副武器（运行时 5 个）
window.GAME.SECONDARY
```

### 3.2 配件与有效数值

| 项 | 行号 | 说明 |
|---|---|---|
| `ATTACH` | `3648` | `{slot: {name, opts:{id:{...}}}}`；slot 含 `optic/muzzle/underbarrel/magazine/stock` |
| `loadoutAttach` | `3771-3828`（默认值） | 每把枪的 5 个槽位选择 |
| `effectiveWeapon(id)` | `7426-7449` | 合并配件后的数值：`zoom/adsTime/hipSpread/recoilMod/suppressed/mag/reload/moveSpeed/sprintFire` |
| `GAME.setAttach` | `11595-11599` | 写配件（不重建模型） |

### 3.3 涂装 `CAMOS`

| 项 | 行号 | 说明 |
|---|---|---|
| `CAMOS` 定义 | `3758-3768` | 9 条原生：`[id, 中文名, '#hex']` |
| `camoTex(id)` | `4616-4716` | 用 canvas 程序化生成 256×256 纹理，按 id 找基色：`CAMOS.find(v=>v[0]===id)`（`4622`），未命中回退 `#4a5247`（`4623`） |
| 纹理缓存 | `4618` / `4714` | `shared.textures['camo'+id]`，**同 id 只生成一次**（改色不生效，除非清缓存） |
| `createWeaponModel` 应用点 | `6366`（读 `loadoutCamo[id]`）、`6372`（`camoTex`）、`6379`（`gunMat(0xffffff,'camo'+camoId)`） | 真正把涂装贴到枪模 |
| `loadoutCamo` | `3829-3838` | 每把枪当前涂装（内存，无持久化） |
| `GAME.setCamo` | `11662-11670` | 唯一公开写入口 |
| `GAME.registerCamo` | `11475-11477` | 运行时追加 |
| `rebuildViewmodel()` | `8338-…` | 重建第一人称模型（内部 `createWeaponModel`，`8346`） |
| 触发重建的公开路径 | `switchSlot` `8383-8398`（`8391` 重建）、`GAME.giveWeapon` `11574`（`11580` 重建） | `setCamo` 本身**不重建** |

**全部涂装 id（运行时 15 个）**

| id | 中文名 | 定义行 | 来源 |
|---|---|---|---|
| `factory` | 出厂配置 | `3759` | 原生 |
| `dune` | 沙丘 | `3760` | 原生 |
| `timber` | 林线 | `3761` | 原生 |
| `fracture` | 裂纹 | `3762` | 原生 |
| `tiger` | 虎纹 | `3763` | 原生 |
| `carbon` | 碳纤织纹 | `3764` | 原生 |
| `damascus` | 大马士革 | `3765` | 原生 |
| `solstice` | 至阳金 | `3766` | 原生 |
| `obsidian` | 熔融黑曜石 | `3767` | 原生 |
| `dragon` | 龙纹 · 深红黑 | `18572` | 扩展注册 |
| `arctic` | 极地数码 · 白蓝 | `18573` | 扩展注册 |
| `gold` | 黄金 · 鎏金 | `18574` | 扩展注册 |
| `carbon2` | 碳纤维 · 灰黑 | `18575` | 扩展注册 |
| `neon` | 霓虹脉冲 · 紫青 | `18576` | 扩展注册 |
| `crimson` | 赤红闪电 · 红黑 | `18577` | 扩展注册 |

> 你猜测的 `dragon/arctic/gold/carbon2/neon/crimson` **确实存在**，但不是写死在 `CAMOS` 里，而是 `registerCamos()`（`18571-18579`）在扩展武器模块装载时通过 `G.registerCamo` 追加的。

### 3.4 `CAMO_BASE` / `CAMO_MATS`（只服务 8 把扩展枪）

| 项 | 行号 | 说明 |
|---|---|---|
| `CAMO_BASE` | `18668-18671` | `{type25:0x5c6b52, ak117:0x4c5548, asm10:0x5a4a3a, rpd:0x4a5242, q33:0x3c443c, by15:0x5c4a33, j358:0x3c4044, g18:0x2f3438}` —— **数字颜色，不是 `#hex`，且只覆盖上面 8 个 id** |
| `CAMO_MATS` | `18672` | `{}` 材质缓存，结构 `{mat: MeshStandardMaterial, color: number}`（`18730`） |
| 写入点 | `18656`（`CAMO_BASE[w.id] = w.baseColor`）、`18727`（按 base 造材质） | 扩展枪模型初始化 |
| `updateCamo(id, colorHex)` | `19420-19433` | 直接改扩展枪材质颜色，返回 bool（**这是扩展枪的即时换色路径，与原生 `setCamo` 是两套**） |

> **关键区别**：原生 13 把枪的涂装走 `loadoutCamo` + `camoTex` 纹理（`6366`）；8 把扩展枪走 `CAMO_MATS` 材质改色（`19420`）。两者不互通。

### 3.5 把涂装应用到某把枪（实操链路）

```js
// 1) 写入选择（内存）
GAME.setCamo('m4', 'dragon');          // 11662
// 2) 让模型立刻变（二选一）
GAME.giveWeapon('m4');                  // 11574 → 11580 rebuildViewmodel（会重置弹药）
// 或在局内切枪一次：switchSlot(0/1)   // 8383 → 8391 rebuildViewmodel
// 3) 大厅卡片/军械库刷新
GAME.refreshLobby();                    // 11810（注意 5.4 的双绑定风险）
```

---

## 四、音频与 UI 工具函数

### 4.1 AudioSystem（闭包内单例，**未导出**）

| 项 | 行号 | 说明 |
|---|---|---|
| `class AudioSystem` | `4075-4192+` | 构造 `4076-4080`：`ctx=null, master=null, muted=false` |
| `const audio = new AudioSystem()` | **`4228`** | 全局唯一实例（闭包内） |
| `init()` | `4081-4106` | 懒创建；已存在且 `suspended` 则 `resume()`（`4083`） |
| **AudioContext 创建** | **`4087-4089`** | `const AC = window.AudioContext || window.webkitAudioContext; this.ctx = new AC();` |
| 主音量 | `4090-4091` | `this.master.gain.value = this.muted ? 0 : .36`（**0.36 是唯一“音量常量”，硬编码，共 3 处**：`4091`、`4109`） |
| `toggle()` | `4107-4111` | 反转 `this.muted`，`master.gain.setTargetAtTime(muted?0:.36,...)`，并把 `#mute` 文字改为 `×` / `♪`（`4110`） |
| `tone(f,d,type,vol,end)` | `4112-4126` | 振荡器音 |
| `noise(d,vol,cut)` | `4127-4144` | 噪声 |
| `play(name,id)` | `4145-…` | `shot/click/win/hurt/pickup` 等具名音效 |

### 4.2 静音 / 音量

| 项 | 行号 | 结论 |
|---|---|---|
| 按钮元素 | **`3380`**（文件顶层，紧跟 `#result` 之后） | `<button id="mute" title="声音开关 (M)">♪</button>` |
| CSS | `1791-1805`（`position:absolute; z-index:45; left:50%; bottom:12px`）、`2540-2545`（移动端） | 悬浮在屏幕下方中央 |
| 绑定 | **`10131-10134`** | `$('mute').addEventListener('click', () => { audio.init(); audio.toggle(); })` |
| 键盘 | **`10840-10843`** | `KeyM` → `audio.toggle()`（注意：**没有 `e.preventDefault()`**，也没判断 `state`） |
| 全局音量变量 | **未找到** | 只有实例字段 `this.muted`（`4079`）与 `this.master.gain`（`4091`），**均未挂到 `window` / `GAME`** |
| 持久化 | **未找到** | 静音状态不写 `localStorage`，每次刷新回到“有声” |
| 外部可用的音量手段 | 只有两个：`GAME.sfx/tone`（播声音）与 `document.getElementById('mute').click()`（切静音） | 无 `setVolume`、无 `GAME.audio` |

> 结论：**做不了“音量滑条”**，除非改 `AudioSystem`（`4075`）或直接 `document.querySelector('#mute').click()` 做二态开关。

### 4.3 移动端音频解锁

**没有**专门的 `document.addEventListener('touchstart', unlock)`。做法是“在用户手势处理器里顺手 `audio.init()`”，`init()` 自身在已存在 `ctx` 时会 `resume()`（`4082-4084`）。

| 手势点 | 行号 |
|---|---|
| 移动摇杆 `#move-zone` `pointerdown` | `9862-9866` |
| 视角区 `#look-zone` `pointerdown` | `9890-9894` |
| 所有触控按钮 `tap()` 包装 | `9918-9924` |
| 开火键 `#touch-fire` `pointerdown` | `9930-9934` |
| 部署按钮 `#deploy-btn` click | `10112-10113` |
| 画布 `mousedown` | `10792-10794` |
| `startMatch` 末尾 | `10418` |

### 4.4 UI 工具函数

| 函数 | 行号 | 签名 | 说明 |
|---|---|---|---|
| `$` | **`3395`** | `const $ = id => document.getElementById(id)` | 主游戏 IIFE 内；另有副本 `12145`、`17088`（各模块私有，**不能跨模块用**） |
| `clamp` | `3401` | `(v,a,b)` | |
| `fmtTime` | `3405` | `s => 'MM:SS'` | 也导出为 `GAME.fmtTime`（`11654`） |
| `choose` / `rand` | `3403-3404` | | |
| `dom`（DOM 缓存表） | **`4050-4072`** | `{canvas,lobby,hud,guide,pause,result,respawn,scoreboard,loading,damage,flashOverlay,damageDir,scope,crosshair,hitmarker,interact,toast,vehicleHud,objectives,capture,minimap}` | **是 `const`，闭包内，未导出** |
| `toast(text)` | **`10726-10730`** | 写 `#toast` 文本，加 `.show`，`toastTimer=2.5` | 倒计时在 `9740-9742` 递减并移除 `.show` |
| `announce(top, main)` | **`10732-10739`** | 注意函数名是 **`announce`**，不是 `announcement()`；写 `#announce-small` / `#announce-title`，重播 `.show` 动画 | |
| `medalAdd(name,desc)` | `7452-7458` | 去重入 `matchMedals` | 也导出 `GAME.medalAdd`（`11781`） |
| 另一个 `toast` | `18059` | `toast(msg, warn)` | 技能模块私有，写的是 `#fdc-toast`（body 级，`18437-18441`），**大厅可见** |

> **重要限制**：`toast()` / `announce()` 的目标元素都在 `#hud` 内（`3358`–`3365`，`#toast`/`#announcement` 在 `3362`）。大厅时 `#hud` 是 `display:none`，所以**大厅里调用 `toast()` 完全不可见**（DOM 写进了一个隐藏容器）。做大厅提示需要自建元素，或参考 `#fdc-toast`（`18437`）挂在 `body` 上。

---

## 五、状态机与比赛流程（重点：赛后钩子）

### 5.1 `state` 取值

| 值 | 赋值行 | 场景 |
|---|---|---|
| `'LOADING'` | `3960`（初始值） | 启动/加载 |
| `'LOBBY'` | `10443`（`returnLobby`）、`11001`（`initThree` 末尾） | 大厅 |
| `'PLAYING'` | `10388`（`startMatch` 末尾） | 对战中 |
| `'PAUSED'` | `10465`（`pauseMatch`） | 暂停 |
| `'RESULT'` | `10485`（`endMatch` 开头） | 结算面板 |

- 声明：`let state = 'LOADING', ...`（`3960`）。
- 读取：`GAME.state`（`11493`）。
- 全文件**没有** `'DEAD'`、`'MENU'`、`'SHOP'` 等其它取值（grep `state = '` 仅上述 7 处）。

### 5.2 `startMatch` / `pauseMatch` / `resumeMatch` / `returnLobby`

| 函数 | 行号 | 关键行为 |
|---|---|---|
| `startMatch(lock = true)` | **`10272-10427`** | `matchId++`（`10273`）；清零计时/比分/连杀（`10278-10298`）；建地图（`10277`）；造 `player`（`10313-10350`）；按模式造 bot（`10355-10365`）；放地面枪（`10368-10386`）；`state='PLAYING'`（`10388`）；切屏（`10389-10396`）；`audio.init()`（`10418`）；`announce(...)`（`10421`）；**`fireEvt('matchStart')`（`10423`）** |
| `pauseMatch()` | **`10463-10473`** | 仅 `state==='PLAYING'` 生效；`state='PAUSED'`；显示 `#pause`；退出指针锁 |
| `resumeMatch()` | **`10475-10481`** | 仅 `PAUSED` 生效；清空 keys；重新锁指针 |
| `returnLobby()` | **`10429-10461`** | 若在 `PLAYING/PAUSED` 先发一次 **`matchEnd` 且带 `aborted:true`**（`10431-10441`）；`state='LOBBY'`（`10443`）；重建设地图（`10447`）；`updateCareer()`（`10460`） |

### 5.3 `endMatch` 逐行（**赛后发奖励就挂这里**）

| 行号 | 内容 |
|---|---|
| `10483` | `function endMatch(winnerOverride)` |
| `10484` | 守卫：`if (state !== 'PLAYING') return;` —— **每场只会进来一次** |
| `10485` | `state = 'RESULT'` |
| `10486` | `lastWinner = winnerOverride ?? -1` |
| `10490-10494` | 下车、退指针锁、隐藏 scope/respawn/scoreboard |
| `10495` | 显示 `#result` |
| `10496-10498` | 算 `winner`（`-1` 平局 / `0` 我方 / `1` 敌方；僵尸模式 `-1`） |
| `10499-10500` | 标题/描述（可被 `MODES_EXT[mode].resultTitle/resultDesc` 覆盖） |
| `10501-10509` | 写 `#result-title/desc/ally/enemy/kills/deaths/headshots/score` |
| **`10510-10513`** | 结算落账：`career.matches++`、`career.kills += player.kills`、`career.best = max(...)`、胜利则 `career.wins++` |
| **`10514`** | `awardXp((僵尸? wave*140 : kills*110) + (胜?180:0))` |
| **`10515`** | `saveCareer()` ← **持久化点** |
| `10516` | `audio.play(winner===0?'win':'hurt')` |
| **`10517-10526`** | **`fireEvt('matchEnd', {winner, mode, map, scores, kills, deaths, headshots, score})`** |

**赛后钩子结论**

```js
// 唯一推荐：事件钩子（已有 11 个模块这样用）
window.GAME.on('matchEnd', function (p) {
  if (p.aborted) return;              // 中途退出，别发奖励
  // p = {winner, mode, map, scores, kills, deaths, headshots, score}
  // 注意：career 已在 10510-10515 落盘，这里再改必须自己写 localStorage
});
```

| 注意事项 | 证据 |
|---|---|
| `matchEnd` 在 `saveCareer()` **之后**触发 | `10515` → `10517` |
| 中途退出也会发一次，且带 `aborted:true` | `10431-10441` |
| 触发点共 2 处，正常结算 1 次、退出 1 次，**不会重复** | 两处都有 `state` 守卫（`10430`、`10484`） |
| 想改 `career` 并落盘：`localStorage.setItem('frontline-career-v1', JSON.stringify(GAME.career))` 后再 `GAME.refreshLobby()` 刷 UI | 键名 `10015`；刷新 `11810` + `10150` |
| 结算面板是静态 DOM，可在 `#result` 里加奖励行 | `#result` 在 `3379` |

### 5.4 `GAME.refreshLobby()` 的已知副作用（**实现前必读**）

`11810` 的 `refreshLobby` 直接调 `initLobby()`（`10056`）。`initLobby` 用一个函数属性做幂等：

- `10091`：`if (!initLobby._bound) { ...绑定... initLobby._bound = true; }`（`10146`）
- 但 `10148-10151` 的 `updateMapDetail/updateWeaponDetail/updateCareer/initGunsmith` **在守卫之外**，每次都会跑。
- 例外：`.map-card`、`.mode-btn`、`.difficulty button` 的循环绑定在 `10092-10111`，**位于守卫内**，不会重绑。
- 扩展模块自己在 `15912-15914` 记录了此风险：「`refreshLobby` 实际会再次执行 `initLobby`（为所有 `.mode-btn` 追加一轮 `addEventListener`）… 建议给 `initLobby` 加防重复绑定」。

> 实践建议：刷数值优先直接操作 DOM（`#career-kills` 等）或调用 `GAME.refreshLobby()` 后接受“音效可能双响”；不要依赖它做面板开关。

---

## 六、大厅现有死按钮完整清单

**大厅整体在 `3373` 一行**，下表“偏移”指该行内字符位置。

### 6.1 左侧 6 个导航（`.cod-nav`）

| # | 文字 | 图标 | id | 行号 / 偏移 | 绑定情况 | 证据 |
|---|---|---|---|---|---|---|
| 1 | 主页 | `⌂` | **无** | `3373` / char 82 区段 | ❌ **无任何绑定**（默认带 `active` 类，但无 JS 切换） | grep `cod-nav-item` 仅命中 CSS `2667/2684/2690/2696/3127/3133/3294` + `3373`；JS 中 **0 处** |
| 2 | 军械库 | `⚙` | `gunsmith-btn` | `3373` | ✅ `10135-10140`（隐藏 `#lobby`、显示 `#gunsmith`、`renderGunsmith()`） | 另有扩展在 `13196`、`15026` 再次 `byId('gunsmith-btn')` |
| 3 | 商店 | `▤` | **无** | `3373` | ❌ **无绑定** | grep `商店` 仅命中 `3373`；全文件无 `shop/store` 逻辑 |
| 4 | 活动 | `✦` | **无** | `3373` | ❌ **无绑定** | grep `活动` 仅命中 `3373` |
| 5 | 排行 | `♛` | **无** | `3373` | ❌ **无绑定** | grep `排行/leaderboard` 仅命中 `3373`；无排行榜数据源 |
| 6 | 设置 | `?` | `guide-btn` | `3373` | ⚠️ **错绑到作战手册**：`10116-10117` → 显示/隐藏 `#guide`（`3375`，标题就是「作战手册 / FIELD MANUAL」） | 设置面板**不存在** |

> 6 个按钮都没有 `data-*` 属性，只能靠 `id` 或 `querySelectorAll('.cod-nav-item')[n]` 定位。`active` 类只由静态 HTML 写在第 1 个上（`3373`），没有任何 JS 会切换它。

### 6.2 大厅底部 `.cod-footer` 里的 3 个无 id 按钮

| 文字 | HTML | 行号 / 偏移 | 绑定 |
|---|---|---|---|
| `▣` | `<button type="button">▣</button>` | `3373` / char ≈ 4320（`.cod-tools` 容器内） | ❌ 无 id、无 class、**无任何 JS 引用** |
| `👥` | `<button type="button">👥</button>` | 同上 | ❌ 同上 |
| `♪` | `<button type="button">♪</button>` | 同上 | ❌ 同上（**无任何 JS 绑定，因此不控制音频**；真正的音频开关是 `#mute`，`3380`） |

- 容器：`<div class="cod-tools">`，CSS `3106-3119`（`display:flex; gap:8px`，按钮 `42×42`）。
- 同区域还有 `#deploy-btn`（**有绑定**，`10112-10115`）和 `<div class="cod-online">…离线 AI</div>`（`3066` CSS）。
- grep `cod-tools` 全文件只命中 CSS `3106`、`3111`、`3275`（移动端）+ 这行 HTML，**JS 中 0 处**。

### 6.3 其它静态 / 无绑定元素

| 元素 | 行号 / 偏移 | 结论 |
|---|---|---|
| `.cod-title`（`MULTIPLAYER / 多人对战`） | `3373` / char ≈ 1086；CSS `2812-2830` | 纯静态文本，无点击、无 JS |
| `.wallet`（CP / 金币） | `3373` / char ≈ 983；CSS `2785-2810` | 纯静态文本，无 id、无 JS |
| `.cod-player`（头像 `⌖`、`苍鹰 01`） | `3373`（char 82–983 之间，`cod-top` 内）；CSS `2714` | 静态；其中 `#career-rank/#career-kills/#career-wins/#career-best/#xp-fill/#xp-text` **有 JS**（`10043-10054`），但头像/昵称无 |
| `#mute` `♪` | `3380` | ✅ 有绑定（`10131`），但**不在大厅布局内**，是全局悬浮按钮（`bottom:12px`） |
| 扩展注入的「军械库」大按钮 `#armory-open-btn` | 动态创建于 `13458-13468`，插入 `.cod-footer` 的 `#deploy-btn` 之前 | ✅ 绑 `openArmory`（`13464`）——**说明“往 footer 插按钮”这条路已被验证可行** |
| 扩展注入的 `#fdc-perk-btn`（PERKS） | `15031-15033`（插入位置在 `15024-15035` 一带） | ✅ 绑 `openPanel`（`15115`） |
| 扩展注入的 5 个模式按钮 | `16127-16135`，插进 `.cod-modes` | ✅ 由 `initLobby` 的 `.mode-btn` 委派绑定（`10102-10106`） |

---

## 七、给“商店 / 活动 / 排行 / 设置”的实现建议

### 7.0 通用骨架（4 个面板都适用）

**放代码的位置**：在 `19492` 那个 `<script>` 之后、`</body>` 之前新加第 15 个 `<script>`（IIFE + `'use strict'` + `if (!window.GAME) return;`）。理由：

- 所有扩展模块都是这个模式（`12804-12807`、`15950-15955`）；
- `GAME` 在 `11813` 已就绪，晚于它的脚本一定拿得到；
- **不要动 `initLobby`/`startMatch`**，避免 `15912` 记录的双绑定问题。

**面板 DOM 直接抄 `#guide`（`3375`）**：

```html
<section id="shop" class="screen dim hidden">
  <div class="modal panel" style="width:min(760px,92vw)">
    <div class="eyebrow">STORE</div>
    <h2>商店</h2>
    <!-- 内容 -->
    <div class="modal-actions">
      <button id="shop-close" class="btn primary">关闭</button>
    </div>
  </div>
</section>
```

可直接复用的类（行号）：

| 类 | 行号 | 用途 |
|---|---|---|
| `.screen` | `86-95` | 全屏遮罩（`position:absolute; inset:0; z-index:30`） |
| `.screen.dim` | `97-100` | 更暗 + `blur(9px)` 的弹窗底 |
| `.panel` | `102-107` | 切角边框面板 |
| `.modal` | `1573-1577` | 弹窗内容盒：`width:min(490px,91vw); padding:35px; text-align:center` |
| `.modal-actions` | `1592-…` | 按钮行 |
| `.eyebrow` | `109-124` | 小标题 + 前导线 |
| `.btn` / `.btn.primary` / `.btn.ghost` / `.btn.danger` | `133/152/163/168` | 按钮四态 |
| `.hidden` | `46-48` | `display:none !important`，开关面板就用它 |
| `.cod-mode` / `.cod-nav-item` | `2850` / `2667` | 列表项视觉 |

**`.cod-*` 家族（大厅布局骨架，全部只做样式、无行为）**

| 类 | 行号 | 用途 |
|---|---|---|
| `.cod-shell` | `2650` | 大厅外壳（网格布局） |
| `.cod-nav` / `.cod-nav-item` | `2656` / `2667` | 左侧 6 项导航（`.active` 由 HTML 静态指定，`2690`） |
| `.cod-top` / `.cod-player` | `2701` / `2714` | 顶部玩家条（等级/XP/钱包） |
| `.cod-title` | `2812` | 中上 `MULTIPLAYER / 多人对战` |
| `.cod-main` | `2832` | 三栏主区 |
| `.cod-modes` / `.cod-mode` | `2844` / `2850` | 左栏模式卡（扩展就插这里，`16118`） |
| `.cod-center` / `.cod-maps` | `2913` / `2920` | 中栏地图卡 |
| `.cod-brief` | `2945` | 中栏地图简报 |
| `.cod-diff` | `3002` | 难度按钮组（`data-diff`，`10107-10111`） |
| `.cod-loadout` | `3034` | 右栏配装面板 |
| `.cod-footer` | `3053` | 底部条（含 `.cod-online` `3066`、`.cod-start` `3073`、`.cod-tools` `3106`） |

**`.fdc-*` 家族（终极技能/Perk 模块的动态样式，是现成的“卡片网格 + 弹窗”范本）**

| 类 / id | 行号 | 用途 |
|---|---|---|
| `#fdc-perk-screen` | `15047`（DOM）、`15177`（CSS） | Perk 全屏面板，`class="screen"` 同款用法 |
| `.fdc-shell` / `.fdc-head` / `.fdc-back` / `.fdc-title` / `.fdc-body` / `.fdc-foot` | `15178-15186` | 面板骨架（返回按钮 + 标题 + 滚动区 + 页脚） |
| `.fdc-slot` / `.fdc-slot-head` / `.fdc-grid` / `.fdc-card` / `.fdc-ico` / `.fdc-cinfo` | `15188-15204` | **两列卡片网格**，`商店/活动` 可直接抄这套视觉 |
| `#fdc-panel` / `.fdc-panel-box` / `.fdc-cell` / `.fdc-check` | `18306-18323` | 二级选择弹窗（`openPanel` `18267` / `closePanel` `18275`） |
| `#fdc-toast` | `18437`（DOM）、`18331`（CSS） | **挂在 `body` 的提示条**，大厅可见 —— 大厅提示可照抄 |

**开关方式**（原生就是这套，没有通用 `openModal`）：

```js
el.classList.remove('hidden');  // 开
el.classList.add('hidden');     // 关
```
> **未找到** 通用 `openModal/closeModal`。现有的 `openXxx/closeXxx` 全是**各模块私有**：`openDetail` `12989` / `closeDetail` `13043`、`openArmory` `13220` / `closeArmory` `13234`、`openWheel` `14444` / `17237`、`openPanel` `15115` / `18267`，**都在各自 IIFE 里，外部调不到**（`openArmory` 只能通过 `#armory-open-btn` 点击触发）。

**导航按钮改造**：4 个死按钮没有 id，**必须加 id**（如 `shop-btn / event-btn / rank-btn / home-btn`），否则只能用 `document.querySelectorAll('.cod-nav-item')[2]` 这种脆定位。加完在扩展里 `byId('shop-btn').addEventListener('click', openShop)`，并手动切 `.active` 类（原生没有这逻辑）。

**提示条**：**不要用 `toast()`**（在大厅不可见，见 4.4）。自建一个 `position:fixed` 的提示元素，或复制 `#fdc-toast` 的做法（`18437-18441`，挂在 `body`，用 `.show` + `animationend` 收尾）。

### 7.1 商店

| 可复用资产 | 行号 | 用法 |
|---|---|---|
| 15 个涂装 `GAME.CAMOS` | `3758` + `18572-18577` | `[id,名,'#hex']`，可直接渲染色块（军械库已这么做：`13081-13084`） |
| 武器 23 键 / 可装备 14+5 `GAME.WEAPONS` / `GAME.PRIMARY` / `GAME.SECONDARY` | `11446/11449/11450` | 展示名称/图标/数值（`w.name/short/icon/damage/rpm/range/control`） |
| 配件 `GAME.ATTACH` | `3648`、`11447` | 5 个槽位的 `opts` |
| 生效接口 | `GAME.setCamo` `11662`、`GAME.selectWeapon` `11552`、`GAME.setAttach` `11595`、`GAME.giveWeapon` `11574` | 购买后立即应用 |
| 音效 | `GAME.sfx('click')` `11637` | 按钮反馈 |

**必须自建的部分**：

- **货币**：钱包是死的（6.3）。建议独立键 `frontline-shop-v1` → `{cp: 2500, gold: 1250, owned: {...}}`。
- **不要把 `cp/gold` 放进 `career`**：`loadCareer()` 只回填 6 个字段（`10016-10023`），下次启动就丢。
- **展示端**：钱包节点无 id，只能 `document.querySelector('.wallet b')`（CP）和 `.wallet b.gold`（金币）取文本节点后改写；建议顺手在 `3373` 行给两个 `<b>` 加 id（这是唯一一处必须改 HTML 的刚需）。
- **“已拥有”概念不存在**：`PRIMARY` 里所有枪一直可用，没有解锁表。所以商店要么卖“涂装/配件”（有真实效果），要么卖“装饰性货币消耗”，不要假装锁枪。

### 7.2 活动

| 可复用资产 | 行号 | 用法 |
|---|---|---|
| 模式注册 `GAME.registerMode(id, def)` | `11478` | `{name, onStart, resultTitle, resultDesc, onUpdate?}`，5 个现成范本：`16448/16527/16623/16788/16913` |
| 模式按钮注入先例 | `16110-16138` | 造 `button.cod-mode.mode-btn[data-mode]` 插进 `.cod-modes`，再靠 `10102` 的委派绑定 |
| 事件 | `matchStart` `10423`、`matchEnd` `10517`、`kill` `7571`、`wave` `8176`、`streak` `8220`、`hudTick` `10621` | 做“每日任务”的计数源 |
| 横幅/提示 | `ensureBanner` `16141`、`showBanner` `16149` | 全屏提示，可复用样式思路（`.ext-banner`） |
| 结算加成 | `resultTitle/resultDesc` 覆写 `10499-10500` | 活动专属结算文案 |

**建议**：活动页 = 任务列表 + 奖励进度条。进度存独立键（同 7.1）；奖励发放挂 `GAME.on('matchEnd')`，`if (p.aborted) return;`，按 `p.kills / p.winner / p.mode` 结算。

### 7.3 排行

| 现实情况 | 证据 |
|---|---|
| **没有任何排行榜数据源** | grep `排行/leaderboard` 仅命中 `3373` |
| 本机只有 6 个生涯数 | `10016-10023` |
| 有现成的 bot 名字池，可造假数据 | 队友：`['猎鹰','寒锋','白狼','铁壁','夜航','苍岚','赤霄','山鹰','曙光']`；敌人：`['毒刺','沙暴','黑曼巴','秃鹫','猎犬','残响','夜魔','恶狼','血鸦','雷鸣']`（`8952`） |
| 军械库「数据」页已有 K/D 派生算法可抄 | `readCareer` `12826-12838`、`renderStats` `13109-13119`（`deaths || matches*8` 估算，`kd`，`mins`） |
| 军衔换算现成 | `12824-12825` + `13117-13119` |

**建议**：排行页三块 = ①本机战绩卡（读 `GAME.career`）②自建 `frontline-leaderboard-v1`（每场 `matchEnd` 写入 `{name:'苍鹰 01', kills, wins, xp, ts}` 快照）③用 `8952` 的名字池生成 9 条“AI 玩家”做视觉填充，并明确标注为本地模拟。

### 7.4 设置

| 现实情况 | 证据 |
|---|---|
| `#guide`（`3375`）是「作战手册」，不是设置 | 标题 `作战手册 / FIELD MANUAL` |
| 设置按钮错绑 | `10116` |
| **没有任何设置面板 / 设置项代码** | grep `设置` 仅命中 `3373` |
| 音量不可控（只有静音开关） | 4.2 |
| 难度是按钮组，可当设置项复用 | `10107-10111`（`.difficulty button` + `data-diff`） |
| 移动端判定 | `MOBILE` `3399`；`body.is-mobile` 样式族 `2265+` |

**建议**：

- **不要复用 `#guide`**（会丢作战手册）。新建 `#settings`，沿用 7.0 骨架；给 `#guide-btn` 改绑到设置，作战手册另给一个入口（或把手册作为设置里的一个 tab）。
- 可实现的设置项：
  - **静音**：`document.getElementById('mute').click()`（唯一外部手段），并按 `#mute` 的 `textContent`（`'×'`/`'♪'`，`4110`）反推当前状态。
  - **音量**：**做不到**，除非改 `AudioSystem`（`4075-4111`）——报告层面明确写“无 API”。
  - **画质**：`LOW`（`3400`，受 `MOBILE` 或 `?low` 控制）、`CAST_SHADOW`（`18675`，`detectLowDevice` `18712-18719`）可读，但**改后需重载页面**（`GAME.reload()` `11811`）。
  - **难度**：直接改 `GAME.difficulty = 'easy'|'normal'|'hard'`（setter `11651-11653`）。
  - **默认地图/模式**：`GAME.setMode(id)` `11549`；地图无 setter（`selectedMap` 是闭包变量，只能点 `.map-card`）。
- 设置持久化：独立键（如 `frontline-settings-v1`），**不要塞 career**。

### 7.5 主页

**建议**：不要新造一个“主页”，而是把现有大厅主区当作主页 —— 点击「主页」时：

1. 切 `.cod-nav-item` 的 `.active`（现在没人做，`3373`）；
2. 若之前开着 `#shop/#event/#rank` 面板就 `classList.add('hidden')` 收掉；
3. 需要“仪表盘”时，用 7.0 的 modal 展示 `GAME.career` 的 6 个字段 + 最近一场（自建键里读）。

### 7.6 事件驱动接入模板（可直接用）

```js
<script>
(function () {
  'use strict';
  var G = window.GAME;
  if (!G) { console.warn('[lobby-ui] GAME 未就绪'); return; }
  var KEY = 'frontline-shop-v1';
  function load() { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { return {}; } }
  function save(d) { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) {} }
  function byId(id) { return document.getElementById(id); }

  // 赛后发奖励：唯一稳定钩子（10517）
  G.on('matchEnd', function (p) {
    if (p.aborted) return;                       // 中途退出不发
    var d = load();
    d.cp = (d.cp || 0) + p.kills * 2 + (p.winner === 0 ? 50 : 0);
    save(d);
    // 刷新大厅数字：钱包无 id，只能按 class 取
    var cpEl = document.querySelector('.wallet b');
    if (cpEl) cpEl.textContent = d.cp.toLocaleString();
    var killsEl = byId('career-kills');          // career 已由 10511 更新
    if (killsEl) killsEl.textContent = G.career.kills.toLocaleString();
  });

  // 面板开关：原生只有 classList 切换（.hidden，46）
  function open(id) { var e = byId(id); if (e) e.classList.remove('hidden'); }
  function close(id) { var e = byId(id); if (e) e.classList.add('hidden'); }
  // 注意：不要用 toast()（#toast 在 #hud 内，大厅不可见）
})();
</script>
```

---

## 八、风险与“未找到”清单（避免踩坑）

| 项 | 结论 | 搜索关键词 |
|---|---|---|
| 通用 `openModal / closeModal` | **未找到** | `function open[A-Z]` / `function close[A-Z]` / `\.modal` |
| 钱包 JS | **未找到**（只有静态文字） | `wallet` / `CP` / `金币` |
| 商店 / 活动 / 排行 逻辑 | **未找到**（三处仅 HTML 文字） | `shop` / `store` / `leaderboard` / `排行` / `活动` / `商店` |
| 设置面板与设置项 | **未找到** | `设置` / `settings` |
| 音量变量 / `setVolume` | **未找到**（仅实例字段 `muted`、`master.gain=0.36`） | `volume` / `muted` / `masterVolume` |
| `saveCareer` / `updateCareer` 导出 | **未导出**（闭包私有） | `GAME.` 全量比对 `11444-11812` |
| `RANKS` / `RANK_XP` 导出 | **未导出**（`12824-12825` 有同值副本） | 同上 |
| 排行榜数据 | **未找到** | `leaderboard` / `rank` |
| 死亡数持久化 | **未找到**（core 不记 `deaths`；军械库用 `matches*8` 估算，`12836`、`13113`） | `deaths` |
| 大厅可见 toast | **不存在**（`#toast` 在 `#hud` 内） | div 配平 `3358-3365` |
| `GAME.refreshLobby` 幂等性 | **不安全**（`10148-10151` 在守卫外；`15912` 已记录双绑定） | `_bound` / `initLobby` |
| 面板层级 | `.screen` 是 `z-index:30`（`89`）；扩展面板常用 `200`（如 `#fdc-panel`，`18306`）；新面板若被 HUD 遮挡，需自行抬 `z-index` | `.screen` / `z-index` |

**行号可信度说明**：本报告所有行号来自 grep 与 read 工具的 `offset` 读取，两者相互校验一致（文件总行数 19,779）。大厅相关元素集中在第 `3373` 行单行 HTML 内，务必用“行号 + char offset”双定位，直接按行号搜索子串会命中整行。
