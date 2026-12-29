"""
OrionRemake Arena Builder - OD Exact Copy + NEW ARENAS
Run in UE5: Tools > Execute Python Script > select this file
Compatible with UE 5.9 Python API

ACTUAL OD ASSET REFERENCES throughout.
4 sections: OG Arena (ARES comp), NEW ARENAS (Anvil + community),
            STORMS FARM (secret), 2v2 MINI ARENA (behind spawn)
"""

import unreal
import math

editor = unreal.EditorLevelLibrary
asset_lib = unreal.EditorAssetLibrary

# ============================================================
# OD ASSET PATHS (from OD PAK extraction - OD_AllAssets.txt)
# These reference the actual OD meshes/BPs by name.
# If not found in project, spawns placeholder with correct name/tag.
# ============================================================

OD_ASSETS = {
    # Arena Structure
    "ArenaFull":        "/Game/Driftball/Meshes/SM_ArenaFull_4m_01a",
    "Arena4v4":         "/Game/Driftball/Meshes/SM_TKB_Arena4v4",
    "ArenaBridges":     "/Game/Driftball/Meshes/SM_TKB_Arena4v4_BridgesA",
    "ArenaFramework":   "/Game/Driftball/Meshes/SM_TKB_Arena4v4_FrameworkA",
    "ArenaGoalLine":    "/Game/Driftball/Meshes/SM_TKB_Arena4v4_GoalLineA",
    # Hex Tiles
    "Hex1m":            "/Game/Environment/Meshes/SM_Hex_1m",
    "Hex1m_01a":        "/Game/Environment/Meshes/SM_Hex_1m_01a",
    # Force Fields
    "ForceFieldC":      "/Game/Driftball/Meshes/SM_ArenaForceFieldC",
    "ForceFieldD":      "/Game/Driftball/Meshes/SM_ArenaForceFieldD",
    "ForceFieldE":      "/Game/Driftball/Meshes/SM_ArenaForceFieldE",
    "ForceFieldF2":     "/Game/Driftball/Meshes/SM_ArenaForceFieldF2",
    # Goals
    "GoalA":            "/Game/Driftball/Meshes/GoalA",
    "GoalC":            "/Game/Driftball/Meshes/GoalC",
    "GoalD":            "/Game/Driftball/Meshes/GoalD",
    "GoalStatic":       "/Game/Driftball/Meshes/GoalStaticMesh",
    "GoalFrame":        "/Game/Driftball/Meshes/SM_GoalFrame_A",
    "GoalNet":          "/Game/Driftball/Meshes/SM_GoalNet_A",
    # Boost Pads
    "BoostLarge":       "/Game/Driftball/Meshes/SM_TKB_ArenaBoostLargeA",
    "BoostSmall":       "/Game/Driftball/Meshes/SM_TKB_ArenaBoostSmallA",
    "BoostPadBase":     "/Game/Driftball/Meshes/SM_BoostPad_Base",
    "BoostPadRing":     "/Game/Driftball/Meshes/SM_BoostPad_Ring",
    # Shields
    "ShieldA":          "/Game/Driftball/Meshes/SM_TKB_ArenaShieldA",
    "ShieldB":          "/Game/Driftball/Meshes/SM_TKB_ArenaShieldB",
    "ShieldC3":         "/Game/Driftball/Meshes/SM_TKB_ArenaShieldC3",
    # Scoreboard
    "ScoreboardFrame":  "/Game/Driftball/Meshes/SM_Scoreboard_Frame",
    # Station
    "StationFloor":     "/Game/Station/Meshes/SM_Station_Floor",
    "StationWall":      "/Game/Station/Meshes/SM_Station_Wall_A",
    "StationCeiling":   "/Game/Station/Meshes/SM_Station_Ceiling",
    # Player / Ball
    "RobotD":           "/Game/Characters/Meshes/SK_A2RobotD",
    "Driftball":        "/Game/Driftball/Meshes/SM_BallTackleBallA01",
    "Handball":         "/Game/Driftball/Meshes/SM_HandBallA_v02",
    "Heartball":        "/Game/Driftball/Meshes/SM_A2HeartBallA01",
    # Skybox
    "SkySphere":        "/Game/Environment/Meshes/SM_SkySphere_225",
    # Fallback
    "Cube":             "/Engine/BasicShapes/Cube",
    "Cylinder":         "/Engine/BasicShapes/Cylinder",
    "Sphere":           "/Engine/BasicShapes/Sphere",
}

OD_BLUEPRINTS = {
    # Goals
    "BP_Goal":                  "/Game/Driftball/Blueprints/BP_Goal",
    "BP_GoalHome":              "/Game/Driftball/Blueprints/BP_GoalHome",
    # Force Fields
    "BP_ForceFieldA":           "/Game/Driftball/Blueprints/BP_ForceFieldA",
    "BP_ForceFieldB":           "/Game/Driftball/Blueprints/BP_ForceFieldB",
    "BP_ForceFieldC":           "/Game/Driftball/Blueprints/BP_ForceFieldC",
    "BP_ForceFieldD":           "/Game/Driftball/Blueprints/BP_ForceFieldD",
    "BP_ForceFieldE":           "/Game/Driftball/Blueprints/BP_ForceFieldE",
    "BP_ForceFieldF":           "/Game/Driftball/Blueprints/BP_ForceFieldF",
    # Arena Walls
    "BP_ArenaWall":             "/Game/Driftball/Blueprints/BP_ArenaWall",
    "BP_HalfArenaWall":         "/Game/Driftball/Blueprints/BP_HalfArenaWall",
    # Ball / Disc
    "BP_ZDriftBall":            "/Game/Driftball/Blueprints/BP_ZDriftBall",
    "BP_ZDriftBallRenderer":    "/Game/Driftball/Blueprints/BP_ZDriftBallRenderer",
    "BP_ZDriftBallSpawner":     "/Game/Driftball/Blueprints/BP_ZDriftBallSpawner",
    "BP_DiscEntity":            "/Game/Driftball/Blueprints/BP_DiscEntity",
    "BP_DiscSyncHelper":        "/Game/Driftball/Blueprints/BP_DiscSyncHelper",
    "BP_BallSpawner":           "/Game/Driftball/Blueprints/BP_BallSpawner",
    # Boost Pads
    "BP_BoostPad":              "/Game/Driftball/Blueprints/BP_BoostPad_Omnidirectional",
    "BP_BoostPad_0G":           "/Game/Driftball/Blueprints/BP_BoostPad_Omnidirectional_0G",
    # Scoreboard
    "BP_ScoreboardA":           "/Game/Driftball/Blueprints/BP_ScoreboardA",
    "BP_ScoreboardSideboard":   "/Game/Driftball/Blueprints/BP_ScoreboardA_Sideboard",
    # Kiosks
    "BP_ArenaSettingsKiosk":    "/Game/Station/Blueprints/BP_ArenaSettingsKiosk",
    "BP_DriftballControlPanel": "/Game/Driftball/Blueprints/BP_DriftballControlPanel",
    "BP_ArenaModerationPanel":  "/Game/Station/Blueprints/BP_ArenaModerationPanel",
    "BP_DriftballMatchmaker":   "/Game/Driftball/Blueprints/BP_DriftballMatchmaker_Kiosk",
    "BP_StationBrowserKiosk":   "/Game/Station/Blueprints/BP_Station_Browser_Kiosk",
    "BP_TeamColorZone":         "/Game/Driftball/Blueprints/BP_A2TeamColorZoneActor",
    # Skybox
    "BP_Skybox":                "/Game/Environment/Blueprints/BP_Skybox",
    # Lighting
    "BP_LF_Hex08":              "/Game/Environment/Blueprints/BP_LF_TKB_Hex_08m_01",
    "BP_LF_Hex12":              "/Game/Environment/Blueprints/BP_LF_TKB_Hex_12m_01",
    "BP_LF_HexBlue":            "/Game/Environment/Blueprints/BP_LF_TKB_Hex_HF_Blue",
    "BP_LF_HexOrange":          "/Game/Environment/Blueprints/BP_LF_TKB_Hex_HF_Orange",
    "BP_LF_HexCool":            "/Game/Environment/Blueprints/BP_LF_TKB_Hex_HF_Cool",
    "BP_LF_CeilingLight":       "/Game/Environment/Blueprints/BP_LF_TKB_CeilingLight_01a",
    "BP_LF_DetailPillar01":     "/Game/Environment/Blueprints/BP_LF_TKB_DetailPillar_01a",
    "BP_LF_DetailPillar02":     "/Game/Environment/Blueprints/BP_LF_TKB_DetailPillar_02a",
    "BP_LF_LightPost":          "/Game/Environment/Blueprints/BP_LF_TKB_Light_Post_01_Warm",
    "BP_LF_Tube":               "/Game/Environment/Blueprints/BP_LF_TKB_Tube_01",
}

# OD Arena Dimensions (UE units, 1 unit = 1cm)
ARENA_LENGTH = 5000.0    # 50m end to end
ARENA_WIDTH = 3000.0     # 30m side to side
WALL_HEIGHT = 400.0
GOAL_WIDTH = 350.0
GOAL_HEIGHT = 400.0
CANOPY_HEIGHT = 800.0
ANVIL_HEIGHT = 1200.0

# OG Nebula Skybox colors (from Mitchel Clayton's OD launch art)
NEBULA_PINK = (0.831, 0.149, 0.494)
NEBULA_CRIMSON = (0.545, 0.102, 0.322)
NEBULA_PURPLE = (0.329, 0.102, 0.306)
NEBULA_ORANGE = (0.898, 0.659, 0.153)
PLANET_ATMO = (0.0, 0.898, 0.784)
DEEP_SPACE = (0.051, 0.012, 0.102)

# Arena zone positions from Makotoo's map (normalized to UE coords)
HALF_L = ARENA_LENGTH / 2.0
HALF_W = ARENA_WIDTH / 2.0


def try_load_od_asset(asset_key):
    """Try to load actual OD asset, fall back to cube placeholder."""
    if asset_key in OD_ASSETS:
        path = OD_ASSETS[asset_key]
        asset = asset_lib.load_asset(path)
        if asset:
            return path
    if asset_key in OD_BLUEPRINTS:
        path = OD_BLUEPRINTS[asset_key]
        asset = asset_lib.load_asset(path)
        if asset:
            return path
    return OD_ASSETS["Cube"]


def spawn_mesh(name, location, scale, mesh_key="Cube", tag="", rotation=None):
    """Spawn a static mesh actor with OD asset reference."""
    try:
        actor = editor.spawn_actor_from_class(unreal.StaticMeshActor, location)
        if not actor:
            unreal.log_warning(f"Failed to spawn: {name}")
            return None
        actor.set_actor_label(name)
        mesh_path = try_load_od_asset(mesh_key)
        mesh_comp = actor.static_mesh_component
        mesh_asset = asset_lib.load_asset(mesh_path)
        if mesh_asset:
            mesh_comp.set_static_mesh(mesh_asset)
        actor.set_actor_scale3d(scale)
        if tag:
            actor.tags.append(tag)
        if rotation:
            actor.set_actor_rotation(rotation, False)
        return actor
    except Exception as e:
        unreal.log_warning(f"Error spawning {name}: {e}")
        return None


def spawn_bp(name, bp_key, location, scale=None, rotation=None, tag=""):
    """Try to spawn a Blueprint actor. Falls back to placeholder cube."""
    bp_path = OD_BLUEPRINTS.get(bp_key, "")
    try:
        bp_class = unreal.EditorAssetLibrary.load_blueprint_class(bp_path)
        if bp_class:
            actor = editor.spawn_actor_from_class(bp_class, location)
            if actor:
                actor.set_actor_label(name)
                if scale:
                    actor.set_actor_scale3d(scale)
                if rotation:
                    actor.set_actor_rotation(rotation, False)
                if tag:
                    actor.tags.append(tag)
                return actor
    except:
        pass
    unreal.log_warning(f"BP not found: {bp_key} - placing placeholder for {name}")
    return spawn_mesh(name, location,
        scale if scale else unreal.Vector(1, 1, 1),
        "Cube", tag or bp_key, rotation)


