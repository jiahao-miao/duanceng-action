#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""《断层行动》v2.1 —— harbor（灰港物流区）与 desert（赤沙中继站）地图升级。

仅做字符串替换，不改其它地图：
  harbor：两座新仓、4 组双层集装箱（其中 2 组带顶层观察哨）、跨巷架空管线、
          第二台龙门吊、高低掩体节奏（矮墙 / 沙袋 / 叠箱）、补路灯与路障。
  desert：6 处残墙废墟、2 座新哨塔、沙袋掩体、土坯围墙、补给箱 / 油桶、
          2 座阶梯补给高台、4 个遮阳棚、入口路障。
所有新实体都在 `if (!LOW)` 内构建，低画质完全走原路径、零改动。
碰撞（obstacles）与导航（Navigation 由 buildMap 末尾统一重建）保持一致；
架空物件只进 rayObstacles（挡子弹，不进导航），不会堵 AI 寻路。

运行：
    python _dev/patch_v21_map_a.py            # 写入（幂等，自动备份）
    python _dev/patch_v21_map_a.py --check    # 只检查不写
"""
import datetime
import os
import shutil
import sys

ROOT = r"D:\onedrive\Desktop\DuanCengAction"
HTML = os.path.join(ROOT, "app", "src", "main", "assets", "index.html")
BACKUP_DIR = os.path.join(ROOT, "_dev", "backup")
MARKER = "@V21-MAP-A"

# ---------------------------------------------------------------------------
# 定位：harbor / desert 分支的开头（带各自第一句 addBuilding，全文唯一）
# ---------------------------------------------------------------------------
HARBOR_HEAD = "    if (id === 'harbor') {\n"
HARBOR_FIRST = "      addBuilding(-27, -47, 18, 13, 7, 0x596863);\n"
HARBOR_ANCHOR = HARBOR_HEAD + HARBOR_FIRST

DESERT_HEAD = "    } else if (id === 'desert') {\n"
DESERT_FIRST = "      addBuilding(-28, -46, 18, 12, 5, 0xa58c65, 0x66573f);\n"
DESERT_ANCHOR = DESERT_HEAD + DESERT_FIRST


HARBOR_BLOCK = r"""
      /* @V21-MAP-A harbor —— 灰港物流区 v2.1：三路纵深 + 立体堆场 */
      if (!LOW) {
        // 低掩体沙袋墙：rows=1 可蹲可跃射，rows=2 为稳固掩体；真实写入 obstacles
        const h21Sandbag = (x, z, len, vertical = false, rows = 2) => {
          obstacles.push({
            x,
            z,
            w: vertical ? 1.05 : len,
            d: vertical ? len : 1.05,
            h: rows > 1 ? 1.05 : .58,
            y: 0
          });
          const n = Math.max(1, Math.round(len / 1.02));
          for (let r = 0; r < rows; r++) {
            const cnt = r === 0 ? n : Math.max(1, n - 1);
            for (let i = 0; i < cnt; i++) {
              const off = (i - (cnt - 1) / 2) * (len / n);
              const bag = part(shared.geo.lowSphere, mat((i + r) % 2 ? 0x8a8068 : 0x766e58, .04, .96), mapGroup,
                x + (vertical ? 0 : off), .25 + r * .43, z + (vertical ? off : 0),
                vertical ? .49 : .59, .28, vertical ? .59 : .49);
              bag.rotation.y = ((i * 3 + r * 2) % 5 - 2) * .09;
            }
          }
          mapStats.props += rows;
        };

        // 不同高度叠箱：底层可蹲，叠层后成为中/高掩体（y/h 精确给到每一层，射线与碰撞一致）
        const h21CrateStack = (x, z, s, levels, color) => {
          for (let l = 0; l < levels; l++) {
            const sz = s - l * .28;
            addObstacle(x, z, sz, sz, sz, l ? 0x5d6854 : color, 'metal', l * s);
            for (let i = -1; i <= 1; i += 2)
              part(shared.geo.box, mat(0x242b25, .6, .45), mapGroup, x + i * sz * .32, l * s + sz / 2, z + sz / 2 + .012, sz * .07, sz * .93, .025).castShadow = false;
            part(shared.geo.box, mat(0xcbd58a, .3, .5, 0xd6ff64, .35), mapGroup, x, l * s + sz * .62, z + sz / 2 + .018, sz * .24, sz * .1, .03).castShadow = false;
          }
          mapStats.props += levels * 2;
        };

        // 现浇矮墙：h≈1.05，蹲下完全遮蔽；顶面警示条
        const h21LowWall = (x, z, w, d, h, color = 0x7c8983) => {
          addObstacle(x, z, w, d, h, color, 'wall');
          const alongX = w >= d;
          for (let i = -1; i <= 1; i += 2)
            part(shared.geo.box, mat(0xd8b24a, .25, .7), mapGroup,
              x + (alongX ? i * w * .24 : 0), h + .012, z + (alongX ? 0 : i * d * .24),
              alongX ? w * .22 : .16, .045, alongX ? .16 : d * .22).castShadow = false;
          part(shared.geo.box, mat(0x3d4844, .3, .8), mapGroup, x, .09, z, w + .12, .18, d + .12).castShadow = false;
          mapStats.props += 2;
        };

        // 双层集装箱 + 顶层观察哨：下层 addContainer，上层只登记 rayObstacles（不改变导航格）
        const h21ContainerTower = (x, z, rot, bottom, top, nest = false) => {
          addContainer(x, z, rot, bottom);
          const w = rot ? 12 : 5, d = rot ? 5 : 12;
          part(shared.geo.box, mat(top, .55, .46, 0, 0, 'metal'), mapGroup, x, 4.95, z, w, 3.3, d);
          for (let i = -2; i <= 2; i++) {
            for (const s of [-1, 1])
              part(shared.geo.box, mat(0x26332f, .5, .55), mapGroup,
                x + (rot ? i * 2.1 : s * 2.54), 4.95, z + (rot ? s * 2.54 : i * 2.1),
                rot ? .07 : .035, 3.05, rot ? .035 : .07).castShadow = false;
          }
          part(shared.geo.box, neon(0x35e0ff, 1.3), mapGroup, x, 6.62, z, w + .06, .07, d + .06).castShadow = false;
          for (const s of [-1, 1]) {
            const vx = x + (rot ? s * 3.2 : 0), vz = z + (rot ? 0 : s * 4.0);
            part(shared.geo.box, mat(0x394744, .5, .55), mapGroup, vx, 6.76, vz, .7, .3, .7).castShadow = false;
            part(shared.geo.box, mat(0x2b3633, .5, .55), mapGroup, vx, 6.93, vz, .84, .06, .84).castShadow = false;
          }
          part(shared.geo.lowSphere, neon(0xff9c4a, 2.2), mapGroup, x + (rot ? 5.2 : 0), 6.84, z + (rot ? 0 : 5.2), .14, .14, .14).castShadow = false;
          rayObstacles.push({
            x,
            z,
            w,
            d,
            h: 3.3,
            y: 3.3
          });
          if (nest) {
            // 顶层制高观察哨：护栏 + 探照灯 + 天线（仍只占同一块地面投影）
            for (const sx of [-1, 1])
              for (const sz of [-1, 1])
                part(shared.geo.box, mat(0x36413e, .55, .5), mapGroup, x + (rot ? sx * 4.6 : sx * 1.7), 7.08, z + (rot ? sz * 1.7 : sz * 4.6), .12, .95, .12).castShadow = false;
            part(shared.geo.box, mat(0x3a4644, .5, .55), mapGroup, x, 7.26, z, rot ? 3.2 : 2.4, 1.22, rot ? 2.4 : 3.2);
            part(shared.geo.box, neon(0xffc46a, 1.9), mapGroup, x, 7.9, z, rot ? 3.4 : 2.6, .08, rot ? 2.6 : 3.4).castShadow = false;
            part(shared.geo.cylinder, mat(0x394744, .55, .45, 0, 0, 'metal'), mapGroup, x - (rot ? 1.0 : 0), 9.45, z - (rot ? 0 : 1.0), .045, 3.0, .045).castShadow = false;
            part(shared.geo.lowSphere, neon(0xff655f, 2.6), mapGroup, x - (rot ? 1.0 : 0), 11.05, z - (rot ? 0 : 1.0), .12, .12, .12).castShadow = false;
            rayObstacles.push({
              x,
              z,
              w: rot ? 3.2 : 2.4,
              d: rot ? 2.4 : 3.2,
              h: 1.3,
              y: 6.6
            });
          }
          mapStats.props += 10;
        };

        // 跨巷架空管线：y>1.8，不写入 obstacles（不挡人、不堵 AI 导航），只挡弹道
        const h21PipeAlley = (x, z, w) => {
          rayObstacles.push({
            x,
            z,
            w,
            d: 1.2,
            h: 1.5,
            y: 3.05
          });
          for (let i = 0; i < 3; i++) {
            const pipe = part(shared.geo.cylinder, mat(i === 1 ? 0x8a6a4a : 0x516a72, .55, .45, 0, 0, 'metal'), mapGroup, x, 3.42 + i * .44, z + (i - 1) * .32, .17, w, .17);
            pipe.rotation.z = Math.PI / 2;
            for (const s of [-1, 1]) {
              part(shared.geo.box, mat(0x2f3b38, .5, .55), mapGroup, x + s * w * .28, 3.42 + i * .44, z + (i - 1) * .32, .16, .58, .42).castShadow = false;
              part(shared.geo.box, mat(0x2f3b38, .5, .55), mapGroup, x + s * w * .36, 3.42 + i * .44, z + (i - 1) * .32, .1, .44, .44).castShadow = false;
            }
          }
          part(shared.geo.lowSphere, neon(0xff9c4a, 2.4), mapGroup, x, 3.16, z, .16, .16, .16).castShadow = false;
          part(shared.geo.box, mat(0x3a4644, .5, .55), mapGroup, x + w * .05, 2.96, z, .9, .16, .5).castShadow = false;
          mapStats.props += 6;
        };

        // ① 两翼新增港务仓（西南）与货代仓（东北），180° 旋转对称，补齐远端侧翼空档
        addBuilding(-65, 22, 10, 10, 4.6, 0x566763, 0x394743);
        addBuilding(65, -22, 10, 10, 4.6, 0x566763, 0x394743);

        // ② 立体堆场：远端双层集装箱 + 观察哨；两翼中段双层箱做长线掩体
        h21ContainerTower(-64, 52, 1, 0x5c737a, 0x8c5d48, true);
        h21ContainerTower(64, -52, 1, 0x7f744d, 0x536d7c, true);
        h21ContainerTower(-67, -6, 0, 0x6b7e55, 0x805346);
        h21ContainerTower(67, 6, 0, 0x536d7c, 0x657a70);

        // ③ 中路两翼的小品：矮墙、沙袋、叠箱，形成 蹲 / 站 / 绕 的节奏
        h21LowWall(-35.5, 12.5, 3.8, .6, 1.05);
        h21LowWall(35.5, -12.5, 3.8, .6, 1.05);
        h21LowWall(-59, 36, 4.2, .6, 1.05);
        h21LowWall(59, -36, 4.2, .6, 1.05);
        h21LowWall(-65, 14.2, 4.2, .6, 1.05);
        h21LowWall(65, -14.2, 4.2, .6, 1.05);
        h21Sandbag(-5.8, -55, 4.2, false, 2);
        h21Sandbag(5.8, 55, 4.2, false, 2);
        h21Sandbag(-60, -34, 4.6, true, 2);
        h21Sandbag(60, 34, 4.6, true, 2);
        h21Sandbag(-27, 9.5, 4.4, false, 2);
        h21Sandbag(27, -9.5, 4.4, false, 2);
        h21Sandbag(-56, 21, 3.6, false, 1);
        h21Sandbag(56, -21, 3.6, false, 1);
        h21CrateStack(-24, -18.5, 2.0, 2, 0x6b735c);
        h21CrateStack(24, 18.5, 2.0, 2, 0x6b735c);
        addCrate(-63, 42, 1.8, 0x6f775e);
        addCrate(63, -42, 1.8, 0x6f775e);
        addCrate(-68.5, 30, 1.7, 0x6f775e);
        addCrate(68.5, -30, 1.7, 0x6f775e);

        // ④ 跨巷架空管线（西仓↔中枢 / 中枢↔东仓），增强近巷的垂直层次
        h21PipeAlley(-16.75, -4, 8.6);
        h21PipeAlley(16.75, 4, 8.6);

        // ⑤ 东北角新增第二台龙门吊，与西北吊机呼应
        addCrane(30, -57, 13);

        // ⑥ 补充路灯 / 路障 / 油桶（纯装饰件沿用原 helper）
        addStreetLight(-56, 17.2, 0xffc46a);
        addStreetLight(56, -17.2, 0xffc46a);
        addStreetLight(-20, -26, 0x35e0ff);
        addStreetLight(20, 26, 0x35e0ff);
        addRoadBarrier(-33, 39, 0);
        addRoadBarrier(33, -39, 0);
        for (const [dx, dz, dc] of [
            [-57.2, 23.2, 0x6b5c38], [-57.2, 24.4, 0x4a6a5a],
            [57.2, -23.2, 0x6b5c38], [57.2, -24.4, 0x4a6a5a],
            [-21.4, -20.4, 0x6b5c38], [21.4, 20.4, 0x4a6a5a]
          ]) addOilDrum(dx, dz, dc);
      }

