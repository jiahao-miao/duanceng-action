# 2.4 Beta 1 · 骨架角色渲染优化报告（task-3）

日期：2027-01-02 · 范围：`D:\AndroidProjects\_v25\beta1\rig.js`（正式源码），重新生成 `beta1/beta1.html`
未改动：`ui.js` / `lan.js` / `maps.js` / 根交付物 / 2.3 文件 / git。

## 1. 结论

| 指标（对局中 19 具 AI 骨架） | 优化前 | 优化后 | 降幅 |
|---|---:|---:|---:|
| Mesh 总数（不含 Sprite 标记） | **866** | **311** | **−555（−64.1%）** |
| 单具 Mesh 范围 | 42–49 | 16–18 | — |
| 目标 <500（优先 <450） | — | **311，达成** | — |

- 场景内 20 具骨架（19 AI + 玩家骨架，1P 时玩家骨架隐藏）：**911 → 328** 个 Mesh（−583，−64.0%）。
- 对局主场景 `renderer.info.render.calls`（含地图/阴影等全部绘制，逐帧中位数）：
  - 第一人称：1806 → 1395（**−411，−22.8%**）
  - 第三人称：2055 → 1473（**−582，−28.3%**）
- 独立舞台（按各自画布 GL draw 计数/帧）：部署舞台 108 → **26**（−75.9%）；MVP 兔子舞舞台 230 → **70**（−69.6%）。
- 最终 QA：**30/30 PASS，0 FAIL，0 JS error**（`qa_beta1.log`，`RESULT: 30/30 PASS, 0 FAIL`）。

## 2. 根因与做法

**根因**：每具骨架身体零件按「骨骼 × 材质」散成小网格（约 37 个），再加枪模 9–12 个；引擎的 `mergeStaticParts(parent)` 只合并 `parent` 的直接子 Mesh，按 `material.uuid` 分桶，无法跨骨骼，也拿不到骨骼动画后的位置。

**改动（只在 `rig.js`）**：

1. 新增 `mergeRigBody(root, bones)`：在 `buildRig` 把身体零件挂完、`root.updateMatrixWorld(true)` 后，逐个骨骼的直接子 Mesh 按材质归桶；把每个零件顶点用 `c.matrixWorld`（= 骨骼绑定世界矩阵 × 网格局部矩阵）烘焙到 **root 绑定姿态空间**，同时烘正常线、拷贝 UV，写入 `skinIndex`（所属骨骼下标）与 `skinWeight`（该骨骼权重 1）。同材质所有顶点合并为一个 `BufferGeometry`，生成 `SkinnedMesh` 挂回 `root`，8 个蒙皮网格共享同一副 `new THREE.Skeleton(bones)`（15 根骨）。
   - 仍然是原来的 15 个 `Bone` 对象、同一棵骨骼层级、同一批 `AnimationClip`/`AnimationMixer` 轨道（`hips/torso/head/armL/R/foreL/R/legL/R/shinL/R` 等），骨骼驱动方式不变。
   - `castShadow=true`、`receiveShadow=false`，`userData.disposeGeometry=true` 让引擎原有 `disposeMerged` 照常释放几何。
   - 每个蒙皮几何给出保守包围球 `center(0,1.05,0) r=2.05`（root 局部空间），保留视锥剔除：离屏整具剔除、屏内按 8 个材质批次绘制；不使用 `frustumCulled=false`，避免离屏角色白画。
   - 任何异常返回 `false`，自动回退到旧的逐骨骼 `mergeStaticParts` 路径，并用 `root.userData.v26MergeError` 留痕。
2. 新增 `mergeGunStatic(gun)`：枪模（`createWeaponModel` 返回或兜底枪）是纯挂件，把其后代 Mesh 按材质、以相对枪根的矩阵烘焙合并为枪根直接子 Mesh。不删任何零件、不换材质；引擎原先保留的 `magPart/pumpPart` 碎片也被并入同材质批次。M4 枪模 12 → 9 个 Mesh；合并后枪根局部包围盒与原始 `createWeaponModel('m4')` 完全一致（min `[-0.177,-0.39,-1.055]`、max `[0.177,0.382,1.01]`）。
3. 未删减任何身体/装备零件，未改颜色、粗糙度、金属度、自发光、皮肤贴图；三角面数与优化前逐具一致（如首具 AI 4484、玩家 4124、全部 4 职业 ×7 段动画的顶点/三角集合仅做合并）。
4. `addBunnyEars` 仍把 3 件兔耳（帽带/耳/内耳，合并后 3 个 Mesh）挂在 `head` 骨上，MVP 外观不变。

**每具身体 Mesh 数（`danceOnly`，不含枪/标记）**：

| 职业组 | 优化前 | 优化后 | 降幅 |
|---|---:|---:|---:|
| v0 先锋 | 36 | 8 | −77.8% |
| v1 侦察 | 33 | 8 | −75.8% |
| v2 重装 | 37 | 8 | −78.4% |
| v3 幽灵 | 33 | 8 | −75.8% |

