# 断层行动 2.4 Beta 1 · 局域网联机协议与使用说明

配套文件（都在本目录）：

| 文件 | 作用 |
| --- | --- |
| `lan_server.py` | 局域网联机服务器（Python 3 标准库，单文件，无第三方依赖） |
| `lan_selftest.py` | 自动化自测：真启动服务器 + 多客户端走完整流程，逐项输出 `[PASS]/[FAIL]`，失败非零退出 |
| `lan_selftest.log` | 最近一次 `python lan_selftest.py` 的完整输出 |
| `LAN_PROTOCOL.md` | 本文件：玩家启动方式 + 前端集成协议 |

- 服务器默认版本标识：`name = "断层行动 2.4 Beta 1"`，`version = "2.4-beta1"`。
- 全部房间、玩家、事件都在**内存**里；不写数据库、不落盘，服务器进程重启后全部清空。

---

## 1. 玩家怎么联机（同一 Wi-Fi）

1. 所有设备（电脑 / 手机 / 平板浏览器）连接到**同一个 Wi-Fi / 局域网**。
2. 只需要**一台设备**运行服务器（装 Python 3.8+，无需 `pip install` 任何东西）；其他设备只要有浏览器。
3. 在服务器那台设备的终端进入本目录，运行：

   ```bat
   python lan_server.py --html "<HTML路径>"
   ```

   例如：

   ```bat
   python lan_server.py --html "断层行动html 2.4 Beta 1.html"
   ```

   如果 `python` 命令不存在，可试 `py -3 lan_server.py --html "<HTML路径>"`。
   `--html` 路径可以带空格、可以用绝对路径；服务器只在启动时从这**一个固定文件**读取 HTML。

4. 终端会打印本机局域网 IP 列表和访问地址，例如：

   ```text
   ==============================================================
     断层行动 2.4 Beta 1 · 局域网联机服务器
   ==============================================================
   监听地址 : 0.0.0.0:8765
   本机局域网 IP: 192.168.1.216
   访问地址（同一 Wi-Fi 下，浏览器打开）:
     http://192.168.1.216:8765/
   本机自测 : http://127.0.0.1:8765/
   HTML     : D:\...\断层行动html 2.4 Beta 1.html
   空闲清理 : 每 30s 扫描一次；非房主 90s 无同步将被移出房间
   ```

5. 所有玩家（包括开服务器的那台）在浏览器打开 `http://<打印出来的IP>:8765/`。
   - 打开的页面和接口**同源**（都由本服务器提供），不会遇到 `file://` 的 CORS 问题。
   - 不要再直接双击 HTML 文件进游戏，否则页面是 `file://` 或 `null` 源，无法访问服务器 API。
6. 一台开房，其他人用房间码加入；房主开始后进入对局。

### 可选启动参数

| 参数 | 默认 | 说明 |
| --- | --- | --- |
| `--port 8765` | `8765` | 监听端口；被占用时换一个，所有玩家 URL 里的端口跟着换。`--port 0` 表示随机空闲端口（实际端口见启动打印） |
| `--html "<路径>"` | 无 | 要托管的游戏 HTML；不传时 `GET /` 返回内置提示页。路径不存在 / 不是文件 / 为空时启动失败并返回退出码 2 |
| `--host 0.0.0.0` | `0.0.0.0` | 监听地址。默认绑定所有 IPv4 网卡供局域网访问；`127.0.0.1` 仅供本机自测 |
| `--clean-interval 30` | `30` | 空闲清理线程扫描间隔（秒），一般不用改；自测会调小 |
| `--idle-timeout 90` | `90` | 非房主多少秒没有 sync/action 视为离线（秒），一般不用改；自测会调小 |

### 连不上时按顺序排查

1. **确认装的是带联机功能的那份 HTML**：`--html` 指向的必须是含联机大厅的 Beta 1 页面。
2. **Windows 防火墙**：首次运行弹出“是否允许 Python 访问网络”时，勾选**专用网络**并允许；若已误点取消，到“Windows Defender 防火墙 → 允许应用通过防火墙”里给 `python.exe` 放行专用网络。服务器那台电脑的当前网络配置文件应是“专用网络”。
3. **手机 / 其他电脑打不开打印的 IP**：确认在同一路由器 / 同一 Wi-Fi（不要一个连主路由、一个连访客网络或光猫）；有些路由器开了 **AP 隔离 / 客户端隔离**，设备之间不能互访，需要在路由器关闭该选项。
4. **IP 选错**：多网卡机器（VPN、WSL、虚拟机、热点）会打印多个 IP，选和玩家在同一网段的那个（通常 `192.168.x.x` / `10.x.x.x`）。
5. **端口被占用**：换 `--port 8766` 重开，URL 端口同步改。
6. 本机排查：浏览器打开 `http://127.0.0.1:8765/api/health`，应看到 `{"ok":true,...}`。

### 运行限制（玩家需要知道）

- 服务器只托管**单个 HTML 文件**（`GET /`）；不会托管该 HTML 旁边的图片 / JS / WASM 等外部资源，也不提供目录浏览或任意文件下载。若游戏 HTML 依赖同目录静态资源，需要先把资源内联进 HTML。
- 仅支持 IPv4。没有 HTTPS；鉴权只靠创建/加入时下发的随机 token，**适用于可信局域网联机**，不要直接暴露到公网。
- HTML 在启动时读入内存；重新构建 HTML 后需要重启服务器。
- 进程退出（Ctrl+C / 关闭窗口）即解散全部房间。

---

## 2. 给前端集成：通用约定

