"""
OrionRemake Arena Builder Script
Run this in UE5: Tools > Execute Python Script > select this file
Builds the full Classic 4v4 Arena with floor, walls, goals, spawns, station, lighting, skybox
"""

import unreal

editor = unreal.EditorLevelLibrary
mesh_lib = unreal.EditorAssetLibrary

# ========== ARENA DIMENSIONS (Classic 4v4) ==========
ARENA_LENGTH = 4000.0   # cm (40m long)
ARENA_WIDTH = 2400.0    # cm (24m wide)
ARENA_HEIGHT = 800.0    # cm (8m walls)
WALL_THICKNESS = 40.0
GOAL_WIDTH = 300.0
GOAL_HEIGHT = 300.0
GOAL_DEPTH = 100.0

# ========== MATERIALS ==========
FLOOR_COLOR = unreal.LinearColor(0.05, 0.08, 0.15, 1.0)   # dark navy
WALL_COLOR = unreal.LinearColor(0.1, 0.05, 0.2, 1.0)      # dark purple
GOAL_A_COLOR = unreal.LinearColor(0.0, 0.7, 0.85, 1.0)    # cyan (team A)
GOAL_B_COLOR = unreal.LinearColor(0.55, 0.36, 0.96, 1.0)  # purple (team B)
LINE_COLOR = unreal.LinearColor(0.0, 0.9, 1.0, 0.5)       # cyan glow lines

def spawn_cube(name, location, scale, color=None, tag=""):
    actor = editor.spawn_actor_from_class(unreal.StaticMeshActor, location)
    actor.set_actor_label(name)

    mesh_comp = actor.static_mesh_component
    cube_mesh = unreal.EditorAssetLibrary.load_asset("/Engine/BasicShapes/Cube")
    if cube_mesh:
        mesh_comp.set_static_mesh(cube_mesh)

    actor.set_actor_scale3d(scale)

    if color:
        mat_inst = unreal.MaterialInstanceDynamic.create(
            unreal.EditorAssetLibrary.load_asset("/Engine/BasicShapes/BasicShapeMaterial"),
            actor
        )
        if mat_inst:
            mat_inst.set_vector_parameter_value("Color", color)
            mesh_comp.set_material(0, mat_inst)

    if tag:
        actor.tags.append(tag)

    return actor

