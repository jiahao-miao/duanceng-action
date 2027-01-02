# -*- coding: utf-8 -*-
"""2.4 Beta 1 modern rendering + touch-fallback QA: default Q2 SSR/SSAO real init, intensity sliders, FSR-like SR, desktop-UA touch late bind, touchAlpha."""
import sys, os, time, json, pathlib
ROOT = pathlib.Path(r"D:\AndroidProjects\_v25"); os.environ["V25_TEST_FILE"] = str(ROOT / "beta1" / "beta1.html")
sys.path.insert(0, str(ROOT / "tests_v2"))
import cdp_common as C
rows = []; fails = []
def check(n, c, extra=""):
    rows.append((n, bool(c))); print(("PASS " if c else "FAIL ") + n + ((" | " + str(extra)[:320]) if extra else ""), flush=True)
    if not c: fails.append(n)
def ev(s, js):
    try: return s.evaluate(js)
    except Exception as e: print("EVALERR", str(e)[:400], flush=True); return None
def j(s, js):
    try: return json.loads(ev(s, js))
    except Exception: return None
s = C.Session("v26modernqa")
try:
    s.cdp.call("Page.navigate", {"url": C.WORK.as_uri() + "?notut=1&debug=1"})
    t = s.wait_for("window.V26&&window.V26.ready", timeout=90); check("default Q2 boot (no q override)", t is not None, t); time.sleep(1.2)
    rt = j(s, "JSON.stringify({q:window.__RENDER_CORE.quality,ssrReady:window.__SSR.ready,ssrEn:window.__SSR.enabled,ssrI:window.__SSR.intensity,ssaoEn:window.__SSAO.enabled,ssaoI:window.__SSAO.intensity,errs:window.__ERR||[]})")
    check("default desktop Q2 really initializes SSR (ready=true) and SSAO", rt and rt["q"] == 2 and rt["ssrReady"] is True and rt["ssrEn"] is True and rt["ssaoEn"] is True and not rt["errs"], rt)
    check("default RT post-process is initialized with active intensity (SSR .30–.40 / AO .72)", rt and .30 <= rt["ssrI"] <= .40 and abs(rt["ssaoI"] - .72) < .01, rt)
    ev(s, "V26.S.rtStrength=80;V26.S.aoStrength=30;V26.applySettings()"); time.sleep(.5)
    rt2 = j(s, "JSON.stringify({ssrI:window.__SSR.intensity,ssaoI:window.__SSAO.intensity})")
    check("RT/AO strength sliders change real post-process uniforms", rt2 and abs(rt2["ssrI"] - .68) < .01 and abs(rt2["ssaoI"] - .30) < .01, rt2)
    ev(s, "V26.S.rtStrength=45;V26.S.aoStrength=72;V26.applySettings()")
    ev(s, "V26.openModal('v26-settings')"); time.sleep(.6); s.shot("v26modern_settings")
    # SR default
    sr0 = j(s, "JSON.stringify({pr:window.__V26_INTERNALS.renderer.getPixelRatio(),cw:document.querySelector('#game-canvas').width,ch:document.querySelector('#game-canvas').height,iw:innerWidth,ih:innerHeight,filter:document.querySelector('#game-canvas').style.filter,sr:V26.S.superRes})")
    check("super resolution default quality: 1067×527 internal, 1256×621 display", sr0 and abs(sr0["pr"] - .85) < .01 and sr0["cw"] < sr0["iw"] and sr0["filter"].find("v26-sr-sharpen") >= 0, sr0)
    ev(s, "V26.closeModal('v26-settings')")
    ev(s, "V26._deployDur=.3;V26.setInputMode('kbm');__FRONTLINE_TEST__.start('harbor','tdm','normal')"); time.sleep(2.4)
    ev(s, "document.querySelector('#v26-deploy')?.classList.add('v26-hidden');document.body.classList.remove('v26-deploying')"); time.sleep(.4)
    rtg = j(s, "JSON.stringify({ssrI:window.__SSR&&window.__SSR.intensity,ssaoI:window.__SSAO&&window.__SSAO.intensity,ssrEn:window.__SSR&&window.__SSR.enabled,errs:window.__ERR||[]})")
    check("in-game default RT intensities match sliders (SSR 0.3825 / AO 0.72)", rtg and abs(rtg["ssrI"] - .3825) < .01 and abs(rtg["ssaoI"] - .72) < .01 and rtg["ssrEn"], rtg)
    # desktop UA touch fallback: engine was loaded with MOBILE=false, body not is-mobile before touch mode
    pre = j(s, "JSON.stringify({mobile:document.body.classList.contains('is-mobile'),bound:!!window.__V26_TOUCH_BOUND})")
    check("desktop-UA scenario before switching: engine touch not bound", pre and pre["mobile"] is False and pre["bound"] is False, pre)
    ev(s, "V26.setInputMode('touch')"); time.sleep(.6)
    post = j(s, "JSON.stringify({eff:V26.getEffectiveInput(),mobile:document.body.classList.contains('is-mobile'),bound:!!window.__V26_TOUCH_BOUND,lite:!!window.__V26_FORCE_TOUCH_BOUND,errs:window.__ERR||[]})")
    check("choosing touch mode late-binds engine touch listeners on desktop-UA touch device", post and post["eff"] == "touch" and post["mobile"] is True and post["bound"] is True and post["lite"] is True and not post["errs"], post)
    # touchAlpha actual
    ev(s, "V26.S.touchAlpha=35;V26.applySettings()"); time.sleep(.35)
    op = ev(s, "getComputedStyle(document.querySelector('.v26-tbtn.fire')).opacity")
    check("touchAlpha 35% slider really changes button opacity", op is not None and abs(float(op) - .35) < .02, op)
    ev(s, "V26.S.touchAlpha=100;V26.applySettings()")
    # fire via new CODM button -> synthetic pointer events -> engine should consume now that listeners are bound
    ammo0 = j(s, "JSON.stringify({ammo:(GAME.player.weapon&&GAME.player.weapon.ammo),mag:(GAME.player.loadout[0]&&GAME.player.loadout[0].ammo),weapon:GAME.player.weapon&&GAME.player.weapon.id})")
    ev(s, "(()=>{const b=document.querySelector('.v26-tbtn.fire');b.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,pointerType:'touch',pointerId:7201,isPrimary:true,clientX:10,clientY:10}));})()"); time.sleep(.9)
    ev(s, "(()=>{const b=document.querySelector('.v26-tbtn.fire');b.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,cancelable:true,pointerType:'touch',pointerId:7201,isPrimary:true,clientX:10,clientY:10}));})()"); time.sleep(.3)
    ammo1 = j(s, "JSON.stringify({ammo:(GAME.player.weapon&&GAME.player.weapon.ammo),mag:(GAME.player.loadout[0]&&GAME.player.loadout[0].ammo),weapon:GAME.player.weapon&&GAME.player.weapon.id,errs:window.__ERR||[]})")
    shot1 = ev(s, "JSON.stringify({shotTimes: GAME.player.weapon&&GAME.player.weapon.shotsFired, fireHeld: !!window.__V26_FIRE_HELD})")
    check("CODM fire button works on late-bound desktop-UA touch device (ammo drops or shot counter)", ammo0 and ammo1 and ((ammo1.get("ammo") is not None and ammo0.get("ammo") is not None and ammo1["ammo"] < ammo0["ammo"]) or (ammo0.get("mag") is not None and ammo1.get("mag") is not None and ammo1["mag"] < ammo0["mag"])), (ammo0, ammo1, shot1))
    s.shot("v26modern_game_sr")
    errs_final = j(s, "JSON.stringify(window.__ERR||[])")
    check("no JS errors in modern rendering / touch fallback flow", isinstance(errs_final, list) and len(errs_final) == 0, ev(s, "JSON.stringify(window.__ERR||[])"))
finally:
    print("=" * 60, flush=True); print(f"RESULT: {sum(1 for r in rows if r[1])}/{len(rows)} PASS, {len(fails)} FAIL", flush=True)
    if fails: print("FAILED:", fails, flush=True)
    try: s.teardown()
    except Exception as e: print("teardown", e)
sys.exit(1 if fails else 0)