def spawn_light(name, location, intensity=10000.0, radius=1000.0, color=None):
    """Spawn a point light."""
    try:
        light = editor.spawn_actor_from_class(unreal.PointLight, location)
        if light:
            light.set_actor_label(name)
            pl = light.get_component_by_class(unreal.PointLightComponent)
            if pl:
                pl.set_intensity(intensity)
                pl.set_attenuation_radius(radius)
                if color:
                    pl.set_light_color(unreal.LinearColor(color[0], color[1], color[2], 1.0))
            return light
    except Exception as e:
        unreal.log_warning(f"Error spawning light {name}: {e}")
    return None


def spawn_spot(name, location, rotation, intensity=15000.0, radius=2000.0, color=None):
    """Spawn a spot light."""
    try:
        light = editor.spawn_actor_from_class(unreal.SpotLight, location)
        if light:
            light.set_actor_label(name)
            light.set_actor_rotation(rotation, False)
            sl = light.get_component_by_class(unreal.SpotLightComponent)
            if sl:
                sl.set_intensity(intensity)
                sl.set_attenuation_radius(radius)
                if color:
                    sl.set_light_color(unreal.LinearColor(color[0], color[1], color[2], 1.0))
            return light
    except Exception as e:
        unreal.log_warning(f"Error spawning spotlight {name}: {e}")
    return None


# ================================================================
#  SECTION 1: OG ARENA (ARES Competitive - Exact OD Copy)
#  Makotoo's zone layout: Trophy, Nests, Claws, Bridges, etc.
# ================================================================

