# -*- coding: utf-8 -*-
"""2.4 Beta 2 post-inject: run on top of final 2.3 HTML to produce beta2.html (built from Beta1 source copy).
Does NOT modify v25final.html or any 2.3 deliverable.
"""
import pathlib, sys, re, shutil, time

ROOT = pathlib.Path(r"D:\AndroidProjects\_v25")
B2 = ROOT / "beta2"
BASE = B2 / "base_v25final.html"
OUT = B2 / "beta2.html"
if not BASE.exists():
    BASE.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(ROOT / "v25final.html", BASE)
t = BASE.read_text(encoding="utf-8")
log = []

def rep(old, new, n=1, label=""):
    global t
    c = t.count(old)
    if c != n:
        raise SystemExit(f"INJECT FAIL {label or old[:50]}: count={c} expected={n}")
    t = t.replace(old, new)
    log.append(f"ok {label or old[:40]} x{c}")

# 1) createSoldier -> our skeletal rig (non-k9; k9 falls back to original)
rep("function createSoldier(bot) {\n    const isZombie = bot.role === 'zombie',",
    "function createSoldier(bot) {\n    if (window.V26_RIG && bot && bot.role !== 'k9') { try { const __r = window.V26_RIG.createSoldier(bot); if (__r) return __r; } catch (__e) { console.error('[V26 rig create]', __e); } }\n    const isZombie = bot.role === 'zombie',",
    1, "createSoldier hook")

# 2) expose equipment API
rep("  const EQUIP_ORDER = ['sticky', 'molotov', 'tomahawk'];",
    "  const EQUIP_ORDER = ['sticky', 'molotov', 'tomahawk'];\n  window.__V26_EQUIP = { openWheel, closeWheel, chooseEquip, get inventory() { return playerEquip; }, EQUIP: { sticky: EQUIP.sticky.label, molotov: EQUIP.molotov.label, tomahawk: EQUIP.tomahawk.label } };",
    1, "equipment export")

# 3) before render hook
rep("    if (window.__PP && window.__PP.active) {\n      try { window.__PP.render(renderer, scene, camera); }",
    "    if (window.V26 && window.V26.beforeRender) { try { window.V26.beforeRender(dt, state); } catch (__e) { if (!window.__V26_ERR_LAST || Date.now() - window.__V26_ERR_LAST > 2000) { console.error('[V26 beforeRender]', __e); window.__V26_ERR_LAST = Date.now(); } } }\n    if (window.__PP && window.__PP.active) {\n      try { window.__PP.render(renderer, scene, camera); }",
    1, "beforeRender hook")

# 4) expose internals for the Beta 1 layer (does not expose them to normal game code)
introspect = r'''
  window.__V26_INTERNALS = {
    get state() { return state; },
    get player() { return player; },
    get combatants() { return combatants; },
    get camera() { return camera; },
    get renderer() { return renderer; },
    get scene() { return scene; },
    get keys() { return keys; },
    get onGround() { return onGround; },
    get scores() { return scores; },
    get selectedMap() { return selectedMap; },
    get selectedMode() { return selectedMode; },
    get lastWinner() { return lastWinner; },
    get yaw() { return yaw; },
    get pitch() { return pitch; },
    get currentSlot() { return currentSlot; },
    get adsBlend() { return adsBlend; },
    get matchTime() { return matchTime; },
    get timeLeft() { return timeLeft; },
    MAPS, WEAPONS,
    setMap: (id) => { if (MAPS[id]) selectedMap = id; },
    startMatch: (lock) => startMatch(lock === undefined ? false : lock),
    endMatch: (w) => endMatch(w),
    returnLobby: () => returnLobby(),
    pauseMatch: () => pauseMatch(),
    resumeMatch: () => resumeMatch(),
    switchSlot: (i) => switchSlot(i),
    startReload: () => startReload(),
    useMedkit: () => useMedkit(),
    tryFire: () => tryFire(),
    activateOperatorSkill: () => activateOperatorSkill(),
    activateKillstreak: () => activateKillstreak(),
    callK9: () => callK9(),
    throwGrenade: (type) => throwGrenade(type || 'frag'),
    throwCustomEquip: (type) => throwCustomEquip(type),
    interactionCandidate: () => interactionCandidate(),
    interact: () => interact(),
    toast: (msg, bad) => toast(msg, bad),
    currentWeapon: () => currentWeapon(),
    syncCamera: (dt) => syncCamera(dt),
    updateHUD: (force) => updateHUD(force),
    createWeaponModel: (id) => createWeaponModel(id),
    makeWeapon: (id) => makeWeapon(id),
    rebuildViewmodel: () => rebuildViewmodel(),
    mergeStaticParts: (parent) => mergeStaticParts(parent),
    initTouchControls: (force) => initTouchControls(force),
    lookBy: (dx, dy) => { yaw -= dx * .0022; pitch = clamp(pitch - dy * .0022, -1.25, 1.25); },
    OPERATORS,
    startConfigured(cfg) {
      cfg = cfg || {};
      if (cfg.map && MAPS[cfg.map]) selectedMap = cfg.map;
      if (cfg.mode) selectedMode = sanitizeMode(cfg.mode);
      if (cfg.primary && WEAPONS[cfg.primary]) selectedWeapon = cfg.primary;
      if (cfg.secondary && WEAPONS[cfg.secondary]) selectedSecondary = cfg.secondary;
      if (cfg.operator && OPERATORS[cfg.operator]) selectedOperator = cfg.operator;
      if (cfg.difficulty) difficulty = cfg.difficulty;
      if (cfg.botCount != null) { try { botCountOverride = +cfg.botCount; } catch (e) { } }
      try { startMatch(false); return true; } catch (e) { console.error("[V26] startConfigured", e); return false; }
    },
    get selectedWeapon() { return selectedWeapon; },
    get selectedSecondary() { return selectedSecondary; },
    get selectedOperator() { return selectedOperator; },
    get difficulty() { return difficulty; },
    setDifficulty(d) { if (["easy","normal","hard"].includes(d)) difficulty = d; },
    setOperatorCd(v) { operatorCd = Math.max(0, +v || 0); }
  };
'''
rep("  window.GAME = GAME;\n  try {\n    initThree();", introspect + "  window.GAME = GAME;\n  try {\n    initThree();", 1, "expose internals")

