"""
OrionRemake Arena Builder - OD Comp Build Style
Run in UE5: Tools > Execute Python Script > select this file
Compatible with UE 5.9 Python API
"""

import unreal
import math

editor = unreal.EditorLevelLibrary

ARENA_LENGTH = 5000.0
ARENA_WIDTH = 3000.0
WALL_HEIGHT = 200.0
RAIL_HEIGHT = 350.0
LAMP_HEIGHT = 600.0
GOAL_WIDTH = 350.0
GOAL_HEIGHT = 400.0
GOAL_DEPTH = 120.0
WALL_THICK = 30.0


def spawn_mesh(name, location, scale, mesh_path="/Engine/BasicShapes/Cube", tag=""):
    try:
        actor = editor.spawn_actor_from_class(unreal.StaticMeshActor, location)
        if not actor:
            unreal.log_warning(f"Failed to spawn: {name}")
            return None
        actor.set_actor_label(name)
        mesh_comp = actor.static_mesh_component
        mesh_asset = unreal.EditorAssetLibrary.load_asset(mesh_path)
        if mesh_asset:
            mesh_comp.set_static_mesh(mesh_asset)
        actor.set_actor_scale3d(scale)
        if tag:
            actor.tags.append(tag)
        return actor
    except Exception as e:
        unreal.log_warning(f"Error spawning {name}: {e}")
        return None


