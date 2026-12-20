#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
《断层行动》v2.1 —— snow / hotel / nuketown 场景复杂度与建筑配置升级（MAP-B）

用法（必须用项目指定的 Python）：
  C:\\Users\\86138\\.dsh\\dsh-runtimes\\dsh-primary-runtime\\dependencies\\python\\python.exe _dev\\patch_v21_map_b.py

行为：
  * 读 app/src/main/assets/index.html（UTF-8，newline=''）→ 字符串替换 → 写回（newline=''）
  * marker `@V21-MAP-B` 已存在则跳过（幂等）
  * 应用前备份到 _dev/backup/pre-v21mapb-<时间>.html
  * 若其它流程已应用旧版本块，可用 `--refresh` 原地升级本脚本的 JS 块（不碰其它 bot 内容）
  * 只插入：一段辅助函数/三张地图的扩展构建函数 + buildMap 三处调用点
  * 不改现有障碍、出生点、占点区、武器/模式/画质逻辑

设计：
  * 新掩体/建筑同时有 mesh + obstacles（AI 寻路可感知）；纯装饰不写碰撞
  * 室内（hotel）新增细节加入独立 Group，最后只合并本 Group，不动原场景对象
  * snow/nuketown 的 extras 在 buildMap 原生 mergeStaticParts 之前调用，原生合并照旧
  * 细节（灯、线槽、雪帽、栅栏条、标线、贴花）走 if (!LOW)；灯光探针走 QUALITY >= 2