- **Base URL**：与页面同源，前端一律用相对路径 `/api/...` 即可（例如 `fetch("/api/room/sync", ...)`）。
- **数据格式**：请求与响应都是 UTF-8 JSON。
- **CORS**：所有响应（含 HTML、错误、OPTIONS 预检）都带
  `Access-Control-Allow-Origin: *`、`Access-Control-Allow-Methods: GET, POST, OPTIONS`、`Access-Control-Allow-Headers: Content-Type`。
- **禁止缓存**：所有响应带 `Cache-Control: no-store, no-cache, must-revalidate, max-age=0`、`Pragma: no-cache`、`Expires: 0`。
- **POST 要求**：
  - 必须 `Content-Type: application/json`（可带 `; charset=utf-8`）；否则 `415`。
  - 必须带 `Content-Length`；不支持 `Transfer-Encoding: chunked`（`411`）。
  - 请求体必须是一个 JSON 对象（不能是数组/标量），UTF-8；空 body、坏 JSON、`NaN`/`Infinity` 字面量一律 `400`。
  - 请求体上限 **1,048,576 字节（1MB）**；超过返回 `413` 并关闭连接。
- **只接受指定方法**：`GET /api/health`、`GET /api/rooms`、`GET /`（HEAD 亦可）以及 `OPTIONS` 预检；其余接口只接受 `POST`。方法不对返回 `405`。
- **错误统一格式**：所有 4xx/5xx（含未知路径、路径穿越尝试）都返回 JSON `{"error": "中文说明"}`，不会返回 HTML 错误页。
- **路径安全**：`/` 只返回启动时由 `--html` 指定的那一个文件；任何其他非 `/api/` 路径（`/lan_server.py`、`/../...`、`/%2e%2e/...`、`/index.html`……）一律 `404`。服务器从不按 URL 访问文件系统。
- **时间**：`serverTime`、`startAt`、`endedAt`、`joinedAt`、`lastSeen`、`ts` 都是**服务器时钟的 Unix 毫秒**。

### 错误码表

| HTTP | 含义 / 典型场景 |
| --- | --- |
| 400 | 参数缺失或类型错误；JSON 解析失败；`state` / `events` / `since` 校验失败；不支持的事件类型或 action；房间码格式非法 |
| 403 | 非房主调用房主操作；token 不匹配；玩家已不在房间（被踢 / 主动离开 / 离线超时 / 房间已被关） |
| 404 | 房间不存在或已关闭；未知接口 / 未知路径；`kick` 的目标不在房间 |
| 405 | 方法不允许（如 GET 调 `/api/room/create`、POST 调 `/api/health`） |
| 408 | 读取请求体超时（客户端发得太慢，少见） |
| 409 | 业务状态冲突：房间已满（8 人）、房间已开局 / 已结束无法加入、不足 2 人不能 start、重复 start/finish、`setMap`/`setMode` 不在大厅状态 |
| 411 | 缺少 `Content-Length` 或使用分块传输 |
| 413 | 请求体超过 1MB |
| 415 | `Content-Type` 不是 `application/json` |
| 500 | 服务器内部错误（正常使用不应出现；同样返回 `{"error": ...}`） |
| 503 | 房间码生成重试耗尽（几乎不可能） |

---

## 3. 数据模型

### 3.1 房间（`room`）

所有返回 `room` 的接口里，`room` 都带**完整公开玩家列表**（不含 token）：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `code` | string | 房间码，4–6 位大写字母/数字，服务端生成（当前为 4 位，去掉了易混淆的 `I O 0 1`）；join 等接口传小写也接受（服务端自动转大写） |
| `name` | string | 房间名，1–40 字符；缺省或全空白时为 `未命名房间` |
| `mode` | string | 模式 id（游戏现有：`tdm` `domination` `snd` `ffa` `gungame`）；缺省 `tdm`，最长 32 字符，服务端不校验取值 |
| `map` | string | 地图 id（游戏现有：`harbor` `desert` `snow` `hotel` `nuketown`）；缺省 `harbor`，最长 32 字符，服务端不校验取值 |
| `state` | `"lobby"` \| `"playing"` \| `"ended"` | 状态机：`lobby --start--> playing --finish--> ended`；`ended` 后不能回到大厅或再次 start，只能由房主 `close` 或玩家离开 |
| `hostId` | string | 当前房主玩家 id |
| `capacity` | number | 固定 `8` |
| `players` | Player[] | 按**加入顺序**排列的公开玩家列表（房主顺延也按这个顺序） |
| `createdAt` / `updatedAt` | number | 服务器毫秒时间 |
| `startAt` | number \| null | `start` 成功时的服务器时间；开局前为 `null` |
| `endedAt` | number \| null | `finish` 成功时的服务器时间 |
| `lastSeq` | number | 房间当前已分配的最大事件序号（无事件时为 0） |

### 3.2 玩家（Player，公开视图，绝不含 token）

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `id` | string | 随机 | 形如 `p` + 16 位十六进制；房间内唯一 |
| `name` | string | 创建/加入时必填 | 去首尾空白、去控制/零宽字符后 1–24 字符 |
| `team` | `0` \| `1` | 自动分队 | 建房者为 0；加入者补到人数较少的一队（相同时进 0 队），因此 2 人房是 0/1，8 人房是 4/4 |
| `ready` | boolean | `false` | 就绪标记 |
| `skin` | string \| number | `"default"` | 皮肤 id；string 最长 32 |
| `loadout` | object \| array \| string \| null | `{}` | 配装，序列化后 ≤ 4KB |
| `pos` | `{x,y,z}` | `{0,0,0}` | 位置，有限数字；服务端存为浮点 |
| `yaw` / `pitch` | number | `0` | 朝向（有限数字，服务端不归一化，按客户端约定传弧度或角度） |
| `pose` | string | `"stand"` | 姿态，1–24 字符 |
| `hp` | number | `100` | 生命值（有限数字） |
| `kills` / `deaths` / `score` | integer | `0` | 非负整数，上限 10^9（`kills/deaths/score` 传 `3.0` 这类整数值浮点也接受并转成整数） |
| `joinedAt` | number | 加入时刻 | 服务器毫秒时间 |
| `lastSeen` | number | 同 `joinedAt` | 最近一次 sync / action / leave 的服务器毫秒时间 |