def build_og_arena():
    unreal.log("")
    unreal.log("=" * 60)
    unreal.log("  SECTION 1: OG ARENA (ARES Competitive)")
    unreal.log("  OD Exact Copy - Makotoo Zone Layout")
    unreal.log("=" * 60)

    # --- 1A: Arena Shell (SM_ArenaFull_4m_01a + SM_TKB_Arena4v4) ---
    spawn_mesh("OD_ArenaFull",
        unreal.Vector(0, 0, 0),
        unreal.Vector(1, 1, 1),
        "ArenaFull", "ArenaShell")

    spawn_mesh("OD_Arena4v4",
        unreal.Vector(0, 0, 0),
        unreal.Vector(1, 1, 1),
        "Arena4v4", "ArenaShell")

    spawn_mesh("OD_ArenaBridges",
        unreal.Vector(0, 0, 0),
        unreal.Vector(1, 1, 1),
        "ArenaBridges", "ArenaShell")

    spawn_mesh("OD_ArenaFramework",
        unreal.Vector(0, 0, 0),
        unreal.Vector(1, 1, 1),
        "ArenaFramework", "ArenaShell")

    spawn_mesh("OD_ArenaGoalLine",
        unreal.Vector(0, 0, 0),
        unreal.Vector(1, 1, 1),
        "ArenaGoalLine", "ArenaShell")

    unreal.log("  1A: Arena shell meshes placed (5 pieces)")

    # --- 1B: Arena Floor with Hex Tiles ---
    hex_size = 100.0
    hex_h = hex_size * math.sqrt(3)
    floor_count = 0
    for row in range(-15, 16):
        for col in range(-25, 26):
            x = col * hex_size * 1.5
            y = row * hex_h + (hex_h / 2.0 if col % 2 else 0)
            if abs(x) <= HALF_L and abs(y) <= HALF_W:
                tile_key = "Hex1m_01a" if (row + col) % 3 == 0 else "Hex1m"
                spawn_mesh(f"HexTile_{floor_count}",
                    unreal.Vector(x, y, -5),
                    unreal.Vector(1, 1, 0.1),
                    tile_key, "Floor")
                floor_count += 1
    unreal.log(f"  1B: Hex tile floor placed ({floor_count} tiles)")

    # --- 1C: Arena Zones (Makotoo's Map Layout) ---
    # Trophy - dead center elevated platform
    spawn_mesh("Zone_Trophy",
        unreal.Vector(0, 0, 50),
        unreal.Vector(3.5, 3.5, 0.5),
        "Hex1m_01a", "Zone_Trophy")

    # Mound - surrounding trophy
    for angle in range(0, 360, 60):
        rad = math.radians(angle)
        x = 200 * math.cos(rad)
        y = 200 * math.sin(rad)
        spawn_mesh(f"Zone_Mound_{angle}",
            unreal.Vector(x, y, 30),
            unreal.Vector(2.0, 2.0, 0.3),
            "Hex1m", "Zone_Mound")

    # Nests (L/R of center, team territories)
    for side, x_off in [("Left", -1200), ("Right", 1200)]:
        spawn_mesh(f"Zone_Nest_{side}",
            unreal.Vector(x_off, 0, 20),
            unreal.Vector(6, 5, 0.3),
            "Hex1m_01a", "Zone_Nest")
        # Lt Nest and Rt Nest (sub-zones within each nest)
        spawn_mesh(f"Zone_LtNest_{side}",
            unreal.Vector(x_off - 300, -400, 15),
            unreal.Vector(2.5, 2.5, 0.2),
            "Hex1m", "Zone_Nest")
        spawn_mesh(f"Zone_RtNest_{side}",
            unreal.Vector(x_off + 300, -400, 15),
            unreal.Vector(2.5, 2.5, 0.2),
            "Hex1m", "Zone_Nest")
        spawn_mesh(f"Zone_AtNest_{side}",
            unreal.Vector(x_off, 400, 15),
            unreal.Vector(2.5, 2.5, 0.2),
            "Hex1m", "Zone_Nest")

    # Pits (around nests, lower areas)
    for side, x_off in [("Left", -1200), ("Right", 1200)]:
        for pit_i, (px, py) in enumerate([(-400, 200), (400, 200), (0, -300)]):
            spawn_mesh(f"Zone_Pit_{side}_{pit_i}",
                unreal.Vector(x_off + px, py, -10),
                unreal.Vector(2, 2, 0.15),
                "Hex1m", "Zone_Pit")

    # Fins (N/S channels connecting center)
    for label, y_off in [("North", HALF_W * 0.5), ("South", -HALF_W * 0.5)]:
        spawn_mesh(f"Zone_Fin_{label}",
            unreal.Vector(0, y_off, 10),
            unreal.Vector(3, 1.5, 0.15),
            "Hex1m_01a", "Zone_Fin")

    # Ramps (4x around center connecting zones)
    for i, (rx, ry, rz_rot) in enumerate([
        (600, 500, 30), (-600, 500, -30),
        (600, -500, -30), (-600, -500, 30)
    ]):
        spawn_mesh(f"Zone_Ramp_{i}",
            unreal.Vector(rx, ry, 25),
            unreal.Vector(3, 1.5, 0.3),
            "Hex1m", "Zone_Ramp",
            unreal.Rotator(rz_rot, 0, 0))

    # Mounts (elevated positions around nests)
    for i, (mx, my) in enumerate([
        (-600, 0), (600, 0),
        (0, 800), (0, -800)
    ]):
        spawn_mesh(f"Zone_Mount_{i}",
            unreal.Vector(mx, my, 60),
            unreal.Vector(2, 2, 0.6),
            "Hex1m_01a", "Zone_Mount")

    # Claws (4 corners)
    for label, (cx, cy) in [
        ("TL", (-HALF_L + 400, HALF_W - 400)),
        ("TR", (HALF_L - 400, HALF_W - 400)),
        ("BL", (-HALF_L + 400, -HALF_W + 400)),
        ("BR", (HALF_L - 400, -HALF_W + 400)),
    ]:
        spawn_mesh(f"Zone_Claw_{label}",
            unreal.Vector(cx, cy, 30),
            unreal.Vector(4, 4, 0.4),
            "Hex1m", "Zone_Claw")
        # Upper Claw (elevated part)
        spawn_mesh(f"Zone_UpperClaw_{label}",
            unreal.Vector(cx, cy, 150),
            unreal.Vector(2.5, 2.5, 0.3),
            "Hex1m_01a", "Zone_UpperClaw")

    # Bridges (4 corner connectors between claws and center)
    for label, (bx, by), angle in [
        ("TL", (-HALF_L * 0.5, HALF_W * 0.6), 30),
        ("TR", (HALF_L * 0.5, HALF_W * 0.6), -30),
        ("BL", (-HALF_L * 0.5, -HALF_W * 0.6), -30),
        ("BR", (HALF_L * 0.5, -HALF_W * 0.6), 30),
    ]:
        spawn_mesh(f"Zone_Bridge_{label}",
            unreal.Vector(bx, by, 80),
            unreal.Vector(5, 1.5, 0.2),
            "Hex1m", "Zone_Bridge",
            unreal.Rotator(0, angle, 0))

    # Islands (4 floating platforms near bridges)
    for label, (ix, iy) in [
        ("TL", (-HALF_L * 0.4, HALF_W * 0.45)),
        ("TR", (HALF_L * 0.4, HALF_W * 0.45)),
        ("BL", (-HALF_L * 0.4, -HALF_W * 0.45)),
        ("BR", (HALF_L * 0.4, -HALF_W * 0.45)),
    ]:
        spawn_mesh(f"Zone_Island_{label}",
            unreal.Vector(ix, iy, 40),
            unreal.Vector(3, 3, 0.25),
            "Hex1m_01a", "Zone_Island")

    # High Sidewalks (top/bottom edges)
    for label, y_off in [("Top", HALF_W - 100), ("Bottom", -HALF_W + 100)]:
        spawn_mesh(f"Zone_HighSidewalk_{label}",
            unreal.Vector(0, y_off, 100),
            unreal.Vector(ARENA_LENGTH / 100 - 5, 2, 0.3),
            "Hex1m", "Zone_Sidewalk")

    # Low Sidewalk (inner elevated path)
    for label, y_off in [("Top", HALF_W * 0.3), ("Bottom", -HALF_W * 0.3)]:
        spawn_mesh(f"Zone_LowSidewalk_{label}",
            unreal.Vector(0, y_off, 50),
            unreal.Vector(ARENA_LENGTH / 100 - 10, 1.5, 0.2),
            "Hex1m_01a", "Zone_LowSidewalk")

    # Logo positions (team branding spots)
    for label, (lx, ly) in [
        ("Center", (0, HALF_W - 200)),
        ("Left", (-HALF_L + 500, 0)),
        ("Right", (HALF_L - 500, 0)),
    ]:
        spawn_mesh(f"Zone_Logo_{label}",
            unreal.Vector(lx, ly, 5),
            unreal.Vector(2, 2, 0.05),
            "Hex1m_01a", "Zone_Logo")

    unreal.log("  1C: Arena zones placed (Makotoo layout)")

    # --- 1D: Arena Walls + Force Fields ---
    # Side walls using BP_ArenaWall
    for label, y_pos in [("Right", HALF_W), ("Left", -HALF_W)]:
        spawn_bp(f"ArenaWall_{label}", "BP_ArenaWall",
            unreal.Vector(0, y_pos, WALL_HEIGHT / 2),
            unreal.Vector(ARENA_LENGTH / 100, 0.3, WALL_HEIGHT / 100),
            tag="Wall")

    # Back walls (half walls near goals)
    for label, x_pos in [("A", HALF_L), ("B", -HALF_L)]:
        spawn_bp(f"HalfArenaWall_{label}", "BP_HalfArenaWall",
            unreal.Vector(x_pos, 0, WALL_HEIGHT / 2),
            unreal.Vector(0.3, ARENA_WIDTH / 100, WALL_HEIGHT / 100),
            tag="Wall")

    # Force fields around arena perimeter
    ff_positions = [
        ("ForceFieldC_Top", "BP_ForceFieldC", (0, HALF_W, WALL_HEIGHT)),
        ("ForceFieldC_Bot", "BP_ForceFieldC", (0, -HALF_W, WALL_HEIGHT)),
        ("ForceFieldD_Left", "BP_ForceFieldD", (-HALF_L, 0, WALL_HEIGHT)),
        ("ForceFieldD_Right", "BP_ForceFieldD", (HALF_L, 0, WALL_HEIGHT)),
        ("ForceFieldE_TL", "BP_ForceFieldE", (-HALF_L, HALF_W, WALL_HEIGHT)),
        ("ForceFieldE_TR", "BP_ForceFieldE", (HALF_L, HALF_W, WALL_HEIGHT)),
        ("ForceFieldF_BL", "BP_ForceFieldF", (-HALF_L, -HALF_W, WALL_HEIGHT)),
        ("ForceFieldF_BR", "BP_ForceFieldF", (HALF_L, -HALF_W, WALL_HEIGHT)),
    ]
    for name, bp, (x, y, z) in ff_positions:
        spawn_bp(name, bp, unreal.Vector(x, y, z), tag="ForceField")

    # Force field mesh overlays
    for label, mesh_key, (x, y, z) in [
        ("FF_SideTop", "ForceFieldC", (0, HALF_W, WALL_HEIGHT + 50)),
        ("FF_SideBot", "ForceFieldC", (0, -HALF_W, WALL_HEIGHT + 50)),
        ("FF_EndA", "ForceFieldD", (HALF_L, 0, WALL_HEIGHT + 50)),
        ("FF_EndB", "ForceFieldD", (-HALF_L, 0, WALL_HEIGHT + 50)),
    ]:
        spawn_mesh(label,
            unreal.Vector(x, y, z),
            unreal.Vector(1, 1, 1),
            mesh_key, "ForceField")

    unreal.log("  1D: Walls + force fields placed")

    # --- 1E: Goals (BP_Goal + BP_GoalHome) ---
    for side, x_pos, rot in [
        ("Home", -HALF_L + 50, unreal.Rotator(0, 0, 0)),
        ("Away", HALF_L - 50, unreal.Rotator(0, 180, 0)),
    ]:
        spawn_bp(f"Goal_{side}", "BP_Goal",
            unreal.Vector(x_pos, 0, 200),
            unreal.Vector(1, 1, 1),
            rot, f"Goal{side}")

        spawn_bp(f"GoalHome_{side}", "BP_GoalHome",
            unreal.Vector(x_pos, 0, 200),
            tag=f"Goal{side}")

        # Goal static mesh (visual frame)
        spawn_mesh(f"GoalMesh_{side}",
            unreal.Vector(x_pos, 0, 200),
            unreal.Vector(1, 1, 1),
            "GoalStatic", f"Goal{side}", rot)

        # Goal line marking
        spawn_mesh(f"GoalLine_{side}",
            unreal.Vector(x_pos, 0, 2),
            unreal.Vector(1, 1, 1),
            "ArenaGoalLine", f"Goal{side}")

        # Goal glow lights
        goal_color = PLANET_ATMO if side == "Home" else NEBULA_PINK
        spawn_light(f"GoalLight_{side}",
            unreal.Vector(x_pos, 0, 300),
            25000.0, 800.0, goal_color)
        spawn_light(f"GoalLight_{side}_Floor",
            unreal.Vector(x_pos, 0, 50),
            15000.0, 600.0, goal_color)

    unreal.log("  1E: Goals placed (Home + Away with glow)")

    # --- 1F: Boost Pads ---
    boost_positions = [
        # Center boosts (small)
        ("Boost_Center_L", "BoostSmall", (0, -600)),
        ("Boost_Center_R", "BoostSmall", (0, 600)),
        # Mid boosts (large)
        ("Boost_MidA_L", "BoostLarge", (1200, -800)),
        ("Boost_MidA_R", "BoostLarge", (1200, 800)),
        ("Boost_MidB_L", "BoostLarge", (-1200, -800)),
        ("Boost_MidB_R", "BoostLarge", (-1200, 800)),
        # Corner boosts (small)
        ("Boost_CornerTL", "BoostSmall", (-HALF_L + 500, HALF_W - 500)),
        ("Boost_CornerTR", "BoostSmall", (HALF_L - 500, HALF_W - 500)),
        ("Boost_CornerBL", "BoostSmall", (-HALF_L + 500, -HALF_W + 500)),
        ("Boost_CornerBR", "BoostSmall", (HALF_L - 500, -HALF_W + 500)),
        # Goal area boosts (small)
        ("Boost_GoalA_L", "BoostSmall", (HALF_L - 300, -400)),
        ("Boost_GoalA_R", "BoostSmall", (HALF_L - 300, 400)),
        ("Boost_GoalB_L", "BoostSmall", (-HALF_L + 300, -400)),
        ("Boost_GoalB_R", "BoostSmall", (-HALF_L + 300, 400)),
    ]
    for name, mesh_key, (bx, by) in boost_positions:
        spawn_mesh(name,
            unreal.Vector(bx, by, 5),
            unreal.Vector(1, 1, 1),
            mesh_key, "BoostPad")

    unreal.log("  1F: Boost pads placed (14 total)")

    # --- 1G: Shields ---
    shield_positions = [
        ("Shield_MidA", "ShieldA", (800, 0, 100)),
        ("Shield_MidB", "ShieldA", (-800, 0, 100)),
        ("Shield_NestL_A", "ShieldB", (-1200, -600, 80)),
        ("Shield_NestL_B", "ShieldB", (-1200, 600, 80)),
        ("Shield_NestR_A", "ShieldB", (1200, -600, 80)),
        ("Shield_NestR_B", "ShieldB", (1200, 600, 80)),
        ("Shield_Center", "ShieldC3", (0, 0, 150)),
    ]
    for name, mesh_key, (sx, sy, sz) in shield_positions:
        spawn_mesh(name,
            unreal.Vector(sx, sy, sz),
            unreal.Vector(1, 1, 1),
            mesh_key, "Shield")

    unreal.log("  1G: Arena shields placed (7)")

    # --- 1H: Hex Canopy Ceiling ---
    canopy_count = 0
    for row in range(-8, 9):
        for col in range(-13, 14):
            x = col * 200
            y = row * 200 * math.sqrt(3) / 2.0 + (100 if col % 2 else 0)
            if abs(x) <= HALF_L - 200 and abs(y) <= HALF_W - 200:
                spawn_mesh(f"Canopy_Hex_{canopy_count}",
                    unreal.Vector(x, y, CANOPY_HEIGHT),
                    unreal.Vector(2, 2, 0.05),
                    "Hex1m", "Canopy")
                canopy_count += 1

    # Canopy support frame
    for i in range(8):
        angle = (2 * math.pi * i) / 8
        x = (HALF_L - 300) * math.cos(angle)
        y = (HALF_W - 300) * math.sin(angle)
        spawn_mesh(f"Canopy_Pillar_{i}",
            unreal.Vector(x, y, CANOPY_HEIGHT / 2),
            unreal.Vector(0.3, 0.3, CANOPY_HEIGHT / 100),
            "Cylinder", "CanopyPillar")

    unreal.log(f"  1H: Hex canopy ceiling placed ({canopy_count} tiles + 8 pillars)")

    # --- 1I: Lighting (OD Exact BPs) ---
    # Hex lights on canopy
    hex_light_count = 0
    for x_off in range(-2000, 2001, 800):
        for y_off in range(-1200, 1201, 800):
            bp_key = "BP_LF_Hex08" if (x_off + y_off) % 1600 == 0 else "BP_LF_Hex12"
            spawn_bp(f"HexLight_{hex_light_count}", bp_key,
                unreal.Vector(x_off, y_off, CANOPY_HEIGHT - 50),
                tag="HexLight")
            hex_light_count += 1

    # Team color hex lights
    for side, x_range, bp_key in [
        ("Blue", range(-2000, 0, 600), "BP_LF_HexBlue"),
        ("Orange", range(0, 2001, 600), "BP_LF_HexOrange"),
    ]:
        for x_off in x_range:
            spawn_bp(f"HexColor_{side}_{x_off}", bp_key,
                unreal.Vector(x_off, 0, CANOPY_HEIGHT - 30),
                tag="TeamLight")

    # Cool ambient hex lights along edges
    for y_off in [-HALF_W + 200, HALF_W - 200]:
        for x_off in range(int(-HALF_L + 400), int(HALF_L - 400), 500):
            spawn_bp(f"HexCool_{x_off}_{int(y_off)}", "BP_LF_HexCool",
                unreal.Vector(x_off, y_off, CANOPY_HEIGHT - 20),
                tag="AmbientLight")

    # Ceiling lights
    for x_off in range(-2000, 2001, 1000):
        spawn_bp(f"CeilingLight_{x_off}", "BP_LF_CeilingLight",
            unreal.Vector(x_off, 0, CANOPY_HEIGHT - 10),
            tag="CeilingLight")

    # Detail pillars along walls
    pillar_count = 0
    for x_off in range(int(-HALF_L + 300), int(HALF_L - 300), 600):
        for y_off in [HALF_W - 20, -HALF_W + 20]:
            bp_key = "BP_LF_DetailPillar01" if pillar_count % 2 == 0 else "BP_LF_DetailPillar02"
            spawn_bp(f"DetailPillar_{pillar_count}", bp_key,
                unreal.Vector(x_off, y_off, WALL_HEIGHT / 2),
                tag="DetailPillar")
            pillar_count += 1

    # Light posts (warm, around arena exterior)
    for x_off in range(int(-HALF_L), int(HALF_L) + 1, 500):
        for y_off in [HALF_W + 100, -HALF_W - 100]:
            spawn_bp(f"LightPost_{x_off}_{int(y_off)}", "BP_LF_LightPost",
                unreal.Vector(x_off, y_off, 0),
                tag="LightPost")

    # Tube lights (accent lines on walls)
    for y_off in [HALF_W - 10, -HALF_W + 10]:
        spawn_bp(f"TubeLight_{int(y_off)}", "BP_LF_Tube",
            unreal.Vector(0, y_off, WALL_HEIGHT * 0.7),
            unreal.Vector(ARENA_LENGTH / 100, 1, 1),
            tag="TubeLight")

    # Manual fill lights for OG nebula ambiance
    nebula_fills = [
        ("NebFill_Pink", (2000, 0, 600), 8000.0, 3000.0, NEBULA_PINK),
        ("NebFill_Crimson", (-2000, 0, 600), 6000.0, 3000.0, NEBULA_CRIMSON),
        ("NebFill_Purple", (0, 1500, 500), 5000.0, 2500.0, NEBULA_PURPLE),
        ("NebFill_Orange", (0, -1500, 500), 7000.0, 2500.0, NEBULA_ORANGE),
        ("NebFill_Center", (0, 0, 400), 4000.0, 2000.0, PLANET_ATMO),
    ]
    for name, (fx, fy, fz), intensity, radius, color in nebula_fills:
        spawn_light(name, unreal.Vector(fx, fy, fz), intensity, radius, color)

    # Center spotlight (cyan, OD signature)
    spawn_spot("CenterSpot", unreal.Vector(0, 0, CANOPY_HEIGHT),
        unreal.Rotator(-90, 0, 0), 25000.0, 2000.0, PLANET_ATMO)

    # Goal spotlights
    spawn_spot("GoalSpot_Home", unreal.Vector(-HALF_L + 100, 0, CANOPY_HEIGHT),
        unreal.Rotator(-75, 0, 0), 20000.0, 1500.0, PLANET_ATMO)
    spawn_spot("GoalSpot_Away", unreal.Vector(HALF_L - 100, 0, CANOPY_HEIGHT),
        unreal.Rotator(-75, 180, 0), 20000.0, 1500.0, NEBULA_PINK)

    unreal.log(f"  1I: Lighting placed ({hex_light_count} hex lights, pillars, posts, nebula fills)")

    # --- 1J: Skybox (OG Nebula - BP_Skybox) ---
    spawn_bp("OD_Skybox", "BP_Skybox",
        unreal.Vector(0, 0, 0),
        tag="Skybox")

    # Sky sphere mesh (backup if BP not found)
    spawn_mesh("SkySphere_Nebula",
        unreal.Vector(0, 0, 0),
        unreal.Vector(225, 225, 225),
        "SkySphere", "Skybox")

    # Atmospheric fog for nebula depth
    try:
        fog = editor.spawn_actor_from_class(unreal.ExponentialHeightFog,
            unreal.Vector(0, 0, 100))
        if fog:
            fog.set_actor_label("Nebula_AtmoFog")
            fog_comp = fog.get_component_by_class(unreal.ExponentialHeightFogComponent)
            if fog_comp:
                fog_comp.set_fog_density(0.002)
                fog_comp.set_fog_max_opacity(0.5)
    except:
        pass

    # Sky light with nebula tint
    try:
        sky_light = editor.spawn_actor_from_class(unreal.SkyLight, unreal.Vector(0, 0, 500))
        if sky_light:
            sky_light.set_actor_label("Nebula_SkyLight")
    except:
        pass

    # Directional light (sun through nebula, warm golden)
    try:
        sun = editor.spawn_actor_from_class(unreal.DirectionalLight, unreal.Vector(0, 0, 2000))
        if sun:
            sun.set_actor_label("Nebula_Sun")
            sun.set_actor_rotation(unreal.Rotator(-40, 25, 0), False)
            dl = sun.get_component_by_class(unreal.DirectionalLightComponent)
            if dl:
                dl.set_intensity(3.0)
                dl.set_light_color(unreal.LinearColor(
                    NEBULA_ORANGE[0], NEBULA_ORANGE[1], NEBULA_ORANGE[2], 1.0))
    except:
        pass

    unreal.log("  1J: OG Nebula skybox placed (BP_Skybox + atmo + sun)")

    # --- 1K: Scoreboard ---
    spawn_bp("Scoreboard_Main", "BP_ScoreboardA",
        unreal.Vector(0, 0, CANOPY_HEIGHT + 50),
        tag="Scoreboard")

    # Sideboards (visible from sides)
    spawn_bp("Scoreboard_Side_L", "BP_ScoreboardSideboard",
        unreal.Vector(0, HALF_W - 50, CANOPY_HEIGHT * 0.6),
        rotation=unreal.Rotator(0, 90, 0),
        tag="Scoreboard")
    spawn_bp("Scoreboard_Side_R", "BP_ScoreboardSideboard",
        unreal.Vector(0, -HALF_W + 50, CANOPY_HEIGHT * 0.6),
        rotation=unreal.Rotator(0, -90, 0),
        tag="Scoreboard")

    unreal.log("  1K: Scoreboard placed (main + 2 sideboards)")

    # --- 1L: Ball System ---
    spawn_bp("DriftBall", "BP_ZDriftBall",
        unreal.Vector(0, 0, 200),
        tag="Ball")
    spawn_bp("DriftBallRenderer", "BP_ZDriftBallRenderer",
        unreal.Vector(0, 0, 200),
        tag="Ball")
    spawn_bp("DriftBallSpawner", "BP_ZDriftBallSpawner",
        unreal.Vector(0, 0, 200),
        tag="BallSpawn")

    unreal.log("  1L: Ball system placed (ball + renderer + spawner)")

    # --- 1M: Player Spawns (4v4 + 2v2 EU mode) ---
    # 4v4 spawns (default comp build)
    for i, y_off in enumerate([-600, -200, 200, 600]):
        try:
            sp = editor.spawn_actor_from_class(unreal.PlayerStart,
                unreal.Vector(-HALF_L * 0.3, y_off, 50))
            if sp:
                sp.set_actor_label(f"Spawn_TeamHome_4v4_{i}")
                sp.tags.append("TeamHome")
                sp.tags.append("Mode_4v4")
                sp.set_actor_rotation(unreal.Rotator(0, 0, 0), False)
        except:
            pass

    for i, y_off in enumerate([-600, -200, 200, 600]):
        try:
            sp = editor.spawn_actor_from_class(unreal.PlayerStart,
                unreal.Vector(HALF_L * 0.3, y_off, 50))
            if sp:
                sp.set_actor_label(f"Spawn_TeamAway_4v4_{i}")
                sp.tags.append("TeamAway")
                sp.tags.append("Mode_4v4")
                sp.set_actor_rotation(unreal.Rotator(0, 180, 0), False)
        except:
            pass

    # (2v2 EU mode has its own mini arena behind spawn - see Section 4)

    # Spectator spawn
    try:
        spec = editor.spawn_actor_from_class(unreal.PlayerStart,
            unreal.Vector(0, HALF_W + 300, 400))
        if spec:
            spec.set_actor_label("Spawn_Spectator")
            spec.tags.append("Spectator")
    except:
        pass

    unreal.log("  1M: Spawns placed (4v4 + spectator)")

    # --- 1N: Arena Kiosks ---
    kiosk_x = HALF_L + 400
    spawn_bp("Kiosk_ArenaSettings", "BP_ArenaSettingsKiosk",
        unreal.Vector(kiosk_x, -300, 100),
        tag="Kiosk")
    spawn_bp("Kiosk_ControlPanel", "BP_DriftballControlPanel",
        unreal.Vector(kiosk_x, 0, 100),
        tag="Kiosk")
    spawn_bp("Kiosk_Moderation", "BP_ArenaModerationPanel",
        unreal.Vector(kiosk_x, 300, 100),
        tag="Kiosk")
    spawn_bp("Kiosk_Matchmaker", "BP_DriftballMatchmaker",
        unreal.Vector(kiosk_x, 600, 100),
        tag="Kiosk")

    # Ranked Matchmaking Terminal
    spawn_mesh("RankedTerminal",
        unreal.Vector(kiosk_x + 200, 0, 120),
        unreal.Vector(1.0, 0.6, 2.4),
        "Cube", "RankedTerminal")
    spawn_mesh("RankedTerminal_Screen",
        unreal.Vector(kiosk_x + 195, 0, 180),
        unreal.Vector(0.05, 0.5, 1.0),
        "Cube", "RankedScreen")

    unreal.log("  1N: Arena kiosks + ranked terminal placed")

    # --- 1O: Wall Edge Glow Strips ---
    for label, y_pos in [("Right", HALF_W), ("Left", -HALF_W)]:
        spawn_mesh(f"EdgeGlow_{label}",
            unreal.Vector(0, y_pos, WALL_HEIGHT + 5),
            unreal.Vector(ARENA_LENGTH / 100, 0.1, 0.06),
            "Cube", "EdgeGlow")
        spawn_light(f"EdgeGlowLight_{label}",
            unreal.Vector(0, y_pos, WALL_HEIGHT + 10),
            5000.0, ARENA_LENGTH, PLANET_ATMO)

    for label, x_pos in [("A", HALF_L), ("B", -HALF_L)]:
        spawn_mesh(f"EdgeGlow_{label}",
            unreal.Vector(x_pos, 0, WALL_HEIGHT + 5),
            unreal.Vector(0.1, ARENA_WIDTH / 100, 0.06),
            "Cube", "EdgeGlow")

    unreal.log("  1O: Wall edge glow strips placed")

    unreal.log("")
    unreal.log("  OG ARENA COMPLETE (15 sub-sections)")
    unreal.log("")


