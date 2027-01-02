#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""断层行动 2.4 Beta 1 · 局域网联机服务器。

仅使用 Python 3 标准库，无第三方依赖。
用法:
    python lan_server.py --html "<HTML路径>" [--port 8765]

特性:
    * 同源托管游戏 HTML（GET /），避免 file:// 的 CORS 问题
    * /api/* 全部返回 JSON，所有响应带 CORS 与 no-cache
    * 内存房间、房主权限、原子上报同步、每房间 256 条环形事件队列
    * 30s 周期清理 90s 无同步的非房主玩家（可用参数调小，仅用于自测）
"""

from __future__ import annotations

import argparse
import copy
import hmac
import json
import math
import os
import re
import secrets
import socket
import sys
import threading
import time
import traceback
import unicodedata
from collections import deque
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

# ---------------------------------------------------------------------------
# 常量
# ---------------------------------------------------------------------------
GAME_NAME = "断层行动 2.4 Beta 1"
VERSION = "2.4-beta1"

CAPACITY = 8
MAX_BODY_BYTES = 1024 * 1024          # 1MB 请求体上限
EVENT_RING_SIZE = 256                 # 每房间保留最近 256 条事件
MAX_EVENTS_PER_SYNC = 64              # 单次 sync 最多携带的事件数
MAX_EVENT_DATA_BYTES = 2048           # 单条事件 data 序列化后的上限
DEFAULT_CLEAN_INTERVAL = 30.0         # 清理线程扫描间隔（秒）
DEFAULT_IDLE_TIMEOUT = 90.0           # 非房主多少秒无同步视为离线（秒）

ROOM_CODE_RE = re.compile(r"^[A-Z0-9]{4,6}$")
ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # 去掉易混淆的 I/O/0/1
CLIENT_EVENT_TYPES = ("shot", "hit", "kill", "chat", "emote", "ping")
CHAT_MAX_LEN = 200
NAME_MAX_LEN = 24
ROOM_NAME_MAX_LEN = 40
MAP_MODE_MAX_LEN = 32
POSE_MAX_LEN = 24
SKIN_MAX_LEN = 32
EMOTE_MAX_LEN = 32
LOADOUT_MAX_BYTES = 4096
SCORE_MAX = 10 ** 9

DEFAULT_MODE = "tdm"
DEFAULT_MAP = "harbor"

_MISSING = object()


def now_ms():
    return int(time.time() * 1000)


class ApiError(Exception):
    """可预期的业务错误：统一转成 HTTP 4xx/5xx JSON {"error": ...}。"""

    def __init__(self, status, message, close=False):
        super().__init__(message)
        self.status = int(status)
        self.message = str(message)
        self.close = close


# ---------------------------------------------------------------------------
# 校验 / 清洗小工具
# ---------------------------------------------------------------------------
def _is_number(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def _safe_utf8(text):
    try:
        text.encode("utf-8")
        return text
    except UnicodeEncodeError:
        return text.encode("utf-8", "replace").decode("utf-8")


def _sanitize_json(value):
    """递归把孤立代理项等非法 UTF-8 字符替换掉，保证之后的序列化安全。"""
    if isinstance(value, str):
        return _safe_utf8(value)
    if isinstance(value, list):
        return [_sanitize_json(v) for v in value]
    if isinstance(value, dict):
        return {_safe_utf8(k): _sanitize_json(v) for k, v in value.items()}
    return value


def _clean_text(value, field, max_len, allow_empty=False):
    if not isinstance(value, str):
        raise ApiError(400, "%s 必须是字符串" % field)
    value = _safe_utf8(value)
    chars = []
    for ch in value:
        if ch in "\r\n\t":
            chars.append(" ")
            continue
        if unicodedata.category(ch).startswith("C"):
            continue  # 控制字符 / 零宽字符等一律剔除
        chars.append(ch)
    text = "".join(chars).strip()
    if not text and not allow_empty:
        raise ApiError(400, "%s 不能为空" % field)
    if len(text) > max_len:
        raise ApiError(400, "%s 过长（最多 %d 个字符）" % (field, max_len))
    return text


def _clean_optional_text(value, field, default, max_len):
    if value is None:
        return default
    if not isinstance(value, str):
        raise ApiError(400, "%s 必须是字符串" % field)
    text = _clean_text(value, field, max_len, allow_empty=True)
    return text or default


def _finite_float(value, field):
    if not _is_number(value):
        raise ApiError(400, "%s 必须是数字" % field)
    try:
        number = float(value)
    except (OverflowError, ValueError):
        raise ApiError(400, "%s 数值超出范围" % field)
    if not math.isfinite(number):
        raise ApiError(400, "%s 必须是有限数字" % field)
    return number


def _validate_int_counter(value, field):
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ApiError(400, "%s 必须是非负整数" % field)
    if isinstance(value, float):
        if not math.isfinite(value) or not value.is_integer():
            raise ApiError(400, "%s 必须是非负整数" % field)
        value = int(value)
    if value < 0 or value > SCORE_MAX:
        raise ApiError(400, "%s 超出范围（0-%d）" % (field, SCORE_MAX))
    return value


def _validate_loadout_value(value):
    if value is not None and not isinstance(value, (dict, list, str)):
        raise ApiError(400, "loadout 必须是对象、数组或字符串")
    value = _sanitize_json(value)
    try:
        encoded = json.dumps(value, ensure_ascii=False, allow_nan=False)
    except (TypeError, ValueError):
        raise ApiError(400, "loadout 含有非法数值")
    if len(encoded.encode("utf-8")) > LOADOUT_MAX_BYTES:
        raise ApiError(400, "loadout 过大（序列化后最多 4KB）")
    return copy.deepcopy(value)


def _validate_emote_id(value):
    if isinstance(value, bool):
        raise ApiError(400, "emote id 非法")
    if isinstance(value, int):
        if 0 <= value <= SCORE_MAX:
            return value
        raise ApiError(400, "emote id 超出范围")
    if isinstance(value, str):
        return _clean_text(value, "emote id", EMOTE_MAX_LEN)
    raise ApiError(400, "emote id 必须是字符串或整数")


# ---------------------------------------------------------------------------
# 内存状态
# ---------------------------------------------------------------------------
def _public_player(player):
    """玩家对外的公开视图：绝不含 token。"""
    return {
        "id": player["id"],
        "name": player["name"],
        "team": player["team"],
        "ready": player["ready"],
        "skin": player["skin"],
        "loadout": copy.deepcopy(player["loadout"]),
        "pos": {
            "x": player["pos"]["x"],
            "y": player["pos"]["y"],
            "z": player["pos"]["z"],
        },
        "yaw": player["yaw"],
        "pitch": player["pitch"],
        "pose": player["pose"],
        "hp": player["hp"],
        "kills": player["kills"],
        "deaths": player["deaths"],
        "score": player["score"],
        "joinedAt": player["joinedAt"],
        "lastSeen": player["lastSeen"],
    }


def _public_room(room):
    return {
        "code": room["code"],
        "name": room["name"],
        "mode": room["mode"],
        "map": room["map"],
        "state": room["state"],
        "hostId": room["hostId"],
        "capacity": CAPACITY,
        "players": [_public_player(p) for p in room["players"].values()],
        "createdAt": room["createdAt"],
        "updatedAt": room["updatedAt"],
        "startAt": room["startAt"],
        "endedAt": room["endedAt"],
        "lastSeq": room["nextSeq"] - 1,
    }


class GameState:
    """全部房间状态都在一把可重入锁下读写。"""

    def __init__(self, idle_timeout=DEFAULT_IDLE_TIMEOUT):
        self.lock = threading.RLock()
        self.rooms = {}
        self.idle_timeout = float(idle_timeout)

    # ----- 内部辅助（调用方必须已持锁） -----------------------------------
    def _make_player(self, name, team):
        ts = now_ms()
        return {
            "id": "p" + secrets.token_hex(8),
            "token": secrets.token_urlsafe(24),
            "name": name,
            "team": team,
            "ready": False,
            "skin": "default",
            "loadout": {},
            "pos": {"x": 0.0, "y": 0.0, "z": 0.0},
            "yaw": 0.0,
            "pitch": 0.0,
            "pose": "stand",
            "hp": 100,
            "kills": 0,
            "deaths": 0,
            "score": 0,
            "joinedAt": ts,
            "lastSeen": ts,
            "_last_seen_mono": time.monotonic(),
        }

    def _generate_code(self):
        for length in (4, 5, 6):
            for _ in range(64):
                code = "".join(secrets.choice(ROOM_CODE_ALPHABET) for _ in range(length))
                if code not in self.rooms:
                    return code
        raise ApiError(503, "房间数量已达上限，请稍后再试")

    def _append_event(self, room, from_id, etype, data):
        seq = room["nextSeq"]
        room["nextSeq"] = seq + 1
        ts = now_ms()
        event = {
            "seq": seq,
            "from": from_id,
            "type": etype,
            "data": data,
            "ts": ts,
        }
        room["events"].append(event)  # deque(maxlen=256)：自动淘汰最旧事件
        room["updatedAt"] = ts
        return event

    def _touch(self, room, player):
        ts = now_ms()
        player["lastSeen"] = ts
        player["_last_seen_mono"] = time.monotonic()
        room["updatedAt"] = ts

    def _norm_code(self, raw):
        if not isinstance(raw, str):
            raise ApiError(400, "code 必须是字符串")
        code = raw.strip().upper()
        if not ROOM_CODE_RE.match(code):
            raise ApiError(400, "房间码格式错误（应为 4-6 位大写字母或数字）")
        return code

    def _auth(self, body, touch=True):
        code = self._norm_code(body.get("code"))
        room = self.rooms.get(code)
        if room is None:
            raise ApiError(404, "房间不存在或已关闭")
        pid = body.get("playerId")
        token = body.get("token")
        if not isinstance(pid, str) or not pid:
            raise ApiError(400, "缺少 playerId")
        if not isinstance(token, str) or not token:
            raise ApiError(400, "缺少 token")
        player = room["players"].get(pid)
        if player is None:
            raise ApiError(403, "你已不在该房间（可能被移出、离线超时或房间已关闭）")
        if not hmac.compare_digest(player["token"], token):
            raise ApiError(403, "身份校验失败（token 不匹配）")
        if touch:
            self._touch(room, player)
        return room, player

    @staticmethod
    def _require_host(room, player):
        if room["hostId"] != player["id"]:
            raise ApiError(403, "仅房主可以执行该操作")

    def _cleanup_locked(self, now_mono=None):
        """移除超过 idle_timeout 未同步的非房主玩家，并删除空房。返回日志条目。"""
        now_mono = time.monotonic() if now_mono is None else now_mono
        removed = []
        for code in list(self.rooms.keys()):
            room = self.rooms.get(code)
            if room is None:
                continue
            for pid in list(room["players"].keys()):
                if pid == room["hostId"]:
                    continue  # 房主不参与超时清理
                player = room["players"][pid]
                if now_mono - player["_last_seen_mono"] > self.idle_timeout:
                    del room["players"][pid]
                    self._append_event(room, pid, "leave", {
                        "playerId": pid,
                        "name": player["name"],
                        "reason": "timeout",
                    })
                    removed.append("%s:%s(timeout)" % (code, player["name"]))
            if not room["players"]:
                del self.rooms[code]
                removed.append("%s(empty)" % code)
        return removed

    def cleanup_idle(self):
        with self.lock:
            return self._cleanup_locked()

    # ----- 只读接口 -------------------------------------------------------
    def health(self):
        with self.lock:
            self._cleanup_locked()
            return {
                "ok": True,
                "name": GAME_NAME,
                "version": VERSION,
                "rooms": len(self.rooms),
                "serverTime": now_ms(),
            }

    def list_rooms(self):
        with self.lock:
            self._cleanup_locked()
            rooms = []
            for room in self.rooms.values():
                rooms.append({
                    "code": room["code"],
                    "name": room["name"],
                    "players": len(room["players"]),
                    "capacity": CAPACITY,
                    "mode": room["mode"],
                    "map": room["map"],
                    "state": room["state"],
                })
            return {"ok": True, "rooms": rooms, "serverTime": now_ms()}

    # ----- 房间生命周期 ---------------------------------------------------
    def create_room(self, body):
        player_name = _clean_text(body.get("playerName"), "playerName", NAME_MAX_LEN)
        room_name = _clean_optional_text(body.get("name"), "name", "未命名房间", ROOM_NAME_MAX_LEN)
        mode = _clean_optional_text(body.get("mode"), "mode", DEFAULT_MODE, MAP_MODE_MAX_LEN)
        map_name = _clean_optional_text(body.get("map"), "map", DEFAULT_MAP, MAP_MODE_MAX_LEN)
        with self.lock:
            self._cleanup_locked()
            code = self._generate_code()
            ts = now_ms()
            room = {
                "code": code,
                "name": room_name,
                "mode": mode,
                "map": map_name,
                "state": "lobby",
                "hostId": None,
                "players": {},
                "events": deque(maxlen=EVENT_RING_SIZE),
                "nextSeq": 1,
                "createdAt": ts,
                "updatedAt": ts,
                "startAt": None,
                "endedAt": None,
            }
            host = self._make_player(player_name, 0)
            while host["id"] in room["players"]:
                host["id"] = "p" + secrets.token_hex(8)
            room["players"][host["id"]] = host
            room["hostId"] = host["id"]
            self.rooms[code] = room
            self._append_event(room, host["id"], "join", {
                "playerId": host["id"],
                "name": host["name"],
                "host": True,
            })
            return {
                "ok": True,
                "room": _public_room(room),
                "playerId": host["id"],
                "token": host["token"],
                "serverTime": now_ms(),
            }

    def join_room(self, body):
        code_raw = body.get("code")
        player_name = _clean_text(body.get("playerName"), "playerName", NAME_MAX_LEN)
        with self.lock:
            self._cleanup_locked()
            code = self._norm_code(code_raw)
            room = self.rooms.get(code)
            if room is None:
                raise ApiError(404, "房间不存在")
            if room["state"] == "playing":
                raise ApiError(409, "房间已开局，无法加入")
            if room["state"] == "ended":
                raise ApiError(409, "房间对局已结束，无法加入")
            if len(room["players"]) >= CAPACITY:
                raise ApiError(409, "房间已满（最多 %d 人）" % CAPACITY)
            team0 = sum(1 for p in room["players"].values() if p["team"] == 0)
            team1 = sum(1 for p in room["players"].values() if p["team"] == 1)
            team = 0 if team0 <= team1 else 1  # 自动补到人数较少的一队
            player = self._make_player(player_name, team)
            while player["id"] in room["players"]:
                player["id"] = "p" + secrets.token_hex(8)
            room["players"][player["id"]] = player
            self._append_event(room, player["id"], "join", {
                "playerId": player["id"],
                "name": player["name"],
                "host": False,
            })
            return {
                "ok": True,
                "room": _public_room(room),
                "playerId": player["id"],
                "token": player["token"],
                "serverTime": now_ms(),
            }

    # ----- 同步 -----------------------------------------------------------
    @staticmethod
    def _validate_state(player, state):
        """把 state 校验成规范化补丁；任何非法字段都会让整个请求 400，不产生半更新。"""
        if not isinstance(state, dict):
            raise ApiError(400, "state 必须是对象")
        patch = {}
        if "name" in state:
            patch["name"] = _clean_text(state["name"], "state.name", NAME_MAX_LEN)
        if "team" in state:
            team = state["team"]
            if isinstance(team, bool) or not isinstance(team, int) or team not in (0, 1):
                raise ApiError(400, "state.team 只能是 0 或 1")
            patch["team"] = team
        if "ready" in state:
            ready = state["ready"]
            if not isinstance(ready, bool):
                raise ApiError(400, "state.ready 必须是布尔值")
            patch["ready"] = ready
        if "skin" in state:
            skin = state["skin"]
            if skin is None:
                patch["skin"] = "default"
            elif isinstance(skin, str):
                patch["skin"] = _clean_text(skin, "state.skin", SKIN_MAX_LEN)
            elif isinstance(skin, int) and not isinstance(skin, bool) and 0 <= skin <= SCORE_MAX:
                patch["skin"] = skin
            else:
                raise ApiError(400, "state.skin 必须是字符串或整数")
        if "loadout" in state:
            patch["loadout"] = _validate_loadout_value(state["loadout"])
        if "pos" in state:
            raw_pos = state["pos"]
            if not isinstance(raw_pos, dict):
                raise ApiError(400, "state.pos 必须是 {x,y,z} 对象")
            pos = dict(player["pos"])
            for axis in ("x", "y", "z"):
                if axis in raw_pos:
                    pos[axis] = _finite_float(raw_pos[axis], "state.pos.%s" % axis)
            patch["pos"] = pos
        for key in ("yaw", "pitch"):
            if key in state:
                patch[key] = _finite_float(state[key], "state.%s" % key)
        if "pose" in state:
            pose = state["pose"]
            if not isinstance(pose, str):
                raise ApiError(400, "state.pose 必须是字符串")
            patch["pose"] = _clean_text(pose, "state.pose", POSE_MAX_LEN)
        if "hp" in state:
            hp = state["hp"]
            number = _finite_float(hp, "state.hp")
            patch["hp"] = hp if isinstance(hp, int) else number
        for key in ("kills", "deaths", "score"):
            if key in state:
                patch[key] = _validate_int_counter(state[key], "state.%s" % key)
        return patch

    @staticmethod
    def _normalize_client_event(player, event):
        if not isinstance(event, dict):
            raise ApiError(400, "events 的每一项必须是对象")
        etype = event.get("type")
        if not isinstance(etype, str) or etype not in CLIENT_EVENT_TYPES:
            raise ApiError(400, "不支持的客户端事件类型: %r（支持 %s）" % (etype, "/".join(CLIENT_EVENT_TYPES)))
        raw_data = event.get("data")
        if raw_data is not None and not isinstance(raw_data, dict):
            raise ApiError(400, "事件 data 必须是对象")
        data = _sanitize_json(raw_data) if raw_data is not None else {}
        if etype == "chat":
            text_src = data.get("text", event.get("text"))
            text = _clean_text(text_src, "chat.text", CHAT_MAX_LEN)
            data = {"text": text, "name": player["name"]}
        elif etype == "emote":
            id_src = data.get("id", event.get("id", event.get("emote")))
            data = {"id": _validate_emote_id(id_src), "name": player["name"]}
        else:
            try:
                encoded = json.dumps(data, ensure_ascii=False, allow_nan=False)
            except (TypeError, ValueError):
                raise ApiError(400, "事件 data 含有非法数值")
            if len(encoded.encode("utf-8")) > MAX_EVENT_DATA_BYTES:
                raise ApiError(400, "单条事件 data 过大（序列化后最多 %d 字节）" % MAX_EVENT_DATA_BYTES)
        return etype, data

    def sync(self, body):
        with self.lock:
            self._cleanup_locked()
            room, player = self._auth(body)

            # 1) 先把 state / events / since 全部校验完，再一次性应用（原子，不产生半更新）
            patch = None
            raw_state = body.get("state")
            if raw_state is not None:
                patch = self._validate_state(player, raw_state)

            normalized_events = None
            raw_events = body.get("events")
            if raw_events is not None:
                if not isinstance(raw_events, list):
                    raise ApiError(400, "events 必须是数组")
                if len(raw_events) > MAX_EVENTS_PER_SYNC:
                    raise ApiError(400, "单次 sync 最多携带 %d 条事件" % MAX_EVENTS_PER_SYNC)
                normalized_events = [self._normalize_client_event(player, ev) for ev in raw_events]

            since = body.get("since", 0)
            if since is None:
                since = 0
            if isinstance(since, bool) or not isinstance(since, int) or since < 0:
                raise ApiError(400, "since 必须是非负整数")

            # 2) 应用
            if patch:
                player.update(patch)
            if normalized_events:
                for etype, data in normalized_events:
                    self._append_event(room, player["id"], etype, data)

            # 3) 读取 since 之后的全部事件；只过滤掉「自己发出的 chat/emote」
            me = player["id"]
            events = [
                ev for ev in room["events"]
                if ev["seq"] > since
                and not (ev["from"] == me and ev["type"] in ("chat", "emote"))
            ]
            return {
                "ok": True,
                "room": _public_room(room),
                "players": [_public_player(p) for p in room["players"].values()],
                "events": events,
                "lastSeq": room["nextSeq"] - 1,
                "serverTime": now_ms(),
            }

    # ----- 动作 -----------------------------------------------------------
    def _action_payload(self, room):
        return {
            "ok": True,
            "room": _public_room(room),
            "players": [_public_player(p) for p in room["players"].values()],
            "lastSeq": room["nextSeq"] - 1,
            "serverTime": now_ms(),
        }

    def _leave_locked(self, room, player, reason="left"):
        code = room["code"]
        pid = player["id"]
        was_host = room["hostId"] == pid
        del room["players"][pid]
        if not room["players"]:
            del self.rooms[code]
            return {
                "ok": True,
                "code": code,
                "room": None,
                "players": [],
                "left": pid,
                "hostId": None,
                "hostChanged": False,
                "deleted": True,
                "serverTime": now_ms(),
            }
        new_host = None
        if was_host:
            # dict 保持加入顺序：顺延给最早加入的剩余玩家
            new_host = next(iter(room["players"].values()))["id"]
            room["hostId"] = new_host
        data = {"playerId": pid, "name": player["name"], "reason": reason}
        if new_host:
            data["newHostId"] = new_host
        self._append_event(room, pid, "leave", data)
        payload = self._action_payload(room)
        payload.update({
            "code": code,
            "left": pid,
            "hostId": room["hostId"],
            "hostChanged": bool(new_host),
            "deleted": False,
        })
        return payload

    def action(self, body):
        act = body.get("action")
        if not isinstance(act, str) or not act:
            raise ApiError(400, "缺少 action")
        nested = body.get("data")
        nested = nested if isinstance(nested, dict) else {}

        def param(*names, **kwargs):
            default = kwargs.get("default", _MISSING)
            for name in names:
                if name in body:
                    return body[name]
                if name in nested:
                    return nested[name]
            if default is not _MISSING:
                return default
            raise ApiError(400, "action %s 缺少参数 %s" % (act, names[0]))

        with self.lock:
            self._cleanup_locked()
            room, player = self._auth(body)

            if act == "ready":
                value = param("ready", "value")
                if not isinstance(value, bool):
                    raise ApiError(400, "ready 必须是布尔值 true/false")
                player["ready"] = value
                room["updatedAt"] = now_ms()
                return self._action_payload(room)

            if act == "setTeam":
                team = param("team")
                if isinstance(team, bool) or not isinstance(team, int) or team not in (0, 1):
                    raise ApiError(400, "team 只能是 0 或 1")
                player["team"] = team
                room["updatedAt"] = now_ms()
                return self._action_payload(room)

            if act == "setLoadout":
                player["loadout"] = _validate_loadout_value(param("loadout"))
                room["updatedAt"] = now_ms()
                return self._action_payload(room)

            if act == "setMap":
                self._require_host(room, player)
                if room["state"] != "lobby":
                    raise ApiError(409, "仅大厅状态可以修改地图")
                new_map = _clean_text(param("map", "mapId", "mapName"), "map", MAP_MODE_MAX_LEN)
                room["map"] = new_map
                room["updatedAt"] = now_ms()
                return self._action_payload(room)

            if act == "setMode":
                self._require_host(room, player)
                if room["state"] != "lobby":
                    raise ApiError(409, "仅大厅状态可以修改模式")
                new_mode = _clean_text(param("mode", "modeId"), "mode", MAP_MODE_MAX_LEN)
                room["mode"] = new_mode
                room["updatedAt"] = now_ms()
                return self._action_payload(room)

            if act == "start":
                self._require_host(room, player)
                if room["state"] != "lobby":
                    raise ApiError(409, "只有大厅状态可以开始游戏（当前: %s）" % room["state"])
                if len(room["players"]) < 2:
                    raise ApiError(409, "至少需要 2 名玩家才能开始")
                start_at = now_ms()
                room["state"] = "playing"
                room["startAt"] = start_at
                room["endedAt"] = None
                snapshot = [_public_player(p) for p in room["players"].values()]
                event = self._append_event(room, player["id"], "start", {
                    "map": room["map"],
                    "mode": room["mode"],
                    "startAt": start_at,
                    "players": snapshot,
                })
                payload = self._action_payload(room)
                payload["event"] = event
                return payload

            if act == "finish":
                self._require_host(room, player)
                if room["state"] != "playing":
                    raise ApiError(409, "只有进行中的对局可以结束（当前: %s）" % room["state"])
                ended_at = now_ms()
                room["state"] = "ended"
                room["endedAt"] = ended_at
                event = self._append_event(room, player["id"], "finish", {
                    "endedAt": ended_at,
                    "players": [_public_player(p) for p in room["players"].values()],
                })
                payload = self._action_payload(room)
                payload["event"] = event
                return payload

            if act == "rematch":
                self._require_host(room, player)
                if room["state"] != "ended":
                    raise ApiError(409, "只有已结束的对局可以再来一局（当前: %s）" % room["state"])
                if len(room["players"]) < 2:
                    raise ApiError(409, "至少需要 2 名玩家才能再来一局")
                room["state"] = "lobby"
                room["endedAt"] = None
                room["startAt"] = None
                room["updatedAt"] = now_ms()
                for p in room["players"].values():
                    p["ready"] = False
                return self._action_payload(room)

            if act == "chat":
                text = _clean_text(param("text", "message"), "text", CHAT_MAX_LEN)
                event = self._append_event(room, player["id"], "chat", {
                    "text": text,
                    "name": player["name"],
                })
                payload = self._action_payload(room)
                payload["event"] = event
                return payload

            if act == "emote":
                emote_id = _validate_emote_id(param("id", "emote", "emoteId"))
                event = self._append_event(room, player["id"], "emote", {
                    "id": emote_id,
                    "name": player["name"],
                })
                payload = self._action_payload(room)
                payload["event"] = event
                return payload

            if act == "kick":
                self._require_host(room, player)
                target_id = param("target", "targetId", "kickId")
                if not isinstance(target_id, str) or not target_id:
                    raise ApiError(400, "target 必须是玩家 id 字符串")
                if target_id == player["id"]:
                    raise ApiError(400, "房主不能踢出自己，请使用 close 或 leave")
                target = room["players"].get(target_id)
                if target is None:
                    raise ApiError(404, "目标玩家不在房间")
                del room["players"][target_id]
                self._append_event(room, player["id"], "kick", {
                    "playerId": target_id,
                    "name": target["name"],
                    "by": player["id"],
                })
                self._append_event(room, target_id, "leave", {
                    "playerId": target_id,
                    "name": target["name"],
                    "reason": "kicked",
                    "by": player["id"],
                })
                payload = self._action_payload(room)
                payload["kicked"] = target_id
                return payload

            if act == "close":
                self._require_host(room, player)
                code = room["code"]
                del self.rooms[code]
                return {
                    "ok": True,
                    "closed": True,
                    "code": code,
                    "room": None,
                    "serverTime": now_ms(),
                }

            if act == "leave":
                return self._leave_locked(room, player, "left")

            raise ApiError(400, "不支持的 action: %s" % act)

    def leave(self, body):
        with self.lock:
            self._cleanup_locked()
            room, player = self._auth(body)
            return self._leave_locked(room, player, "left")


# ---------------------------------------------------------------------------
# HTTP 层
# ---------------------------------------------------------------------------
COMMON_HEADERS = (
    ("Access-Control-Allow-Origin", "*"),
    ("Access-Control-Allow-Methods", "GET, POST, OPTIONS"),
    ("Access-Control-Allow-Headers", "Content-Type"),
    ("Access-Control-Max-Age", "600"),
    ("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0"),
    ("Pragma", "no-cache"),
    ("Expires", "0"),
    ("X-Content-Type-Options", "nosniff"),
)

FALLBACK_HTML = """<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>断层行动 2.4 Beta 1 · 局域网联机服务器</title>
<style>
body{margin:0;background:#0d1117;color:#e6edf3;font-family:system-ui,"Microsoft YaHei",sans-serif;
display:flex;min-height:100vh;align-items:center;justify-content:center}
main{max-width:640px;padding:32px;line-height:1.8}
h1{font-size:22px;margin:0 0 12px;color:#7ee787}
code{background:#161b22;padding:2px 6px;border-radius:4px;color:#ffa657}
small{color:#8b949e}
</style></head><body><main>
<h1>断层行动 2.4 Beta 1 · 局域网联机服务器已启动</h1>
<p>当前启动时没有指定 <code>--html "&lt;HTML路径&gt;"</code>，因此这里显示的是内置提示页。</p>
<p>请关闭本窗口，改用：<br><code>python lan_server.py --html "断层行动html 2.4 Beta1.html"</code></p>
<p>接口自检：<code>GET /api/health</code> · <code>GET /api/rooms</code></p>
<p><small>同源托管 · CORS 已开启 · 所有响应 no-cache</small></p>
</main></body></html>
"""


class LanHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version = "DuanCengLAN/1.0"
    sys_version = ""
    state = None       # type: GameState
    html_bytes = b""
    html_source = ""

    # 静默默认访问日志（避免大量轮询刷屏 / 管道阻塞）；真正的异常由 _dispatch 打到 stderr
    def log_message(self, fmt, *args):
        return

    def setup(self):
        super().setup()
        try:
            self.request.settimeout(30)
        except OSError:
            pass

    # ----- 响应输出 -------------------------------------------------------
    def _send(self, status, body=b"", content_type="application/json; charset=utf-8",
              extra=None, close=None, head_only=False):
        if isinstance(body, str):
            body = body.encode("utf-8")
        if close is None:
            close = self.close_connection
        try:
            self.send_response(status)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(body)))
            for key, value in COMMON_HEADERS:
                self.send_header(key, value)
            if extra:
                for key, value in extra.items():
                    self.send_header(key, value)
            if close:
                self.send_header("Connection", "close")
                self.close_connection = True
            self.end_headers()
            if not head_only and body and status not in (204, 304):
                try:
                    self.wfile.write(body)
                except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError, OSError):
                    self.close_connection = True
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError, OSError):
            self.close_connection = True

    def _send_json(self, status, payload, close=False, head_only=False, extra=None):
        try:
            body = json.dumps(payload, ensure_ascii=False, allow_nan=False,
                              separators=(",", ":")).encode("utf-8")
        except (UnicodeEncodeError, ValueError):
            # 兜底：孤立代理项等无法以 UTF-8 直出时退回 \uXXXX 转义
            body = json.dumps(payload, ensure_ascii=True, allow_nan=False,
                              separators=(",", ":")).encode("ascii")
        self._send(status, body, "application/json; charset=utf-8",
                   extra=extra, close=close, head_only=head_only)

    def _send_error(self, status, message, close=False, extra=None):
        self._send_json(status, {"error": message}, close=close, extra=extra)

    # ----- 请求体读取 -----------------------------------------------------
    def _read_json(self):
        ctype = self.headers.get("Content-Type", "")
        media = ctype.split(";", 1)[0].strip().lower()
        if media != "application/json":
            raise ApiError(415, "Content-Type 必须是 application/json", close=True)
        if self.headers.get("Transfer-Encoding"):
            raise ApiError(411, "不支持分块传输，请提供 Content-Length", close=True)
        raw_len = self.headers.get("Content-Length")
        if raw_len is None:
            raise ApiError(411, "缺少 Content-Length", close=True)
        try:
            length = int(raw_len.strip())
        except (TypeError, ValueError):
            raise ApiError(400, "Content-Length 非法", close=True)
        if length < 0:
            raise ApiError(400, "Content-Length 非法", close=True)
        if length > MAX_BODY_BYTES:
            raise ApiError(413, "请求体超过 1MB（%d 字节）限制" % MAX_BODY_BYTES, close=True)
        try:
            raw = self.rfile.read(length)
        except (socket.timeout, TimeoutError, OSError):
            raise ApiError(408, "读取请求体超时", close=True)
        if len(raw) != length:
            raise ApiError(400, "请求体不完整", close=True)
        if not raw.strip():
            raise ApiError(400, "请求体不能为空")
        try:
            text = raw.decode("utf-8")
        except UnicodeDecodeError:
            raise ApiError(400, "请求体必须是 UTF-8 编码的 JSON")

        def _reject_constant(token):
            raise ValueError("非法 JSON 常量: %s" % token)

        try:
            obj = json.loads(text, parse_constant=_reject_constant)
        except (ValueError, RecursionError):
            raise ApiError(400, "JSON 解析失败")
        if not isinstance(obj, dict):
            raise ApiError(400, "请求体必须是 JSON 对象")
        return obj

    # ----- 路由 -----------------------------------------------------------
    def _dispatch(self, method):
        try:
            try:
                path = urlsplit(self.path).path
            except ValueError:
                self._send_error(400, "非法请求路径", close=True)
                return

            if method == "OPTIONS":
                self._send(204, b"", "text/plain; charset=utf-8")
                return

            if path == "/":
                if method in ("GET", "HEAD"):
                    self._send(200, self.html_bytes, "text/html; charset=utf-8",
                               head_only=(method == "HEAD"))
                    return
                self._send_error(405, "Method Not Allowed（/ 仅支持 GET）",
                                 extra={"Allow": "GET, HEAD, OPTIONS"},
                                 close=(method not in ("GET", "HEAD")))
                return

            if not path.startswith("/api/"):
                # 任何其他路径一律 404：服务器从不按 URL 映射文件系统，天然拒绝路径穿越
                self._send_error(404, "资源不存在", close=(method not in ("GET", "HEAD", "OPTIONS")))
                return

            try:
                if path in ("/api/health", "/api/rooms"):
                    if method not in ("GET", "HEAD"):
                        self._send_error(405, "Method Not Allowed（该接口仅支持 GET）",
                                         extra={"Allow": "GET, HEAD, OPTIONS"}, close=True)
                        return
                    if path == "/api/health":
                        payload = self.state.health()
                    else:
                        payload = self.state.list_rooms()
                    self._send_json(200, payload, head_only=(method == "HEAD"))
                    return

                post_routes = {
                    "/api/room/create": self.state.create_room,
                    "/api/room/join": self.state.join_room,
                    "/api/room/sync": self.state.sync,
                    "/api/room/action": self.state.action,
                    "/api/room/leave": self.state.leave,
                }
                handler = post_routes.get(path)
                if handler is not None:
                    if method != "POST":
                        self._send_error(405, "Method Not Allowed（该接口仅支持 POST）",
                                         extra={"Allow": "POST, OPTIONS"}, close=True)
                        return
                    body = self._read_json()
                    payload = handler(body)
                    self._send_json(200, payload)
                    return

                self._send_error(404, "接口不存在",
                                 close=(method not in ("GET", "HEAD", "OPTIONS")))
            except ApiError as exc:
                self._send_error(exc.status, exc.message, close=exc.close)
            except RecursionError:
                self._send_error(400, "JSON 嵌套过深", close=True)
            except Exception:
                traceback.print_exc()
                self._send_error(500, "服务器内部错误", close=True)
        except Exception:
            # 最外层兜底：任何未预料的异常都不能让工作线程静默崩溃
            traceback.print_exc()
            try:
                self._send_error(500, "服务器内部错误", close=True)
            except Exception:
                pass

    def do_GET(self):
        self._dispatch("GET")

    def do_HEAD(self):
        self._dispatch("HEAD")

    def do_POST(self):
        self._dispatch("POST")

    def do_OPTIONS(self):
        self._dispatch("OPTIONS")

    def do_PUT(self):
        self._dispatch("PUT")

    def do_DELETE(self):
        self._dispatch("DELETE")

    def do_PATCH(self):
        self._dispatch("PATCH")


class LanHTTPServer(ThreadingHTTPServer):
    daemon_threads = True
    # Windows 上不启用 SO_REUSEADDR，避免两个实例同时绑定同一端口却都能"成功"
    allow_reuse_address = (os.name != "nt")
    request_queue_size = 128


# ---------------------------------------------------------------------------
# 启动信息
# ---------------------------------------------------------------------------
def detect_lan_ips():
    """尽力收集本机局域网 IPv4 地址（不发包，仅本地路由表查询）。"""
    ips = []

    def add(ip):
        if not ip or ip.startswith("127.") or ip == "0.0.0.0":
            return
        if ip not in ips:
            ips.append(ip)

    for probe in ("10.255.255.255", "192.168.255.255", "8.8.8.8"):
        sock = None
        try:
            sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
            sock.settimeout(0.2)
            sock.connect((probe, 1))
            add(sock.getsockname()[0])
        except OSError:
            pass
        finally:
            if sock is not None:
                try:
                    sock.close()
                except OSError:
                    pass
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET, socket.SOCK_STREAM):
            add(info[4][0])
    except OSError:
        pass
    return ips


def startup_banner(host, port, html_desc, clean_interval, idle_timeout):
    lines = []
    lines.append("=" * 62)
    lines.append("  %s · 局域网联机服务器" % GAME_NAME)
    lines.append("=" * 62)
    lines.append("监听地址 : %s:%d" % (host, port))
    loopback_only = host in ("127.0.0.1", "localhost", "::1")
    if loopback_only:
        lines.append("本机局域网 IP: （当前仅监听回环地址，局域网其它设备不可见）")
        lines.append("访问地址 :")
        lines.append("  http://127.0.0.1:%d/" % port)
    else:
        lan_ips = detect_lan_ips() if host in ("0.0.0.0", "", "::") else []
        if host in ("0.0.0.0", "", "::"):
            if lan_ips:
                lines.append("本机局域网 IP: %s" % ", ".join(lan_ips))
            else:
                lines.append("本机局域网 IP: 未检测到（请确认已连接 Wi-Fi / 网线；本机仍可用 127.0.0.1 访问）")
            lines.append("访问地址（同一 Wi-Fi 下，浏览器打开）:")
            for ip in lan_ips:
                lines.append("  http://%s:%d/" % (ip, port))
            lines.append("本机自测 : http://127.0.0.1:%d/" % port)
        else:
            lines.append("本机局域网 IP: （已指定监听地址 %s）" % host)
            lines.append("访问地址 :")
            lines.append("  http://%s:%d/" % (host, port))
            if host != "127.0.0.1":
                lines.append("本机自测 : http://127.0.0.1:%d/" % port)
    lines.append("HTML     : %s" % html_desc)
    lines.append("空闲清理 : 每 %gs 扫描一次；非房主 %gs 无同步将被移出房间" % (clean_interval, idle_timeout))
    lines.append("接口     : GET /api/health · GET /api/rooms · POST /api/room/{create,join,sync,action,leave}")
    lines.append("按 Ctrl+C 停止服务")
    lines.append("=" * 62)
    return "\n".join(lines)


def _configure_stdio():
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding="utf-8", errors="replace", line_buffering=True)
        except (AttributeError, ValueError, OSError):
            pass


def _reaper_loop(state, stop_event, interval, idle_timeout):
    while not stop_event.wait(interval):
        try:
            removed = state.cleanup_idle()
            if removed:
                print("[清理] 空闲超时移除: %s" % ", ".join(removed), flush=True)
        except Exception:
            traceback.print_exc()


def build_arg_parser():
    parser = argparse.ArgumentParser(
        prog="lan_server.py",
        description="%s 局域网联机服务器（Python 3 标准库，无第三方依赖）" % GAME_NAME,
    )
    parser.add_argument("--port", type=int, default=8765, help="监听端口（默认 8765；0 表示随机空闲端口）")
    parser.add_argument("--host", default="0.0.0.0",
                        help="监听地址（默认 0.0.0.0，局域网设备可访问；仅自测时才建议 127.0.0.1）")
    parser.add_argument("--html", default=None, metavar="HTML_PATH",
                        help="要托管的游戏 HTML 文件路径（固定路径，只通过 GET / 提供，不接受 URL 指定文件）")
    parser.add_argument("--clean-interval", type=float, default=DEFAULT_CLEAN_INTERVAL, metavar="SECONDS",
                        help="空闲清理线程扫描间隔秒数（默认 30；自测可调小）")
    parser.add_argument("--idle-timeout", type=float, default=DEFAULT_IDLE_TIMEOUT, metavar="SECONDS",
                        help="非房主多少秒无同步视为离线（默认 90；自测可调小）")
    return parser


def main(argv=None):
    _configure_stdio()
    parser = build_arg_parser()
    args = parser.parse_args(argv)
    if not (0 <= args.port <= 65535):
        parser.error("--port 必须在 0-65535 之间")
    if not (args.clean_interval > 0) or not math.isfinite(args.clean_interval):
        parser.error("--clean-interval 必须是大于 0 的有限数字")
    if not (args.idle_timeout > 0) or not math.isfinite(args.idle_timeout):
        parser.error("--idle-timeout 必须是大于 0 的有限数字")

    # HTML 只在启动时从固定路径读取一次，运行期不按请求 URL 访问文件系统
    if args.html:
        try:
            html_path = Path(args.html).expanduser().resolve(strict=True)
        except (OSError, RuntimeError) as exc:
            print("[错误] 找不到 HTML 文件: %s (%s)" % (args.html, exc), file=sys.stderr, flush=True)
            return 2
        if not html_path.is_file():
            print("[错误] --html 不是文件: %s" % html_path, file=sys.stderr, flush=True)
            return 2
        try:
            html_bytes = html_path.read_bytes()
        except OSError as exc:
            print("[错误] 读取 HTML 失败: %s (%s)" % (html_path, exc), file=sys.stderr, flush=True)
            return 2
        if not html_bytes:
            print("[错误] HTML 文件为空: %s" % html_path, file=sys.stderr, flush=True)
            return 2
        html_desc = str(html_path)
    else:
        html_bytes = FALLBACK_HTML.encode("utf-8")
        html_desc = "（未指定 --html，使用内置提示页）"

    state = GameState(idle_timeout=args.idle_timeout)
    handler_cls = type("BoundLanHandler", (LanHandler,), {
        "state": state,
        "html_bytes": html_bytes,
        "html_source": html_desc,
    })

    try:
        httpd = LanHTTPServer((args.host, args.port), handler_cls)
    except OSError as exc:
        print("[错误] 无法监听 %s:%d：%s" % (args.host, args.port, exc), file=sys.stderr, flush=True)
        print("        请检查端口是否已被占用（换 --port），或 Windows 防火墙是否拦截。",
              file=sys.stderr, flush=True)
        return 2

    actual_port = httpd.server_address[1]
    stop_event = threading.Event()
    reaper = threading.Thread(
        target=_reaper_loop,
        args=(state, stop_event, args.clean_interval, args.idle_timeout),
        name="lan-reaper",
        daemon=True,
    )
    reaper.start()

    print(startup_banner(args.host, actual_port, html_desc, args.clean_interval, args.idle_timeout), flush=True)
    try:
        httpd.serve_forever(poll_interval=0.25)
    except KeyboardInterrupt:
        print("\n[退出] 收到 Ctrl+C，正在停止服务…", flush=True)
    finally:
        stop_event.set()
        try:
            httpd.server_close()
        except OSError:
            pass
    return 0


if __name__ == "__main__":
    sys.exit(main())
