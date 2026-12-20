#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""v2.2 画面提亮 / 晴天氛围补丁（幂等 marker: @V22-LIGHT）。

做四件事：
1. 天空 / 雾 / 日光 / 半球光按地图给更明亮、更蓝的晴天方案；hotel 室内与
   nuketown 黄昏的光照数值保持原样（只参与统一的 ACES 提亮）。
2. 修正 Q2-Q4 后处理没有色调映射的问题：Three r158 渲染到 sceneRT 时关闭
   材质 tone mapping，renderer.toneMappingExposure 对电影级无效。在 compMat
   与 SMAA 合成 shader 里显式接回 ACES + 地图曝光。
3. 默认曝光、暗角轻度优化；新增「画面亮度」设置滑块（80%-140%）。
4. 同步修改 _dev/expansion.js 与 index.html 内联的扩展层，之后重跑 inject.py
   也不会丢失设置/后处理改动。

用法：
    python _dev/patch_v22_light.py
    python _dev/patch_v22_light.py --root <隔离测试根目录>
"""
import argparse
import datetime
import os
import shutil
import sys

DEFAULT_ROOT = r"D:\onedrive\Desktop\DuanCengAction"
MARK = "@V22-LIGHT"
BAK_PREFIX = "pre-v22light-"


def read_utf8(path):
    with open(path, "r", encoding="utf-8") as f:
        return f.read()


def write_utf8(path, text):
    # 明确 newline=""：保留原有换行，不做平台换行转换。
    with open(path, "w", encoding="utf-8", newline="") as f:
        f.write(text)


def replace_once(text, old, new, desc):
    count = text.count(old)
    if count != 1:
        raise RuntimeError("「%s」匹配 %d 处（预期 1 处），未写入任何文件" % (desc, count))
    return text.replace(old, new, 1)


# ---------------------------------------------------------------------------
# 1) 游戏本体（仅 index.html）：晴天配色、雾、日光/半球光、曝光
# ---------------------------------------------------------------------------
HTML_LIGHT_PATCHES = []


def hp(desc, old, new):
    HTML_LIGHT_PATCHES.append((desc, old, new))


hp(
    "harbor 晴天参数",
    """      sky: 0x6f858c,
      fog: 0x62747a,
      sun: 0xd7e5df,
      ambient: 0x91aeb5,
      weather: 'mist',""",
    """      sky: 0x5297d2,
      fog: 0x95b2be,
      sun: 0xffe6bd,
      ambient: 0xa8cce6,
      skyBottom: 0xb8d7e8,
      sunPower: 3.2,
      hemiPower: 2.55,
      fogDensity: .0022,
      acesExposure: 1.18,
      weather: 'mist',""",
)

hp(
    "desert 暖色参数（保持暖调）",
    """      sky: 0xd6b477,
      fog: 0xc19c69,
      sun: 0xffe0a3,
      ambient: 0xe0b980,
      weather: 'dust',""",
    """      sky: 0xd6b477,
      fog: 0xc9a875,
      sun: 0xffe0a3,
      ambient: 0xe0b980,
      skyBottom: 0xad9069,
      sunPower: 2.95,
      hemiPower: 2.25,
      fogDensity: .0023,
      acesExposure: 1.06,
      weather: 'dust',""",
)

hp(
    "snow 晴天参数",
    """      sky: 0x9fb6c3,
      fog: 0xb4c8cf,
      sun: 0xe9f5ff,
      ambient: 0xbcd6e4,
      weather: 'snow',""",
    """      sky: 0x91b9d8,
      fog: 0xc2d8e3,
      sun: 0xeef7ff,
      ambient: 0xc0dcef,
      skyBottom: 0xcadfea,
      sunPower: 3.0,
      hemiPower: 2.5,
      fogDensity: .0024,
      acesExposure: 1.06,
      weather: 'snow',""",
)

hp(
    "hotel 曝光（保持室内偏暗）",
    """      ambient: 0x8aa0a0,
      weather: 'none',""",
    """      ambient: 0x8aa0a0,
      acesExposure: 0.93,
      weather: 'none',""",
)

hp(
    "nuketown 曝光（保持黄昏）",
    """      ambient: 0xb090b0,
      weather: 'none',""",
    """      ambient: 0xb090b0,
      skyBottom: 0xd9a06a,
      acesExposure: 1.02,
      weather: 'none',""",
)

hp(
    "地图顶部标记",
    "  const MAPS = {\n",
    "  /* @V22-LIGHT 地图光照/天空/雾预设 + 电影后处理曝光 */\n  const MAPS = {\n",
)

hp(
    "buildMap 写入当前地图曝光上下文",
    """    const cfg = MAPS[id],
      S = cfg.size;
    if (id === 'hotel') {""",
    """    const cfg = MAPS[id],
      S = cfg.size;
    /* @V22-LIGHT 供后处理 compMat 读取的当前地图曝光 */
    try { window.__V22_LIGHT_CTX = { map: id, exposure: cfg.acesExposure || 1.0 }; } catch (e) {}
    if (id === 'hotel') {""",
)

hp(
    "nuketown 底部天空色（保持原值，可由 MAPS 覆盖）",
    "      sky.material.uniforms.bottom.value.setHex(0xd9a06a);",
    "      sky.material.uniforms.bottom.value.setHex(cfg.skyBottom != null ? cfg.skyBottom : 0xd9a06a);",
)

hp(
    "通用地图雾/日光/半球光/底部天空色按预设生效",
    """    scene.fog = new THREE.FogExp2(cfg.fog, id === 'desert' ? .0026 : .003);
    sky.visible = true;
    sun.intensity = 2.8;
    hemi.intensity = 2.2;
    sky.material.uniforms.top.value.setHex(cfg.sky);
    sky.material.uniforms.bottom.value.setHex(id === 'desert' ? 0xa98a63 : 0x74908c);
    sun.color.setHex(cfg.sun);
    hemi.color.setHex(cfg.ambient);""",
    """    scene.fog = new THREE.FogExp2(cfg.fog, cfg.fogDensity != null ? cfg.fogDensity : (id === 'desert' ? .0026 : .003));
    sky.visible = true;
    sun.intensity = cfg.sunPower != null ? cfg.sunPower : 2.8;
    hemi.intensity = cfg.hemiPower != null ? cfg.hemiPower : 2.2;
    sky.material.uniforms.top.value.setHex(cfg.sky);
    sky.material.uniforms.bottom.value.setHex(cfg.skyBottom != null ? cfg.skyBottom : (id === 'desert' ? 0xa98a63 : 0x74908c));
    sun.color.setHex(cfg.sun);
    hemi.color.setHex(cfg.ambient);""",
)

hp(
    "天空 shader 略提亮、保留蓝色",
    "pow(max(c,vec3(0.0)),vec3(0.78))*1.07;c+=vec3(0.010,0.014,0.020)*(1.0-h);c=mix(c,vec3(dot(c,vec3(0.299,0.587,0.114))),-0.06);",
    "pow(max(c,vec3(0.0)),vec3(0.76))*1.08;c+=vec3(0.014,0.022,0.034)*(1.0-h);c=mix(c,vec3(dot(c,vec3(0.299,0.587,0.114))),-0.02);",
)

hp(
    "直接渲染路径曝光 1.5 → 1.6",
    "    renderer.toneMappingExposure = 1.5;",
    "    renderer.toneMappingExposure = 1.6;",
)


# ---------------------------------------------------------------------------
# 2) 扩展层（expansion.js 与 index.html 内联副本都改）
# ---------------------------------------------------------------------------
EXT_PATCHES = []


def ep(desc, old, new):
    EXT_PATCHES.append((desc, old, new))


ep(
    "设置默认值增加 brightness",
    """        vibrate: true,
        showFps: false,
        sellConfirm: true""",
    """        vibrate: true,
        showFps: false,
        brightness: 1.0,
        sellConfirm: true""",
)

V22_LIGHT_JS = r"""  /* @V22-LIGHT 画面提亮：为后处理合成 shader 接入显式 ACES 曝光。
     Three r158 渲染到 sceneRT 时会关闭材质 tone mapping，故原
     renderer.toneMappingExposure 在 Q2-Q4 不生效；这里由 uV22Exposure 接回。 */
  function v22LightApplyShader(mat) {
    try {
      if (!mat || !mat.fragmentShader) return false;
      if (!mat.uniforms.uV22Exposure) mat.uniforms.uV22Exposure = { value: 1.18 };
      var fs = mat.fragmentShader;
      if (fs.indexOf('v22AcesFilm') >= 0) return false;
      var aces = [
        'uniform float uV22Exposure;',
        '// @V22-LIGHT-ACES',
        'vec3 v22AcesFilm(vec3 color) {',
        '  color *= max(uV22Exposure, 0.05) / 0.6;',
        '  const mat3 v22In = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);',
        '  const mat3 v22Out = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);',
        '  color = v22In * color;',
        '  vec3 a = color * (color + 0.0245786) - 0.000090537;',
        '  vec3 b = color * (0.983729 * color + 0.4329510) + 0.238081;',
        '  color = v22Out * (a / b);',
        '  return clamp(color, 0.0, 1.0);',
        '}',
        ''
      ].join('\n');
      var at = fs.indexOf('void main()');
      if (at < 0) return false;
      fs = fs.slice(0, at) + aces + fs.slice(at);
      var pos = fs.indexOf('  // 线性 → sRGB 编码');
      if (pos < 0) pos = fs.indexOf('  col = max(col, vec3(0.0));');
      if (pos < 0) return false;
      fs = fs.slice(0, pos) + '  // @V22-LIGHT 电影级 ACES 曝光（补回 render target 被关闭的 tone mapping）\n  col = v22AcesFilm(col);\n' + fs.slice(pos);
      mat.fragmentShader = fs;
      mat.needsUpdate = true;
      return true;
    } catch (e) {
      console.warn(LOG, 'v22LightApplyShader', e);
      return false;
    }
  }

  function v22LightExposure() {
    try {
      var ctx = window.__V22_LIGHT_CTX;
      var base = (ctx && typeof ctx.exposure === 'number') ? ctx.exposure : 1.08;
      var user = (typeof window.__V22_LIGHT_BRIGHTNESS === 'number') ? window.__V22_LIGHT_BRIGHTNESS : 1;
      return Math.max(0.3, Math.min(2.4, base * user));
    } catch (e) { return 1.08; }
  }

  function applyLightSettings() {
    try {
      var b = clamp(Number(meta.settings.brightness) || 1, .8, 1.4);
      meta.settings.brightness = b;
      window.__V22_LIGHT_BRIGHTNESS = b;
    } catch (e) { }
  }

"""

ep(
    "PP 声明后插入 v22 提亮 helper",
    "  var PP = null;\n",
    "  var PP = null;\n\n" + V22_LIGHT_JS,
)

ep(
    "compMat 增加曝光 uniform + 降低暗角",
    """          bloomIntensity: { value: 0.22 },
          vignette: { value: 0.11 },
          /* @V2-INTEGRATE */""",
    """          bloomIntensity: { value: 0.22 },
          vignette: { value: 0.08 },
          /* @V22-LIGHT */
          uV22Exposure: { value: 1.18 },
          /* @V2-INTEGRATE */""",
)

ep(
    "基础 compMat 创建后应用 ACES 注入",
    "      var quadMesh = new THREE.Mesh(quadGeo, compMat);\n      var quadScene = new THREE.Scene();",
    "      v22LightApplyShader(compMat);\n      var quadMesh = new THREE.Mesh(quadGeo, compMat);\n      var quadScene = new THREE.Scene();",
)

ep(
    "每帧在最终合成前写 uV22Exposure",
    """          quadMesh.material = compMat;
          compMat.uniforms.tDiffuse.value = sceneRT.texture;
          if (window.__SSAO) { try { window.__SSAO.bind(compMat); } catch (e) { } }""",
    """          quadMesh.material = compMat;
          compMat.uniforms.tDiffuse.value = sceneRT.texture;
          /* @V22-LIGHT 每帧地图曝光 × 用户亮度 */
          if (compMat.uniforms.uV22Exposure) compMat.uniforms.uV22Exposure.value = v22LightExposure();
          if (window.__SSAO) { try { window.__SSAO.bind(compMat); } catch (e) { } }""",
)

ep(
    "SMAA 覆盖 compMat 后重新注入 ACES",
    """        if (__cine) console.log(LOG, '电影级后处理：SSAO + SSR 已挂载');""",
    """        /* @V22-LIGHT SMAA 的 shader 会覆写 compMat，安装完成后重新接回 ACES 曝光 */
        v22LightApplyShader(PP.compMat);
        if (__cine) console.log(LOG, '电影级后处理：SSAO + SSR 已挂载');""",
)

ep(
    "设置面板增加画面亮度滑块",
    """    // 设备信息：帮用户判断该选哪档画质
    var info = [];""",
    """    /* @V22-LIGHT 画面亮度滑块（后处理档位 Q2-Q4 生效；100% = v2.2 晴天曝光基准） */
    var __v22b = Math.round(clamp(Number(s.brightness) || 1, .8, 1.4) * 100);
    html += setRow('画面亮度', '电影级/后处理档位生效 · 100% 为 v2.2 晴天基准，按需微调',
      '<div class="exp-range"><input type="range" min="80" max="140" step="5" value="' + __v22b + '" data-range="brightness"><output>' + __v22b + '%</output></div>');

    // 设备信息：帮用户判断该选哪档画质
    var info = [];""",
)

ep(
    "亮度滑块 input 处理",
    """        if (k === 'touchAlpha') s.touchAlpha = v / 100;
        if (k === 'touchScale') s.touchScale = v / 100;
        applyTouchSettings();
        saveMeta();""",
    """        if (k === 'touchAlpha') s.touchAlpha = v / 100;
        if (k === 'touchScale') s.touchScale = v / 100;
        if (k === 'brightness') s.brightness = clamp(v / 100, .8, 1.4);
        applyTouchSettings();
        if (k === 'brightness') applyLightSettings();
        saveMeta();""",
)

ep(
    "boot 应用亮度设置",
    """    applyLobbyCosmetics();
    applyTouchSettings();
    applyFpsSetting();
    refreshWallet();""",
    """    applyLobbyCosmetics();
    applyTouchSettings();
    applyFpsSetting();
    applyLightSettings();
    refreshWallet();""",
)

ep(
    "重置扩展数据时同步亮度",
    """          meta = defaultMeta(); saveMeta();
          applyLobbyCosmetics(); applyTouchSettings(); applyFpsSetting();
          toast('扩展数据已重置', true);""",
    """          meta = defaultMeta(); saveMeta();
          applyLobbyCosmetics(); applyTouchSettings(); applyFpsSetting(); applyLightSettings();
          toast('扩展数据已重置', true);""",
)


def apply_patches(text, patches, label):
    for desc, old, new in patches:
        text = replace_once(text, old, new, label + "：" + desc)
        print("  [OK] " + desc)
    return text


def main():
    ap = argparse.ArgumentParser(description="v2.2 画面提亮补丁（幂等）")
    ap.add_argument("--root", default=DEFAULT_ROOT, help="项目根目录（默认 D:\\onedrive\\Desktop\\DuanCengAction）")
    args = ap.parse_args()
    root = args.root
    html_path = os.path.join(root, "app", "src", "main", "assets", "index.html")
    js_path = os.path.join(root, "_dev", "expansion.js")
    bak_dir = os.path.join(root, "_dev", "backup")

    for p in (html_path, js_path):
        if not os.path.isfile(p):
            raise SystemExit("找不到文件: " + p)

    html = read_utf8(html_path)
    js = read_utf8(js_path)
    html_done = MARK in html
    js_done = MARK in js
    if html_done and js_done:
        print("已应用过 v2.2 光照补丁（找到 @V22-LIGHT），跳过。")
        return 0

    changed = []
    if not html_done:
        print("处理 index.html（游戏光照 + 内联扩展层）：")
        html_new = apply_patches(html, HTML_LIGHT_PATCHES, "index.html")
        html_new = apply_patches(html_new, EXT_PATCHES, "index.html 扩展层")
        if MARK not in html_new:
            raise RuntimeError("index.html 应用后缺少 @V22-LIGHT 标记")
        changed.append(("html", html_path, html_new))
    else:
        print("index.html 已有 @V22-LIGHT，跳过。")

    if not js_done:
        print("处理 _dev/expansion.js（扩展层源码，保持可重复 inject）：")
        js_new = apply_patches(js, EXT_PATCHES, "expansion.js")
        if MARK not in js_new:
            raise RuntimeError("expansion.js 应用后缺少 @V22-LIGHT 标记")
        changed.append(("js", js_path, js_new))
    else:
        print("_dev/expansion.js 已有 @V22-LIGHT，跳过。")

    if not changed:
        print("没有需要写入的文件。")
        return 0

    os.makedirs(bak_dir, exist_ok=True)
    stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
    backups = []
    for kind, src, _ in changed:
        suffix = ".html" if kind == "html" else ".js"
        dst = os.path.join(bak_dir, BAK_PREFIX + stamp + suffix)
        shutil.copy2(src, dst)
        backups.append(dst)
        print("备份:", dst)

    for kind, dst, text in changed:
        write_utf8(dst, text)
        print("已写入: %s (%d 字节)" % (dst, os.path.getsize(dst)))

    # 写入后复核：UTF-8 可读、无 BOM、换行未被转换、marker 存在
    for kind, p, _ in changed:
        with open(p, "rb") as f:
            raw = f.read()
        if raw.startswith(b"\xef\xbb\xbf"):
            raise RuntimeError("写入后带 BOM: " + p)
        text = raw.decode("utf-8")
        if MARK not in text:
            raise RuntimeError("写入后缺少 marker: " + p)
    print("完成：@V22-LIGHT 已应用到 %d 个文件。" % len(changed))
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as exc:
        print("[失败] " + str(exc), file=sys.stderr)
        sys.exit(1)