# ================================================================
#  SECTION 2: NEW ARENAS (Green/Purple Geo Arena + Anvil Framework)
#  Based on OD's new arena design (fame's stream screenshots)
#  Green/purple geometric floor patterns, metallic structural
#  framework overhead, Spark & Crankshaft commentator booth
# ================================================================

NEW_ARENA_OFFSET = unreal.Vector(15000, 0, 0)

# New arena colors (from screenshots: bright green + deep purple geo patterns)
NA_GREEN = (0.15, 0.95, 0.25)
NA_PURPLE = (0.55, 0.12, 0.75)
NA_CHROME = (0.75, 0.78, 0.82)
NA_GOLD = (0.85, 0.72, 0.15)
NA_BLUE_ACCENT = (0.1, 0.4, 0.95)

def build_new_arenas():
    unreal.log("")
    unreal.log("=" * 60)
    unreal.log("  SECTION 2: NEW ARENAS")
    unreal.log("  Green/Purple Geo Arena + Anvil Framework")
    unreal.log("=" * 60)

    ox = NEW_ARENA_OFFSET.x
    oy = NEW_ARENA_OFFSET.y

    # --- 2A: Arena Floor (Green/Purple Geometric Pattern) ---
    # The floor from screenshots has angular green/purple/black patterns
    # radiating outward from center in a starburst/chevron layout

    # Base platform (dark, the black between patterns)
    spawn_mesh("NA_FloorBase",
        unreal.Vector(ox, oy, -10),
        unreal.Vector(52, 32, 0.3),
        "Cube", "NewArenaFloor")

    # Center disc (bright green, the spawn area)
    spawn_mesh("NA_CenterDisc",
        unreal.Vector(ox, oy, 0),
        unreal.Vector(4, 4, 0.12),
        "Cylinder", "NewArenaFloor")

    # Center ring (smaller inner ring with glow)
    spawn_mesh("NA_CenterRing",
        unreal.Vector(ox, oy, 2),
        unreal.Vector(1.5, 1.5, 0.08),
        "Cylinder", "NewArenaCenter")

    # Radiating chevron/arrow pattern pieces (green)
    # 8 large chevrons pointing outward from center
    chevron_count = 0
    for i in range(8):
        angle = (2 * math.pi * i) / 8
        for depth in range(1, 7):
            cx = ox + math.cos(angle) * depth * 350
            cy = oy + math.sin(angle) * depth * 350
            w = 1.8 + depth * 0.4
            h = 0.6 + depth * 0.15
            rot = unreal.Rotator(0, math.degrees(angle), 0)
            spawn_mesh(f"NA_Chevron_{i}_{depth}",
                unreal.Vector(cx, cy, 1),
                unreal.Vector(w, h, 0.1),
                "Cube", "NewArenaGreen")
            chevron_count += 1

    # Purple accent triangles between chevrons
    for i in range(8):
        angle = (2 * math.pi * (i + 0.5)) / 8
        for depth in range(2, 6):
            px = ox + math.cos(angle) * depth * 380
            py = oy + math.sin(angle) * depth * 380
            rot = unreal.Rotator(0, math.degrees(angle) + 45, 0)
            spawn_mesh(f"NA_PurpleTri_{i}_{depth}",
                unreal.Vector(px, py, 1),
                unreal.Vector(1.2 + depth * 0.3, 0.8, 0.1),
                "Cube", "NewArenaPurple")

    # Outer ring border (thick green ring at arena edge)
    for i in range(24):
        angle = (2 * math.pi * i) / 24
        rx = ox + math.cos(angle) * 2400
        ry = oy + math.sin(angle) * 1400
        rot = unreal.Rotator(0, math.degrees(angle), 0)
        spawn_mesh(f"NA_OuterRing_{i}",
            unreal.Vector(rx, ry, 5),
            unreal.Vector(3.5, 1.2, 0.15),
            "Cube", "NewArenaRing")

    # Corner wedge platforms (the raised corner sections visible in screenshots)
    for label, (cx, cy) in [
        ("FL", (-2200, -1200)), ("FR", (-2200, 1200)),
        ("BL", (2200, -1200)), ("BR", (2200, 1200)),
    ]:
        spawn_mesh(f"NA_CornerWedge_{label}",
            unreal.Vector(ox + cx, oy + cy, 15),
            unreal.Vector(4, 4, 0.2),
            "Cube", "NewArenaCorner")
        # Corner accent detail
        spawn_mesh(f"NA_CornerAccent_{label}",
            unreal.Vector(ox + cx, oy + cy, 20),
            unreal.Vector(2.5, 2.5, 0.08),
            "Hex1m_01a", "NewArenaCornerAccent")

    # Side platforms (the elongated green sections on each sideline)
    for label, (sx, sy) in [("Left", (0, -1500)), ("Right", (0, 1500))]:
        for seg in range(5):
            spawn_mesh(f"NA_SidePlat_{label}_{seg}",
                unreal.Vector(ox + sx + (seg - 2) * 900, oy + sy, 8),
                unreal.Vector(8, 2, 0.12),
                "Cube", "NewArenaSide")

    unreal.log(f"  2A: Arena floor placed ({chevron_count} chevrons + purple accents + ring)")

    # --- 2B: Metallic Structural Framework (overhead scaffolding) ---
    # The massive angular metallic beam structure seen above the arena
    # Silver/chrome beams forming a hexagonal cage overhead

    frame_z = 700  # height of main framework ring
    top_z = 1100   # peak of framework

    # Main ring beams (the thick horizontal ring of beams around the arena)
    ring_segments = 16
    for i in range(ring_segments):
        angle = (2 * math.pi * i) / ring_segments
        next_angle = (2 * math.pi * (i + 1)) / ring_segments
        x1 = ox + math.cos(angle) * 2800
        y1 = oy + math.sin(angle) * 1700
        x2 = ox + math.cos(next_angle) * 2800
        y2 = oy + math.sin(next_angle) * 1700
        mid_x = (x1 + x2) / 2
        mid_y = (y1 + y2) / 2
        seg_angle = math.degrees(math.atan2(y2 - y1, x2 - x1))
        seg_len = ((x2-x1)**2 + (y2-y1)**2) ** 0.5 / 100.0
        rot = unreal.Rotator(0, seg_angle, 0)
        spawn_mesh(f"NA_FrameRing_{i}",
            unreal.Vector(mid_x, mid_y, frame_z),
            unreal.Vector(seg_len, 0.4, 0.4),
            "Cube", "NewArenaFrame")

    # Vertical support columns (8 main pillars from floor to framework)
    for i in range(8):
        angle = (2 * math.pi * i) / 8
        col_x = ox + math.cos(angle) * 2800
        col_y = oy + math.sin(angle) * 1700
        spawn_mesh(f"NA_FrameColumn_{i}",
            unreal.Vector(col_x, col_y, frame_z / 2),
            unreal.Vector(0.5, 0.5, frame_z / 100),
            "Cylinder", "NewArenaFrame")
        # Column base plate
        spawn_mesh(f"NA_FrameBase_{i}",
            unreal.Vector(col_x, col_y, 10),
            unreal.Vector(2, 2, 0.15),
            "Hex1m", "NewArenaFrameBase")
        # Column top bracket
        spawn_mesh(f"NA_FrameTop_{i}",
            unreal.Vector(col_x, col_y, frame_z),
            unreal.Vector(1.5, 1.5, 0.3),
            "Cube", "NewArenaFrameTop")

    # Diagonal cross-beams (the angled struts visible in screenshots)
    for i in range(8):
        angle = (2 * math.pi * i) / 8
        next_angle = (2 * math.pi * (i + 1)) / 8
        x1 = ox + math.cos(angle) * 2800
        y1 = oy + math.sin(angle) * 1700
        x2 = ox + math.cos(next_angle) * 2800
        y2 = oy + math.sin(next_angle) * 1700
        # Cross from bottom of one column to top of next
        mid_x = (x1 + x2) / 2
        mid_y = (y1 + y2) / 2
        spawn_mesh(f"NA_CrossBeam_{i}",
            unreal.Vector(mid_x, mid_y, frame_z * 0.6),
            unreal.Vector(0.3, 0.3, frame_z / 80),
            "Cylinder", "NewArenaFrame")

    # Upper framework (converging beams to center peak)
    for i in range(8):
        angle = (2 * math.pi * i) / 8
        base_x = ox + math.cos(angle) * 2800
        base_y = oy + math.sin(angle) * 1700
        # Beam from ring to center peak
        mid_x = (base_x + ox) / 2
        mid_y = (base_y + oy) / 2
        mid_z = (frame_z + top_z) / 2
        beam_len = ((base_x - ox)**2 + (base_y - oy)**2) ** 0.5 / 100.0
        spawn_mesh(f"NA_UpperBeam_{i}",
            unreal.Vector(mid_x, mid_y, mid_z),
            unreal.Vector(beam_len * 0.5, 0.3, 0.3),
            "Cube", "NewArenaUpperFrame")

    # Center peak node (where upper beams converge)
    spawn_mesh("NA_PeakNode",
        unreal.Vector(ox, oy, top_z),
        unreal.Vector(3, 3, 1),
        "Sphere", "NewArenaPeak")

    # Secondary horizontal bracing (mid-height ring for rigidity)
    mid_ring_z = frame_z * 0.5
    for i in range(12):
        angle = (2 * math.pi * i) / 12
        next_angle = (2 * math.pi * (i + 1)) / 12
        x1 = ox + math.cos(angle) * 2600
        y1 = oy + math.sin(angle) * 1550
        x2 = ox + math.cos(next_angle) * 2600
        y2 = oy + math.sin(next_angle) * 1550
        mid_x = (x1 + x2) / 2
        mid_y = (y1 + y2) / 2
        spawn_mesh(f"NA_MidBrace_{i}",
            unreal.Vector(mid_x, mid_y, mid_ring_z),
            unreal.Vector(2.5, 0.2, 0.2),
            "Cube", "NewArenaFrame")

    # Triangular gusset plates at column-to-ring joints
    for i in range(8):
        angle = (2 * math.pi * i) / 8
        gx = ox + math.cos(angle) * 2700
        gy = oy + math.sin(angle) * 1620
        spawn_mesh(f"NA_Gusset_{i}",
            unreal.Vector(gx, gy, frame_z - 60),
            unreal.Vector(1.5, 1.5, 0.8),
            "Cube", "NewArenaGusset")

    unreal.log("  2B: Structural framework placed (columns + ring + cross-beams + upper)")

    # --- 2C: The Anvil (massive structure integrated with framework) ---
    spawn_mesh("Anvil_Body",
        unreal.Vector(ox, oy, ANVIL_HEIGHT),
        unreal.Vector(60, 35, 3),
        "Cube", "Anvil")

    for i in range(-2, 3):
        spawn_mesh(f"Anvil_Plate_{i+2}",
            unreal.Vector(ox + i * 1000, oy, ANVIL_HEIGHT - 80),
            unreal.Vector(8, 30, 0.5),
            "Hex1m_01a", "Anvil")

    for label, (px, py) in [
        ("FL", (-2500, -1500)), ("FR", (-2500, 1500)),
        ("BL", (2500, -1500)), ("BR", (2500, 1500)),
    ]:
        spawn_mesh(f"Anvil_Pylon_{label}",
            unreal.Vector(ox + px, oy + py, (ANVIL_HEIGHT + frame_z) / 2),
            unreal.Vector(1.2, 1.2, (ANVIL_HEIGHT - frame_z) / 100),
            "Cylinder", "AnvilPylon")

    # Anvil hanging lights (purple wash)
    for i, x_off in enumerate(range(-2000, 2001, 500)):
        spawn_light(f"Anvil_Light_{i}",
            unreal.Vector(ox + x_off, oy, ANVIL_HEIGHT - 100),
            12000.0, 1500.0, NA_PURPLE)

    unreal.log("  2C: Anvil structure placed")

    # --- 2D: Arena Walls + Force Fields + Goals ---
    # Perimeter walls (angled panels like in screenshots)
    for i in range(16):
        angle = (2 * math.pi * i) / 16
        wx = ox + math.cos(angle) * 2500
        wy = oy + math.sin(angle) * 1500
        wall_angle = math.degrees(angle) + 90
        rot = unreal.Rotator(0, wall_angle, 0)
        spawn_mesh(f"NA_Wall_{i}",
            unreal.Vector(wx, wy, WALL_HEIGHT / 2),
            unreal.Vector(0.15, 4, WALL_HEIGHT / 100),
            "Cube", "NewArenaWall")

    # Force fields at top of walls (transparent energy barrier)
    for side, (fx, fy, fw, fh) in [
        ("Left", (0, -1500, 50, 30)),
        ("Right", (0, 1500, 50, 30)),
        ("Front", (-2500, 0, 0.5, 30)),
        ("Back", (2500, 0, 0.5, 30)),
    ]:
        spawn_mesh(f"NA_ForceField_{side}",
            unreal.Vector(ox + fx, oy + fy, WALL_HEIGHT + 100),
            unreal.Vector(fw, fh, 2),
            "ForceFieldC", "NewArenaForceField")

    # Goals (each end of the arena)
    for side, x_pos in [("Home", ox - HALF_L + 50), ("Away", ox + HALF_L - 50)]:
        spawn_bp(f"NA_Goal_{side}", "BP_Goal",
            unreal.Vector(x_pos, oy, 200),
            tag=f"NewGoal_{side}")
        # Goal frame accent
        spawn_mesh(f"NA_GoalFrame_{side}",
            unreal.Vector(x_pos, oy, 200),
            unreal.Vector(0.3, GOAL_WIDTH / 100, GOAL_HEIGHT / 100),
            "Cube", "NewArenaGoalFrame")

    # Boost pads (6 large + 12 small, symmetrical layout)
    boost_positions_large = [
        (0, 0), (-1800, 0), (1800, 0),
        (0, -1200), (0, 1200), (-900, -600),
    ]
    for i, (bx, by) in enumerate(boost_positions_large):
        spawn_bp(f"NA_BoostLarge_{i}", "BP_BoostPad",
            unreal.Vector(ox + bx, oy + by, 5),
            tag="NewArenaBoost")

    boost_positions_small = [
        (-600, -900), (-600, 900), (600, -900), (600, 900),
        (-1200, -600), (-1200, 600), (1200, -600), (1200, 600),
        (-1800, -900), (-1800, 900), (1800, -900), (1800, 900),
    ]
    for i, (bx, by) in enumerate(boost_positions_small):
        spawn_bp(f"NA_BoostSmall_{i}", "BP_BoostPad",
            unreal.Vector(ox + bx, oy + by, 5),
            tag="NewArenaBoostSmall")

    # Scoreboard (centered overhead)
    spawn_bp("NA_Scoreboard", "BP_ScoreboardA",
        unreal.Vector(ox, oy, frame_z + 50),
        tag="NewArenaScoreboard")

    unreal.log("  2D: Walls + force fields + goals + boost pads + scoreboard placed")

    # --- 2E: Custom NM Geo (extra geometry and detail) ---
    # Elevated spectator platforms on each side
    for side, sy_off in [("Left", -1800), ("Right", 1800)]:
        spawn_mesh(f"NA_SpecPlat_{side}",
            unreal.Vector(ox, oy + sy_off, 250),
            unreal.Vector(30, 4, 0.3),
            "Cube", "NewArenaSpec")
        # Railing
        spawn_mesh(f"NA_SpecRail_{side}",
            unreal.Vector(ox, oy + sy_off - (100 if sy_off < 0 else -100), 300),
            unreal.Vector(30, 0.1, 0.5),
            "Cube", "NewArenaSpecRail")
        # Support brackets under platforms
        for seg in range(-2, 3):
            spawn_mesh(f"NA_SpecBracket_{side}_{seg}",
                unreal.Vector(ox + seg * 600, oy + sy_off, 125),
                unreal.Vector(0.3, 0.3, 2.5),
                "Cylinder", "NewArenaSpecSupport")

    # Center field energy column (blue beam from floor to ceiling)
    spawn_mesh("NA_CenterBeam",
        unreal.Vector(ox, oy, top_z / 2),
        unreal.Vector(0.3, 0.3, top_z / 100),
        "Cylinder", "NewArenaCenterBeam")
    spawn_light("NA_CenterBeamGlow",
        unreal.Vector(ox, oy, 200),
        5000.0, 400.0, NA_BLUE_ACCENT)

    # NM branded panels on the framework columns
    for i in range(4):
        angle = (2 * math.pi * i) / 4
        nx = ox + math.cos(angle) * 2750
        ny = oy + math.sin(angle) * 1650
        spawn_mesh(f"NA_BrandPanel_{i}",
            unreal.Vector(nx, ny, frame_z * 0.7),
            unreal.Vector(3, 0.1, 1.5),
            "Cube", "NMBrandPanel")

    # Floating hex accent pieces (decorative geo scattered around upper frame)
    for i in range(12):
        angle = (2 * math.pi * i) / 12
        hx = ox + math.cos(angle) * (1500 + (i % 3) * 400)
        hy = oy + math.sin(angle) * (900 + (i % 3) * 250)
        hz = frame_z - 50 + (i % 4) * 40
        spawn_mesh(f"NA_FloatingHex_{i}",
            unreal.Vector(hx, hy, hz),
            unreal.Vector(1.2, 1.2, 0.08),
            "Hex1m_01a", "NewArenaFloatingGeo")

    # Ground level detail strips (the thin metallic strips on the floor)
    for i in range(-4, 5):
        spawn_mesh(f"NA_FloorStrip_X_{i}",
            unreal.Vector(ox + i * 500, oy, 3),
            unreal.Vector(0.15, 28, 0.05),
            "Cube", "NewArenaFloorDetail")
    for i in range(-3, 4):
        spawn_mesh(f"NA_FloorStrip_Y_{i}",
            unreal.Vector(ox, oy + i * 400, 3),
            unreal.Vector(50, 0.15, 0.05),
            "Cube", "NewArenaFloorDetail")

    # Edge trim pieces (the beveled trim around the outer ring)
    for i in range(32):
        angle = (2 * math.pi * i) / 32
        tx = ox + math.cos(angle) * 2550
        ty = oy + math.sin(angle) * 1530
        spawn_mesh(f"NA_EdgeTrim_{i}",
            unreal.Vector(tx, ty, 30),
            unreal.Vector(1, 0.3, 0.3),
            "Cube", "NewArenaEdge")

    unreal.log("  2E: Custom NM geo placed (spec platforms + center beam + branding + details)")

    # --- 2F: Lighting ---
    spawn_bp("NewArenas_Skybox", "BP_Skybox",
        unreal.Vector(ox, oy, 0),
        tag="Skybox")

    # Green under-floor wash
    for i in range(-3, 4):
        for j in range(-2, 3):
            spawn_light(f"NA_FloorGlow_{i}_{j}",
                unreal.Vector(ox + i * 700, oy + j * 600, -20),
                6000.0, 800.0, NA_GREEN)

    # Purple overhead wash
    for i in range(-2, 3):
        spawn_light(f"NA_OverheadPurple_{i}",
            unreal.Vector(ox + i * 1000, oy, frame_z + 100),
            10000.0, 1200.0, NA_PURPLE)

    # Gold accent spots (on the metallic framework)
    for i in range(8):
        angle = (2 * math.pi * i) / 8
        spawn_light(f"NA_GoldSpot_{i}",
            unreal.Vector(ox + math.cos(angle) * 2600, oy + math.sin(angle) * 1560, frame_z - 20),
            4000.0, 500.0, NA_GOLD)

    # Main arena sun
    try:
        sun2 = editor.spawn_actor_from_class(unreal.DirectionalLight,
            unreal.Vector(ox, oy, 2000))
        if sun2:
            sun2.set_actor_label("NewArenas_Sun")
            sun2.set_actor_rotation(unreal.Rotator(-45, 30, 0), False)
            dl = sun2.get_component_by_class(unreal.DirectionalLightComponent)
            if dl:
                dl.set_intensity(2.5)
    except:
        pass

    unreal.log("  2F: Lighting placed (green floor + purple overhead + gold accents)")

    # --- 2G: Commentator Box (Spark & Crankshaft booth) ---
    # Elevated glass-front booth overlooking the new arena
    booth_x = ox + HALF_L + 500
    booth_y = oy
    booth_z = 600

    # Booth structure
    spawn_mesh("CB_Floor",
        unreal.Vector(booth_x, booth_y, booth_z),
        unreal.Vector(6, 10, 0.3),
        "Cube", "CommentatorBooth")
    spawn_mesh("CB_BackWall",
        unreal.Vector(booth_x + 250, booth_y, booth_z + 150),
        unreal.Vector(0.2, 10, 3),
        "Cube", "CommentatorBooth")
    spawn_mesh("CB_LeftWall",
        unreal.Vector(booth_x, booth_y - 500, booth_z + 150),
        unreal.Vector(6, 0.2, 3),
        "Cube", "CommentatorBooth")
    spawn_mesh("CB_RightWall",
        unreal.Vector(booth_x, booth_y + 500, booth_z + 150),
        unreal.Vector(6, 0.2, 3),
        "Cube", "CommentatorBooth")
    spawn_mesh("CB_GlassFront",
        unreal.Vector(booth_x - 280, booth_y, booth_z + 150),
        unreal.Vector(0.05, 10, 3),
        "Cube", "CommentatorGlass")
    spawn_mesh("CB_Roof",
        unreal.Vector(booth_x, booth_y, booth_z + 300),
        unreal.Vector(6.5, 10.5, 0.2),
        "Cube", "CommentatorBooth")

    # Desk/console
    spawn_mesh("CB_Desk",
        unreal.Vector(booth_x - 120, booth_y, booth_z + 80),
        unreal.Vector(3.5, 8, 0.5),
        "Cube", "CommentatorDesk")

    # Monitor screens on desk (3 screens showing the match)
    for idx, m_y in enumerate([-200, 0, 200]):
        spawn_mesh(f"CB_Monitor_{idx}",
            unreal.Vector(booth_x - 160, booth_y + m_y, booth_z + 120),
            unreal.Vector(0.05, 1.5, 0.8),
            "Cube", "CommentatorMonitor")

    # --- Spark (left seat) ---
    spawn_mesh("CB_Spark_Body",
        unreal.Vector(booth_x + 50, booth_y - 180, booth_z + 80),
        unreal.Vector(0.6, 0.4, 1.0),
        "Cube", "SparkNPC")
    spawn_mesh("CB_Spark_Head",
        unreal.Vector(booth_x + 50, booth_y - 180, booth_z + 170),
        unreal.Vector(0.4, 0.4, 0.35),
        "Cube", "SparkNPC")
    spawn_mesh("CB_Spark_Mic",
        unreal.Vector(booth_x - 70, booth_y - 180, booth_z + 110),
        unreal.Vector(0.05, 0.05, 0.6),
        "Cylinder", "SparkMic")
    spawn_mesh("CB_Spark_MicHead",
        unreal.Vector(booth_x - 70, booth_y - 180, booth_z + 140),
        unreal.Vector(0.12, 0.12, 0.12),
        "Sphere", "SparkMic")
    spawn_light("CB_Spark_Glow",
        unreal.Vector(booth_x + 50, booth_y - 180, booth_z + 120),
        2000.0, 300.0, NEBULA_ORANGE)

    # --- Crankshaft (right seat) ---
    spawn_mesh("CB_Crankshaft_Body",
        unreal.Vector(booth_x + 50, booth_y + 180, booth_z + 80),
        unreal.Vector(0.7, 0.5, 1.1),
        "Cube", "CrankshaftNPC")
    spawn_mesh("CB_Crankshaft_Head",
        unreal.Vector(booth_x + 50, booth_y + 180, booth_z + 175),
        unreal.Vector(0.45, 0.45, 0.4),
        "Cube", "CrankshaftNPC")
    spawn_mesh("CB_Crankshaft_Mic",
        unreal.Vector(booth_x - 70, booth_y + 180, booth_z + 110),
        unreal.Vector(0.05, 0.05, 0.6),
        "Cylinder", "CrankshaftMic")
    spawn_mesh("CB_Crankshaft_MicHead",
        unreal.Vector(booth_x - 70, booth_y + 180, booth_z + 140),
        unreal.Vector(0.12, 0.12, 0.12),
        "Sphere", "CrankshaftMic")
    spawn_mesh("CB_Crankshaft_Clipboard",
        unreal.Vector(booth_x - 30, booth_y + 230, booth_z + 90),
        unreal.Vector(0.25, 0.4, 0.02),
        "Cube", "CrankshaftClipboard")
    spawn_light("CB_Crankshaft_Glow",
        unreal.Vector(booth_x + 50, booth_y + 180, booth_z + 120),
        2000.0, 300.0, PLANET_ATMO)

    # Booth interior + exterior lighting
    spawn_light("CB_Interior",
        unreal.Vector(booth_x, booth_y, booth_z + 250),
        3000.0, 600.0, (1.0, 0.95, 0.9))

    # Support pillars
    for py_off in [-450, 450]:
        spawn_mesh(f"CB_Leg_{py_off}",
            unreal.Vector(booth_x + 150, booth_y + py_off, booth_z / 2),
            unreal.Vector(0.5, 0.5, booth_z / 100),
            "Cylinder", "BoothSupport")

    # Walkway connecting booth to framework
    spawn_mesh("CB_Walkway",
        unreal.Vector(ox + HALF_L + 200, booth_y, booth_z - 10),
        unreal.Vector(3, 3, 0.15),
        "Cube", "BoothWalkway")

    # LIVE sign
    spawn_mesh("CB_LiveSign",
        unreal.Vector(booth_x - 290, booth_y, booth_z + 280),
        unreal.Vector(1.5, 0.5, 0.3),
        "Cube", "LiveSign")
    spawn_light("CB_LiveGlow",
        unreal.Vector(booth_x - 290, booth_y, booth_z + 290),
        5000.0, 200.0, (1.0, 0.1, 0.1))

    # NM logo on booth exterior wall
    spawn_mesh("CB_NMLogo",
        unreal.Vector(booth_x + 260, booth_y, booth_z + 200),
        unreal.Vector(0.1, 2, 1),
        "Cube", "NMBrandBooth")

    unreal.log("  2G: Commentator box placed (Spark + Crankshaft + monitors + walkway)")

    unreal.log("")
    unreal.log("  NEW ARENAS COMPLETE (7 sub-sections)")
    unreal.log("")