def build_arena():
    unreal.log("=== Building OrionRemake Classic 4v4 Arena ===")

    half_l = ARENA_LENGTH / 2.0
    half_w = ARENA_WIDTH / 2.0

    # ---------- FLOOR ----------
    floor = spawn_cube(
        "Arena_Floor",
        unreal.Vector(0, 0, -20),
        unreal.Vector(ARENA_LENGTH / 100, ARENA_WIDTH / 100, 0.4),
        FLOOR_COLOR,
        "Floor"
    )
    unreal.log("Floor placed")

    # ---------- WALLS ----------
    # Back wall (behind goal A, +X side)
    spawn_cube("Wall_Back_A",
        unreal.Vector(half_l + WALL_THICKNESS/2, 0, ARENA_HEIGHT/2),
        unreal.Vector(WALL_THICKNESS/100, ARENA_WIDTH/100, ARENA_HEIGHT/100),
        WALL_COLOR, "Wall")

    # Back wall (behind goal B, -X side)
    spawn_cube("Wall_Back_B",
        unreal.Vector(-half_l - WALL_THICKNESS/2, 0, ARENA_HEIGHT/2),
        unreal.Vector(WALL_THICKNESS/100, ARENA_WIDTH/100, ARENA_HEIGHT/100),
        WALL_COLOR, "Wall")

    # Side wall (+Y)
    spawn_cube("Wall_Side_Right",
        unreal.Vector(0, half_w + WALL_THICKNESS/2, ARENA_HEIGHT/2),
        unreal.Vector(ARENA_LENGTH/100, WALL_THICKNESS/100, ARENA_HEIGHT/100),
        WALL_COLOR, "Wall")

    # Side wall (-Y)
    spawn_cube("Wall_Side_Left",
        unreal.Vector(0, -half_w - WALL_THICKNESS/2, ARENA_HEIGHT/2),
        unreal.Vector(ARENA_LENGTH/100, WALL_THICKNESS/100, ARENA_HEIGHT/100),
        WALL_COLOR, "Wall")

    unreal.log("Walls placed")

    # ---------- GOALS ----------
    # Goal A (cyan, +X end)
    goal_a = spawn_cube("Goal_A",
        unreal.Vector(half_l - GOAL_DEPTH/2, 0, GOAL_HEIGHT/2),
        unreal.Vector(GOAL_DEPTH/100, GOAL_WIDTH/100, GOAL_HEIGHT/100),
        GOAL_A_COLOR, "GoalA")

    # Goal B (purple, -X end)
    goal_b = spawn_cube("Goal_B",
        unreal.Vector(-half_l + GOAL_DEPTH/2, 0, GOAL_HEIGHT/2),
        unreal.Vector(GOAL_DEPTH/100, GOAL_WIDTH/100, GOAL_HEIGHT/100),
        GOAL_B_COLOR, "GoalB")

    unreal.log("Goals placed")

    # ---------- CENTER LINE ----------
    spawn_cube("Center_Line",
        unreal.Vector(0, 0, 1),
        unreal.Vector(0.05, ARENA_WIDTH/100, 0.02),
        LINE_COLOR, "CenterLine")

    # ---------- CENTER CIRCLE (approximated with thin ring segments) ----------
    import math
    circle_radius = 300.0
    segments = 32
    for i in range(segments):
        angle = (2 * math.pi * i) / segments
        next_angle = (2 * math.pi * (i + 1)) / segments
        mid_angle = (angle + next_angle) / 2.0
        x = circle_radius * math.cos(mid_angle)
        y = circle_radius * math.sin(mid_angle)
        seg_len = 2 * circle_radius * math.sin(math.pi / segments)

        seg = spawn_cube(f"Circle_Seg_{i}",
            unreal.Vector(x, y, 1.5),
            unreal.Vector(seg_len/100, 0.04, 0.015),
            LINE_COLOR)

        rot = unreal.Rotator(0, math.degrees(mid_angle + math.pi/2), 0)
        seg.set_actor_rotation(rot, False)

    unreal.log("Center markings placed")

    # ---------- BALL SPAWN POINT ----------
    ball_spawn = editor.spawn_actor_from_class(unreal.TargetPoint, unreal.Vector(0, 0, 150))
    ball_spawn.set_actor_label("BallSpawn")
    ball_spawn.tags.append("BallSpawn")

    # ---------- PLAYER SPAWNS (4v4) ----------
    # Team A spawns (+X side)
    team_a_x = half_l * 0.3
    team_a_positions = [
        unreal.Vector(team_a_x, -450, 100),
        unreal.Vector(team_a_x, -150, 100),
        unreal.Vector(team_a_x, 150, 100),
        unreal.Vector(team_a_x, 450, 100),
    ]
    for i, pos in enumerate(team_a_positions):
        sp = editor.spawn_actor_from_class(unreal.PlayerStart, pos)
        sp.set_actor_label(f"Spawn_TeamA_{i}")
        sp.tags.append("TeamA")
        sp.set_actor_rotation(unreal.Rotator(0, 180, 0), False)

    # Team B spawns (-X side)
    team_b_x = -half_l * 0.3
    team_b_positions = [
        unreal.Vector(team_b_x, -450, 100),
        unreal.Vector(team_b_x, -150, 100),
        unreal.Vector(team_b_x, 150, 100),
        unreal.Vector(team_b_x, 450, 100),
    ]
    for i, pos in enumerate(team_b_positions):
        sp = editor.spawn_actor_from_class(unreal.PlayerStart, pos)
        sp.set_actor_label(f"Spawn_TeamB_{i}")
        sp.tags.append("TeamB")

    unreal.log("Spawns placed (4 per team)")

    # ---------- BOOST PADS (6 total) ----------
    boost_positions = [
        unreal.Vector(half_l * 0.6, -half_w * 0.5, 5),
        unreal.Vector(half_l * 0.6, half_w * 0.5, 5),
        unreal.Vector(0, -half_w * 0.7, 5),
        unreal.Vector(0, half_w * 0.7, 5),
        unreal.Vector(-half_l * 0.6, -half_w * 0.5, 5),
        unreal.Vector(-half_l * 0.6, half_w * 0.5, 5),
    ]
    for i, pos in enumerate(boost_positions):
        pad = spawn_cube(f"BoostPad_{i}", pos,
            unreal.Vector(1.5, 1.5, 0.1),
            unreal.LinearColor(0.0, 1.0, 0.5, 1.0), "BoostPad")

    unreal.log("Boost pads placed")

    # ---------- STATION KIOSK (lobby area, behind Team A goal) ----------
    station_pos = unreal.Vector(half_l + 400, 0, 0)
    station = spawn_cube("Station_Kiosk",
        station_pos,
        unreal.Vector(2.0, 1.5, 3.0),
        unreal.LinearColor(0.05, 0.1, 0.2, 1.0), "Station")

    # Station screen (front face)
    screen = spawn_cube("Station_Screen",
        unreal.Vector(half_l + 300, 0, 200),
        unreal.Vector(0.05, 1.2, 1.5),
        unreal.LinearColor(0.0, 0.1, 0.2, 1.0), "StationScreen")

    unreal.log("Station kiosk placed")

    # ---------- LIGHTING ----------
    # Directional light (sun)
    sun = editor.spawn_actor_from_class(unreal.DirectionalLight, unreal.Vector(0, 0, 1000))
    sun.set_actor_label("Sun")
    sun.set_actor_rotation(unreal.Rotator(-45, 30, 0), False)
    light_comp = sun.get_component_by_class(unreal.DirectionalLightComponent)
    if light_comp:
        light_comp.set_intensity(3.0)
        light_comp.set_light_color(unreal.LinearColor(0.9, 0.85, 1.0, 1.0))

    # Arena spotlights (4 corners, pointing down)
    spotlight_positions = [
        (unreal.Vector(half_l * 0.7, half_w * 0.7, ARENA_HEIGHT), "Spot_FrontRight"),
        (unreal.Vector(half_l * 0.7, -half_w * 0.7, ARENA_HEIGHT), "Spot_FrontLeft"),
        (unreal.Vector(-half_l * 0.7, half_w * 0.7, ARENA_HEIGHT), "Spot_BackRight"),
        (unreal.Vector(-half_l * 0.7, -half_w * 0.7, ARENA_HEIGHT), "Spot_BackLeft"),
    ]
    for pos, name in spotlight_positions:
        spot = editor.spawn_actor_from_class(unreal.PointLight, pos)
        spot.set_actor_label(name)
        pl = spot.get_component_by_class(unreal.PointLightComponent)
        if pl:
            pl.set_intensity(50000.0)
            pl.set_attenuation_radius(3000.0)
            pl.set_light_color(unreal.LinearColor(0.6, 0.5, 1.0, 1.0))

    unreal.log("Lighting placed")

    # ---------- SKY ----------
    # Sky sphere
    sky = editor.spawn_actor_from_class(unreal.StaticMeshActor, unreal.Vector(0, 0, 0))
    sky.set_actor_label("SkySphere")
    sky_mesh = unreal.EditorAssetLibrary.load_asset("/Engine/EngineSky/SM_SkySphere")
    if sky_mesh:
        sky.static_mesh_component.set_static_mesh(sky_mesh)
        sky.set_actor_scale3d(unreal.Vector(100, 100, 100))

    # Sky atmosphere
    sky_atmo = editor.spawn_actor_from_class(unreal.SkyAtmosphere, unreal.Vector(0, 0, 0))
    sky_atmo.set_actor_label("SkyAtmosphere")

    # Exponential height fog
    fog = editor.spawn_actor_from_class(unreal.ExponentialHeightFog, unreal.Vector(0, 0, 100))
    fog.set_actor_label("AtmoFog")

    unreal.log("Sky and atmosphere placed")

    # ---------- SCOREBOARD (floating text above center) ----------
    scoreboard = spawn_cube("Scoreboard_Mount",
        unreal.Vector(0, 0, ARENA_HEIGHT + 100),
        unreal.Vector(4.0, 1.0, 0.8),
        unreal.LinearColor(0.03, 0.05, 0.1, 1.0), "Scoreboard")

    unreal.log("=== Arena build complete! ===")
    unreal.log("Arena: 40m x 24m, 8m walls")
    unreal.log("Goals: Cyan (Team A, +X) and Purple (Team B, -X)")
    unreal.log("4 spawns per team, 6 boost pads, center line + circle")
    unreal.log("Station kiosk behind Team A goal")
    unreal.log("4 corner lights + sun + sky atmosphere")

# Run it
build_arena()
