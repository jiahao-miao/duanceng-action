# 交接文档 · 断层行动 安卓移植（v1 扩展层）

> 写给"下一次会话的我自己"或任何人。当前构建是可用的，别再从头摸索。

## 一、当前状态（2026-12-12 21:41）

**可用 APK**：
```
D:\onedrive\Desktop\DuanCengAction\app\build\outputs\apk\release\app-release.apk
```
2.01 MB，已 release 签名，minSdk 24 / targetSdk 37，横屏全屏。

已在 MuMu（Android 12）真机实测通过：
- 大厅正常渲染（扩展层未破坏游戏）
- 商店面板打开 / 购买扣款 / 角标切换 / Toast —— 全部正常
- 活动 / 排行 / 设置 面板 —— 全部正常
- **进入比赛正常**（修复了扩展涂装导致的崩溃）
- 扩展层控制台日志：
  ```
  [EXP] 扩展层启动，GAME v2.0
  [EXP] 已修正 6 个扩展涂装的颜色格式（数字 → #rrggbb）
  [EXP] 就绪：商店/活动/排行/设置 已接入
  ```

## 二、这一轮做完的事

### 1. 大厅功能补全（改了 index.html）
原游戏大厅左侧 6 个导航里，**主页 / 商店 / 活动 / 排行 四个是死按钮**（无 id、无任何绑定），"设置"错绑到了"作战手册"。底部 `▣ 👥 ♪` 三个按钮也是死的。

现在全部接通：

| 位置 | 原状态 | 现在 |
|---|---|---|
| 主页 | 死按钮 | 关闭面板回到主页 |
| 军械库 | 正常 | 保留游戏原逻辑 |
| 商店 | 死按钮 | 全新面板：6 涂装 + 5 称号 + 3 头像框，可购买、可装备 |
| 活动 | 死按钮 | 4 个每日任务，进度条 + 领取奖励 |
| 排行 | 死按钮 | 13 名榜单（12 AI + 玩家本人），按 XP 排序 |
| 设置 | 错绑作战手册 | 真设置面板：音效/震动/FPS/触控透明度/触控大小/重置存档 |
| 底部 ▣ | 死 | 打开设置 |
| 底部 👥 | 死 | 打开排行 |
| 底部 ♪ | 死 | 音效开关 |

**货币系统**（原来顶栏 `2,500 CP / 1,250 金币` 是写死的静态文字）：
- 新增独立存档键 `fdc-meta-v1`（**没有**塞进 `frontline-career-v1`，因为游戏的 `loadCareer()` 只保留 6 个字段，塞进去下次启动就丢）
- 每局结束按表现发 CP：`60 + 击杀×12 + 爆头×15 + 胜利150`，胜利额外 80 金币
- 中途退出只发 40%

### 2. 修掉一个会导致"进不了游戏"的 bug ⭐
**现象**：买了商店里的扩展涂装后，点开始进比赛，直接退回大厅，console 报
`Uncaught TypeError: base.replace is not a function @4626`

**根因**：第 13 段脚本（武器扩充包）用 `G.registerCamo('dragon', '龙纹', 0x5a1f24)` 注册涂装，第 3 个参数是**数字**；但主引擎 `camoTex()`（约 4626 行）按字符串处理：
```js
const cfg = CAMOS.find(v => v[0] === id), base = cfg ? cfg[2] : '#4a5247';
const hex = base.replace('#', '');   // ← 数字没有 .replace，崩
```
比赛开始时重建 viewmodel 会调 `camoTex(loadoutCamo[weapon])`，于是必崩。

**修法**（在 `expansion.js` 的 `boot()` 最开头，进入游戏其他逻辑之前）：
```js
function normalizeCamoColors() {          // 把所有数字色统一成 '#rrggbb'
  var C = window.GAME.CAMOS;
  for (var i = 0; i < C.length; i++) {
    if (typeof C[i][2] === 'number')
      C[i][2] = '#' + ('000000' + (C[i][2] & 0xffffff).toString(16)).slice(-6);
  }
}
```
这一并也修好了军械库里选这些扩展涂装的问题。

### 3. Android 10 (API 29) 容器层适配（改了 MainActivity.java，942 行）
- **返回键三态**：第 1 次派发 `Escape` 给页面（页面 10830 行监听并 `pauseMatch()`）→ 第 2 次 Toast 提示 → 第 3 次退出，3 秒超时回第一态
- **手势导航边缘误触**：`setSystemGestureExclusionRects()`（API 29+），左右各 56dp，躲开系统的边缘返回手势
- **音频解锁**：`dispatchTouchEvent` 首次 DOWN 时 resume AudioContext
- **禁用长按菜单**：`setLongClickable(false)` + 监听器返回 true
- **加载失败兜底**：主框架 onReceivedError 时显示原生深色错误页 + 重试按钮，不再黑屏
- **全屏视频/画布**：onShowCustomView / onHideCustomView
- **关掉 WebView 强制深色**（`FORCE_DARK_OFF`，API 29–32）：Android 10 的强制深色会把游戏配色压暗，这条很关键
- **API 版本审查**：API 26/28/29/30/33 全部做了版本判断，`javap` 验证过 API 33 类型没泄漏到主类