> 鉴权字段 `playerId` + `token` 只在 `create` / `join` 的响应顶层返回一次，**不会**出现在 `room` 或 `players` 里。客户端自行保存（例如 `sessionStorage`），不要把 token 显示在界面或写进聊天。

### 3.3 事件（Event）

```json
{ "seq": 12, "from": "p1a2b3c4d5e6f7a8b", "type": "chat", "data": { "text": "集合！", "name": "玩家乙" }, "ts": 1798886600123 }
```

- `seq`：房间内单调递增、连续、唯一，从 1 开始；所有事件（客户端上报的 + 服务器产生的）共用同一序列。
- `from`：触发者玩家 id（**服务端根据 token 填**，不信任客户端自报的 from）。
- `type`：见下表。
- `data`：事件负载对象。
- `ts`：服务器写入队列的时间（毫秒）。

每房间是一个 **`maxlen=256` 的环形队列**：只保留最近 256 条；更早的事件被淘汰，但 `seq` 不回退、不复用。

---

## 4. 接口明细

以下示例中的 `...` 表示省略字段。所有成功响应都 HTTP 200。

### 4.1 `GET /api/health`

```json
{ "ok": true, "name": "断层行动 2.4 Beta 1", "version": "2.4-beta1", "rooms": 1, "serverTime": 1798886600000 }
```

`rooms` 是当前房间总数（含 lobby / playing / ended）。

### 4.2 `GET /api/rooms`

```json
{ "ok": true, "rooms": [
  { "code": "K7Q2", "name": "周五开黑", "players": 2, "capacity": 8, "mode": "tdm", "map": "harbor", "state": "lobby" }
], "serverTime": 1798886600000 }
```

- `players` 是**人数**（number），不是列表。
- 列出所有状态的房间；要只显示可加入的房间，前端按 `state === "lobby" && players < capacity` 过滤。

### 4.3 `POST /api/room/create`

请求：

```json
{ "name": "周五开黑", "playerName": "房主甲", "mode": "tdm", "map": "harbor" }
```

- `playerName` 必填；`name` / `mode` / `map` 可选（`null`、缺省、全空白字符串都回落到默认值 `未命名房间` / `tdm` / `harbor`）。

响应：

```json
{
  "ok": true,
  "room": {
    "code": "K7Q2", "name": "周五开黑", "mode": "tdm", "map": "harbor",
    "state": "lobby", "hostId": "p5f0c...", "capacity": 8,
    "players": [ { "id": "p5f0c...", "name": "房主甲", "team": 0, "ready": false, "skin": "default", "loadout": {},
                   "pos": { "x": 0.0, "y": 0.0, "z": 0.0 }, "yaw": 0.0, "pitch": 0.0, "pose": "stand",
                   "hp": 100, "kills": 0, "deaths": 0, "score": 0, "joinedAt": 1798886600000, "lastSeen": 1798886600000 } ],
    "createdAt": 1798886600000, "updatedAt": 1798886600000,
    "startAt": null, "endedAt": null, "lastSeq": 1
  },
  "playerId": "p5f0c...",
  "token": "qX3v...（secrets.token_urlsafe(24)，只在这里返回）",
  "serverTime": 1798886600000
}
```

同时写入一条 `join` 事件（`from = 新房主`，`data = {"playerId","name","host":true}`）。

### 4.4 `POST /api/room/join`

请求：`{ "code": "k7q2", "playerName": "玩家乙" }`（房间码大小写不敏感）。

成功：结构同 `create`（`ok / room / playerId / token / serverTime`），新玩家自动分队，写入一条 `join` 事件（`host:false`）。

失败：

| 情况 | HTTP | `error` 示例 |
| --- | --- | --- |
| 房间不存在 | 404 | `房间不存在` |
| 房间码格式非法（不是 4–6 位字母数字） | 400 | `房间码格式错误（应为 4-6 位大写字母或数字）` |
| `playerName` 为空 / 超 24 字符 / 非字符串 | 400 | `playerName 不能为空` 等 |
| 已满 8 人 | 409 | `房间已满（最多 8 人）` |
| 已开局 | 409 | `房间已开局，无法加入` |
| 已结束（`ended`） | 409 | `房间对局已结束，无法加入` |

> 名字允许重复（不要求唯一）；重名玩家用 `playerId` 区分。

### 4.5 `POST /api/room/sync`（轮询核心）

请求：

```json
{
  "code": "K7Q2",
  "playerId": "p5f0c...",
  "token": "qX3v...",
  "since": 10,
  "state": {
    "pos": { "x": 12.5, "y": 0.25, "z": -7.75 },
    "yaw": 1.5708, "pitch": -0.25, "pose": "crouch",
    "hp": 87, "kills": 2, "deaths": 1, "score": 150,
    "skin": "sniper_blue", "loadout": { "primary": "awp", "secondary": "pistol" },
    "team": 0, "ready": false, "name": "玩家乙"
  },
  "events": [
    { "type": "shot", "data": { "weapon": "ak", "origin": { "x": 1, "y": 2, "z": 3 } } },
    { "type": "hit",  "data": { "target": "p2...", "damage": 35, "headshot": false } },
    { "type": "ping", "data": { "t": 123456 } }
  ]
}
```

