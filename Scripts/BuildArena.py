"""
OrionRemake Arena Builder - OD Comp Build Style
Run in UE5: Tools > Execute Python Script > select this file

Replicates the OD comp build look:
- Light gray/white flat arena floor
- Low white walls with stadium railings
- Cyan/teal accent glow edges
- Purple/magenta accent bars
- Deep space starfield sky (purple nebula tones)
- Stadium-style lamp posts lining the perimeter
- Portal-style goal doors with cyan/magenta glow frames
- Orange/gold boost pads on pedestals
- Station kiosk area with dark sci-fi panels
"""

import unreal
import math

editor = unreal.EditorLevelLibrary

# ========== ARENA DIMENSIONS (Classic 4v4) ==========
ARENA_LENGTH = 5000.0    # 50m long
ARENA_WIDTH = 3000.0     # 30m wide
WALL_HEIGHT = 200.0      # low walls like OD
RAIL_HEIGHT = 350.0      # railing height
LAMP_HEIGHT = 600.0      # stadium lamps
GOAL_WIDTH = 350.0
GOAL_HEIGHT = 400.0
GOAL_DEPTH = 120.0
WALL_THICK = 30.0

# ========== COLORS (matched from OD comp build video) ==========
FLOOR_WHITE = unreal.LinearColor(0.85, 0.87, 0.92, 1.0)
WALL_WHITE = unreal.LinearColor(0.9, 0.92, 0.95, 1.0)
CYAN_GLOW = unreal.LinearColor(0.0, 0.85, 1.0, 1.0)
MAGENTA_ACCENT = unreal.LinearColor(0.9, 0.0, 0.8, 1.0)
GOAL_CYAN = unreal.LinearColor(0.0, 0.9, 1.0, 1.0)
GOAL_MAGENTA = unreal.LinearColor(0.9, 0.0, 0.7, 1.0)
BOOST_GOLD = unreal.LinearColor(0.85, 0.65, 0.1, 1.0)
BOOST_BASE = unreal.LinearColor(0.15, 0.18, 0.2, 1.0)
METAL_DARK = unreal.LinearColor(0.2, 0.22, 0.25, 1.0)
STATION_BLUE = unreal.LinearColor(0.05, 0.1, 0.25, 1.0)
LAMP_SILVER = unreal.LinearColor(0.7, 0.72, 0.75, 1.0)
LINE_FAINT = unreal.LinearColor(0.75, 0.78, 0.82, 1.0)


def spawn_cube(name, location, scale, color=None, tag=""):
    actor = editor.spawn_actor_from_class(unreal.StaticMeshActor, location)
    actor.set_actor_label(name)
    mesh_comp = actor.static_mesh_component
    cube_mesh = unreal.EditorAssetLibrary.load_asset("/Engine/BasicShapes/Cube")
    if cube_mesh:
        mesh_comp.set_static_mesh(cube_mesh)
    actor.set_actor_scale3d(scale)
    if color:
        base_mat = unreal.EditorAssetLibrary.load_asset("/Engine/BasicShapes/BasicShapeMaterial")
        if base_mat:
            mat_inst = unreal.MaterialInstanceDynamic.create(base_mat, actor)
            if mat_inst:
                mat_inst.set_vector_parameter_value("Color", color)
                mesh_comp.set_material(0, mat_inst)
    if tag:
        actor.tags.append(tag)
    return actor


def spawn_cylinder(name, location, scale, color=None, tag=""):
    actor = editor.spawn_actor_from_class(unreal.StaticMeshActor, location)
    actor.set_actor_label(name)
    mesh_comp = actor.static_mesh_component
    cyl_mesh = unreal.EditorAssetLibrary.load_asset("/Engine/BasicShapes/Cylinder")
    if cyl_mesh:
        mesh_comp.set_static_mesh(cyl_mesh)
    actor.set_actor_scale3d(scale)
    if color:
        base_mat = unreal.EditorAssetLibrary.load_asset("/Engine/BasicShapes/BasicShapeMaterial")
        if base_mat:
            mat_inst = unreal.MaterialInstanceDynamic.create(base_mat, actor)
            if mat_inst:
                mat_inst.set_vector_parameter_value("Color", color)
                mesh_comp.set_material(0, mat_inst)
    if tag:
        actor.tags.append(tag)
    return actor