8 个材质桶固定为：布料 `mCloth`、战术背心 `mVest`、护甲 `mArmor`、深色件 `mDark`、皮肤 `mSkin`、强调色 `mAccent`、目镜 `mVisor`、金属件 `mMetal`；枪模另计（M4 为 9，不同武器 8–10）。自定义皮肤时 `mCloth`、`mVest` 两个蒙皮批次带 `map`（实测 `mapped=2`）。

## 3. 实测数据（CDP，headless Chrome，`file:///.../beta1/beta1.html?notut=1&debug=1&q=-1`）

方法：`perf_probe.py <tag>` 启动独立 Chrome profile，`__FRONTLINE_TEST__.start('harbor','tdm','normal')` 开正式对局（`V26._deployDur=12` 以便采样部署舞台）→ 关闭部署遮罩 → 1P → `V26.switchPerspective('3p')` → `killEnemies()/forceEnd()` 出 MVP 结算。通过包裹 `V26_RIG.buildRig/createSoldier` 统计新骨架，场景遍历统计 Mesh/Bone/SkinnedMesh，包裹 `renderer.render` 读 `info.render.calls/triangles`，并在部署/MVP 独立画布 GL context 上挂 draw 计数。原始数据：`perf_base.json`、`perf_after.json`。

| 阶段 / 统计 | 优化前（base） | 优化后（after） |
|---|---|---|
| 大厅玩家骨架 Mesh | 45 | 17（8 蒙皮 + 9 枪） |
| 对局场景 20 具骨架 Mesh | 911（AI 866 + 玩家 45） | 328（AI 311 + 玩家 17） |
| 对局场景内 SkinnedMesh | 0 | 160（20 × 8） |
| 对局场景全部 Mesh | 2217 | 1634（−583，−26.3%） |
| 对局场景对象数（含骨/组/灯） | 2652 | 2067 |
| 部署舞台 3 具（`buildRig` 计数） | 36+33+37 = 106 | 8×3 = 24（−77.4%） |
| 部署舞台 GL draw/帧 | 324 / 3 帧 = 108 | 104 / 4 帧 = 26（后续窗口分别累计 208/8 帧、130/5 帧，均为 26/帧） |
| MVP 舞台 6 具（`buildRig` 计数，未含兔耳） | 208 | 48（−76.9%） |
| MVP 场景含兔耳（每具 +3 固定 Mesh） | 226 | 66 |
| MVP 舞台 GL draw/帧 | 1380 / 6 帧 = 230 | 280 / 4 帧 = 70（−69.6%） |
| 主渲染器 calls · 1P 中位（范围，样本帧） | 1806（1733–1870，n=8） | 1395（1375–1409，n=8） |
| 主渲染器 calls · 3P 中位（范围，样本帧） | 2055（n=5） | 1473（1468–1473，n=6） |
| 主渲染器 triangles · 1P 中位 | 90420 | 96584（同场景角色/地图三角面未增，见风险） |
| 主渲染器 triangles · 3P 中位 | 113086 | 113098 |

> 说明：headless 下 rAF 被节流（1.2s 窗口仅 3–10 帧），但同一窗口内 calls 稳定（3P 为常数）。主渲染器 calls 是整张战场（静态地图本身约千余 draw）的总额，骨架部分贡献的差值约等于减少的可见骨架 Mesh 数（3P：−584 calls / −583 Mesh）。第一人称只减约 411 是因为画面中仅部分 AI 骨架处于视锥内；被剔除的离屏骨架不绘制。

优化后逐具 Mesh 分布（对局 20 具）：16 个 ×13 具、17 个 ×6 具、18 个 ×1 具；AI 19 具合计 311。

## 4. 功能 / 外观验证

- `perf_verify.py`（`perf_verify.json` / `.log`）：
  - 4 个职业组分别 `buildRig({variant:v, weaponId:'m4'})`：`meshes=17`、`skinned=8`、`bones=15`、`clips=7`、`skeletons=1`（8 个蒙皮共享同一 Skeleton，`sharedBones=15`）、材质桶 8、`mergeError=null`。
  - CPU 逐顶点蒙皮（4 职业 ×7 段动画 ×9 个采样时刻）距 root 局部中心 `(0,1.05,0)` 的最大半径：v0 **1.48**、v1 **1.47**、v2 **1.50**、v3 **1.48**，全部 < 保守包围球半径 2.05；最高点 y=2.31，最低 y=−0.15，匍匐前伸 z≈1.07，均被覆盖 → 不会因动画被误剔除。
  - 自定义导入皮肤：`skinned=8`、`mapped=2`（布料+背心材质带贴图）、三角面 3584 与基础版一致、无 mergeError。
  - 枪模贴合：对局中玩家骨架 `gun.children=9`、`scale=0.68`、`position=(0.16,1.26,0.46)`；世界包围盒 y≈0.995–1.52、z≈−0.227–1.177（玩家在原点时位于胸/右手位置）；局部包围盒与原始 `createWeaponModel('m4')` 逐位相同。