- `state`、`events`、`since` 都可省略。
- 一次请求内 **先全部校验、再一次性应用**：`state` 或 `events` 任何一项非法 → 整个请求 `400`，不会出现“位置改了一半”或“前几条事件已入队”。
- `state` 是**按字段合并**：只更新出现的字段，未出现的字段保持原值。`pos` 可以只给部分轴（`{"pos":{"z":3.5}}` 只改 z）。未知字段静默忽略（向前兼容）。
- 成功响应：

```json
{
  "ok": true,
  "room": { "code": "K7Q2", "state": "playing", "hostId": "p5f0c...", "players": [ ... ], "lastSeq": 12, ... },
  "players": [ { "id": "p5f0c...", ... }, { "id": "p2...", ... } ],
  "events": [
    { "seq": 11, "from": "p2...", "type": "chat", "data": { "text": "冲 B 点！", "name": "玩家乙" }, "ts": 1798886600100 },
    { "seq": 12, "from": "p5f0c...", "type": "start", "data": { "map": "snow", "mode": "domination", "startAt": 1798886600200, "players": [ ... ] }, "ts": 1798886600200 }
  ],
  "lastSeq": 12,
  "serverTime": 1798886600210
}
```

响应字段：

| 字段 | 说明 |
| --- | --- |
| `room` | 最新房间快照（含 `players`、`state`、`hostId`、`startAt` 等） |
| `players` | 与 `room.players` 相同的全量公开玩家列表（方便前端直接取） |
| `events` | `seq > since` 的事件，按下发顺序（即 `seq` 递增）；**排除自己发出的 `chat` / `emote`**；其余（含自己的 `shot/hit/kill/ping` 与服务器事件 `join/leave/kick/start/finish`）都返回。所有其他玩家的事件都会广播给每个同步者 |
| `lastSeq` | 房间当前最大事件序号。**客户端下次的 `since` 必须用它**，不要用 `events` 最后一条的 `seq`（因为你自己的 chat/emote 被过滤了，`events` 可能为空但 `lastSeq` 前进了） |
| `serverTime` | 服务器当前毫秒时间 |

`since`：非负整数（布尔、字符串、负数、小数 → 400）；省略或 `null` 等价于 `0`（返回当前仍保留的全部事件）。

#### `state` 字段校验规则

| 字段 | 规则 |
| --- | --- |
| `name` | 字符串，清洗后 1–24 字符 |
| `team` | 整数 `0` 或 `1`（`true`/`"1"` 均 400） |
| `ready` | 严格布尔 `true`/`false` |
| `skin` | 字符串（清洗后 1–32 字符）、整数 0–10^9，或 `null`（重置为 `"default"`） |
| `loadout` | 对象 / 数组 / 字符串 / `null`；序列化后 ≤ 4096 字节；不能含 `NaN`/`Infinity` |
| `pos` | 对象；`x`/`y`/`z` 各自可选，必须是有限数字（整数或浮点，不能是布尔/字符串） |
| `yaw` / `pitch` | 有限数字 |
| `pose` | 字符串，清洗后 1–24 字符 |
| `hp` | 有限数字 |
| `kills` / `deaths` / `score` | 非负整数或值为整数的浮点，≤ 10^9 |

> 提示：`ready` / `team` / `name` 如果既在 `state` 里每次上报、又通过 `action` 修改，容易用旧值把 action 的结果覆盖回去。建议轮询 `state` 只带移动/战斗字段（`pos/yaw/pitch/pose/hp/kills/deaths/score/skin/loadout`），`ready/team` 一律走 action 并采用 action 响应里的最新值；或者保证本地字段先更新再上报。

#### `events` 上报规则（客户端 → 服务器）

- `events` 必须是数组，单次最多 **64** 条；每条必须是对象，`type` 必须是下列之一：

| `type` | `data` | 说明 |
| --- | --- | --- |
| `shot` | 任意对象，序列化后 ≤ 2048 字节，如 `{ "weapon": "ak", "origin": {...} }` | 开火特效 / 音效广播 |
| `hit` | 同上，如 `{ "target": "p2...", "damage": 35, "headshot": false }` | 命中反馈 |
| `kill` | 同上，如 `{ "victim": "p2...", "weapon": "ak", "headshot": false }` | 击杀播报 |
| `ping` | 同上，如 `{ "t": 123456 }` | 游戏内标记 / 信号事件（与 `/api/health` 的存活探测无关） |
| `chat` | `{ "text": "..." }`（也兼容顶层 `text`） | 聊天；`text` 清洗后 1–200 字符；服务端重写为 `{ "text": ..., "name": 发送者当前名字 }` |
| `emote` | `{ "id": "cheer" }`（也兼容顶层 `id`/`emote`） | 表情 / 快捷语音；`id` 为非空字符串（≤32 字符）或 0–10^9 整数；服务端重写为 `{ "id": ..., "name": ... }` |

- `data` 缺省视为 `{}`；提供时必须是对象。
- `from` 永远由服务端填为当前鉴权玩家，客户端传的 `from` 会被忽略。
- 校验失败 → 400，且该请求携带的事件**一条都不会入队**。
- 入队后按 `seq` 分配；`since` 过滤规则对所有事件一视同仁（自己的 `chat/emote` 不回传）。

#### 自己的事件与 `chat/emote` 的推荐用法

