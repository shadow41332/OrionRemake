#!/usr/bin/env python3
"""OrionRemake Backend Server - Matchmaking, Auth, Stats, Leaderboard, Cosmetics Store"""

import json
import time
import uuid
import hashlib
import secrets
from http.server import HTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qs
from threading import Lock

PORT = 8080

# In-memory storage
players = {}
sessions = {}
match_queue = []
matches = {}
leaderboard = []
news = [
    {"title": "OrionRemake Launch", "body": "Welcome to the arena.", "date": "2026-12-29", "image_url": ""},
    {"title": "Season 1 Starts", "body": "Compete for exclusive cosmetics.", "date": "2026-12-29", "image_url": ""},
]

# Default cosmetics database
ALL_COSMETICS = [
    {"item_id": "disc_default", "name": "Standard Disc", "slot": "DiscSkin", "rarity": "Common", "price": 0, "is_default": True},
    {"item_id": "disc_neon", "name": "Neon Disc", "slot": "DiscSkin", "rarity": "Rare", "price": 500},
    {"item_id": "disc_fire", "name": "Inferno Disc", "slot": "DiscSkin", "rarity": "Epic", "price": 1200},
    {"item_id": "disc_galaxy", "name": "Galaxy Disc", "slot": "DiscSkin", "rarity": "Legendary", "price": 2500},
    {"item_id": "trail_default", "name": "Basic Trail", "slot": "TrailEffect", "rarity": "Common", "price": 0, "is_default": True},
    {"item_id": "trail_lightning", "name": "Lightning Trail", "slot": "TrailEffect", "rarity": "Rare", "price": 600},
    {"item_id": "trail_rainbow", "name": "Rainbow Trail", "slot": "TrailEffect", "rarity": "Epic", "price": 1500},
    {"item_id": "goal_default", "name": "Basic Explosion", "slot": "GoalExplosion", "rarity": "Common", "price": 0, "is_default": True},
    {"item_id": "goal_nova", "name": "Supernova", "slot": "GoalExplosion", "rarity": "Legendary", "price": 3000},
    {"item_id": "goal_confetti", "name": "Confetti Blast", "slot": "GoalExplosion", "rarity": "Uncommon", "price": 300},
    {"item_id": "skin_default", "name": "Default Suit", "slot": "PlayerSkin", "rarity": "Common", "price": 0, "is_default": True},
    {"item_id": "skin_chrome", "name": "Chrome Suit", "slot": "PlayerSkin", "rarity": "Rare", "price": 800},
    {"item_id": "skin_void", "name": "Void Walker", "slot": "PlayerSkin", "rarity": "Legendary", "price": 3500},
    {"item_id": "gloves_default", "name": "Standard Gloves", "slot": "Gloves", "rarity": "Common", "price": 0, "is_default": True},
    {"item_id": "gloves_flame", "name": "Flame Gauntlets", "slot": "Gloves", "rarity": "Epic", "price": 1800},
    {"item_id": "helmet_default", "name": "No Helmet", "slot": "Helmet", "rarity": "Common", "price": 0, "is_default": True},
    {"item_id": "helmet_visor", "name": "Tactical Visor", "slot": "Helmet", "rarity": "Uncommon", "price": 400},
    {"item_id": "helmet_crown", "name": "Champion Crown", "slot": "Helmet", "rarity": "Legendary", "price": 5000},
    {"item_id": "boost_default", "name": "Basic Boost", "slot": "BoostTrail", "rarity": "Common", "price": 0, "is_default": True},
    {"item_id": "boost_plasma", "name": "Plasma Boost", "slot": "BoostTrail", "rarity": "Epic", "price": 1400},
    {"item_id": "emote_wave", "name": "Wave", "slot": "Emote", "rarity": "Common", "price": 0, "is_default": True},
    {"item_id": "emote_dance", "name": "Victory Dance", "slot": "Emote", "rarity": "Rare", "price": 700},
    {"item_id": "emote_taunt", "name": "Come At Me", "slot": "Emote", "rarity": "Uncommon", "price": 350},
    {"item_id": "banner_default", "name": "Blank Banner", "slot": "Banner", "rarity": "Common", "price": 0, "is_default": True},
    {"item_id": "banner_skull", "name": "Skull Banner", "slot": "Banner", "rarity": "Rare", "price": 600},
    {"item_id": "title_rookie", "name": "Rookie", "slot": "Title", "rarity": "Common", "price": 0, "is_default": True},
    {"item_id": "title_mvp", "name": "MVP", "slot": "Title", "rarity": "Legendary", "price": 4000},
]

lock = Lock()


