# AGENTS.md — 断层行动 · 项目铁律（短）

> 按 BV15PUQzGEWi「上下文抽屉」课：只写代码里看不出来的硬规矩；临时进度去 NOTES.md，不写这里。

## 开工
- 先读 `NOTES.md`（最新交接）→ 这是每次新会话的第一件事。再读 `AI学习/AI-视频学习-记忆.md`（方法论）。
- 动手前先复述目标；大改先给方案，等用户说「可以」再动；需求模糊先问。
- 结论用运行结果说话：跑测试 / CDP 截图 / 数据，不虚报。

## 红线
- 只改 `D:\onedrive\Desktop\DuanCengAction`、`D:\AndroidProjects\_v24`、`D:\AndroidProjects\_v25`、`D:\AndroidProjects\_opwork` 下的文件；不碰系统目录、其他项目、旧交付物（除非用户明确要）。
- 不动系统环境变量 / 注册表；不按进程名批量杀进程（清端口先查 PID）。
- 不模拟物理键鼠、不全屏截图（窗口截图，网页用 CDP）。
- 删除：先 dry-run → 移到待删目录 → 确认后再删。新路径只用英文数字下划线。
- 不把微信/凭据外传；微信发消息只在用户明确要求时。

## 交付 / 构建
- 版本名：稳定版沿用「2.3 正式版」；2027-01-02 起用户明确开启新分支「**2.4 Beta 1**」（直接叫 Beta 1）。2.4 Beta 1 源码在 `_v25\beta1`（`beta1_inject.py` 以 2.3 最终 HTML 为基线，不覆盖旧成品）；主交付 `断层行动html 2.4 Beta 1.html`。
- 正式版源码 `D:\AndroidProjects\_v25`：`build_main.py` 用 `blocks\*` 拼 `ui\src\main.jsx` → `node ui\build.mjs` → `inject_v25.py` → 复制 `v25final.html` 到项目根 `断层行动html 2.3正式版.html`。`_v25\ui\node_modules` 是指向 `_v24\ui\node_modules` 的 junction。
- 预览版3 源码在 `D:\AndroidProjects\_v24`（保留不动）；旧 `inject_v24.py` 的基线 HTML 已归档，不要直接重跑。
- 新增样式只作用在 `#v24-root` / `body.v24-on` / `.v24-dlg`，别改坏 v2.3 基线 HTML 的样式。
- 回归（第二轮起）：`_v25\tests_v2\run_all.py`（lobby/shop/modes/tutorial/visual/maps/regression/r2fix 8 套）是唯一发布 gate，要求 204 项全 PASS 且 0 JS error；引擎补丁在 `_v25\patches\*.py`（`inject_v25.py` 自动 apply），各 bot 报告在 `_v25\reports\`。第一轮 `test_onboard.py` 的旧教学断言已退场；`test_v25.py` / `test_q4.py` 里的第一轮文案断言不再作为本轮 gate。
- 真浏览器复审不能只信旧 gate：React 盖住旧大厅后旧的 Enter/1-2 监听会失效、首次成就 toast 要显式注入样式、测试判定弹层必须用弹层自己的标题（不要用背景大厅文字）、headless 的 `?debug=1` 会禁用 pointer lock。详见 `NOTES.md §3.7` 与 `_v25\reports\playtest_r2.md` / `ui_audit_r2.md` / `modes_r2_fix.md` / `input_visual_r2.md`。
- 补丁/测试改动不得绕过锚点 `count==1` 断言；测试选择器要按「玩家真实路径」走（商店中心→商店卡），不要把测试脚本缺陷当产品问题。

## 上下文卫生
- 一个任务一个会话；换任务或发现上下文乱了就新开，不在老对话硬拖。
- 每次收工更新 `NOTES.md`：现况 / 下一步 / 坑。
- 新会话第一句固定：「读 NOTES.md 继续」。
- 临时尝试记录别写进本文件。