- `chat` / `emote` 推荐直接走 **`action`**（见 4.6）：action 响应里的 `event` 就是刚入队的那条事件，发送者可直接上屏；之后自己的 sync **不会**再回放它，其他玩家 sync 时能收到（带 `from` 和 `data.name`）。
- 如果通过 sync 的 `events` 上传 `chat`/`emote`，发送者自己的响应里也不会包含这两条（和其他玩家看到的不对称），需要本地自行补显示；不推荐。
- `shot/hit/kill/ping` 即使来自自己也会回传（方便确认已入队），客户端按 `seq` 去重即可，或忽略 `from === 自己` 的对应特效。

### 4.6 `POST /api/room/action`

请求公共字段：`code`、`playerId`、`token`、`action`，再加各 action 自己的参数（直接放顶层；也兼容放在 `data` 对象里）。参数名有别名时优先用第一个。

成功响应统一为：

```json
{ "ok": true, "room": { ...含 players... }, "players": [ ... ], "lastSeq": 13, "serverTime": 1798886600300, ...按 action 附加... }
```

| `action` | 谁可以 | 参数 | 状态限制 | 行为 / 附加返回 |
| --- | --- | --- | --- | --- |
| `ready` | 任意玩家（改自己） | `ready`: 严格布尔（别名 `value`） | 任意状态 | 设置自己的 `ready`。无事件；`players` 快照可见 |
| `setTeam` | 任意玩家（改自己） | `team`: 整数 `0` 或 `1` | 任意状态 | 设置自己的 `team`。无事件；无人数/平衡校验 |
| `setLoadout` | 任意玩家（改自己） | `loadout`: 对象/数组/字符串/`null`，≤4KB | 任意状态 | 设置自己的配装。无事件 |
| `setMap` | 仅房主 | `map`: 字符串 1–32 字符（别名 `mapId`/`mapName`） | 仅 `lobby` | 改房间地图，否则 409 |
| `setMode` | 仅房主 | `mode`: 字符串 1–32 字符（别名 `modeId`） | 仅 `lobby` | 改房间模式，否则 409 |
| `start` | 仅房主 | 无 | 仅 `lobby`，且 **≥ 2 名玩家** | 状态→`playing`，记录 `startAt`，写入 `start` 事件；响应附加 `event`（就是该 `start` 事件）。**不要求全员 ready**（是否“全部就绪才亮开始按钮”由前端 UI 决定）。单人 → 409；非房主 → 403；非 lobby → 409 |
| `finish` | 仅房主 | 无 | 仅 `playing` | 状态→`ended`，记录 `endedAt`，写入 `finish` 事件；响应附加 `event` |
| `chat` | 任意玩家 | `text`: 字符串 1–200 字符（别名 `message`） | 任意状态 | 写入 `chat` 事件；响应附加 `event`（发送者用它上屏） |
| `emote` | 任意玩家 | `id`: 字符串 1–32 或整数（别名 `emote`/`emoteId`） | 任意状态 | 写入 `emote` 事件；响应附加 `event` |
| `kick` | 仅房主 | `target`: 目标玩家 id（别名 `targetId`/`kickId`） | 任意状态 | 目标必须存在且不是自己（自己 → 400，不存在 → 404）。移除目标并写入 `kick` 事件 + 目标视角的 `leave` 事件（`reason:"kicked"`）；响应附加 `kicked: 目标id`。被踢者的下一次 sync 返回 403 |
| `close` | 仅房主 | 无 | 任意状态 | 立即删除房间（连同事件队列）。响应 `{ "ok": true, "closed": true, "code": "...", "room": null, "serverTime": ... }`；其他玩家下一次 sync / action 返回 404 |
| `leave` | 任意玩家（自己离开） | 无 | 任意状态 | 同 `POST /api/room/leave`（见 4.7） |
| 其他 | — | — | — | 400 `不支持的 action: ...` |

> 所有被拒绝的 action（403/409/400）都不会修改房间的实质状态、不会产生事件、不会推进 `lastSeq`（仅可能刷新调用者的 `lastSeen` 与房间 `updatedAt`）。

### 4.7 `POST /api/room/leave`

请求：`{ "code": "...", "playerId": "...", "token": "..." }`（`action:"leave"` 等价）。

- 普通玩家离开：从 `players` 移除，写入 `leave` 事件（`from = 离开者`，`data = {"playerId","name","reason":"left"}`）。响应 `ok:true, deleted:false, room, players, left, hostId, hostChanged:false, lastSeq, serverTime`。离开者之后 sync → 403。
- **房主离开且还有其他人**：房主**顺延给最早加入的剩余玩家**（按加入顺序，即 `players` 里的下一位）。`room.hostId` 立即更新；`leave.data` 追加 `"newHostId": 新房主id`；响应 `hostChanged:true, hostId: 新房主id`。对局状态（playing/ended）保持不变。
- **最后一人离开（含房主）**：房间立即删除，响应 `{ "ok": true, "deleted": true, "room": null, "players": [], "left": "...", "hostId": null, "hostChanged": false, "code": "...", "serverTime": ... }`。
- 房间已不存在 → 404；玩家已不在房间 / token 错 → 403。

---

## 5. 服务器产生的事件

除了客户端上报的 `shot/hit/kill/chat/emote/ping`，服务器会在以下时机自动写入事件（同样占 `seq`、受 256 条环形上限约束）：

| `type` | 时机 | `from` | `data` |
| --- | --- | --- | --- |
| `join` | 建房成功 / 加入成功 | 加入者 id | `{ "playerId", "name", "host": boolean }` |
| `leave` | 主动离开 / 被踢 / 离线超时 | 离开者 id | `{ "playerId", "name", "reason": "left" \| "kicked" \| "timeout" }`；房主主动离开时另有 `"newHostId"`；被踢时另有 `"by": 房主id` |
| `kick` | 房主踢人成功（紧接一条 `leave(reason:"kicked")`） | 房主 id | `{ "playerId": 被踢者, "name", "by": 房主id }` |
| `start` | 房主 start 成功 | 房主 id | `{ "map", "mode", "startAt", "players": Player[] }`（开局瞬间的全量公开玩家快照） |
| `finish` | 房主 finish 成功 | 房主 id | `{ "endedAt", "players": Player[] }` |