def gen_token():
    return secrets.token_hex(32)


def hash_pass(pw):
    return hashlib.sha256(pw.encode()).hexdigest()


def xp_for_level(level):
    return 500 + (level * 200)


class Handler(BaseHTTPRequestHandler):
    def _send(self, code, data):
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        self.wfile.write(json.dumps(data).encode())

    def _body(self):
        length = int(self.headers.get("Content-Length", 0))
        if length == 0:
            return {}
        return json.loads(self.rfile.read(length))

    def _auth(self):
        auth = self.headers.get("Authorization", "")
        if auth.startswith("Bearer "):
            token = auth[7:]
            return sessions.get(token)
        return None

    def do_OPTIONS(self):
        self.send_response(200)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        self.end_headers()

    def do_GET(self):
        path = urlparse(self.path)
        route = path.path
        qs = parse_qs(path.query)

        if route == "/server/info":
            self._send(200, {"online_count": len(sessions), "version": "1.0.0", "region": "us-east"})

        elif route == "/news":
            self._send(200, {"news": news})

        elif route == "/leaderboard":
            count = int(qs.get("count", [20])[0])
            sorted_lb = sorted(players.values(), key=lambda p: p.get("rating", 0), reverse=True)[:count]
            entries = [{"position": i+1, "player_name": p["display_name"], "rating": p.get("rating", 1000), "wins": p.get("wins", 0)}
                       for i, p in enumerate(sorted_lb)]
            self._send(200, {"leaderboard": entries})

        elif route == "/player/stats":
            pid = self._auth()
            if not pid:
                self._send(401, {"error": "unauthorized"})
                return
            p = players.get(pid, {})
            wins = p.get("wins", 0)
            losses = p.get("losses", 0)
            total = wins + losses
            self._send(200, {
                "player_name": p.get("display_name", "Player"),
                "rank": p.get("rank", 0),
                "wins": wins,
                "losses": losses,
                "goals_scored": p.get("goals", 0),
                "assists": p.get("assists", 0),
                "saves": p.get("saves", 0),
                "win_rate": (wins / total) if total > 0 else 0.0,
                "current_streak": p.get("streak", 0),
                "xp": p.get("xp", 0),
                "level": p.get("level", 1),
                "xp_to_next": xp_for_level(p.get("level", 1)),
                "current_season": "Season 1",
                "currency": p.get("currency", 1000),
                "rating": p.get("rating", 1000),
            })

        elif route == "/player/matches":
            pid = self._auth()
            if not pid:
                self._send(401, {"error": "unauthorized"})
                return
            count = int(qs.get("count", [10])[0])
            player_matches = [m for m in matches.values() if pid in m.get("players", [])]
            player_matches.sort(key=lambda m: m.get("timestamp", 0), reverse=True)
            self._send(200, {"matches": player_matches[:count]})

        elif route == "/player/cosmetics":
            pid = self._auth()
            if not pid:
                self._send(401, {"error": "unauthorized"})
                return
            owned = players.get(pid, {}).get("owned_cosmetics", [])
            self._send(200, {"owned": owned, "all": ALL_COSMETICS})

        elif route == "/cosmetics/catalog":
            self._send(200, {"cosmetics": ALL_COSMETICS})

        elif route == "/matchmaking/status":
            pid = self._auth()
            if not pid:
                self._send(401, {"error": "unauthorized"})
                return
            for entry in match_queue:
                if entry["player_id"] == pid and entry.get("matched"):
                    self._send(200, {"status": "matched", "server_address": entry["server_address"]})
                    return
            self._send(200, {"status": "waiting", "estimated_wait": 30, "position": len(match_queue)})

        else:
            self._send(404, {"error": "not found"})

    def do_POST(self):
        path = urlparse(self.path).path
        body = self._body()

        if path == "/auth/register":
            username = body.get("username", "")
            password = body.get("password", "")
            display_name = body.get("display_name", username)
            pid = str(uuid.uuid4())
            with lock:
                for p in players.values():
                    if p.get("username") == username:
                        self._send(409, {"error": "username taken"})
                        return
                players[pid] = {
                    "id": pid, "username": username, "password_hash": hash_pass(password),
                    "display_name": display_name, "wins": 0, "losses": 0, "goals": 0,
                    "assists": 0, "saves": 0, "xp": 0, "level": 1, "rating": 1000,
                    "currency": 1000, "streak": 0, "rank": 0,
                    "owned_cosmetics": [c["item_id"] for c in ALL_COSMETICS if c.get("is_default")],
                    "loadout": "", "created": time.time()
                }
            self._send(201, {"player_id": pid})

        elif path == "/auth/login":
            username = body.get("username", "")
            password = body.get("password", "")
            pw_hash = hash_pass(password)
            for pid, p in players.items():
                if p.get("username") == username and p.get("password_hash") == pw_hash:
                    token = gen_token()
                    sessions[token] = pid
                    self._send(200, {"token": token, "player_id": pid})
                    return
            self._send(401, {"error": "invalid credentials"})

        elif path == "/auth/guest":
            pid = str(uuid.uuid4())
            display_name = f"Guest_{pid[:6]}"
            with lock:
                players[pid] = {
                    "id": pid, "username": display_name, "display_name": display_name,
                    "wins": 0, "losses": 0, "goals": 0, "assists": 0, "saves": 0,
                    "xp": 0, "level": 1, "rating": 1000, "currency": 1000, "streak": 0, "rank": 0,
                    "owned_cosmetics": [c["item_id"] for c in ALL_COSMETICS if c.get("is_default")],
                    "loadout": "", "created": time.time()
                }
            token = gen_token()
            sessions[token] = pid
            self._send(200, {"token": token, "player_id": pid})

        elif path == "/matchmaking/queue":
            pid = self._auth()
            if not pid:
                self._send(401, {"error": "unauthorized"})
                return
            team_size = body.get("team_size", 3)
            with lock:
                match_queue.append({"player_id": pid, "team_size": team_size, "joined": time.time()})
                # Simple matchmaking: pair players by team size
                waiting = [e for e in match_queue if not e.get("matched") and e["team_size"] == team_size]
                needed = team_size * 2
                if len(waiting) >= needed:
                    match_id = str(uuid.uuid4())
                    server_addr = f"127.0.0.1:7777"
                    for e in waiting[:needed]:
                        e["matched"] = True
                        e["server_address"] = server_addr
                        e["match_id"] = match_id
            self._send(200, {"status": "queued", "position": len(match_queue)})

        elif path == "/store/purchase":
            pid = self._auth()
            if not pid:
                self._send(401, {"error": "unauthorized"})
                return
            item_id = body.get("item_id", "")
            p = players.get(pid)
            if not p:
                self._send(404, {"error": "player not found"})
                return
            item = next((c for c in ALL_COSMETICS if c["item_id"] == item_id), None)
            if not item:
                self._send(404, {"error": "item not found"})
                return
            if item_id in p.get("owned_cosmetics", []):
                self._send(409, {"error": "already owned"})
                return
            if p.get("currency", 0) < item.get("price", 0):
                self._send(402, {"error": "insufficient currency"})
                return
            with lock:
                p["currency"] -= item["price"]
                p.setdefault("owned_cosmetics", []).append(item_id)
            self._send(200, {"success": True, "new_balance": p["currency"]})

        elif path == "/match/report":
            match_id = body.get("match_id", str(uuid.uuid4()))
            with lock:
                matches[match_id] = {
                    "match_id": match_id,
                    "team_a_score": body.get("team_a_score", 0),
                    "team_b_score": body.get("team_b_score", 0),
                    "team_a": body.get("team_a", []),
                    "team_b": body.get("team_b", []),
                    "players": body.get("team_a", []) + body.get("team_b", []),
                    "timestamp": time.time()
                }
            self._send(200, {"recorded": True})

        else:
            self._send(404, {"error": "not found"})

    def do_PUT(self):
        path = urlparse(self.path).path
        body = self._body()

        if path == "/player/loadout":
            pid = self._auth()
            if not pid:
                self._send(401, {"error": "unauthorized"})
                return
            p = players.get(pid)
            if p:
                p["loadout"] = body.get("loadout", "")
                self._send(200, {"success": True})
            else:
                self._send(404, {"error": "player not found"})
        else:
            self._send(404, {"error": "not found"})

    def do_DELETE(self):
        path = urlparse(self.path).path

        if path == "/matchmaking/queue":
            pid = self._auth()
            if not pid:
                self._send(401, {"error": "unauthorized"})
                return
            with lock:
                match_queue[:] = [e for e in match_queue if e["player_id"] != pid]
            self._send(200, {"removed": True})
        else:
            self._send(404, {"error": "not found"})

    def log_message(self, format, *args):
        print(f"[{time.strftime('%H:%M:%S')}] {args[0]}")


if __name__ == "__main__":
    print(f"OrionRemake Server starting on port {PORT}")
    print(f"Endpoints: /auth/login, /auth/register, /auth/guest, /matchmaking/queue, /player/stats, /leaderboard, /store/purchase, /cosmetics/catalog")
    httpd = HTTPServer(("0.0.0.0", PORT), Handler)
    httpd.serve_forever()