# ================================================================
#  SECTION 3: STORMS FARM (Secret Area - Far Out)
#  Hidden location far from comp build, discoverable secret
#  From actual in-game footage:
#    - White arch entrance with "STORMS FARM" in bold orange text
#    - Yellow hazard dashed striping along arch edges
#    - Brown rocky terrain (asteroid body) under the arch
#    - Red glowing barrier fences on terrain edges
#    - Robot NPC (gray A2 body) on the terrain
#    - White ramp/track leading up with yellow center dashes
#    - Way out of bounds (RES-Q Bot prompt triggers)
# ================================================================

STORMS_FARM_OFFSET = unreal.Vector(-550000, 250000, -20000)

def build_storms_farm():
    unreal.log("")
    unreal.log("=" * 60)
    unreal.log("  SECTION 3: STORMS FARM")
    unreal.log("  Secret Area - Far Out of Comp Build")
    unreal.log("  (From OD in-game footage - exact copy)")
    unreal.log("=" * 60)

    sx = STORMS_FARM_OFFSET.x
    sy = STORMS_FARM_OFFSET.y
    sz = STORMS_FARM_OFFSET.z

    # --- 3A: Entrance Arch ---
    # White/light gray arch with "STORMS FARM" in bold orange text across top.
    # Yellow/gold hazard dashed striping along inner edges.
    # White junction box mounted at arch corner.

    # Left vertical post
    spawn_mesh("StormsFarm_Arch_Left",
        unreal.Vector(sx - 800, sy - 600, sz + 250),
        unreal.Vector(0.5, 0.5, 5.0),
        "Cube", "StormsFarmArch")
    # Right vertical post
    spawn_mesh("StormsFarm_Arch_Right",
        unreal.Vector(sx - 800, sy + 600, sz + 250),
        unreal.Vector(0.5, 0.5, 5.0),
        "Cube", "StormsFarmArch")
    # Top crossbar (curved in OD, box placeholder here)
    spawn_mesh("StormsFarm_Arch_Top",
        unreal.Vector(sx - 800, sy, sz + 530),
        unreal.Vector(0.5, 13, 0.6),
        "Cube", "StormsFarmArch")
    # Yellow hazard stripe on left post
    spawn_mesh("StormsFarm_Stripe_Left",
        unreal.Vector(sx - 780, sy - 600, sz + 250),
        unreal.Vector(0.15, 0.15, 4.8),
        "Cube", "HazardStripe")
    # Yellow hazard stripe on right post
    spawn_mesh("StormsFarm_Stripe_Right",
        unreal.Vector(sx - 780, sy + 600, sz + 250),
        unreal.Vector(0.15, 0.15, 4.8),
        "Cube", "HazardStripe")
    # Yellow hazard stripe on top bar
    spawn_mesh("StormsFarm_Stripe_Top",
        unreal.Vector(sx - 780, sy, sz + 530),
        unreal.Vector(0.15, 12.5, 0.15),
        "Cube", "HazardStripe")
    # Junction box (white panel at corner)
    spawn_mesh("StormsFarm_JunctionBox",
        unreal.Vector(sx - 800, sy - 580, sz + 510),
        unreal.Vector(0.6, 0.6, 0.4),
        "Cube", "StormsFarmArch")
    # "STORMS FARM" text placeholder (3D text, orange)
    spawn_mesh("StormsFarm_SignText",
        unreal.Vector(sx - 810, sy, sz + 560),
        unreal.Vector(0.3, 8, 0.6),
        "Cube", "StormsFarmSign")

    # Curved ramp leading up to arch (white track, yellow center dashes)
    for i in range(10):
        t = i / 9.0
        rx = sx - 800 - 400 * (1 - t)
        rz = sz + t * 500
        spawn_mesh(f"StormsFarm_Ramp_{i}",
            unreal.Vector(rx, sy, rz),
            unreal.Vector(0.4, 4, 0.15),
            "Cube", "StormsFarmRamp")
        spawn_mesh(f"StormsFarm_RampStripe_{i}",
            unreal.Vector(rx - 5, sy, rz + 8),
            unreal.Vector(0.1, 1.5, 0.05),
            "Cube", "HazardStripe")

    unreal.log("  3A: Entrance arch + ramp placed (STORMS FARM sign, hazard striping)")

    # --- 3B: Rocky Terrain (asteroid body under the arch) ---
    # Brown/tan rock surface, rounded rocky shape.
    spawn_mesh("StormsFarm_Rock_Base",
        unreal.Vector(sx, sy, sz),
        unreal.Vector(35, 35, 4),
        "Sphere", "StormsFarm")

    # Secondary rock formations (rolling terrain, brown/tan colored)
    for i in range(12):
        angle = (2 * math.pi * i) / 12
        hx = 1200 * math.cos(angle)
        hy = 1200 * math.sin(angle)
        height = 30 + (i % 4) * 25
        rock_scale = 3 + (i % 3) * 1.5
        spawn_mesh(f"StormsFarm_Rock_{i}",
            unreal.Vector(sx + hx, sy + hy, sz + height + 50),
            unreal.Vector(rock_scale, rock_scale, height / 30),
            "Sphere", "StormsFarm")

    # Central hill/mound
    spawn_mesh("StormsFarm_CentralMound",
        unreal.Vector(sx, sy, sz + 100),
        unreal.Vector(8, 8, 2),
        "Sphere", "StormsFarm")

    unreal.log("  3B: Rocky terrain placed (asteroid body + rock formations)")

    # --- 3C: Red Glowing Barrier Fences ---
    # From video: RED GLOWING V-shaped barrier segments along the edges.
    # Not regular fences. Bright red emissive barriers marking the boundary.
    barrier_count = 0
    for i in range(16):
        angle = (2 * math.pi * i) / 16
        bx = 1500 * math.cos(angle)
        by = 1500 * math.sin(angle)
        rot_deg = math.degrees(angle) + 90

        # Barrier post
        spawn_mesh(f"StormsFarm_BarrierPost_{i}",
            unreal.Vector(sx + bx, sy + by, sz + 80),
            unreal.Vector(0.3, 0.3, 1.5),
            "Cube", "FarmBarrier")

        # Red glowing panel between posts (V-shaped, angled outward)
        spawn_mesh(f"StormsFarm_BarrierPanel_{i}",
            unreal.Vector(sx + bx, sy + by, sz + 70),
            unreal.Vector(3, 0.1, 1.2),
            "Cube", "FarmBarrier",
            unreal.Rotator(0, rot_deg, 15))

        # Red glow light per barrier segment
        spawn_light(f"StormsFarm_BarrierGlow_{i}",
            unreal.Vector(sx + bx, sy + by, sz + 90),
            8000.0, 400.0, (0.9, 0.1, 0.05))
        barrier_count += 1

    unreal.log(f"  3C: Red barrier fences placed ({barrier_count} segments)")

    # --- 3D: Robot NPC (standing on the terrain) ---
    # From video: a gray/silver A2 robot with orange heartcore accent,
    # standing on the brown rocky surface. Could be Storm's bot or an easter egg.
    spawn_mesh("StormsFarm_Robot_Body",
        unreal.Vector(sx + 200, sy + 100, sz + 160),
        unreal.Vector(0.8, 0.5, 1.2),
        "Cube", "FarmRobot")
    spawn_mesh("StormsFarm_Robot_Head",
        unreal.Vector(sx + 200, sy + 100, sz + 240),
        unreal.Vector(0.5, 0.5, 0.4),
        "Cube", "FarmRobot")
    # Orange heartcore glow
    spawn_light("StormsFarm_Robot_Heartcore",
        unreal.Vector(sx + 200, sy + 100, sz + 190),
        3000.0, 200.0, NEBULA_ORANGE)
    # Robot arms
    for arm_side, y_off in [("L", -40), ("R", 40)]:
        spawn_mesh(f"StormsFarm_Robot_Arm_{arm_side}",
            unreal.Vector(sx + 200, sy + 100 + y_off, sz + 180),
            unreal.Vector(0.15, 0.1, 0.8),
            "Cube", "FarmRobot")

    unreal.log("  3D: Robot NPC placed (A2 body, orange heartcore)")

    # --- 3E: Scattered Farm Objects ---
    # Small structures, poles, equipment scattered across the terrain
    for i in range(6):
        angle = (2 * math.pi * i) / 6 + 0.3
        px = 600 * math.cos(angle)
        py = 600 * math.sin(angle)
        pole_h = 100 + (i % 3) * 60
        spawn_mesh(f"StormsFarm_Pole_{i}",
            unreal.Vector(sx + px, sy + py, sz + 50 + pole_h / 2),
            unreal.Vector(0.15, 0.15, pole_h / 50),
            "Cylinder", "FarmStructure")
        # Small platform/dish at top of some poles
        if i % 2 == 0:
            spawn_mesh(f"StormsFarm_Dish_{i}",
                unreal.Vector(sx + px, sy + py, sz + 50 + pole_h),
                unreal.Vector(0.6, 0.6, 0.1),
                "Cylinder", "FarmStructure")

    # Mysterious crates (easter eggs)
    for i, (cx, cy) in enumerate([(400, -500), (600, -400), (350, -650)]):
        spawn_mesh(f"StormsFarm_Crate_{i}",
            unreal.Vector(sx + cx, sy + cy, sz + 65 + i * 10),
            unreal.Vector(0.6 + i * 0.1, 0.6, 0.6 + i * 0.1),
            "Cube", "FarmCrate")

    unreal.log("  3E: Farm objects placed (poles, dishes, crates)")

    # --- 3F: Secret Beacon + Ambient ---
    # A faint beacon visible from extreme distance (how players find it)
    spawn_light("StormsFarm_Beacon",
        unreal.Vector(sx, sy, sz + 800),
        50000.0, 60000.0, NEBULA_ORANGE)

    # Eerie isolated lighting (deep space feel)
    spawn_light("StormsFarm_Ambient_1",
        unreal.Vector(sx, sy, sz + 200),
        5000.0, 3000.0, NEBULA_CRIMSON)
    spawn_light("StormsFarm_Ambient_2",
        unreal.Vector(sx - 800, sy + 800, sz + 150),
        3000.0, 2000.0, NEBULA_PURPLE)

    # Distant nebula glow
    spawn_light("StormsFarm_DeepSpace",
        unreal.Vector(sx, sy, sz - 500),
        2000.0, 10000.0, DEEP_SPACE)

    unreal.log("  3F: Beacon + ambient lighting placed")

    unreal.log("")
    unreal.log("  STORMS FARM COMPLETE (6 sub-sections)")
    unreal.log("")