- `qa_beta1.py`（`qa_beta1.log`）：最终构建 **30/30 PASS**，含 10 内置皮肤+4 职业组、导入贴图、15 骨+7 动画、`armL` 四元数实际变化、3P 玩家骨架可见/1P 手枪隐藏、2P 相机、自定义地图、部署动画、MVP 结算与兔耳舞台，`errs=[]`。
- 截图（`perf_shots/`）：
  - 优化前：`base_1p.png`、`base_3p.png`、`base_mvp.png`
  - 优化后：`after_1p.png`、`after_3p.png`、`after_mvp.png`、`after_bots_gun_1p.png`（1P 视角下 AI 士兵持枪近景，验证枪模合并没有散位）
  - 最终 QA 产物：`after_qa_2p.png`、`after_qa_3p.png`、`after_qa_deploy.png`、`after_qa_mvp.png`（由 `tests_v2/shots/v26qa_*` 复制加 `.png` 后缀）
  - 目视对照：1P 第一人称 M4 视图模型/HUD 无变化；3P 玩家角色（侦察软帽/背包/四肢/手套/靴）完整；MVP 6 只兔子（4 职业、盔甲/目镜/发光条、兔耳、举臂/踢腿/摇摆舞姿）完整，无缺件、无错位、无颜色异常。
  - 中间失败试验（早期绑定空间写错导致零件散开）已移到 `perf_shots/_abandoned/`，未进入正式 `beta1.html`。

## 5. 产物与改动清单

| 路径 | 说明 |
|---|---|
| `D:\AndroidProjects\_v25\beta1\rig.js` | 唯一改动的产品源码：新增 `mergeRigBody` / `mergeGunStatic`，替换 `buildRig` 末尾的旧逐骨骼合批调用（保留回退） |
| `D:\AndroidProjects\_v25\beta1\beta1.html` | 由 `python beta1_inject.py` 重新生成（5,773,089 B，含最新 rig.js） |
| `D:\AndroidProjects\_v25\beta1\qa_beta1.log` | 最终 QA 30/30 日志 |
| `D:\AndroidProjects\_v25\beta1\perf_probe.py` / `perf_verify.py` | 只读统计/验证脚本（可重复运行） |
| `D:\AndroidProjects\_v25\beta1\perf_base.json` / `perf_after.json` / `perf_verify.json` | 原始测量数据 |
| `D:\AndroidProjects\_v25\beta1\perf_shots\` | 截图（见上） |

说明：最终 `beta1.html` 是在收尾时用当时目录内的 `rig.js/ui.js/maps.js/lan.js` 重新注入的；若其他任务之后又修改了 ui/lan/maps，需要再跑一次 `python beta1_inject.py` 合并，但本任务的 `rig.js` 与验证数据不受影响。

## 6. 风险与后续建议

1. **未在真机 GPU/iPad/Android WebView 验证**：收益数据来自 headless Chrome（SwiftShader/软件或宿主 GPU），只能证明网格数/绘制调用下降；蒙皮顶点着色器成本（每顶点一次骨骼矩阵混合）在低端设备上的实际帧率仍建议真机复测。总体每具顶点数与之前相同、draw call 大减，预期正向。
2. **保守包围球**：半径 2.05 是按现有 4 职业 ×7 段动画逐顶点实测最大值 1.50 留 0.55 余量选的。若以后新增更夸张的动画/伸缩武器或放大骨骼偏移，可能出现角色边缘被提前剔除；届时把 `mergeRigBody` 里的 `new T.Sphere(new T.Vector3(0, 1.05, 0), 2.05)` 半径调大即可。
3. **Bot 弹药耗尽换枪路径**：引擎自带逻辑（`base_v25final.html` 内 `bot.weapon.ammo/reserve<=0` 时直接 `createWeaponModel(next)` 挂到 `bot.root`）绕过 `mergeGunStatic`。该路径下枪模回到引擎自己的合并结果（通常 10–12 个 Mesh，弹匣/泵动件未并），身体仍是 8 个蒙皮批次，单具约 18–20，仍远低于优化前 42–49；下次重生/开新局恢复 9。若要彻底覆盖，需要引擎侧再调用枪模合并（本次按约束未改基线引擎逻辑）。
4. **Skeleton 释放**：`disposeMerged` 会按 `userData.disposeGeometry` 释放 8 个蒙皮几何与合并后的枪几何；共享 `Skeleton` 的 `boneTexture` 没有显式 `dispose()`（每副仅 15 骨的小纹理，随场景对象由 GC 回收），长时间连续多局理论上存在少量 GPU 纹理驻留，建议后续在 `disposeMerged` 或骨架销毁钩子里补 `skeleton.dispose()`。
5. **非蒙皮部件**：`marker` Sprite、MVP 兔耳 3 件仍为独立绘制（Sprite 不计入 Mesh；兔耳每具 3 个 Mesh 已计入 MVP 66）。枪模仍按原材质数绘制（未合并近似材质以免改观感）。
6. **材质仍每具新建**：`buildRig` 原有每具 8 个身体材质 + 共享枪材质的做法未动；跨骨架共享材质可再省显存/状态切换，但不会减少 Mesh/draw 数，未在本次范围。