# 4.1) 2.4 Beta 1 触屏修复：允许在桌面型 UA 的触屏设备上按需延迟绑定原触控监听（首次 touch 事件触发）
rep("  function initTouchControls() {\n    if (!MOBILE) return;",
    "  function initTouchControls(force) {\n    if (!MOBILE && !force) return;\n    if (window.__V26_TOUCH_BOUND && force) return;\n    window.__V26_TOUCH_BOUND = true;",
    1, "touch controls late-bind guard")

# 4.1b) 2.4 Beta 1 光追/SSAO：默认桌面高清（Q>=2）也初始化 SSAO/SSR；SSR 默认开（fdc-ssr !== '0' 即开）
rep("        if (__cine && window.__SSAO) {\n          window.__SSAO.init(core, PP);",
    "        if ((core.quality || 0) >= 2 && window.__SSAO) {\n          window.__SSAO.init(core, PP);", 1, "SSAO init from Q>=2")
rep("        if (__cine && window.__SSR) {\n          window.__SSR.init(core, PP);",
    "        if ((core.quality || 0) >= 2 && window.__SSR) {\n          window.__SSR.init(core, PP);", 1, "SSR init from Q>=2")
rep("          if (localStorage.getItem('fdc-ssr') !== '1' && window.__SSR) window.__SSR.enabled = false;",
    "          if (localStorage.getItem('fdc-ssr') === '0' && window.__SSR) window.__SSR.enabled = false;", 1, "SSR default on")