## 三、待办（下一轮接着做）

1. **赛后奖励实测**：`GAME.on('matchEnd')` 钩子已注册，但还没在真机打完一整局验证到账。验证方法：打一局 → 回大厅 → 看 CP 是否增加、活动任务进度是否前进。
2. **Android 10 真机验证**：MuMu 是 Android 12，用户手机是 Android 10。重点验证：返回键三态、边缘手势排除、强制深色关闭、音频。
3. **android10-research agent 的报告**：还在跑，完成后写到 `_dev/android10-notes.md`，读一遍看有没有遗漏的坑。
4. **称号/头像框视觉验证**：买了装备后回大厅，看昵称旁徽章和头像框描边是否出现。
5. 可选：商店增加"武器购买"（目前只卖涂装/称号/头像框，因为动态往 `PRIMARY` 加武器要重渲染武器列表，风险高）。

## 四、怎么继续干活

### 改扩展层（推荐流程）
```powershell
# 1. 改 _dev/expansion.js 或 expansion.css
# 2. 重新注入 index.html（幂等，会覆盖旧块，自动备份到 _dev/backup/）
& 'C:\Users\86138\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\python.exe' `
  'D:\onedrive\Desktop\DuanCengAction\_dev\inject.py'

# 3. 构建
$env:JAVA_HOME='D:\androidstudio\jbr'
$env:GRADLE_USER_HOME='D:\AndroidProjects\_gradle-home'
cd D:\onedrive\Desktop\DuanCengAction
.\gradlew.bat assembleRelease --console=plain

# 4. 装到模拟器
& 'D:\Program Files\Netease\MuMuPlayer-12.0\shell\adb.exe' -s 127.0.0.1:16384 install -r `
  'D:\onedrive\Desktop\DuanCengAction\app\build\outputs\apk\release\app-release.apk'
```

### 浏览器快速看面板（不用等模拟器）
```
# 在 Chrome 打开，加 ?exp=shop / ?exp=events / ?exp=rank / ?exp=settings
file:///D:/onedrive/Desktop/DuanCengAction/app/src/main/assets/index.html?exp=shop
```
（`?exp=xxx` 是我加的调试入口，会在 1 秒后自动打开对应面板）

### 模拟器
MuMu 更新后路径和启动方式都变了：
```powershell
# 启动实例（旧的 MuMuPlayer.exe 已经不存在了）
& 'D:\Program Files\Netease\MuMuPlayer-12.0\nx_main\MuMuManager.exe' control -v 0 launch
# 查状态
& 'D:\Program Files\Netease\MuMuPlayer-12.0\nx_main\MuMuManager.exe' info -v 0
# adb 端口仍是 16384
& 'D:\Program Files\Netease\MuMuPlayer-12.0\shell\adb.exe' -s 127.0.0.1:16384 devices
```
坐标是 2560x1440（截图同坐标系），导航按钮 x≈70，商店 y≈738、活动 y≈862、排行 y≈985、设置 y≈1087。

### 构建踩过的坑
- `app\build\intermediates\incremental\packageRelease` 被 OneDrive 或句柄锁住会导致 `packageRelease FAILED`，删掉这个目录重试即可
- **不要用 PowerShell 5.1 跑带中文的 .ps1**（GBK 读取会解析失败），用 Python 脚本或纯 ASCII
- 构建缓存必须 `GRADLE_USER_HOME=D:\AndroidProjects\_gradle-home`，C 盘空间紧

## 五、文件说明

| 文件 | 作用 |
|---|---|
| `_dev/expansion.js` | 扩展层全部逻辑（37 KB） |
| `_dev/expansion.css` | 扩展层样式（15 KB） |
| `_dev/inject.py` | 把上面两个注入 index.html（幂等 + 备份） |
| `_dev/inject.ps1` | 同上的 PowerShell 版（有中文编码问题，别用） |
| `_dev/api-report.md` | 游戏内部 API 清单（46 KB，逐条带行号，非常有价值） |
| `_dev/shots/` | 真机 + 浏览器截图 |
| `_dev/backup/` | index.html 注入前备份（最近 5 份） |
| `app/src/main/assets/index.html` | 游戏本体 + 注入的扩展块（1,406,163 B） |
| `app/src/main/java/.../MainActivity.java` | 安卓容器层（942 行） |

**原始游戏文件哈希**（想还原游戏本体时核对）：
`257611789F32E10E4D54D6E22BEEEA620A775282468B2D0EC2E1C236C383D177`
还原：`Copy-Item _dev\backup\index-20261212-213056.html app\src\main\assets\index.html`
（注意：还原后要重新跑 inject.py 才能把扩展层加回来）