"""


DESERT_BLOCK = r"""
      /* @V21-MAP-A desert —— 赤沙中继站 v2.1：三路工事 + 废墟哨塔 */
      if (!LOW) {
        const d21Sandbag = (x, z, len, vertical = false, rows = 2) => {
          obstacles.push({
            x,
            z,
            w: vertical ? 1.05 : len,
            d: vertical ? len : 1.05,
            h: rows > 1 ? 1.05 : .58,
            y: 0
          });
          const n = Math.max(1, Math.round(len / 1.02));
          for (let r = 0; r < rows; r++) {
            const cnt = r === 0 ? n : Math.max(1, n - 1);
            for (let i = 0; i < cnt; i++) {
              const off = (i - (cnt - 1) / 2) * (len / n);
              const bag = part(shared.geo.lowSphere, mat((i + r) % 2 ? 0x9b8c6a : 0x857658, .03, .97), mapGroup,
                x + (vertical ? 0 : off), .25 + r * .43, z + (vertical ? off : 0),
                vertical ? .49 : .59, .28, vertical ? .59 : .49);
              bag.rotation.y = ((i * 3 + r * 2) % 5 - 2) * .09;
            }
          }
          mapStats.props += rows;
        };

        // 土坯矮墙 / 女儿墙：真实碰撞；顶部垛口 + 底部风化裙边
        const d21Adobe = (x, z, w, d, h, color = 0x9d845e) => {
          addObstacle(x, z, w, d, h, color, 'wall');
          const alongX = w >= d;
          const span = alongX ? w : d;
          const n = Math.max(1, Math.floor(span / 2.2));
          for (let i = 0; i < n; i++) {
            const off = (i - (n - 1) / 2) * (span / n);
            part(shared.geo.box, mat(i % 2 ? 0x8d7755 : color, .03, .96), mapGroup,
              x + (alongX ? off : 0), h + .15, z + (alongX ? 0 : off),
              alongX ? Math.min(1.3, (w / n) * .62) : w + .14, .3, alongX ? d + .14 : Math.min(1.3, (d / n) * .62));
          }
          part(shared.geo.box, mat(0x6f5d43, .05, .95), mapGroup, x, .12, z, w + .16, .24, d + .16).castShadow = false;
          mapStats.props += 2;
        };

        // 废墟：三面残墙围合 + 窗洞 + 断口钢筋 + 瓦砾，前侧留 4m 以上入口
        const d21Ruin = (x, z, w, d, h, color = 0xa58c65) => {
          const t = .8, backZ = z - d / 2 + t / 2;
          d21Adobe(x, backZ, w, t, h, color);                                      // 后山墙（最高）
          d21Adobe(x - w / 2 + t / 2, z - d * .14, t, d * .72, h * .82, 0x9b835e);  // 左墙 70%
          d21Adobe(x + w / 2 - t / 2, z - d * .24, t, d * .52, h * .58, 0x97805c);  // 右墙半截
          d21Adobe(x - w / 2 + t / 2 + 1.5, z + d / 2 - t / 2, 2.8, t, h * .36, 0x937b57); // 前檐残段
          // 窗洞（贴脸暗框，不改变碰撞：后墙仍整面挡人）
          part(shared.geo.box, mat(0x4b3d2e, .15, .95), mapGroup, x + w * .12, h * .66, backZ + t / 2 + .018, 1.7, 1.15, .05).castShadow = false;
          part(shared.geo.box, mat(0x6b583e, .2, .85), mapGroup, x + w * .12, h * .66 + .64, backZ + t / 2 + .035, 2.06, .13, .12).castShadow = false;
          part(shared.geo.box, mat(0x6b583e, .2, .85), mapGroup, x + w * .12, h * .66 - .64, backZ + t / 2 + .035, 2.06, .13, .12).castShadow = false;
          for (const s of [-1, 1])
            part(shared.geo.box, mat(0x6b583e, .2, .85), mapGroup, x + w * .12 + s * .95, h * .66, backZ + t / 2 + .035, .13, 1.3, .12).castShadow = false;
          // 断口暴露的钢筋
          for (let i = 0; i < 4; i++) {
            const bar = part(shared.geo.cylinder, mat(0x3a3028, .6, .5), mapGroup,
              x + w / 2 - t / 2 + (i - 1.5) * .16, h * .58 + .3, z + d * .02 - .16 + i * .03, .035, .9 + i * .12, .035);
            bar.rotation.z = (i - 1.5) * .18;
            bar.castShadow = false;
          }
          // 瓦砾堆（视觉件，无碰撞）
          for (let i = 0; i < 9; i++) {
            const a = i * 2.4, rr = 1.0 + (i % 3) * .45;
            const s = .26 + (i % 4) * .13;
            const rub = part(shared.geo.dodeca, mat(i % 2 ? color : 0x88704f, .04, .95), mapGroup,
              x + Math.cos(a) * rr * .7, s * .5, z + Math.sin(a) * rr * .55 + d * .05, s, s * .62, s * .84);
            rub.rotation.set(i * .7, i * 1.3, i * .4);
            rub.castShadow = false;
          }
          mapStats.buildings++;
        };

        // 叠箱（土黄系）：底层蹲，叠层站；每一层单独登记 obstacle(y,h)
        const d21CrateStack = (x, z, s, levels, color) => {
          for (let l = 0; l < levels; l++) {
            const sz = s - l * .26;
            addObstacle(x, z, sz, sz, sz, l ? 0x62553f : color, 'metal', l * s);
            for (let i = -1; i <= 1; i += 2)
              part(shared.geo.box, mat(0x2b251c, .55, .5), mapGroup, x + i * sz * .32, l * s + sz / 2, z + sz / 2 + .012, sz * .07, sz * .93, .025).castShadow = false;
            part(shared.geo.box, mat(0xc7a15c, .3, .5), mapGroup, x, l * s + sz * .62, z + sz / 2 + .018, sz * .24, sz * .1, .03).castShadow = false;
          }
          mapStats.props += levels * 2;
        };

        // 立式油桶（有碰撞的硬掩体小件）
        const d21Barrel = (x, z, color = 0x6b5c38) => {
          obstacles.push({
            x,
            z,
            w: .84,
            d: .84,
            h: 1.02,
            y: 0
          });
          part(shared.geo.cylinder, mat(color, .55, .45, 0, 0, 'metal'), mapGroup, x, .51, z, .4, 1.02, .4);
          for (const yy of [.2, .82]) part(shared.geo.cylinder, mat(0x2e332d, .5, .55), mapGroup, x, yy, z, .425, .06, .425).castShadow = false;
          part(shared.geo.cylinder, mat(0x3a4038, .45, .55), mapGroup, x, 1.035, z, .34, .035, .34).castShadow = false;
          mapStats.props++;
        };

        // 阶梯式补给高台：三级土台 + 外挑台阶（dir=+1 朝 +z，-1 朝 -z）；顶层为信号中继设备
        const d21Terrace = (x, z, w, d, h = 3.4, dir = 1) => {
          const color = 0x9c835e;
          const tiers = [
            [w, d, 0, h * .42],
            [w * .72, d * .68, h * .42, h * .34],
            [w * .44, d * .4, h * .76, h * .24]
          ];
          for (const [tw, td, ty, th] of tiers) {
            addObstacle(x, z, tw, td, th, color, 'wall', ty);
            part(shared.geo.box, mat(0x6f5d43, .05, .95), mapGroup, x, ty + th + .02, z, tw + .14, .08, td + .14).castShadow = false;
          }
          // 三级台阶（朝 dir 方向下到地面）
          for (let i = 0; i < 3; i++) {
            const sz = z + dir * (d / 2 + (2 - i) * .55 + .275);
            addObstacle(x, sz, 3.0, .55, .36, 0x8d7553, 'wall', i * .36);
            part(shared.geo.box, mat(0x6f5d43, .05, .95), mapGroup, x, i * .36 + .37, sz, 3.06, .05, .6).castShadow = false;
          }
          // 顶层：信号中继机柜 + 天线 + 角柱
          const top = h;
          part(shared.geo.box, mat(0x51483a, .5, .55), mapGroup, x - w * .08, top + .36, z, .92, .72, .62);
          part(shared.geo.box, neon(0xffc46a, 1.7), mapGroup, x - w * .08, top + .38, z + .33, .6, .1, .05).castShadow = false;
          const mast = part(shared.geo.cylinder, mat(0x4b4438, .55, .5), mapGroup, x + w * .12, top + 1.35, z - .2, .06, 2.7, .06);
          mast.castShadow = false;
          part(shared.geo.lowSphere, neon(0xff655f, 2.6), mapGroup, x + w * .12, top + 2.74, z - .2, .12, .12, .12).castShadow = false;
          for (const yy of [top + 1.2, top + 1.9])
            part(shared.geo.box, mat(0x4b4438, .5, .55), mapGroup, x + w * .12, yy, z - .2, .62 - (yy - top) * .12, .05, .05).castShadow = false;
          for (const sx of [-1, 1])
            for (const sz of [-1, 1])
              part(shared.geo.box, mat(0x81704f, .2, .7), mapGroup, x + sx * w * .18, top + .2, z + sz * d * .16, .14, .4, .14).castShadow = false;
          mapStats.buildings++;
        };

        // 帆布遮棚：3m 高的棚布 + 4 根细杆；棚布不进 obstacles / rayObstacles，不挡人也不堵导航
        const d21Tarp = (x, z, w, d, flat = 0x8a7a4e) => {
          for (const sx of [-1, 1])
            for (const sz of [-1, 1])
              part(shared.geo.cylinder, mat(0x3a3226, .35, .6), mapGroup, x + sx * (w / 2 - .2), 1.53, z + sz * (d / 2 - .2), .055, 3.06, .055).castShadow = false;
          const cloth = part(shared.geo.box, mat(flat, .02, .95), mapGroup, x, 3.12, z, w, .07, d);
          cloth.rotation.x = .04;
          for (const s of [-1, 1])
            part(shared.geo.box, mat(0x5f543c, .02, .95), mapGroup, x + s * w * .22, 3.17, z, w * .1, .035, d + .02).castShadow = false;
          mapStats.props += 3;
        };

        // ① 废墟群：两翼远端 + 两翼中段 + 南北入口两厢（前侧开敞可穿行）
        d21Ruin(-71, 27, 8, 8, 3.4, 0xa58c65);
        d21Ruin(71, -27, 8, 8, 3.4, 0xa58c65);
        d21Ruin(-35, -15, 8, 6, 2.8, 0xa08661);
        d21Ruin(35, 15, 8, 6, 2.8, 0xa08661);
        d21Ruin(-32, 38, 9, 7, 3.0, 0x9a8260);
        d21Ruin(32, -38, 9, 7, 3.0, 0x9a8260);

        // ② 两翼新增哨塔（与既有四座角塔形成纵深）
        addTower(-72, 15, 8, 0x6f604b);
        addTower(72, -15, 8, 0x6f604b);

        // ③ 沙袋掩体：出生点前沿、两翼长线、据点侧翼（1 行可跃射 / 2 行稳守）
        d21Sandbag(-6.5, -60, 4.4, false, 2);
        d21Sandbag(6.5, 60, 4.4, false, 2);
        d21Sandbag(-28, -8, 4.6, false, 2);
        d21Sandbag(28, 8, 4.6, false, 2);
        d21Sandbag(-60, -22, 4.8, true, 2);
        d21Sandbag(60, 22, 4.8, true, 2);
        d21Sandbag(38, -12, 4.2, false, 2);
        d21Sandbag(-38, 12, 4.2, false, 2);
        d21Sandbag(-50, 10, 3.6, false, 1);
        d21Sandbag(50, -10, 3.6, false, 1);

        // ④ 土坯围墙：两翼远端围合（留缺口），中段短墙做腰线
        d21Adobe(-76, -3, 1.4, 12, 2.5);
        d21Adobe(76, 3, 1.4, 12, 2.5);
        d21Adobe(-76, 42, 1.4, 12, 2.5);
        d21Adobe(76, -42, 1.4, 12, 2.5);
        d21Adobe(-24, 28, 4.0, 1.0, 2.2);
        d21Adobe(24, -28, 4.0, 1.0, 2.2);
        d21Adobe(-68, 46, 6, 1.2, 2.4);
        d21Adobe(68, -46, 6, 1.2, 2.4);

        // ⑤ 补给点：叠箱 / 油桶 / 散箱（小掩体群）
        d21CrateStack(-60, 58, 2.0, 2, 0x76674e);
        d21CrateStack(60, -58, 2.0, 2, 0x76674e);
        d21CrateStack(-57, 12, 1.8, 2, 0x6f6249);
        d21CrateStack(57, -12, 1.8, 2, 0x6f6249);
        addCrate(-66, 34, 1.8, 0x76674e);
        addCrate(66, -34, 1.8, 0x76674e);
        addCrate(-68, 18.6, 1.6, 0x76674e);
        addCrate(68, -18.6, 1.6, 0x76674e);
        for (const [bx, bz, bc] of [
            [-57.3, 58.0, 0x6b5c38], [-56.4, 59.1, 0x4a6a5a],
            [57.3, -58.0, 0x6b5c38], [56.4, -59.1, 0x4a6a5a],
            [-48.5, 13.0, 0x7f6b47], [-48.5, 14.1, 0x5f6b54],
            [48.5, -13.0, 0x7f6b47], [48.5, -14.1, 0x5f6b54],
            [24.5, 33.5, 0x6b5c38], [-24.5, -33.5, 0x6b5c38]
          ]) d21Barrel(bx, bz, bc);

        // ⑥ 补给高台（两翼各一座，台阶朝中场）
        d21Terrace(18, 32, 8, 6, 3.4, -1);
        d21Terrace(-18, -32, 8, 6, 3.4, 1);

        // ⑦ 帆布遮棚（只在 !LOW 出现；棚布在 3m 高，不参与碰撞也不堵导航）
        d21Tarp(-28, -8, 5.2, 3.4, 0x8a7a4e);
        d21Tarp(28, 8, 5.2, 3.4, 0x8a7a4e);
        d21Tarp(38, -12, 5.0, 3.3, 0x7b6e49);
        d21Tarp(-38, 12, 5.0, 3.3, 0x7b6e49);

        // ⑧ 南 / 北入口路障（与既有路障错位，保持中线贯通）
        addRoadBarrier(-4.5, 42, 0);
        addRoadBarrier(4.5, -42, 0);
      }