def build_arena():
    unreal.log("=== Building OrionRemake Comp Arena (OD Style) ===")

    half_l = ARENA_LENGTH / 2.0
    half_w = ARENA_WIDTH / 2.0

    # ==================== FLOOR ====================
    spawn_cube("Arena_Floor",
        unreal.Vector(0, 0, -10),
        unreal.Vector(ARENA_LENGTH / 100, ARENA_WIDTH / 100, 0.2),
        FLOOR_WHITE, "Floor")

    # Center line (faint)
    spawn_cube("Center_Line",
        unreal.Vector(0, 0, 1),
        unreal.Vector(0.03, ARENA_WIDTH / 100 - 0.5, 0.015),
        LINE_FAINT, "CenterLine")

    # Center circle
    circle_radius = 350.0
    segments = 36
    for i in range(segments):
        angle = (2 * math.pi * i) / segments
        next_angle = (2 * math.pi * (i + 1)) / segments
        mid_angle = (angle + next_angle) / 2.0
        x = circle_radius * math.cos(mid_angle)
        y = circle_radius * math.sin(mid_angle)
        seg_len = 2 * circle_radius * math.sin(math.pi / segments)
        seg = spawn_cube(f"Circle_{i}",
            unreal.Vector(x, y, 1),
            unreal.Vector(seg_len / 100, 0.03, 0.012),
            LINE_FAINT)
        seg.set_actor_rotation(unreal.Rotator(0, math.degrees(mid_angle + math.pi / 2), 0), False)

    unreal.log("Floor + markings placed")

    # ==================== WALLS (low white walls + cyan glow strip) ====================
    for side, y_pos in [("Right", half_w), ("Left", -half_w)]:
        spawn_cube(f"Wall_{side}",
            unreal.Vector(0, y_pos, WALL_HEIGHT / 2),
            unreal.Vector(ARENA_LENGTH / 100, WALL_THICK / 100, WALL_HEIGHT / 100),
            WALL_WHITE, "Wall")
        spawn_cube(f"Wall_{side}_CyanStrip",
            unreal.Vector(0, y_pos, WALL_HEIGHT + 5),
            unreal.Vector(ARENA_LENGTH / 100, (WALL_THICK + 10) / 100, 0.08),
            CYAN_GLOW, "GlowStrip")
        spawn_cube(f"Wall_{side}_Rail",
            unreal.Vector(0, y_pos, RAIL_HEIGHT),
            unreal.Vector(ARENA_LENGTH / 100, 0.08, 0.05),
            WALL_WHITE, "Rail")

    for side, x_pos in [("A", half_l), ("B", -half_l)]:
        spawn_cube(f"Wall_Back_{side}",
            unreal.Vector(x_pos, 0, WALL_HEIGHT / 2),
            unreal.Vector(WALL_THICK / 100, ARENA_WIDTH / 100, WALL_HEIGHT / 100),
            WALL_WHITE, "Wall")
        spawn_cube(f"Wall_Back_{side}_CyanStrip",
            unreal.Vector(x_pos, 0, WALL_HEIGHT + 5),
            unreal.Vector((WALL_THICK + 10) / 100, ARENA_WIDTH / 100, 0.08),
            CYAN_GLOW, "GlowStrip")

    unreal.log("Walls + railings placed")

    # ==================== STADIUM (elevated platforms + canopy) ====================
    plat_offset = 300.0
    plat_h = 100.0
    plat_d = 500.0

    for side, y_pos in [("Right", half_w + plat_offset), ("Left", -half_w - plat_offset)]:
        spawn_cube(f"Platform_{side}",
            unreal.Vector(0, y_pos, plat_h / 2),
            unreal.Vector(ARENA_LENGTH / 100 + 2, plat_d / 100, plat_h / 100),
            WALL_WHITE, "Platform")
        spawn_cube(f"Canopy_{side}",
            unreal.Vector(0, y_pos, 500),
            unreal.Vector(ARENA_LENGTH / 100 + 2, plat_d / 100, 0.15),
            WALL_WHITE, "Canopy")
        inner_y = y_pos + (-plat_d / 2 if y_pos > 0 else plat_d / 2)
        spawn_cube(f"Canopy_{side}_Magenta",
            unreal.Vector(0, inner_y, 505),
            unreal.Vector(ARENA_LENGTH / 100 + 2, 0.1, 0.06),
            MAGENTA_ACCENT, "AccentBar")

    unreal.log("Stadium structures placed")

    # ==================== LAMP POSTS ====================
    lamp_spacing = 500.0
    num_lamps = int(ARENA_LENGTH / lamp_spacing)

    for side_y in [half_w + 50, -half_w - 50]:
        for i in range(num_lamps + 1):
            x = -half_l + i * lamp_spacing
            spawn_cylinder(f"LampPost_{side_y:.0f}_{i}",
                unreal.Vector(x, side_y, LAMP_HEIGHT / 2),
                unreal.Vector(0.08, 0.08, LAMP_HEIGHT / 100),
                LAMP_SILVER, "LampPost")
            spawn_cube(f"LampHead_{side_y:.0f}_{i}",
                unreal.Vector(x, side_y + (100 if side_y < 0 else -100), LAMP_HEIGHT),
                unreal.Vector(0.05, 1.0, 0.05),
                LAMP_SILVER, "LampHead")
            light = editor.spawn_actor_from_class(unreal.PointLight,
                unreal.Vector(x, side_y + (80 if side_y < 0 else -80), LAMP_HEIGHT - 10))
            light.set_actor_label(f"LampLight_{side_y:.0f}_{i}")
            pl = light.get_component_by_class(unreal.PointLightComponent)
            if pl:
                pl.set_intensity(8000.0)
                pl.set_attenuation_radius(1200.0)
                pl.set_light_color(unreal.LinearColor(0.95, 0.95, 1.0, 1.0))

    unreal.log(f"Lamp posts placed ({(num_lamps + 1) * 2} total)")

    # ==================== GOALS (portal door style) ====================
    for side, x_sign, glow_color, fill_color, label in [
        ("A", 1, CYAN_GLOW, GOAL_CYAN, "GoalA"),
        ("B", -1, MAGENTA_ACCENT, GOAL_MAGENTA, "GoalB")
    ]:
        gx = x_sign * (half_l - 15)
        spawn_cube(f"Goal{side}_PillarL",
            unreal.Vector(gx, -GOAL_WIDTH / 2, GOAL_HEIGHT / 2),
            unreal.Vector(GOAL_DEPTH / 100, 0.3, GOAL_HEIGHT / 100),
            METAL_DARK, label)
        spawn_cube(f"Goal{side}_PillarR",
            unreal.Vector(gx, GOAL_WIDTH / 2, GOAL_HEIGHT / 2),
            unreal.Vector(GOAL_DEPTH / 100, 0.3, GOAL_HEIGHT / 100),
            METAL_DARK, label)
        spawn_cube(f"Goal{side}_Top",
            unreal.Vector(gx, 0, GOAL_HEIGHT),
            unreal.Vector(GOAL_DEPTH / 100, (GOAL_WIDTH + 30) / 100, 0.3),
            METAL_DARK, label)
        spawn_cube(f"Goal{side}_Fill",
            unreal.Vector(gx, 0, GOAL_HEIGHT / 2),
            unreal.Vector(0.1, GOAL_WIDTH / 100 - 0.2, GOAL_HEIGHT / 100 - 0.2),
            fill_color, label)
        spawn_cube(f"Goal{side}_GlowL",
            unreal.Vector(gx, -GOAL_WIDTH / 2 - 5, GOAL_HEIGHT / 2),
            unreal.Vector(GOAL_DEPTH / 100 + 0.1, 0.08, GOAL_HEIGHT / 100 + 0.15),
            glow_color, "GoalGlow")
        spawn_cube(f"Goal{side}_GlowR",
            unreal.Vector(gx, GOAL_WIDTH / 2 + 5, GOAL_HEIGHT / 2),
            unreal.Vector(GOAL_DEPTH / 100 + 0.1, 0.08, GOAL_HEIGHT / 100 + 0.15),
            glow_color, "GoalGlow")
        spawn_cube(f"Goal{side}_GlowTop",
            unreal.Vector(gx, 0, GOAL_HEIGHT + 10),
            unreal.Vector(GOAL_DEPTH / 100 + 0.1, (GOAL_WIDTH + 30) / 100, 0.08),
            glow_color, "GoalGlow")

    unreal.log("Portal-style goals placed (Cyan A / Magenta B)")

    # ==================== BOOST PADS (gold on dark pedestals) ====================
    boost_positions = [
        unreal.Vector(half_l * 0.5, -half_w * 0.4, 0),
        unreal.Vector(half_l * 0.5, half_w * 0.4, 0),
        unreal.Vector(0, -half_w * 0.6, 0),
        unreal.Vector(0, half_w * 0.6, 0),
        unreal.Vector(-half_l * 0.5, -half_w * 0.4, 0),
        unreal.Vector(-half_l * 0.5, half_w * 0.4, 0),
    ]
    for i, pos in enumerate(boost_positions):
        spawn_cube(f"Boost_Base_{i}",
            unreal.Vector(pos.x, pos.y, 15),
            unreal.Vector(0.6, 0.6, 0.3),
            BOOST_BASE, "BoostPad")
        spawn_cube(f"Boost_Pad_{i}",
            unreal.Vector(pos.x, pos.y, 35),
            unreal.Vector(1.2, 0.8, 0.08),
            BOOST_GOLD, "BoostPad")

    unreal.log("Boost pads placed (6x gold on pedestals)")

    # ==================== SPAWNS (4v4) ====================
    team_a_x = half_l * 0.25
    for i, y_off in enumerate([-500, -170, 170, 500]):
        sp = editor.spawn_actor_from_class(unreal.PlayerStart,
            unreal.Vector(team_a_x, y_off, 50))
        sp.set_actor_label(f"Spawn_TeamA_{i}")
        sp.tags.append("TeamA")
        sp.set_actor_rotation(unreal.Rotator(0, 180, 0), False)

    team_b_x = -half_l * 0.25
    for i, y_off in enumerate([-500, -170, 170, 500]):
        sp = editor.spawn_actor_from_class(unreal.PlayerStart,
            unreal.Vector(team_b_x, y_off, 50))
        sp.set_actor_label(f"Spawn_TeamB_{i}")
        sp.tags.append("TeamB")

    ball_spawn = editor.spawn_actor_from_class(unreal.TargetPoint, unreal.Vector(0, 0, 200))
    ball_spawn.set_actor_label("BallSpawn_Center")
    ball_spawn.tags.append("BallSpawn")

    unreal.log("Spawns: 4 per team + ball center")

    # ==================== STATION KIOSK ====================
    sx = half_l + 500
    spawn_cube("Station_Body",
        unreal.Vector(sx, 0, 150),
        unreal.Vector(1.5, 2.5, 3.0),
        METAL_DARK, "Station")
    spawn_cube("Station_Screen",
        unreal.Vector(sx - 80, 0, 200),
        unreal.Vector(0.05, 2.0, 2.0),
        STATION_BLUE, "StationScreen")
    spawn_cube("Station_MagentaBar",
        unreal.Vector(sx - 85, 0, 310),
        unreal.Vector(0.03, 2.0, 0.08),
        MAGENTA_ACCENT, "StationAccent")
    spawn_cube("Station_CyanTrim",
        unreal.Vector(sx - 85, 0, 100),
        unreal.Vector(0.03, 2.1, 0.05),
        CYAN_GLOW, "StationAccent")

    unreal.log("Station kiosk placed")

    # ==================== LIGHTING ====================
    sun = editor.spawn_actor_from_class(unreal.DirectionalLight, unreal.Vector(0, 0, 2000))
    sun.set_actor_label("Arena_Sun")
    sun.set_actor_rotation(unreal.Rotator(-50, 20, 0), False)
    dl = sun.get_component_by_class(unreal.DirectionalLightComponent)
    if dl:
        dl.set_intensity(4.0)
        dl.set_light_color(unreal.LinearColor(0.9, 0.88, 1.0, 1.0))

    for name, pos in [
        ("GoalA_Light", unreal.Vector(half_l - 50, 0, GOAL_HEIGHT / 2)),
        ("GoalB_Light", unreal.Vector(-half_l + 50, 0, GOAL_HEIGHT / 2))
    ]:
        gl = editor.spawn_actor_from_class(unreal.PointLight, pos)
        gl.set_actor_label(name)
        gpl = gl.get_component_by_class(unreal.PointLightComponent)
        if gpl:
            gpl.set_intensity(20000.0)
            gpl.set_attenuation_radius(800.0)
            gpl.set_light_color(CYAN_GLOW if "A" in name else MAGENTA_ACCENT)

    unreal.log("Lighting placed")

    # ==================== SKY ====================
    sky_atmo = editor.spawn_actor_from_class(unreal.SkyAtmosphere, unreal.Vector(0, 0, 0))
    sky_atmo.set_actor_label("SkyAtmosphere")

    sky_light = editor.spawn_actor_from_class(unreal.SkyLight, unreal.Vector(0, 0, 500))
    sky_light.set_actor_label("SkyLight")

    fog = editor.spawn_actor_from_class(unreal.ExponentialHeightFog, unreal.Vector(0, 0, 50))
    fog.set_actor_label("AtmoFog")

    unreal.log("Sky atmosphere + fog placed")

    # ==================== SCOREBOARD ====================
    spawn_cube("Scoreboard",
        unreal.Vector(0, 0, LAMP_HEIGHT + 100),
        unreal.Vector(5.0, 1.5, 0.8),
        METAL_DARK, "Scoreboard")
    spawn_cube("Scoreboard_Screen",
        unreal.Vector(0, 0, LAMP_HEIGHT + 100),
        unreal.Vector(4.8, 0.05, 0.6),
        STATION_BLUE, "ScoreboardScreen")

    unreal.log("")
    unreal.log("====================================")
    unreal.log("  OrionRemake Comp Arena - COMPLETE")
    unreal.log("====================================")
    unreal.log(f"Arena: {ARENA_LENGTH/100:.0f}m x {ARENA_WIDTH/100:.0f}m")
    unreal.log("Style: OD comp build (white floor, low walls, stadium lamps)")
    unreal.log("Goals: Portal-style (Cyan A / Magenta B)")
    unreal.log("Spawns: 4v4 (8 player starts + ball)")
    unreal.log("Boost: 6 gold pads on dark pedestals")
    unreal.log("Station: Dark sci-fi kiosk with dashboard screen")
    unreal.log("Sky: Deep space atmosphere")
    unreal.log("")
    unreal.log("NEXT STEPS:")
    unreal.log("1. Sky Atmosphere > Rayleigh Scattering > set to dark purple/black")
    unreal.log("2. Add Niagara star particle emitter for starfield")
    unreal.log("3. Set World Settings > Game Mode to your custom game mode")


build_arena()