# 4.2) 2.4 Beta 1 自定义地图包：buildMap 支持 cfg.custom（JSON 导入的地图）
custom_branch = r'''
    if (cfg && cfg.custom) {
      scene.fog = new THREE.FogExp2(cfg.fog || 0x95b2be, cfg.fogDensity || .0022);
      if (sky) sky.visible = true;
      try {
        if (sky && sky.material && sky.material.uniforms && sky.material.uniforms.top) {
          sky.material.uniforms.top.value.setHex(cfg.sky || 0x5297d2);
          if (sky.material.uniforms.bottom) sky.material.uniforms.bottom.value.setHex(cfg.skyBottom != null ? cfg.skyBottom : 0xb8d7e8);
        }
      } catch (e) { }
      sun.intensity = cfg.sunPower || 2.8; hemi.intensity = cfg.hemiPower || 2.2;
      try { sun.color.setHex(cfg.sun || 0xffe6bd); hemi.color.setHex(cfg.ambient || 0xa8cce6); } catch (e) { }
      try { if (weather) weather.visible = false; } catch (e) { }
      const gp = part(shared.geo.plane, mat(cfg.ground || 0x3d4b4c, 0, .96), mapGroup, 0, 0, 0, S * 2, S * 2, 1);
      gp.rotation.x = -Math.PI / 2; gp.castShadow = false;
      // 网格线与中央落地区
      for (let gi = -Math.floor(S / 8) * 8; gi <= S; gi += 8) {
        if (Math.abs(gi) > S - 1) continue;
        const gl = part(shared.geo.box, mat(0x8fb2bf, .15, .6, 0, 0), mapGroup, 0, .011, gi, S * 2 - 1, .012, .045); gl.castShadow = false;
        const gl2 = part(shared.geo.box, mat(0x8fb2bf, .15, .6, 0, 0), mapGroup, gi, .011, 0, .045, .012, S * 2 - 1); gl2.castShadow = false;
      }
      const pad = part(shared.geo.circle, basic(0x6ce7ff, .16, true), mapGroup, 0, .025, 0, 4.2, 4.2, 1); pad.rotation.x = -Math.PI / 2; pad.castShadow = false;
      // 边界（视觉 + 碰撞）
      addObstacle(-S - 1, 0, 2, S * 2 + 4, 7, 0x25323b, 'wall');
      addObstacle(S + 1, 0, 2, S * 2 + 4, 7, 0x25323b, 'wall');
      addObstacle(0, -S - 1, S * 2 + 4, 2, 7, 0x25323b, 'wall');
      addObstacle(0, S + 1, S * 2 + 4, 2, 7, 0x25323b, 'wall');
      const OBS = (cfg.custom && cfg.custom.obstacles) || [];
      for (const o of OBS) {
        const w = Math.max(.5, +o.w || 2), d = Math.max(.5, +o.d || 2), h = Math.max(.4, +o.h || 2), x = +o.x || 0, z = +o.z || 0, y = +o.y || 0;
        addObstacle(x, z, w, d, h, typeof o.color === 'number' ? o.color : 0x586c64, o.kind === 'metal' ? 'metal' : 'wall', y);
        if (o.kind === 'metal') {
          const st = part(shared.geo.box, mat(0xd6ff64, .25, .6, 0xd6ff64, .45), mapGroup, x, y + h + .012, z + d / 2 + .012, w * .45, .035, .03); st.castShadow = false;
        }
      }
      // 出生点标记（用发光圆环）
      try {
        (cfg.spawns || []).forEach((sp, si) => {
          const ring = part(shared.geo.ring, basic(si ? 0xff8a7a : 0x6ce7ff, .5, true), mapGroup, sp[0], .035, sp[1], 2.4, 2.4, 1);
          ring.rotation.x = -Math.PI / 2; ring.castShadow = false;
        });
      } catch (e) { }
      // zones：为自定义图提供 3 个空据点（不参与 TDM/FFA）
      try {
        (cfg.zones || []).forEach((zn, zi) => {
          zones.push({ id: String.fromCharCode(65 + zi), x: zn[0], z: zn[1], group: null, ring: null, disk: null, owner: -1, captureTeam: -1, progress: 0, contested: false });
        });
      } catch (e) { }
      navigation = new Navigation(obstacles, S, 1.0);
      mapStats.props = OBS.length;
      return;
    }
'''
rep("    if (id === 'hotel') {\n      scene.fog = new THREE.FogExp2(cfg.fog, .014);",
    custom_branch + "    if (id === 'hotel') {\n      scene.fog = new THREE.FogExp2(cfg.fog, .014);", 1, "custom map branch")

# 4.5) 2.4 枪械修正：弹匣回正 + 枪械贴图 2x 分辨率（不改几何数量）
rep("const mag = magPart(box(poly, 0, -.2, -.24, .11, .32, .17));\n      mag.rotation.x = -.26;\n      magPart(box(carbon, 0, -.32, -.33, .09, .05, .1));\n      magPart(box(lime, 0, -.34, -.34, .05, .04, .08));",
    "const mag = magPart(box(poly, 0, -.2, -.24, .11, .32, .17));\n      mag.rotation.x = 0;\n      magPart(box(carbon, 0, -.37, -.24, .09, .05, .1));\n      magPart(box(lime, 0, -.40, -.24, .05, .04, .08));",
    1, "AK magazine upright")
rep("magPart(box(poly, 0, -.22, -.16, .09, .3, .12)).rotation.x = -.06;\n      magPart(box(carbon, 0, -.3, -.2, .07, .05, .08));",
    "magPart(box(poly, 0, -.22, -.16, .09, .3, .12)).rotation.x = 0;\n      magPart(box(carbon, 0, -.38, -.16, .07, .05, .08));",
    1, "SMG magazine upright")