# ================================================================
#  SECTION 4: 2v2 MINI DRIFTBALL ARENA (Behind Main Spawn)
#  A smaller Driftball court positioned behind the station spawn
#  area for 2v2 EU mode matches. Scaled-down version of the main
#  arena with its own goals, spawns, walls, and lighting.
# ================================================================

MINI_ARENA_OFFSET = unreal.Vector(0, -4000, 0)

MINI_HALF_L = 1200
MINI_HALF_W = 800
MINI_WALL_H = 350
MINI_CANOPY_HEIGHT = 500

def build_mini_arena():
    unreal.log("")
    unreal.log("=" * 60)
    unreal.log("  SECTION 4: 2v2 MINI DRIFTBALL ARENA")
    unreal.log("  Behind Main Spawn - EU Mode")
    unreal.log("=" * 60)

    mx = MINI_ARENA_OFFSET.x
    my = MINI_ARENA_OFFSET.y
    mz = MINI_ARENA_OFFSET.z

    # --- 4A: Mini Arena Shell ---
    # Floor platform
    spawn_mesh("MiniArena_Floor",
        unreal.Vector(mx, my, mz - 10),
        unreal.Vector(MINI_HALF_L / 50, MINI_HALF_W / 50, 0.2),
        "Cube", "MiniArena")

    # Hex tile floor (smaller grid)
    mini_hex_count = 0
    for row in range(-6, 7):
        for col in range(-4, 5):
            x = mx + col * 200
            y = my + row * 200 * math.sqrt(3) / 2.0 + (100 if col % 2 else 0)
            if abs(x - mx) <= MINI_HALF_L - 150 and abs(y - my) <= MINI_HALF_W - 150:
                spawn_mesh(f"MiniArena_Hex_{mini_hex_count}",
                    unreal.Vector(x, y, mz),
                    unreal.Vector(2, 2, 0.05),
                    "Hex1m", "MiniHexFloor")
                mini_hex_count += 1

    unreal.log(f"  4A: Mini arena shell + hex floor ({mini_hex_count} tiles)")

    # --- 4B: Mini Walls ---
    # Side walls (long sides)
    for y_side in [-1, 1]:
        spawn_mesh(f"MiniArena_SideWall_{y_side}",
            unreal.Vector(mx, my + y_side * MINI_HALF_W, mz + MINI_WALL_H / 2),
            unreal.Vector(MINI_HALF_L / 50, 0.1, MINI_WALL_H / 100),
            "Cube", "MiniWall")

    # End walls (behind goals, partial height for open feel)
    for x_side in [-1, 1]:
        # Left section
        spawn_mesh(f"MiniArena_EndWall_{x_side}_L",
            unreal.Vector(mx + x_side * MINI_HALF_L, my - MINI_HALF_W * 0.6, mz + MINI_WALL_H / 2),
            unreal.Vector(0.1, MINI_HALF_W * 0.4 / 50, MINI_WALL_H / 100),
            "Cube", "MiniWall")
        # Right section
        spawn_mesh(f"MiniArena_EndWall_{x_side}_R",
            unreal.Vector(mx + x_side * MINI_HALF_L, my + MINI_HALF_W * 0.6, mz + MINI_WALL_H / 2),
            unreal.Vector(0.1, MINI_HALF_W * 0.4 / 50, MINI_WALL_H / 100),
            "Cube", "MiniWall")

    # Force field barriers on walls (cyan glow)
    for y_side in [-1, 1]:
        for i in range(4):
            x_off = mx + (i - 1.5) * (MINI_HALF_L * 0.5)
            spawn_mesh(f"MiniArena_ForceField_{y_side}_{i}",
                unreal.Vector(x_off, my + y_side * (MINI_HALF_W - 5), mz + MINI_WALL_H * 0.6),
                unreal.Vector(2.5, 0.05, 2.0),
                "Cube", "MiniForceField")
            spawn_light(f"MiniArena_FFGlow_{y_side}_{i}",
                unreal.Vector(x_off, my + y_side * (MINI_HALF_W - 20), mz + MINI_WALL_H * 0.6),
                3000.0, 200.0, PLANET_ATMO)

    unreal.log("  4B: Mini walls + force fields placed")

    # --- 4C: Mini Goals ---
    # Home goal (negative X end)
    spawn_bp("MiniArena_GoalHome", "BP_Goal",
        unreal.Vector(mx - MINI_HALF_L + 50, my, mz + 100),
        tag="MiniGoalHome")
    spawn_mesh("MiniArena_GoalFrame_Home",
        unreal.Vector(mx - MINI_HALF_L + 30, my, mz + 120),
        unreal.Vector(0.2, 4, 2.5),
        "Cube", "MiniGoalFrame")
    # Home goal glow (blue)
    spawn_light("MiniArena_GoalGlow_Home",
        unreal.Vector(mx - MINI_HALF_L + 60, my, mz + 120),
        6000.0, 400.0, (0.1, 0.3, 1.0))

    # Away goal (positive X end)
    spawn_bp("MiniArena_GoalAway", "BP_GoalHome",
        unreal.Vector(mx + MINI_HALF_L - 50, my, mz + 100),
        tag="MiniGoalAway")
    spawn_mesh("MiniArena_GoalFrame_Away",
        unreal.Vector(mx + MINI_HALF_L - 30, my, mz + 120),
        unreal.Vector(0.2, 4, 2.5),
        "Cube", "MiniGoalFrame")
    # Away goal glow (orange)
    spawn_light("MiniArena_GoalGlow_Away",
        unreal.Vector(mx + MINI_HALF_L - 60, my, mz + 120),
        6000.0, 400.0, NEBULA_ORANGE)

    unreal.log("  4C: Mini goals placed (Home blue / Away orange)")

    # --- 4D: Ball Spawn + Boost Pads ---
    spawn_bp("MiniArena_BallSpawn", "BP_ZDriftBall",
        unreal.Vector(mx, my, mz + 150),
        tag="MiniBall")

    # 4 boost pads (one per quadrant)
    for xm in [-1, 1]:
        for ym in [-1, 1]:
            spawn_bp(f"MiniArena_Boost_{xm}_{ym}", "BP_BoostPad",
                unreal.Vector(mx + xm * MINI_HALF_L * 0.5, my + ym * MINI_HALF_W * 0.4, mz + 5),
                tag="MiniBoost")

    # Center boost
    spawn_bp("MiniArena_Boost_Center", "BP_BoostPad",
        unreal.Vector(mx, my, mz + 5),
        tag="MiniBoost")

    unreal.log("  4D: Ball spawn + 5 boost pads placed")

    # --- 4E: 2v2 Player Spawns ---
    for i, y_off in enumerate([-250, 250]):
        try:
            sp = editor.spawn_actor_from_class(unreal.PlayerStart,
                unreal.Vector(mx - MINI_HALF_L * 0.4, my + y_off, mz + 50))
            if sp:
                sp.set_actor_label(f"MiniSpawn_TeamHome_2v2_{i}")
                sp.tags.append("TeamHome")
                sp.tags.append("Mode_2v2")
                sp.tags.append("MiniArena")
                sp.set_actor_rotation(unreal.Rotator(0, 0, 0), False)
        except:
            pass

    for i, y_off in enumerate([-250, 250]):
        try:
            sp = editor.spawn_actor_from_class(unreal.PlayerStart,
                unreal.Vector(mx + MINI_HALF_L * 0.4, my + y_off, mz + 50))
            if sp:
                sp.set_actor_label(f"MiniSpawn_TeamAway_2v2_{i}")
                sp.tags.append("TeamAway")
                sp.tags.append("Mode_2v2")
                sp.tags.append("MiniArena")
                sp.set_actor_rotation(unreal.Rotator(0, 180, 0), False)
        except:
            pass

    # Mini spectator spot
    try:
        spec = editor.spawn_actor_from_class(unreal.PlayerStart,
            unreal.Vector(mx, my + MINI_HALF_W + 200, mz + 250))
        if spec:
            spec.set_actor_label("MiniSpawn_Spectator")
            spec.tags.append("Spectator")
            spec.tags.append("MiniArena")
    except:
        pass

    unreal.log("  4E: 2v2 spawns placed (2 per team + spectator)")

    # --- 4F: Mini Lighting + Signage ---
    # Ceiling lights
    for x_off in range(int(mx - MINI_HALF_L + 400), int(mx + MINI_HALF_L - 400), 500):
        spawn_light(f"MiniArena_CeilingLight_{x_off}",
            unreal.Vector(x_off, my, mz + MINI_CANOPY_HEIGHT - 20),
            4000.0, 600.0, (1.0, 0.95, 0.9))

    # Team color strips along edges
    for x_off in range(int(mx - MINI_HALF_L + 200), int(mx), 300):
        spawn_light(f"MiniArena_TeamBlue_{x_off}",
            unreal.Vector(x_off, my, mz + 10),
            1500.0, 200.0, (0.1, 0.3, 1.0))
    for x_off in range(int(mx), int(mx + MINI_HALF_L - 200), 300):
        spawn_light(f"MiniArena_TeamOrange_{x_off}",
            unreal.Vector(x_off, my, mz + 10),
            1500.0, 200.0, NEBULA_ORANGE)

    # "2v2 DRIFTBALL" entrance sign
    spawn_mesh("MiniArena_Sign",
        unreal.Vector(mx, my + MINI_HALF_W + 100, mz + 200),
        unreal.Vector(4, 0.3, 1.0),
        "Cube", "MiniArenaSign")
    spawn_light("MiniArena_SignGlow",
        unreal.Vector(mx, my + MINI_HALF_W + 110, mz + 200),
        5000.0, 300.0, PLANET_ATMO)

    # Mini scoreboard above center
    spawn_mesh("MiniArena_Scoreboard",
        unreal.Vector(mx, my, mz + MINI_CANOPY_HEIGHT - 50),
        unreal.Vector(3, 1.5, 0.8),
        "Cube", "MiniScoreboard")

    # Canopy frame (simple 4-post roof)
    for xm in [-1, 1]:
        for ym in [-1, 1]:
            spawn_mesh(f"MiniArena_Pillar_{xm}_{ym}",
                unreal.Vector(mx + xm * (MINI_HALF_L - 100), my + ym * (MINI_HALF_W - 100), mz + MINI_CANOPY_HEIGHT / 2),
                unreal.Vector(0.3, 0.3, MINI_CANOPY_HEIGHT / 100),
                "Cylinder", "MiniCanopyPillar")
    # Roof
    spawn_mesh("MiniArena_Roof",
        unreal.Vector(mx, my, mz + MINI_CANOPY_HEIGHT),
        unreal.Vector(MINI_HALF_L / 50, MINI_HALF_W / 50, 0.1),
        "Cube", "MiniCanopyRoof")

    unreal.log("  4F: Mini lighting + signage + scoreboard placed")

    unreal.log("")
    unreal.log("  2v2 MINI ARENA COMPLETE (6 sub-sections)")
    unreal.log("")


