#!/usr/bin/env python3
"""OrionRemake Backend Server
Matchmaking, Auth, Ranked, Cosmetics Store, Admin Dashboard, Multi-Region"""

import json
import time
import uuid
import hashlib
import hmac
import secrets
import random
import struct
import base64
import os
from http.server import HTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qs
from threading import Lock, Thread

REGION = os.environ.get("ORION_REGION", "NA")
PORT = int(os.environ.get("ORION_PORT", "8080"))
ADMIN_SECRET = os.environ.get("ORION_ADMIN_SECRET", "BackDoorAdmin")
META_APP_ID = "1532012226671580"
META_ORG = "Null Meridian"
PACKAGE_NAME = "com.nullmeridian.compbuild"

# Dev accounts: these Meta profile IDs get EVERYTHING unlocked (all cosmetics, max currency, all items)
# Same concept as OD's Solara full catalogue allowlist
DEV_ACCOUNT_IDS = {"1531674493353252"}

RANK_TIERS = [
    {"name": "Dirt", "min": 0, "max": 49, "icon": "dirt", "color": "#C4956A", "mmr_per_rank": 50},
    {"name": "Stone", "min": 50, "max": 99, "icon": "stone", "color": "#B0B8C4", "mmr_per_rank": 50},
    {"name": "Shine", "min": 100, "max": 149, "icon": "shine", "color": "#E8C840", "mmr_per_rank": 50},
    {"name": "Elite", "min": 150, "max": 199, "icon": "elite", "color": "#6ECFCF", "mmr_per_rank": 50},
    {"name": "Legend", "min": 200, "max": 299, "icon": "legend", "color": "#9B6DBF", "mmr_per_rank": 100},
    {"name": "All Star", "min": 300, "max": 99999, "icon": "allstar", "color": "#E0607E", "mmr_per_rank": 100},
]

MMR_WIN = 15
MMR_LOSS = -15
MMR_GOAL = 5
MMR_DEV_GRANT = 20
PLACEMENT_GAMES = 5
MAX_PARTY_SIZE = 2

# ========== ANTI-CHEAT (NullGuard) ==========
AC_SECRET = secrets.token_hex(32)
AC_HEARTBEAT_INTERVAL = 5.0
AC_HEARTBEAT_TOLERANCE = 10.0
AC_MAX_SPEED = 55.0
AC_TELEPORT_THRESHOLD = 30.0
AC_MAX_GOALS_PER_MIN = 8
AC_HASH_ROTATE_INTERVAL = 300
AC_FLAG_THRESHOLD = 5
AC_AUTO_BAN_THRESHOLD = 15

RANK_BADGE_MAP = {
    "Dirt": ["BadgeRankedDirtWeekly"],
    "Stone": ["BadgeRankedStoneWeekly"],
    "Shine": ["BadgeRankedShineWeekly"],
    "Elite": ["BadgeRankedEliteWeekly"],
    "Legend": ["BadgeRankedLegendWeekly"],
    "All Star": ["BadgeRankedAllStarWeekly"],
}

SEASONS = {
    "current": {"id": "S1", "name": "Season 1: Ignition", "start": "2026-12-01", "end": "2027-03-01"},
}

NAME_COLORS = {
    "default": {"hex": "#FFFFFF", "name": "White", "role": "player"},
    "green": {"hex": "#10B981", "name": "Event Staff Green", "role": "event_staff"},
    "yellow": {"hex": "#FBBF24", "name": "Mod Yellow", "role": "mod"},
    "red": {"hex": "#EF4444", "name": "Dev Red", "role": "dev"},
    "blue": {"hex": "#3B82F6", "name": "Owner Blue", "role": "admin"},
}

NAME_TAG_PRICES = {}

RANDOM_MOD_NAMES = [
    "Drifter", "Phantom", "Shadow", "Ghost", "Nomad", "Specter", "Cipher",
    "Raven", "Onyx", "Flicker", "Drift", "Pulse", "Volt", "Nebula", "Prism",
    "Echo", "Wraith", "Mirage", "Stealth", "Null", "Veil", "Haze", "Storm",
    "Blitz", "Comet", "Spark", "Flare", "Surge", "Glitch", "Zero", "Apex",
]

PLAYER_ROLES = {
    "player": {"name_color": "default", "can_hide_name": False, "goal_explosions": []},
    "event_staff": {"name_color": "green", "can_hide_name": True, "can_grant": False, "free_cosmetics": False, "goal_explosions": []},
    "mod": {"name_color": "yellow", "can_hide_name": True, "can_grant": True, "free_cosmetics": True, "goal_explosions": [
        "GoalFX_Nova", "GoalFX_Supernova", "GoalFX_Blackhole", "GoalFX_Lightning",
        "GoalFX_Inferno", "GoalFX_Aurora", "GoalFX_Shockwave", "GoalFX_Vortex",
        "GoalFX_Plasma", "GoalFX_Stardust", "GoalFX_NullMeridian",
    ]},
    "dev": {"name_color": "red", "can_hide_name": True, "can_grant": True, "free_cosmetics": True, "goal_explosions": [
        "GoalFX_Nova", "GoalFX_Supernova", "GoalFX_Blackhole", "GoalFX_Lightning",
        "GoalFX_Inferno", "GoalFX_Aurora", "GoalFX_Shockwave", "GoalFX_Vortex",
        "GoalFX_Plasma", "GoalFX_Stardust", "GoalFX_NullMeridian",
    ]},
    "admin": {"name_color": "blue", "can_hide_name": True, "can_grant": True, "free_cosmetics": True, "goal_explosions": [
        "GoalFX_Nova", "GoalFX_Supernova", "GoalFX_Blackhole", "GoalFX_Lightning",
        "GoalFX_Inferno", "GoalFX_Aurora", "GoalFX_Shockwave", "GoalFX_Vortex",
        "GoalFX_Plasma", "GoalFX_Stardust", "GoalFX_NullMeridian",
    ]},
}

DEV_GOAL_EXPLOSIONS = [
    # OD-exact goal explosions (from in-game shop UI, page 1/2 + Air's build prices):
    {"id": "GoalFX_Nova",         "name": "Nova",          "price": 0,    "desc": "Bright star burst explosion, expanding light sphere"},
    {"id": "GoalFX_EventHorizon", "name": "Event Horizon", "price": 0,    "desc": "Dark matter implosion with warped space visual"},
    {"id": "GoalFX_Tempest",      "name": "Tempest",       "price": 1700, "desc": "Lightning storm erupts from the goal with wind particles"},
    {"id": "GoalFX_Permafrost",   "name": "Permafrost",    "price": 0,    "desc": "Ice crystal explosion with frozen particle shower"},
    {"id": "GoalFX_Jubilee",      "name": "Jubilee",       "price": 1400, "desc": "Golden fireworks burst with celebration confetti"},
    {"id": "GoalFX_Firewhirl",    "name": "Firewhirl",     "price": 2150, "desc": "Spinning fire tornado erupts from the goal"},
    {"id": "GoalFX_Resistance",   "name": "Resistance",    "price": 0,    "desc": "Energy resistance pulse expanding outward"},
    {"id": "GoalFX_Vengeful",     "name": "Vengeful",      "price": 2096, "desc": "Dark vengeful energy vortex with skull particle flash"},
    {"id": "GoalFX_Mainframe",    "name": "Mainframe",     "price": 2200, "desc": "Digital grid matrix explosion with data fragment VFX"},
    # NM exclusive:
    {"id": "GoalFX_NullMeridian", "name": "Null Meridian", "price": 0,    "desc": "NM signature explosion: cyan-purple energy vortex with the NM logo flash"},
]

STAFF_ITEMS = {
    "GodMic": {
        "name": "God Mic",
        "desc": "Voice heard map-wide at max volume, overrides all other mics. Staff only.",
        "category": "Special",
        "roles": ["mod", "dev", "admin"],
        "settings": {
            "volume_multiplier": 5.0,
            "distance_falloff": False,
            "priority_speaker": True,
            "global_range": True,
            "override_mute": False,
        },
    },
    "DevCam": {
        "name": "Dev Camera",
        "desc": "Free-fly spectator camera. Dev/Admin only.",
        "category": "Special",
        "roles": ["dev", "admin"],
        "settings": {"free_cam": True, "speed": 10.0},
    },
}

# Spectator Bot (the little robot camera from the screenshot)
# Controlled via PC companion app, staff only
spectator_bots = {}  # owner_pid -> bot config

SPECTATOR_DEFAULTS = {
    "face": "default",
    "ball_trail_color": "#FFFFFF",
    "ball_trail_style": "solid",
    "goal_explosion": "",
    "name_visible": True,
    "name_label": "",
    "follow_mode": "free",       # free, follow_player, follow_ball, orbit
    "follow_target": "",          # player_id when follow_player
    "camera_mode": "third_person", # first_person, third_person
    "attached_to_player": "",     # player_id if held by someone
    "can_be_picked_up": True,     # only owner can pick up
}

SPECTATOR_FACES = [
    "default", "happy", "angry", "sad", "sleepy", "shocked", "cool",
    "heart_eyes", "skull", "robot", "alien", "ghost", "fire", "ice",
    "glitch", "void", "nm_logo", "star", "diamond", "crown",
]

SPECTATOR_TRAIL_STYLES = [
    "solid", "dashed", "dotted", "rainbow", "fire", "ice", "plasma",
    "sparkle", "neon", "ghost", "glitch",
]

DEV_COMMANDS = {
    "fly": {"desc": "Toggle flight mode", "broadcast": True, "admin_only": False},
    "noclip": {"desc": "Toggle noclip (pass through walls)", "broadcast": True, "admin_only": False},
    "spawn_ball": {"desc": "Spawn a driftball at your position", "broadcast": True, "admin_only": False},
    "despawn_ball": {"desc": "Remove all spawned balls", "broadcast": True, "admin_only": False},
    "tp": {"desc": "Teleport to coordinates (args: x, y, z)", "broadcast": True, "admin_only": False},
    "tp_player": {"desc": "Teleport to another player (args: target_id)", "broadcast": True, "admin_only": False},
    "speed": {"desc": "Set movement speed multiplier (args: multiplier)", "broadcast": False, "admin_only": False},
    "gravity": {"desc": "Set gravity scale (args: scale)", "broadcast": True, "admin_only": True},
    "slow_mo": {"desc": "Toggle slow motion (args: time_scale 0.1-1.0)", "broadcast": True, "admin_only": True},
    "reset_arena": {"desc": "Reset the arena to default state", "broadcast": True, "admin_only": False},
    "god_mode": {"desc": "Toggle invincibility", "broadcast": False, "admin_only": False},
    "invisible": {"desc": "Toggle invisibility", "broadcast": False, "admin_only": False},
    "boost_infinite": {"desc": "Toggle infinite boost", "broadcast": False, "admin_only": False},
    "spawn_fx": {"desc": "Spawn a visual effect at position (args: fx_id, x, y, z)", "broadcast": True, "admin_only": False},
    "force_score": {"desc": "Force a goal for a team (args: team a/b)", "broadcast": True, "admin_only": True},
    "end_match": {"desc": "Force end the current match", "broadcast": True, "admin_only": True},
    "start_match": {"desc": "Force start a match", "broadcast": True, "admin_only": True},
    "set_time": {"desc": "Set match timer (args: seconds)", "broadcast": True, "admin_only": True},
    "ragdoll": {"desc": "Ragdoll a player (args: target_id)", "broadcast": True, "admin_only": False},
    "yeet": {"desc": "Launch a player into the air (args: target_id, force)", "broadcast": True, "admin_only": False},
}

REGIONS = {
    "NA": {"name": "North America", "address": "na.orionremake.game", "port": 7777},
    "EU": {"name": "Europe", "address": "eu.orionremake.game", "port": 7777},
}

# Load cosmetics from JSON
SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
with open(os.path.join(SCRIPT_DIR, "cosmetics_data.json")) as f:
    ALL_COSMETICS = json.load(f)