"""


def apply_v21_mapa(doc: str):
    """对内存中的 index.html 文本应用补丁；返回 (新文本, 是否修改)。"""
    if MARKER in doc:
        return doc, False
    h_count = doc.count(HARBOR_ANCHOR)
    d_count = doc.count(DESERT_ANCHOR)
    if h_count != 1 or d_count != 1:
        raise SystemExit(
            "锚点定位失败：harbor=%d（应为1）, desert=%d（应为1）。"
            "可能已被其它改动改写，未修改文件。" % (h_count, d_count)
        )
    new_harbor = HARBOR_HEAD + HARBOR_BLOCK + HARBOR_FIRST
    new_desert = DESERT_HEAD + DESERT_BLOCK + DESERT_FIRST
    doc = doc.replace(HARBOR_ANCHOR, new_harbor, 1)
    doc = doc.replace(DESERT_ANCHOR, new_desert, 1)
    if doc.count(MARKER) != 2:
        raise SystemExit("补丁后 marker 数量异常：%d（应为2）" % doc.count(MARKER))
    return doc, True


def main() -> None:
    check_only = "--check" in sys.argv[1:]
    with open(HTML, "r", encoding="utf-8", newline="") as f:
        doc = f.read()

    if MARKER in doc:
        print("[跳过] 已包含 %s，说明 v2.1 地图 A 补丁已应用过。" % MARKER)
        return

    new_doc, changed = apply_v21_mapa(doc)
    if check_only:
        print("[检查] 锚点正常，可应用补丁（本次 --check 未写入文件）。")
        return
    if not changed:
        print("[跳过] 无需修改。")
        return

    os.makedirs(BACKUP_DIR, exist_ok=True)
    stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
    backup = os.path.join(BACKUP_DIR, "pre-v21mapa-%s.html" % stamp)
    shutil.copy2(HTML, backup)

    with open(HTML, "w", encoding="utf-8", newline="") as f:
        f.write(new_doc)

    print("[完成] v2.1 地图 A 补丁已写入：harbor + desert")
    print("  备份：%s" % backup)
    print("  文件：%s → %s 字符" % (os.path.getsize(HTML), len(new_doc)))


if __name__ == "__main__":
    main()
