#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""v2.0 集成 SMAA-lite（FXAA 质量增强版）+ 电影级渲染倍率优化。

SMAA 模块的 install() 会整段替换 compMat.fragmentShader，它自己的 shader
不含 tAO/tSSR 合成 —— 这里在 install 之后把 AO/SSR 的 GLSL 补回去。

同时把电影级（Q=4）的 pixelRatio 从 2.0 降到 1.5：SSAO+SSR 已经很贵，
1.5 倍率下同样能看清效果，帧率能救回来一点。
"""
import os
import shutil
import datetime

ROOT = r"D:\onedrive\Desktop\DuanCengAction"
JS = os.path.join(ROOT, "_dev", "expansion.js")
HTML = os.path.join(ROOT, "app", "src", "main", "assets", "index.html")
BAK = os.path.join(ROOT, "_dev", "backup")
MARK = "/* @V2-SMAA */"

OLD = """        if (__cine) console.log(LOG, '电影级后处理：SSAO + SSR 已挂载');
      } catch (e) { console.warn(LOG, 'v2 模块初始化失败', e); }"""

NEW = """        /* @V2-SMAA */
        if (__cine && window.__SMAA && window.__SMAA.install) {
          try {
            window.__SMAA.install(PP);
            // SMAA-lite 的 shader 不含 AO/SSR 合成 —— 补回去
            var __fs = PP.compMat.fragmentShader;
            if (__fs.indexOf('tAO') < 0) {
              __fs = __fs.replace('uniform float vignette;',
                'uniform float vignette;\\nuniform sampler2D tAO;\\nuniform float aoIntensity;\\nuniform sampler2D tSSR;\\nuniform float ssrEnabled;');
              __fs = __fs.replace(
                'if (bloomIntensity > 0.001) col += texture2D(tBloom, vUv).rgb * bloomIntensity;',
                'if (bloomIntensity > 0.001) col += texture2D(tBloom, vUv).rgb * bloomIntensity;\\n' +
                '  if (aoIntensity > 0.001) { float aoS = texture2D(tAO, vUv).r; col *= mix(1.0, aoS, aoIntensity); }\\n' +
                '  if (ssrEnabled > 0.001) col += texture2D(tSSR, vUv).rgb * ssrEnabled;');
              PP.compMat.fragmentShader = __fs;
              PP.compMat.needsUpdate = true;
            }
            console.log(LOG, '电影级抗锯齿：FXAA 质量增强版（形态学 AA，最多 16 采样）已启用');
          } catch (e) { console.warn(LOG, 'SMAA 安装失败（保持原 FXAA）', e); }
        }
        if (__cine) console.log(LOG, '电影级后处理：SSAO + SSR 已挂载');
      } catch (e) { console.warn(LOG, 'v2 模块初始化失败', e); }"""

# 电影级 pixelRatio 2.0 -> 1.5
OLD_PR = """    const __PR = QUALITY >= 3 ? Math.min(devicePixelRatio || 1, 2)"""
NEW_PR = """    const __PR = QUALITY >= 4 ? Math.min(devicePixelRatio || 1, 1.5)
    : QUALITY >= 3 ? Math.min(devicePixelRatio || 1, 2)"""


def main() -> None:
    with open(JS, "r", encoding="utf-8") as f:
        js = f.read()

    if MARK in js:
        print("已集成 SMAA，跳过")
        return

    shutil.copy2(JS, os.path.join(BAK, "pre-smaa-" + datetime.datetime.now().strftime("%Y%m%d-%H%M%S") + ".js"))

    if OLD not in js:
        raise SystemExit("找不到 __cine 日志块")
    js = js.replace(OLD, NEW, 1)
    with open(JS, "w", encoding="utf-8", newline="") as f:
        f.write(js)
    print("  [OK] SMAA 集成 + AO/SSR 回归写入 expansion.js")

    with open(HTML, "r", encoding="utf-8") as f:
        h = f.read()
    if OLD_PR in h:
        h = h.replace(OLD_PR, NEW_PR, 1)
        with open(HTML, "w", encoding="utf-8", newline="") as f:
            f.write(h)
        print("  [OK] 电影级 pixelRatio 2.0 → 1.5")
    else:
        print("  [跳过] pixelRatio 未匹配")


if __name__ == "__main__":
    main()