def build_arena():
    unreal.log("=== Building OrionRemake Comp Arena ===")

    half_l = ARENA_LENGTH / 2.0
    half_w = ARENA_WIDTH / 2.0
    cube = "/Engine/BasicShapes/Cube"
    cyl = "/Engine/BasicShapes/Cylinder"

    # ==================== FLOOR ====================
    spawn_mesh("Arena_Floor",
        unreal.Vector(0, 0, -10),
        unreal.Vector(ARENA_LENGTH / 100, ARENA_WIDTH / 100, 0.2),
        cube, "Floor")
    unreal.log("1/12 Floor placed")

    # ==================== CENTER LINE ====================
    spawn_mesh("Center_Line",
        unreal.Vector(0, 0, 1),
        unreal.Vector(0.03, ARENA_WIDTH / 100 - 0.5, 0.015),
        cube, "CenterLine")

    # Center circle (36 segments)
    radius = 350.0
    for i in range(36):
        a1 = (2 * math.pi * i) / 36
        a2 = (2 * math.pi * (i + 1)) / 36
        mid = (a1 + a2) / 2.0
        x = radius * math.cos(mid)
        y = radius * math.sin(mid)
        seg_len = 2 * radius * math.sin(math.pi / 36)
        seg = spawn_mesh(f"Circle_{i}",
            unreal.Vector(x, y, 1),
            unreal.Vector(seg_len / 100, 0.03, 0.012),
            cube)
        if seg:
            seg.set_actor_rotation(unreal.Rotator(0, math.degrees(mid + math.pi / 2), 0), False)

    unreal.log("2/12 Center markings placed")

    # ==================== WALLS ====================
    # Side walls
    for label, y_pos in [("Right", half_w), ("Left", -half_w)]:
        spawn_mesh(f"Wall_{label}",
            unreal.Vector(0, y_pos, WALL_HEIGHT / 2),
            unreal.Vector(ARENA_LENGTH / 100, WALL_THICK / 100, WALL_HEIGHT / 100),
            cube, "Wall")
        # Cyan glow strip on top
        spawn_mesh(f"Wall_{label}_Strip",
            unreal.Vector(0, y_pos, WALL_HEIGHT + 5),
            unreal.Vector(ARENA_LENGTH / 100, (WALL_THICK + 10) / 100, 0.08),
            cube, "GlowStrip")
        # Railing
        spawn_mesh(f"Wall_{label}_Rail",
            unreal.Vector(0, y_pos, RAIL_HEIGHT),
            unreal.Vector(ARENA_LENGTH / 100, 0.08, 0.05),
            cube, "Rail")

    # Back walls
    for label, x_pos in [("A", half_l), ("B", -half_l)]:
        spawn_mesh(f"Wall_Back_{label}",
            unreal.Vector(x_pos, 0, WALL_HEIGHT / 2),
            unreal.Vector(WALL_THICK / 100, ARENA_WIDTH / 100, WALL_HEIGHT / 100),
            cube, "Wall")
        spawn_mesh(f"Wall_Back_{label}_Strip",
            unreal.Vector(x_pos, 0, WALL_HEIGHT + 5),
            unreal.Vector((WALL_THICK + 10) / 100, ARENA_WIDTH / 100, 0.08),
            cube, "GlowStrip")

    unreal.log("3/12 Walls + railings placed")

    # ==================== STADIUM PLATFORMS ====================
    offset = 300.0
    plat_h = 100.0
    plat_d = 500.0

    for label, y_pos in [("Right", half_w + offset), ("Left", -half_w - offset)]:
        spawn_mesh(f"Platform_{label}",
            unreal.Vector(0, y_pos, plat_h / 2),
            unreal.Vector(ARENA_LENGTH / 100 + 2, plat_d / 100, plat_h / 100),
            cube, "Platform")
        spawn_mesh(f"Canopy_{label}",
            unreal.Vector(0, y_pos, 500),
            unreal.Vector(ARENA_LENGTH / 100 + 2, plat_d / 100, 0.15),
            cube, "Canopy")
        inner_y = y_pos + (-plat_d / 2 if y_pos > 0 else plat_d / 2)
        spawn_mesh(f"AccentBar_{label}",
            unreal.Vector(0, inner_y, 505),
            unreal.Vector(ARENA_LENGTH / 100 + 2, 0.1, 0.06),
            cube, "AccentBar")

    unreal.log("4/12 Stadium structures placed")

    # ==================== LAMP POSTS ====================
    spacing = 500.0
    num = int(ARENA_LENGTH / spacing)
    lamp_count = 0

    for side_y in [half_w + 50, -half_w - 50]:
        for i in range(num + 1):
            x = -half_l + i * spacing
            # Post
            spawn_mesh(f"LampPost_{lamp_count}",
                unreal.Vector(x, side_y, LAMP_HEIGHT / 2),
                unreal.Vector(0.08, 0.08, LAMP_HEIGHT / 100),
                cyl, "LampPost")
            # Arm
            spawn_mesh(f"LampArm_{lamp_count}",
                unreal.Vector(x, side_y + (100 if side_y < 0 else -100), LAMP_HEIGHT),
                unreal.Vector(0.05, 1.0, 0.05),
                cube, "LampArm")
            # Light
            try:
                light = editor.spawn_actor_from_class(unreal.PointLight,
                    unreal.Vector(x, side_y + (80 if side_y < 0 else -80), LAMP_HEIGHT - 10))
                if light:
                    light.set_actor_label(f"LampLight_{lamp_count}")
                    pl = light.get_component_by_class(unreal.PointLightComponent)
                    if pl:
                        pl.set_intensity(8000.0)
                        pl.set_attenuation_radius(1200.0)
            except:
                pass
            lamp_count += 1

    unreal.log(f"5/12 Lamp posts placed ({lamp_count} total)")

    # ==================== GOALS ====================
    for side, x_sign, label in [("A", 1, "GoalA"), ("B", -1, "GoalB")]:
        gx = x_sign * (half_l - 15)
        # Pillars
        spawn_mesh(f"{label}_PillarL",
            unreal.Vector(gx, -GOAL_WIDTH / 2, GOAL_HEIGHT / 2),
            unreal.Vector(GOAL_DEPTH / 100, 0.3, GOAL_HEIGHT / 100),
            cube, label)
        spawn_mesh(f"{label}_PillarR",
            unreal.Vector(gx, GOAL_WIDTH / 2, GOAL_HEIGHT / 2),
            unreal.Vector(GOAL_DEPTH / 100, 0.3, GOAL_HEIGHT / 100),
            cube, label)
        # Top bar
        spawn_mesh(f"{label}_Top",
            unreal.Vector(gx, 0, GOAL_HEIGHT),
            unreal.Vector(GOAL_DEPTH / 100, (GOAL_WIDTH + 30) / 100, 0.3),
            cube, label)
        # Fill (goal target)
        spawn_mesh(f"{label}_Fill",
            unreal.Vector(gx, 0, GOAL_HEIGHT / 2),
            unreal.Vector(0.1, GOAL_WIDTH / 100 - 0.2, GOAL_HEIGHT / 100 - 0.2),
            cube, label)
        # Glow borders
        spawn_mesh(f"{label}_GlowL",
            unreal.Vector(gx, -GOAL_WIDTH / 2 - 5, GOAL_HEIGHT / 2),
            unreal.Vector(GOAL_DEPTH / 100 + 0.1, 0.08, GOAL_HEIGHT / 100 + 0.15),
            cube, "GoalGlow")
        spawn_mesh(f"{label}_GlowR",
            unreal.Vector(gx, GOAL_WIDTH / 2 + 5, GOAL_HEIGHT / 2),
            unreal.Vector(GOAL_DEPTH / 100 + 0.1, 0.08, GOAL_HEIGHT / 100 + 0.15),
            cube, "GoalGlow")
        spawn_mesh(f"{label}_GlowTop",
            unreal.Vector(gx, 0, GOAL_HEIGHT + 10),
            unreal.Vector(GOAL_DEPTH / 100 + 0.1, (GOAL_WIDTH + 30) / 100, 0.08),
            cube, "GoalGlow")

    unreal.log("6/12 Portal goals placed")

    # ==================== BOOST PADS ====================
    boosts = [
        (half_l * 0.5, -half_w * 0.4),
        (half_l * 0.5, half_w * 0.4),
        (0, -half_w * 0.6),
        (0, half_w * 0.6),
        (-half_l * 0.5, -half_w * 0.4),
        (-half_l * 0.5, half_w * 0.4),
    ]
    for i, (bx, by) in enumerate(boosts):
        spawn_mesh(f"Boost_Base_{i}",
            unreal.Vector(bx, by, 15),
            unreal.Vector(0.6, 0.6, 0.3),
            cube, "BoostPad")
        spawn_mesh(f"Boost_Pad_{i}",
            unreal.Vector(bx, by, 35),
            unreal.Vector(1.2, 0.8, 0.08),
            cube, "BoostPad")

    unreal.log("7/12 Boost pads placed")

    # ==================== SPAWNS ====================
    for i, y_off in enumerate([-500, -170, 170, 500]):
        try:
            sp = editor.spawn_actor_from_class(unreal.PlayerStart,
                unreal.Vector(half_l * 0.25, y_off, 50))
            if sp:
                sp.set_actor_label(f"Spawn_TeamA_{i}")
                sp.tags.append("TeamA")
                sp.set_actor_rotation(unreal.Rotator(0, 180, 0), False)
        except:
            pass

    for i, y_off in enumerate([-500, -170, 170, 500]):
        try:
            sp = editor.spawn_actor_from_class(unreal.PlayerStart,
                unreal.Vector(-half_l * 0.25, y_off, 50))
            if sp:
                sp.set_actor_label(f"Spawn_TeamB_{i}")
                sp.tags.append("TeamB")
        except:
            pass

    try:
        bs = editor.spawn_actor_from_class(unreal.TargetPoint, unreal.Vector(0, 0, 200))
        if bs:
            bs.set_actor_label("BallSpawn_Center")
            bs.tags.append("BallSpawn")
    except:
        pass

    unreal.log("8/12 Spawns placed")

    # ==================== STATION KIOSK ====================
    sx = half_l + 500
    spawn_mesh("Station_Body",
        unreal.Vector(sx, 0, 150),
        unreal.Vector(1.5, 2.5, 3.0),
        cube, "Station")
    spawn_mesh("Station_Screen",
        unreal.Vector(sx - 80, 0, 200),
        unreal.Vector(0.05, 2.0, 2.0),
        cube, "StationScreen")
    spawn_mesh("Station_HeaderBar",
        unreal.Vector(sx - 85, 0, 310),
        unreal.Vector(0.03, 2.0, 0.08),
        cube, "StationAccent")
    spawn_mesh("Station_TrimBar",
        unreal.Vector(sx - 85, 0, 100),
        unreal.Vector(0.03, 2.1, 0.05),
        cube, "StationAccent")

    unreal.log("9/12 Station kiosk placed")

    # ==================== LIGHTING ====================
    try:
        sun = editor.spawn_actor_from_class(unreal.DirectionalLight, unreal.Vector(0, 0, 2000))
        if sun:
            sun.set_actor_label("Arena_Sun")
            sun.set_actor_rotation(unreal.Rotator(-50, 20, 0), False)
            dl = sun.get_component_by_class(unreal.DirectionalLightComponent)
            if dl:
                dl.set_intensity(4.0)
    except:
        pass

    for name, pos in [
        ("GoalA_Light", unreal.Vector(half_l - 50, 0, GOAL_HEIGHT / 2)),
        ("GoalB_Light", unreal.Vector(-half_l + 50, 0, GOAL_HEIGHT / 2))
    ]:
        try:
            gl = editor.spawn_actor_from_class(unreal.PointLight, pos)
            if gl:
                gl.set_actor_label(name)
                gpl = gl.get_component_by_class(unreal.PointLightComponent)
                if gpl:
                    gpl.set_intensity(20000.0)
                    gpl.set_attenuation_radius(800.0)
        except:
            pass

    unreal.log("10/12 Lighting placed")

    # ==================== SKY ====================
    try:
        sky_atmo = editor.spawn_actor_from_class(unreal.SkyAtmosphere, unreal.Vector(0, 0, 0))
        if sky_atmo:
            sky_atmo.set_actor_label("SkyAtmosphere")
    except:
        pass

    try:
        sky_light = editor.spawn_actor_from_class(unreal.SkyLight, unreal.Vector(0, 0, 500))
        if sky_light:
            sky_light.set_actor_label("SkyLight")
    except:
        pass

    try:
        fog = editor.spawn_actor_from_class(unreal.ExponentialHeightFog, unreal.Vector(0, 0, 50))
        if fog:
            fog.set_actor_label("AtmoFog")
    except:
        pass

    unreal.log("11/12 Sky placed")

    # ==================== SCOREBOARD ====================
    spawn_mesh("Scoreboard",
        unreal.Vector(0, 0, LAMP_HEIGHT + 100),
        unreal.Vector(5.0, 1.5, 0.8),
        cube, "Scoreboard")
    spawn_mesh("Scoreboard_Screen",
        unreal.Vector(0, 0, LAMP_HEIGHT + 100),
        unreal.Vector(4.8, 0.05, 0.6),
        cube, "ScoreboardScreen")

    unreal.log("12/12 Scoreboard placed")

    unreal.log("")
    unreal.log("====================================")
    unreal.log("  OrionRemake Comp Arena - COMPLETE")
    unreal.log("====================================")
    unreal.log("50m x 30m arena, 4v4 spawns, 6 boost pads")
    unreal.log("Portal goals (A/B), lamp posts, station kiosk")
    unreal.log("")
    unreal.log("NOTE: All meshes are default white/gray.")
    unreal.log("To color them like OD:")
    unreal.log("  - Select GlowStrip actors > change material to cyan emissive")
    unreal.log("  - Select AccentBar actors > change material to magenta emissive")
    unreal.log("  - Select GoalA_Fill > cyan emissive material")
    unreal.log("  - Select GoalB_Fill > magenta emissive material")
    unreal.log("  - Select Boost_Pad actors > gold/orange material")


build_arena()
