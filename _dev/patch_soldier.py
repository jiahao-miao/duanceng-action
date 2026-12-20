#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""重写人物模型 createSoldier：从"方块拼人"升级为精细特战兵。

核心改动：
- 肢体全部改用 CapsuleGeometry（圆润，像真人而不是方块）
- 头盔改球体+环，护目镜用独立玻璃材质
- 战术背心分层（背心/防弹板/胸挂带/弹药袋/腰包）
- 增加背包、肩带、水壶、无线电、枪套、护膝、靴底等装备细节
- 材质分级：布料 / 硬质护甲 / 皮革 / 玻璃 / 金属 / 队伍发光

保持接口不变：root.userData.legs[0/1]（绕 X 轴摆腿）、.gun、.marker。
mergeStaticParts 会按材质合批，所以细节增加主要增顶点，draw call 不变。

幂等：检测 @SOLDIER-V2 标记。
"""
import os
import shutil
import datetime

ROOT = r"D:\onedrive\Desktop\DuanCengAction"
HTML = os.path.join(ROOT, "app", "src", "main", "assets", "index.html")
BAK = os.path.join(ROOT, "_dev", "backup")
MARK = "/* @SOLDIER-V2 */"

# ---------------------------------------------------------------- 1. capsule
GEO_OLD = "    g.dodeca = new THREE.DodecahedronGeometry(1, 0);"
GEO_NEW = ("    g.dodeca = new THREE.DodecahedronGeometry(1, 0);\n"
           "    // 圆润胶囊：做四肢/躯干，比 Box 更接近真人轮廓\n"
           "    g.capsule = new THREE.CapsuleGeometry(.5, 1, 4, 10);\n"
           "    g.capsuleLow = new THREE.CapsuleGeometry(.5, 1, 2, 6);")

# ------------------------------------------------------- 2. 新 createSoldier
NEW_SOLDIER = r"""  /* @SOLDIER-V2 */
  // 精细特战兵模型：胶囊肢体 + 分层战术装备
  // 坐标：脚底 y=0，头顶约 y=1.98
  function createSoldier(bot) {
    const isZombie = bot.role === 'zombie',
      root = new THREE.Group(),
      teamColor = isZombie ? 0x6fae4a : (bot.team === 0 ? 0x4d8dad : 0xa14b43);

    // ---- 材质分级 ----
    const cloth = isZombie ? mat(0x4c5a3c, .2, .82, 0, 0, 'fabric')
      : (bot.team === 0 ? mat(0x4e5c4b, .14, .82, 0, 0, 'fabric') : mat(0x4f4940, .14, .82, 0, 0, 'fabric')),
      vest = isZombie ? mat(0x3a4630, .18, .78) : mat(0x232b25, .2, .72),
      armor = isZombie ? mat(0x3d4a30, .3, .6, 0, 0, 'metal') : mat(0x29332d, .35, .58, 0, 0, 'metal'),
      leather = mat(0x1e211d, .12, .82),
      metal = mat(0x5a625c, .62, .38),
      skin = isZombie ? mat(0x8da95c, .05, .8) : mat(0x9b755a, .02, .86),
      glass = new THREE.MeshStandardMaterial({
        color: 0x1d3a44, metalness: .5, roughness: .18,
        emissive: 0x2a6b7a, emissiveIntensity: .35
      }),
      teamMat = mat(teamColor, .3, .55, teamColor, .25),
      glowMat = neon(teamColor, 1.5);

    const cap = shared.geo.capsule;      // 圆润胶囊
    const lowCap = shared.geo.capsuleLow; // 低模胶囊（小部件）

    /* ================= 躯干 ================= */
    // 胸腔（胶囊，上宽下窄）
    const chest = part(cap, cloth, root, 0, 1.2, 0, .40, .34, .30);
    chest.scale.y = .34;
    // 腹部
    part(cap, cloth, root, 0, .96, .005, .34, .18, .27);
    // 髋部
    part(cap, cloth, root, 0, .84, 0, .33, .12, .27);

    // 战术背心（前片 + 后片，比躯干略宽）
    part(shared.geo.box, vest, root, 0, 1.2, .155, .46, .56, .09);
    part(shared.geo.box, vest, root, 0, 1.2, -.155, .46, .56, .09);
    // 防弹插板（前，带倒角用略小的 box 叠一层）
    part(shared.geo.box, armor, root, 0, 1.24, .195, .34, .40, .045);
    part(shared.geo.box, armor, root, 0, 1.24, .215, .28, .32, .025);
    // 胸挂带（两条竖带）
    for (const sx of [-1, 1]) {
      part(shared.geo.box, leather, root, sx * .105, 1.22, .222, .055, .46, .02);
    }
    // 横向 MOLLE 织带
    for (let i = 0; i < 3; i++) {
      part(shared.geo.box, leather, root, 0, 1.06 + i * .11, .222, .40, .022, .012);
    }
    // 弹匣袋 ×3
    for (let i = -1; i <= 1; i++) {
      part(shared.geo.box, vest, root, i * .135, 1.02, .215, .11, .15, .05);
      part(shared.geo.box, leather, root, i * .135, 1.085, .243, .10, .022, .012);
    }
    // 队伍标识（发光小牌）
    const tag = part(shared.geo.box, teamMat, root, .155, 1.34, .228, .075, .028, .012);
    tag.castShadow = false;
    // 胸口发光核心
    const core = part(shared.geo.box, glowMat, root, 0, 1.30, .232, .07, .07, .014);
    core.castShadow = false;

    /* ================= 腰带 / 腰包 ================= */
    part(shared.geo.box, leather, root, 0, .86, 0, .42, .075, .31);
    part(shared.geo.box, metal, root, 0, .862, .16, .075, .06, .022); // 腰带扣
    // 腰包 ×2 + 水壶
    for (const sx of [-1, 1]) {
      part(shared.geo.box, vest, root, sx * .175, .845, .135, .10, .13, .07);
    }
    const canteen = part(shared.geo.cylinder, vest, root, -.20, .83, -.10, .045, .11, .045);
    canteen.castShadow = false;

    /* ================= 头部 ================= */
    // 脖子
    part(shared.geo.cylinder, skin, root, 0, 1.545, 0, .062, .09, .062);
    // 头（略扁球）
    part(shared.geo.sphere, skin, root, 0, 1.70, 0, .195, .225, .195);
    // 头盔主体（半球）
    const helmet = part(shared.geo.sphere, armor, root, 0, 1.745, -.005, .245, .215, .245);
    helmet.scale.set(.245, .20, .25);
    // 头盔前沿（帽檐）
    part(shared.geo.box, armor, root, 0, 1.80, .155, .30, .045, .16);
    // 头盔束带
    part(shared.geo.box, leather, root, 0, 1.665, 0, .255, .03, .25);
    // 护目镜（玻璃 + 框）
    part(shared.geo.box, glass, root, 0, 1.735, .175, .27, .085, .05);
    part(shared.geo.box, armor, root, 0, 1.735, .202, .285, .10, .018);
    // 夜视支架
    part(shared.geo.box, metal, root, 0, 1.855, .105, .07, .05, .13);
    // 头盔天线
    const ant = part(shared.geo.cylinder, metal, root, -.13, 1.92, -.06, .007, .30, .007);
    ant.castShadow = false;
    // 耳机 ×2
    for (const sx of [-1, 1]) {
      part(shared.geo.box, armor, root, sx * .215, 1.715, -.01, .055, .105, .115);
      const earGlow = part(shared.geo.box, glowMat, root, sx * .222, 1.715, .045, .022, .035, .022);
      earGlow.castShadow = false;
    }
    // 面罩（下脸）
    part(shared.geo.box, vest, root, 0, 1.585, .115, .175, .105, .055);

    /* ================= 肩 / 臂 ================= */
    for (const sx of [-1, 1]) {
      // 肩甲（半球压扁）
      const shoulder = part(shared.geo.sphere, armor, root, sx * .315, 1.44, .005, .135, .105, .155);
      shoulder.scale.set(.135, .105, .155);
      // 肩灯
      const pad = part(shared.geo.box, glowMat, root, sx * .325, 1.475, .055, .045, .018, .07);
      pad.castShadow = false;
      // 上臂（胶囊，略微外张前倾）
      const upper = part(lowCap, cloth, root, sx * .345, 1.20, .07, .15, .20, .15);
      upper.rotation.x = -.30;
      upper.rotation.z = sx * .10;
      // 护肘
      const elbow = part(shared.geo.sphere, armor, root, sx * .365, 1.045, .175, .075, .065, .075);
      elbow.castShadow = false;
      // 前臂（胶囊）
      const fore = part(lowCap, cloth, root, sx * .375, .985, .285, .125, .17, .125);
      fore.rotation.x = -.85;
      // 手套
      const glove = part(shared.geo.box, leather, root, sx * .385, .90, .40, .085, .09, .10);
      glove.rotation.x = -.7;
      // 防护手套指节
      const knuckle = part(shared.geo.box, armor, root, sx * .385, .925, .445, .08, .035, .035);
      knuckle.rotation.x = -.7;
      knuckle.castShadow = false;
    }

    /* ================= 腿部（pivot 供走路动画） ================= */
    part(shared.geo.box, cloth, root, 0, .78, 0, .30, .10, .24); // 胯部连接

    const legs = [];
    for (const sx of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(sx * .105, .78, 0);
      root.add(pivot);

      // 大腿（胶囊）
      part(lowCap, cloth, pivot, 0, -.20, .005, .19, .20, .19);
      // 大腿枪套（右腿）
      if (sx > 0) {
        part(shared.geo.box, leather, pivot, .075, -.20, .085, .07, .17, .10);
        part(shared.geo.box, metal, pivot, .075, -.27, .10, .045, .05, .045);
      }
      // 战术短裤/护腿布
      part(shared.geo.box, vest, pivot, 0, -.30, .01, .20, .13, .20);
      // 膝盖护具
      const knee = part(shared.geo.sphere, armor, pivot, 0, -.395, .075, .095, .085, .085);
      knee.castShadow = false;
      // 小腿（胶囊）
      part(lowCap, cloth, pivot, 0, -.60, .015, .17, .19, .17);
      // 小腿绑带
      part(shared.geo.box, leather, pivot, 0, -.70, .01, .175, .035, .175);
      // 靴子主体
      part(shared.geo.box, leather, pivot, 0, -.855, .035, .175, .115, .225);
      // 靴筒
      part(shared.geo.box, leather, pivot, 0, -.775, .01, .175, .075, .19);
      // 靴底
      part(shared.geo.box, metal, pivot, 0, -.905, .035, .18, .03, .235);

      legs.push(pivot);
    }

    /* ================= 背包 ================= */
    part(shared.geo.box, vest, root, 0, 1.20, -.275, .36, .46, .16);
    // 背包盖
    part(shared.geo.box, vest, root, 0, 1.40, -.275, .36, .09, .165);
    // 背包侧袋
    for (const sx of [-1, 1]) {
      part(shared.geo.box, vest, root, sx * .205, 1.16, -.255, .075, .20, .12);
    }
    // 背包发光单元
    const packCell = part(shared.geo.box, glowMat, root, 0, 1.26, -.352, .13, .16, .012);
    packCell.castShadow = false;
    // 肩带（斜跨）
    for (const sx of [-1, 1]) {
      const strap = part(shared.geo.box, leather, root, sx * .175, 1.30, -.08, .055, .42, .035);
      strap.rotation.z = sx * .18;
    }
    // 无线电天线（背包上）
    part(shared.geo.cylinder, metal, root, .12, 1.53, -.27, .008, .22, .008);

    /* ---------------- 合批 + 挂枪 + 标记 ---------------- */
    mergeStaticParts(root, c => c.isGroup || c.isSprite);
    for (const p of legs) mergeStaticParts(p);

    const gun = createWeaponModel(bot.weapon.id);
    gun.scale.setScalar(.68);
    gun.position.set(.18, 1.28, .5);
    gun.rotation.y = Math.PI;
    root.add(gun);

    const marker = new THREE.Sprite(bot.team === 0 ? shared.mat.allyGlow : shared.mat.enemyGlow);
    marker.position.set(0, 2.28, 0);
    marker.scale.set(.45, .45, 1);
    root.add(marker);

    root.userData.legs = legs;
    root.userData.gun = gun;
    root.userData.marker = marker;
    return root;
  }