# ================================================================
#  MAIN BUILDER
# ================================================================

def build_all():
    unreal.log("")
    unreal.log("*" * 60)
    unreal.log("  ORIONREMAKE ARENA BUILDER")
    unreal.log("  Null Meridian Interactive - Comp Build")
    unreal.log("  OD Exact Copy + NEW ARENAS + STORMS FARM + 2v2 MINI")
    unreal.log("*" * 60)
    unreal.log("")

    build_og_arena()       # Section 1: OG ARES competitive arena
    build_new_arenas()     # Section 2: NEW ARENAS with Anvil
    build_storms_farm()    # Section 3: STORMS FARM secret
    build_mini_arena()     # Section 4: 2v2 Mini Driftball (behind spawn)

    unreal.log("")
    unreal.log("*" * 60)
    unreal.log("  ALL SECTIONS COMPLETE")
    unreal.log("*" * 60)
    unreal.log("")
    unreal.log("SUMMARY:")
    unreal.log("  Section 1 - OG Arena: 15 sub-sections")
    unreal.log("    Arena shell (SM_ArenaFull_4m_01a, SM_TKB_Arena4v4)")
    unreal.log("    Hex tile floor, Makotoo zone layout")
    unreal.log("    Walls + force fields (BP_ForceFieldA-F)")
    unreal.log("    Goals (BP_Goal, BP_GoalHome)")
    unreal.log("    14 boost pads, 7 shields")
    unreal.log("    Hex canopy ceiling")
    unreal.log("    Full OD lighting (hex BPs, pillars, posts, tubes)")
    unreal.log("    OG Nebula skybox (BP_Skybox)")
    unreal.log("    Scoreboard (BP_ScoreboardA + sideboards)")
    unreal.log("    Ball system (BP_ZDriftBall + renderer + spawner)")
    unreal.log("    4v4 spawns + spectator")
    unreal.log("    Arena kiosks + ranked terminal")
    unreal.log("    Wall edge glow strips")
    unreal.log("")
    unreal.log("  Section 2 - NEW ARENAS: 7 sub-sections")
    unreal.log("    Anvil (massive structure overhead)")
    unreal.log("    New arena hex floor")
    unreal.log("    Yasaifex-style (red/blue split + dome)")
    unreal.log("    Ender-style (green/purple hull)")
    unreal.log("    Community slot (Z-Drift Lab style)")
    unreal.log("    Shared lighting + skybox")
    unreal.log("    Commentator box (Spark + Crankshaft with mics)")
    unreal.log("")
    unreal.log("  Section 3 - STORMS FARM: 6 sub-sections")
    unreal.log("    Entrance arch (STORMS FARM sign, hazard striping)")
    unreal.log("    Rocky terrain (brown asteroid body)")
    unreal.log("    Red glowing barrier fences (16 segments)")
    unreal.log("    Robot NPC (A2 body, orange heartcore)")
    unreal.log("    Farm objects (poles, dishes, crates)")
    unreal.log("    Beacon + ambient lighting")
    unreal.log("")
    unreal.log("  Section 4 - 2v2 MINI ARENA: 6 sub-sections")
    unreal.log("    Mini arena shell (scaled-down Driftball court)")
    unreal.log("    Mini hex floor")
    unreal.log("    Mini goals (2 goals, smaller)")
    unreal.log("    Mini walls + barriers")
    unreal.log("    2v2 spawns (2 per team)")
    unreal.log("    Mini lighting + signage")
    unreal.log("")
    unreal.log("ACTUAL OD ASSETS REFERENCED:")
    unreal.log("  SM_ArenaFull_4m_01a, SM_TKB_Arena4v4")
    unreal.log("  SM_TKB_Arena4v4_BridgesA, _FrameworkA, _GoalLineA")
    unreal.log("  SM_Hex_1m, SM_Hex_1m_01a")
    unreal.log("  SM_ArenaForceFieldC/D/E/F2")
    unreal.log("  GoalA/C/D, GoalStaticMesh")
    unreal.log("  SM_TKB_ArenaBoostLargeA, SM_TKB_ArenaBoostSmallA")
    unreal.log("  SM_TKB_ArenaShieldA/B/C3")
    unreal.log("  SM_SkySphere_225")
    unreal.log("  BP_Goal, BP_GoalHome")
    unreal.log("  BP_ForceFieldA-F, BP_ArenaWall, BP_HalfArenaWall")
    unreal.log("  BP_ZDriftBall, BP_ZDriftBallRenderer, BP_ZDriftBallSpawner")
    unreal.log("  BP_ScoreboardA, BP_ScoreboardA_Sideboard")
    unreal.log("  BP_Skybox (OG Nebula)")
    unreal.log("  BP_LF_TKB_Hex_08m_01, _12m_01, _HF_Blue/Orange/Cool")
    unreal.log("  BP_LF_TKB_CeilingLight_01a, DetailPillar_01a/02a")
    unreal.log("  BP_LF_TKB_Light_Post_01_Warm, Tube_01")
    unreal.log("  BP_ArenaSettingsKiosk, BP_DriftballControlPanel")
    unreal.log("  BP_ArenaModerationPanel, BP_DriftballMatchmaker_Kiosk")
    unreal.log("")
    unreal.log("NOTE: If OD assets are not imported yet, placeholders")
    unreal.log("spawn with correct names and tags for later replacement.")
    unreal.log("Import OD meshes to /Game/Driftball/Meshes/ and")
    unreal.log("/Game/Environment/Meshes/ then re-run this script.")


build_all()