rep("mag2.rotation.x = id === 'sniper' ? .02 : -.1;\n      mag2.rotation.y = Math.PI / 8;\n      magPart(box(carbon, 0, -.3, -.3, .085, .048, .095));",
    "mag2.rotation.x = 0;\n      mag2.rotation.y = Math.PI / 8;\n      magPart(box(carbon, 0, -.36, -.24, .085, .048, .095));",
    1, "default rifle magazine upright")

def patch_tex_block(fn, old, new, label):
    global t
    i = t.index("function " + fn + "()")
    j = t.index("\n  function ", i + 10)
    block = t[i:j]
    c = block.count(old)
    if c != 1:
        raise SystemExit(f"tex patch {label}: count={c}")
    t = t[:i] + block.replace(old, new) + t[j:]
    log.append("ok " + label)

patch_tex_block("gunMetalTex", "c.width = c.height = 256;\n    const x = c.getContext('2d');\n    x.fillStyle = '#c8cec8';",
                "c.width = c.height = 512;\n    const x = c.getContext('2d');\n    x.scale(2, 2);\n    x.fillStyle = '#c8cec8';", "gunMetalTex 512")
patch_tex_block("gunPolyTex", "c.width = c.height = 256;\n    const x = c.getContext('2d');\n    x.fillStyle = '#aeb4ae';",
                "c.width = c.height = 512;\n    const x = c.getContext('2d');\n    x.scale(2, 2);\n    x.fillStyle = '#aeb4ae';", "gunPolyTex 512")
patch_tex_block("gunWoodTex", "c.width = c.height = 256;\n    const x = c.getContext('2d');\n    x.fillStyle = '#a07948';",
                "c.width = c.height = 512;\n    const x = c.getContext('2d');\n    x.scale(2, 2);\n    x.fillStyle = '#a07948';", "gunWoodTex 512")
patch_tex_block("gunCarbonTex", "c.width = c.height = 256;\n    const x = c.getContext('2d');\n    x.fillStyle = '#232723';",
                "c.width = c.height = 512;\n    const x = c.getContext('2d');\n    x.scale(2, 2);\n    x.fillStyle = '#232723';", "gunCarbonTex 512")
patch_tex_block("gunGripTex", "c.width = c.height = 128;\n    const x = c.getContext('2d');\n    x.fillStyle = '#6a706a';",
                "c.width = c.height = 256;\n    const x = c.getContext('2d');\n    x.scale(2, 2);\n    x.fillStyle = '#6a706a';", "gunGripTex 256")

# 5) append CSS/JS modules
css = ""
for f in ["beta1.css", "ui_overrides.css", "beta2_home.css", "beta2_mc.css", "beta2_mvp.css", "beta2_lan.css", "beta2_maps.css", "beta2_extra.css", "beta2_mech.css"]:
    p = B2 / f
    if p.exists(): css += "\n/* ---- " + f + " ---- */\n" + p.read_text(encoding="utf-8")
jsblocks = []
for f in ["rig.js", "ui.js", "maps.js", "lan.js", "beta2_mc.js", "beta2_home.js", "beta2_maps.js", "beta2_lan.js", "beta2_mvp.js", "beta2_extra.js", "beta2_mech.js"]:
    p = B2 / f
    if p.exists():
        s = p.read_text(encoding="utf-8")
        if "</script" in s.lower(): s = re.sub(r"</script", "<\\/script", s, flags=re.I)
        jsblocks.append((f, s))
block = ""
if css:
    block += '\n<style id="v26-beta2-css">\n' + css + '\n</style>\n'
for f, s in jsblocks:
    block += '\n<script id="v26-beta-' + f.replace('.js', '') + '">\n' + s + '\n</script>\n'
idx = t.rfind("</body></html>")
if idx < 0: raise SystemExit("no body end")
t = t[:idx] + block + t[idx:]
# Beta2: 旧 React 大厅被统一主页取代，尽早隐藏，避免首帧闪回 2.3 旧界面（只隐藏，不删除 DOM/数据）
early = '<style id="v26-b2-early">html,body{background:#050912}</style>'
if 'id="v26-b2-early"' not in t:
    t = t.replace('</head>', early + '\n</head>', 1)
tmp = OUT.with_suffix(".tmp.html")
tmp.write_text(t, encoding="utf-8")
tmp.replace(OUT)
log.append(f"written {OUT} ({OUT.stat().st_size} B) js={[x[0] for x in jsblocks]}")
(B2 / "inject.log").write_text("\n".join(log) + "\n", encoding="utf-8")
print("\n".join(log))