- `join` 事件让后加入者同步时也能看到“谁什么时候进来的”；前端可忽略 `join`，以 `players` 全量快照为准。
- `kick` 是给 UI 弹“你被房主移出 / 某某被移出”的提示用；**名单变更以 `leave` 与 `players` 快照为准**。两者可能在同一批 `events` 里一起到达（`kick` 在前，`leave` 在后）。
- 离线超时只会移除**非房主**：`leave` 事件的 `reason` 为 `"timeout"`，`from` 是被移除者 id；`newHostId` 不会出现（房主不变）。

### 空闲清理与在线判定

- 后台清理线程默认每 **30s** 扫描一次（`--clean-interval`）；任何玩家超过 **90s**（`--idle-timeout`）没有发出通过鉴权的 `sync` / `action` / `leave` 请求，且**不是房主**，就会被移出房间并广播 `leave(reason:"timeout")`。
- **房主永远不会被超时清理**。即使房主页面关了、不再同步，房间也会一直保留，直到房主进程/页面显式调用 `leave` / `close`（或服务器重启）。因此前端应在 `pagehide` / `beforeunload` 时用 `navigator.sendBeacon` 或 `fetch(..., {keepalive:true})` 尽力发送 `leave`；房主退出时优先 `close`（或 `leave` 移交房主）。
- 判定使用服务器单调时钟，不受系统时间校准影响；`lastSeen` 字段只是给前端参考的墙钟毫秒。
- 清理在后台线程按间隔执行，同时每个 API 请求入口也会顺手清理一次，所以实际移除时刻在 `idle_timeout` 之后、最多再多一个扫描间隔（30s 默认值下即 90–120s 之间）。

---

## 6. 前端集成建议

### 6.1 轮询节奏：80–120ms，串行不重叠

- 对局中建议 **100ms** 左右轮询一次 `/api/room/sync`（80–120ms 区间）；大厅可放宽到 250–500ms。
- 用**递归 `setTimeout`**（上一次响应回来后再排下一次），不要用 `setInterval`，避免网络抖动时请求堆积。加 `inflight` 保护。
- 页面隐藏（`document.hidden`）时可降到 500–1000ms，但**不要超过 90s 不发请求**，否则非房主会被服务器判定离线移出；`visibilitychange` 回到前台时立刻补一次 sync。
- 局域网 HTTP 往返通常 1–10ms；100ms 轮询在 8 人房里约 80 请求/秒、每个响应几 KB，Python 服务器足够。
- 每次 `sync` 成功都用响应的 `players` **全量快照**校准远端玩家列表（新增/消失/改名/换队/ready/皮肤/配装/血量等），不要只靠增量事件维护名单。

### 6.2 `since` 游标、幂等与去重

- 本地保存 `since`（初始 `0`）。每次成功响应后：`since = resp.lastSeq`。
- 对 `resp.events` 再按 `seq` 去重（例如记录 `lastAppliedSeq`，只处理 `seq > lastAppliedSeq` 的事件），然后 `lastAppliedSeq` 取已处理的最大 `seq`（注意不要把被过滤的自己的 chat/emote 序号算进去，直接用响应里的 `event` 处理自己的这类事件）。
- **读是幂等的**：同一个 `since` 重复请求会得到同一批仍保留的事件；重复应用特效前用 `seq` 去重即可。`since=lastSeq` 返回空数组。
- **环形淘汰**：若某次响应 `events` 非空且 `events[0].seq > 上次 since + 1`（或 `events` 为空但 `lastSeq` 已前进到超过 `since`），说明中间的事件已被 256 条上限挤掉。特效/播报会缺失，但 `players` 仍是完整最新状态——用全量快照纠正画面即可，不必重连。
- **状态合并幂等**：每次上报完整的本地 `state`（至少 `pos/yaw/pitch/pose/hp/...`），重复提交同一份状态结果相同。
- **事件上报是至少一次（at-least-once），服务器不去重**：
  - 推荐“发件箱”模式：把待发事件放进队列，sync 时取出附带；**只有收到 200 才丢弃**；网络错误时放回队列重试。若响应丢失但服务器其实已入队，重试会让同一事件拿到两个 `seq`（接收方会播放两次）。
  - 对不能重复的特效/播报，在 `data` 里放客户端生成的唯一 `cid`（如 `crypto.randomUUID()`），接收方按 `(from, cid)` 去重。
  - `chat` / `emote` 走 `action` 而不是 sync 事件：成功即入队一次，响应里的 `event` 本地直接上屏；不要在网络错误时盲目重试 `chat`（无 `cid` 去重），可改为提示发送失败或带客户端消息 id 由接收端去重。
- 收到 `action` 响应里的 `room`/`players` 也可立即校准本地大厅，不必等下一次 sync。

### 6.3 建议的轮询骨架（伪代码 / 可直接改造）