"""
import os
import shutil
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
INDEX = os.path.join(ROOT, "app", "src", "main", "assets", "index.html")
BACKUP_DIR = os.path.join(HERE, "backup")
MARKER = "@V21-MAP-B"


JS_BLOCK = r'''
  /* ============================================================
   * @V21-MAP-B  v2.1  场景复杂度升级：snow / hotel / nuketown
   * 三路/左右对称/掩体节奏/垂直地标/可读性。
   * 所有可挡人/挡弹的实体都 push 到 obstacles；纯装饰不写碰撞。
   * 本块只使用已有的 part/mat/neon/addBuilding/addCrate 等辅助，
   * 不新增纹理，不依赖外部资源。
   * ============================================================ */
  function v21bNewGroup() {
    const g = new THREE.Group();
    g.name = 'v21b-extras';
    mapGroup.add(g);
    return g;
  }
  function v21bSeal(g) {
    // 只合并本 Group 的实体网格；发光/Basic/Group/Sprite 保持独立（与原生合并策略一致）
    mergeStaticParts(g, c => c.isGroup || c.isSprite ||
      ((c.material && (c.material.emissiveIntensity || 0) >= .8) ||
        (c.material && c.material.type === 'MeshBasicMaterial')));
  }
  function v21bCol(x, z, w, d, h, y = 0) {
    obstacles.push({ x, z, w, d, h, y });
  }
  function v21bBox(g, m, x, y, z, w, h, d, ry = 0) {
    const q = part(shared.geo.box, m, g, x, y, z, w, h, d);
    if (ry) q.rotation.y = ry;
    return q;
  }
  function v21bCyl(g, m, x, y, z, r, h, axis = 'y') {
    const q = part(shared.geo.cylinder, m, g, x, y, z, r, h, r);
    if (axis === 'x') q.rotation.z = Math.PI / 2;
    else if (axis === 'z') q.rotation.x = Math.PI / 2;
    return q;
  }
  function v21bFlat(g, m, x, y, z, w, d) {
    const q = part(shared.geo.plane, m, g, x, y, z, w, d, 1);
    q.rotation.x = -Math.PI / 2;
    q.castShadow = false;
    q.receiveShadow = true;
    return q;
  }
  function v21bGlow(g, color, inten, x, y, z, w, h, d, ry = 0) {
    const q = v21bBox(g, neon(color, inten), x, y, z, w, h, d, ry);
    q.castShadow = false;
    return q;
  }
  function v21bSnowCap(g, x, z, w, d, y, h = .1) {
    if (LOW) return null;
    return v21bBox(g, mat(0xe4eff0, .04, .93), x, y + h / 2, z, w, h, d);
  }

  /* ---------------- 通用小型实心棚（snow 补给棚 / nuketown 披屋） ---------------- */
  function v21bSolidShed(g, x, z, w, d, h, bodyColor, roofColor, doorFace = 1, slant = 0, snowCap = 0) {
    v21bCol(x, z, w, d, h);
    v21bBox(g, mat(bodyColor, .25, .82), x, h / 2, z, w, h, d);
    const rf = v21bBox(g, mat(roofColor, .35, .62), x, h + .14, z, w + .34, .24, d + .34);
    if (slant) rf.rotation.z = slant;
    const df = doorFace || 1;
    const dz = z + df * (d / 2 + .03);
    v21bBox(g, mat(0x2a3332, .35, .6), x, h * .43, dz, w * .5, h * .8, .06);
    if (!LOW) {
      const fm = mat(0x39433f, .3, .7);
      for (const sx of [-1, 1]) v21bBox(g, fm, x + sx * (w / 2 - .07), h / 2, dz, .09, h, .07);
      v21bBox(g, fm, x, h * .84, dz + df * .015, w * .5 + .16, .08, .06);
      v21bBox(g, mat(0x9fb4b4, .45, .4), x + w * .28, h * .7, z + df * (d / 2 + .04), w * .2, .3, .04);
      if (snowCap) v21bSnowCap(g, x, z - df * .05, w - .45, d - .45, h + .34);
    }
  }

  /* =====================================================================
   * NUKETOWN · 边境核爆镇
   * 原图：两栋住宅 + 两间后院小屋 + 中央巴士。
   * 新增：NW/SE 两座车库 + 披屋（点对称）、两座路边候车亭、两辆皮卡、
   *       两个垃圾箱、四个道路花箱、路缘/斑马线/虚线、白色尖桩围栏条、
   *       后院晾衣绳/垃圾桶/空调外机/花丛、四棵秋树、屋顶天线等。
   * 所有成对物件按 180° 中心对称布置，A/C 点两侧强度一致。
   * ===================================================================== */
  function v21bNukeGarage(g, x, z, dir) {
    addBuilding(x, z, 8, 8, 3.6, 0x8a806b, 0x5a5446);
    if (!LOW) {
      const zf = z + dir * 4.06;
      // 卷帘车库门（朝地图中心的一面）
      v21bBox(g, mat(0x302f2a, .35, .62), x, 1.34, zf, 4.58, 2.6, .09);
      const slat = mat(0x4c473c, .4, .55);
      for (let i = 0; i < 6; i++) v21bBox(g, slat, x, .24 + i * .39, zf + dir * .05, 4.3, .055, .035);
      for (const sx of [-1, 1]) {
        v21bBox(g, mat(0x2a2620, .4, .6), x + sx * 2.42, 1.36, zf + dir * .03, .16, 2.7, .12);
        v21bGlow(g, 0xffc66d, 1.2, x + sx * 1.7, 2.93, zf + dir * .1, .34, .12, .07);
      }
      v21bBox(g, mat(0x2a2620, .4, .6), x, 2.76, zf + dir * .03, 5.0, .16, .14);
      // 门楣招牌：米色板 + 红条 + 深色字块
      v21bBox(g, mat(0xd8cfb6, .25, .7), x, 3.02, z + dir * 4.12, 2.6, .32, .07);
      v21bBox(g, mat(0x9a3e32, .25, .7), x - 1.02, 3.02, z + dir * 4.16, .36, .2, .035);
      for (let i = 0; i < 3; i++) v21bBox(g, mat(0x3a342c, .25, .7), x + .05 + i * .48, 3.02, z + dir * 4.16, .28, .12, .035);
      // 侧墙空调外机 + 格栅
      const acx = x + 2.92, acz = z + dir * 1.7;
      v21bBox(g, mat(0x8a9088, .45, .5), acx, 1.62, acz, .38, .5, .66);
      for (let i = 0; i < 4; i++) v21bBox(g, mat(0x3e4742, .4, .55), acx + .2, 1.46 + i * .1, acz, .025, .04, .44);
      // 屋顶雪泥/油毡色补丁（低画质跳过）
      v21bBox(g, mat(0x6b6252, .2, .85), x - .6, 3.86, z - 1.0, 3.4, .12, 2.6);
      v21bCyl(g, mat(0x66716a, .5, .45), x - 1.6, 4.18, z - 1.2, .07, 1.2);
      v21bBox(g, mat(0x66716a, .5, .45), x - 1.6, 4.78, z - 1.2, 1.3, .05, .05);
    }
  }

  function v21bNukeBusStop(g, x, z, s) {
    // s=+1：南侧候车亭，靠背在北（z+s）；s=-1：北侧候车亭，靠背在南
    v21bCol(x, z + s * .82, 4.8, .22, 2.55);   // 背板
    v21bCol(x, z + s * .05, 2.6, .55, .52);    // 长椅
    v21bBox(g, mat(0x6f6b60, .25, .82), x, 1.32, z + s * .82, 4.8, 2.5, .18);
    v21bBox(g, mat(0x4a5757, .4, .6), x, 2.72, z, 5.3, .16, 2.3);
    v21bGlow(g, 0xffc66d, 1.15, x, 2.61, z, 3.8, .05, .14);
    v21bBox(g, mat(0x5a5146, .15, .8), x, .49, z + s * .05, 2.6, .13, .55);
    for (const sx of [-1, 1]) {
      v21bBox(g, mat(0x343c3a, .4, .6), x + sx * 1.05, .24, z + s * .05, .13, .48, .48);
      v21bCyl(g, mat(0x384341, .5, .5), x + sx * 2.38, 1.33, z - s * .75, .07, 2.66);
      v21bCyl(g, mat(0x384341, .5, .5), x + sx * 2.3, 1.33, z + s * .8, .07, 2.66);
    }
    if (!LOW) {
      // 顶棚包边 + 靠背板分缝 + 广告灯箱 + 线路牌
      v21bBox(g, mat(0x2f3a38, .4, .6), x, 2.82, z, 5.5, .07, 2.48);
      for (let i = -1; i <= 1; i++) v21bBox(g, mat(0x4e544a, .2, .8), x + i * 1.56, 1.32, z + s * .72, .05, 2.2, .03);
      v21bGlow(g, 0xffd9a0, 1.05, x + 1.45, 1.48, z + s * .71, 1.05, 1.35, .05);
      v21bBox(g, mat(0x3a3228, .35, .6), x + 1.45, 1.48, z + s * .68, 1.22, 1.52, .05);
      v21bBox(g, mat(0xd2c8aa, .3, .65), x - 1.45, 1.92, z + s * .7, 1.28, .3, .05);
      v21bBox(g, mat(0x26312f, .45, .5), x - 1.45, 1.66, z + s * .7, 1.0, .14, .04);
      // 站牌杆
      v21bCyl(g, mat(0x384341, .5, .5), x - 3.0, 1.45, z - s * .6, .055, 2.9);
      v21bBox(g, mat(0xd6c06a, .3, .7), x - 3.0, 2.62, z - s * .6, .56, .58, .08);
    }
  }

  function v21bNukePickup(g, x, z, s, color) {
    // 皮卡：s=+1 车头朝 +z；s=-1 车头朝 -z。collider 2.4 x 5.3 x 2.0
    v21bCol(x, z, 2.4, 5.3, 2.0);
    const cm = mat(color, .42, .48, 0, 0, 'metal');
    const dk = mat(0x252c2a, .5, .58, 0, 0, 'metal');
    v21bBox(g, dk, x, .52, z, 2.04, .38, 4.95);
    v21bBox(g, cm, x, .9, z, 2.26, .5, 5.12);
    v21bBox(g, cm, x, 1.1, z + s * 1.72, 2.12, .34, 1.58);
    v21bBox(g, cm, x, 1.45, z - s * .3, 2.06, .78, 2.02);
    v21bBox(g, mat(color, .3, .6), x, 1.88, z - s * .3, 2.1, .11, 2.08);
    // 后斗侧板/尾门
    for (const sx of [-1, 1]) v21bBox(g, cm, x + sx * .99, 1.23, z - s * 1.72, .16, .5, 1.86);
    v21bBox(g, cm, x, 1.23, z - s * 2.65, 1.98, .44, .13);
    // 玻璃
    const gl = mat(0x274247, .72, .2);
    v21bBox(g, gl, x, 1.55, z + s * .77, 1.72, .5, .065);
    v21bBox(g, gl, x, 1.56, z - s * 1.36, 1.68, .44, .05);
    for (const sx of [-1, 1]) v21bBox(g, gl, x + sx * 1.04, 1.58, z - s * .28, .055, .42, 1.35);
    // 轮胎
    for (const sx of [-1, 1])
      for (const q of [-1, 1]) {
        v21bCyl(g, mat(0x171a18, .15, .9), x + sx * 1.03, .43, z + q * 1.63, .44, .33, 'x');
      }
    // 保险杠 / 格栅
    v21bBox(g, dk, x, .63, z + s * 2.6, 2.3, .22, .22);
    v21bBox(g, dk, x, .63, z - s * 2.6, 2.3, .2, .2);
    v21bBox(g, mat(0x151a19, .5, .5), x, .99, z + s * 2.565, 1.22, .26, .06);
    v21bBox(g, mat(0x6d7773, .6, .4), x, 1.05, z + s * 2.6, .34, .12, .04);
    // 货物（后斗）
    v21bBox(g, mat(0x6b5c48, .2, .75), x - .3, 1.5, z - s * 1.66, .92, .42, .92);
    v21bBox(g, mat(0x4a6a70, .25, .65), x + .4, 1.46, z - s * 2.06, .66, .34, .58);
    if (!LOW) {
      // 灯组/后视镜/轮毂/门把手/货箱绳
      for (const sx of [-1, 1]) {
        v21bGlow(g, 0xffd28a, .9, x + sx * .78, 1.02, z + s * 2.59, .32, .2, .06);
        v21bGlow(g, 0xff5a4a, .75, x + sx * .86, 1.1, z - s * 2.67, .22, .24, .05);
        v21bBox(g, dk, x + sx * 1.24, 1.55, z + s * .72, .16, .14, .22);
        v21bCyl(g, mat(0x8c9690, .65, .35), x + sx * 1.03, .43, z + 1.63, .19, .345, 'x');
        v21bBox(g, mat(0x8c9690, .55, .4), x + sx * 1.16, 1.08, z + s * .25, .035, .06, .2);
      }
      v21bBox(g, mat(0x1b1f1d, .2, .8), x, 1.09, z + s * 2.5, 1.5, .04, .05);
      v21bBox(g, mat(0x8a7656, .3, .7), x - .3, 1.73, z - s * 1.66, .08, .05, 1.05);
    }
  }

  function v21bNukeDumpster(g, x, z) {
    v21bCol(x, z, 2.7, 1.55, 1.36);
    v21bBox(g, mat(0x3f5546, .42, .5, 0, 0, 'metal'), x, .72, z, 2.6, 1.12, 1.46);
    const lidA = v21bBox(g, mat(0x2a3a32, .4, .55), x - .66, 1.42, z - .05, 1.22, .12, 1.5);
    lidA.rotation.x = -.16;
    const lidB = v21bBox(g, mat(0x2a3a32, .4, .55), x + .66, 1.42, z + .05, 1.22, .12, 1.5);
    lidB.rotation.x = .12;
    v21bBox(g, mat(0x9a947a, .35, .6), x, .92, z - .746, 2.1, .2, .03);
    for (const sx of [-1, 1]) v21bCyl(g, mat(0x151918, .2, .85), x + sx * 1.05, .17, z - .45, .17, .12, 'x');
    if (!LOW) {
      for (let i = -2; i <= 2; i++) v21bBox(g, mat(0x2b3b32, .4, .55), x + i * .48, .72, z - .75, .07, .95, .035);
      v21bBox(g, mat(0x263229, .4, .55), x, 1.3, z - .71, 2.62, .08, .08);
      v21bCyl(g, mat(0x9a947a, .5, .45), x - .8, 1.27, z - .78, .075, .05, 'z');
      // 旁边的垃圾袋
      const bag = part(shared.geo.lowSphere, mat(0x1c2320, .05, .9), g, x + 1.55, .3, z + .28, .36, .34, .34);
      bag.rotation.y = .5;
      const bag2 = part(shared.geo.lowSphere, mat(0x202925, .05, .9), g, x + 1.38, .23, z - .2, .27, .25, .28);
      bag2.rotation.y = 1.1;
    }
  }

  function v21bNukePlanter(g, x, z, flowerColor) {
    v21bCol(x, z, 2.2, .95, .74);
    v21bBox(g, mat(0x82796b, .15, .88), x, .37, z, 2.2, .74, .95);
    v21bBox(g, mat(0xa39a88, .2, .82), x, .76, z, 2.32, .1, 1.07);
    v21bBox(g, mat(0x2e2a22, .05, .95), x, .8, z, 1.96, .08, .74);
    if (!LOW) {
      for (let i = -2; i <= 2; i++) {
        const bx = x + i * .39, bz = z + (i % 2 ? .17 : -.14);
        part(shared.geo.lowSphere, mat(0x4f6b3c, .04, .9), g, bx, .94, bz, .25, .2, .23);
        part(shared.geo.lowSphere, mat(flowerColor, .12, .7), g, bx + .05, 1.04, bz - .03, .095, .085, .095);
      }
      for (const sx of [-1, 1]) v21bBox(g, mat(0x53584e, .35, .6), x + sx * 1.05, .36, z - .485, .08, .56, .035);
    }
  }

  function v21bNukeBusDetails(g) {
    if (LOW) return;
    const metal = mat(0x6b7774, .55, .4);
    const dark = mat(0x1d2625, .4, .6);
    // 车顶行李架
    for (const sz of [-1, 1]) v21bBox(g, metal, -.35, 2.84, sz * .72, 6.8, .065, .07);
    for (let i = 0; i < 5; i++) v21bBox(g, metal, -3.45 + i * 1.55, 2.84, 0, .065, .07, 1.5);
    // 行李（压在车顶，不改变既有碰撞盒）
    v21bBox(g, mat(0x7a5638, .2, .7), -1.7, 3.06, -.12, 1.3, .46, .82, .1);
    v21bBox(g, mat(0x3f5a60, .25, .6), -.45, 3.03, .1, 1.05, .4, .74, -.14);
    v21bBox(g, mat(0x8a7a5a, .2, .7), 1.1, 2.99, -.05, .82, .32, .68, .06);
    // 车顶空调
    v21bBox(g, mat(0x8e9690, .45, .5), 2.45, 2.85, 0, 1.15, .3, 1.3);
    for (let i = 0; i < 4; i++) v21bBox(g, dark, 1.96 + i * .25, 3.02, 0, .05, .025, .9);
    // 前后灯、保险杠、线路牌
    for (const s of [-1, 1]) {
      v21bBox(g, dark, s * 4.36, .58, 0, .18, .32, 2.3);
      v21bBox(g, dark, s * 4.34, 1.45, 0, .08, .5, 1.84);
      v21bGlow(g, 0xffc66d, 1.05, s * 4.37, 2.28, 0, .06, .3, 1.25);
      for (const sz of [-1, 1]) {
        v21bGlow(g, s > 0 ? 0xffe0a0 : 0xff5a4a, .9, s * 4.35, 1.15, sz * .78, .06, .22, .3);
        v21bBox(g, dark, s * 4.19, 2.15, sz * 1.34, .2, .3, .16);
      }
    }
    // 侧面广告条与车门线
    for (const sz of [-1, 1]) {
      v21bBox(g, mat(0xe1d8bc, .2, .75), 0, 1.08, sz * 1.115, 6.6, .25, .025);
      v21bBox(g, mat(0x4a3e2c, .2, .75), 2.1, 1.08, sz * 1.13, 1.55, .17, .02);
      for (const dx of [-2.6, 2.75]) {
        v21bBox(g, dark, dx, 1.85, sz * 1.127, .07, 1.75, .03);
        v21bBox(g, dark, dx, 2.62, sz * 1.127, .62, .07, .03);
      }
    }
    // 车尾梯/排气管
    v21bBox(g, metal, -4.42, 1.7, .65, .06, 1.9, .08);
    for (let i = 0; i < 4; i++) v21bBox(g, metal, -4.42, 1.05 + i * .42, .65, .06, .05, .42);
    v21bCyl(g, metal, 3.4, .28, 1.04, .085, .6, 'x');
  }

  function v21bNukeRoadDetails(g) {
    if (LOW) return;
    const paintW = mat(0xcdc8b4, .04, .94);
    const paintY = mat(0xcdb96a, .04, .94);
    const curb = mat(0x858a80, .08, .92);
    const dark = mat(0x2a2c2c, .25, .82);
    // 斑马线：南北口（跨竖向道路）与东西口（跨横向道路）
    for (const s of [-1, 1]) {
      for (let i = 0; i < 8; i++) v21bFlat(g, paintW, -5.6 + i * 1.6, .041, s * 4.65, .78, 1.42);
      for (let j = 0; j < 5; j++) v21bFlat(g, paintW, s * 8.15, .04, -2.72 + j * 1.36, 1.25, .62);
    }
    // 路缘石（四个路口转角，避开斑马线）
    for (const s of [-1, 1]) {
      for (const sx of [-1, 1]) {
        v21bBox(g, curb, sx * 22.8, .045, s * 3.68, 30.6, .09, .22);
        v21bBox(g, curb, sx * 6.68, .045, s * 21.0, .22, .09, 33.6);
      }
      // 停止线
      v21bFlat(g, paintW, s * 7.15, .04, s * 1.75, .22, 3.4);
    }
    // 车道虚线（上下行 + 横向）
    for (let i = -6; i <= 6; i++) {
      const z = i * 5.8;
      if (Math.abs(z) < 5.6) continue;
      for (const sx of [-1, 1]) v21bFlat(g, paintY, sx * 3.3, .037, z, .13, 2.6);
    }
    for (let i = -6; i <= 6; i++) {
      const x = i * 5.8;
      if (Math.abs(x) < 9.6) continue;
      for (const sz of [-1, 1]) v21bFlat(g, paintY, x, .037, sz * 1.72, 2.6, .13);
    }
    // 井盖
    for (const [x, z] of [[-1.75, -7.4], [1.9, 17.2], [-21.2, 1.45], [12.1, -20.6]]) {
      const m = v21bCyl(g, dark, x, .025, z, .46, .028);
      m.receiveShadow = true;
    }
    // 巴士站前/路口橡胶减速带
    for (const z of [-6.6, 6.6]) {
      v21bBox(g, mat(0x2c302c, .15, .88), -4.0, .045, z, 4.6, .075, .34);
      v21bBox(g, mat(0xb39e4e, .15, .8), -5.15, .087, z, .26, .02, .34);
      v21bBox(g, mat(0xb39e4e, .15, .8), -4.0, .087, z, .26, .02, .34);
      v21bBox(g, mat(0xb39e4e, .15, .8), -2.85, .087, z, .26, .02, .34);
    }
  }

  function v21bNukeFencePickets(g) {
    if (LOW) return;
    const white = mat(0xe2e0cf, .02, .9);
    const runs = [
      [33, -7, .5, 20], [33, 12, .5, 16], [-33, 7, .5, 20], [-33, -12, .5, 16],
      [29, -19, 7, .5], [-29, 19, 7, .5]
    ];
    for (const [cx, cz, w, d] of runs) {
      if (d > w) {
        for (let z = cz - d / 2 + .38; z <= cz + d / 2 - .35; z += .62) {
          v21bBox(g, white, cx + (cx > 0 ? .25 : -.25), .98, z, .1, 1.24, .17);
        }
        v21bBox(g, white, cx + (cx > 0 ? .25 : -.25), 1.42, cz, .12, .1, d - .2);
      } else {
        for (let x = cx - w / 2 + .38; x <= cx + w / 2 - .35; x += .62) {
          v21bBox(g, white, x, .98, cz + (cz > 0 ? .25 : -.25), .17, 1.22, .1);
        }
        v21bBox(g, white, cx, 1.4, cz + (cz > 0 ? .25 : -.25), w - .2, .1, .12);
      }
    }
  }

  function v21bNukeYardDetails(g) {
    if (LOW) return;
    // 晾衣绳：SW / SE 各一组（点对称）
    for (const s of [-1, 1]) {
      const x = s * 30.4, z1 = s * 28.4, z2 = s * 33.2;
      const wood = mat(0x6a5240, .35, .6), wire = mat(0x2a2d2a, .5, .5);
      for (const z of [z1, z2]) {
        v21bBox(g, wood, x, 1.14, z, .1, 2.28, .1);
        v21bBox(g, wood, x, 2.22, z, .72, .07, .07);
      }
      v21bBox(g, wire, x, 2.14, (z1 + z2) / 2, .025, .025, Math.abs(z2 - z1));
      const cols = [0xb6c4c0, 0xc7b58a, 0x9b6870, 0x6f8a9c];
      for (let i = 0; i < 4; i++) {
        const cz = s * (29.05 + i * .92);
        v21bBox(g, mat(cols[i], .04, .9), x, 1.7 + (i % 2) * .05, cz, .045, .82 - (i % 2) * .1, .72);
      }
    }
    // 车库旁垃圾桶 / 披屋前木箱与油桶
    for (const s of [-1, 1]) {
      for (let i = 0; i < 2; i++) {
        const bx = s * (30.5 + i * .72), bz = s * (22.2 + i * .3);
        v21bCyl(g, mat(i ? 0x54656a : 0x646b58, .3, .72), bx, .48, bz, .3, .96);
        v21bCyl(g, mat(0x2f3836, .35, .6), bx, .98, bz, .33, .07);
        v21bBox(g, mat(0x2f3836, .35, .6), bx, 1.07, bz, .16, .05, .34);
      }
      // 披屋前的木箱（只是装饰，紧贴已有 clash 之外）
      v21bBox(g, mat(0x6f624d, .15, .85), s * 17.85, .32, s * 25.9, .66, .64, .8, s * .18);
      v21bBox(g, mat(0x7b6f58, .15, .85), s * 17.76, .82, s * 25.7, .5, .4, .56, s * -.12);
      v21bCyl(g, mat(0x5f7890, .35, .55), s * 18.5, .55, s * 28.0, .38, 1.1);
      // 屋侧空调外机
      const ax = s * -6.78, az = s * 22.0;
      v21bBox(g, mat(0x8f9690, .45, .5), ax, 1.14, az, .3, .72, .95);
      for (let i = 0; i < 3; i++) v21bBox(g, mat(0x4b5550, .4, .55), ax - s * .16, .94 + i * .18, az, .025, .035, .72);
      // 门廊花箱
      for (const dx of [-2.9, 2.9]) {
        const fx = s * -14 + dx, fz = s * 15.25;
        v21bBox(g, mat(0x7a5e44, .15, .8), fx, .93, fz, 1.0, .28, .32);
        v21bBox(g, mat(0x3d5936, .04, .9), fx, 1.11, fz, .86, .16, .24);
        part(shared.geo.lowSphere, mat(0xc77a6a, .1, .75), g, fx - .22, 1.24, fz, .115, .105, .115);
        part(shared.geo.lowSphere, mat(0xd6b86a, .1, .75), g, fx + .2, 1.22, fz + .03, .105, .1, .105);
      }
      // 侧院花丛
      for (let i = 0; i < 6; i++) {
        const px = s * (-35.6 + (i % 3) * .55), pz = s * (27.4 + Math.floor(i / 3) * .55 + (i % 2) * .2);
        part(shared.geo.lowSphere, mat(i % 2 ? 0x526b3e : 0x61763f, .03, .92), g, px, .22, pz, .34, .22, .32);
        part(shared.geo.lowSphere, mat([0xd9b76a, 0xcf7c6e, 0xdeded0][i % 3], .12, .75), g, px + .1, .38, pz - .06, .09, .085, .09);
      }
      // 车库屋顶电视天线
      const tx = s * -24.4, tz = s * -24.4;
      v21bCyl(g, mat(0x777e78, .55, .4), tx, 4.8, tz, .035, 2.3);
      for (let i = 0; i < 3; i++) v21bBox(g, mat(0x777e78, .55, .4), tx, 5.08 + i * .23, tz, 1.0 - i * .18, .035, .035, .2);
      v21bBox(g, mat(0x777e78, .55, .4), tx, 5.2, tz, .035, .035, 1.1, .2);
      // 木栅栏修补板 & 车库侧挂工具板
      v21bBox(g, mat(0x8a7658, .1, .86), s * -20.7, 2.1, s * -28.0, .09, 1.6, 2.5, s * .04);
      for (let i = 0; i < 4; i++) v21bBox(g, mat(0x4d5b57, .4, .55), s * -20.62, 1.42 + i * .37, s * -28.8, .07, .09, .5);
    }
  }

  function v21bNukeLighting(g) {
    if (QUALITY < 2) return;
    // 仅两盏点光，候车亭暖光（低配及标准档不加动态灯）
    for (const s of [-1, 1]) {
      const l = new THREE.PointLight(0xffb36b, 12, 12, 1.8);
      l.position.set(s * 25.5, 2.55, s * 13.3);
      g.add(l);
    }
  }

  function v21bBuildNuketownExtras() {
    const g = v21bNewGroup();
    // 1) 对角两座车库（NW / SE，与原两栋住宅形成四点式街区）
    v21bNukeGarage(g, -25, -25, 1);
    v21bNukeGarage(g, 25, 25, -1);
    // 2) 车库附属披屋（储物间）：贴车库朝路一侧
    v21bSolidShed(g, -19.75, -26.1, 2.5, 4.2, 2.5, 0x7f7763, 0x554f42, 1, 0.1, 0);
    v21bSolidShed(g, 19.75, 26.1, 2.5, 4.2, 2.5, 0x7f7763, 0x554f42, -1, -0.1, 0);
    // 3) 路边候车亭（NW / SE 点对称；在已有人行道边，不切断马路）
    v21bNukeBusStop(g, -25.5, -13.3, -1);
    v21bNukeBusStop(g, 25.5, 13.3, 1);
    // 4) 两辆停在车库前的皮卡（新的大掩体，车头朝中心）
    v21bNukePickup(g, -25.2, -17.8, 1, 0x8a6a48);
    v21bNukePickup(g, 25.2, 17.8, -1, 0x56716f);
    // 5) 垃圾箱（A/C 点侧后方的低掩体）+ 4 个路口花箱（对称）
    v21bNukeDumpster(g, -11.2, -23.6);
    v21bNukeDumpster(g, 11.2, 23.6);
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) v21bNukePlanter(g, sx * 27, sz * 3.2, sz > 0 ? 0xd6a65a : 0xc96e62);
    // 6) 四棵秋树（外侧院子，垂直感 + 边界可读性）
    addTree(-35.6, -32.8);
    addTree(35.6, 32.8);
    addTree(-35.2, 32.4);
    addTree(35.2, -32.4);
    // 7) 细节（低画质自动跳过）
    v21bNukeBusDetails(g);
    v21bNukeRoadDetails(g);
    v21bNukeFencePickets(g);
    v21bNukeYardDetails(g);
    // 8) 少量暖色动态灯（QUALITY>=2）
    v21bNukeLighting(g);
    mapStats.props += 40;
    v21bSeal(g);
  }

  /* =====================================================================
   * SNOW · 雪岭研究所
   * 原图：中央研究楼（B 点）、东西实验仓（A/C 点）、四角大型建筑。
   * 新增：北/南门哨所、东西机务附楼、检查站岗亭 ×2、防寒检查站拱门、
   *       中段错位雪地路障 ×4、东/西侧补给棚与雪箱堆、两座通讯塔、
   *       中央楼内服务器机柜 ×2、大面积雪帽/冰棱、路面标线与警示灯。
   * 全部新掩体绕开：出生点、载具点（±15,±54）、炮塔点、A/B/C 点、拾取点。
   * ===================================================================== */
  function v21bSnowBarrier(g, x, z) {
    v21bCol(x, z, 3.0, .74, 1.26);
    v21bBox(g, mat(0x8d9da0, .18, .86, 0, 0, 'wall'), x, .48, z, 2.74, .95, .58);
    v21bBox(g, mat(0x7f9095, .22, .82), x, .16, z, 3.04, .32, .78);
    v21bBox(g, mat(0x50636a, .25, .78), x, 1.01, z, 2.35, .14, .72);
    // 警示反光条
    for (const sx of [-1, 1]) {
      v21bBox(g, mat(0xd1b455, .15, .8), x + sx * .76, .65, z + .3, .62, .16, .03);
      v21bGlow(g, 0xffa64a, .95, x + sx * 1.32, .98, z + .31, .13, .13, .05);
    }
    if (!LOW) {
      v21bSnowCap(g, x, z, 2.9, .84, 1.08, .13);
      v21bBox(g, mat(0x61777d, .25, .75), x, .92, z - .31, 2.35, .1, .08);
    }
  }

  function v21bSnowFacilityTrim(g, x, z, w, d, h) {
    if (LOW) return;
    v21bSnowCap(g, x, z, w - .7, d - .7, h + .58, .16);
    const lamp = mat(0x2d3a3d, .35, .6);
    for (const s of [-1, 1]) {
      v21bBox(g, lamp, x - w * .28, h * .72, z + s * (d / 2 + .08), .55, .22, .16);
      v21bGlow(g, 0x8ff0ff, 1.15, x - w * .28, h * .72, z + s * (d / 2 + .165), .42, .09, .035);
    }
    // 屋顶冰棱（前檐）
    const ice = mat(0xcfe6ee, .1, .32);
    for (let i = 0; i < Math.floor(w / 1.7); i++) {
      const ix = x - w / 2 + .9 + i * 1.7;
      const p = part(shared.geo.cone, ice, g, ix, h + .42, z + d / 2 + .27, .075, .5 + (i % 3) * .12, .075);
      p.rotation.x = Math.PI;
      p.castShadow = false;
    }
    // 侧墙落水管
    const pipe = mat(0x5e7076, .45, .45);
    for (const sx of [-1, 1]) v21bCyl(g, pipe, x + sx * (w / 2 + .09), h * .5, z - d * .32, .075, h * .9);
  }

  function v21bSnowRoadDetails(g) {
    if (LOW) return;
    const yellow = mat(0xd6c06a, .04, .92);
    const blue = neon(0x8ff0ff, .95);
    const whiteSnow = mat(0xdde9ea, .02, .95);
    // 检查站前人行横道 + 减速条（z=±16.4）
    for (const s of [-1, 1]) {
      for (let i = 0; i < 9; i++) v21bFlat(g, yellow, -6.4 + i * 1.6, .042, s * 16.4, .72, 2.35);
      v21bFlat(g, whiteSnow, 0, .039, s * 14.35, 13.2, .18);
      v21bFlat(g, whiteSnow, 0, .039, s * 18.45, 13.2, .18);
      // 检查站车道导向箭头（两段菱形 + 一条杆，用平面方块拼）
      for (const sx of [-1, 1]) {
        const az = s * 12.2;
        v21bFlat(g, whiteSnow, sx * 3.7, .041, az, .19, 1.9);
        const a = v21bFlat(g, whiteSnow, sx * 3.42, .041, az + s * .86, .16, .72);
        a.rotation.z = sx * .62;
        const b = v21bFlat(g, whiteSnow, sx * 3.98, .041, az + s * .86, .16, .72);
        b.rotation.z = -sx * .62;
      }
    }
    // 主路两侧的蓝色低位反光路钉（12 对，合并后几乎零开销）
    for (const s of [-1, 1]) {
      for (let i = 0; i < 9; i++) {
        const z = -58 + i * 14.5;
        if (Math.abs(z) < 19) continue;
        for (const sx of [-1, 1]) {
          v21bBox(g, mat(0x48585c, .4, .55), sx * 9.55, .16, z, .22, .3, .22);
          const q = v21bBox(g, blue, sx * 9.55, .36, z, .17, .09, .17);
          q.castShadow = false;
        }
      }
    }
    // 雪地车辙（两条略深的平行带，从南到北）
    const rut = mat(0x95a8ab, .02, .96);
    for (const sx of [-1, 1]) {
      for (const z of [-46, -34, 34, 46]) v21bFlat(g, rut, sx * 3.5, .034, z, .55, 7.2);
    }
    // 雪堆脊（沿道路外侧）
    for (const [x, z, w, d] of [[-9.9, -45, 1.3, 5.2], [9.9, 45, 1.3, 5.2], [-9.9, 29, 1.1, 3.6], [9.9, -29, 1.1, 3.6]]) {
      const m = part(shared.geo.lowSphere, mat(0xe0ecee, .02, .95), g, x, .16, z, w, .42, d);
      m.rotation.y = .2;
    }
  }

  function v21bSnowRoofCaps(g) {
    if (LOW) return;
    // 原四座大建筑 & 两座实验仓 & 中央楼：屋顶积雪层
    for (const [x, z, w, d, h] of [[-28, -47, 20, 13, 6], [28, 47, 20, 13, 6], [-49, -26, 13, 17, 5], [49, 26, 13, 17, 5]]) {
      v21bSnowCap(g, x, z, w - .95, d - .95, h + .57, .14);
    }
    for (const [x, z, w, d] of [[-30, -2, 26, 16], [30, -2, 26, 16]]) {
      v21bSnowCap(g, x, z, w - 1.4, d - 1.4, 6.3, .14);
    }
    v21bSnowCap(g, 0, -8, 25, 23.4, 4.5, .14);
    // 集装箱顶
    for (const [x, z, w, d] of [[-38, 25, 5, 12], [38, -25, 5, 12], [-24, 28, 12, 5], [24, -31, 12, 5]]) {
      v21bSnowCap(g, x, z, w + .08, d + .08, 3.33, .16);
    }
    // 原四只箱
    for (const [x, z, s] of [[-20, 13, 2.2], [20, -13, 2.2], [-56, 9, 2.2], [56, -9, 2.2]]) {
      v21bSnowCap(g, x, z, s + .05, s + .05, s + .01, .12);
    }
    // 中央楼外墙顶雪线（四面墙）
    v21bSnowCap(g, 0, -20, 27.2, 1.1, 4.09, .12);
    v21bSnowCap(g, -13, -8, 1.1, 24.2, 4.09, .12);
    v21bSnowCap(g, 13, -8, 1.1, 24.2, 4.09, .12);
    v21bSnowCap(g, -8, 4, 10.2, 1.1, 4.09, .12);
    v21bSnowCap(g, 8, 4, 10.2, 1.1, 4.09, .12);
    // 冰棱：大建筑朝向主路的立面
    const ice = mat(0xcfe6ee, .1, .32);
    for (const [x, z, w, d, h, face] of [[-28, -47, 20, 13, 6, 1], [28, 47, 20, 13, 6, -1], [-49, -26, 13, 17, 5, 1], [49, 26, 13, 17, 5, -1]]) {
      for (let i = 0; i < 8; i++) {
        const q = part(shared.geo.cone, ice, g, x - w / 2 + 1.2 + i * (w - 2.4) / 7, h + .08, z + face * (d / 2 + .3), .08, .45 + (i % 3) * .13, .08);
        q.rotation.x = Math.PI;
        q.castShadow = false;
      }
    }
  }

  function v21bSnowCentralDetails(g) {
    // 中央研究楼（B 点）：两台服务器机柜（有碰撞，靠北墙、不压占点圈）
    for (const sx of [-1, 1]) {
      const x = sx * 9.35, z = -16.3;
      v21bCol(x, z, 2.8, 1.3, 2.2);
      v21bBox(g, mat(0x394b52, .5, .46, 0, 0, 'metal'), x, 1.1, z, 2.8, 2.2, 1.3);
      v21bBox(g, mat(0x27373c, .5, .5), x, 2.22, z, 2.9, .14, 1.4);
      if (!LOW) {
        for (let i = 0; i < 3; i++) {
          const bx = x - .94 + i * .94;
          v21bBox(g, mat(0x1f2e33, .4, .5), bx, 1.05, z + .675, .78, 1.7, .035);
          for (let j = 0; j < 4; j++) {
            v21bBox(g, mat(0x2e454c, .4, .55), bx, .5 + j * .36, z + .7, .64, .08, .025);
          }
          v21bGlow(g, 0x8ff0ff, 1.0, bx - .2, 1.8, z + .715, .08, .08, .025);
          v21bGlow(g, 0xd6ff64, .95, bx, 1.8, z + .715, .08, .08, .025);
          v21bGlow(g, 0xffc66d, .9, bx + .2, 1.8, z + .715, .08, .08, .025);
          v21bCyl(g, mat(0x394b52, .4, .5), bx, 2.32, z - .3, .04, .34);
        }
        for (const q of [-1, 1]) v21bBox(g, mat(0x28383d, .45, .5), x + q * 1.4, 1.1, z - .2, .06, 2.0, .88);
      }
    }
    if (!LOW) {
      // 天花板横梁 + 吊灯带
      for (const z of [-16.5, -12.8, -9.1, -5.4, -1.7]) v21bBox(g, mat(0x2b3c42, .45, .55), 0, 4.16, z, 25.4, .16, .2);
      for (const sx of [-1, 1]) {
        v21bGlow(g, 0x8ff0ff, 1.1, sx * 4.2, 3.94, -11.2, .3, .09, 8.2);
        v21bGlow(g, 0xd6ff64, 1.1, sx * 9.0, 3.9, -3.2, .22, .08, 5.8);
        v21bBox(g, mat(0x24353a, .4, .55), sx * 12.55, 2.3, -8, .14, .14, 16);
      }
      // 门口警示条
      for (const sx of [-1, 1]) v21bBox(g, mat(0xd6c06a, .2, .72), sx * 1.66, 1.4, 4.54, .12, 2.4, .08);
      v21bBox(g, mat(0xd6c06a, .2, .72), 0, 2.95, 4.54, 3.4, .14, .08);
    }
  }

  function v21bSnowLighting(g) {
    if (QUALITY < 2) return;
    const l = new THREE.PointLight(0x8ff0ff, 22, 24, 1.8);
    l.position.set(0, 3.45, -8);
    g.add(l);
  }

  function v21bSnowCheckpointArch(g) {
    // 可通行的防寒检查站门架（自建）。原 addArch(rot=1) 的横梁朝向错误会悬空，故不复用。
    for (const sx of [-1, 1]) {
      v21bCol(sx * 5, 22, 1.25, 1.25, 5.8);
      v21bBox(g, mat(0x7d8e90, .25, .8), sx * 5, 2.9, 22, 1.25, 5.8, 1.25);
      v21bBox(g, mat(0x50636a, .35, .6), sx * 5, .28, 22, 1.58, .56, 1.58);
      v21bBox(g, mat(0x394e55, .35, .62), sx * 5, 5.84, 22, 1.52, .22, 1.52);
    }
    // 跨路横梁：两端正好压在立柱顶
    v21bBox(g, mat(0x5a7078, .32, .62), 0, 5.95, 22, 11.4, .58, 1.05);
    v21bBox(g, mat(0x394e55, .4, .58), 0, 6.29, 22, 11.7, .12, 1.22);
    for (const fz of [-1, 1]) {
      v21bBox(g, mat(0x34474c, .4, .55), 0, 5.98, 22 + fz * .56, 3.6, .42, .08);
      v21bGlow(g, 0x8ff0ff, 1.0, 0, 5.97, 22 + fz * .61, 3.15, .09, .03);
      for (const sx of [-1, 1]) v21bGlow(g, 0xffc66d, 1.05, sx * 4.8, 5.55, 22 + fz * .54, .28, .16, .05);
    }
    if (!LOW) {
      v21bSnowCap(g, 0, 22, 11.5, 1.12, 6.35, .15);
      for (const sx of [-1, 1]) {
        for (const fz of [-1, 1]) {
          for (let i = 0; i < 5; i++) v21bBox(g, mat(0xd6c06a, .2, .75), sx * 5, .6 + i * .28, 22 + fz * .635, .7, .15, .04);
        }
        v21bCyl(g, mat(0x394e55, .45, .5), sx * 4.3, 2.9, 22.45, .045, 5.2);
      }
      v21bGlow(g, 0xffd28a, 1.15, 0, 5.45, 22, .55, .12, .22);
    }
  }

  function v21bBuildSnowExtras() {
    const g = v21bNewGroup();
    // 1) 北/南门哨所：出生点外侧两翼（避开载具点 ±15,±54 与炮塔点 ±23,∓56）
    addBuilding(26, -63.2, 10, 7, 4.2, 0x6e8287, 0x394e55);
    addBuilding(-26, 63.2, 10, 7, 4.2, 0x6e8287, 0x394e55);
    v21bSnowFacilityTrim(g, 26, -63.2, 10, 7, 4.2);
    v21bSnowFacilityTrim(g, -26, 63.2, 10, 7, 4.2);
    // 2) 东/西机务附楼：靠原有集装箱与雪堆，形成第二层院落
    addBuilding(47, -43, 9, 8, 4.6, 0x7d8e90, 0x455a60);
    addBuilding(-47, 43, 9, 8, 4.6, 0x7d8e90, 0x455a60);
    v21bSnowFacilityTrim(g, 47, -43, 9, 8, 4.6);
    v21bSnowFacilityTrim(g, -47, 43, 9, 8, 4.6);
    // 3) 中段检查站岗亭 ×2 + 跨路检查站拱门
    addBuilding(14, 22, 6.4, 5.2, 3.6, 0x71878c, 0x394e55);
    addBuilding(-14, -22, 6.4, 5.2, 3.6, 0x71878c, 0x394e55);
    v21bSnowFacilityTrim(g, 14, 22, 6.4, 5.2, 3.6);
    v21bSnowFacilityTrim(g, -14, -22, 6.4, 5.2, 3.6);
    // （rev4：不再复用 addArch rot=1，改用自建跨路门架，杜绝横梁悬空）
    v21bSnowCheckpointArch(g);
    // 4) 主路错位雪地路障（4 个，留出中央及两侧通路）
    v21bSnowBarrier(g, -5.2, -39);
    v21bSnowBarrier(g, 5.2, -27);
    v21bSnowBarrier(g, 5.2, 39);
    v21bSnowBarrier(g, -5.2, 27);
    // 5) 东/西侧补给棚 + 雪箱堆（增加侧翼绕后掩体）
    v21bSolidShed(g, 29, 21, 5, 4, 2.8, 0x6a7d82, 0x44575d, -1, 0, 1);
    v21bSolidShed(g, -29, -21, 5, 4, 2.8, 0x6a7d82, 0x44575d, 1, 0, 1);
    addCrate(28, 15, 2.2, 0x6c7d7a);
    addCrate(29.45, 16.45, 1.5, 0x56696d);
    addCrate(-28, -15, 2.2, 0x6c7d7a);
    addCrate(-29.45, -16.45, 1.5, 0x56696d);
    if (!LOW) {
      v21bSnowCap(g, 28, 15, 2.25, 2.25, 2.24, .12);
      v21bSnowCap(g, 29.45, 16.45, 1.54, 1.54, 1.53, .1);
      v21bSnowCap(g, -28, -15, 2.25, 2.25, 2.24, .12);
      v21bSnowCap(g, -29.45, -16.45, 1.54, 1.54, 1.53, .1);
    }
    // 6) 两座通讯塔：东西两翼地标（对称）
    addTower(56, -8, 12, 0x526a71);
    addTower(-56, 8, 12, 0x526a71);
    // 7) 中央楼机柜 + 雪帽/冰棱/标线/路边灯 + 室内点光
    v21bSnowCentralDetails(g);
    v21bSnowRoofCaps(g);
    v21bSnowRoadDetails(g);
    v21bSnowLighting(g);
    mapStats.props += 60;
    v21bSeal(g);
  }

  /* =====================================================================
   * HOTEL · 暮色酒店（室内）
   * 原图：中庭、前台、酒吧、东休息区、泳池、客房。
   * 新增（全部避开 A/B/C 点 5m 内圈、出生点与拾取点）：
   *   中庭天花板钢梁 + 吊灯 + 壁灯；北侧行李车 ×2；西侧酒廊卡座 + 高脚桌；
   *   酒吧背柜/东侧布草柜；东厅展示岛 + 沙发；中庭雕塑花台；
   *   泳池两侧石花台；地毯长条/金边；东厅/走廊吊灯；全部带碰撞的实体
   *   都先 add 再合并，仅合并独立 v21b-extras Group，不改原有女对象。
   * ===================================================================== */
  function v21bHotelLuggage(g, x, z) {
    v21bCol(x, z, 1.86, 1.02, 1.34);
    const brass = mat(0xb69a5a, .72, .32);
    const wood = mat(0x5d3e2c, .25, .55);
    const dark = mat(0x2e2b26, .35, .6);
    // 行李车底架/立杆/推把
    v21bBox(g, dark, x, .22, z, 1.7, .13, .92);
    for (const sx of [-1, 1]) v21bCyl(g, brass, x + sx * .84, .95, z + .38, .045, 1.75);
    v21bBox(g, brass, x, 1.82, z + .38, 1.78, .08, .08);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) v21bCyl(g, dark, x + sx * .7, .14, z + sz * .32, .13, .1, 'x');
    // 行李箱堆（两只大箱 + 一只帽箱）
    v21bBox(g, wood, x - .12, .66, z - .02, 1.18, .66, .74);
    v21bBox(g, mat(0x3e5a5e, .25, .6), x + .08, 1.17, z, .82, .38, .64);
    v21bBox(g, mat(0x6b4a3a, .25, .65), x - .42, 1.42, z + .02, .4, .2, .42);
    if (!LOW) {
      for (const sx of [-1, 1]) {
        v21bBox(g, mat(0xc9a24a, .5, .4), x + sx * .37, .68, z + .365, .08, .66, .055);
        v21bBox(g, mat(0x2a2521, .3, .6), x + .08 + sx * .3, 1.17, z + .33, .06, .38, .03);
      }
      v21bBox(g, brass, x, .5, z + .36, 1.08, .08, .06);
      v21bBox(g, mat(0x9c9a80, .3, .55), x - .34, .98, z + .36, .22, .13, .03);
      v21bGlow(g, 0xffc66d, 1.0, x + .65, 1.52, z + .39, .14, .1, .05);
    }
  }

  function v21bHotelBooth(g, x, z) {
    const z1 = z - .96, z2 = z + .96;
    v21bCol(x, z1, 2.2, .72, 1.28);
    v21bCol(x, z2, 2.2, .72, 1.28);
    v21bCol(x, z, 1.4, .9, .8);
    const woodM = mat(0x4a3026, .25, .62);
    const leather = mat(0x743c34, .12, .72);
    for (const s of [-1, 1]) {
      const bz = z + s * .96;
      const backz = z + s * 1.36;
      v21bBox(g, woodM, x, .24, bz, 2.2, .46, .7);
      v21bBox(g, leather, x, .57, bz, 2.08, .14, .64);
      v21bBox(g, leather, x, .93, backz, 2.2, .78, .15);
      v21bBox(g, woodM, x, 1.35, backz + s * .01, 2.28, .1, .13);
      v21bBox(g, woodM, x, .58, backz - s * .2, 2.24, .08, .06);
      if (!LOW) {
        for (const dx of [-.62, 0, .62]) v21bBox(g, mat(0x572c27, .15, .72), x + dx, .93, backz - s * .085, .05, .68, .03);
        v21bBox(g, brassRail(), x, .88, backz - s * .22, 2.12, .045, .04);
      }
    }
    v21bBox(g, woodM, x, .76, z, 1.4, .1, .9);
    v21bBox(g, mat(0x2a2620, .35, .55), x, .38, z, .22, .72, .22);
    v21bBox(g, mat(0x8b6c42, .35, .5), x, .36, z, .62, .06, .56);
    if (!LOW) {
      v21bBox(g, mat(0x9c8352, .5, .4), x, .81, z, 1.46, .035, .96);
      v21bGlow(g, 0xffc66d, 1.0, x, .93, z, .16, .12, .16);
      v21bCyl(g, mat(0x2a2620, .35, .55), x, .84, z, .07, .08);
      v21bBox(g, mat(0xd8cdb2, .25, .75), x + .42, .835, z + .16, .24, .02, .3, .3);
      v21bBox(g, mat(0xd8cdb2, .25, .75), x - .42, .835, z - .17, .24, .02, .3, -.28);
    }
  }
  function brassRail() { return mat(0xb69a5a, .72, .32); }

  function v21bHotelHighTop(g, x, z) {
    v21bCol(x, z, 1.12, 1.12, 1.05);
    const wood = mat(0x5a3e2c, .28, .55);
    v21bCyl(g, mat(0x2a2620, .5, .45), x, .5, z, .11, 1.0);
    v21bCyl(g, mat(0x2a2620, .35, .6), x, .03, z, .33, .06);
    v21bCyl(g, wood, x, 1.03, z, .54, .09);
    v21bCyl(g, mat(0xb69a5a, .65, .35), x, 1.085, z, .56, .035);
    const st = mat(0x6d332d, .12, .72);
    for (const [dx, dz] of [[-.9, -.15], [.05, .85], [.75, -.4]]) {
      v21bCyl(g, st, x + dx, .5, z + dz, .24, .14);
      v21bCyl(g, mat(0x2a2620, .5, .45), x + dx, .24, z + dz, .055, .48);
      v21bCyl(g, mat(0x2a2620, .45, .5), x + dx, .02, z + dz, .22, .05);
    }
    if (!LOW) {
      v21bGlow(g, 0xffc66d, 1.0, x - .16, 1.18, z + .08, .13, .16, .13);
      v21bCyl(g, mat(0x1e2220, .35, .55), x - .16, 1.1, z + .08, .045, .1);
      for (const dx of [-.25, .2]) v21bBox(g, mat(0xd8cdb2, .25, .75), x + dx, 1.085, z - .18, .2, .02, .27, .4);
    }
  }

  function v21bHotelBackbar(g, x, z) {
    v21bCol(x, z, .6, 8.8, 2.54);
    const wood = mat(0x3f2e24, .3, .55);
    v21bBox(g, wood, x, 1.27, z, .6, 2.54, 8.8);
    v21bBox(g, mat(0x2a201a, .35, .55), x, 2.58, z, .7, .1, 8.95);
    v21bBox(g, mat(0xb9a06a, .55, .4), x + .32, .3, z, .05, .35, 8.7);
    if (!LOW) {
      const shelfM = mat(0x604838, .25, .55);
      const brass = mat(0xb69a5a, .72, .32);
      const bottles = [0x40685d, 0x8a5a34, 0x6a3a40, 0x9a8b5e, 0x3a5068];
      for (let s = -1; s <= 1; s += 2) {
        v21bBox(g, shelfM, x + s * .265, 1.33, z, .06, 1.9, 8.45);
        // 镜面与暖色层板灯
        v21bBox(g, mat(0x9eb5b5, .88, .16), x + s * .3, 1.34, z, .02, 1.56, 8.2);
        for (let lv = 0; lv < 4; lv++) {
          const ly = .58 + lv * .47;
          v21bBox(g, shelfM, x + s * .315, ly, z, .16, .055, 8.25);
          v21bBox(g, brass, x + s * .39, ly + .03, z, .035, .035, 8.2);
          for (let i = 0; i < 17; i++) {
            const bz = z - 3.9 + i * .485;
            const hh = .2 + ((i + lv) % 3) * .06;
            v21bCyl(g, mat(bottles[(i + lv * 2) % bottles.length], .3, .32), x + s * .33, ly + .03 + hh / 2, bz, .055, hh);
            v21bCyl(g, mat(0x272a26, .3, .5), x + s * .33, ly + .045 + hh, bz, .026, .075);
          }
        }
        v21bGlow(g, 0xffc66d, 1.05, x + s * .36, 2.38, z, .035, .045, 8.0);
      }
    }
  }

  function v21bHotelCabinet(g, x, z) {
    v21bCol(x, z, .6, 4.6, 2.46);
    const wood = mat(0x4a382b, .28, .58);
    v21bBox(g, wood, x, 1.23, z, .6, 2.46, 4.6);
    v21bBox(g, mat(0x2a201a, .35, .55), x, 2.5, z, .7, .1, 4.72);
    if (!LOW) {
      for (let i = -1; i <= 1; i++) {
        v21bBox(g, mat(0x5d4735, .25, .55), x - .31, 1.25, z + i * 1.44, .05, 2.16, 1.28);
        v21bBox(g, mat(0x604838, .25, .55), x - .345, 1.3, z + i * 1.44, .035, .05, 1.18);
        v21bGlow(g, 0xffc66d, .95, x - .36, 1.06, z + i * 1.44, .03, .06, .3);
        v21bBox(g, mat(0xb69a5a, .7, .35), x - .35, 1.55, z + i * 1.44, .04, .04, .85);
        // 叠好的布草
        for (let j = 0; j < 3; j++) v21bBox(g, mat(j % 2 ? 0xd6cfbf : 0xe2d9c4, .02, .92), x - .28, 1.8 + j * .16, z + i * 1.44, .3, .12, .7);
      }
    }
  }

  function v21bHotelDisplayIsland(g, x, z) {
    v21bCol(x, z, 2.6, 1.3, 1.08);
    const wood = mat(0x4a3529, .28, .58);
    v21bBox(g, wood, x, .43, z, 2.6, .86, 1.3);
    v21bBox(g, mat(0xb69a5a, .65, .35), x, .9, z, 2.68, .09, 1.38);
    v21bBox(g, mat(0x203437, .55, .22), x, 1.11, z, 2.3, .46, 1.02);
    v21bBox(g, mat(0x5f8c92, .5, .25), x, .93, z, 2.5, .05, 1.2);
    if (!LOW) {
      const brass = mat(0xb69a5a, .72, .32);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) v21bBox(g, brass, x + sx * 1.09, 1.12, z + sz * .48, .07, .46, .07);
      v21bBox(g, brass, x, 1.35, z, 2.3, .05, .06);
      v21bGlow(g, 0xffc66d, 1.05, x - .6, 1.05, z + .02, .4, .23, .33);
      v21bGlow(g, 0x8ff0ff, 1.0, x + .5, 1.06, z - .02, .3, .3, .3);
      v21bBox(g, mat(0xcfc5a9, .3, .6), x - .55, .96, z, .62, .06, .48);
      v21bGlow(g, 0xffc66d, 1.0, x, 1.44, z, 1.6, .045, .06);
      for (let i = -1; i <= 1; i++) v21bBox(g, mat(0x2a201a, .35, .55), x + i * .82, .45, z + .66, .05, .72, .04);
    }
  }

  function v21bHotelSofa(g, x, z) {
    v21bCol(x, z, 2.2, .95, .92);
    const fab = mat(0x4a5a56, .1, .8);
    const fab2 = mat(0x3a4845, .1, .8);
    v21bBox(g, fab2, x, .22, z, 2.2, .44, .9);
    v21bBox(g, fab, x, .53, z - .06, 2.02, .17, .74);
    v21bBox(g, fab, x, .92, z + .36, 2.2, .72, .16);
    for (const sx of [-1, 1]) v21bBox(g, fab2, x + sx * .98, .64, z + .02, .26, .56, .92);
    if (!LOW) {
      for (const dx of [-.52, .52]) v21bBox(g, mat(0x5b6b65, .1, .82), x + dx, .68, z - .1, .48, .15, .48, dx > 0 ? .05 : -.04);
      for (const sx of [-1, 1]) v21bBox(g, mat(0xb69a5a, .65, .35), x + sx * 1.0, .93, z + .02, .06, .06, .9);
      v21bGlow(g, 0xffc66d, 1.0, x, 1.07, z + .215, .45, .05, .03);
    }
  }

  function v21bHotelPlinth(g, x, z) {
    v21bCol(x, z, 1.15, 1.15, 1.35);
    v21bBox(g, mat(0x6b6256, .2, .62), x, .2, z, 1.15, .4, 1.15);
    v21bBox(g, mat(0x8a8172, .22, .55), x, .62, z, .84, .46, .84);
    v21bBox(g, mat(0xb69a5a, .65, .35), x, .89, z, .96, .08, .96);
    v21bCyl(g, mat(0x7a6a4e, .55, .4), x, 1.28, z, .43, .72);
    if (!LOW) {
      // 雕塑感蕨类植物：主干 + 8 片叶片 + 金色小牌
      v21bCyl(g, mat(0x6d5c42, .3, .5), x, 1.82, z, .06, .52);
      for (let i = 0; i < 8; i++) {
        const a = i / 8 * Math.PI * 2;
        const leaf = part(shared.geo.plane, mat(i % 2 ? 0x3e5e42 : 0x527354, .04, .85), g,
          x + Math.cos(a) * .38, 2.05 + (i % 3) * .1, z + Math.sin(a) * .38, .62, .34, 1);
        leaf.rotation.set(a * .6, a, -.45);
        leaf.castShadow = false;
      }
      v21bBox(g, mat(0xc9b06a, .55, .45), x, .55, z + .59, .55, .24, .035);
    }
  }

  function v21bHotelPoolPlanter(g, x, z) {
    v21bCol(x, z, 1.25, 1.25, 1.16);
    v21bBox(g, mat(0x6f6b62, .2, .68), x, .32, z, 1.25, .64, 1.25);
    v21bBox(g, mat(0x8a8678, .22, .6), x, .72, z, 1.38, .1, 1.38);
    v21bBox(g, mat(0x2e2c25, .05, .95), x, .78, z, 1.04, .06, 1.04);
    if (!LOW) {
      for (let i = 0; i < 5; i++) {
        const a = i / 5 * Math.PI * 2;
        const leaf = part(shared.geo.plane, mat(i % 2 ? 0x3f6046 : 0x57795a, .04, .86), g,
          x + Math.cos(a) * .28, 1.44 + (i % 2) * .15, z + Math.sin(a) * .28, .62, .86, 1);
        leaf.rotation.set(a, a * .5, -.38);
        leaf.castShadow = false;
      }
      v21bCyl(g, mat(0x5d4b33, .25, .65), x, .98, z, .06, .5);
      v21bGlow(g, 0x35e0ff, .95, x, .66, z + .64, .36, .04, .04);
    }
  }

  function v21bHotelCeiling(g) {
    if (LOW) return;
    const steel = mat(0x3b3631, .55, .46);
    const brass = mat(0xb69a5a, .65, .35);
    // 中庭横向钢桁架（不写碰撞，纯视觉）
    for (const z of [-15.2, -11.4, -7.6, -3.8, 0, 3.8, 7.6, 11.4, 15.2]) {
      v21bBox(g, steel, 0, 4.58, z, 27.6, .14, .18);
      v21bBox(g, mat(0x2b2723, .45, .55), 0, 4.38, z, 25.6, .07, .28);
      for (const sx of [-1, 0, 1]) v21bBox(g, brass, sx * 8, 4.67, z, .12, .05, .32);
    }
    // 纵向主梁
    for (const x of [-12.4, 12.4]) {
      v21bBox(g, steel, x, 4.74, 0, .18, .2, 33.6);
      for (let z = -15; z <= 15; z += 4) v21bBox(g, mat(0x2b2723, .45, .55), x, 4.56, z, .36, .12, .24);
    }
    // 中庭上层的暖色灯槽（挂在天花梁下）
    for (const z of [-9.5, 9.5]) {
      v21bGlow(g, 0xffc66d, 1.05, 0, 4.3, z, 15.2, .06, .12);
      v21bBox(g, mat(0x2a2520, .45, .55), 0, 4.37, z, 15.6, .06, .26);
    }
    // 墙面腰线（中庭四边）：增加层次感
    for (const s of [-1, 1]) {
      v21bBox(g, mat(0x77654c, .35, .5), 0, 3.25, s * 17.74, 35.6, .11, .08);
      v21bBox(g, mat(0x2c2620, .35, .55), s * 13.73, 3.3, 0, .08, .14, 33.2);
    }
    // 东厅 / 西吧台 / 走廊 壁灯
    const sc = [[-17.8, 2.5, -17.8, 0], [17.8, 2.5, -17.8, 0], [-24.68, 2.5, 6, 1], [-24.68, 2.5, -6, 1], [24.68, 2.5, 16, 1], [24.68, 2.5, -12, 1], [-13.7, 2.5, 26, 1], [13.7, 2.5, 26, 1]];
    for (const [x, y, z, side] of sc) {
      v21bBox(g, mat(0x2a2622, .4, .55), x, y, z, side ? .18 : .32, .34, side ? .32 : .18);
      v21bGlow(g, 0xffc66d, 1.1, x + (side ? (x < 0 ? .1 : -.1) : 0), y, z + (side ? 0 : (z < 0 ? .1 : -.1)), side ? .06 : .22, .2, side ? .22 : .06);
    }
  }

  function v21bHotelPendants(g) {
    if (LOW) return;
    const pts = [[-21.4, 3.75, 3.8], [-17.4, 3.75, 3.8], [20.5, 3.75, 10.8], [23.2, 3.75, 10.8], [-5.2, 3.75, -22.8], [5.2, 3.75, -22.8], [0, 3.65, 22.4]];
    const brass = mat(0xb69a5a, .65, .35);
    for (const [x, y, z] of pts) {
      v21bCyl(g, mat(0x2a2520, .45, .5), x, (y + 5.0) / 2, z, .028, 5.0 - y);
      v21bCyl(g, mat(0x2a2520, .45, .5), x, y + .04, z, .22, .2, 'y');
      v21bGlow(g, 0xffd28a, 1.15, x, y - .16, z, .17, .18, .17);
      v21bGlow(g, 0xffc66d, 1.0, x, y + .15, z, .2, .03, .2);
    }
  }

  function v21bHotelFloorDetails(g) {
    if (LOW) return;
    // 地毯长条（避开池水与中庭主地毯）：前台通道 / 酒吧入口 / 东厅走廊
    const red = mat(0x572b2d, .05, .95, 0, 0, 'fabric');
    const red2 = mat(0x3f4144, .05, .95, 0, 0, 'fabric');
    const gold = mat(0xb69a5a, .55, .42);
    const runners = [[0, .024, -28.2, 2.6, 10.5, red], [-22.2, .024, 3.2, 2.1, 10.4, red2], [30.2, .024, -11.4, 2.2, 10.2, red], [20.2, .024, 12.6, 1.3, 4.8, red2]];
    for (const [x, y, z, w, d, m] of runners) {
      v21bFlat(g, m, x, y, z, w, d);
      v21bFlat(g, gold, x - w / 2 + .07, y + .004, z, .07, d);
      v21bFlat(g, gold, x + w / 2 - .07, y + .004, z, .07, d);
      v21bFlat(g, gold, x, y + .004, z - d / 2 + .07, w, .07);
      v21bFlat(g, gold, x, y + .004, z + d / 2 - .07, w, .07);
    }
    // 中庭主地毯的金线边（现有 addRug 16x14，仅加细边，不改原贴地）
    for (const s of [-1, 1]) {
      v21bFlat(g, gold, 0, .023, s * 6.6, 15.1, .09);
      v21bFlat(g, gold, s * 7.6, .023, 0, .09, 13.1);
    }
    // 柱子底部铜环
    for (const [cx, cz] of [[-8, -8], [8, -8], [-8, 8], [8, 8]]) {
      const q = part(shared.geo.torus, gold, g, cx, .84, cz, .73, .73, .73);
      q.rotation.x = Math.PI / 2;
      q.castShadow = false;
    }
    // 东侧玻璃隔断金属压条（贴墙，低矮装饰线）
    for (let i = -2; i <= 2; i++) v21bBox(g, gold, i * 2.4, 1.12, 35.93, .06, .09, .06);
  }

  function v21bBuildHotelExtras() {
    const g = v21bNewGroup();
    // 有碰撞的实体（全部避开 zones / spawns / pickups）
    v21bHotelLuggage(g, -12.1, -15.7);
    v21bHotelLuggage(g, 12.1, -15.7);
    v21bHotelBooth(g, -22.4, 12.4);
    v21bHotelHighTop(g, -17.6, 12.3);
    v21bHotelBackbar(g, -35.35, 0);
    v21bHotelCabinet(g, 35.3, 16.0);
    v21bHotelDisplayIsland(g, 30.1, -3.9);
    // v2.1 rev2：原放在 (22.55,12.45) 会与台球桌/东墙一起封死东厅北侧口袋，
    // 导致 (20,10) 拾取点导航不可达；下移到 z=15.7 的东侧走廊，保留掩体且不切断绕行。
    v21bHotelSofa(g, 22.55, 15.7);
    v21bHotelPlinth(g, -11.5, 6.6);
    v21bHotelPoolPlanter(g, -10.8, 20.2);
    v21bHotelPoolPlanter(g, 10.8, 20.2);
    // 纯装饰（全部 !LOW；不增加碰撞）
    v21bHotelCeiling(g);
    v21bHotelPendants(g);
    v21bHotelFloorDetails(g);
    if (QUALITY >= 2) {
      // 酒店原已有 7 盏点光；这里仅加两盏低位暖光，控制着色成本
      for (const [x, y, z] of [[-21.0, 2.5, 11.8], [21.8, 2.5, 11.6]]) {
        const l = new THREE.PointLight(0xffc66d, 13, 11, 1.8);
        l.position.set(x, y, z);
        g.add(l);
      }
    }
    mapStats.props += 45;
    v21bSeal(g);
  }

'''


def _replace_once(src, old, new, label):
    n = src.count(old)
    if n != 1:
        raise RuntimeError("[%s] anchor count = %d (expected 1); 源文件可能已被其它 bot 修改" % (label, n))
    return src.replace(old, new, 1)


def patch_text(src):
    """Pure text transform. Returns (new_text, changed_bool)."""
    if MARKER in src:
        return src, False

    # 1) 在 makeZoneLabel 前插入辅助构建函数块
    anchor_fn = "\n  function makeZoneLabel(text) {"
    ins = "\n" + JS_BLOCK.rstrip("\n") + "\n"
    src = _replace_once(src, anchor_fn, "\n" + ins + "  function makeZoneLabel(text) {", "insert helpers")

    # 2) hotel 分支：buildHotel() 之后调用
    old_h = "      buildHotel();\n      [\n"
    new_h = "      buildHotel();\n      /* @V21-MAP-B hotel extras */ v21bBuildHotelExtras();\n      [\n"
    src = _replace_once(src, old_h, new_h, "hotel call")

    # 3) nuketown 分支：在它自己的 mergeStaticParts 之前调用
    old_n = (
        "      mergeStaticParts(mapGroup, c => !(((c.material.emissiveIntensity || 0) >= .8) || c.material.type === 'MeshBasicMaterial'));\n"
        "      navigation = new Navigation(obstacles, S, 2.5);\n"
        "      return;\n"
    )
    new_n = (
        "      /* @V21-MAP-B nuketown extras */ v21bBuildNuketownExtras();\n"
        + old_n
    )
    src = _replace_once(src, old_n, new_n, "nuketown call")

    # 4) snow 分支（通用路径的 else）：在最终 mergeStaticParts 之前调用（仅 snow）
    old_s = (
        "      mapGroup.add(sign);\n"
        "    });\n"
        "    mergeStaticParts(mapGroup, c => !(((c.material.emissiveIntensity || 0) >= .8) || c.material.type === 'MeshBasicMaterial'));\n"
    )
    new_s = (
        "      mapGroup.add(sign);\n"
        "    });\n"
        "    if (id === 'snow') { /* @V21-MAP-B snow extras */ v21bBuildSnowExtras(); }\n"
        "    mergeStaticParts(mapGroup, c => !(((c.material.emissiveIntensity || 0) >= .8) || c.material.type === 'MeshBasicMaterial'));\n"
    )
    src = _replace_once(src, old_s, new_s, "snow call")
    return src, True


def refresh_applied(src):
    """已应用旧版 @V21-MAP-B 块时，用 --refresh 原地升级本脚本的 JS 块（不动其它 bot 内容）。"""
    start_marker = "  /* ============================================================\n   * @V21-MAP-B  v2.1"
    end_marker = "\n  function makeZoneLabel(text) {"
    if src.count(start_marker) != 1 or src.count(end_marker) != 1:
        raise RuntimeError("找不到唯一的 @V21-MAP-B 块边界，无法 refresh")
    a = src.index(start_marker)
    b = src.index(end_marker, a)
    old_block = src[a:b]
    new_block = JS_BLOCK.rstrip("\n")
    if old_block.strip() == new_block.strip():
        return src, False
    return src[:a] + new_block + src[b:], True


def _write_with_backup(src, new_src, tag):
    os.makedirs(BACKUP_DIR, exist_ok=True)
    ts = time.strftime("%Y%m%d-%H%M%S")
    stem = ("pre-v21mapb-%s-%s" % (tag, ts)) if tag else ("pre-v21mapb-%s" % ts)
    dst = os.path.join(BACKUP_DIR, stem + ".html")
    k = 1
    while os.path.exists(dst):
        dst = os.path.join(BACKUP_DIR, stem + ("-%d.html" % k))
        k += 1
    shutil.copy2(INDEX, dst)
    with open(INDEX, "r", encoding="utf-8", newline="") as f:
        now = f.read()
    if now != src:
        raise RuntimeError("index.html 在扫描后被其它进程修改，请重新运行本脚本")
    with open(INDEX, "w", encoding="utf-8", newline="") as f:
        f.write(new_src)
    print("     backup:", dst)
    print("     size: %d -> %d chars (+%d)" % (len(src), len(new_src), len(new_src) - len(src)))


def main():
    with open(INDEX, "r", encoding="utf-8", newline="") as f:
        src = f.read()
    refresh = "--refresh" in sys.argv[1:]
    if refresh:
        if MARKER not in src:
            raise RuntimeError("未检测到 @V21-MAP-B，不能 --refresh（请直接运行应用）")
        new_src, changed = refresh_applied(src)
        if not changed:
            print("[skip] @V21-MAP-B 已是最新版，无需 refresh")
            return 0
        _write_with_backup(src, new_src, "refresh")
        print("[ok] 已刷新 @V21-MAP-B 块（rev4：酒店沙发不封路 + snow 检查站门架自建、无悬空横梁）")
        return 0
    if MARKER in src:
        print("[skip] marker @V21-MAP-B 已存在，未改动：", INDEX)
        return 0
    new_src, changed = patch_text(src)
    if not changed:
        print("[skip] marker @V21-MAP-B 已存在")
        return 0
    _write_with_backup(src, new_src, "")
    print("[ok] 已应用 @V21-MAP-B：", INDEX)
    return 0


if __name__ == "__main__":
    sys.exit(main())