# In-memory storage
players = {}
sessions = {}
admin_sessions = {}
match_queue = []
matches = {}
parties = {}
ac_sessions = {}       # pid -> {heartbeat_key, last_heartbeat, last_pos, flags, flag_history, challenge_pending, hash_seed}
ac_bans = {}           # pid -> {reason, timestamp, flags}
audit_log = []
muted_players_data = {}  # pid -> {reason, duration, expires, admin, timestamp}
banned_players = {}      # pid -> {reason, duration, expires, admin, timestamp}
kicked_players = {}      # pid -> {reason, duration, expires, admin, timestamp}
active_events = []
api_keys = {}
stations = {}
news = [
    {"id": "1", "title": "OrionRemake Launch", "body": "Welcome to the arena.", "date": "2026-12-29"},
    {"id": "2", "title": "Season 1: Ignition", "body": "Compete in ranked to climb from Dirt to All Star.", "date": "2026-12-29"},
    {"id": "3", "title": "Multi-Region Support", "body": "NA and EU servers now live.", "date": "2026-12-29"},
]

ARENAS = {
    "classic_4v4": {
        "id": "classic_4v4",
        "name": "Classic 4v4",
        "desc": "The original comp build arena",
        "mode": "4v4",
        "max_players": 8,
        "layout": {
            "shape": "rectangle",
            "length": 60.0,
            "width": 40.0,
            "height": 20.0,
            "goals": {"top": True, "bottom": True},
            "walls": "solid",
            "floor": "standard",
            "boosts": [
                {"pos": [-15, 0, 0], "type": "speed"},
                {"pos": [15, 0, 0], "type": "speed"},
                {"pos": [0, 0, -20], "type": "jump"},
                {"pos": [0, 0, 20], "type": "jump"},
            ],
            "ball_spawn": [0, 5, 0],
            "team_spawns": {
                "a": [[-5, 0, -25], [-10, 0, -25], [5, 0, -25], [10, 0, -25]],
                "b": [[-5, 0, 25], [-10, 0, 25], [5, 0, 25], [10, 0, 25]],
            },
        },
    },
    "nm_curved": {
        "id": "nm_curved",
        "name": "NM Curved Arena",
        "desc": "New arena by NM admin. Curved walls with toggleable option walls and boost pads at the bottom.",
        "mode": "4v4",
        "max_players": 8,
        "designer": "NM Admin",
        "layout": {
            "shape": "curved_rectangle",
            "length": 65.0,
            "width": 45.0,
            "height": 22.0,
            "goals": {"top": True, "bottom": True},
            "walls": {
                "left": {"type": "curved", "curvature": 0.3, "lit": True, "material": "emissive_cyan"},
                "right": {"type": "curved", "curvature": 0.3, "lit": True, "material": "emissive_purple"},
            },
            "option_walls": [
                {"id": "opt_left", "side": "left", "pos": [-20, 0, 0], "toggleable": True, "lit": True, "default_on": True, "material": "glass_emissive"},
                {"id": "opt_right", "side": "right", "pos": [20, 0, 0], "toggleable": True, "lit": True, "default_on": True, "material": "glass_emissive"},
            ],
            "silence_wall": {"pos": [-22, 0, -10], "size": [1, 15, 10], "blocks_audio": True, "desc": "Sound barrier wall"},
            "floor": "standard_no_poles",
            "boosts": [
                {"pos": [-10, 0, -28], "type": "speed"},
                {"pos": [10, 0, -28], "type": "speed"},
                {"pos": [-10, 0, 28], "type": "speed"},
                {"pos": [10, 0, 28], "type": "speed"},
                {"pos": [0, 0, -28], "type": "jump"},
                {"pos": [0, 0, 28], "type": "jump"},
            ],
            "ball_spawn": [0, 5, 0],
            "team_spawns": {
                "a": [[-8, 0, -28], [-4, 0, -28], [4, 0, -28], [8, 0, -28]],
                "b": [[-8, 0, 28], [-4, 0, 28], [4, 0, 28], [8, 0, 28]],
            },
            "station_area": {"pos": [0, 0, -32], "radius": 8, "desc": "Pre-match lobby spawn"},
        },
    },
    "extra_4v4_wide": {
        "id": "extra_4v4_wide",
        "name": "Wide Arena",
        "desc": "Extra wide 4v4 with more lateral space",
        "mode": "4v4",
        "max_players": 8,
        "layout": {
            "shape": "rectangle",
            "length": 55.0,
            "width": 55.0,
            "height": 20.0,
            "goals": {"top": True, "bottom": True},
            "walls": "solid",
            "floor": "standard_no_poles",
            "boosts": [
                {"pos": [-20, 0, 0], "type": "speed"},
                {"pos": [20, 0, 0], "type": "speed"},
                {"pos": [0, 0, 0], "type": "mega_boost"},
            ],
            "ball_spawn": [0, 5, 0],
            "team_spawns": {
                "a": [[-8, 0, -22], [-3, 0, -22], [3, 0, -22], [8, 0, -22]],
                "b": [[-8, 0, 22], [-3, 0, 22], [3, 0, 22], [8, 0, 22]],
            },
        },
    },
    "vertical_tower": {
        "id": "vertical_tower",
        "name": "Tower Arena",
        "desc": "Tall vertical arena with goals on top and bottom. Heavy on aerial play.",
        "mode": "4v4",
        "max_players": 8,
        "layout": {
            "shape": "cylinder",
            "radius": 25.0,
            "height": 40.0,
            "goals": {"top": True, "bottom": True},
            "walls": "curved_solid",
            "floor": "none",
            "boosts": [
                {"pos": [0, 10, 0], "type": "jump"},
                {"pos": [0, 20, 0], "type": "jump"},
                {"pos": [0, 30, 0], "type": "jump"},
                {"pos": [-15, 5, 0], "type": "speed"},
                {"pos": [15, 5, 0], "type": "speed"},
            ],
            "ball_spawn": [0, 20, 0],
            "team_spawns": {
                "a": [[-5, 2, -5], [-5, 2, 5], [5, 2, -5], [5, 2, 5]],
                "b": [[-5, 38, -5], [-5, 38, 5], [5, 38, -5], [5, 38, 5]],
            },
        },
    },
}

DRIFTIUM_WIN_REWARD = 50
DRIFTIUM_MIN_PLAYERS = 4

SHOP_BUNDLES = [
    {"id": "bundle_starter", "name": "Starter Pack", "items": ["WearableHeadLED", "ColorPreset_Neon_Blue", "BadgeNM_Founder"], "price": 400, "savings": "33%"},
    {"id": "bundle_neon", "name": "Neon Collection", "items": ["ColorPreset_Neon_Red", "ColorPreset_Neon_Green", "ColorPreset_Neon_Blue", "ColorPreset_Neon_Purple", "ColorPreset_Neon_Orange"], "price": 600, "savings": "40%"},
    {"id": "bundle_elite", "name": "Elite Warrior", "items": ["WearableShoulderPadRight", "WearableShoulderPadLeft", "WearableChestPlate", "PatternStripes", "EyesFire"], "price": 800, "savings": "35%"},
    {"id": "bundle_legendary", "name": "Legendary Vault", "items": ["WearableHalo", "WearableCrown", "WearableWings", "EyesLaser", "HeartBallGold"], "price": 1500, "savings": "50%"},
    {"id": "bundle_nm_exclusive", "name": "NM Exclusive", "items": ["BadgeNM_Founder", "BadgeNM_OG", "BadgeNM_Vela", "BadgeNM_Champion", "BadgeNM_Dev"], "price": 1200, "savings": "45%"},
    {"id": "bundle_seasonal_s1", "name": "Season 1: Ignition Pack", "items": ["BadgeNM_Season1", "PatternFlames", "EyesEmber", "ColorPreset_Lava"], "price": 750, "savings": "30%"},
]

lock = Lock()


def gen_token():
    return secrets.token_hex(32)


def hash_pass(pw):
    return hashlib.sha256(pw.encode()).hexdigest()


def xp_for_level(level):
    return 500 + (level * 200)


def get_rank_tier(mmr):
    for tier in RANK_TIERS:
        if tier["min"] <= mmr <= tier["max"]:
            return tier
    return RANK_TIERS[-1] if mmr >= RANK_TIERS[-1]["min"] else RANK_TIERS[0]


def get_rank_name(mmr):
    return get_rank_tier(mmr)["name"]