```js
const POLL_MS = 100;          // 80–120ms
const HIDDEN_POLL_MS = 1000;  // 页面隐藏时降频，但远小于 90s 超时
let since = 0, lastAppliedSeq = 0, inflight = false, stopped = false, timer = null;

async function postJson(path, body) {
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

async function syncOnce() {
  if (inflight || stopped) return;
  inflight = true;
  const sending = outbox.splice(0);          // 待上报的 shot/hit/kill/ping
  try {
    const { status, data } = await postJson("/api/room/sync", {
      code, playerId, token, since,
      state: collectLocalState(),              // 只带移动/战斗字段更稳妥
      events: sending,
    });
    if (status === 200) {
      since = data.lastSeq;                    // 只信服务端 lastSeq
      applyPlayersSnapshot(data.players);      // 全量名单/状态快照，权威
      for (const ev of data.events) {
        if (ev.seq <= lastAppliedSeq) continue;        // 幂等去重
        lastAppliedSeq = ev.seq;
        handleEvent(ev);                               // shot/hit/kill/ping/chat/emote/start/finish/kick/leave/join
      }
      // 可选：检测环形缺口：本次之前 since_old，若 events 非空且 events[0].seq > since_old+1 → 重置特效层
    } else if (status === 403 || status === 404) {
      // 403：被踢 / 离线超时 / 房间关闭；404：房间已不存在
      stopped = true;
      showNotice(data.error || "已离开房间");
      leaveRoomUI();
    } else {
      outbox.unshift(...sending);              // 400 等：事件被拒，不应无限重试，按需丢弃并打日志
    }
  } catch (err) {
    outbox.unshift(...sending);                // 网络错误：放回重试（可能重复，配合 cid 去重）
  } finally {
    inflight = false;
    if (!stopped) timer = setTimeout(syncOnce, document.hidden ? HIDDEN_POLL_MS : POLL_MS);
  }
}

function startPolling() {
  stopped = false;
  syncOnce();
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && !stopped) { clearTimeout(timer); syncOnce(); }
  });
}

// 关键 action 的响应也可以直接驱动 UI，例如：
async function sendChat(text) {
  const { status, data } = await postJson("/api/room/action", { code, playerId, token, action: "chat", text });
  if (status === 200) {
    showChatMessage(data.event);   // 自己的 chat 不会再从 sync 回来，这里直接上屏
    applyRoom(data.room);
  }
}
```

> 上例中 400 时 `outbox.unshift(...sending)` 只是为了不丢事件；实际 400 表示事件本身非法（被服务端永久拒绝），重试没有意义，建议记录日志后丢弃，否则会卡住后续事件。

### 6.4 事件处理清单（接收端）

| 事件 | 建议处理 |
| --- | --- |
| `shot` / `hit` / `kill` / `ping` | 按 `data` 播放对应特效、音效、命中标记、击杀播报；可用 `from` 关联到开火者；`cid` 去重 |
| `chat` | 用 `data.name` + `data.text` 显示气泡/聊天栏；`from` 是发送者 id；自己的聊天已由 action 响应上屏，不会在这里重复出现 |
| `emote` | 用 `data.id` 播放表情/快捷语音 |
| `start` | 以 `data.map`、`data.mode`、`data.startAt`、`data.players` 初始化对局：切到游戏场景、加载对应地图与模式、按 `players` 建立每个玩家实体（包括自己）；**不要用收到事件的本机时间当开局时间** |
| `finish` | 以 `data.endedAt` 与 `data.players` 展示结算；房间此后为 `ended`，不再接受新玩家 |
| `join` | 可选的“某某加入了房间”提示；名单以 `players` 为准 |
| `kick` | 若是自己且由他人操作——被踢者自身下一次 sync 会 403，不需要等这条事件；其他人可提示“某某被房主移出” |
| `leave` | 按 `data.playerId` 移除该玩家实体；`reason` 区分主动离开 / 被踢 / 超时掉线，可分别提示；`data.newHostId` 存在时更新房主 UI；若 `newHostId === 自己`，立即启用房主控制（开始/结束/踢人/改图/关房） |

**对局时钟同步**：`serverTime` 与 `startAt` 都是服务器毫秒。可在每次 sync 时估算 `offset = serverTime - Date.now()`（可多次取最小 RTT 样本平滑），倒计时/回合时钟用 `Date.now() + offset` 对齐服务器，避免各设备本地时钟不一致导致开局不同步。`startAt` 是服务器执行 `start` 的时刻，可能略早于客户端收到事件；按 `startAt + 准备时长 - 当前服务器时间` 处理即可。

### 6.5 离开与异常路径

- **自己离开**：调用 `POST /api/room/leave`（或 action `leave`），无论返回 200 还是 403/404，都应停止轮询、清空 `since`、回到首页。
- **被踢 / 超时掉线**：sync 返回 **403**，`error` 会说明“已不在该房间 / 身份校验失败”。停止轮询并提示；想再玩只能重新 `join`（若房间仍在 `lobby` 且未满）或另开房。
- **房主关闭 / 最后一人离开**：sync 返回 **404**。停止轮询并提示“房间已关闭”。
- **房主页面关闭**：优先在 `pagehide` 里发 `close`；若来不及，非房主会在超时（默认 90–120s）后被清掉，房间由服务器保留到进程退出。当前协议没有“踢掉挂机房主 / 自动移交”机制。
- **对局中无法重新加入**：`join` 只允许 `lobby`。被超时清理或刷新丢了 token 的玩家在对局中不能重新加入，只能等本局结束、房主重开新房；token / `playerId` 建议存 `sessionStorage` 以免刷新丢失。
- **重连**：协议是短轮询，没有 WebSocket/长连接；网络恢复后继续用原 `since` 轮询即可，若环形队列已淘汰中间事件按 6.2 的缺口处理。

---

## 7. 权限与状态速查

