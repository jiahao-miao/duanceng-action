#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把 SSAO + SSR 模块集成进 expansion.js 的手写后处理管线。

修改点（全部在 initPostProcessing 内）：
  1. compMat.uniforms 增加 tAO / aoIntensity / tSSR / ssrEnabled
  2. fragmentShader 增加 uniform 声明
  3. fragmentShader 在 bloom 之后、调色之前：AO 相乘 + SSR 相加
  4. PP.render：sceneRT 渲染后调用 __SSAO.render / __SSR.render
  5. 合成前调用 __SSAO.bind(compMat)
  6. init 完成后按 QUALITY>=4（电影级）初始化 SSAO / SSR
  7. resize 透传

幂等：检测 @V2-INTEGRATE 标记。
"""
import os
import shutil
import datetime

ROOT = r"D:\onedrive\Desktop\DuanCengAction"
JS = os.path.join(ROOT, "_dev", "expansion.js")
BAK = os.path.join(ROOT, "_dev", "backup")
MARK = "/* @V2-INTEGRATE */"

PATCHES = []


def add(desc, old, new):
    PATCHES.append((desc, old, new))


# 1. uniforms
add("compMat uniforms",
    """          bloomIntensity: { value: 0.22 },
          vignette: { value: 0.11 }
        },""",
    """          bloomIntensity: { value: 0.22 },
          vignette: { value: 0.11 },
          /* @V2-INTEGRATE */
          // v2.0 电影级：SSAO 环境光遮蔽 + SSR 屏幕空间反射
          tAO: { value: null },
          aoIntensity: { value: 0 },
          tSSR: { value: null },
          ssrEnabled: { value: 0 }
        },""")

# 2. uniform 声明
add("fragmentShader uniform 声明",
    """          'uniform float vignette;',
          'float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }',""",
    """          'uniform float vignette;',
          'uniform sampler2D tAO;',
          'uniform float aoIntensity;',
          'uniform sampler2D tSSR;',
          'uniform float ssrEnabled;',
          'float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }',""")

# 3. AO + SSR 合成（bloom 之后、调色之前）
add("AO/SSR 合成",
    """          '  if (bloomIntensity > 0.001) col += texture2D(tBloom, vUv).rgb * bloomIntensity;',
          '  // ---- 电影级色彩分级 ----',""",
    """          '  if (bloomIntensity > 0.001) col += texture2D(tBloom, vUv).rgb * bloomIntensity;',
          '  // ---- v2.0 电影级：SSAO 环境光遮蔽（接触阴影，让角落和缝隙沉下去）----',
          '  if (aoIntensity > 0.001) {',
          '    float aoS = texture2D(tAO, vUv).r;',
          '    col *= mix(1.0, aoS, aoIntensity);',
          '  }',
          '  // ---- v2.0 电影级：SSR 屏幕空间反射（类光追：地面反射环境）----',
          '  if (ssrEnabled > 0.001) col += texture2D(tSSR, vUv).rgb * ssrEnabled;',
          '  // ---- 电影级色彩分级 ----',""")

# 4. PP.render 里调用
add("PP.render 调 SSAO/SSR",
    """          r.setRenderTarget(sceneRT);
          r.clear();
          r.render(scene, camera);

          if (this.useBloom) {""",
    """          r.setRenderTarget(sceneRT);
          r.clear();
          r.render(scene, camera);

          // v2.0 电影级：SSAO（读深度）+ SSR（读颜色+深度）
          if (window.__SSAO && window.__SSAO.enabled) {
            try { window.__SSAO.render(r, this, camera); } catch (e) { console.warn('SSAO render', e); window.__SSAO.enabled = false; }
          }
          if (window.__SSR && window.__SSR.enabled) {
            try { window.__SSR.render(camera); } catch (e) { console.warn('SSR render', e); window.__SSR.enabled = false; }
          }

          if (this.useBloom) {""")

# 5. 合成前 bind AO
add("合成前 bind AO",
    """          quadMesh.material = compMat;
          compMat.uniforms.tDiffuse.value = sceneRT.texture;
          r.setRenderTarget(null);""",
    """          quadMesh.material = compMat;
          compMat.uniforms.tDiffuse.value = sceneRT.texture;
          if (window.__SSAO) { try { window.__SSAO.bind(compMat); } catch (e) { } }
          r.setRenderTarget(null);""")

# 6. init 后按档位初始化
add("init 后挂载 v2 模块",
    """      window.__PP = PP;
      window.addEventListener('resize', function () { try { PP.resize(); } catch (e) { } });""",
    """      window.__PP = PP;

      // v2.0：只有「电影级」档位（QUALITY >= 4）才启用 SSAO / SSR
      try {
        var __cine = (core.quality || 0) >= 4;
        if (__cine && window.__SSAO) window.__SSAO.init(core, PP);
        if (__cine && window.__SSR) window.__SSR.init(core, PP);
        if (__cine) console.log(LOG, '电影级后处理：SSAO + SSR 已挂载');
      } catch (e) { console.warn(LOG, 'v2 模块初始化失败', e); }

      window.addEventListener('resize', function () { try { PP.resize(); } catch (e) { } });""")

# 7. resize 透传
add("resize 透传",
    """          if (this.useBloom) {
            this.BW = Math.max(2, w >> 1);
            this.BH = Math.max(2, h >> 1);
            bloomA.setSize(this.BW, this.BH);
            bloomB.setSize(this.BW, this.BH);
          }
        },""",
    """          if (this.useBloom) {
            this.BW = Math.max(2, w >> 1);
            this.BH = Math.max(2, h >> 1);
            bloomA.setSize(this.BW, this.BH);
            bloomB.setSize(this.BW, this.BH);
          }
          try { if (window.__SSAO && window.__SSAO.resize) window.__SSAO.resize(w, h); } catch (e) { }
          try { if (window.__SSR && window.__SSR.resize) window.__SSR.resize(); } catch (e) { }
        },""")

# 8. 日志文案（提到 v2 模块）
add("日志文案",
    """      console.log(LOG, '后处理已启用：FXAA' + (useBloom ? ' + Bloom + 暗角' : ' + 暗角') + ' @ ' + W + 'x' + H);""",
    """      console.log(LOG, '后处理已启用：FXAA' + (useBloom ? ' + Bloom + 暗角' : ' + 暗角') + ((core.quality || 0) >= 4 ? ' + SSAO + SSR（电影级）' : '') + ' @ ' + W + 'x' + H);""")


def main() -> None:
    with open(JS, "r", encoding="utf-8") as f:
        doc = f.read()

    if MARK in doc:
        print("已集成过 v2 模块，跳过")
        return

    os.makedirs(BAK, exist_ok=True)
    stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
    shutil.copy2(JS, os.path.join(BAK, f"pre-v2integrate-expansion-{stamp}.js"))

    ok = 0
    for desc, old, new in PATCHES:
        if old in doc:
            doc = doc.replace(old, new, 1)
            ok += 1
            print(f"  [OK] {desc}")
        else:
            print(f"  [跳过] 未匹配: {desc}")

    with open(JS, "w", encoding="utf-8", newline="") as f:
        f.write(doc)

    print(f"\n替换 {ok}/{len(PATCHES)}，文件 {os.path.getsize(JS):,} 字节")


if __name__ == "__main__":
    main()
