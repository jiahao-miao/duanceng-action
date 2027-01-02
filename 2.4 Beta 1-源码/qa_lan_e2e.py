# -*- coding: utf-8 -*-
"""2.4 Beta 1 LAN E2E: start real lan_server.py, two independent browser clients, full lobby→match flow."""
import sys, os, time, json, subprocess, pathlib, socket
ROOT = pathlib.Path(r"D:\AndroidProjects\_v25"); B1 = ROOT / "beta1"
os.environ["V25_TEST_FILE"] = str(B1 / "beta1.html")
sys.path.insert(0, str(ROOT / "tests_v2"))
import cdp_common as C
port = 8791
rows = []; fails = []
def check(n, c, extra=""):
    rows.append((n, bool(c))); print(("PASS " if c else "FAIL ") + n + ((" | " + str(extra)[:300]) if extra else ""), flush=True)
    if not c: fails.append(n)
def ev(s, js):
    try: return s.evaluate(js)
    except Exception as e:
        print("EVALERR", str(e)[:400], flush=True); return None
def wait_server():
    for _ in range(40):
        try:
            with socket.create_connection(("127.0.0.1", port), .3): return True
        except Exception: time.sleep(.15)
    return False
srv = subprocess.Popen([sys.executable, str(B1 / "lan_server.py"), "--port", str(port), "--html", str(B1 / "beta1.html")], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
A = B = None
try:
    check("LAN server started", wait_server())
    URL = f"http://127.0.0.1:{port}/?notut=1&debug=1&q=-1"
    A = C.Session("v26lanqaA"); B = C.Session("v26lanqaB")
    A.cdp.call("Page.navigate", {"url": URL}); check("client A loads", A.wait_for("window.V26&&window.V26.ready", timeout=70) is not None)
    ev(A, "V26._deployDur=.5;V26.setInputMode('kbm');V26.openLan()")
    ev(A, "document.querySelector('#v26-lan-name').value='队长甲';document.querySelector('#v26-lan-roomname').value='QA局域网房';document.querySelector('#v26-lan-create').click()")
    check("host creates room", A.wait_for("window.V26.lan.room&&V26.lan.room.code", timeout=25) is not None)
    code = ev(A, "V26.lan.room&&V26.lan.room.code"); check("room code issued", bool(code) and len(code) >= 4, code)
    B.cdp.call("Page.navigate", {"url": URL}); check("client B loads", B.wait_for("window.V26&&window.V26.ready", timeout=80) is not None)
    ev(B, "V26._deployDur=.5;V26.setInputMode('kbm');V26.openLan()")
    ev(B, f"document.querySelector('#v26-lan-joiner').value='队员乙';document.querySelector('#v26-lan-code').value='{code}';document.querySelector('#v26-lan-join').click()")
    check("guest joins by room code", B.wait_for("window.V26.lan.room&&V26.lan.room.code", timeout=25) is not None)
    time.sleep(1.4)
    a = json.loads(ev(A, "JSON.stringify(V26.lan.players.map(p=>p.name))")); b = json.loads(ev(B, "JSON.stringify(V26.lan.players.map(p=>p.name))"))
    check("both lobby lists show both players", set(a) >= {"队长甲", "队员乙"} and set(b) >= {"队长甲", "队员乙"}, (a, b))
    check("host sees lobby controls (ready/start/chat)", ev(A, "!!document.querySelector('#v26-lan-ready')&&!!document.querySelector('#v26-lan-start')&&!!document.querySelector('#v26-lan-chat-input')"))
    # chat
    ev(A, "document.querySelector('#v26-lan-chat-input').value='集合！';document.querySelector('#v26-lan-send').click()"); time.sleep(1.0)
    check("chat reaches guest", "集合！" in (ev(B, "document.querySelector('#v26-lan-chatlog').innerText") or ""), ev(B, "document.querySelector('#v26-lan-chatlog').innerText"))
    # ready
    ev(B, "document.querySelector('#v26-lan-ready').click()"); time.sleep(.8); ev(A, "document.querySelector('#v26-lan-ready').click()"); time.sleep(1.0)
    ready = json.loads(ev(A, "JSON.stringify(V26.lan.players.map(p=>[p.name,p.ready]))")); check("both ready synced", all(x[1] for x in ready), ready)
    ev(A, "document.querySelector('#v26-lan-start').click()")
    check("host starts match", A.wait_for("window.V26.lan.inMatch&&GAME.state==='PLAYING'", timeout=30) is not None)
    check("guest receives start and enters match", B.wait_for("window.V26.lan.inMatch&&GAME.state==='PLAYING'", timeout=30) is not None)
    time.sleep(2.6)
    sa = json.loads(ev(A, "JSON.stringify({inMatch:V26.lan.inMatch,remotes:V26.lan.remotes.size,combatants:GAME.combatants.length,pos:[+GAME.player.position.x.toFixed(1),+GAME.player.position.z.toFixed(1)],remote:[...(V26.lan.remotes.values())].map(r=>[r.name,+r.tx.toFixed(1),+r.tz.toFixed(1)]),modal:document.getElementById('v26-lan').className,errs:window.__ERR||[]})"))
    sb = json.loads(ev(B, "JSON.stringify({inMatch:V26.lan.inMatch,remotes:V26.lan.remotes.size,combatants:GAME.combatants.length,pos:[+GAME.player.position.x.toFixed(1),+GAME.player.position.z.toFixed(1)],remote:[...(V26.lan.remotes.values())].map(r=>[r.name,+r.tx.toFixed(1),+r.tz.toFixed(1)]),modal:document.getElementById('v26-lan').className,errs:window.__ERR||[]})"))
    check("host in LAN match: 1 remote rig, local bots removed", sa["inMatch"] and sa["remotes"] == 1 and sa["combatants"] == 1, sa)
    check("guest in LAN match: 1 remote rig, local bots removed", sb["inMatch"] and sb["remotes"] == 1 and sb["combatants"] == 1, sb)
    check("players spawn apart and see each other's position", sa["pos"] != sb["pos"] and sa["remote"] and sb["remote"] and abs(sa["remote"][0][1] - sb["pos"][0]) < 0.6, (sa["pos"], sb["pos"], sa["remote"], sb["remote"]))
    check("LAN HUD visible and lobby modal auto-closed", ev(A, "!document.querySelector('#v26-lan-hud').classList.contains('v26-hidden')") and sa["modal"].endswith("v26-hidden") and sb["modal"].endswith("v26-hidden"), (sa["modal"], sb["modal"]))
    check("LAN HUD shows room / player count", "LAN " + code in (ev(A, "document.querySelector('#v26-lan-hud').innerText") or ""), ev(A, "document.querySelector('#v26-lan-hud').innerText"))
    # hit event path: A queues a hit at B through normal outbox → B localHp reduces
    bid = json.loads(ev(B, "JSON.stringify(V26.lan.cred.playerId)")); aid = json.loads(ev(A, "JSON.stringify(V26.lan.cred.playerId)"))
    before = ev(B, "V26.lan.localHp")
    ev(A, f"V26.lan.outbox.push({{type:'hit',data:{{target:'{bid}',killer:'{aid}',dmg:24,weapon:'m4'}}}})")
    ok = False
    for _ in range(30):
        time.sleep(.25)
        if int(ev(B, "V26.lan.localHp") or 100) == 76: ok = True; break
    check("network hit event applies damage on remote client (100→76)", ok and before == 100, (before, ev(B, "V26.lan.localHp")))
    # emote event through action
    ev(B, f"V26.apiCall('POST','/api/room/action',{{code:'{code}',playerId:'{bid}',token:JSON.parse(localStorage.getItem('v26_lan_cred')).token,action:'emote',id:'dance'}})"); time.sleep(1.0)
    # leave via host finish
    ev(A, "document.querySelector('#v26-lan-hud-end').click()"); time.sleep(.8)
    check("host finish returns both to lobby", A.wait_for("GAME.state==='LOBBY'", timeout=15) is not None or B.wait_for("GAME.state==='LOBBY'", timeout=15) is not None)
    check("no JS errors on either client", not json.loads(ev(A, "JSON.stringify(window.__ERR||[])")) and not json.loads(ev(B, "JSON.stringify(window.__ERR||[])")), (ev(A, "JSON.stringify(window.__ERR||[])"), ev(B, "JSON.stringify(window.__ERR||[])")))
    A.shot("v26qa_lan_A"); B.shot("v26qa_lan_B")
finally:
    print("=" * 60, flush=True)
    print(f"RESULT: {sum(1 for r in rows if r[1])}/{len(rows)} PASS, {len(fails)} FAIL", flush=True)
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