| 操作 | 普通玩家 | 房主 | lobby | playing | ended |
| --- | --- | --- | --- | --- | --- |
| `sync`（含 state / events） | ✅ 仅自己 | ✅ | ✅ | ✅ | ✅ |
| `ready` / `setTeam` / `setLoadout` / `chat` / `emote` | ✅ 仅自己 | ✅ | ✅ | ✅ | ✅ |
| `setMap` / `setMode` | ❌ 403 | ✅ | ✅ | ❌ 409 | ❌ 409 |
| `start` | ❌ 403 | ✅ 需 ≥2 人 | ✅ | ❌ 409 | ❌ 409 |
| `finish` | ❌ 403 | ✅ | ❌ 409 | ✅ | ❌ 409 |
| `kick` / `close` | ❌ 403 | ✅ | ✅ | ✅ | ✅ |
| `join`（新玩家） | — | — | ✅ | ❌ 409 | ❌ 409 |
| `leave` | ✅ | ✅（顺延房主） | ✅ | ✅（状态不变） | ✅ |

---

## 8. 已知限制与设计取舍

1. **纯内存、单进程**：无持久化；重启即清空房间与 token。不支持多实例集群。
2. **无游戏逻辑 / 无权威校验**：服务器只做房间协调、状态合并、事件广播；位置、血量、击杀、得分都由客户端上报并原样信任，没有命中判定或反作弊。适合朋友间局域网娱乐。
3. **局域网信任模型**：无 HTTPS、无账号体系；`/api/rooms` 公开列出所有房间，任何能访问该端口的人拿到房间码即可在 `lobby` 阶段加入。token 只用于“证明你是某个 playerId”，不是强身份认证。不要暴露到公网。
4. **事件不去重**：见 6.2；服务器按到达顺序分配 `seq`，不做 `cid` 去重（`cid` 仅供接收端自行去重）。
5. **环形队列 256 条**：客户端离线/卡顿期间超过 256 条事件会被淘汰，特效可能丢失但状态可恢复；`since` 小于最旧保留序号时只返回仍保留的事件。
6. **轮询而非推送**：延迟上限约为轮询间隔 + 局域网 RTT；没有服务端主动推送（SSE/WebSocket 未实现）。
7. **空闲清理粒度**：默认 30s 扫描 + 90s 超时，实际移除在 90–120s 之间；房主不清理，没有“空房自动解散”的额外超时（房间只要还有房主就存在）。
8. **无重连令牌续期**：token 在房间存活期间固定；玩家被移出后 token 作废。对局中掉线不能凭原名重新加入。
9. **单 HTML 托管**：只通过 `GET /` 提供启动时指定的一个文件；不托管同目录静态资源，不做 Range/压缩；HTML 更新需重启服务器。
10. **IPv4 only**；不支持 HTTP/2、chunked 请求体、gzip 请求体。
11. **负载上限**：单次 sync 最多 64 条事件、单条事件 `data` ≤ 2KB、`loadout` ≤ 4KB、请求体 ≤ 1MB、聊天 ≤ 200 字符、玩家名 ≤ 24 字符；最多 8 人/房；房间数量没有硬上限（内存允许范围内）。
12. **无聊天审核/限流**：服务端仅做长度和字符清洗（去控制字符与零宽字符）；防刷屏/敏感词由前端或后续版本处理，房主可通过 `kick` 管理。
13. **`setTeam` 无人数约束**：任意玩家在任意状态都能把自己切到 0 或 1 队，可能出现人数不均；需要平衡时由前端或房主协调。
14. **`finish` 后不能复用房间**：`ended` 状态只能查看/聊天/离开，不能回到 `lobby` 重开；重开请 `close` 后重新 `create`（或由前端把 `finish` 作为结算完成并引导新房）。
15. **`--html` 读取时机**：启动时一次性读入内存，不热更新。
16. **平台**：Windows / Linux / macOS 的 Python 3.8+ 均可运行（开发与自测环境为 Windows + Python 3.10.5）；Windows 首次监听会触发防火墙授权提示。

---

## 9. 自测说明

```bat
python lan_selftest.py
```

- 自测会以子进程方式在 `127.0.0.1` 的随机空闲端口启动 `lan_server.py`（设置 `--html` 指向临时夹具，并临时使用 `--clean-interval 0.25 --idle-timeout 2.5` 加速清理用例；另起一个**不带任何覆盖参数**的实例验证默认 `0.0.0.0` / `30s` / `90s` 与无 `--html` 兜底页）。
- 覆盖：同源 HTML 与 CORS/no-cache、路径穿越 404、方法/媒体类型/超限 body 错误、建房/加入/可见性、token 与房主权限、状态合并与非法输入原子拒绝、事件上报与广播、自己的 chat/emote 过滤、chat/emote 走 action、ready/setTeam/setLoadout/setMap/setMode、start（含 ≥2 人校验与 start 事件内容）、finish、kick、leave、房主顺延、关房、空闲清理与房主豁免、8 人容量与第 9 人拒绝、256 条环形队列、多人并发 sync 的序号唯一连续、默认启动参数与兜底页。
- 逐项打印 `[PASS]` / `[FAIL]`，完整输出写入同目录 `lan_selftest.log`；全部通过退出码为 `0`，有失败为非零。
- 自测临时文件（夹具 HTML、子进程输出）在结束时清理，只保留 `lan_selftest.log`。


---

## 2.4 Beta 1 第二轮补充（2027-01-02）

- 房间结束（`ended`）后房主可以点“再来一局”：客户端调用 host-only `POST /api/room/action` `action=rematch`，服务器把房间重置为 `lobby` 并清空 ready；随后正常 `start`。非房主离房/在对局中点 HUD“结束”会离开房间并回到本地大厅。
- 这两条修复的实测日志见 `qa_lan_fixes.log`（15/15 PASS）；原 199 项服务器自测仍为 199/199。
