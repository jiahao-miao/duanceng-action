#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""断层行动 2.4 Beta 1 · lan_server.py 自测。

仅使用 Python 3 标准库：
    * 在 127.0.0.1 的随机空闲端口以子进程方式启动真实服务器（--clean-interval/--idle-timeout 调小以便测清理）
    * 多个 HTTP 客户端走真实 HTTP 请求：create / join / sync / action / leave
    * 逐项打印 [PASS]/[FAIL]，完整输出同时写入 lan_selftest.log，任何 FAIL 都会以非零码退出

直接运行:
    python lan_selftest.py
"""

from __future__ import annotations

import http.client
import json
import os
import re
import socket
import subprocess
import sys
import threading
import time
import traceback
from pathlib import Path

HERE = Path(__file__).resolve().parent
SERVER = HERE / "lan_server.py"
LOG_PATH = HERE / "lan_selftest.log"

# 服务器默认值是 30s / 90s；自测调小到 0.25s / 2.5s，逻辑完全相同
IDLE_TIMEOUT = 2.5
CLEAN_INTERVAL = 0.25

REQUIRED_PLAYER_KEYS = {
    "id", "name", "team", "ready", "skin", "loadout", "pos", "yaw", "pitch",
    "pose", "hp", "kills", "deaths", "score", "joinedAt", "lastSeen",
}


# ---------------------------------------------------------------------------
# 输出 / 断言
# ---------------------------------------------------------------------------
class Reporter:
    def __init__(self, log_path):
        self.log_path = Path(log_path)
        self._fh = open(self.log_path, "w", encoding="utf-8", newline="\n")
        self.passed = 0
        self.failed = 0

    def line(self, text=""):
        try:
            print(text, flush=True)
        except UnicodeEncodeError:
            enc = sys.stdout.encoding or "utf-8"
            print(text.encode(enc, "replace").decode(enc, "replace"), flush=True)
        self._fh.write(text + "\n")
        self._fh.flush()

    def section(self, title):
        self.line("")
        self.line("== %s ==" % title)

    def check(self, name, cond, fail_detail=""):
        if cond:
            self.passed += 1
            self.line("[PASS] " + name)
        else:
            self.failed += 1
            detail = str(fail_detail)
            self.line("[FAIL] " + name + ((" — " + detail) if detail else ""))
        return bool(cond)

    def note(self, text):
        self.line("       " + text)

    def close(self):
        try:
            self._fh.close()
        except OSError:
            pass


# ---------------------------------------------------------------------------
# 迷你 HTTP 客户端
# ---------------------------------------------------------------------------
class Resp:
    def __init__(self, status, headers, raw):
        self.status = status
        self.headers = {}
        for key, value in headers:
            self.headers[key.lower()] = value
        self.raw = raw
        try:
            self.json = json.loads(raw.decode("utf-8")) if raw else None
        except Exception:
            self.json = None


class Client:
    """每个请求新建短连接，避免 keep-alive 干扰；线程间可安全共享。"""

    def __init__(self, host, port, label=""):
        self.host = host
        self.port = port
        self.label = label

    def request(self, method, path, body=None, raw_body=None, headers=None,
                content_type="application/json", timeout=8.0):
        conn = http.client.HTTPConnection(self.host, self.port, timeout=timeout)
        hdrs = {"Accept": "*/*"}
        data = None
        if raw_body is not None:
            data = raw_body if isinstance(raw_body, bytes) else raw_body.encode("utf-8")
        elif body is not None:
            data = json.dumps(body, ensure_ascii=False).encode("utf-8")
        if data is not None:
            if content_type is not None:
                hdrs["Content-Type"] = content_type
            hdrs["Content-Length"] = str(len(data))
        if headers:
            hdrs.update(headers)
        try:
            conn.request(method, path, body=data, headers=hdrs)
            resp = conn.getresponse()
            raw = resp.read()
            return Resp(resp.status, resp.getheaders(), raw)
        finally:
            conn.close()

    def get(self, path, **kw):
        return self.request("GET", path, **kw)

    def post(self, path, body=None, **kw):
        return self.request("POST", path, body=body, **kw)


def raw_http(host, port, payload, timeout=8.0):
    """只发请求头（不发送 body）的原始 HTTP 调用，用于测试超大 Content-Length。"""
    chunks = []
    with socket.create_connection((host, port), timeout=timeout) as sock:
        sock.sendall(payload)
        while True:
            try:
                data = sock.recv(65536)
            except (socket.timeout, ConnectionResetError, OSError):
                break
            if not data:
                break
            chunks.append(data)
    raw = b"".join(chunks)
    head, _, body = raw.partition(b"\r\n\r\n")
    lines = head.split(b"\r\n")
    status = 0
    if lines and len(lines[0].split()) >= 2:
        try:
            status = int(lines[0].split()[1])
        except ValueError:
            status = 0
    headers = []
    for line in lines[1:]:
        if b":" in line:
            key, value = line.split(b":", 1)
            headers.append((key.decode("latin1").strip(), value.decode("latin1").strip()))
    return Resp(status, headers, body)


def show(resp):
    try:
        if resp.json is not None:
            return json.dumps(resp.json, ensure_ascii=False)[:260]
        return repr(resp.raw[:220])
    except Exception:
        return "<unprintable>"


def free_port(host="127.0.0.1"):
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind((host, 0))
        return sock.getsockname()[1]


def roster(data):
    if isinstance(data, dict):
        top = data.get("players")
        if isinstance(top, list):
            return top
        room = data.get("room")
        if isinstance(room, dict) and isinstance(room.get("players"), list):
            return room["players"]
    return []


def player_in(data, pid):
    for p in roster(data):
        if isinstance(p, dict) and p.get("id") == pid:
            return p
    return None


# ---------------------------------------------------------------------------
# 服务器子进程
# ---------------------------------------------------------------------------
class ServerProc:
    def __init__(self, args, out_path, port):
        self.out_path = Path(out_path)
        self.port = port
        env = dict(os.environ)
        env["PYTHONIOENCODING"] = "utf-8"
        env["PYTHONUTF8"] = "1"
        self._out = open(self.out_path, "wb")
        self.proc = subprocess.Popen(
            [sys.executable, "-u", str(SERVER)] + list(args),
            cwd=str(HERE),
            stdout=self._out,
            stderr=subprocess.STDOUT,
            env=env,
        )

    def output(self):
        try:
            self._out.flush()
        except Exception:
            pass
        try:
            return self.out_path.read_text(encoding="utf-8", errors="replace")
        except OSError:
            return ""

    def wait_ready(self, timeout=10.0):
        deadline = time.time() + timeout
        while time.time() < deadline:
            if self.proc.poll() is not None:
                return False
            try:
                resp = Client("127.0.0.1", self.port).get("/api/health", timeout=1.0)
                if resp.status == 200:
                    return True
            except Exception:
                pass
            time.sleep(0.05)
        return False

    def stop(self):
        try:
            if self.proc.poll() is None:
                self.proc.terminate()
                try:
                    self.proc.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    self.proc.kill()
                    self.proc.wait(timeout=5)
        except Exception:
            pass
        try:
            self._out.close()
        except Exception:
            pass


# ---------------------------------------------------------------------------
# 玩家视角的 API 封装
# ---------------------------------------------------------------------------
class Peer:
    def __init__(self, client, code, pid, token, name=""):
        self.c = client
        self.code = code
        self.pid = pid
        self.token = token
        self.name = name
        self.cursor = 0

    def sync(self, state=None, events=None, since=None):
        body = {
            "code": self.code,
            "playerId": self.pid,
            "token": self.token,
            "since": self.cursor if since is None else since,
        }
        if state is not None:
            body["state"] = state
        if events is not None:
            body["events"] = events
        resp = self.c.post("/api/room/sync", body)
        if resp.status == 200 and isinstance(resp.json, dict):
            self.cursor = resp.json["lastSeq"]
        return resp

    def sync_raw(self, raw_body):
        resp = self.c.request("POST", "/api/room/sync", raw_body=raw_body)
        if resp.status == 200 and isinstance(resp.json, dict):
            self.cursor = resp.json["lastSeq"]
        return resp

    def act(self, action, **fields):
        body = {
            "code": self.code,
            "playerId": self.pid,
            "token": self.token,
            "action": action,
        }
        body.update(fields)
        return self.c.post("/api/room/action", body)

    def leave(self):
        return self.c.post("/api/room/leave", {
            "code": self.code, "playerId": self.pid, "token": self.token,
        })


# ---------------------------------------------------------------------------
# 自测主体
# ---------------------------------------------------------------------------
def run(R):
    if not SERVER.is_file():
        R.check("server.file_exists", False, "找不到 %s" % SERVER)
        return

    marker = "LAN_SELFTEST_HTML_OK_7f3a"
    fixture_text = (
        '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">'
        "<title>lan selftest</title></head><body><h1>" + marker + "</h1></body></html>"
    )
    suffix = ".%d.tmp" % os.getpid()
    fixture = HERE / ("lan_selftest_fixture%s.html" % suffix)
    out1 = HERE / ("lan_selftest_server1%s.out.tmp" % suffix)
    out2 = HERE / ("lan_selftest_server2%s.out.tmp" % suffix)
    fixture.write_text(fixture_text, encoding="utf-8")

    host_addr = "127.0.0.1"
    port = free_port(host_addr)
    proc = None
    proc2 = None
    try:
        proc = ServerProc([
            "--host", host_addr, "--port", str(port), "--html", str(fixture),
            "--clean-interval", str(CLEAN_INTERVAL), "--idle-timeout", str(IDLE_TIMEOUT),
        ], out1, port)
        ready = proc.wait_ready(10.0)

        R.section("0. 启动 / 同源 HTML / 安全与错误格式")
        if not R.check("startup.ready", ready, "服务器未在 10s 内就绪；输出: " + proc.output()[-800:]):
            R.note("服务器输出:\n" + proc.output())
            return
        boot = proc.output()
        R.check("startup.prints_access_url",
                ("http://127.0.0.1:%d/" % port) in boot and "访问地址" in boot,
                "启动输出缺少访问地址: " + boot[:500])

        def new_client(label):
            return Client(host_addr, port, label)

        host = new_client("host")
        guest = new_client("guest")
        third = new_client("third")

        # ---- 0.1 基础接口与响应头 ----
        h = host.get("/api/health")
        hj = h.json or {}
        R.check("health.ok",
                h.status == 200 and hj.get("ok") is True and hj.get("rooms") == 0
                and "断层行动 2.4 Beta 1" in str(hj.get("name")) and hj.get("version") == "2.4-beta1",
                "status=%s body=%s" % (h.status, show(h)))
        R.check("health.headers_cors_nocache_json",
                h.headers.get("access-control-allow-origin") == "*"
                and "no-store" in h.headers.get("cache-control", "")
                and "no-cache" in h.headers.get("cache-control", "")
                and h.headers.get("pragma") == "no-cache"
                and h.headers.get("content-type", "").startswith("application/json"),
                "headers=%s" % h.headers)
        empty = host.get("/api/rooms")
        R.check("rooms.empty", empty.status == 200 and (empty.json or {}).get("rooms") == [], "body=%s" % show(empty))

        page = host.get("/")
        R.check("html.served_at_root_equals_fixture",
                page.status == 200 and page.raw.decode("utf-8", "replace") == fixture_text
                and page.headers.get("content-type", "").startswith("text/html"),
                "status=%s ct=%s len=%d" % (page.status, page.headers.get("content-type"), len(page.raw)))
        R.check("html.headers_cors_nocache",
                page.headers.get("access-control-allow-origin") == "*"
                and "no-store" in page.headers.get("cache-control", "")
                and page.headers.get("pragma") == "no-cache",
                "headers=%s" % page.headers)
        page_q = host.get("/?v=1&from=selftest")
        R.check("html.query_string_still_serves_fixed_html",
                page_q.status == 200 and marker.encode() in page_q.raw, "status=%s" % page_q.status)
        head_root = host.request("HEAD", "/")
        R.check("html.head_no_body_with_length",
                head_root.status == 200 and head_root.raw == b""
                and head_root.headers.get("content-length") == str(len(fixture_text.encode("utf-8"))),
                "status=%s len=%d headers=%s" % (head_root.status, len(head_root.raw), head_root.headers))
        opt = host.request("OPTIONS", "/api/room/sync")
        R.check("cors.preflight_options_204",
                opt.status == 204 and opt.headers.get("access-control-allow-origin") == "*"
                and "POST" in opt.headers.get("access-control-allow-methods", "")
                and "Content-Type" in opt.headers.get("access-control-allow-headers", ""),
                "status=%s headers=%s" % (opt.status, opt.headers))

        # ---- 0.2 路径穿越 / 非 API 路径一律 404 ----
        bad_paths = [
            "/../lan_server.py", "/..%2f..%2fetc%2fpasswd", "/%2e%2e/lan_server.py",
            "/lan_server.py", "/LAN_PROTOCOL.md", "/index.html",
            "/static/../lan_server.py", "//etc/passwd", "/api/../lan_server.py",
        ]
        trav_ok = True
        trav_detail = ""
        for bp in bad_paths:
            r = host.get(bp)
            leaked = (b"BaseHTTPRequestHandler" in r.raw or b"import secrets" in r.raw
                      or marker.encode() in r.raw or b"root:" in r.raw)
            if not (r.status == 404 and isinstance(r.json, dict) and "error" in r.json and not leaked):
                trav_ok = False
                trav_detail += "%s -> %s %s; " % (bp, r.status, show(r))
        R.check("security.path_traversal_and_fixed_html_404", trav_ok, trav_detail)

        nf = host.get("/no-such-page")
        R.check("errors.404_json_cors_nocache",
                nf.status == 404 and "error" in (nf.json or {})
                and nf.headers.get("access-control-allow-origin") == "*"
                and "no-store" in nf.headers.get("cache-control", ""),
                "status=%s body=%s" % (nf.status, show(nf)))

        r = host.get("/api/room/create")
        R.check("errors.get_on_post_route_405", r.status == 405 and "error" in (r.json or {}), "status=%s body=%s" % (r.status, show(r)))
        r = host.post("/api/health", {"x": 1})
        R.check("errors.post_on_get_route_405", r.status == 405 and "error" in (r.json or {}), "status=%s body=%s" % (r.status, show(r)))
        r = host.request("DELETE", "/api/rooms")
        R.check("errors.delete_405", r.status == 405 and "error" in (r.json or {}), "status=%s body=%s" % (r.status, show(r)))
        r = host.request("PUT", "/api/room/sync", raw_body=b"{}")
        R.check("errors.put_405", r.status == 405 and "error" in (r.json or {}), "status=%s body=%s" % (r.status, show(r)))
        r = host.get("/api/unknown")
        R.check("errors.unknown_api_404", r.status == 404 and "error" in (r.json or {}), "status=%s body=%s" % (r.status, show(r)))

        r = host.request("POST", "/api/room/create", raw_body=b"{bad json", content_type="application/json")
        R.check("errors.bad_json_400", r.status == 400 and "error" in (r.json or {}), "status=%s body=%s" % (r.status, show(r)))
        r = host.request("POST", "/api/room/create", raw_body=b"[1,2,3]", content_type="application/json")
        R.check("errors.json_array_not_object_400", r.status == 400 and "error" in (r.json or {}), "status=%s body=%s" % (r.status, show(r)))
        r = host.request("POST", "/api/room/create", raw_body=b"", content_type="application/json")
        R.check("errors.empty_body_400", r.status == 400 and "error" in (r.json or {}), "status=%s body=%s" % (r.status, show(r)))
        r = host.request("POST", "/api/room/create", raw_body=b"not json at all", content_type="text/plain")
        R.check("errors.wrong_content_type_415", r.status == 415 and "error" in (r.json or {}), "status=%s body=%s" % (r.status, show(r)))
        r = host.request("POST", "/api/room/create", raw_body=b'{"name":"x","playerName":"y"}', content_type=None)
        R.check("errors.missing_content_type_415", r.status == 415 and "error" in (r.json or {}), "status=%s body=%s" % (r.status, show(r)))

        r = raw_http(host_addr, port,
                     b"POST /api/room/create HTTP/1.1\r\nHost: 127.0.0.1\r\n"
                     b"Content-Type: application/json\r\nContent-Length: 2000000\r\nConnection: close\r\n\r\n")
        R.check("security.body_over_1mb_413_json",
                r.status == 413 and "error" in (r.json or {}),
                "status=%s body=%r" % (r.status, r.raw[:200]))
        rooms_after = host.get("/api/rooms")
        R.check("security.rejected_requests_created_no_room",
                (rooms_after.json or {}).get("rooms") == [], "body=%s" % show(rooms_after))

        # ------------------------------------------------------------------
        R.section("1. 创建 / 加入 / 互相可见")
        cr = host.post("/api/room/create", {"name": "验收房间", "playerName": "房主甲", "mode": "tdm", "map": "harbor"})
        cj = cr.json or {}
        room0 = cj.get("room") or {}
        code = room0.get("code")
        p1, t1 = cj.get("playerId"), cj.get("token")
        R.check("create.ok_code_token",
                cr.status == 200 and cj.get("ok") is True and isinstance(code, str)
                and re.match(r"^[A-Z0-9]{4,6}$", code) is not None
                and isinstance(p1, str) and len(p1) >= 8 and isinstance(t1, str) and len(t1) >= 24,
                "status=%s body=%s" % (cr.status, show(cr)))
        if not (isinstance(code, str) and isinstance(p1, str) and isinstance(t1, str)):
            raise RuntimeError("create 房间失败，后续用例无法继续: " + show(cr))
        plist = room0.get("players") or []
        pl = plist[0] if plist else {}
        R.check("create.room_fields",
                room0.get("name") == "验收房间" and room0.get("mode") == "tdm" and room0.get("map") == "harbor"
                and room0.get("state") == "lobby" and room0.get("hostId") == p1
                and room0.get("capacity") == 8 and len(plist) == 1,
                "room=%s" % {k: room0.get(k) for k in ("name", "mode", "map", "state", "hostId", "capacity")})
        R.check("create.player_shape_defaults_no_token_leak",
                REQUIRED_PLAYER_KEYS.issubset(set(pl.keys())) and "token" not in pl
                and pl.get("name") == "房主甲" and pl.get("ready") is False and pl.get("team") == 0
                and isinstance(pl.get("pos"), dict) and set(pl["pos"].keys()) == {"x", "y", "z"}
                and pl.get("hp") == 100 and pl.get("kills") == 0 and pl.get("deaths") == 0 and pl.get("score") == 0
                and isinstance(pl.get("joinedAt"), int) and isinstance(pl.get("lastSeen"), int)
                and t1 not in json.dumps(room0, ensure_ascii=False),
                "player=%s" % pl)
        rooms = (host.get("/api/rooms").json or {}).get("rooms") or []
        entry = next((x for x in rooms if x.get("code") == code), {})
        R.check("rooms.list_entry_fields",
                len(rooms) == 1 and entry == {"code": code, "name": "验收房间", "players": 1, "capacity": 8,
                                               "mode": "tdm", "map": "harbor", "state": "lobby"},
                "rooms=%s" % rooms)
        R.check("health.rooms_count_1", (host.get("/api/health").json or {}).get("rooms") == 1, "health=%s" % show(host.get("/api/health")))

        jr = guest.post("/api/room/join", {"code": code.lower(), "playerName": "玩家乙"})
        jj = jr.json or {}
        room1 = jj.get("room") or {}
        p2, t2 = jj.get("playerId"), jj.get("token")
        R.check("join.lowercase_code_ok_and_second_identity",
                jr.status == 200 and jj.get("ok") is True and isinstance(p2, str) and p2 != p1
                and isinstance(t2, str) and t2 != t1 and len(room1.get("players") or []) == 2
                and room1.get("hostId") == p1,
                "status=%s body=%s" % (jr.status, show(jr)))
        if not (isinstance(p2, str) and isinstance(t2, str)):
            raise RuntimeError("join 房间失败，后续用例无法继续: " + show(jr))
        ids = [p.get("id") for p in room1.get("players") or []]
        R.check("join.roster_order_and_auto_team",
                ids == [p1, p2] and room1["players"][1].get("name") == "玩家乙"
                and room1["players"][1].get("team") == 1 and room1["players"][0].get("ready") is False,
                "ids=%s teams=%s" % (ids, [p.get("team") for p in room1.get("players") or []]))

        P1 = Peer(host, code, p1, t1, "房主甲")
        P2 = Peer(guest, code, p2, t2, "玩家乙")
        s1 = P1.sync(since=0)
        s2 = P2.sync(since=0)
        R.check("visibility.both_clients_see_both_players",
                s1.status == 200 and s2.status == 200
                and [p["id"] for p in s1.json.get("players", [])] == [p1, p2]
                and [p["id"] for p in s2.json.get("players", [])] == [p1, p2]
                and [p["name"] for p in s1.json.get("players", [])] == ["房主甲", "玩家乙"]
                and s1.json["room"]["players"] == s1.json["players"],
                "s1=%s s2=%s" % (show(s1), show(s2)))
        ev1 = s1.json.get("events") or []
        R.check("visibility.join_events_and_server_time",
                [e.get("type") for e in ev1] == ["join", "join"] and ev1[0].get("from") == p1 and ev1[1].get("from") == p2
                and ev1[0].get("seq") == 1 and ev1[1].get("seq") == 2 and s1.json.get("lastSeq") == 2
                and isinstance(s1.json.get("serverTime"), int)
                and abs(s1.json["serverTime"] - time.time() * 1000) < 10000,
                "events=%s" % ev1)
        again = P1.sync(since=2)
        R.check("sync.since_last_seq_is_empty_and_idempotent",
                again.status == 200 and again.json.get("events") == [] and again.json.get("lastSeq") == 2,
                "body=%s" % show(again))

        r = third.post("/api/room/join", {"code": "ZZZZ" if code != "ZZZZ" else "YYYY", "playerName": "路人"})
        R.check("join.nonexistent_room_404", r.status == 404 and "error" in (r.json or {}), "status=%s body=%s" % (r.status, show(r)))
        r = third.post("/api/room/join", {"code": "bad!", "playerName": "路人"})
        R.check("join.bad_code_format_400", r.status == 400 and "error" in (r.json or {}), "status=%s body=%s" % (r.status, show(r)))
        r = third.post("/api/room/join", {"code": code, "playerName": "   "})
        R.check("join.empty_player_name_400", r.status == 400 and "error" in (r.json or {}), "status=%s body=%s" % (r.status, show(r)))
        r = third.post("/api/room/create", {"name": "x"})
        R.check("create.missing_player_name_400", r.status == 400 and "error" in (r.json or {}), "status=%s body=%s" % (r.status, show(r)))
        r = third.post("/api/room/create", {"name": "x", "playerName": "a" * 25})
        R.check("create.player_name_too_long_400", r.status == 400 and "error" in (r.json or {}), "status=%s body=%s" % (r.status, show(r)))
        r = third.post("/api/room/create", {"name": "房" * 41, "playerName": "甲"})
        R.check("create.room_name_too_long_400", r.status == 400 and "error" in (r.json or {}), "status=%s body=%s" % (r.status, show(r)))

        # 可选字段缺省值（单独小房间，验证完立即关闭）
        dflt = new_client("defaults")
        r = dflt.post("/api/room/create", {"playerName": "默认值"})
        dj = r.json or {}
        droom = dj.get("room") or {}
        R.check("create.optional_name_mode_map_defaults",
                r.status == 200 and droom.get("name") == "未命名房间" and droom.get("mode") == "tdm" and droom.get("map") == "harbor",
                "status=%s room=%s" % (r.status, {k: droom.get(k) for k in ("name", "mode", "map")}))
        if r.status == 200:
            D = Peer(dflt, droom.get("code"), dj.get("playerId"), dj.get("token"))
            rd = D.act("close")
            R.check("create.default_room_closed_again", rd.status == 200 and (rd.json or {}).get("closed") is True, "body=%s" % show(rd))
        droom2 = third.post("/api/room/create", {"name": "  ", "playerName": "  默认二  ", "mode": "", "map": "  "})
        d2 = droom2.json or {}
        R.check("create.blank_optional_values_fall_back_to_defaults",
                droom2.status == 200 and (d2.get("room") or {}).get("name") == "未命名房间"
                and (d2.get("room") or {}).get("mode") == "tdm" and (d2.get("room") or {}).get("map") == "harbor"
                and ((d2.get("room") or {}).get("players") or [{}])[0].get("name") == "默认二",
                "status=%s body=%s" % (droom2.status, show(droom2)))
        if droom2.status == 200:
            D2 = Peer(third, (d2.get("room") or {}).get("code"), d2.get("playerId"), d2.get("token"))
            D2.act("close")

        # ------------------------------------------------------------------
        R.section("2. 身份校验与房主权限（开局前）")
        r = guest.post("/api/room/sync", {"code": code, "playerId": p2, "token": "wrong-token", "since": P2.cursor})
        R.check("auth.sync_wrong_token_403", r.status == 403 and "error" in (r.json or {}), "status=%s body=%s" % (r.status, show(r)))
        r = guest.post("/api/room/sync", {"code": code, "playerId": "p_not_exist", "token": t2, "since": 0})
        R.check("auth.sync_unknown_player_403", r.status == 403 and "error" in (r.json or {}), "status=%s body=%s" % (r.status, show(r)))
        r = guest.post("/api/room/sync", {"code": "QWER" if code != "QWER" else "ASDF", "playerId": p2, "token": t2, "since": 0})
        R.check("auth.sync_unknown_room_404", r.status == 404 and "error" in (r.json or {}), "status=%s body=%s" % (r.status, show(r)))
        r = guest.post("/api/room/sync", {"code": code, "playerId": p2, "since": 0})
        R.check("auth.sync_missing_token_400", r.status == 400 and "error" in (r.json or {}), "status=%s body=%s" % (r.status, show(r)))
        r = guest.post("/api/room/action", {"code": code, "playerId": p2, "token": "bad", "action": "ready", "ready": True})
        R.check("auth.action_wrong_token_403", r.status == 403 and "error" in (r.json or {}), "status=%s body=%s" % (r.status, show(r)))

        r = P2.act("start")
        R.check("perm.guest_cannot_start_403", r.status == 403 and "error" in (r.json or {}), "status=%s body=%s" % (r.status, show(r)))
        st = P1.sync()
        R.check("perm.room_still_lobby_after_denied_start",
                st.status == 200 and st.json["room"]["state"] == "lobby" and st.json.get("lastSeq") == 2,
                "body=%s" % show(st))
        for act_name, fields in (("setMap", {"map": "hacked"}), ("setMode", {"mode": "hacked"}),
                                 ("finish", {}), ("kick", {"target": p1}), ("close", {})):
            r = P2.act(act_name, **fields)
            R.check("perm.guest_%s_403" % act_name, r.status == 403 and "error" in (r.json or {}), "status=%s body=%s" % (r.status, show(r)))
        still = P1.sync(since=2)
        R.check("perm.room_unchanged_and_no_events_from_denied_actions",
                still.status == 200 and still.json["room"]["map"] == "harbor" and still.json["room"]["mode"] == "tdm"
                and still.json["room"]["state"] == "lobby" and len(still.json["players"]) == 2
                and still.json.get("events") == [] and still.json.get("lastSeq") == 2,
                "body=%s" % show(still))

        # ------------------------------------------------------------------
        R.section("3. /api/room/sync 状态合并与校验")
        full_state = {
            "pos": {"x": 12.5, "y": 0.25, "z": -7.75},
            "yaw": 1.5708, "pitch": -0.25, "pose": "crouch", "hp": 87,
            "kills": 2, "deaths": 1, "score": 150,
            "skin": "sniper_blue", "loadout": {"primary": "awp", "secondary": "pistol"},
        }
        r = P2.sync(state=full_state)
        g2 = player_in(r.json or {}, p2) or {}
        R.check("sync.state_full_merge",
                r.status == 200 and g2.get("pos") == full_state["pos"] and g2.get("yaw") == 1.5708
                and g2.get("pitch") == -0.25 and g2.get("pose") == "crouch" and g2.get("hp") == 87
                and g2.get("kills") == 2 and g2.get("deaths") == 1 and g2.get("score") == 150
                and g2.get("skin") == "sniper_blue" and g2.get("loadout") == full_state["loadout"],
                "status=%s player=%s" % (r.status, g2))
        s = P1.sync()
        g2_seen = player_in(s.json or {}, p2) or {}
        R.check("sync.other_player_sees_merged_state",
                s.status == 200 and g2_seen.get("pos") == full_state["pos"] and g2_seen.get("yaw") == 1.5708
                and g2_seen.get("pitch") == -0.25 and g2_seen.get("pose") == "crouch" and g2_seen.get("hp") == 87
                and g2_seen.get("kills") == 2 and g2_seen.get("deaths") == 1 and g2_seen.get("score") == 150
                and g2_seen.get("skin") == "sniper_blue" and g2_seen.get("loadout") == full_state["loadout"],
                "guest_seen=%s" % g2_seen)
        r = P2.sync(state={"name": "玩家乙改", "team": 1, "ready": True, "hp": 55})
        g2 = player_in(r.json or {}, p2) or {}
        R.check("sync.state_partial_merge_keeps_unset_fields",
                r.status == 200 and g2.get("name") == "玩家乙改" and g2.get("team") == 1 and g2.get("ready") is True
                and g2.get("hp") == 55 and g2.get("pos") == full_state["pos"] and g2.get("loadout") == full_state["loadout"]
                and g2.get("yaw") == 1.5708 and g2.get("kills") == 2 and g2.get("skin") == "sniper_blue",
                "player=%s" % g2)
        s = P1.sync()
        host_p = player_in(s.json or {}, p1) or {}
        g2_seen = player_in(s.json or {}, p2) or {}
        R.check("sync.partial_merge_does_not_touch_other_players",
                s.status == 200 and host_p.get("name") == "房主甲" and host_p.get("hp") == 100
                and host_p.get("ready") is False and g2_seen.get("name") == "玩家乙改"
                and g2_seen.get("team") == 1 and g2_seen.get("ready") is True and g2_seen.get("hp") == 55,
                "host=%s guest=%s" % (host_p, g2_seen))
        r = P2.sync(state={"pos": {"z": 3.5}})
        g2 = player_in(r.json or {}, p2) or {}
        R.check("sync.pos_axis_partial_keeps_other_axes",
                r.status == 200 and g2.get("pos") == {"x": 12.5, "y": 0.25, "z": 3.5}, "pos=%s" % g2.get("pos"))
        r = P2.sync(state={"unknownFutureField": {"a": 1}})
        R.check("sync.unknown_state_fields_ignored", r.status == 200 and "unknownFutureField" not in (player_in(r.json or {}, p2) or {}), "status=%s body=%s" % (r.status, show(r)))

        invalid_states = [
            ("pos.x_string", {"pos": {"x": "abc"}}),
            ("pos_not_object", {"pos": [1, 2, 3]}),
            ("pos.x_bool", {"pos": {"x": True}}),
            ("pos.x_infinity_literal", {"pos": {"x": float("inf")}}),
            ("yaw_bool", {"yaw": True}),
            ("yaw_string", {"yaw": "1.0"}),
            ("pitch_overflow_literal", {"pitch": float("-inf")}),
            ("kills_negative", {"kills": -1}),
            ("kills_fractional", {"kills": 1.5}),
            ("kills_string", {"kills": "2"}),
            ("deaths_bool", {"deaths": True}),
            ("score_too_large", {"score": 10 ** 10}),
            ("team_2", {"team": 2}),
            ("team_string", {"team": "1"}),
            ("ready_string", {"ready": "yes"}),
            ("ready_int", {"ready": 1}),
            ("name_empty", {"name": "   "}),
            ("name_invisible_only", {"name": "\u200b\u0000"}),
            ("name_too_long", {"name": "名" * 25}),
            ("pose_empty", {"pose": ""}),
            ("pose_not_string", {"pose": 3}),
            ("skin_bool", {"skin": True}),
            ("hp_bool", {"hp": True}),
            ("hp_string", {"hp": "55"}),
            ("loadout_number", {"loadout": 123}),
            ("state_array", [1, 2]),
            # 合法字段 + 非法字段混在一起：整个请求必须 400 且合法部分也不能生效
            ("mixed_valid_and_invalid", {"hp": 1, "yaw": 2.0, "kills": -5}),
        ]
        bad_ok = True
        bad_detail = ""
        for label, st_bad in invalid_states:
            rr = P2.sync(state=st_bad)
            if not (rr.status == 400 and isinstance(rr.json, dict) and "error" in rr.json):
                bad_ok = False
                bad_detail += "%s: status=%s body=%s; " % (label, rr.status, show(rr))
        R.check("sync.invalid_state_all_400", bad_ok, bad_detail)

        raw_bad = ('{"code":"%s","playerId":"%s","token":"%s","since":%d,"state":{"hp":1e999}}'
                   % (code, p2, t2, P2.cursor)).encode("utf-8")
        r = P2.sync_raw(raw_bad)
        R.check("sync.state_hp_overflow_400", r.status == 400 and "error" in (r.json or {}), "status=%s body=%s" % (r.status, show(r)))

        bad_since_ok = True
        bad_since_detail = ""
        for bad_since in (-1, "0", True, 1.5, [0]):
            rr = guest.post("/api/room/sync", {"code": code, "playerId": p2, "token": t2, "since": bad_since})
            if not (rr.status == 400 and isinstance(rr.json, dict) and "error" in rr.json):
                bad_since_ok = False
                bad_since_detail += "since=%r: status=%s body=%s; " % (bad_since, rr.status, show(rr))
        R.check("sync.invalid_since_all_400", bad_since_ok, bad_since_detail)

        after_bad = P2.sync(since=P2.cursor)
        g2_after = player_in(after_bad.json or {}, p2) or {}
        R.check("sync.invalid_requests_caused_no_partial_update",
                after_bad.status == 200 and g2_after.get("hp") == 55 and g2_after.get("pos") == {"x": 12.5, "y": 0.25, "z": 3.5}
                and g2_after.get("kills") == 2 and g2_after.get("team") == 1 and g2_after.get("ready") is True
                and g2_after.get("name") == "玩家乙改" and g2_after.get("yaw") == 1.5708 and g2_after.get("pitch") == -0.25,
                "player=%s" % g2_after)
        r = P2.sync(state={"name": "玩家乙", "team": 0, "ready": False})
        g2 = player_in(r.json or {}, p2) or {}
        R.check("sync.reset_identity_fields_for_later_tests",
                r.status == 200 and g2.get("name") == "玩家乙" and g2.get("team") == 0 and g2.get("ready") is False and g2.get("hp") == 55,
                "player=%s" % g2)

        # ------------------------------------------------------------------
        R.section("4. 事件上报 / chat / emote / 过滤规则")
        base_seq = (P1.sync().json or {}).get("lastSeq", 0)
        P2.sync()
        shot = {"type": "shot", "data": {"weapon": "ak", "origin": {"x": 1, "y": 2, "z": 3}}}
        hit = {"type": "hit", "data": {"target": p2, "damage": 35, "headshot": False}}
        ping = {"type": "ping", "data": {"t": 123456, "rtt": 21}}
        r = P1.sync(events=[shot, hit, ping])
        own = (r.json or {}).get("events") or []
        R.check("events.sync_upload_own_shot_hit_ping_echoed_with_seq",
                r.status == 200 and [e["type"] for e in own] == ["shot", "hit", "ping"]
                and [e["seq"] for e in own] == [base_seq + 1, base_seq + 2, base_seq + 3]
                and all(e["from"] == p1 for e in own)
                and own[0]["data"] == shot["data"] and own[1]["data"] == hit["data"] and own[2]["data"] == ping["data"]
                and r.json["lastSeq"] == base_seq + 3,
                "status=%s events=%s" % (r.status, own))
        up_seq = [e["seq"] for e in own]
        if len(up_seq) != 3:
            raise RuntimeError("事件上报失败，后续用例无法继续: " + show(r))
        g_since = P2.cursor
        r = P2.sync(since=g_since)
        got = (r.json or {}).get("events") or []
        R.check("events.other_player_receives_all_three_events",
                r.status == 200 and [(e["seq"], e["type"], e["from"]) for e in got]
                == [(base_seq + 1, "shot", p1), (base_seq + 2, "hit", p1), (base_seq + 3, "ping", p1)]
                and got[0]["data"] == shot["data"] and got[1]["data"] == hit["data"] and got[2]["data"] == ping["data"]
                and r.json["lastSeq"] == base_seq + 3,
                "events=%s" % got)
        r = P2.sync(since=g_since)
        got_again = (r.json or {}).get("events") or []
        R.check("events.reread_same_since_returns_same_events_idempotent",
                [(e["seq"], e["type"]) for e in got_again] == [(e["seq"], e["type"]) for e in got],
                "again=%s" % [(e.get("seq"), e.get("type")) for e in got_again])
        r = P2.sync(since=up_seq[-1])
        R.check("events.since_at_last_seq_returns_empty", r.status == 200 and r.json.get("events") == [], "events=%s" % (r.json or {}).get("events"))

        g_cursor = P2.cursor
        r = P2.sync(events=[{"type": "chat", "data": {"text": "集合！"}}, {"type": "emote", "data": {"id": "cheer"}}])
        own = (r.json or {}).get("events") or []
        R.check("events.own_chat_and_emote_filtered_from_sync_response",
                r.status == 200 and own == [] and r.json.get("lastSeq") == g_cursor + 2,
                "events=%s lastSeq=%s expected=%s" % (own, (r.json or {}).get("lastSeq"), g_cursor + 2))
        r = P1.sync()
        got = (r.json or {}).get("events") or []
        R.check("events.chat_emote_uploaded_via_sync_received_by_other",
                r.status == 200 and len(got) == 2
                and got[0]["type"] == "chat" and got[0]["from"] == p2 and got[0]["data"].get("text") == "集合！" and got[0]["data"].get("name") == "玩家乙"
                and got[1]["type"] == "emote" and got[1]["from"] == p2 and got[1]["data"].get("id") == "cheer" and got[1]["data"].get("name") == "玩家乙",
                "events=%s" % got)

        g_cursor = P2.cursor
        r = P2.act("chat", text="冲 B 点！")
        ev = (r.json or {}).get("event") or {}
        R.check("action.chat_returns_event_to_sender",
                r.status == 200 and r.json.get("ok") is True and ev.get("type") == "chat" and ev.get("from") == p2
                and (ev.get("data") or {}).get("text") == "冲 B 点！" and (ev.get("data") or {}).get("name") == "玩家乙"
                and ev.get("seq") == g_cursor + 1 and r.json.get("lastSeq") == g_cursor + 1,
                "status=%s body=%s" % (r.status, show(r)))
        r = P1.sync()
        got = (r.json or {}).get("events") or []
        R.check("action.chat_received_once_by_other_player",
                r.status == 200 and len(got) == 1 and got[0]["seq"] == g_cursor + 1 and got[0]["type"] == "chat"
                and got[0]["from"] == p2 and got[0]["data"].get("text") == "冲 B 点！",
                "events=%s" % got)
        r = P2.sync()
        R.check("action.own_chat_not_echoed_by_sync",
                r.status == 200 and r.json.get("events") == [] and r.json.get("lastSeq") == g_cursor + 1,
                "events=%s" % (r.json or {}).get("events"))

        g_cursor = P2.cursor
        r = P2.act("emote", id="taunt")
        ev = (r.json or {}).get("event") or {}
        R.check("action.emote_returns_event_to_sender",
                r.status == 200 and ev.get("type") == "emote" and ev.get("from") == p2
                and (ev.get("data") or {}).get("id") == "taunt" and ev.get("seq") == g_cursor + 1,
                "status=%s body=%s" % (r.status, show(r)))
        r = P1.sync()
        got = (r.json or {}).get("events") or []
        R.check("action.emote_received_by_other_player",
                r.status == 200 and len(got) == 1 and got[0]["type"] == "emote" and got[0]["from"] == p2
                and (got[0].get("data") or {}).get("id") == "taunt" and got[0]["seq"] == g_cursor + 1,
                "events=%s" % got)
        r = P2.sync()
        R.check("action.own_emote_not_echoed_by_sync", r.status == 200 and r.json.get("events") == [], "events=%s" % (r.json or {}).get("events"))

        r = P1.act("chat", text="收到，B 点集合")
        hev = (r.json or {}).get("event") or {}
        R.check("action.host_chat_event_returned",
                r.status == 200 and hev.get("type") == "chat" and hev.get("from") == p1 and (hev.get("data") or {}).get("text") == "收到，B 点集合",
                "status=%s body=%s" % (r.status, show(r)))
        r = P2.sync()
        got = (r.json or {}).get("events") or []
        R.check("action.host_chat_received_by_guest",
                r.status == 200 and len(got) == 1 and got[0]["type"] == "chat" and got[0]["from"] == p1
                and got[0]["data"].get("text") == "收到，B 点集合" and got[0]["seq"] == hev.get("seq"),
                "events=%s" % got)
        r = P1.sync()
        R.check("action.host_own_chat_filtered_from_sync",
                r.status == 200 and r.json.get("events") == [] and r.json.get("lastSeq") == hev.get("seq"),
                "events=%s" % (r.json or {}).get("events"))

        seq_before_bad = (P1.sync().json or {}).get("lastSeq", -1)
        bad_cases = [
            ("chat.empty", lambda: P1.act("chat", text="   ")),
            ("chat.too_long", lambda: P1.act("chat", text="字" * 201)),
            ("chat.non_string", lambda: P1.act("chat", text=123)),
            ("chat.message_alias_empty", lambda: P1.act("chat", message="")),
            ("emote.missing_id", lambda: P1.act("emote")),
            ("emote.empty_id", lambda: P1.act("emote", id="")),
            ("emote.too_long_id", lambda: P1.act("emote", id="x" * 33)),
            ("emote.bool_id", lambda: P1.act("emote", id=True)),
            ("sync.unknown_event_type", lambda: P1.sync(events=[{"type": "teleport", "data": {}}])),
            ("sync.events_not_list", lambda: P1.sync(events={"type": "ping"})),
            ("sync.event_not_object", lambda: P1.sync(events=["ping"])),
            ("sync.event_data_not_object", lambda: P1.sync(events=[{"type": "ping", "data": [1, 2]}])),
            ("sync.too_many_events", lambda: P1.sync(events=[{"type": "ping", "data": {"i": i}} for i in range(65)])),
            ("sync.event_data_too_big", lambda: P1.sync(events=[{"type": "shot", "data": {"blob": "x" * 2100}}])),
            ("sync.chat_empty_via_event", lambda: P1.sync(events=[{"type": "chat", "data": {"text": ""}}])),
            ("sync.chat_too_long_via_event", lambda: P1.sync(events=[{"type": "chat", "data": {"text": "x" * 201}}])),
            ("action.unknown", lambda: P1.act("dance")),
            ("sync.atomic_batch_with_invalid_tail", lambda: P1.sync(events=[{"type": "ping", "data": {"ok": 1}}, {"type": "bogus", "data": {}}])),
        ]
        bad_ok = True
        bad_detail = ""
        for cname, fn in bad_cases:
            rr = fn()
            if not (rr.status == 400 and isinstance(rr.json, dict) and "error" in rr.json):
                bad_ok = False
                bad_detail += "%s: status=%s body=%s; " % (cname, rr.status, show(rr))
        R.check("validation.bad_chat_emote_events_all_400", bad_ok, bad_detail)
        after_bad = P1.sync()
        R.check("validation.rejected_events_not_appended",
                after_bad.status == 200 and after_bad.json.get("lastSeq") == seq_before_bad and after_bad.json.get("events") == []
                and after_bad.json["lastSeq"] == hev.get("seq"),
                "lastSeq=%s expected=%s events=%s" % ((after_bad.json or {}).get("lastSeq"), seq_before_bad, (after_bad.json or {}).get("events")))

        # ------------------------------------------------------------------
        R.section("5. setTeam / setLoadout / setMap / setMode / ready")
        r = P2.act("setTeam", team=1)
        R.check("team.guest_can_change_to_1", r.status == 200 and (player_in(r.json or {}, p2) or {}).get("team") == 1, "status=%s body=%s" % (r.status, show(r)))
        r = P2.act("setTeam", team=0)
        R.check("team.guest_can_change_back_to_0", r.status == 200 and (player_in(r.json or {}, p2) or {}).get("team") == 0, "status=%s body=%s" % (r.status, show(r)))
        for bad_team in (2, -1, "1", True, None):
            r = P2.act("setTeam", team=bad_team)
            R.check("team.invalid_%s_400" % str(bad_team).replace("-", "neg_"), r.status == 400 and "error" in (r.json or {}), "status=%s body=%s" % (r.status, show(r)))
        r = P2.act("setTeam")
        R.check("team.missing_400", r.status == 400 and "error" in (r.json or {}), "status=%s body=%s" % (r.status, show(r)))

        lo = {"primary": "m4a1", "secondary": "glock", "armor": "heavy", "nades": ["flash", "smoke"]}
        r = P2.act("setLoadout", loadout=lo)
        R.check("loadout.guest_can_set", r.status == 200 and (player_in(r.json or {}, p2) or {}).get("loadout") == lo, "status=%s body=%s" % (r.status, show(r)))
        s = P1.sync()
        R.check("loadout.host_sync_sees_guest_loadout", s.status == 200 and (player_in(s.json or {}, p2) or {}).get("loadout") == lo, "loadout=%s" % (player_in(s.json or {}, p2) or {}).get("loadout"))
        r = P2.act("setLoadout", loadout=123)
        R.check("loadout.invalid_type_400", r.status == 400 and "error" in (r.json or {}), "status=%s body=%s" % (r.status, show(r)))
        r = P2.act("setLoadout", loadout={"blob": "x" * 5000})
        R.check("loadout.too_large_400", r.status == 400 and "error" in (r.json or {}), "status=%s body=%s" % (r.status, show(r)))

        r = P1.act("setMap", map="snow")
        R.check("host.setMap_ok", r.status == 200 and ((r.json or {}).get("room") or {}).get("map") == "snow", "status=%s body=%s" % (r.status, show(r)))
        r = P1.act("setMode", mode="domination")
        R.check("host.setMode_ok", r.status == 200 and ((r.json or {}).get("room") or {}).get("mode") == "domination", "status=%s body=%s" % (r.status, show(r)))
        s = P2.sync()
        R.check("host.map_mode_changes_visible_to_guest",
                s.status == 200 and s.json["room"]["map"] == "snow" and s.json["room"]["mode"] == "domination",
                "room=%s" % ((s.json or {}).get("room") or {}).get("map"))
        bad_map_args = ("", "   ", "x" * 33, 123)
        idx = 0
        for bad_map in bad_map_args:
            idx += 1
            r = P1.act("setMap", map=bad_map)
            R.check("host.setMap_invalid_arg_%d_400" % idx, r.status == 400 and "error" in (r.json or {}), "status=%s body=%s" % (r.status, show(r)))
        r = P1.act("setMap", map="snow")
        R.check("host.setMap_rejected_values_kept_previous", r.status == 200 and ((r.json or {}).get("room") or {}).get("map") == "snow", "body=%s" % show(r))

        r = P2.act("ready", ready="yes")
        R.check("ready.non_bool_400", r.status == 400 and "error" in (r.json or {}), "status=%s body=%s" % (r.status, show(r)))
        r = P2.act("ready")
        R.check("ready.missing_value_400", r.status == 400 and "error" in (r.json or {}), "status=%s body=%s" % (r.status, show(r)))
        r = P2.act("ready", ready=True)
        R.check("ready.guest_true", r.status == 200 and (player_in(r.json or {}, p2) or {}).get("ready") is True, "status=%s body=%s" % (r.status, show(r)))
        s = P1.sync()
        R.check("ready.host_sync_sees_guest_ready_host_not_ready",
                s.status == 200 and (player_in(s.json or {}, p2) or {}).get("ready") is True and (player_in(s.json or {}, p1) or {}).get("ready") is False,
                "guest=%s host=%s" % ((player_in(s.json or {}, p2) or {}).get("ready"), (player_in(s.json or {}, p1) or {}).get("ready")))
        r = P2.act("ready", value=False)
        R.check("ready.value_alias_false", r.status == 200 and (player_in(r.json or {}, p2) or {}).get("ready") is False, "status=%s body=%s" % (r.status, show(r)))
        r = P2.act("ready", ready=True)
        R.check("ready.guest_ready_again", r.status == 200 and (player_in(r.json or {}, p2) or {}).get("ready") is True, "body=%s" % show(r))
        r = P1.act("ready", ready=True)
        R.check("ready.host_ready", r.status == 200 and (player_in(r.json or {}, p2) or {}).get("ready") is True and (player_in(r.json or {}, p1) or {}).get("ready") is True, "body=%s" % show(r))

        # ------------------------------------------------------------------
        R.section("6. 开局校验 / start 事件 / finish")
        solo = new_client("solo")
        sr = solo.post("/api/room/create", {"name": "单人房", "playerName": "独狼", "mode": "ffa", "map": "hotel"})
        sj = sr.json or {}
        sroom = sj.get("room") or {}
        PS = Peer(solo, sroom.get("code"), sj.get("playerId"), sj.get("token"), "独狼")
        r = PS.act("start")
        solo_state = PS.sync()
        R.check("start.single_player_rejected_409",
                sr.status == 200 and r.status == 409 and "error" in (r.json or {})
                and solo_state.status == 200 and solo_state.json["room"]["state"] == "lobby",
                "create=%s start=%s body=%s" % (sr.status, r.status, show(r)))
        rc = PS.act("close")
        R.check("start.solo_room_closed", rc.status == 200 and (rc.json or {}).get("closed") is True, "body=%s" % show(rc))

        before_ms = int(time.time() * 1000)
        r = P1.act("start")
        after_ms = int(time.time() * 1000)
        sj = r.json or {}
        sroom = sj.get("room") or {}
        sev = sj.get("event") or {}
        R.check("start.host_starts_with_2_players_state_playing",
                r.status == 200 and sj.get("ok") is True and sroom.get("state") == "playing"
                and isinstance(sroom.get("startAt"), int) and before_ms - 1000 <= sroom["startAt"] <= after_ms + 1000
                and sroom.get("map") == "snow" and sroom.get("mode") == "domination",
                "status=%s room=%s body=%s" % (r.status, {k: sroom.get(k) for k in ("state", "startAt", "map", "mode")}, show(r)))
        sd = sev.get("data") or {}
        R.check("start.event_contains_map_mode_startAt_players",
                sev.get("type") == "start" and sev.get("from") == p1 and sev.get("seq") == sroom.get("lastSeq")
                and sd.get("map") == "snow" and sd.get("mode") == "domination" and sd.get("startAt") == sroom.get("startAt")
                and [pl.get("id") for pl in sd.get("players") or []] == [p1, p2]
                and [pl.get("name") for pl in sd.get("players") or []] == ["房主甲", "玩家乙"]
                and all(REQUIRED_PLAYER_KEYS.issubset(set(pl.keys())) for pl in sd.get("players") or []),
                "event=%s" % sev)
        r = P2.sync()
        got = (r.json or {}).get("events") or []
        start_ev = next((e for e in got if e.get("type") == "start"), {})
        got_sd = start_ev.get("data") or {}
        R.check("start.guest_receives_start_event_and_playing",
                r.status == 200 and ((r.json or {}).get("room") or {}).get("state") == "playing"
                and start_ev.get("seq") == sev.get("seq") and start_ev.get("from") == p1
                and got_sd.get("map") == "snow" and got_sd.get("mode") == "domination"
                and got_sd.get("startAt") == sroom.get("startAt") and len(got_sd.get("players") or []) == 2
                and [e.get("type") for e in got] == ["start"],
                "status=%s events=%s" % (r.status, [(e.get("type"), e.get("seq")) for e in got]))
        r = P1.sync()
        got_host = (r.json or {}).get("events") or []
        R.check("start.host_also_receives_start_event_via_sync",
                r.status == 200 and [e.get("type") for e in got_host] == ["start"] and got_host[0].get("seq") == sev.get("seq"),
                "events=%s" % [(e.get("type"), e.get("seq")) for e in got_host])

        r = third.post("/api/room/join", {"code": code, "playerName": "迟到的丙"})
        R.check("join.after_start_rejected_409", r.status == 409 and "error" in (r.json or {}), "status=%s body=%s" % (r.status, show(r)))
        r = P1.act("setMap", map="harbor")
        R.check("host.setMap_after_start_409", r.status == 409 and "error" in (r.json or {}), "status=%s body=%s" % (r.status, show(r)))
        r = P1.act("setMode", mode="snd")
        R.check("host.setMode_after_start_409", r.status == 409 and "error" in (r.json or {}), "status=%s body=%s" % (r.status, show(r)))
        r = P1.act("start")
        R.check("start.cannot_start_twice_409", r.status == 409 and "error" in (r.json or {}), "status=%s body=%s" % (r.status, show(r)))
        s = P2.sync()
        R.check("start.denied_calls_after_start_emit_no_events", s.status == 200 and s.json.get("events") == [] and s.json.get("lastSeq") == sev.get("seq"), "events=%s lastSeq=%s" % ((s.json or {}).get("events"), (s.json or {}).get("lastSeq")))

        r = P2.act("finish")
        R.check("finish.guest_403", r.status == 403 and "error" in (r.json or {}), "status=%s body=%s" % (r.status, show(r)))
        r = P1.act("finish")
        fj = r.json or {}
        fro = fj.get("room") or {}
        fev = fj.get("event") or {}
        R.check("finish.host_ok_state_ended",
                r.status == 200 and fj.get("ok") is True and fro.get("state") == "ended" and isinstance(fro.get("endedAt"), int)
                and fev.get("type") == "finish" and fev.get("from") == p1 and (fev.get("data") or {}).get("endedAt") == fro.get("endedAt")
                and fro.get("lastSeq") == fev.get("seq"),
                "status=%s body=%s" % (r.status, show(r)))
        r = P2.sync()
        got = (r.json or {}).get("events") or []
        R.check("finish.guest_receives_finish_event",
                r.status == 200 and ((r.json or {}).get("room") or {}).get("state") == "ended"
                and len(got) == 1 and got[0].get("type") == "finish" and got[0].get("seq") == fev.get("seq") and got[0].get("from") == p1
                and (got[0].get("data") or {}).get("endedAt") == fro.get("endedAt"),
                "status=%s events=%s" % (r.status, [(e.get("type"), e.get("seq")) for e in got]))
        r = third.post("/api/room/join", {"code": code, "playerName": "迟到的丁"})
        R.check("join.after_end_rejected_409", r.status == 409 and "error" in (r.json or {}), "status=%s body=%s" % (r.status, show(r)))
        r = P1.act("finish")
        R.check("finish.cannot_finish_twice_409", r.status == 409 and "error" in (r.json or {}), "status=%s body=%s" % (r.status, show(r)))
        r = P1.act("start")
        R.check("start.from_ended_rejected_409", r.status == 409 and "error" in (r.json or {}), "status=%s body=%s" % (r.status, show(r)))
        r = P2.act("chat", text="GG")
        R.check("chat.still_allowed_in_ended_state", r.status == 200 and ((r.json or {}).get("event") or {}).get("data", {}).get("text") == "GG", "status=%s body=%s" % (r.status, show(r)))
        rr = guest.post("/api/room/leave", {"code": code, "playerId": p2, "token": t2})
        lj = rr.json or {}
        R.check("leave.post_endpoint_non_host_after_end",
                rr.status == 200 and lj.get("ok") is True and lj.get("deleted") is False
                and [p.get("id") for p in (lj.get("room") or {}).get("players") or []] == [p1]
                and (lj.get("room") or {}).get("state") == "ended" and (lj.get("room") or {}).get("hostId") == p1,
                "status=%s body=%s" % (rr.status, show(rr)))
        r = P2.sync()
        R.check("leave.leaver_sync_after_post_leave_403", r.status == 403 and "error" in (r.json or {}), "status=%s body=%s" % (r.status, show(r)))
        r = P1.act("leave")
        R.check("leave.last_remaining_host_deletes_room",
                r.status == 200 and (r.json or {}).get("ok") is True and (r.json or {}).get("deleted") is True and (r.json or {}).get("room") is None,
                "status=%s body=%s" % (r.status, show(r)))
        r = P2.sync()
        R.check("leave.other_player_sync_after_room_deleted_404", r.status == 404 and "error" in (r.json or {}), "status=%s body=%s" % (r.status, show(r)))
        r = P1.sync()
        R.check("leave.deleted_room_host_sync_404", r.status == 404 and "error" in (r.json or {}), "status=%s body=%s" % (r.status, show(r)))

        # ------------------------------------------------------------------
        R.section("7. 踢人 / 离开 / 房主顺延 / 关房")

        def make_room(client, room_name, host_name, mode="tdm", map_name="harbor"):
            rr = client.post("/api/room/create", {"name": room_name, "playerName": host_name, "mode": mode, "map": map_name})
            jj = rr.json or {}
            rroom = jj.get("room") or {}
            peer = Peer(client, rroom.get("code"), jj.get("playerId"), jj.get("token"), host_name)
            return rr, peer

        def join_peer(client, join_code, name):
            rr = client.post("/api/room/join", {"code": join_code, "playerName": name})
            jj = rr.json or {}
            peer = Peer(client, join_code, jj.get("playerId"), jj.get("token"), name)
            return rr, peer

        ch3, cg31, cg32 = new_client("r3-host"), new_client("r3-g1"), new_client("r3-g2")
        rr, H3 = make_room(ch3, "踢人测试房", "房主三号")
        code3 = H3.code
        rj1, G31 = join_peer(cg31, code3, "队员甲")
        rj2, G32 = join_peer(cg32, code3, "队员乙")
        s3 = H3.sync(since=0)
        R.check("kick.setup_three_players",
                rr.status == 200 and rj1.status == 200 and rj2.status == 200 and s3.status == 200
                and [p["id"] for p in s3.json["players"]] == [H3.pid, G31.pid, G32.pid],
                "create=%s join1=%s join2=%s sync=%s" % (rr.status, rj1.status, rj2.status, s3.status))
        if not (rr.status == 200 and rj1.status == 200 and rj2.status == 200):
            raise RuntimeError("踢人测试房创建失败")
        G31.sync(since=0)
        G32.sync(since=0)

        r = G31.act("kick", target=G32.pid)
        R.check("kick.non_host_403", r.status == 403 and "error" in (r.json or {}), "status=%s body=%s" % (r.status, show(r)))
        r = H3.act("kick", target=H3.pid)
        R.check("kick.self_400", r.status == 400 and "error" in (r.json or {}), "status=%s body=%s" % (r.status, show(r)))
        r = H3.act("kick", target="p_does_not_exist")
        R.check("kick.unknown_target_404", r.status == 404 and "error" in (r.json or {}), "status=%s body=%s" % (r.status, show(r)))
        r = H3.act("kick")
        R.check("kick.missing_target_400", r.status == 400 and "error" in (r.json or {}), "status=%s body=%s" % (r.status, show(r)))
        r = H3.act("kick", target=G31.pid)
        kicked_room = (r.json or {}).get("room") or {}
        R.check("kick.host_kicks_guest",
                r.status == 200 and [p["id"] for p in kicked_room.get("players") or []] == [H3.pid, G32.pid]
                and (r.json or {}).get("kicked") == G31.pid and kicked_room.get("hostId") == H3.pid,
                "status=%s body=%s" % (r.status, show(r)))
        r = G31.sync()
        R.check("kick.kicked_player_sync_403", r.status == 403 and "error" in (r.json or {}), "status=%s body=%s" % (r.status, show(r)))
        r = G32.sync()
        got = (r.json or {}).get("events") or []
        kv = next((e for e in got if e.get("type") == "kick"), {})
        lv = next((e for e in got if e.get("type") == "leave"), {})
        R.check("kick.kick_and_leave_events_received_by_remaining_guest",
                r.status == 200 and {p["id"] for p in r.json["players"]} == {H3.pid, G32.pid}
                and [e.get("type") for e in got] == ["kick", "leave"]
                and kv.get("from") == H3.pid and (kv.get("data") or {}).get("playerId") == G31.pid
                and (kv.get("data") or {}).get("by") == H3.pid and (kv.get("data") or {}).get("name") == "队员甲"
                and lv.get("from") == G31.pid and (lv.get("data") or {}).get("reason") == "kicked"
                and (lv.get("data") or {}).get("playerId") == G31.pid and lv.get("seq") == kv.get("seq", -99) + 1,
                "events=%s" % got)
        r = H3.sync()
        got = (r.json or {}).get("events") or []
        R.check("kick.host_also_receives_kick_and_leave_events",
                r.status == 200 and [(e.get("type"), e.get("from")) for e in got] == [("kick", H3.pid), ("leave", G31.pid)],
                "events=%s" % [(e.get("type"), e.get("from")) for e in got])

        r = G32.act("leave")
        R.check("leave.action_non_host_ok",
                r.status == 200 and (r.json or {}).get("deleted") is False
                and [p["id"] for p in ((r.json or {}).get("room") or {}).get("players") or []] == [H3.pid]
                and ((r.json or {}).get("room") or {}).get("hostId") == H3.pid,
                "status=%s body=%s" % (r.status, show(r)))
        r = G32.sync()
        R.check("leave.non_host_self_sync_after_leave_403", r.status == 403 and "error" in (r.json or {}), "status=%s body=%s" % (r.status, show(r)))
        r = H3.sync()
        got = (r.json or {}).get("events") or []
        R.check("leave.leave_event_received_by_host",
                r.status == 200 and len(got) == 1 and got[0].get("type") == "leave" and got[0].get("from") == G32.pid
                and (got[0].get("data") or {}).get("playerId") == G32.pid and (got[0].get("data") or {}).get("reason") == "left"
                and len(r.json["players"]) == 1,
                "events=%s" % got)
        rr = host.get("/api/rooms")
        entry3 = next((x for x in (rr.json or {}).get("rooms", []) if x.get("code") == code3), None)
        R.check("leave.room_stays_listed_with_updated_count", entry3 is not None and entry3.get("players") == 1 and entry3.get("state") == "lobby", "entry=%s" % entry3)
        r = H3.act("leave")
        R.check("leave.host_alone_deletes_room", r.status == 200 and (r.json or {}).get("deleted") is True and (r.json or {}).get("room") is None, "status=%s body=%s" % (r.status, show(r)))
        r = H3.sync()
        R.check("leave.deleted_room_sync_404", r.status == 404 and "error" in (r.json or {}), "status=%s body=%s" % (r.status, show(r)))

        # ---- 房主顺延给最早加入者 ----
        ch4, ca4, cb4 = new_client("r4-host"), new_client("r4-a"), new_client("r4-b")
        rr, H4 = make_room(ch4, "顺延测试房", "初代房主")
        code4 = H4.code
        rja, A4 = join_peer(ca4, code4, "最早加入者")
        rjb, B4 = join_peer(cb4, code4, "后来者")
        H4.sync(since=0)
        R.check("migration.setup_three_players", rr.status == 200 and rja.status == 200 and rjb.status == 200, "statuses=%s,%s,%s" % (rr.status, rja.status, rjb.status))
        if not (rr.status == 200 and rja.status == 200 and rjb.status == 200):
            raise RuntimeError("顺延测试房创建失败")
        r = H4.act("leave")
        j = r.json or {}
        rroom = j.get("room") or {}
        R.check("migration.host_leave_promotes_earliest_joined",
                r.status == 200 and j.get("deleted") is False and j.get("hostChanged") is True
                and rroom.get("hostId") == A4.pid and j.get("hostId") == A4.pid
                and [p["id"] for p in rroom.get("players") or []] == [A4.pid, B4.pid],
                "status=%s body=%s" % (r.status, show(r)))
        r = A4.sync()
        got = (r.json or {}).get("events") or []
        lv = next((e for e in got if e.get("type") == "leave" and e.get("from") == H4.pid), {})
        R.check("migration.remaining_players_see_leave_with_new_host_id",
                r.status == 200 and ((r.json or {}).get("room") or {}).get("hostId") == A4.pid and len(r.json["players"]) == 2
                and (lv.get("data") or {}).get("newHostId") == A4.pid and (lv.get("data") or {}).get("reason") == "left",
                "events=%s" % got)
        r = A4.act("setMap", map="nuketown")
        R.check("migration.new_host_gains_host_permissions", r.status == 200 and ((r.json or {}).get("room") or {}).get("map") == "nuketown", "status=%s body=%s" % (r.status, show(r)))
        r = B4.act("setMap", map="harbor")
        R.check("migration.non_host_still_403_on_setMap", r.status == 403 and "error" in (r.json or {}), "status=%s body=%s" % (r.status, show(r)))
        r = B4.act("start")
        R.check("migration.non_host_still_403_on_start", r.status == 403 and "error" in (r.json or {}), "status=%s body=%s" % (r.status, show(r)))
        r = A4.act("start")
        R.check("migration.new_host_can_start",
                r.status == 200 and ((r.json or {}).get("room") or {}).get("state") == "playing"
                and ((r.json or {}).get("event") or {}).get("type") == "start",
                "status=%s body=%s" % (r.status, show(r)))
        r = B4.act("leave")
        R.check("migration.leave_during_playing_keeps_state_playing",
                r.status == 200 and ((r.json or {}).get("room") or {}).get("state") == "playing"
                and [p["id"] for p in ((r.json or {}).get("room") or {}).get("players") or []] == [A4.pid],
                "status=%s body=%s" % (r.status, show(r)))
        r = A4.act("finish")
        R.check("migration.remaining_host_can_finish", r.status == 200 and ((r.json or {}).get("room") or {}).get("state") == "ended", "status=%s body=%s" % (r.status, show(r)))
        r = A4.act("leave")
        R.check("migration.room_deleted_when_last_player_leaves", r.status == 200 and (r.json or {}).get("deleted") is True, "status=%s body=%s" % (r.status, show(r)))

        # ---- close 房主关房 ----
        ch5, cg5 = new_client("r5-host"), new_client("r5-guest")
        rr, H5 = make_room(ch5, "关房测试房", "房主五号")
        code5 = H5.code
        _, G5 = join_peer(cg5, code5, "客人五号")
        H5.sync(since=0)
        G5.sync(since=0)
        r = G5.act("close")
        R.check("close.non_host_403", r.status == 403 and "error" in (r.json or {}), "status=%s body=%s" % (r.status, show(r)))
        r = H5.act("close")
        R.check("close.host_ok",
                r.status == 200 and (r.json or {}).get("ok") is True and (r.json or {}).get("closed") is True
                and (r.json or {}).get("room") is None and (r.json or {}).get("code") == code5,
                "status=%s body=%s" % (r.status, show(r)))
        r = G5.sync()
        R.check("close.guest_sync_404", r.status == 404 and "error" in (r.json or {}), "status=%s body=%s" % (r.status, show(r)))
        r = H5.sync()
        R.check("close.host_sync_404", r.status == 404 and "error" in (r.json or {}), "status=%s body=%s" % (r.status, show(r)))
        r = new_client("r5-late").post("/api/room/join", {"code": code5, "playerName": "路人"})
        R.check("close.join_404", r.status == 404 and "error" in (r.json or {}), "status=%s body=%s" % (r.status, show(r)))
        listed_codes = [x.get("code") for x in (host.get("/api/rooms").json or {}).get("rooms", [])]
        R.check("close.rooms_removed_from_list", code3 not in listed_codes and code4 not in listed_codes and code5 not in listed_codes and code not in listed_codes, "rooms=%s" % listed_codes)

        # ------------------------------------------------------------------
        R.section("8. 空闲清理 / 房主豁免 / 容量 / 环形队列 / 并发")
        ch6, cg6 = new_client("r6-host"), new_client("r6-guest")
        rr, H6 = make_room(ch6, "清理测试房", "房主六号")
        code6 = H6.code
        _, G6 = join_peer(cg6, code6, "挂机者")
        h6s = H6.sync(since=0)
        R.check("cleanup.setup_two_players", rr.status == 200 and h6s.status == 200 and len(h6s.json["players"]) == 2, "statuses=%s,%s players=%s" % (rr.status, h6s.status, len((h6s.json or {}).get("players", []))))
        if rr.status != 200 or h6s.status != 200:
            raise RuntimeError("清理测试房创建失败")
        ch7 = new_client("r7-host")
        rr7, H7 = make_room(ch7, "房主豁免房", "房主七号")
        code7 = H7.code
        R.check("cleanup.host_only_room_created", rr7.status == 200, "status=%s body=%s" % (rr7.status, show(rr7)))
        t0 = time.monotonic()
        guest_removed_at = None
        live_events = []
        while time.monotonic() - t0 < IDLE_TIMEOUT + CLEAN_INTERVAL * 6 + 3.0:
            time.sleep(0.25)
            sr = H6.sync()
            if sr.status != 200:
                break
            live_events.extend(sr.json.get("events") or [])
            timeout_ev = [e for e in live_events if e.get("type") == "leave" and (e.get("data") or {}).get("playerId") == G6.pid and (e.get("data") or {}).get("reason") == "timeout"]
            if timeout_ev and player_in(sr.json, G6.pid) is None:
                guest_removed_at = time.monotonic() - t0
                break
        R.check("cleanup.idle_non_host_removed_after_timeout",
                guest_removed_at is not None and guest_removed_at >= IDLE_TIMEOUT - 0.05,
                "removed_at=%s idle_timeout=%s events=%s" % (guest_removed_at, IDLE_TIMEOUT, [(e.get("type"), (e.get("data") or {}).get("reason")) for e in live_events]))
        R.check("cleanup.removal_happens_within_interval_grace",
                guest_removed_at is not None and guest_removed_at <= IDLE_TIMEOUT + CLEAN_INTERVAL + 1.5,
                "removed_at=%s expected<=%s" % (guest_removed_at, IDLE_TIMEOUT + CLEAN_INTERVAL + 1.5))
        timeout_events = [e for e in live_events if e.get("type") == "leave" and (e.get("data") or {}).get("playerId") == G6.pid]
        R.check("cleanup.leave_timeout_event_broadcast_to_host",
                len(timeout_events) == 1 and timeout_events[0].get("from") == G6.pid and (timeout_events[0].get("data") or {}).get("reason") == "timeout" and (timeout_events[0].get("data") or {}).get("name") == "挂机者",
                "timeout_events=%s" % timeout_events)
        final6 = H6.sync()
        R.check("cleanup.host_survives_as_only_player_and_host",
                final6.status == 200 and [p["id"] for p in final6.json["players"]] == [H6.pid]
                and final6.json["room"]["state"] == "lobby" and final6.json["room"]["hostId"] == H6.pid and final6.json.get("events") == [],
                "players=%s room=%s" % ([p.get("id") for p in (final6.json or {}).get("players", [])], (final6.json or {}).get("room", {}).get("hostId")))
        r = G6.sync()
        R.check("cleanup.removed_guest_sync_403", r.status == 403 and "error" in (r.json or {}), "status=%s body=%s" % (r.status, show(r)))
        time.sleep(max(0.0, IDLE_TIMEOUT + CLEAN_INTERVAL - (time.monotonic() - t0)))
        r = H7.sync()
        listed7 = (host.get("/api/rooms").json or {}).get("rooms") or []
        entry7 = next((x for x in listed7 if x.get("code") == code7), None)
        R.check("cleanup.idle_host_never_removed_room_never_emptied",
                r.status == 200 and entry7 is not None and entry7.get("players") == 1 and [p["id"] for p in r.json["players"]] == [H7.pid],
                "sync=%s entry=%s" % (r.status, entry7))
        R.check("cleanup.health_rooms_matches_list", (host.get("/api/health").json or {}).get("rooms") == len(listed7), "health=%s list=%d" % ((host.get("/api/health").json or {}).get("rooms"), len(listed7)))
        H6.act("close")
        H7.act("close")

        # ---- 8 人容量 ----
        ch8 = new_client("r8-host")
        rr, H8 = make_room(ch8, "满员测试房", "房主八号")
        code8 = H8.code
        guests8 = []
        join_ok = True
        join_detail = ""
        for i in range(1, 8):
            rj, gp = join_peer(new_client("r8-g%d" % i), code8, "队员%02d" % i)
            if rj.status != 200:
                join_ok = False
                join_detail += "join#%d: %s %s; " % (i, rj.status, show(rj))
            guests8.append(gp)
        s8 = H8.sync()
        R.check("capacity.eight_players_can_join",
                rr.status == 200 and join_ok and s8.status == 200 and len(s8.json["players"]) == 8
                and len(s8.json["room"]["players"]) == 8 and s8.json["room"]["hostId"] == H8.pid,
                "create=%s %s players=%s" % (rr.status, join_detail, len((s8.json or {}).get("players", []))))
        teams = [p.get("team") for p in (s8.json or {}).get("players", [])]
        R.check("capacity.auto_team_balance_4v4", teams.count(0) == 4 and teams.count(1) == 4, "teams=%s" % teams)
        if rr.status == 200 and join_ok:
            r = new_client("r8-g8").post("/api/room/join", {"code": code8, "playerName": "第九人"})
            R.check("capacity.ninth_join_rejected_409", r.status == 409 and "error" in (r.json or {}) and "满" in (r.json or {}).get("error", ""), "status=%s body=%s" % (r.status, show(r)))
            s8b = H8.sync()
            R.check("capacity.roster_unchanged_after_reject",
                    s8b.status == 200 and [p["id"] for p in s8b.json["players"]] == [H8.pid] + [g.pid for g in guests8] and s8b.json.get("events") == [],
                    "players=%s" % len((s8b.json or {}).get("players", [])))
            r = H8.act("close")
            R.check("capacity.full_room_closed", r.status == 200 and (r.json or {}).get("closed") is True, "body=%s" % show(r))

        # ---- 256 环形事件队列 ----
        ch9 = new_client("r9-host")
        rr, H9 = make_room(ch9, "环形队列房", "房主九号")
        base_ring = H9.sync(since=0)
        R.check("ring.setup_join_seq_1", rr.status == 200 and base_ring.status == 200 and base_ring.json.get("lastSeq") == 1, "lastSeq=%s" % ((base_ring.json or {}).get("lastSeq")))
        if rr.status != 200:
            raise RuntimeError("环形队列房创建失败")
        cursor0 = H9.cursor
        total_sent = 0
        batches_ok = True
        batches_detail = ""
        remaining = 300
        while remaining > 0:
            n = min(64, remaining)
            batch = [{"type": "ping", "data": {"n": total_sent + i}} for i in range(n)]
            rr9 = H9.sync(events=batch)
            if rr9.status != 200 or rr9.json.get("lastSeq") != cursor0 + total_sent + n:
                batches_ok = False
                batches_detail += "status=%s lastSeq=%s expected=%s; " % (rr9.status, (rr9.json or {}).get("lastSeq"), cursor0 + total_sent + n)
                break
            total_sent += n
            remaining -= n
        R.check("ring.300_events_uploaded_in_batches", batches_ok and total_sent == 300, batches_detail)
        final_seq = cursor0 + total_sent
        rr9 = H9.sync(since=0)
        evs = (rr9.json or {}).get("events") or []
        ev_seq = [e.get("seq") for e in evs]
        R.check("ring.retains_only_latest_256",
                rr9.status == 200 and len(evs) == 256 and ev_seq[0] == final_seq - 255 and ev_seq[-1] == final_seq and rr9.json.get("lastSeq") == final_seq,
                "len=%s first=%s last=%s lastSeq=%s final=%s" % (len(evs), ev_seq[:1], ev_seq[-1:], (rr9.json or {}).get("lastSeq"), final_seq))
        R.check("ring.seq_contiguous_and_latest_events_intact",
                ev_seq == list(range(final_seq - 255, final_seq + 1)) and all(e.get("type") == "ping" and e.get("from") == H9.pid for e in evs)
                and [e["data"].get("n") for e in evs] == list(range(44, 300)),
                "first_data=%s last_data=%s" % (evs[0]["data"] if evs else None, evs[-1]["data"] if evs else None))
        rr9 = H9.sync(since=final_seq)
        R.check("ring.since_last_returns_empty", rr9.status == 200 and rr9.json.get("events") == [] and rr9.json.get("lastSeq") == final_seq, "body=%s" % show(rr9))
        rr9 = H9.sync(since=final_seq - 10)
        tail = (rr9.json or {}).get("events") or []
        R.check("ring.since_incremental_returns_only_newer_events",
                rr9.status == 200 and [e["seq"] for e in tail] == list(range(final_seq - 9, final_seq + 1))
                and [e["data"]["n"] for e in tail] == list(range(290, 300)),
                "seqs=%s" % [e.get("seq") for e in tail])
        rr9 = H9.sync(since=2)
        gap_evs = (rr9.json or {}).get("events") or []
        R.check("ring.since_before_oldest_returns_all_retained_with_gap_visible",
                rr9.status == 200 and len(gap_evs) == 256 and gap_evs[0]["seq"] == final_seq - 255 and rr9.json.get("lastSeq") == final_seq and gap_evs[0]["seq"] > 2 + 1,
                "len=%s first=%s" % (len(gap_evs), gap_evs[0]["seq"] if gap_evs else None))
        rr9 = H9.sync(events=[{"type": "ping", "data": {"i": i}} for i in range(65)])
        R.check("ring.over_64_events_per_sync_400", rr9.status == 400 and "error" in (rr9.json or {}), "status=%s body=%s" % (rr9.status, show(rr9)))
        rr9 = H9.sync(since=final_seq)
        R.check("ring.rejected_batch_not_appended", rr9.status == 200 and rr9.json.get("lastSeq") == final_seq and rr9.json.get("events") == [], "lastSeq=%s" % ((rr9.json or {}).get("lastSeq")))
        H9.act("close")

        # ---- 多线程并发 sync ----
        ch10 = new_client("r10-host")
        rr, HC = make_room(ch10, "并发测试房", "房主并发")
        code10 = HC.code
        workers = [HC]
        worker_join_ok = rr.status == 200
        for i in range(1, 4):
            rj, wp = join_peer(new_client("r10-w%d" % i), code10, "并发工%02d" % i)
            worker_join_ok = worker_join_ok and rj.status == 200
            workers.append(wp)
        setup = HC.sync(since=0)
        R.check("concurrency.setup_4_players", worker_join_ok and setup.status == 200 and len(setup.json["players"]) == 4 and setup.json["lastSeq"] == 4, "lastSeq=%s" % ((setup.json or {}).get("lastSeq")))
        if not (worker_join_ok and setup.status == 200):
            raise RuntimeError("并发测试房创建失败")
        errors = []
        statuses = []
        statuses_lock = threading.Lock()

        def worker(peer, iterations=20):
            for i in range(iterations):
                try:
                    resp = peer.sync(
                        state={"pos": {"x": i, "y": float(len(peer.pid)), "z": -i}},
                        events=[{"type": "shot", "data": {"n": i}}, {"type": "ping", "data": {"n": i}}],
                    )
                    with statuses_lock:
                        statuses.append(resp.status)
                    if resp.status != 200:
                        with statuses_lock:
                            errors.append("status=%s body=%s" % (resp.status, show(resp)))
                except Exception as exc:  # noqa: BLE001
                    with statuses_lock:
                        errors.append(repr(exc))

        threads = [threading.Thread(target=worker, args=(peer, 20), name="selftest-worker-%d" % idx) for idx, peer in enumerate(workers)]
        for t in threads:
            t.start()
        for t in threads:
            t.join(timeout=30)
        alive = [t.name for t in threads if t.is_alive()]
        R.check("concurrency.80_parallel_sync_all_200",
                not errors and not alive and len(statuses) == 80 and all(s == 200 for s in statuses),
                "errors=%s alive=%s count=%s" % (errors[:4], alive, len(statuses)))
        final10 = HC.sync(since=0)
        all_ev = (final10.json or {}).get("events") or []
        seqs10 = [e.get("seq") for e in all_ev]
        expected_total = 4 + 80 * 2
        R.check("concurrency.event_seqs_unique_contiguous_no_lost_update",
                final10.status == 200 and len(all_ev) == expected_total and len(set(seqs10)) == expected_total
                and seqs10 == list(range(1, expected_total + 1)) and final10.json.get("lastSeq") == expected_total,
                "len=%s unique=%s lastSeq=%s expected=%s" % (len(all_ev), len(set(seqs10)), (final10.json or {}).get("lastSeq"), expected_total))
        per_worker = {}
        for e in all_ev:
            if e.get("type") == "shot":
                per_worker[e["from"]] = per_worker.get(e["from"], 0) + 1
        R.check("concurrency.all_four_threads_events_present", all(per_worker.get(w.pid) == 20 for w in workers), "per_worker=%s" % per_worker)
        final_players = {p["id"]: p for p in (final10.json or {}).get("players", [])}
        R.check("concurrency.final_state_matches_each_thread_last_sync",
                all(((final_players.get(w.pid) or {}).get("pos") or {}).get("x") == 19 for w in workers),
                "pos=%s" % {pid: p.get("pos") for pid, p in final_players.items()})
        r = HC.act("close")
        R.check("concurrency.room_closed", r.status == 200 and (r.json or {}).get("closed") is True, "body=%s" % show(r))

        # ------------------------------------------------------------------
        R.section("9. 默认启动参数（0.0.0.0 / 30s / 90s）与无 --html 兜底页")
        port2 = free_port("0.0.0.0")
        proc2 = ServerProc(["--port", str(port2)], out2, port2)
        ready2 = proc2.wait_ready(10.0)
        boot2 = proc2.output()
        R.check("default_server.ready", ready2, "默认参数服务器未就绪: " + boot2[-600:])
        R.check("default_server.binds_0_0_0_0_and_prints_lan_ip_and_urls",
                ("0.0.0.0:%d" % port2) in boot2 and "本机局域网 IP" in boot2 and "访问地址" in boot2
                and ("http://127.0.0.1:%d/" % port2) in boot2,
                "启动输出: " + boot2[:600])
        R.check("default_server.prints_default_cleanup_30s_idle_90s", "每 30s" in boot2 and "90s" in boot2, "启动输出: " + boot2[:600])
        c_default = Client("127.0.0.1", port2, "default")
        r = c_default.get("/")
        fallback = r.raw.decode("utf-8", "replace")
        R.check("default_server.fallback_html_without_html_arg",
                r.status == 200 and r.headers.get("content-type", "").startswith("text/html")
                and "断层行动 2.4 Beta 1" in fallback and "--html" in fallback,
                "status=%s len=%d" % (r.status, len(r.raw)))
        r = c_default.get("/api/health")
        R.check("default_server.health_ok",
                r.status == 200 and (r.json or {}).get("ok") is True and (r.json or {}).get("rooms") == 0 and (r.json or {}).get("version") == "2.4-beta1",
                "status=%s body=%s" % (r.status, show(r)))

        R.section("10. 服务器启动输出摘录")
        R.line("--- 自测实例（127.0.0.1，--html 指定夹具）---")
        R.line(proc.output().strip())
        R.line("--- 默认参数实例（0.0.0.0，无 --html）---")
        R.line(proc2.output().strip())
    finally:
        if proc is not None:
            proc.stop()
        if proc2 is not None:
            proc2.stop()
        for path in (fixture, out1, out2):
            try:
                path.unlink()
            except OSError:
                pass


def main():
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace", line_buffering=True)
    except Exception:
        pass
    R = Reporter(LOG_PATH)
    R.line("断层行动 2.4 Beta 1 · lan_server.py 自测")
    R.line("时间   : %s" % time.strftime("%Y-%m-%d %H:%M:%S"))
    R.line("Python : %s (%s)" % (sys.version.split()[0], sys.executable))
    R.line("服务器 : %s" % SERVER)
    R.line("参数   : --clean-interval %s --idle-timeout %s（自测专用加速；服务器默认 30s / 90s）" % (CLEAN_INTERVAL, IDLE_TIMEOUT))
    try:
        run(R)
    except Exception:
        R.check("selftest.completed_without_exception", False, "自测流程异常中断:\n" + traceback.format_exc())
    R.line("")
    R.line("=" * 60)
    R.line("结果: %d PASS / %d FAIL / 共 %d 项" % (R.passed, R.failed, R.passed + R.failed))
    R.line("日志: %s" % LOG_PATH)
    R.line("=" * 60)
    R.close()
    return 0 if R.failed == 0 and R.passed > 0 else 1


if __name__ == "__main__":
    sys.exit(main())
