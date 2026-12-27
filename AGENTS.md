# AGENTS.md — 断层行动 · 项目铁律（短）

> 按 BV15PUQzGEWi「上下文抽屉」课：只写代码里看不出来的硬规矩；临时进度去 NOTES.md，不写这里。

## 开工
- 先读 `NOTES.md`（最新交接）→ 这是每次新会话的第一件事。再读 `AI学习/AI-视频学习-记忆.md`（方法论）。
- 动手前先复述目标；大改先给方案，等用户说「可以」再动；需求模糊先问。
- 结论用运行结果说话：跑测试 / CDP 截图 / 数据，不虚报。

## 红线
- 只改 `D:\onedrive\Desktop\DuanCengAction`、`D:\AndroidProjects\_v24`、`D:\AndroidProjects\_opwork` 下的文件；不碰系统目录、其他项目、旧交付物（除非用户明确要）。
- 不动系统环境变量 / 注册表；不按进程名批量杀进程（清端口先查 PID）。
- 不模拟物理键鼠、不全屏截图（窗口截图，网页用 CDP）。
- 删除：先 dry-run → 移到待删目录 → 确认后再删。新路径只用英文数字下划线。
- 不把微信/凭据外传；微信发消息只在用户明确要求时。

## 交付 / 构建
- 版本名统一「2.3 预览版 1 / 2 / 3」（v2.4 这个旧名不要再出现）。
- React 源码 `D:\AndroidProjects\_v24\ui\src\main.jsx`：改后 `node build.mjs` → `python D:\AndroidProjects\_v24\inject_v24.py` → 复制到项目根。
- 新增样式只作用在 `#v24-root` / `body.v24-on` / `.v24-dlg`，别改坏 v2.3 基线 HTML 的样式。
- 回归：`_v24\v24_test_a.py`、`v24_test_b.py`（CDP）；要求 0 JS error。

## 上下文卫生
- 一个任务一个会话；换任务或发现上下文乱了就新开，不在老对话硬拖。
- 每次收工更新 `NOTES.md`：现况 / 下一步 / 坑。
- 新会话第一句固定：「读 NOTES.md 继续」。
- 临时尝试记录别写进本文件。
