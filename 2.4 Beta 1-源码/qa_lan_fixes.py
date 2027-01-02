# -*- coding: utf-8 -*-
"""2.4 Beta 1 LAN fixes QA: rematch in same room + non-host leaving mid-match returns lobby."""
import sys, os, time, json, subprocess, socket, pathlib
ROOT = pathlib.Path(r"D:\AndroidProjects\_v25"); B1 = ROOT / "beta1"; os.environ["V25_TEST_FILE"] = str(B1 / "beta1.html")
sys.path.insert(0, str(ROOT / "tests_v2")); import cdp_common as C
port = 8793; rows = []; fails = []
def check(n, c, extra=""):
    rows.append((n, bool(c))); print(("PASS " if c else "FAIL ") + n + ((" | " + str(extra)[:260]) if extra else ""), flush=True)
    if not c: fails.append(n)
def ev(s, js):
    try: return s.evaluate(js)
    except Exception as e: print("EVALERR", str(e)[:400], flush=True); return None
def J(s, js):
    try: return json.loads(ev(s, js))
    except Exception: return None
srv = subprocess.Popen([sys.executable, str(B1 / "lan_server.py"), "--port", str(port), "--html", str(B1 / "beta1.html")], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
A = B = None
try:
    for _ in range(30):
        try:
            with socket.create_connection(("127.0.0.1", port), .3): break
        except Exception: time.sleep(.15)
    URL = f"http://127.0.0.1:{port}/?notut=1&debug=1&q=-1"
    A = C.Session("v26lanfixA"); B = C.Session("v26lanfixB")
    A.cdp.call("Page.navigate", {"url": URL}); check("A loads", A.wait_for("window.V26&&window.V26.ready", timeout=70) is not None)
    ev(A, "V26._deployDur=.4;V26.setInputMode('kbm');V26.openLan()")
    ev(A, "document.querySelector('#v26-lan-name').value='房主甲';document.querySelector('#v26-lan-roomname').value='重赛测试房';document.querySelector('#v26-lan-create').click()")
    check("A creates room", A.wait_for("window.V26.lan.room&&V26.lan.room.code", timeout=25) is not None)
    code = ev(A, "V26.lan.room.code")
    B.cdp.call("Page.navigate", {"url": URL}); check("B loads", B.wait_for("window.V26&&window.V26.ready", timeout=70) is not None)
    ev(B, "V26._deployDur=.4;V26.setInputMode('kbm');V26.openLan()")
    ev(B, f"document.querySelector('#v26-lan-joiner').value='队员乙';document.querySelector('#v26-lan-code').value='{code}';document.querySelector('#v26-lan-join').click()")
    check("B joins", B.wait_for("window.V26.lan.room&&V26.lan.room.code", timeout=25) is not None); time.sleep(.8)
    ev(B, "document.querySelector('#v26-lan-ready').click()"); time.sleep(.6); ev(A, "document.querySelector('#v26-lan-ready').click()"); time.sleep(.8)
    ev(A, "document.querySelector('#v26-lan-start').click()")
    check("first match starts on both", A.wait_for("V26.lan.inMatch&&GAME.state==='PLAYING'", timeout=25) is not None and B.wait_for("V26.lan.inMatch&&GAME.state==='PLAYING'", timeout=25) is not None); time.sleep(1.5)
    # finish
    ev(A, "document.querySelector('#v26-lan-hud-end').click()")
    check("finish returns both to lobby", A.wait_for("GAME.state==='LOBBY'", timeout=15) is not None and B.wait_for("GAME.state==='LOBBY'", timeout=15) is not None); time.sleep(1)
    st = J(A, "JSON.stringify({state:V26.lan.room&&V26.lan.room.state, inMatch:V26.lan.inMatch, players:V26.lan.players.length, errs:window.__ERR||[]})")
    check("room remains ended with both players after finish", st and st["state"] == "ended" and not st["inMatch"] and st["players"] == 2 and not st["errs"], st)
    # reopen modal and click rematch
    ev(A, "V26.openLan()"); time.sleep(.6)
    has = ev(A, "!!document.querySelector('#v26-lan-rematch')")
    check("host sees 再来一局 button after match ends", has is True, has)
    ev(A, "document.querySelector('#v26-lan-rematch')?.click()"); time.sleep(.8)
    st2 = J(A, "JSON.stringify({state:V26.lan.room&&V26.lan.room.state, startBtn:!!document.querySelector('#v26-lan-start'), rematchBtn:!!document.querySelector('#v26-lan-rematch'), errs:window.__ERR||[]})")
    if st2 and st2.get("startBtn"): ev(A, "document.querySelector('#v26-lan-start').click()")
    elif st2 and st2.get("rematchBtn"): ev(A, "document.querySelector('#v26-lan-rematch').click()")
    okA = A.wait_for("V26.lan.inMatch&&GAME.state==='PLAYING'", timeout=25) is not None
    okB = B.wait_for("V26.lan.inMatch&&GAME.state==='PLAYING'", timeout=25) is not None
    check("rematch starts a second match in the same room on both clients", okA and okB, st2); time.sleep(1.5)
    check("rematch second match has both remote rigs", J(A, "JSON.stringify({r:V26.lan.remotes.size,c:GAME.combatants.length,errs:window.__ERR||[]})").get("r") == 1 and J(B, "JSON.stringify({r:V26.lan.remotes.size,c:GAME.combatants.length,errs:window.__ERR||[]})").get("r") == 1)
    # non-host clicks HUD 结束 -> should leave room AND return to lobby (not stuck in PLAYING)
    ev(B, "document.querySelector('#v26-lan-hud-end').click()")
    check("non-host leaves mid-match and returns to lobby", B.wait_for("GAME.state==='LOBBY'&&!window.V26.lan.room", timeout=20) is not None)
    sb = J(B, "JSON.stringify({state:GAME.state,room:!!V26.lan.room,inMatch:V26.lan.inMatch,setupVisible:!document.querySelector('#v26-lan-setup').classList.contains('v26-hidden'),errs:window.__ERR||[]})")
    check("non-host leave cleans LAN state and shows setup", sb and sb["state"] == "LOBBY" and not sb["room"] and not sb["inMatch"] and sb["errs"] == [], sb)
    time.sleep(.8)
    sa = J(A, "JSON.stringify({remotes:V26.lan.remotes.size,players:V26.lan.players.map(p=>p.name),state:GAME.state,errs:window.__ERR||[]})")
    check("host remains in match and sees guest gone", sa and sa["remotes"] == 0 and "队员乙" not in sa["players"] and sa["state"] == "PLAYING" and not sa["errs"], sa)
    ev(A, "document.querySelector('#v26-lan-hud-end').click()"); time.sleep(.8)
    check("host can end remaining match and return lobby", A.wait_for("GAME.state==='LOBBY'", timeout=15) is not None)
    check("no JS errors on A/B", J(A, "JSON.stringify(window.__ERR||[])") == [] and J(B, "JSON.stringify(window.__ERR||[])") == [])
finally:
    print("=" * 60, flush=True); print(f"RESULT: {sum(1 for r in rows if r[1])}/{len(rows)} PASS, {len(fails)} FAIL", flush=True)
    if fails: print("FAILED:", fails, flush=True)
    for s in (A, B):
        if s:
            try: s.teardown()
            except Exception: pass
    try: srv.terminate(); srv.wait(timeout=5)
    except Exception:
        try: srv.kill()
        except Exception: pass
sys.exit(1 if fails else 0)
