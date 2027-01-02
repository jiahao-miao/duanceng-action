# Caveman 交接 · Beta2 技能+QA（≤半页）

- 基线 `base_v25final.html` 5.3MB。`beta2_inject.py` 锚点 `count==1`。产物 `beta2.html` 单文件。
- 已接线：`rig.js` 骨骼/皮肤/兔耳；`ui.js` 控制面/外观/MVP 基础；`maps.js`；`lan.js`；新到 `beta2_extra.js/css` = 拍照模式 + 室内训练场 `custom_b2_training`；`beta2_lan.js` = BroadcastChannel + WebRTC DataChannel 单文件联机。
- 待交付：`beta2_home.js/css`、`beta2_mvp.js/css`、`beta2_maps.js/css`、`beta2_mc.js/css`、`beta2_anim.js`；产品 `beta2.html` 仍是 21:44 旧注入（仅 4 模块）。
- QA 副本：`_test_qa/assembled/beta2_qa.html`（重定向注入器，只写 `_test_qa/`）。脚本 `_test_qa/scripts/`；截图 `_test_qa/shots/`；报告 `beta2_qa2_report.md`。
- 首探（21:58）：`V26.ready` 22.5s；`GAME=LOBBY`；`__ERR=[]`；`#v24-root/.v24-app` DOM 在但不可见；无主页模块 → 大厅只见 3D 背景。
- 工具证据：graphify 5 文件 → 146 AST 节点 / 419 边（`_test_qa/graphify/`）；Chrome 批渲染架构图 1920×1350 + 1280×720；视频实测 webm 8.084s 854×480、mp4 61.60s 1280×720、audio 61.62s。
- 文案：`ui.js:447`「全员兔子舞结算」、`:461`「兔子耳朵还在等你」、`:620`「战士」混用 → 只列建议，未改产品。详见 `humanizer_review.md`。
- 卡点：主页/MVP/地图编辑器/MC 未交付 → 对应项记「无法测」，不记 PASS。下一步：模块到齐 → 重装 QA 副本 → 跑 `qa2_beta2.py` → 回填矩阵与 QA 报告。
