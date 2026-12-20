#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""《断层行动》v2.2：9 个模式真实 Chrome headless 验证脚本（CDP，仅标准库）。

用法：
  python _dev/test_v22_modes.py              # 运行全部 9 个模式
  python _dev/test_v22_modes.py snd ffa      # 只跑指定模式

覆盖：
  * 真实点击 .mode-btn[id] → 点 #deploy-btn，检查 GAME.state==='PLAYING'、
    GAME.getMode()、#mode-label、#scoreboard-mode、扩展 HUD；
  * 用页面自带的 ?debug=1 调试 API advance(5s) 推进模拟，确认没有帧级/规则异常；
  * 分模式规则冒烟：snd 装包→引信→回合得分→第二回合；ffa 25 杀结算比分；
    gungame 2 杀换枪→全武器循环；hardpoint 占点得分→轮换；killconfirmed
    敌牌/我牌颜色、bot 目标与敌方确认得分（@V22-MODES 回归）。

产物：_dev/v22-modes-evidence/report.json + 每个模式一张 screenshot。
"""
import base64
import datetime
import hashlib
import json
import os
import pathlib
import secrets
import shutil
import socket
import struct
import subprocess
import sys
import tempfile
import time
import urllib.parse
import urllib.request

sys.stdout.reconfigure(encoding="utf-8", errors="replace")
DEV = pathlib.Path(__file__).resolve().parent
ROOT = DEV.parent
HARNESS = DEV / "v22_modes_harness.html"
OUT = DEV / "v22-modes-evidence"
CHROME = pathlib.Path(r"C:\Program Files\Google\Chrome\Application\chrome.exe")
ALL_MODES = ["tdm", "domination", "zombie", "training", "snd", "ffa", "gungame", "hardpoint", "killconfirmed"]
LABELS = {
    "tdm": "团队死斗", "domination": "据点争夺", "zombie": "僵尸尸潮", "training": "单人训练",
    "snd": "搜索与摧毁", "ffa": "自由混战", "gungame": "枪战升级", "hardpoint": "硬点", "killconfirmed": "击杀确认",
}


class WS:
    def __init__(self, host, port, path):
        self.sock = socket.create_connection((host, port), timeout=30)
        self.f = self.sock.makefile("rb")
        key = base64.b64encode(secrets.token_bytes(16)).decode()
        req = (
            f"GET {path} HTTP/1.1\r\nHost: {host}:{port}\r\nUpgrade: websocket\r\n"
            "Connection: Upgrade\r\n"
            f"Sec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n"
            "Origin: http://localhost\r\n\r\n"
        )
        self.sock.sendall(req.encode())
        status = self.f.readline()
        if b"101" not in status:
            raise RuntimeError(f"websocket handshake failed: {status!r}")
        while self.f.readline() not in (b"\r\n", b""):
            pass
        self.buf = bytearray()

    def send(self, text):
        data = text.encode("utf-8")
        header = bytearray([0x81])
        n = len(data)
        if n < 126:
            header.append(0x80 | n)
        elif n < 65536:
            header.append(0x80 | 126)
            header += struct.pack(">H", n)
        else:
            header.append(0x80 | 127)
            header += struct.pack(">Q", n)
        mask = secrets.token_bytes(4)
        header += mask
        self.sock.sendall(bytes(header) + bytes(b ^ mask[i % 4] for i, b in enumerate(data)))

    def _read_n(self, n):
        while len(self.buf) < n:
            chunk = self.sock.recv(max(4096, n - len(self.buf)))
            if not chunk:
                raise EOFError("websocket closed")
            self.buf += chunk
        out = bytes(self.buf[:n])
        del self.buf[:n]
        return out

    def recv(self):
        payload = bytearray()
        while True:
            b1, b2 = self._read_n(2)
            fin = b1 & 0x80
            opcode = b1 & 0x0F
            masked = b2 & 0x80
            n = b2 & 0x7F
            if n == 126:
                n = struct.unpack(">H", self._read_n(2))[0]
            elif n == 127:
                n = struct.unpack(">Q", self._read_n(8))[0]
            mask = self._read_n(4) if masked else None
            chunk = self._read_n(n)
            if mask:
                chunk = bytes(b ^ mask[i % 4] for i, b in enumerate(chunk))
            if opcode == 0x9:  # ping -> pong
                hdr = bytearray([0x8A, 0x80 | len(chunk)]) + secrets.token_bytes(4)
                mk = hdr[-4:]
                self.sock.sendall(bytes(hdr) + bytes(b ^ mk[i % 4] for i, b in enumerate(chunk)))
                continue
            if opcode == 0x8:
                raise EOFError("websocket close frame")
            if opcode in (0x1, 0x2):
                payload = bytearray(chunk)
            elif opcode == 0x0:
                payload += chunk
            if fin:
                return payload.decode("utf-8", "replace")

    def close(self):
        try:
            self.sock.close()
        except Exception:
            pass


class CDP:
    def __init__(self, ws_url):
        u = urllib.parse.urlsplit(ws_url)
        self.ws = WS(u.hostname, u.port, u.path + ("?" + u.query if u.query else ""))
        self.id = 0
        self.events = []

    def call(self, method, params=None, timeout=30):
        self.id += 1
        mid = self.id
        self.ws.sock.settimeout(timeout)
        self.ws.send(json.dumps({"id": mid, "method": method, "params": params or {}}))
        while True:
            msg = json.loads(self.ws.recv())
            if msg.get("id") == mid:
                if "error" in msg:
                    raise RuntimeError(f"CDP {method}: {msg['error']}")
                return msg.get("result", {})
            self.events.append(msg)

    def evaluate(self, expression, timeout=30, user_gesture=False):
        r = self.call(
            "Runtime.evaluate",
            {"expression": expression, "returnByValue": True, "awaitPromise": True, "userGesture": user_gesture},
            timeout=timeout,
        )
        if "exceptionDetails" in r:
            d = r["exceptionDetails"]
            desc = (d.get("exception") or {}).get("description", d.get("text"))
            raise RuntimeError("JS exception: " + str(desc)[:2000])
        return r.get("result", {}).get("value")

    def drain(self, timeout=0.2):
        self.ws.sock.settimeout(timeout)
        try:
            while True:
                msg = json.loads(self.ws.recv())
                if "id" not in msg:
                    self.events.append(msg)
        except (socket.timeout, TimeoutError):
            pass
        except Exception:
            pass
        self.ws.sock.settimeout(30)


def launch_chrome(profile, log_path):
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    port = s.getsockname()[1]
    s.close()
    log = open(log_path, "wb")
    args = [
        str(CHROME), "--headless=new", "--disable-gpu", "--enable-unsafe-swiftshader",
        "--allow-file-access-from-files", "--autoplay-policy=no-user-gesture-required", "--mute-audio",
        "--no-first-run", "--no-default-browser-check", "--disable-background-networking",
        "--disable-component-update", "--disable-sync", "--disable-background-timer-throttling",
        "--disable-renderer-backgrounding", "--window-size=1280,720",
        f"--remote-debugging-port={port}", "--remote-allow-origins=*",
        f"--user-data-dir={profile}", "about:blank",
    ]
    p = subprocess.Popen(args, stdout=log, stderr=log)
    deadline = time.time() + 25
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{port}/json/list", timeout=2) as r:
                targets = json.loads(r.read().decode("utf-8"))
            pages = [t for t in targets if t.get("type") == "page"]
            if pages:
                return p, pages[0], log
        except Exception:
            time.sleep(0.2)
    raise RuntimeError(f"Chrome DevTools endpoint not ready (port {port})")


def kill_tree(p):
    try:
        subprocess.run(["taskkill", "/PID", str(p.pid), "/T", "/F"], capture_output=True, timeout=15)
        p.wait(timeout=8)
    except Exception:
        try:
            p.kill()
        except Exception:
            pass


def page_errors(events):
    errs = []
    for ev in events:
        m = ev.get("method")
        if m == "Runtime.exceptionThrown":
            d = ev["params"].get("exceptionDetails", {})
            errs.append("EXC " + str((d.get("exception") or {}).get("description", d.get("text")))[:800])
        elif m == "Runtime.consoleAPICalled" and ev["params"].get("type") in ("error", "assert"):
            args = [a.get("value", a.get("description", "")) for a in ev["params"].get("args", [])]
            errs.append("CONSOLE " + " ".join(str(x) for x in args)[:800])
    return errs


def browser_log_entries(events):
    """Browser-level Log entries (not page console.error / uncaught exceptions)."""
    out = []
    for ev in events:
        if ev.get("method") == "Log.entryAdded":
            e = ev["params"]["entry"]
            out.append({"level": e.get("level"), "source": e.get("source"), "text": str(e.get("text", ""))[:800]})
    return out


def eval_in_game(cdp, body, timeout=120):
    expr = (
        "(()=>{const w=document.getElementById('f').contentWindow;"
        "const G=w.GAME;const d=document.getElementById('f').contentDocument;" + body + "})()"
    )
    return cdp.evaluate(expr, timeout=timeout)


GENERIC_JS = r"""
const T=w.__FRONTLINE_TEST__;
T.god(true);
T.advance(5);
const s=T.snapshot();
return {
  state:G.state, mode:G.getMode(), time:+G.match.time.toFixed(2), scores:G.match.scores.slice(),
  extHud:(d.getElementById('ext-obj')||{}).innerText||null,
  ally:(d.getElementById('ally-score')||{}).textContent, enemy:(d.getElementById('enemy-score')||{}).textContent,
  combatants:G.combatants.length, aliveBots:G.combatants.filter(c=>!c.isPlayer&&c.alive).length,
  playerAlive:!!(G.player&&G.player.alive), playerHp:G.player&&+G.player.hp.toFixed(1),
  zombies:G.combatants.filter(c=>c.role==='zombie'&&c.alive).length, zombieWave:G.match.wave,
  zones:(G.zones||[]).map(z=>({id:z.id,owner:z.owner,active:!!(z.group&&z.group.userData&&z.group.userData.activePoint)})),
  pickups:(G.pickups||[]).map(p=>({id:p.id,type:p.type,label:p.label||null,color:p.color||null})),
  snapState:s.state, snapMode:s.mode
};
"""

RULES = {}
RULES["snd"] = r"""
const T=w.__FRONTLINE_TEST__;
const out={};
T.advance(10.2);
out.phaseAfterPrep=d.getElementById('ext-snd-phase')?.textContent;
let z=G.zones.find(z=>z.group&&z.group.userData&&z.group.userData.sndSite);
out.site=z?z.id:null;
if(!z) return {error:'no snd site'};
T.teleport(z.x,z.z);
T.advance(0.2);
out.phasePlanting=d.getElementById('ext-snd-phase')?.textContent;
T.advance(3.0);
out.phasePlanted=d.getElementById('ext-snd-phase')?.textContent;
out.timeLeftAfterPlant=+G.match.timeLeft.toFixed(1);
T.clearBots();
T.advance(40.2);
out.scoresAfterFuse=G.match.scores.slice();
out.stateAfterFuse=G.state;
out.roundAfterFuse=d.getElementById('ext-snd-title')?.textContent;
out.phaseAfterFuse=d.getElementById('ext-snd-phase')?.textContent;
T.advance(4.0);
out.roundAfterIntermission=d.getElementById('ext-snd-title')?.textContent;
out.phaseAfterIntermission=d.getElementById('ext-snd-phase')?.textContent;
out.aliveAfterReset=G.combatants.filter(c=>c.alive).length;
return out;
"""
RULES["ffa"] = r"""
const T=w.__FRONTLINE_TEST__;
const out={};
G.player.kills=24;
const e=G.combatants.find(c=>c.team===1&&c.alive);
if(!e) return {error:'no alive enemy'};
e.spawnProtect=0;
G.damage(e,999,G.player,false,'m4');
T.advance(0.2);
out.kills=G.player.kills;
out.state=G.state;
out.title=d.getElementById('result-title')?.textContent;
out.desc=d.getElementById('result-desc')?.textContent;
out.scores=G.match.scores.slice();
out.resultAlly=d.getElementById('result-ally')?.textContent;
out.resultKills=d.getElementById('result-kills')?.textContent;
return out;
"""
RULES["gungame"] = r"""
const T=w.__FRONTLINE_TEST__;
const out={};
let e=G.combatants.find(c=>c.team===1&&c.alive); if(!e)return {error:'no enemy 1'};
e.spawnProtect=0; G.damage(e,999,G.player,false,G.player.weapon.id);
out.weaponAfter1=G.player.weapon.id;
e=G.combatants.find(c=>c.team===1&&c.alive); if(!e)return {error:'no enemy 2'};
e.spawnProtect=0; G.damage(e,999,G.player,false,G.player.weapon.id);
out.weaponAfter2=G.player.weapon.id;
out.hudAfter2=d.getElementById('ext-obj')?.innerText||null;
out.volleys=[];
for(let i=0;i<8&&G.state==='PLAYING';i++){
  T.killEnemies();
  out.volleys.push({i,state:G.state,weapon:G.player.weapon.id,kills:G.player.kills,title:(d.getElementById('ext-obj')?.innerText||'').split('\n')[0]||null});
  if(G.state!=='PLAYING') break;
  T.advance(5.5);
}
out.finalState=G.state; out.finalKills=G.player.kills;
out.resultTitle=d.getElementById('result-title')?.textContent;
return out;
"""
RULES["hardpoint"] = r"""
const T=w.__FRONTLINE_TEST__;
const out={};
T.advance(0.3);
let z=G.zones.find(z=>z.group&&z.group.userData&&z.group.userData.activePoint===true);
out.activeBefore=z?z.id:null;
if(!z)return {error:'no active zone'};
T.teleport(z.x,z.z);
out.dist=+Math.hypot(G.player.position.x-z.x,G.player.position.z-z.z).toFixed(2);
T.advance(6.5);
out.scoresAfterStand=G.match.scores.slice();
out.hudAfterStand=d.getElementById('ext-obj')?.innerText||null;
out.allyAfterStand=d.getElementById('ally-score')?.textContent;
T.advance(40.0);
out.activeAfter=(G.zones.find(z=>z.group&&z.group.userData&&z.group.userData.activePoint===true)||{}).id||null;
out.scoresAfterRotate=G.match.scores.slice();
out.hudAfterRotate=d.getElementById('ext-obj')?.innerText||null;
out.colors=G.zones.map(z=>z.ring.material.color.getHex().toString(16));
return out;
"""
RULES["killconfirmed"] = r"""
const T=w.__FRONTLINE_TEST__;
const out={};
T.start('harbor','killconfirmed','normal');
T.god(true);
T.advance(2.2);
// 1) 玩家击杀 team1：掉红牌；修复后 team1 bot 不应再追红牌。
let e=G.combatants.find(c=>c.team===1&&c.alive); if(!e)return {error:'no enemy'};
e.spawnProtect=0; G.damage(e,999,G.player,false,'m4');
out.redColors=G.pickups.filter(p=>p.type==='custom').map(p=>p.color.toString(16));
T.advance(3.2);
out.redTargets=[...G.combatants].filter(b=>b.team===1&&b.extTactics&&b.extTactics.modePickup&&b.extTactics.modePickup.color===0xff655f).length;
out.scoresAfterRed=G.match.scores.slice();
out.hudAfterRed=d.getElementById('ext-kc-sub')?.textContent||null;
out.redPickupsAfterWait=G.pickups.filter(p=>p.type==='custom'&&p.color===0xff655f).length;
// 2) team1 击杀 team0 友军：掉蓝牌；team1 bot 应把它当作目标。
const f=G.combatants.find(c=>c.team===0&&!c.isPlayer&&c.alive);
const k=G.combatants.find(c=>c.team===1&&c.alive);
if(!f||!k)return {error:'no ally or killer',out};
f.spawnProtect=0; k.spawnProtect=0; G.damage(f,999,k,false,'m4');
out.colorsAfterAllyKill=G.pickups.filter(p=>p.type==='custom').map(p=>p.color.toString(16));
T.advance(1.2);
out.blueTargets=[...G.combatants].filter(b=>b.team===1&&b.extTactics&&b.extTactics.modePickup&&b.extTactics.modePickup.color===0x78c8ff).length;
out.redTargetsAfterBlue=[...G.combatants].filter(b=>b.team===1&&b.extTactics&&b.extTactics.modePickup&&b.extTactics.modePickup.color===0xff655f).length;
// 3) 把一名 team1 bot 放到蓝牌 0.5m，推进一拍：应走 onPick(bot) → scores[1]+1。
const b=G.combatants.find(c=>c.team===1&&!c.isPlayer&&c.alive);
const tag=G.pickups.find(p=>p.type==='custom'&&p.color===0x78c8ff);
if(!b||!tag)return {error:'no bot/tag',out};
b.position.set(tag.root.position.x+0.5,0,tag.root.position.z);
if(b.root)b.root.position.copy(b.position);
b.target=null; b.decision=999; if(!b.extTactics)b.extTactics={}; b.extTactics.modeTick=0;
T.advance(0.05);
out.scoresAfterBotPick=G.match.scores.slice();
out.hudAfterBotPick=d.getElementById('ext-kc-sub')?.textContent||null;
out.customsAfterBotPick=G.pickups.filter(p=>p.type==='custom').map(p=>({color:p.color.toString(16),hasParent:!!p.root.parent}));
return out;
"""


def rule_checks(mode, r):
    """Return (failed_check_names, evidence_note) for the rule smoke result."""
    bad = []
    if not isinstance(r, dict) or r.get("error"):
        return ["rule_script_error"]
    if mode == "snd":
        if r.get("phaseAfterPrep") != "摧毁目标": bad.append("snd_prep_to_bomb")
        if "装包中" not in str(r.get("phasePlanting")): bad.append("snd_plant_progress")
        if "炸弹已安放" not in str(r.get("phasePlanted")): bad.append("snd_planted")
        if not (r.get("scoresAfterFuse") and r["scoresAfterFuse"][0] >= 1): bad.append("snd_round_score")
        if r.get("stateAfterFuse") != "PLAYING": bad.append("snd_state_after_round")
        if "回合 2/7" not in str(r.get("roundAfterIntermission")): bad.append("snd_round2")
        if r.get("phaseAfterIntermission") != "准备阶段": bad.append("snd_round2_phase")
    elif mode == "ffa":
        if r.get("state") != "RESULT": bad.append("ffa_state_result")
        if r.get("title") != "目标达成": bad.append("ffa_result_title")
        if not (r.get("scores") and r["scores"][0] == 25): bad.append("ffa_final_score")
        if r.get("resultAlly") != "25": bad.append("ffa_result_ally")
    elif mode == "gungame":
        if r.get("weaponAfter1") != "m4": bad.append("gungame_gun_after_1")
        if r.get("weaponAfter2") != "ak": bad.append("gungame_gun_after_2")
        if "阶段 2/14" not in str(r.get("hudAfter2")): bad.append("gungame_stage2_hud")
        if r.get("finalState") != "RESULT": bad.append("gungame_result_state")
        if r.get("resultTitle") != "目标达成": bad.append("gungame_result_title")
    elif mode == "hardpoint":
        if r.get("activeBefore") != "A": bad.append("hardpoint_initial_zone")
        if not (r.get("scoresAfterStand") and r["scoresAfterStand"][0] >= 3): bad.append("hardpoint_score")
        if r.get("activeAfter") != "B": bad.append("hardpoint_rotation")
        if "据点 B" not in str(r.get("hudAfterRotate")): bad.append("hardpoint_hud_rotation")
    elif mode == "killconfirmed":
        if r.get("redColors") != ["ff655f"]: bad.append("kc_red_tag_color")
        if r.get("redTargets") != 0: bad.append("kc_bots_still_chase_red")
        if r.get("redPickupsAfterWait") != 1: bad.append("kc_red_not_denied")
        if r.get("scoresAfterRed") != [0, 0]: bad.append("kc_no_free_score_on_red")
        if not (r.get("blueTargets", 0) >= 1): bad.append("kc_bots_target_blue")
        if r.get("redTargetsAfterBlue") != 0: bad.append("kc_red_targets_after_blue")
        if not (r.get("scoresAfterBotPick") and r["scoresAfterBotPick"][1] >= 1): bad.append("kc_bot_scores_enemy")
        if "敌确认 1" not in str(r.get("hudAfterBotPick")): bad.append("kc_bot_score_hud")
    else:
        if not r: bad.append("generic_rule_empty")
    return bad


def run_mode(mode):
    rec = {"mode": mode, "started": time.time(), "checks_failed": []}
    profile = tempfile.mkdtemp(prefix="v22modes-", dir=str(DEV))
    log = None
    p = None
    cdp = None
    try:
        p, page, log = launch_chrome(profile, OUT / f"chrome-{mode}.log")
        cdp = CDP(page["webSocketDebuggerUrl"])
        cdp.call("Runtime.enable")
        cdp.call("Log.enable")
        cdp.call("Page.enable")
        url = HARNESS.as_uri() + "?mode=" + urllib.parse.quote(mode)
        cdp.call("Page.navigate", {"url": url})
        deadline = time.time() + 55
        ready = False
        while time.time() < deadline:
            try:
                if cdp.evaluate("document.title === " + json.dumps("DONE " + mode)):
                    ready = True
                    break
            except Exception:
                pass
            time.sleep(0.3)
        if not ready:
            raise TimeoutError("harness did not reach DONE within 55s")
        startup = cdp.evaluate("JSON.parse(document.getElementById('result').textContent)")
        rec["startup"] = startup
        pre = startup.get("pre") or {}
        checks = {
            "harness_done": bool(startup.get("done")),
            "no_harness_fatal": not startup.get("fatal"),
            "nine_buttons": pre.get("modeCount") == 9 and bool(pre.get("btnFound")),
            "click_sets_mode": pre.get("afterClickMode") == mode and pre.get("afterClickActive") is True,
            "state_playing": startup.get("state") == "PLAYING",
            "getMode_matches": startup.get("getMode") == mode,
            "match_mode_matches": (startup.get("match") or {}).get("mode") == mode,
            "mode_label": startup.get("modeLabel") == LABELS[mode] and startup.get("scoreboardMode") == LABELS[mode],
            "debug_api": startup.get("debugAPI") is True,
            "no_harness_js_errors": not startup.get("errors"),
        }
        for k, ok in checks.items():
            if not ok:
                rec["checks_failed"].append("startup:" + k)

        rec["gameplay"] = eval_in_game(cdp, GENERIC_JS)
        gp = rec["gameplay"]
        if gp.get("state") != "PLAYING":
            rec["checks_failed"].append("gameplay:state_after_advance")
        if gp.get("mode") != mode:
            rec["checks_failed"].append("gameplay:mode_after_advance")
        if gp.get("zombieWave", 0) and mode != "zombie":
            pass
        # Screenshot against the real running game after 5s deterministic play.
        time.sleep(0.2)
        shot = cdp.call("Page.captureScreenshot", {"format": "png"}, timeout=25)
        (OUT / f"{mode}.png").write_bytes(base64.b64decode(shot["data"]))

        if mode in RULES:
            try:
                rules = eval_in_game(cdp, RULES[mode], timeout=180)
                rec["rules"] = rules
                bad = rule_checks(mode, rules)
                for b in bad:
                    rec["checks_failed"].append("rule:" + b)
            except Exception as e:
                rec["rule_error"] = repr(e)
                rec["checks_failed"].append("rule:exception")
        cdp.drain(0.3)
        rec["page_errors"] = page_errors(cdp.events)
        rec["browser_log_entries"] = browser_log_entries(cdp.events)
        if rec["page_errors"]:
            rec["checks_failed"].append("page_errors")
        rec["ok"] = not rec["checks_failed"]
        return rec
    except Exception as e:
        rec["fatal"] = repr(e)
        rec["checks_failed"].append("fatal")
        rec["ok"] = False
        if cdp:
            try:
                cdp.drain(0.2)
                rec["page_errors"] = page_errors(cdp.events)
            except Exception:
                pass
        return rec
    finally:
        rec["elapsed_s"] = round(time.time() - rec["started"], 1)
        if cdp:
            try:
                cdp.ws.close()
            except Exception:
                pass
        if p:
            kill_tree(p)
        if log:
            try:
                log.close()
            except Exception:
                pass
        shutil.rmtree(profile, ignore_errors=True)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    modes = sys.argv[1:] or ALL_MODES
    bad = [m for m in modes if m not in ALL_MODES]
    if bad:
        print("unknown modes:", bad)
        return 2
    if not CHROME.is_file():
        print("Chrome not found:", CHROME)
        return 2
    report = {
        "generated_at": datetime.datetime.now().isoformat(timespec="seconds"),
        "source_sha256": hashlib.sha256((ROOT / "app" / "src" / "main" / "assets" / "index.html").read_bytes()).hexdigest(),
        "chrome": str(CHROME),
        "harness": str(HARNESS),
        "modes": {},
    }
    report_path = OUT / "report.json"
    if set(modes) != set(ALL_MODES) and report_path.exists():
        try:
            old = json.loads(report_path.read_text(encoding="utf-8"))
            if old.get("source_sha256") == report["source_sha256"] and old.get("harness") == report["harness"]:
                report["modes"] = old.get("modes", {})
        except Exception:
            pass
    for mode in modes:
        t0 = time.time()
        print(f"[RUN] {mode} ...", flush=True)
        rec = run_mode(mode)
        report["modes"][mode] = rec
        st = (rec.get("startup") or {})
        gp = rec.get("gameplay") or {}
        errs = rec.get("page_errors") or []
        print(
            f"[{'PASS' if rec.get('ok') else 'FAIL'}] {mode}: startup.state={st.get('state')} "
            f"getMode={st.get('getMode')} label={ascii(st.get('modeLabel'))} "
            f"advance.state={gp.get('state')} time={gp.get('time')} page_errors={len(errs)} "
            f"failed={rec.get('checks_failed')} ({round(time.time()-t0,1)}s)",
            flush=True,
        )
        report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    failed = [m for m in modes if not report["modes"][m].get("ok")]
    print(f"[SUMMARY] {len(modes)-len(failed)}/{len(modes)} passed; failed={failed}")
    print("report:", report_path)
    return 0 if not failed else 1


if __name__ == "__main__":
    sys.exit(main())