"""


def main() -> None:
    with open(HTML, "r", encoding="utf-8") as f:
        doc = f.read()

    if MARK in doc:
        print("已应用过人物模型 v2，跳过")
        return

    # 加 capsule 几何体
    if GEO_OLD in doc:
        doc = doc.replace(GEO_OLD, GEO_NEW, 1)
        print("  [OK] 加入 capsule 几何体")
    else:
        raise SystemExit("找不到 initShared 的 dodeca 行")

    # 定位并替换整个 createSoldier
    start_marker = "  function createSoldier(bot) {"
    end_marker = "\n  function createVehicleModel(v) {"
    i = doc.find(start_marker)
    j = doc.find(end_marker)
    if i < 0 or j < 0 or j <= i:
        raise SystemExit(f"createSoldier 定位失败 (start={i}, end={j})")
    old_block = doc[i:j]
    print(f"  原 createSoldier 长度 {len(old_block)} 字符，替换为新版")

    os.makedirs(BAK, exist_ok=True)
    stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
    shutil.copy2(HTML, os.path.join(BAK, f"pre-soldier-{stamp}.html"))

    doc = doc[:i] + NEW_SOLDIER + doc[j:]

    with open(HTML, "w", encoding="utf-8", newline="") as f:
        f.write(doc)

    # 校验
    with open(HTML, "r", encoding="utf-8") as f:
        chk = f.read()
    with open(HTML, "rb") as f:
        head = f.read(3)

    print(f"\n文件大小: {os.path.getsize(HTML):,} 字节")
    print(f"标记: {MARK in chk}")
    print(f"capsule: {'g.capsule = new THREE.CapsuleGeometry' in chk}")
    print(f"mergeStaticParts 保留: {chk.count('mergeStaticParts(root')}")
    print(f"文件头: {head[0]:02X} {head[1]:02X} {head[2]:02X}")
    print("OK")


if __name__ == "__main__":
    main()