def get_rank_division(mmr):
    tier = get_rank_tier(mmr)
    within = mmr - tier["min"]
    per_rank = tier["mmr_per_rank"]
    if per_rank == 100:
        div = 3 - min(2, within // 34)
    else:
        div = 3 - min(2, within // 17)
    return div


def calc_match_mmr(won, goals_scored):
    """Calculate MMR change. Win = +15 + 5 per goal. Loss = flat -15, no goal bonus."""
    if won:
        return MMR_WIN + (goals_scored * MMR_GOAL)
    return MMR_LOSS


def is_placement(player):
    """Check if player is still in placement matches."""
    return player.get("ranked_games_played", 0) < PLACEMENT_GAMES


# ========== NULLGUARD ANTI-CHEAT ==========
def ac_init_session(pid):
    seed = secrets.token_hex(16)
    key = hmac.new(AC_SECRET.encode(), seed.encode(), hashlib.sha256).hexdigest()
    ac_sessions[pid] = {
        "heartbeat_key": key,
        "hash_seed": seed,
        "last_heartbeat": time.time(),
        "last_pos": None,
        "last_pos_time": 0,
        "flags": 0,
        "flag_history": [],
        "challenge_pending": None,
        "goal_times": [],
    }
    return {"seed": seed, "interval": AC_HEARTBEAT_INTERVAL}


def ac_verify_heartbeat(pid, client_hash, pos_x, pos_y, pos_z, timestamp):
    s = ac_sessions.get(pid)
    if not s:
        return {"valid": False, "reason": "no_ac_session"}
    expected = hmac.new(
        s["heartbeat_key"].encode(),
        f"{pid}:{timestamp}:{s['hash_seed']}".encode(),
        hashlib.sha256
    ).hexdigest()[:32]
    if not hmac.compare_digest(client_hash, expected):
        s["flags"] += 3
        s["flag_history"].append({"type": "bad_heartbeat", "time": time.time()})
        return {"valid": False, "reason": "hash_mismatch", "flags": s["flags"]}
    now = time.time()
    dt = now - s["last_heartbeat"]
    if dt > AC_HEARTBEAT_TOLERANCE:
        s["flags"] += 1
        s["flag_history"].append({"type": "heartbeat_timeout", "time": now, "gap": dt})
    if s["last_pos"] is not None:
        dx = pos_x - s["last_pos"][0]
        dy = pos_y - s["last_pos"][1]
        dz = pos_z - s["last_pos"][2]
        dist = (dx*dx + dy*dy + dz*dz) ** 0.5
        pos_dt = max(now - s["last_pos_time"], 0.01)
        speed = dist / pos_dt
        if dist > AC_TELEPORT_THRESHOLD and pos_dt < 0.5:
            s["flags"] += 5
            s["flag_history"].append({"type": "teleport", "time": now, "dist": dist})
        elif speed > AC_MAX_SPEED:
            s["flags"] += 2
            s["flag_history"].append({"type": "speed_hack", "time": now, "speed": speed})
    s["last_pos"] = (pos_x, pos_y, pos_z)
    s["last_pos_time"] = now
    s["last_heartbeat"] = now
    if s["flags"] >= AC_AUTO_BAN_THRESHOLD:
        ac_bans[pid] = {"reason": "NullGuard auto-ban: too many flags", "timestamp": now, "flags": s["flags"]}
        log_audit("ac_auto_ban", "NullGuard", pid, f"Auto-banned: {s['flags']} flags")
        return {"valid": False, "reason": "banned", "flags": s["flags"]}
    return {"valid": True, "flags": s["flags"]}


def ac_check_goal_rate(pid):
    s = ac_sessions.get(pid)
    if not s:
        return True
    now = time.time()
    s["goal_times"] = [t for t in s["goal_times"] if now - t < 60]
    s["goal_times"].append(now)
    if len(s["goal_times"]) > AC_MAX_GOALS_PER_MIN:
        s["flags"] += 5
        s["flag_history"].append({"type": "goal_spam", "time": now, "count": len(s["goal_times"])})
        return False
    return True


def ac_gen_challenge(pid):
    s = ac_sessions.get(pid)
    if not s:
        return None
    nonce = secrets.token_hex(8)
    answer = hashlib.sha256(f"{nonce}:{s['hash_seed']}:{AC_SECRET}".encode()).hexdigest()[:16]
    s["challenge_pending"] = {"nonce": nonce, "answer": answer, "issued": time.time()}
    return {"nonce": nonce}


def ac_verify_challenge(pid, response):
    s = ac_sessions.get(pid)
    if not s or not s["challenge_pending"]:
        return False
    ch = s["challenge_pending"]
    s["challenge_pending"] = None
    if time.time() - ch["issued"] > 10:
        s["flags"] += 3
        s["flag_history"].append({"type": "challenge_timeout", "time": time.time()})
        return False
    if not hmac.compare_digest(response, ch["answer"]):
        s["flags"] += 5
        s["flag_history"].append({"type": "challenge_fail", "time": time.time()})
        return False
    return True


def ac_get_client_config():
    rotated_key = hashlib.sha256(f"{AC_SECRET}:{int(time.time() // AC_HASH_ROTATE_INTERVAL)}".encode()).hexdigest()
    return {
        "version": "NullGuard-1.0",
        "heartbeat_interval": AC_HEARTBEAT_INTERVAL,
        "enc_key": rotated_key[:32],
        "checks": ["memory_integrity", "binary_hash", "hook_detection", "debugger_detection", "speed_validation", "position_validation"],
        "rotate_interval": AC_HASH_ROTATE_INTERVAL,
    }


def is_muted(pid):
    data = muted_players_data.get(pid)
    if not data:
        return False
    if data["expires"] and time.time() > data["expires"]:
        muted_players_data.pop(pid, None)
        return False
    return True

def is_banned(pid):
    data = banned_players.get(pid)
    if not data:
        return False
    if data.get("expires") and time.time() > data["expires"]:
        banned_players.pop(pid, None)
        return False
    return True

def is_kicked(pid):
    data = kicked_players.get(pid)
    if not data:
        return False
    if data["expires"] and time.time() > data["expires"]:
        kicked_players.pop(pid, None)
        return False
    return True


def log_audit(action, admin="system", target="", details=""):
    audit_log.append({
        "id": str(uuid.uuid4())[:8],
        "timestamp": time.time(),
        "time_str": time.strftime("%Y-%m-%d %H:%M:%S"),
        "action": action,
        "admin": admin,
        "target": target,
        "details": details,
        "region": REGION,
    })


FACE_FACE_ITEMS = [
    "BadgeFaceFace", "WearableAntennaFaceFace", "WearableAntennaJackOFaceFace",
    "EyesBlinkFaceFace", "WearableHelmetFaceFace", "PatternFaceFaceHearts",
    "ColorPresetFaceFaceHearts",
]


def default_cosmetics():
    defaults = [c["item_id"] for c in ALL_COSMETICS if c.get("is_default")]
    for ff in FACE_FACE_ITEMS:
        if ff not in defaults:
            defaults.append(ff)
    return defaults


def all_cosmetics():
    return [c["item_id"] for c in ALL_COSMETICS]


def is_dev_account(meta_id):
    return str(meta_id) in DEV_ACCOUNT_IDS


def grant_dev_everything(player):
    """Give a dev account all cosmetics, max currency, and all items."""
    player["owned_cosmetics"] = all_cosmetics()
    player["currency"] = 999999
    player["show_rank"] = True
    player["is_dev_account"] = True


class Handler(BaseHTTPRequestHandler):
    def _send(self, code, data):
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Admin-Key")
        self.end_headers()
        self.wfile.write(json.dumps(data).encode())

    def _html(self, code, content):
        self.send_response(code)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        if isinstance(content, str):
            content = content.encode()
        self.wfile.write(content)

    def _body(self):
        length = int(self.headers.get("Content-Length", 0))
        if length == 0:
            return {}
        return json.loads(self.rfile.read(length))

    def _auth(self):
        auth = self.headers.get("Authorization", "")
        if auth.startswith("Bearer "):
            token = auth[7:]
            pid = sessions.get(token)
            if pid and pid in banned_players:
                return None
            return pid
        return None

    def _admin_auth(self):
        key = self.headers.get("X-Admin-Key", "")
        if key == ADMIN_SECRET:
            return "superadmin"
        auth = self.headers.get("Authorization", "")
        if auth.startswith("Bearer "):
            token = auth[7:]
            return admin_sessions.get(token)
        return None

    def do_OPTIONS(self):
        self.send_response(200)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Admin-Key")
        self.end_headers()

    def do_GET(self):
        path = urlparse(self.path)
        route = path.path
        qs = parse_qs(path.query)

        # Dashboard HTML
        if route == "/" or route == "/dashboard":
            dashboard_path = os.path.join(SCRIPT_DIR, "dashboard.html")
            if os.path.exists(dashboard_path):
                with open(dashboard_path, "rb") as f:
                    self._html(200, f.read())
            else:
                self._html(200, "<h1>Dashboard not found. Place dashboard.html in server/</h1>")
            return

        # Public endpoints
        if route == "/server/info":
            self._send(200, {
                "online_count": len(sessions),
                "version": "1.0.0",
                "region": REGION,
                "region_name": REGIONS.get(REGION, {}).get("name", REGION),
                "regions": REGIONS,
                "season": SEASONS["current"],
                "rank_tiers": RANK_TIERS,
                "cosmetic_count": len(ALL_COSMETICS),
            })

        elif route == "/news":
            self._send(200, {"news": news})

        elif route == "/regions":
            self._send(200, {"regions": REGIONS, "current": REGION})

        elif route == "/leaderboard":
            count = int(qs.get("count", [50])[0])
            region_filter = qs.get("region", [None])[0]
            sorted_lb = sorted(players.values(), key=lambda p: p.get("mmr", 0), reverse=True)
            if region_filter:
                sorted_lb = [p for p in sorted_lb if p.get("region") == region_filter]
            entries = []
            for i, p in enumerate(sorted_lb[:count]):
                r = p.get("mmr", 0)
                entries.append({
                    "position": i + 1,
                    "player_name": p["display_name"],
                    "mmr": r,
                    "rank": get_rank_name(r),
                    "rank_division": get_rank_division(r),
                    "wins": p.get("wins", 0),
                    "losses": p.get("losses", 0),
                    "region": p.get("region", "NA"),
                    "top50": i < 50,
                })
            self._send(200, {"entries": entries, "leaderboard": entries, "season": SEASONS["current"], "top50_cutoff": entries[49][p.get("mmr", 0)] if len(entries) >= 50 else 0})

        elif route == "/ranked/tiers":
            self._send(200, {"tiers": RANK_TIERS, "badge_map": RANK_BADGE_MAP})

        elif route == "/player/stats":
            pid = self._auth()
            if not pid:
                self._send(401, {"error": "unauthorized"})
                return
            p = players.get(pid, {})
            wins = p.get("wins", 0)
            losses = p.get("losses", 0)
            total = wins + losses
            r = p.get("mmr", 0)
            self._send(200, {
                "player_name": p.get("display_name", "Player"),
                "player_id": pid,
                "rank": "Unranked" if is_placement(p) else get_rank_name(r),
                "rank_division": 0 if is_placement(p) else get_rank_division(r),
                "rank_icon": "unranked" if is_placement(p) else get_rank_tier(r)["icon"],
                "placement": is_placement(p),
                "placement_games_left": max(0, PLACEMENT_GAMES - p.get("ranked_games_played", 0)),
                "ranked_games_played": p.get("ranked_games_played", 0),
                "mmr": r,
                "peak_mmr": p.get("peak_mmr", r),
                "wins": wins,
                "losses": losses,
                "goals_scored": p.get("goals", 0),
                "assists": p.get("assists", 0),
                "saves": p.get("saves", 0),
                "win_rate": round((wins / total) * 100, 1) if total > 0 else 0.0,
                "current_streak": p.get("streak", 0),
                "best_streak": p.get("best_streak", 0),
                "xp": p.get("xp", 0),
                "level": p.get("level", 1),
                "xp_to_next": xp_for_level(p.get("level", 1)),
                "current_season": SEASONS["current"]["name"],
                "currency": p.get("currency", 1000),
                "region": p.get("region", REGION),
                "is_muted": is_muted(pid),
                "matches_played": total,
                "name_color": p.get("name_color", "default"),
                "name_color_hex": NAME_COLORS.get(p.get("name_color", "default"), {}).get("hex", "#FFFFFF"),
                "owned_name_colors": p.get("owned_name_colors", ["default"]),
                "role": p.get("role", "player"),
                "name_hidden": p.get("name_hidden", False),
                "display_name_override": p.get("display_name_override", ""),
                "goal_explosion": p.get("goal_explosion", ""),
                "available_goal_explosions": PLAYER_ROLES.get(p.get("role", "player"), {}).get("goal_explosions", []),
                "show_rank": p.get("show_rank", True),
                "party_id": p.get("party_id"),
                "ac_flags": ac_sessions.get(pid, {}).get("flags", 0),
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
            self._send(200, {"owned": owned, "total_available": len(ALL_COSMETICS)})

        elif route == "/cosmetics/catalog":
            category = qs.get("category", [None])[0]
            rarity = qs.get("rarity", [None])[0]
            items = ALL_COSMETICS
            if category:
                items = [c for c in items if c["category"] == category]
            if rarity:
                items = [c for c in items if c["rarity"] == rarity]
            categories = {}
            for c in ALL_COSMETICS:
                cat = c["category"]
                categories[cat] = categories.get(cat, 0) + 1
            self._send(200, {
                "cosmetics": items,
                "total": len(ALL_COSMETICS),
                "categories": categories,
                "filters": {"category": category, "rarity": rarity},
            })

        elif route == "/arenas":
            arena_id = qs.get("id", [None])[0]
            if arena_id and arena_id in ARENAS:
                self._send(200, {"arena": ARENAS[arena_id]})
            else:
                summary = []
                for a in ARENAS.values():
                    summary.append({"id": a["id"], "name": a["name"], "desc": a["desc"], "mode": a["mode"], "max_players": a["max_players"]})
                self._send(200, {"arenas": summary, "total": len(ARENAS)})

        elif route == "/shop":
            pid = self._auth()
            category = qs.get("category", [None])[0]
            items = ALL_COSMETICS
            if category:
                items = [c for c in items if c["category"] == category]
            owned = []
            balance = 0
            if pid and pid in players:
                owned = players[pid].get("owned_cosmetics", [])
                balance = players[pid].get("currency", 0)
            shop_items = []
            for c in items:
                if not c.get("is_default", False):
                    shop_items.append({
                        "item_id": c["item_id"],
                        "category": c["category"],
                        "rarity": c["rarity"],
                        "price": c["price"],
                        "owned": c["item_id"] in owned,
                    })
            self._send(200, {
                "items": shop_items,
                "bundles": SHOP_BUNDLES,
                "driftium_balance": balance,
                "total_items": len(shop_items),
                "driftium_per_win": DRIFTIUM_WIN_REWARD,
                "min_players_for_reward": DRIFTIUM_MIN_PLAYERS,
            })

        elif route == "/shop/bundles":
            self._send(200, {"bundles": SHOP_BUNDLES})

        elif route == "/store/items":
            items = []
            for c in ALL_COSMETICS:
                if not c.get("is_default", False):
                    items.append({
                        "id": c["item_id"],
                        "name": c.get("name", c["item_id"]),
                        "category": c["category"],
                        "rarity": c["rarity"],
                        "price": c["price"],
                    })
            self._send(200, {"items": items})

        elif route == "/player/profile":
            pid = qs.get("player_id", [None])[0]
            if not pid:
                pid = self._auth()
            if not pid or pid not in players:
                self._send(404, {"error": "player not found"})
                return
            p = players[pid]
            self._send(200, {
                "player_id": pid,
                "display_name": p.get("display_name", "Player"),
                "mmr": p.get("mmr", 0),
                "wins": p.get("wins", 0),
                "losses": p.get("losses", 0),
                "goals": p.get("goals", 0),
                "assists": p.get("assists", 0),
                "driftium": p.get("currency", 1000),
                "cosmetics": p.get("owned_cosmetics", []),
                "role": p.get("role", "player"),
                "name_color": p.get("name_color", "default"),
                "show_rank": p.get("show_rank", True),
                "rank": get_rank_name(p.get("mmr", 0)),
                "rank_division": get_rank_division(p.get("mmr", 0)),
            })

        elif route == "/player/settings":
            pid = self._auth()
            if not pid:
                return
            p = players.get(pid)
            if not p:
                self._send(404, {"error": "player not found"})
                return
            if method == "GET":
                self._send(200, {"show_rank": p.get("show_rank", True)})
            elif method == "POST":
                body = self._body()
                if "show_rank" in body:
                    p["show_rank"] = bool(body["show_rank"])
                self._send(200, {"success": True, "show_rank": p.get("show_rank", True)})
            else:
                self._send(405, {"error": "method not allowed"})

        elif route == "/dev/claim":
            pid = self._auth()
            if not pid:
                return
            p = players.get(pid)
            if not p:
                self._send(404, {"error": "player not found"})
                return
            body = self._body()
            meta_id = str(body.get("meta_id", ""))
            if not meta_id:
                self._send(400, {"error": "meta_id required"})
                return
            if is_dev_account(meta_id):
                grant_dev_everything(p)
                p["meta_id"] = meta_id
                log_audit("dev_claim", pid, p.get("display_name", ""), f"Dev account claimed (Meta ID: {meta_id})")
                self._send(200, {
                    "success": True,
                    "message": "Dev account activated. All cosmetics and currency unlocked.",
                    "cosmetics_count": len(p.get("owned_cosmetics", [])),
                    "driftium": p.get("currency", 0),
                })
            else:
                self._send(403, {"error": "not a dev account"})

        elif route == "/admin/dev_accounts":
            admin_key = self.headers.get("X-Admin-Key", "")
            if admin_key != ADMIN_SECRET:
                self._send(401, {"error": "admin auth required"})
                return
            if method == "GET":
                self._send(200, {"dev_accounts": list(DEV_ACCOUNT_IDS)})
            elif method == "POST":
                body = self._body()
                meta_id = str(body.get("meta_id", ""))
                if not meta_id:
                    self._send(400, {"error": "meta_id required"})
                    return
                DEV_ACCOUNT_IDS.add(meta_id)
                log_audit("dev_add", "admin", "", f"Added dev account: {meta_id}")
                self._send(200, {"success": True, "dev_accounts": list(DEV_ACCOUNT_IDS)})
            elif method == "DELETE":
                body = self._body()
                meta_id = str(body.get("meta_id", ""))
                DEV_ACCOUNT_IDS.discard(meta_id)
                self._send(200, {"success": True, "dev_accounts": list(DEV_ACCOUNT_IDS)})

        elif route == "/admin/players":
            admin_key = self.headers.get("X-Admin-Key", "")
            if admin_key != ADMIN_SECRET:
                self._send(401, {"error": "admin auth required"})
                return
            player_list = []
            online_tokens = set(sessions.values())
            for pid, p in players.items():
                tier = get_rank_tier(p.get("mmr", 0))
                player_list.append({
                    "player_id": pid,
                    "display_name": p.get("display_name", "Unknown"),
                    "username": p.get("username", ""),
                    "meta_id": p.get("meta_id", ""),
                    "mmr": p.get("mmr", 0),
                    "rank": tier["name"],
                    "rank_division": get_rank_division(p.get("mmr", 0)),
                    "wins": p.get("wins", 0),
                    "losses": p.get("losses", 0),
                    "goals": p.get("goals", 0),
                    "assists": p.get("assists", 0),
                    "driftium": p.get("currency", 1000),
                    "cosmetics_owned": len(p.get("owned_cosmetics", [])),
                    "role": p.get("role", "player"),
                    "name_color": p.get("name_color", "default"),
                    "is_dev_account": p.get("is_dev_account", False),
                    "show_rank": p.get("show_rank", True),
                    "online": pid in online_tokens,
                    "region": p.get("region", "NA"),
                })
            player_list.sort(key=lambda x: (0 if x["online"] else 1, x["display_name"].lower()))
            self._send(200, {"players": player_list})

        elif route == "/nametags/catalog":
            self._send(200, {"colors": NAME_COLORS, "note": "Name colors are role-based staff only. Players get white."})

        elif route == "/player/nametag":
            pid = self._auth()
            if not pid:
                self._send(401, {"error": "unauthorized"})
                return
            p = players.get(pid, {})
            role = p.get("role", "player")
            role_color = PLAYER_ROLES.get(role, {}).get("name_color", "default")
            self._send(200, {
                "current": role_color,
                "hex": NAME_COLORS.get(role_color, {}).get("hex", "#FFFFFF"),
                "role": role,
                "staff_only": True,
            })

        elif route == "/matchmaking/status":
            pid = self._auth()
            if not pid:
                self._send(401, {"error": "unauthorized"})
                return
            for entry in match_queue:
                if entry["player_id"] == pid and entry.get("matched"):
                    self._send(200, {
                        "status": "matched",
                        "server_address": entry["server_address"],
                        "region": entry.get("region", REGION),
                    })
                    return
            pos = sum(1 for e in match_queue if not e.get("matched"))
            self._send(200, {"status": "waiting", "estimated_wait": max(10, pos * 5), "position": pos})

        # Admin endpoints
        elif route == "/admin/dashboard":
            if not self._admin_auth():
                self._send(401, {"error": "admin auth required"})
                return
            self._send(200, {
                "total_players": len(players),
                "online_players": len(sessions),
                "total_matches": len(matches),
                "queued_players": sum(1 for e in match_queue if not e.get("matched")),
                "muted_count": len(muted_players_data),
                "banned_count": len(banned_players),
                "total_cosmetics": len(ALL_COSMETICS),
                "region": REGION,
                "regions": REGIONS,
                "season": SEASONS["current"],
                "rank_distribution": self._rank_distribution(),
            })

        elif route == "/admin/users":
            if not self._admin_auth():
                self._send(401, {"error": "admin auth required"})
                return
            search = qs.get("search", [""])[0].lower()
            page = int(qs.get("page", [1])[0])
            per_page = int(qs.get("per_page", [50])[0])
            user_list = []
            for pid, p in players.items():
                if search and search not in p.get("display_name", "").lower():
                    continue
                r = p.get("mmr", 0)
                user_list.append({
                    "id": pid,
                    "username": p.get("username", ""),
                    "display_name": p.get("display_name", ""),
                    "level": p.get("level", 1),
                    "mmr": r,
                    "rank": get_rank_name(r),
                    "wins": p.get("wins", 0),
                    "losses": p.get("losses", 0),
                    "currency": p.get("currency", 0),
                    "cosmetics_owned": len(p.get("owned_cosmetics", [])),
                    "is_online": pid in sessions.values(),
                    "is_muted": is_muted(pid),
                    "mute_info": muted_players_data.get(pid),
                    "is_banned": is_banned(pid),
                    "ban_info": banned_players.get(pid),
                    "is_kicked": is_kicked(pid),
                    "kick_info": kicked_players.get(pid),
                    "name_color": p.get("name_color", "default"),
                    "name_color_hex": NAME_COLORS.get(p.get("name_color", "default"), {}).get("hex", "#FFFFFF"),
                    "driftium": p.get("currency", 0),
                    "region": p.get("region", "NA"),
                    "created": p.get("created", 0),
                })
            user_list.sort(key=lambda u: u[p.get("mmr", 0)], reverse=True)
            start = (page - 1) * per_page
            self._send(200, {
                "users": user_list[start:start + per_page],
                "total": len(user_list),
                "page": page,
                "per_page": per_page,
            })

        elif route == "/admin/audit":
            if not self._admin_auth():
                self._send(401, {"error": "admin auth required"})
                return
            count = int(qs.get("count", [100])[0])
            action_filter = qs.get("action", [None])[0]
            logs = audit_log[::-1]
            if action_filter:
                logs = [l for l in logs if l["action"] == action_filter]
            self._send(200, {"audit_log": logs[:count], "total": len(logs)})

        elif route == "/admin/stations":
            if not self._admin_auth():
                self._send(401, {"error": "admin auth required"})
                return
            station_list = []
            for region_key, region_info in REGIONS.items():
                station_list.append({
                    "id": region_key,
                    "name": f"OrionRemake {region_info['name']}",
                    "address": f"{region_info['address']}:{region_info['port']}",
                    "region": region_key,
                    "status": "online" if region_key == REGION else "configured",
                    "players": len([s for s in sessions.values() if players.get(s, {}).get("region") == region_key]),
                    "max_players": 200,
                    "matches_active": sum(1 for e in match_queue if not e.get("matched") and e.get("region") == region_key),
                })
            self._send(200, {"stations": station_list})

        elif route == "/admin/events":
            if not self._admin_auth():
                self._send(401, {"error": "admin auth required"})
                return
            self._send(200, {"events": active_events})

        elif route == "/admin/apikeys":
            if not self._admin_auth():
                self._send(401, {"error": "admin auth required"})
                return
            safe_keys = [{"id": k, "name": v["name"], "created": v["created"], "last_used": v.get("last_used", "")} for k, v in api_keys.items()]
            self._send(200, {"api_keys": safe_keys})

        elif route == "/admin/banned":
            if not self._admin_auth():
                self._send(401, {"error": "admin auth required"})
                return
            ban_list = []
            for pid, info in banned_players.items():
                p = players.get(pid, {})
                ban_list.append({
                    "player_id": pid,
                    "display_name": p.get("display_name", "Unknown"),
                    "reason": info.get("reason", ""),
                    "banned_at": info.get("timestamp", 0),
                    "banned_by": info.get("admin", "system"),
                    "duration": info.get("duration", "permanent"),
                })
            self._send(200, {"banned": ban_list})

        else:
            self._send(404, {"error": "not found"})

    def do_POST(self):
        path = urlparse(self.path).path
        body = self._body()

        # Auth endpoints
        if path == "/auth/register":
            username = body.get("username", "")
            password = body.get("password", "")
            display_name = body.get("display_name", username)
            region = body.get("region", REGION)
            pid = str(uuid.uuid4())
            with lock:
                for p in players.values():
                    if p.get("username") == username:
                        self._send(409, {"error": "username taken"})
                        return
                players[pid] = {
                    "id": pid, "username": username, "password_hash": hash_pass(password),
                    "display_name": display_name, "wins": 0, "losses": 0, "goals": 0,
                    "assists": 0, "saves": 0, "xp": 0, "level": 1, "mmr": 0,
                    "peak_mmr": 0, "currency": 1000, "streak": 0, "best_streak": 0,
                    "ranked_games_played": 0, "placement_complete": False,
                    "region": region,
                    "owned_cosmetics": default_cosmetics(),
                    "loadout": {}, "created": time.time(),
                    "show_rank": True, "party_id": None,
                }
            token = gen_token()
            sessions[token] = pid
            log_audit("register", "system", display_name, f"New player registered ({region})")
            self._send(201, {
                "token": token,
                "player_id": pid,
                "player": {
                    "player_id": pid,
                    "display_name": display_name,
                    "username": username,
                    "mmr": 0,
                    "rank": "Unranked",
                    "placement_games_left": PLACEMENT_GAMES,
                    "wins": 0, "losses": 0, "goals": 0, "assists": 0,
                    "driftium": 1000,
                    "cosmetics": default_cosmetics(),
                    "role": "player",
                    "name_color": "default",
                    "show_rank": True,
                },
                "rank": "Dirt",
            })

        elif path == "/auth/login":
            username = body.get("username", "")
            password = body.get("password", "")
            pw_hash = hash_pass(password)
            for pid, p in players.items():
                if p.get("username") == username and p.get("password_hash") == pw_hash:
                    if pid in banned_players:
                        ban = banned_players[pid]
                        self._send(403, {"error": "banned", "reason": ban.get("reason", ""), "duration": ban.get("duration", "permanent")})
                        return
                    token = gen_token()
                    sessions[token] = pid
                    r = p.get("mmr", 0)
                    log_audit("login", "system", p["display_name"])
                    self._send(200, {
                        "token": token,
                        "player_id": pid,
                        "player": {
                            "player_id": pid,
                            "display_name": p.get("display_name", username),
                            "username": username,
                            "mmr": r,
                            "wins": p.get("wins", 0),
                            "losses": p.get("losses", 0),
                            "goals": p.get("goals", 0),
                            "assists": p.get("assists", 0),
                            "driftium": p.get("currency", 1000),
                            "cosmetics": p.get("owned_cosmetics", []),
                            "role": p.get("role", "player"),
                            "name_color": p.get("name_color", "default"),
                        },
                        "rank": get_rank_name(r),
                        "rank_division": get_rank_division(r),
                        "region": p.get("region", REGION),
                    })
                    return
            self._send(401, {"error": "invalid credentials"})

        elif path == "/auth/guest":
            pid = str(uuid.uuid4())
            display_name = f"Guest_{pid[:6]}"
            region = body.get("region", REGION)
            with lock:
                players[pid] = {
                    "id": pid, "username": display_name, "display_name": display_name,
                    "wins": 0, "losses": 0, "goals": 0, "assists": 0, "saves": 0,
                    "xp": 0, "level": 1, "mmr": 0, "peak_mmr": 0,
                    "currency": 1000, "streak": 0, "best_streak": 0,
                    "ranked_games_played": 0, "placement_complete": False,
                    "region": region,
                    "owned_cosmetics": default_cosmetics(),
                    "loadout": {}, "created": time.time(),
                    "show_rank": True, "party_id": None,
                }
            token = gen_token()
            sessions[token] = pid
            self._send(200, {
                "token": token,
                "player_id": pid,
                "player": {
                    "player_id": pid,
                    "display_name": display_name,
                    "username": display_name,
                    "mmr": 0,
                    "rank": "Unranked",
                    "placement_games_left": PLACEMENT_GAMES,
                    "wins": 0, "losses": 0, "goals": 0, "assists": 0,
                    "driftium": 1000,
                    "cosmetics": default_cosmetics(),
                    "role": "player",
                    "name_color": "default",
                },
                "rank": "Dirt",
            })

        elif path == "/admin/login":
            username = body.get("username", "")
            password = body.get("password", "")
            if password == ADMIN_SECRET:
                token = gen_token()
                admin_sessions[token] = username or "admin"
                log_audit("admin_login", username)
                self._send(200, {"token": token, "admin": username})
            else:
                self._send(401, {"error": "invalid admin credentials"})

        # Matchmaking
        elif path == "/matchmaking/queue":
            pid = self._auth()
            if not pid:
                self._send(401, {"error": "unauthorized"})
                return
            team_size = body.get("team_size", 3)
            ranked = body.get("ranked", True)
            region = body.get("region", players.get(pid, {}).get("region", REGION))
            with lock:
                match_queue.append({
                    "player_id": pid,
                    "team_size": team_size,
                    "ranked": ranked,
                    "region": region,
                    "mmr": players.get(pid, {}).get("mmr", 0),
                    "joined": time.time(),
                })
                waiting = [e for e in match_queue
                           if not e.get("matched")
                           and e["team_size"] == team_size
                           and e["region"] == region]
                needed = team_size * 2
                if len(waiting) >= needed:
                    waiting.sort(key=lambda e: e["mmr"])
                    match_id = str(uuid.uuid4())
                    region_info = REGIONS.get(region, REGIONS.get("NA"))
                    server_addr = f"{region_info['address']}:{region_info['port']}"
                    for e in waiting[:needed]:
                        e["matched"] = True
                        e["server_address"] = server_addr
                        e["match_id"] = match_id
                    log_audit("match_created", "system", match_id, f"{region} {team_size}v{team_size}")
            self._send(200, {"status": "queued", "region": region})

        # Store
        elif path == "/store/purchase":
            pid = body.get("player_id", "") or self._auth()
            if not pid:
                self._send(401, {"error": "unauthorized"})
                return
            item_id = body.get("item_id", "") or body.get("cosmetic_id", "")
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
            log_audit("purchase", p["display_name"], item_id, f"Price: {item['price']}")
            self._send(200, {"success": True, "driftium": p["currency"], "new_balance": p["currency"]})

        elif path == "/shop/bundle/purchase":
            pid = self._auth()
            if not pid:
                self._send(401, {"error": "unauthorized"})
                return
            bundle_id = body.get("bundle_id", "")
            bundle = next((b for b in SHOP_BUNDLES if b["id"] == bundle_id), None)
            if not bundle:
                self._send(404, {"error": "bundle not found"})
                return
            p = players.get(pid)
            if not p:
                self._send(404, {"error": "player not found"})
                return
            if p.get("currency", 0) < bundle["price"]:
                self._send(402, {"error": "insufficient driftium", "need": bundle["price"], "have": p.get("currency", 0)})
                return
            owned = p.setdefault("owned_cosmetics", [])
            new_items = [item for item in bundle["items"] if item not in owned]
            if not new_items:
                self._send(409, {"error": "all items in bundle already owned"})
                return
            with lock:
                p["currency"] -= bundle["price"]
                for item in new_items:
                    owned.append(item)
            log_audit("bundle_purchase", p["display_name"], bundle_id, f"Price: {bundle['price']}, Items: {len(new_items)}")
            self._send(200, {"success": True, "new_balance": p["currency"], "items_granted": new_items, "bundle": bundle["name"]})

        elif path == "/nametag/purchase":
            self._send(403, {"error": "name colors are staff-only, not purchasable"})

        elif path == "/nametag/equip":
            self._send(403, {"error": "name colors are role-based, assigned by staff role"})

        elif path == "/admin/set_nametag":
            admin = self._admin_auth()
            if not admin:
                self._send(401, {"error": "admin auth required"})
                return
            pid = body.get("player_id", "")
            color_id = body.get("color", "")
            p = players.get(pid)
            if not p:
                self._send(404, {"error": "player not found"})
                return
            if color_id not in NAME_COLORS:
                self._send(404, {"error": "color not found"})
                return
            with lock:
                p.setdefault("owned_name_colors", ["default"])
                if color_id not in p["owned_name_colors"]:
                    p["owned_name_colors"].append(color_id)
                p["name_color"] = color_id
            log_audit("set_nametag", admin, p["display_name"], f"Color: {color_id}")
            self._send(200, {"success": True})

        elif path == "/admin/set_role":
            admin = self._admin_auth()
            if not admin:
                self._send(401, {"error": "admin auth required"})
                return
            pid = body.get("player_id", "")
            role = body.get("role", "player")
            p = players.get(pid)
            if not p:
                self._send(404, {"error": "player not found"})
                return
            if role not in PLAYER_ROLES:
                self._send(400, {"error": "invalid role, must be: player, mod, dev, admin"})
                return
            with lock:
                p["role"] = role
                role_data = PLAYER_ROLES[role]
                if role_data["name_color"] != "default":
                    p["name_color"] = role_data["name_color"]
                    if role_data["name_color"] not in p.get("owned_name_colors", ["default"]):
                        p.setdefault("owned_name_colors", ["default"]).append(role_data["name_color"])
            log_audit("set_role", admin, p["display_name"], f"Role: {role}")
            self._send(200, {"success": True, "role": role})

        elif path == "/player/toggle_name_hider":
            pid = self._auth()
            if not pid:
                self._send(401, {"error": "unauthorized"})
                return
            p = players.get(pid)
            if not p:
                self._send(404, {"error": "player not found"})
                return
            role_data = PLAYER_ROLES.get(p.get("role", "player"), PLAYER_ROLES["player"])
            if not role_data["can_hide_name"]:
                self._send(403, {"error": "your role cannot hide names"})
                return
            hidden = not p.get("name_hidden", False)
            with lock:
                p["name_hidden"] = hidden
                if hidden:
                    suffix = random.randint(100, 9999)
                    alias = random.choice(RANDOM_MOD_NAMES) + str(suffix)
                    p["display_name_override"] = alias
                else:
                    p["display_name_override"] = ""
            self._send(200, {"success": True, "hidden": hidden, "alias": p.get("display_name_override", "")})

        elif path == "/player/set_goal_explosion":
            pid = self._auth()
            if not pid:
                self._send(401, {"error": "unauthorized"})
                return
            fx_id = body.get("goal_explosion", "")
            p = players.get(pid)
            if not p:
                self._send(404, {"error": "player not found"})
                return
            role_data = PLAYER_ROLES.get(p.get("role", "player"), PLAYER_ROLES["player"])
            if fx_id and fx_id not in role_data["goal_explosions"]:
                self._send(403, {"error": "goal explosion not available for your role"})
                return
            p["goal_explosion"] = fx_id
            self._send(200, {"success": True, "goal_explosion": fx_id})

        elif path == "/dev/goal_explosions":
            self._send(200, {"explosions": DEV_GOAL_EXPLOSIONS})

        elif path == "/staff/items":
            pid = self._auth()
            if not pid:
                self._send(200, {"items": []})
                return
            p = players.get(pid)
            role = p.get("role", "player") if p else "player"
            available = {k: v for k, v in STAFF_ITEMS.items() if role in v["roles"]}
            equipped = p.get("staff_items_equipped", []) if p else []
            self._send(200, {"items": available, "equipped": equipped, "role": role})

        elif path == "/staff/equip":
            pid = self._auth()
            if not pid:
                self._send(401, {"error": "unauthorized"})
                return
            p = players.get(pid)
            if not p:
                self._send(404, {"error": "player not found"})
                return
            item_id = body.get("item_id", "")
            if item_id not in STAFF_ITEMS:
                self._send(404, {"error": "staff item not found"})
                return
            role = p.get("role", "player")
            if role not in STAFF_ITEMS[item_id]["roles"]:
                self._send(403, {"error": f"requires role: {', '.join(STAFF_ITEMS[item_id]['roles'])}"})
                return
            equipped = p.setdefault("staff_items_equipped", [])
            if item_id in equipped:
                equipped.remove(item_id)
                action = "unequipped"
            else:
                equipped.append(item_id)
                action = "equipped"
            self._send(200, {"success": True, "action": action, "item": item_id, "settings": STAFF_ITEMS[item_id]["settings"]})

        elif path == "/staff/grant_goal_fx":
            pid = self._auth()
            if not pid:
                self._send(401, {"error": "unauthorized"})
                return
            p = players.get(pid)
            if not p:
                self._send(404, {"error": "player not found"})
                return
            role = p.get("role", "player")
            role_data = PLAYER_ROLES.get(role, PLAYER_ROLES["player"])
            if not role_data.get("can_grant", False):
                self._send(403, {"error": "mod/dev/admin role required to grant goal FX"})
                return
            target_id = body.get("target_id", "")
            fx_id = body.get("goal_explosion", "")
            target = players.get(target_id)
            if not target:
                self._send(404, {"error": "target player not found"})
                return
            valid_fx = [e["id"] for e in DEV_GOAL_EXPLOSIONS]
            if fx_id not in valid_fx:
                self._send(400, {"error": f"invalid goal FX. available: {', '.join(valid_fx)}"})
                return
            with lock:
                granted = target.setdefault("granted_goal_explosions", [])
                if fx_id not in granted:
                    granted.append(fx_id)
            log_audit("grant_goal_fx", p["display_name"], target["display_name"], f"FX: {fx_id}")
            self._send(200, {"success": True, "granted": fx_id, "to": target["display_name"]})

        elif path == "/staff/claim_cosmetic":
            pid = self._auth()
            if not pid:
                self._send(401, {"error": "unauthorized"})
                return
            p = players.get(pid)
            if not p:
                self._send(404, {"error": "player not found"})
                return
            role = p.get("role", "player")
            role_data = PLAYER_ROLES.get(role, PLAYER_ROLES["player"])
            if not role_data.get("free_cosmetics", False):
                self._send(403, {"error": "mod/dev/admin role required for free cosmetics"})
                return
            item_id = body.get("item_id", "")
            if item_id == "all":
                with lock:
                    p["owned_cosmetics"] = [c["item_id"] for c in ALL_COSMETICS]
                log_audit("staff_claim_all", p["display_name"], "", f"All {len(ALL_COSMETICS)} cosmetics")
                self._send(200, {"success": True, "claimed": "all", "total": len(ALL_COSMETICS)})
                return
            item = next((c for c in ALL_COSMETICS if c["item_id"] == item_id), None)
            if not item:
                self._send(404, {"error": "cosmetic not found"})
                return
            owned = p.setdefault("owned_cosmetics", [])
            if item_id in owned:
                self._send(409, {"error": "already owned"})
                return
            with lock:
                owned.append(item_id)
            log_audit("staff_claim", p["display_name"], item_id, "Free (staff perk)")
            self._send(200, {"success": True, "claimed": item_id, "category": item["category"]})

        elif path == "/dev/panel":
            pid = self._auth()
            if not pid:
                self._send(401, {"error": "unauthorized"})
                return
            p = players.get(pid)
            if not p:
                self._send(404, {"error": "player not found"})
                return
            role = p.get("role", "player")
            if role not in ("dev", "admin"):
                self._send(403, {"error": "dev panel is dev/admin only"})
                return
            action = body.get("action", "")
            target_id = body.get("target_id", "")
            target = players.get(target_id) if target_id else None

            if action == "give_driftium":
                if not target:
                    self._send(404, {"error": "target not found"})
                    return
                amount = int(body.get("amount", 0))
                with lock:
                    target["currency"] = target.get("currency", 0) + amount
                log_audit("dev_give_driftium", p["display_name"], target["display_name"], f"+{amount} DFT")
                self._send(200, {"success": True, "gave": amount, "to": target["display_name"], "new_balance": target["currency"]})

            elif action == "give_cosmetic":
                if not target:
                    self._send(404, {"error": "target not found"})
                    return
                item_id = body.get("item_id", "")
                with lock:
                    owned = target.setdefault("owned_cosmetics", [])
                    if item_id not in owned:
                        owned.append(item_id)
                log_audit("dev_give_cosmetic", p["display_name"], target["display_name"], item_id)
                self._send(200, {"success": True, "gave": item_id, "to": target["display_name"]})

            elif action == "give_all_cosmetics":
                if not target:
                    self._send(404, {"error": "target not found"})
                    return
                with lock:
                    target["owned_cosmetics"] = [c["item_id"] for c in ALL_COSMETICS]
                log_audit("dev_give_all_cosmetics", p["display_name"], target["display_name"], f"All {len(ALL_COSMETICS)}")
                self._send(200, {"success": True, "to": target["display_name"], "total": len(ALL_COSMETICS)})

            elif action == "give_category":
                if not target:
                    self._send(404, {"error": "target not found"})
                    return
                category = body.get("category", "")
                cat_items = [c["item_id"] for c in ALL_COSMETICS if c["category"] == category]
                if not cat_items:
                    self._send(404, {"error": f"no items in category: {category}"})
                    return
                with lock:
                    owned = target.setdefault("owned_cosmetics", [])
                    added = 0
                    for item_id in cat_items:
                        if item_id not in owned:
                            owned.append(item_id)
                            added += 1
                log_audit("dev_give_category", p["display_name"], target["display_name"], f"{category}: +{added} items")
                self._send(200, {"success": True, "to": target["display_name"], "category": category, "added": added, "total_in_cat": len(cat_items)})

            elif action == "give_goal_fx":
                if not target:
                    self._send(404, {"error": "target not found"})
                    return
                fx_id = body.get("goal_explosion", "")
                with lock:
                    granted = target.setdefault("granted_goal_explosions", [])
                    if fx_id not in granted:
                        granted.append(fx_id)
                log_audit("dev_give_goal_fx", p["display_name"], target["display_name"], fx_id)
                self._send(200, {"success": True, "gave": fx_id, "to": target["display_name"]})

            elif action == "give_all_goal_fx":
                if not target:
                    self._send(404, {"error": "target not found"})
                    return
                all_fx = [e["id"] for e in DEV_GOAL_EXPLOSIONS]
                with lock:
                    target["granted_goal_explosions"] = all_fx
                log_audit("dev_give_all_goal_fx", p["display_name"], target["display_name"], f"All {len(all_fx)}")
                self._send(200, {"success": True, "to": target["display_name"], "total": len(all_fx)})

            elif action == "set_role":
                if not target:
                    self._send(404, {"error": "target not found"})
                    return
                new_role = body.get("role", "player")
                if new_role not in PLAYER_ROLES:
                    self._send(400, {"error": "invalid role"})
                    return
                with lock:
                    target["role"] = new_role
                    rd = PLAYER_ROLES[new_role]
                    if rd["name_color"] != "default":
                        target["name_color"] = rd["name_color"]
                        target.setdefault("owned_name_colors", ["default"])
                        if rd["name_color"] not in target["owned_name_colors"]:
                            target["owned_name_colors"].append(rd["name_color"])
                log_audit("dev_set_role", p["display_name"], target["display_name"], new_role)
                self._send(200, {"success": True, "to": target["display_name"], "role": new_role})

            elif action == "give_god_mic":
                if not target:
                    self._send(404, {"error": "target not found"})
                    return
                with lock:
                    equipped = target.setdefault("staff_items_equipped", [])
                    if "GodMic" not in equipped:
                        equipped.append("GodMic")
                log_audit("dev_give_god_mic", p["display_name"], target["display_name"], "GodMic")
                self._send(200, {"success": True, "to": target["display_name"], "item": "GodMic"})

            elif action == "give_staff_item":
                if not target:
                    self._send(404, {"error": "target not found"})
                    return
                item_id = body.get("item_id", "")
                if item_id not in STAFF_ITEMS:
                    self._send(404, {"error": "staff item not found"})
                    return
                with lock:
                    equipped = target.setdefault("staff_items_equipped", [])
                    if item_id not in equipped:
                        equipped.append(item_id)
                log_audit("dev_give_staff_item", p["display_name"], target["display_name"], item_id)
                self._send(200, {"success": True, "to": target["display_name"], "item": item_id})

            elif action == "set_name_color":
                if not target:
                    self._send(404, {"error": "target not found"})
                    return
                color = body.get("color", "default")
                with lock:
                    target["name_color"] = color
                    target.setdefault("owned_name_colors", ["default"])
                    if color not in target["owned_name_colors"]:
                        target["owned_name_colors"].append(color)
                log_audit("dev_set_name_color", p["display_name"], target["display_name"], color)
                self._send(200, {"success": True, "to": target["display_name"], "color": color})

            elif action == "take_driftium":
                if not target:
                    self._send(404, {"error": "target not found"})
                    return
                amount = int(body.get("amount", 0))
                with lock:
                    target["currency"] = max(0, target.get("currency", 0) - amount)
                log_audit("dev_take_driftium", p["display_name"], target["display_name"], f"-{amount} DFT")
                self._send(200, {"success": True, "took": amount, "from": target["display_name"], "new_balance": target["currency"]})

            elif action == "reset_player":
                if not target:
                    self._send(404, {"error": "target not found"})
                    return
                with lock:
                    target["mmr"] = 0
                    target["peak_mmr"] = 0
                    target["wins"] = 0
                    target["losses"] = 0
                    target["streak"] = 0
                    target["currency"] = 0
                    target["xp"] = 0
                    target["level"] = 1
                    target["ranked_games_played"] = 0
                    target["placement_complete"] = False
                    target["owned_cosmetics"] = []
                    target["granted_goal_explosions"] = []
                log_audit("dev_reset_player", p["display_name"], target["display_name"], "Full reset")
                self._send(200, {"success": True, "reset": target["display_name"]})

            elif action == "list_players":
                player_list = []
                for pid2, p2 in players.items():
                    player_list.append({
                        "id": pid2,
                        "name": p2.get("display_name", ""),
                        "role": p2.get("role", "player"),
                        "online": pid2 in sessions.values(),
                        "mmr": p2.get("mmr", 0),
                        "driftium": p2.get("currency", 0),
                    })
                self._send(200, {"players": player_list})

            elif action == "give_mmr":
                if not target:
                    self._send(404, {"error": "target not found"})
                    return
                amount = int(body.get("amount", MMR_DEV_GRANT))
                with lock:
                    old = target.get("mmr", 0)
                    target["mmr"] = max(0, old + amount)
                    target["peak_mmr"] = max(target.get("peak_mmr", 0), target["mmr"])
                log_audit("dev_give_mmr", p["display_name"], target["display_name"], f"+{amount} MMR ({old} -> {target['mmr']})")
                self._send(200, {"success": True, "to": target["display_name"], "old_mmr": old, "new_mmr": target["mmr"], "rank": get_rank_name(target["mmr"])})

            else:
                actions = "give_driftium, give_cosmetic, give_all_cosmetics, give_category, give_goal_fx, give_all_goal_fx, give_mmr, set_role, give_god_mic, give_staff_item, set_name_color, take_driftium, reset_player, list_players"
                self._send(400, {"error": f"unknown action. available: {actions}"})

        # ========== PARTY SYSTEM ==========
        elif path == "/party/create":
            pid = self._auth()
            if not pid:
                self._send(401, {"error": "unauthorized"})
                return
            p = players.get(pid)
            if not p:
                self._send(404, {"error": "player not found"})
                return
            if p.get("party_id"):
                self._send(409, {"error": "already in a party"})
                return
            party_id = str(uuid.uuid4())[:8]
            with lock:
                parties[party_id] = {"id": party_id, "leader": pid, "members": [pid], "created": time.time()}
                p["party_id"] = party_id
            self._send(201, {"party_id": party_id, "leader": p["display_name"]})

        elif path == "/party/invite":
            pid = self._auth()
            if not pid:
                self._send(401, {"error": "unauthorized"})
                return
            p = players.get(pid)
            party_id = p.get("party_id") if p else None
            if not party_id or party_id not in parties:
                self._send(400, {"error": "not in a party"})
                return
            party = parties[party_id]
            if party["leader"] != pid:
                self._send(403, {"error": "only party leader can invite"})
                return
            if len(party["members"]) >= MAX_PARTY_SIZE:
                self._send(400, {"error": f"party full (max {MAX_PARTY_SIZE})"})
                return
            target_id = body.get("player_id", "")
            target = players.get(target_id)
            if not target:
                self._send(404, {"error": "player not found"})
                return
            if target_id not in sessions.values():
                self._send(400, {"error": "player must be in-server to party up"})
                return
            if target.get("party_id"):
                self._send(409, {"error": "player already in a party"})
                return
            with lock:
                party["members"].append(target_id)
                target["party_id"] = party_id
            self._send(200, {"success": True, "party_id": party_id, "members": [players.get(m, {}).get("display_name", m) for m in party["members"]]})

        elif path == "/party/leave":
            pid = self._auth()
            if not pid:
                self._send(401, {"error": "unauthorized"})
                return
            p = players.get(pid)
            party_id = p.get("party_id") if p else None
            if not party_id or party_id not in parties:
                self._send(400, {"error": "not in a party"})
                return
            party = parties[party_id]
            with lock:
                party["members"].remove(pid)
                p["party_id"] = None
                if not party["members"] or party["leader"] == pid:
                    for m in party["members"]:
                        mp = players.get(m)
                        if mp:
                            mp["party_id"] = None
                    del parties[party_id]
            self._send(200, {"success": True, "left": party_id})

        elif path == "/party/info":
            pid = self._auth()
            if not pid:
                self._send(401, {"error": "unauthorized"})
                return
            p = players.get(pid)
            party_id = p.get("party_id") if p else None
            if not party_id or party_id not in parties:
                self._send(200, {"party": None})
                return
            party = parties[party_id]
            self._send(200, {"party": {
                "id": party_id,
                "leader": party["leader"],
                "leader_name": players.get(party["leader"], {}).get("display_name", ""),
                "members": [{"id": m, "name": players.get(m, {}).get("display_name", m), "mmr": players.get(m, {}).get("mmr", 0)} for m in party["members"]],
            }})

        # ========== RANKED QUEUE ==========
        elif path == "/ranked/queue":
            pid = self._auth()
            if not pid:
                self._send(401, {"error": "unauthorized"})
                return
            if pid in ac_bans:
                self._send(403, {"error": "NullGuard: banned from ranked", "system": "NullGuard"})
                return
            p = players.get(pid)
            if not p:
                self._send(404, {"error": "player not found"})
                return
            arena_type = body.get("arena_type", "new")
            if arena_type not in ("new", "old"):
                self._send(400, {"error": "arena_type must be 'new' or 'old'"})
                return
            party_id = p.get("party_id")
            if party_id and party_id in parties:
                party = parties[party_id]
                if party["leader"] != pid:
                    self._send(403, {"error": "only party leader can queue"})
                    return
                for m in party["members"]:
                    if m not in sessions.values():
                        self._send(400, {"error": f"all party members must be in-server"})
                        return
                queue_members = party["members"]
            else:
                queue_members = [pid]
            with lock:
                for qm in queue_members:
                    already = False
                    for entry in waiting:
                        if qm in entry.get("players", [entry.get("player_id")]):
                            already = True
                            break
                    if not already:
                        waiting.append({
                            "player_id": qm,
                            "players": queue_members,
                            "party_id": party_id,
                            "mmr": p.get("mmr", 0),
                            "region": p.get("region", REGION),
                            "arena_type": arena_type,
                            "queued_at": time.time(),
                        })
            placement_status = "placement" if is_placement(p) else "ranked"
            self._send(200, {
                "queued": True,
                "arena_type": arena_type,
                "status": placement_status,
                "placement_games_left": max(0, PLACEMENT_GAMES - p.get("ranked_games_played", 0)),
                "party_size": len(queue_members),
            })

        # ========== NULLGUARD ANTI-CHEAT ENDPOINTS ==========
        elif path == "/ac/init":
            pid = self._auth()
            if not pid:
                self._send(401, {"error": "unauthorized"})
                return
            if pid in ac_bans:
                self._send(403, {"error": "banned", "reason": ac_bans[pid]["reason"], "system": "NullGuard"})
                return
            session_data = ac_init_session(pid)
            config = ac_get_client_config()
            self._send(200, {"ac_session": session_data, "config": config})

        elif path == "/ac/heartbeat":
            pid = self._auth()
            if not pid:
                self._send(401, {"error": "unauthorized"})
                return
            if pid in ac_bans:
                self._send(403, {"error": "banned", "reason": ac_bans[pid]["reason"], "system": "NullGuard"})
                return
            result = ac_verify_heartbeat(
                pid,
                body.get("hash", ""),
                float(body.get("x", 0)),
                float(body.get("y", 0)),
                float(body.get("z", 0)),
                body.get("timestamp", 0),
            )
            if not result["valid"] and result.get("reason") == "banned":
                self._send(403, {"error": "banned", "system": "NullGuard", "flags": result["flags"]})
                return
            warning = None
            flags = result.get("flags", 0)
            if flags >= AC_FLAG_THRESHOLD:
                warning = f"NullGuard: {flags} flags recorded. Continued violations will result in auto-ban."
            self._send(200, {"valid": result["valid"], "flags": flags, "warning": warning})

        elif path == "/ac/challenge":
            pid = self._auth()
            if not pid:
                self._send(401, {"error": "unauthorized"})
                return
            challenge = ac_gen_challenge(pid)
            if not challenge:
                self._send(400, {"error": "no ac session"})
                return
            self._send(200, {"challenge": challenge})

        elif path == "/ac/challenge/respond":
            pid = self._auth()
            if not pid:
                self._send(401, {"error": "unauthorized"})
                return
            response = body.get("response", "")
            if ac_verify_challenge(pid, response):
                self._send(200, {"verified": True})
            else:
                s = ac_sessions.get(pid, {})
                flags = s.get("flags", 0)
                if flags >= AC_AUTO_BAN_THRESHOLD:
                    ac_bans[pid] = {"reason": "NullGuard: failed integrity challenge", "timestamp": time.time(), "flags": flags}
                    self._send(403, {"error": "banned", "system": "NullGuard"})
                else:
                    self._send(200, {"verified": False, "flags": flags})

        elif path == "/ac/status":
            pid = self._auth()
            if not pid:
                self._send(401, {"error": "unauthorized"})
                return
            s = ac_sessions.get(pid)
            if not s:
                self._send(200, {"active": False})
                return
            self._send(200, {
                "active": True,
                "flags": s["flags"],
                "banned": pid in ac_bans,
                "last_heartbeat": s["last_heartbeat"],
                "flag_history": s["flag_history"][-10:],
            })

        elif path == "/admin/ac/flags":
            admin = self._admin_auth()
            if not admin:
                self._send(401, {"error": "admin auth required"})
                return
            flagged = []
            for pid2, s in ac_sessions.items():
                if s["flags"] > 0:
                    flagged.append({
                        "player_id": pid2,
                        "name": players.get(pid2, {}).get("display_name", ""),
                        "flags": s["flags"],
                        "history": s["flag_history"][-5:],
                    })
            flagged.sort(key=lambda x: x["flags"], reverse=True)
            self._send(200, {"flagged_players": flagged, "total_bans": len(ac_bans), "bans": list(ac_bans.keys())})

        elif path == "/admin/ac/unban":
            admin = self._admin_auth()
            if not admin:
                self._send(401, {"error": "admin auth required"})
                return
            pid2 = body.get("player_id", "")
            if pid2 in ac_bans:
                del ac_bans[pid2]
                if pid2 in ac_sessions:
                    ac_sessions[pid2]["flags"] = 0
                    ac_sessions[pid2]["flag_history"] = []
                log_audit("ac_unban", admin, pid2, "NullGuard ban lifted")
                self._send(200, {"success": True, "unbanned": pid2})
            else:
                self._send(404, {"error": "player not AC-banned"})

        elif path == "/spectator/spawn":
            pid = self._auth()
            if not pid:
                self._send(401, {"error": "unauthorized"})
                return
            p = players.get(pid)
            if not p or p.get("role", "player") not in ("mod", "dev", "admin"):
                self._send(403, {"error": "staff only"})
                return
            config = dict(SPECTATOR_DEFAULTS)
            config["owner"] = pid
            config["owner_name"] = p.get("display_name", "")
            config["name_label"] = p.get("display_name", "") + "'s Spec"
            for key in body:
                if key in SPECTATOR_DEFAULTS:
                    config[key] = body[key]
            if body.get("face") and body["face"] in SPECTATOR_FACES:
                config["face"] = body["face"]
            if body.get("ball_trail_style") and body["ball_trail_style"] in SPECTATOR_TRAIL_STYLES:
                config["ball_trail_style"] = body["ball_trail_style"]
            with lock:
                spectator_bots[pid] = config
            log_audit("spectator_spawn", p["display_name"], "", f"Face: {config['face']}")
            self._send(200, {"success": True, "bot": config})

        elif path == "/spectator/configure":
            pid = self._auth()
            if not pid:
                self._send(401, {"error": "unauthorized"})
                return
            if pid not in spectator_bots:
                self._send(404, {"error": "no spectator bot spawned, use /spectator/spawn first"})
                return
            bot = spectator_bots[pid]
            for key in body:
                if key in SPECTATOR_DEFAULTS:
                    bot[key] = body[key]
            if body.get("face") and body["face"] in SPECTATOR_FACES:
                bot["face"] = body["face"]
            if body.get("ball_trail_style") and body["ball_trail_style"] in SPECTATOR_TRAIL_STYLES:
                bot["ball_trail_style"] = body["ball_trail_style"]
            self._send(200, {"success": True, "bot": bot})

        elif path == "/spectator/follow":
            pid = self._auth()
            if not pid:
                self._send(401, {"error": "unauthorized"})
                return
            if pid not in spectator_bots:
                self._send(404, {"error": "no spectator bot active"})
                return
            mode = body.get("mode", "free")
            target = body.get("target_id", "")
            bot = spectator_bots[pid]
            if mode == "follow_player":
                if target not in players:
                    self._send(404, {"error": "target player not found"})
                    return
                bot["follow_mode"] = "follow_player"
                bot["follow_target"] = target
                bot["camera_mode"] = body.get("camera_mode", "third_person")
            elif mode == "follow_ball":
                bot["follow_mode"] = "follow_ball"
                bot["follow_target"] = ""
                bot["camera_mode"] = body.get("camera_mode", "third_person")
            elif mode == "orbit":
                bot["follow_mode"] = "orbit"
                bot["follow_target"] = target
            else:
                bot["follow_mode"] = "free"
                bot["follow_target"] = ""
            self._send(200, {"success": True, "mode": bot["follow_mode"], "target": bot["follow_target"], "camera": bot["camera_mode"]})

        elif path == "/spectator/attach":
            pid = self._auth()
            if not pid:
                self._send(401, {"error": "unauthorized"})
                return
            if pid not in spectator_bots:
                self._send(404, {"error": "no spectator bot active"})
                return
            target = body.get("target_id", "")
            if target and target not in players:
                self._send(404, {"error": "target player not found"})
                return
            bot = spectator_bots[pid]
            bot["attached_to_player"] = target
            if target:
                target_name = players[target].get("display_name", target)
                self._send(200, {"success": True, "attached_to": target_name})
            else:
                self._send(200, {"success": True, "detached": True})

        elif path == "/spectator/pickup":
            pid = self._auth()
            if not pid:
                self._send(401, {"error": "unauthorized"})
                return
            bot_owner = body.get("owner_id", pid)
            if bot_owner not in spectator_bots:
                self._send(404, {"error": "no spectator bot found"})
                return
            bot = spectator_bots[bot_owner]
            if pid != bot["owner"]:
                self._send(403, {"error": "only the owner can pick up their spectator"})
                return
            bot["attached_to_player"] = pid
            bot["follow_mode"] = "held"
            self._send(200, {"success": True, "held_by": pid})

        elif path == "/spectator/despawn":
            pid = self._auth()
            if not pid:
                self._send(401, {"error": "unauthorized"})
                return
            if pid not in spectator_bots:
                self._send(404, {"error": "no spectator bot active"})
                return
            with lock:
                del spectator_bots[pid]
            self._send(200, {"success": True, "despawned": True})

        elif path == "/spectator/list":
            bots = []
            for owner_pid, bot in spectator_bots.items():
                bots.append({
                    "owner": bot["owner_name"],
                    "face": bot["face"],
                    "follow_mode": bot["follow_mode"],
                    "follow_target": bot["follow_target"],
                    "camera_mode": bot["camera_mode"],
                    "trail_color": bot["ball_trail_color"],
                    "trail_style": bot["ball_trail_style"],
                })
            self._send(200, {"spectators": bots, "faces": SPECTATOR_FACES, "trail_styles": SPECTATOR_TRAIL_STYLES})

        elif path == "/dev/command":
            pid = self._auth()
            if not pid:
                self._send(401, {"error": "unauthorized"})
                return
            p = players.get(pid)
            if not p:
                self._send(404, {"error": "player not found"})
                return
            role = p.get("role", "player")
            if role not in ("dev", "admin"):
                self._send(403, {"error": "dev or admin role required"})
                return
            cmd = body.get("command", "")
            args = body.get("args", {})
            if cmd not in DEV_COMMANDS:
                self._send(400, {"error": f"unknown command. available: {', '.join(DEV_COMMANDS.keys())}"})
                return
            log_audit("dev_command", p["display_name"], cmd, json.dumps(args))
            self._send(200, {
                "success": True,
                "command": cmd,
                "args": args,
                "broadcast": DEV_COMMANDS[cmd]["broadcast"],
                "desc": DEV_COMMANDS[cmd]["desc"],
            })

        # Match reporting with ranked MMR changes
        elif path == "/match/report":
            match_id = body.get("match_id", str(uuid.uuid4()))
            team_a = body.get("team_a", [])
            team_b = body.get("team_b", [])
            team_a_score = body.get("team_a_score", 0)
            team_b_score = body.get("team_b_score", 0)
            ranked = body.get("ranked", True)
            region = body.get("region", REGION)

            player_goals = body.get("player_goals", {})
            arena_type = body.get("arena_type", "new")

            mmr_changes = {}
            with lock:
                if ranked and team_a and team_b:
                    if team_a_score > team_b_score:
                        winners, losers = team_a, team_b
                    elif team_b_score > team_a_score:
                        winners, losers = team_b, team_a
                    else:
                        winners, losers = [], []

                    total_players_in_match = len(team_a) + len(team_b)
                    driftium_eligible = total_players_in_match >= DRIFTIUM_MIN_PLAYERS

                    for pid in winners:
                        p = players.get(pid)
                        if p:
                            goals = player_goals.get(pid, 0)
                            old_mmr = p.get("mmr", 0)
                            change = calc_match_mmr(True, goals)
                            p["mmr"] = old_mmr + change
                            p["peak_mmr"] = max(p.get("peak_mmr", 0), p["mmr"])
                            p["wins"] = p.get("wins", 0) + 1
                            p["goals"] = p.get("goals", 0) + goals
                            p["streak"] = p.get("streak", 0) + 1
                            p["best_streak"] = max(p.get("best_streak", 0), p["streak"])
                            p["ranked_games_played"] = p.get("ranked_games_played", 0) + 1
                            if p["ranked_games_played"] >= PLACEMENT_GAMES:
                                p["placement_complete"] = True
                            p["xp"] = p.get("xp", 0) + 50 + (change * 2)
                            driftium_earned = DRIFTIUM_WIN_REWARD if driftium_eligible else 0
                            p["currency"] = p.get("currency", 0) + driftium_earned
                            while p["xp"] >= xp_for_level(p.get("level", 1)):
                                p["xp"] -= xp_for_level(p["level"])
                                p["level"] += 1
                                p["currency"] += 100
                            mmr_changes[pid] = {"old": old_mmr, "new": p["mmr"], "change": change, "goals": goals}

                    for pid in losers:
                        p = players.get(pid)
                        if p:
                            goals = player_goals.get(pid, 0)
                            old_mmr = p.get("mmr", 0)
                            p["mmr"] = max(0, old_mmr + MMR_LOSS)
                            p["losses"] = p.get("losses", 0) + 1
                            p["goals"] = p.get("goals", 0) + goals
                            p["streak"] = 0
                            p["ranked_games_played"] = p.get("ranked_games_played", 0) + 1
                            if p["ranked_games_played"] >= PLACEMENT_GAMES:
                                p["placement_complete"] = True
                            p["xp"] = p.get("xp", 0) + 20
                            p["currency"] = p.get("currency", 0) + 10
                            mmr_changes[pid] = {"old": old_mmr, "new": p["mmr"], "change": MMR_LOSS, "goals": goals}

                matches[match_id] = {
                    "match_id": match_id,
                    "team_a_score": team_a_score,
                    "team_b_score": team_b_score,
                    "team_a": team_a,
                    "team_b": team_b,
                    "players": team_a + team_b,
                    "ranked": ranked,
                    "arena_type": arena_type,
                    "region": region,
                    "mmr_changes": mmr_changes,
                    "timestamp": time.time(),
                }
            self._send(200, {"recorded": True, "mmr_changes": mmr_changes})

        # Admin actions
        elif path == "/admin/mute":
            admin = self._admin_auth()
            if not admin:
                self._send(401, {"error": "admin auth required"})
                return
            pid = body.get("player_id", "")
            reason = body.get("reason", "")
            duration = body.get("duration", "permanent")
            p = players.get(pid)
            if not p:
                self._send(404, {"error": "player not found"})
                return
            expires = None
            if duration != "permanent":
                dur_map = {"5m": 300, "15m": 900, "30m": 1800, "1h": 3600, "6h": 21600, "12h": 43200, "1d": 86400, "3d": 259200, "7d": 604800, "30d": 2592000}
                expires = time.time() + dur_map.get(duration, 3600)
            with lock:
                muted_players_data[pid] = {"reason": reason, "duration": duration, "expires": expires, "admin": admin, "timestamp": time.time()}
            log_audit("mute", admin, p["display_name"], f"Reason: {reason}, Duration: {duration}")
            self._send(200, {"success": True, "muted": p["display_name"], "duration": duration})

        elif path == "/admin/unmute":
            admin = self._admin_auth()
            if not admin:
                self._send(401, {"error": "admin auth required"})
                return
            pid = body.get("player_id", "")
            with lock:
                muted_players_data.pop(pid, None)
            name = players.get(pid, {}).get("display_name", pid)
            log_audit("unmute", admin, name)
            self._send(200, {"success": True})

        elif path == "/admin/kick":
            admin = self._admin_auth()
            if not admin:
                self._send(401, {"error": "admin auth required"})
                return
            pid = body.get("player_id", "")
            reason = body.get("reason", "Kicked by admin")
            duration = body.get("duration", "instant")
            p = players.get(pid)
            if not p:
                self._send(404, {"error": "player not found"})
                return
            with lock:
                sessions_to_remove = [t for t, p_id in sessions.items() if p_id == pid]
                for t in sessions_to_remove:
                    del sessions[t]
                match_queue[:] = [e for e in match_queue if e["player_id"] != pid]
                if duration != "instant":
                    dur_map = {"5m": 300, "15m": 900, "30m": 1800, "1h": 3600, "6h": 21600}
                    expires = time.time() + dur_map.get(duration, 300)
                    kicked_players[pid] = {"reason": reason, "duration": duration, "expires": expires, "admin": admin, "timestamp": time.time()}
            log_audit("kick", admin, p["display_name"], f"Reason: {reason}, Duration: {duration}")
            self._send(200, {"success": True, "kicked": p["display_name"], "duration": duration})

        elif path == "/admin/ban":
            admin = self._admin_auth()
            if not admin:
                self._send(401, {"error": "admin auth required"})
                return
            pid = body.get("player_id", "")
            reason = body.get("reason", "Violation of terms")
            duration = body.get("duration", "permanent")
            p = players.get(pid)
            if not p:
                self._send(404, {"error": "player not found"})
                return
            expires = None
            if duration != "permanent":
                dur_map = {"1h": 3600, "6h": 21600, "12h": 43200, "1d": 86400, "3d": 259200, "7d": 604800, "14d": 1209600, "30d": 2592000, "90d": 7776000}
                expires = time.time() + dur_map.get(duration, 86400)
            with lock:
                banned_players[pid] = {
                    "reason": reason,
                    "duration": duration,
                    "expires": expires,
                    "admin": admin,
                    "timestamp": time.time(),
                }
                sessions_to_remove = [t for t, p_id in sessions.items() if p_id == pid]
                for t in sessions_to_remove:
                    del sessions[t]
            log_audit("ban", admin, p["display_name"], f"Reason: {reason}, Duration: {duration}")
            self._send(200, {"success": True, "banned": p["display_name"], "duration": duration})

        elif path == "/admin/unban":
            admin = self._admin_auth()
            if not admin:
                self._send(401, {"error": "admin auth required"})
                return
            pid = body.get("player_id", "")
            with lock:
                banned_players.pop(pid, None)
            name = players.get(pid, {}).get("display_name", pid)
            log_audit("unban", admin, name)
            self._send(200, {"success": True})

        elif path == "/admin/reward":
            admin = self._admin_auth()
            if not admin:
                self._send(401, {"error": "admin auth required"})
                return
            pid = body.get("player_id", "")
            reward_type = body.get("type", "currency")
            amount = body.get("amount", 0)
            item_id = body.get("item_id", "")
            p = players.get(pid)
            if not p:
                self._send(404, {"error": "player not found"})
                return
            with lock:
                if reward_type == "currency":
                    p["currency"] = p.get("currency", 0) + int(amount)
                    log_audit("reward_currency", admin, p["display_name"], f"+{amount} currency")
                elif reward_type == "cosmetic":
                    if item_id and item_id not in p.get("owned_cosmetics", []):
                        p.setdefault("owned_cosmetics", []).append(item_id)
                        log_audit("reward_cosmetic", admin, p["display_name"], f"Granted {item_id}")
                elif reward_type == "all_cosmetics":
                    all_ids = [c["item_id"] for c in ALL_COSMETICS]
                    p["owned_cosmetics"] = all_ids
                    log_audit("reward_all_cosmetics", admin, p["display_name"], f"Granted all {len(all_ids)} cosmetics")
                elif reward_type == "xp":
                    p["xp"] = p.get("xp", 0) + int(amount)
                    while p["xp"] >= xp_for_level(p.get("level", 1)):
                        p["xp"] -= xp_for_level(p["level"])
                        p["level"] += 1
                    log_audit("reward_xp", admin, p["display_name"], f"+{amount} XP (now level {p['level']})")
                elif reward_type == "mmr":
                    old = p.get("mmr", 0)
                    p["mmr"] = max(0, old + int(amount))
                    p["peak_mmr"] = max(p.get("peak_mmr", 0), p["mmr"])
                    log_audit("reward_mmr", admin, p["display_name"], f"MMR {old} -> {p['mmr']}")
            self._send(200, {"success": True, "player": p["display_name"]})

        elif path == "/admin/reward/bulk":
            admin = self._admin_auth()
            if not admin:
                self._send(401, {"error": "admin auth required"})
                return
            player_ids = body.get("player_ids", [])
            reward_type = body.get("type", "currency")
            amount = body.get("amount", 0)
            item_id = body.get("item_id", "")
            count = 0
            with lock:
                for pid in player_ids:
                    p = players.get(pid)
                    if not p:
                        continue
                    if reward_type == "currency":
                        p["currency"] = p.get("currency", 0) + int(amount)
                    elif reward_type == "cosmetic" and item_id:
                        if item_id not in p.get("owned_cosmetics", []):
                            p.setdefault("owned_cosmetics", []).append(item_id)
                    count += 1
            log_audit("bulk_reward", admin, f"{count} players", f"{reward_type}: {amount or item_id}")
            self._send(200, {"success": True, "affected": count})

        elif path == "/admin/events":
            admin = self._admin_auth()
            if not admin:
                self._send(401, {"error": "admin auth required"})
                return
            event = {
                "id": str(uuid.uuid4())[:8],
                "name": body.get("name", "Event"),
                "description": body.get("description", ""),
                "start": body.get("start", time.strftime("%Y-%m-%d")),
                "end": body.get("end", ""),
                "rewards": body.get("rewards", []),
                "created_by": admin,
                "created_at": time.time(),
            }
            active_events.append(event)
            log_audit("event_created", admin, event["name"])
            self._send(201, {"event": event})

        elif path == "/admin/apikeys":
            admin = self._admin_auth()
            if not admin:
                self._send(401, {"error": "admin auth required"})
                return
            key_id = f"orion_{secrets.token_hex(16)}"
            api_keys[key_id] = {
                "name": body.get("name", "API Key"),
                "created": time.strftime("%Y-%m-%d %H:%M:%S"),
                "created_by": admin,
            }
            log_audit("apikey_created", admin, body.get("name", "API Key"))
            self._send(201, {"key": key_id, "name": body.get("name", "")})

        elif path == "/admin/news":
            admin = self._admin_auth()
            if not admin:
                self._send(401, {"error": "admin auth required"})
                return
            entry = {
                "id": str(uuid.uuid4())[:8],
                "title": body.get("title", ""),
                "body": body.get("body", ""),
                "date": time.strftime("%Y-%m-%d"),
            }
            news.insert(0, entry)
            log_audit("news_posted", admin, entry["title"])
            self._send(201, {"news_item": entry})

        elif path == "/admin/set_mmr":
            admin = self._admin_auth()
            if not admin:
                self._send(401, {"error": "admin auth required"})
                return
            pid = body.get("player_id", "")
            new_mmr = int(body.get("mmr", 0))
            p = players.get(pid)
            if not p:
                self._send(404, {"error": "player not found"})
                return
            old = p.get("mmr", 0)
            with lock:
                p["mmr"] = max(0, new_mmr)
                p["peak_mmr"] = max(p.get("peak_mmr", 0), p["mmr"])
            log_audit("set_mmr", admin, p["display_name"], f"MMR {old} -> {new_mmr}")
            self._send(200, {"success": True, "rank": get_rank_name(new_mmr)})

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
                p["loadout"] = body.get("loadout", {})
                self._send(200, {"success": True})
            else:
                self._send(404, {"error": "player not found"})

        elif path == "/player/region":
            pid = self._auth()
            if not pid:
                self._send(401, {"error": "unauthorized"})
                return
            region = body.get("region", REGION)
            if region not in REGIONS:
                self._send(400, {"error": f"invalid region, must be one of: {list(REGIONS.keys())}"})
                return
            p = players.get(pid)
            if p:
                p["region"] = region
                self._send(200, {"success": True, "region": region})
            else:
                self._send(404, {"error": "player not found"})
        else:
            self._send(404, {"error": "not found"})

    def do_DELETE(self):
        path = urlparse(self.path).path
        body = self._body()

        if path == "/matchmaking/queue":
            pid = self._auth()
            if not pid:
                self._send(401, {"error": "unauthorized"})
                return
            with lock:
                match_queue[:] = [e for e in match_queue if e["player_id"] != pid]
            self._send(200, {"removed": True})

        elif path == "/admin/apikeys":
            admin = self._admin_auth()
            if not admin:
                self._send(401, {"error": "admin auth required"})
                return
            key_id = body.get("key_id", "")
            if key_id in api_keys:
                del api_keys[key_id]
                log_audit("apikey_revoked", admin, key_id)
            self._send(200, {"success": True})

        elif path == "/admin/events":
            admin = self._admin_auth()
            if not admin:
                self._send(401, {"error": "admin auth required"})
                return
            event_id = body.get("event_id", "")
            active_events[:] = [e for e in active_events if e["id"] != event_id]
            log_audit("event_deleted", admin, event_id)
            self._send(200, {"success": True})
        else:
            self._send(404, {"error": "not found"})

    def _rank_distribution(self):
        dist = {t["name"]: 0 for t in RANK_TIERS}
        for p in players.values():
            r = get_rank_name(p.get("mmr", 0))
            dist[r] = dist.get(r, 0) + 1
        return dist

    def log_message(self, format, *args):
        print(f"[{time.strftime('%H:%M:%S')}] [{REGION}] {args[0]}")


def run_server():
    print(f"OrionRemake Server v2.0 starting on port {PORT}")
    print(f"Region: {REGION} ({REGIONS.get(REGION, {}).get('name', 'Unknown')})")
    print(f"Cosmetics loaded: {len(ALL_COSMETICS)}")
    print(f"Rank tiers: {', '.join(t['name'] for t in RANK_TIERS)}")
    print(f"Dashboard: http://localhost:{PORT}/")
    print(f"Admin secret: {ADMIN_SECRET}")
    print()
    print("To run EU server:  ORION_REGION=EU ORION_PORT=8081 python3 server.py")
    print("To run NA server:  ORION_REGION=NA ORION_PORT=8080 python3 server.py")
    print()
    httpd = HTTPServer(("0.0.0.0", PORT), Handler)
    httpd.serve_forever()


if __name__ == "__main__":
    run_server()
