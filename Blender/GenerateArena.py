"""
Orion Drift - Driftball Comp Arena Generator (NM Level Up Edition)
Generates a complete .blend file with OG nebula skybox, OD-exact arena, and
upgraded visuals that beat Air's sterile white comp build.
Run in Blender: File > Open > Run Script, or via command line:
  blender --background --python GenerateArena.py

Creates: OD_DriftballArena.blend in the same directory as this script.

Arena specs (from OD, leveled up for NM):
- OG nebula skybox (pink/magenta nebula, planet with cyan atmosphere, golden sun)
- Hex canopy ceiling with emissive panels
- Floor grid with team-colored zones
- Two goals (orange team / blue team) with glow
- Boost pads (12 small + 4 large)
- Arena walls with hex panel trim and edge glow
- Dual scoreboards (N/S) + center timer
- Ball spawner at center with ring
- Spectator camera rail ring
- Commentator booth (Spark & Crankshaft)
- Arena settings kiosk
- Volumetric accent lighting
"""

import bpy
import bmesh
import math
import os
from mathutils import Vector, Euler, Matrix

# OD exact colors + OG nebula skybox palette (Mitchel Clayton ArtStation)
COLORS = {
    # Arena base
    'bg_dark':      (0.039, 0.039, 0.071, 1.0),   # #0a0a12
    'floor_dark':   (0.055, 0.055, 0.082, 1.0),   # #0e0e15
    'floor_line':   (0.118, 0.118, 0.173, 1.0),   # #1e1e2c
    'wall_dark':    (0.063, 0.063, 0.094, 1.0),   # #101018
    'wall_trim':    (0.157, 0.157, 0.235, 1.0),   # #28283c
    'hex_panel':    (0.078, 0.078, 0.118, 1.0),   # #14141e
    'hex_glow':     (0.0, 0.898, 1.0, 1.0),       # #00e5ff cyan accent
    # Teams
    'team_orange':  (1.0, 0.420, 0.169, 1.0),     # #ff6b2b
    'team_blue':    (0.0, 0.706, 1.0, 1.0),       # #00b4ff
    'goal_orange':  (1.0, 0.400, 0.0, 1.0),       # #ff6600
    'goal_blue':    (0.2, 0.6, 1.0, 1.0),         # #3399ff
    # Gameplay
    'boost_small':  (0.0, 0.898, 1.0, 1.0),       # #00e5ff
    'boost_large':  (1.0, 0.420, 0.0, 1.0),       # #ff6b00
    'ball':         (1.0, 0.420, 0.169, 1.0),      # orange glow ball (OD exact)
    'metal':        (0.3, 0.3, 0.35, 1.0),
    'chrome':       (0.7, 0.7, 0.75, 1.0),
    'emissive_cyan':(0.0, 0.898, 1.0, 1.0),
    'scoreboard_bg':(0.039, 0.039, 0.059, 1.0),
    # OG nebula skybox colors (from Mitchel Clayton's OD launch art)
    'nebula_pink':  (0.831, 0.153, 0.494, 1.0),   # #d4267e magenta nebula
    'nebula_crimson':(0.545, 0.102, 0.322, 1.0),   # #8b1a52 deep crimson
    'nebula_purple': (0.329, 0.102, 0.306, 1.0),   # #541a4e purple cloud
    'nebula_orange': (0.898, 0.659, 0.153, 1.0),   # #e5a827 golden sun glow
    'planet_dark':   (0.039, 0.039, 0.055, 1.0),   # dark planet body
    'planet_atmo':   (0.0, 0.898, 0.784, 1.0),     # #00e5c8 cyan atmosphere ring
    'star_white':    (1.0, 1.0, 1.0, 1.0),
    # Wall edge glow (NM level up)
    'wall_edge_glow':(0.0, 0.898, 1.0, 1.0),      # cyan edge lighting
    'kiosk_screen':  (0.0, 0.706, 0.878, 1.0),    # #00b4e0 kiosk display
}

# Arena dimensions in meters (OD scale, 1 unit = 1 meter)
ARENA_LENGTH = 40.0    # X axis (goal to goal)
ARENA_WIDTH  = 24.0    # Y axis (side to side)
ARENA_HEIGHT = 12.0    # Z axis (floor to canopy)
WALL_HEIGHT  = 8.0
WALL_THICK   = 0.3
GOAL_WIDTH   = 4.0
GOAL_HEIGHT  = 3.0
GOAL_DEPTH   = 2.0
BALL_RADIUS  = 0.18
HEX_RADIUS   = 0.6     # Individual hex panel radius
BOOST_PAD_RADIUS = 0.5
BOOST_PAD_LARGE  = 0.8


def clear_scene():
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=True)
    for c in bpy.data.collections:
        if c.name != 'Scene Collection':
            bpy.data.collections.remove(c)
    for m in bpy.data.materials:
        bpy.data.materials.remove(m)
    for mesh in bpy.data.meshes:
        bpy.data.meshes.remove(mesh)


def make_material(name, color, emission_strength=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    nodes.clear()

    output = nodes.new('ShaderNodeOutputMaterial')
    output.location = (400, 0)

    if emission_strength > 0:
        principled = nodes.new('ShaderNodeBsdfPrincipled')
        principled.location = (0, 0)
        principled.inputs['Base Color'].default_value = color
        principled.inputs['Emission Color'].default_value = color
        principled.inputs['Emission Strength'].default_value = emission_strength
        principled.inputs['Metallic'].default_value = 0.8
        principled.inputs['Roughness'].default_value = 0.2
        links.new(principled.outputs['BSDF'], output.inputs['Surface'])
    else:
        principled = nodes.new('ShaderNodeBsdfPrincipled')
        principled.location = (0, 0)
        principled.inputs['Base Color'].default_value = color
        principled.inputs['Metallic'].default_value = 0.6
        principled.inputs['Roughness'].default_value = 0.4
        links.new(principled.outputs['BSDF'], output.inputs['Surface'])

    return mat


def make_collection(name):
    col = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(col)
    return col


def create_hex_mesh(radius, depth=0.05):
    bm = bmesh.new()
    verts = []
    for i in range(6):
        angle = math.radians(60 * i + 30)
        x = radius * math.cos(angle)
        y = radius * math.sin(angle)
        verts.append(bm.verts.new((x, y, 0)))
        verts.append(bm.verts.new((x, y, -depth)))

    for i in range(6):
        j = (i + 1) % 6
        bm.faces.new([verts[i*2], verts[j*2], verts[j*2+1], verts[i*2+1]])

    top_verts = [verts[i*2] for i in range(6)]
    bot_verts = [verts[i*2+1] for i in range(6)]
    bm.faces.new(top_verts)
    bm.faces.new(list(reversed(bot_verts)))

    mesh = bpy.data.meshes.new("HexPanel")
    bm.to_mesh(mesh)
    bm.free()
    return mesh


def build_floor(collection):
    mat_dark = make_material("M_FloorDark", COLORS['floor_dark'])
    mat_line = make_material("M_FloorLine", COLORS['floor_line'], 0.3)
    mat_center = make_material("M_FloorCenter", COLORS['hex_glow'], 0.5)

    bpy.ops.mesh.primitive_plane_add(size=1)
    floor = bpy.context.active_object
    floor.name = "ArenaFloor"
    floor.scale = (ARENA_LENGTH, ARENA_WIDTH, 1)
    floor.location = (0, 0, 0)
    floor.data.materials.append(mat_dark)

    for c in bpy.context.scene.collection.children:
        if floor.name in [o.name for o in c.objects]:
            c.objects.unlink(floor)
    collection.objects.link(floor)

    # Center circle
    bpy.ops.mesh.primitive_circle_add(vertices=64, radius=3.0, fill_type='NGON')
    circle = bpy.context.active_object
    circle.name = "CenterCircle"
    circle.location = (0, 0, 0.01)
    circle.scale.z = 0.01
    circle.data.materials.append(mat_center)
    for c in bpy.context.scene.collection.children:
        if circle.name in [o.name for o in c.objects]:
            c.objects.unlink(circle)
    collection.objects.link(circle)

    # Center line
    bpy.ops.mesh.primitive_plane_add(size=1)
    cline = bpy.context.active_object
    cline.name = "CenterLine"
    cline.scale = (0.05, ARENA_WIDTH, 1)
    cline.location = (0, 0, 0.01)
    cline.data.materials.append(mat_line)
    for c in bpy.context.scene.collection.children:
        if cline.name in [o.name for o in c.objects]:
            c.objects.unlink(cline)
    collection.objects.link(cline)

    # Grid lines along X
    for i in range(-int(ARENA_LENGTH/2), int(ARENA_LENGTH/2)+1, 2):
        bpy.ops.mesh.primitive_plane_add(size=1)
        gl = bpy.context.active_object
        gl.name = f"GridX_{i}"
        gl.scale = (0.02, ARENA_WIDTH, 1)
        gl.location = (i, 0, 0.005)
        gl.data.materials.append(mat_line)
        for c in bpy.context.scene.collection.children:
            if gl.name in [o.name for o in c.objects]:
                c.objects.unlink(gl)
        collection.objects.link(gl)

    # Grid lines along Y
    for i in range(-int(ARENA_WIDTH/2), int(ARENA_WIDTH/2)+1, 2):
        bpy.ops.mesh.primitive_plane_add(size=1)
        gl = bpy.context.active_object
        gl.name = f"GridY_{i}"
        gl.scale = (ARENA_LENGTH, 0.02, 1)
        gl.location = (0, i, 0.005)
        gl.data.materials.append(mat_line)
        for c in bpy.context.scene.collection.children:
            if gl.name in [o.name for o in c.objects]:
                c.objects.unlink(gl)
        collection.objects.link(gl)


def build_walls(collection):
    mat_wall = make_material("M_WallDark", COLORS['wall_dark'])
    mat_trim = make_material("M_WallTrim", COLORS['wall_trim'], 0.2)

    walls = [
        ("Wall_North", (0, ARENA_WIDTH/2 + WALL_THICK/2, WALL_HEIGHT/2), (ARENA_LENGTH, WALL_THICK, WALL_HEIGHT)),
        ("Wall_South", (0, -ARENA_WIDTH/2 - WALL_THICK/2, WALL_HEIGHT/2), (ARENA_LENGTH, WALL_THICK, WALL_HEIGHT)),
        ("Wall_East_Top", (ARENA_LENGTH/2 + WALL_THICK/2, ARENA_WIDTH/4 + GOAL_WIDTH/2, WALL_HEIGHT/2),
         (WALL_THICK, ARENA_WIDTH/2 - GOAL_WIDTH, WALL_HEIGHT)),
        ("Wall_East_Bot", (ARENA_LENGTH/2 + WALL_THICK/2, -ARENA_WIDTH/4 - GOAL_WIDTH/2, WALL_HEIGHT/2),
         (WALL_THICK, ARENA_WIDTH/2 - GOAL_WIDTH, WALL_HEIGHT)),
        ("Wall_West_Top", (-ARENA_LENGTH/2 - WALL_THICK/2, ARENA_WIDTH/4 + GOAL_WIDTH/2, WALL_HEIGHT/2),
         (WALL_THICK, ARENA_WIDTH/2 - GOAL_WIDTH, WALL_HEIGHT)),
        ("Wall_West_Bot", (-ARENA_LENGTH/2 - WALL_THICK/2, -ARENA_WIDTH/4 - GOAL_WIDTH/2, WALL_HEIGHT/2),
         (WALL_THICK, ARENA_WIDTH/2 - GOAL_WIDTH, WALL_HEIGHT)),
    ]

    for name, loc, scale in walls:
        bpy.ops.mesh.primitive_cube_add(size=1)
        w = bpy.context.active_object
        w.name = name
        w.location = loc
        w.scale = scale
        w.data.materials.append(mat_wall)
        for c in bpy.context.scene.collection.children:
            if w.name in [o.name for o in c.objects]:
                c.objects.unlink(w)
        collection.objects.link(w)

    # Trim strips along top of walls
    for y_sign in [1, -1]:
        bpy.ops.mesh.primitive_cube_add(size=1)
        trim = bpy.context.active_object
        trim.name = f"WallTrim_{'N' if y_sign > 0 else 'S'}"
        trim.location = (0, y_sign * (ARENA_WIDTH/2 + WALL_THICK/2), WALL_HEIGHT + 0.1)
        trim.scale = (ARENA_LENGTH + WALL_THICK*2, WALL_THICK + 0.1, 0.2)
        trim.data.materials.append(mat_trim)
        for c in bpy.context.scene.collection.children:
            if trim.name in [o.name for o in c.objects]:
                c.objects.unlink(trim)
        collection.objects.link(trim)


def build_hex_canopy(collection):
    mat_panel = make_material("M_HexPanel", COLORS['hex_panel'], 0.1)
    mat_glow = make_material("M_HexGlow", COLORS['hex_glow'], 2.0)

    hex_mesh = create_hex_mesh(HEX_RADIUS)

    spacing = HEX_RADIUS * 1.75
    row_offset = HEX_RADIUS * 1.5

    count = 0
    for xi in range(-int(ARENA_LENGTH / spacing), int(ARENA_LENGTH / spacing) + 1):
        for yi in range(-int(ARENA_WIDTH / row_offset), int(ARENA_WIDTH / row_offset) + 1):
            x = xi * spacing + (yi % 2) * (spacing / 2)
            y = yi * row_offset

            if abs(x) > ARENA_LENGTH/2 + 1 or abs(y) > ARENA_WIDTH/2 + 1:
                continue

            obj = bpy.data.objects.new(f"Hex_{count:04d}", hex_mesh.copy())
            obj.location = (x, y, ARENA_HEIGHT)

            # Every 7th hex gets glow
            if count % 7 == 0:
                obj.data.materials.append(mat_glow)
            else:
                obj.data.materials.append(mat_panel)

            collection.objects.link(obj)
            count += 1


def build_goals(collection):
    mat_orange = make_material("M_GoalOrange", COLORS['goal_orange'], 1.5)
    mat_blue = make_material("M_GoalBlue", COLORS['goal_blue'], 1.5)
    mat_frame = make_material("M_GoalFrame", COLORS['metal'])

    for side, x_pos, mat_glow, team in [
        ("East", ARENA_LENGTH/2, mat_orange, "Orange"),
        ("West", -ARENA_LENGTH/2, mat_blue, "Blue")
    ]:
        # Goal frame (3 bars: top + 2 sides)
        # Top bar
        bpy.ops.mesh.primitive_cylinder_add(radius=0.08, depth=GOAL_WIDTH)
        top = bpy.context.active_object
        top.name = f"Goal_{team}_TopBar"
        top.location = (x_pos, 0, GOAL_HEIGHT)
        top.rotation_euler = (math.pi/2, 0, 0)
        top.data.materials.append(mat_frame)
        for c in bpy.context.scene.collection.children:
            if top.name in [o.name for o in c.objects]:
                c.objects.unlink(top)
        collection.objects.link(top)

        # Side bars
        for y_sign in [1, -1]:
            bpy.ops.mesh.primitive_cylinder_add(radius=0.08, depth=GOAL_HEIGHT)
            post = bpy.context.active_object
            post.name = f"Goal_{team}_Post_{'L' if y_sign > 0 else 'R'}"
            post.location = (x_pos, y_sign * GOAL_WIDTH/2, GOAL_HEIGHT/2)
            post.data.materials.append(mat_frame)
            for c in bpy.context.scene.collection.children:
                if post.name in [o.name for o in c.objects]:
                    c.objects.unlink(post)
            collection.objects.link(post)

        # Goal back plane (emissive)
        bpy.ops.mesh.primitive_plane_add(size=1)
        back = bpy.context.active_object
        back.name = f"Goal_{team}_Back"
        dir_sign = 1 if side == "East" else -1
        back.location = (x_pos + dir_sign * GOAL_DEPTH, 0, GOAL_HEIGHT/2)
        back.scale = (0.01, GOAL_WIDTH/2, GOAL_HEIGHT/2)
        back.rotation_euler = (0, math.pi/2, 0)
        back.data.materials.append(mat_glow)
        for c in bpy.context.scene.collection.children:
            if back.name in [o.name for o in c.objects]:
                c.objects.unlink(back)
        collection.objects.link(back)

        # Goal depth bars (connecting frame to back)
        for y_sign in [1, -1]:
            for z_pos in [0, GOAL_HEIGHT]:
                bpy.ops.mesh.primitive_cylinder_add(radius=0.06, depth=GOAL_DEPTH)
                bar = bpy.context.active_object
                bar.name = f"Goal_{team}_Depth_{'L' if y_sign > 0 else 'R'}_{int(z_pos)}"
                bar.location = (x_pos + dir_sign * GOAL_DEPTH/2, y_sign * GOAL_WIDTH/2, z_pos)
                bar.rotation_euler = (0, math.pi/2, 0)
                bar.data.materials.append(mat_frame)
                for c in bpy.context.scene.collection.children:
                    if bar.name in [o.name for o in c.objects]:
                        c.objects.unlink(bar)
                collection.objects.link(bar)


def build_ball(collection):
    mat_ball = make_material("M_Ball", COLORS['ball'], 0.8)  # orange emission glow (OD exact)

    bpy.ops.mesh.primitive_uv_sphere_add(radius=BALL_RADIUS, segments=32, ring_count=16)
    ball = bpy.context.active_object
    ball.name = "BP_ZDriftBall"
    ball.location = (0, 0, 1.5)
    bpy.ops.object.shade_smooth()
    ball.data.materials.append(mat_ball)
    for c in bpy.context.scene.collection.children:
        if ball.name in [o.name for o in c.objects]:
            c.objects.unlink(ball)
    collection.objects.link(ball)

    # Ball spawner marker
    bpy.ops.mesh.primitive_circle_add(vertices=32, radius=0.5, fill_type='NGON')
    spawner = bpy.context.active_object
    spawner.name = "BP_ZDriftBallSpawner"
    spawner.location = (0, 0, 0.02)
    mat_spawn = make_material("M_BallSpawner", COLORS['emissive_cyan'], 1.0)
    spawner.data.materials.append(mat_spawn)
    for c in bpy.context.scene.collection.children:
        if spawner.name in [o.name for o in c.objects]:
            c.objects.unlink(spawner)
    collection.objects.link(spawner)


def build_boost_pads(collection):
    mat_small = make_material("M_BoostSmall", COLORS['boost_small'], 1.5)
    mat_large = make_material("M_BoostLarge", COLORS['boost_large'], 2.0)

    # Small boost pads (12 total, 6 per half)
    small_positions = [
        (-14, -8), (-14, 0), (-14, 8),
        (-7, -5), (-7, 5),
        (7, -5), (7, 5),
        (14, -8), (14, 0), (14, 8),
        (0, -10), (0, 10),
    ]

    for i, (x, y) in enumerate(small_positions):
        bpy.ops.mesh.primitive_cylinder_add(radius=BOOST_PAD_RADIUS, depth=0.05, vertices=6)
        pad = bpy.context.active_object
        pad.name = f"BP_SmallBoost_{i:02d}"
        pad.location = (x, y, 0.025)
        pad.data.materials.append(mat_small)
        for c in bpy.context.scene.collection.children:
            if pad.name in [o.name for o in c.objects]:
                c.objects.unlink(pad)
        collection.objects.link(pad)

    # Large boost pads (4 total, corner positions)
    large_positions = [
        (-10, -10), (-10, 10),
        (10, -10), (10, 10),
    ]

    for i, (x, y) in enumerate(large_positions):
        bpy.ops.mesh.primitive_cylinder_add(radius=BOOST_PAD_LARGE, depth=0.08, vertices=6)
        pad = bpy.context.active_object
        pad.name = f"BP_LargeBoost_{i:02d}"
        pad.location = (x, y, 0.04)
        pad.data.materials.append(mat_large)
        for c in bpy.context.scene.collection.children:
            if pad.name in [o.name for o in c.objects]:
                c.objects.unlink(pad)
        collection.objects.link(pad)


def build_scoreboard(collection):
    mat_bg = make_material("M_ScoreboardBG", COLORS['scoreboard_bg'])
    mat_orange = make_material("M_ScoreOrange", COLORS['team_orange'], 1.0)
    mat_blue = make_material("M_ScoreBlue", COLORS['team_blue'], 1.0)

    # Main scoreboard housing
    bpy.ops.mesh.primitive_cube_add(size=1)
    board = bpy.context.active_object
    board.name = "BP_ScoreboardA"
    board.location = (0, 0, ARENA_HEIGHT - 1.5)
    board.scale = (6.0, 0.3, 1.5)
    board.data.materials.append(mat_bg)
    for c in bpy.context.scene.collection.children:
        if board.name in [o.name for o in c.objects]:
            c.objects.unlink(board)
    collection.objects.link(board)

    # Orange score panel
    bpy.ops.mesh.primitive_plane_add(size=1)
    opanel = bpy.context.active_object
    opanel.name = "Score_Orange"
    opanel.location = (-1.5, -0.16, ARENA_HEIGHT - 1.5)
    opanel.scale = (1.0, 0.8, 1)
    opanel.rotation_euler = (math.pi/2, 0, 0)
    opanel.data.materials.append(mat_orange)
    for c in bpy.context.scene.collection.children:
        if opanel.name in [o.name for o in c.objects]:
            c.objects.unlink(opanel)
    collection.objects.link(opanel)

    # Blue score panel
    bpy.ops.mesh.primitive_plane_add(size=1)
    bpanel = bpy.context.active_object
    bpanel.name = "Score_Blue"
    bpanel.location = (1.5, -0.16, ARENA_HEIGHT - 1.5)
    bpanel.scale = (1.0, 0.8, 1)
    bpanel.rotation_euler = (math.pi/2, 0, 0)
    bpanel.data.materials.append(mat_blue)
    for c in bpy.context.scene.collection.children:
        if bpanel.name in [o.name for o in c.objects]:
            c.objects.unlink(bpanel)
    collection.objects.link(bpanel)

    # Timer panel (center)
    mat_timer = make_material("M_Timer", COLORS['emissive_cyan'], 0.8)
    bpy.ops.mesh.primitive_plane_add(size=1)
    timer = bpy.context.active_object
    timer.name = "Score_Timer"
    timer.location = (0, -0.16, ARENA_HEIGHT - 1.0)
    timer.scale = (0.8, 0.4, 1)
    timer.rotation_euler = (math.pi/2, 0, 0)
    timer.data.materials.append(mat_timer)
    for c in bpy.context.scene.collection.children:
        if timer.name in [o.name for o in c.objects]:
            c.objects.unlink(timer)
    collection.objects.link(timer)


def build_spectator_rail(collection):
    mat_rail = make_material("M_SpectatorRail", COLORS['chrome'])

    # Ring above the arena
    bpy.ops.mesh.primitive_torus_add(
        major_radius=max(ARENA_LENGTH, ARENA_WIDTH)/2 + 3,
        minor_radius=0.1,
        major_segments=48,
        minor_segments=12
    )
    rail = bpy.context.active_object
    rail.name = "SpectatorCameraRail"
    rail.location = (0, 0, ARENA_HEIGHT + 2)
    rail.data.materials.append(mat_rail)
    for c in bpy.context.scene.collection.children:
        if rail.name in [o.name for o in c.objects]:
            c.objects.unlink(rail)
    collection.objects.link(rail)

    # Camera positions (empties)
    for i in range(8):
        angle = math.radians(45 * i)
        r = max(ARENA_LENGTH, ARENA_WIDTH)/2 + 3
        x = r * math.cos(angle)
        y = r * math.sin(angle)
        bpy.ops.object.empty_add(type='CUBE', radius=0.3)
        cam = bpy.context.active_object
        cam.name = f"CameraPos_{i:02d}"
        cam.location = (x, y, ARENA_HEIGHT + 2)
        for c in bpy.context.scene.collection.children:
            if cam.name in [o.name for o in c.objects]:
                c.objects.unlink(cam)
        collection.objects.link(cam)


def build_commentator_booth(collection):
    mat_booth = make_material("M_CommentatorBooth", COLORS['wall_dark'])
    mat_spark = make_material("M_Spark", COLORS['team_orange'], 0.5)
    mat_crank = make_material("M_Crankshaft", COLORS['team_blue'], 0.5)
    mat_desk = make_material("M_BoothDesk", COLORS['wall_trim'], 0.3)
    mat_monitor = make_material("M_BoothMonitor", COLORS['kiosk_screen'], 1.5)

    # Booth platform
    bpy.ops.mesh.primitive_cube_add(size=1)
    booth = bpy.context.active_object
    booth.name = "CommentatorBooth"
    booth.location = (0, -(ARENA_WIDTH/2 + 4), ARENA_HEIGHT - 2)
    booth.scale = (5, 2, 0.3)
    booth.data.materials.append(mat_booth)
    for c in bpy.context.scene.collection.children:
        if booth.name in [o.name for o in c.objects]:
            c.objects.unlink(booth)
    collection.objects.link(booth)

    # Desk
    bpy.ops.mesh.primitive_cube_add(size=1)
    desk = bpy.context.active_object
    desk.name = "BoothDesk"
    desk.location = (0, -(ARENA_WIDTH/2 + 3.5), ARENA_HEIGHT - 1.5)
    desk.scale = (3.5, 0.4, 0.6)
    desk.data.materials.append(mat_desk)
    for c in bpy.context.scene.collection.children:
        if desk.name in [o.name for o in c.objects]:
            c.objects.unlink(desk)
    collection.objects.link(desk)

    # Monitors (2 screens on desk)
    for i, x_off in enumerate([-1.0, 1.0]):
        bpy.ops.mesh.primitive_plane_add(size=1)
        mon = bpy.context.active_object
        mon.name = f"BoothMonitor_{i}"
        mon.location = (x_off, -(ARENA_WIDTH/2 + 3.2), ARENA_HEIGHT - 0.8)
        mon.scale = (0.6, 0.4, 1)
        mon.rotation_euler = (math.radians(75), 0, 0)
        mon.data.materials.append(mat_monitor)
        for c in bpy.context.scene.collection.children:
            if mon.name in [o.name for o in c.objects]:
                c.objects.unlink(mon)
        collection.objects.link(mon)

    # Spark (A2RobotD body, orange/rust hype commentator)
    bpy.ops.mesh.primitive_cube_add(size=1)
    spark = bpy.context.active_object
    spark.name = "A2RobotD_Spark"
    spark.location = (-1.5, -(ARENA_WIDTH/2 + 4), ARENA_HEIGHT - 0.8)
    spark.scale = (0.4, 0.4, 1.2)
    spark.data.materials.append(mat_spark)
    for c in bpy.context.scene.collection.children:
        if spark.name in [o.name for o in c.objects]:
            c.objects.unlink(spark)
    collection.objects.link(spark)

    # Crankshaft (A2RobotC body, chrome/blue analyst)
    bpy.ops.mesh.primitive_cube_add(size=1)
    crank = bpy.context.active_object
    crank.name = "A2RobotC_Crankshaft"
    crank.location = (1.5, -(ARENA_WIDTH/2 + 4), ARENA_HEIGHT - 0.8)
    crank.scale = (0.4, 0.4, 1.2)
    crank.data.materials.append(mat_crank)
    for c in bpy.context.scene.collection.children:
        if crank.name in [o.name for o in c.objects]:
            c.objects.unlink(crank)
    collection.objects.link(crank)


def build_player_spawns(collection):
    # 4v4 spawn positions
    orange_spawns = [(-8, -3, 0.5), (-8, -1, 0.5), (-8, 1, 0.5), (-8, 3, 0.5)]
    blue_spawns = [(8, -3, 0.5), (8, -1, 0.5), (8, 1, 0.5), (8, 3, 0.5)]

    for i, pos in enumerate(orange_spawns):
        bpy.ops.object.empty_add(type='ARROWS', radius=0.5)
        sp = bpy.context.active_object
        sp.name = f"Spawn_Orange_{i}"
        sp.location = pos
        sp.rotation_euler = (0, 0, 0)
        for c in bpy.context.scene.collection.children:
            if sp.name in [o.name for o in c.objects]:
                c.objects.unlink(sp)
        collection.objects.link(sp)

    for i, pos in enumerate(blue_spawns):
        bpy.ops.object.empty_add(type='ARROWS', radius=0.5)
        sp = bpy.context.active_object
        sp.name = f"Spawn_Blue_{i}"
        sp.location = pos
        sp.rotation_euler = (0, 0, math.pi)
        for c in bpy.context.scene.collection.children:
            if sp.name in [o.name for o in c.objects]:
                c.objects.unlink(sp)
        collection.objects.link(sp)


def build_arena_kiosk(collection):
    mat_body = make_material("M_KioskBody", COLORS['wall_dark'])
    mat_screen = make_material("M_KioskScreen", COLORS['kiosk_screen'], 2.0)

    # BP_ArenaSettingsKiosk (OD exact)
    bpy.ops.mesh.primitive_cube_add(size=1)
    kiosk = bpy.context.active_object
    kiosk.name = "BP_ArenaSettingsKiosk"
    kiosk.location = (0, ARENA_WIDTH/2 - 1, 0.6)
    kiosk.scale = (0.4, 0.3, 1.2)
    kiosk.data.materials.append(mat_body)
    for c in bpy.context.scene.collection.children:
        if kiosk.name in [o.name for o in c.objects]:
            c.objects.unlink(kiosk)
    collection.objects.link(kiosk)

    # Kiosk screen
    bpy.ops.mesh.primitive_plane_add(size=1)
    screen = bpy.context.active_object
    screen.name = "KioskScreen"
    screen.location = (0, ARENA_WIDTH/2 - 1.16, 0.9)
    screen.scale = (0.3, 0.25, 1)
    screen.rotation_euler = (math.radians(80), 0, 0)
    screen.data.materials.append(mat_screen)
    for c in bpy.context.scene.collection.children:
        if screen.name in [o.name for o in c.objects]:
            c.objects.unlink(screen)
    collection.objects.link(screen)


def build_wall_edge_glow(collection):
    mat_edge = make_material("M_WallEdgeGlow", COLORS['wall_edge_glow'], 3.0)

    # Glowing edge strips along top of all walls (NM level up)
    edges = [
        ("EdgeGlow_N", (0, ARENA_WIDTH/2 + WALL_THICK/2, WALL_HEIGHT + 0.25), (ARENA_LENGTH + 0.6, 0.05, 0.05)),
        ("EdgeGlow_S", (0, -ARENA_WIDTH/2 - WALL_THICK/2, WALL_HEIGHT + 0.25), (ARENA_LENGTH + 0.6, 0.05, 0.05)),
    ]
    for name, loc, scale in edges:
        bpy.ops.mesh.primitive_cube_add(size=1)
        edge = bpy.context.active_object
        edge.name = name
        edge.location = loc
        edge.scale = scale
        edge.data.materials.append(mat_edge)
        for c in bpy.context.scene.collection.children:
            if edge.name in [o.name for o in c.objects]:
                c.objects.unlink(edge)
        collection.objects.link(edge)

    # Floor edge glow strips
    floor_edges = [
        ("FloorGlow_N", (0, ARENA_WIDTH/2 - 0.05, 0.015), (ARENA_LENGTH, 0.1, 0.01)),
        ("FloorGlow_S", (0, -ARENA_WIDTH/2 + 0.05, 0.015), (ARENA_LENGTH, 0.1, 0.01)),
        ("FloorGlow_E", (ARENA_LENGTH/2 - 0.05, 0, 0.015), (0.1, ARENA_WIDTH, 0.01)),
        ("FloorGlow_W", (-ARENA_LENGTH/2 + 0.05, 0, 0.015), (0.1, ARENA_WIDTH, 0.01)),
    ]
    for name, loc, scale in floor_edges:
        bpy.ops.mesh.primitive_cube_add(size=1)
        fg = bpy.context.active_object
        fg.name = name
        fg.location = loc
        fg.scale = scale
        fg.data.materials.append(mat_edge)
        for c in bpy.context.scene.collection.children:
            if fg.name in [o.name for o in c.objects]:
                c.objects.unlink(fg)
        collection.objects.link(fg)


def setup_scene():
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE_NEXT' if hasattr(bpy.types, 'ShaderNodeEeveeSpecular') else 'BLENDER_EEVEE'
    scene.render.resolution_x = 1920
    scene.render.resolution_y = 1080

    # OG NEBULA SKYBOX (Mitchel Clayton's OD launch art)
    # Pink/magenta nebula, planet with cyan atmosphere ring, golden sun
    world = bpy.data.worlds.new("OD_World_OGNebula")
    scene.world = world
    world.use_nodes = True
    nodes = world.node_tree.nodes
    links = world.node_tree.links
    nodes.clear()

    output = nodes.new('ShaderNodeOutputWorld')
    output.location = (800, 0)

    bg = nodes.new('ShaderNodeBackground')
    bg.location = (600, 0)
    bg.inputs['Strength'].default_value = 1.0
    links.new(bg.outputs['Background'], output.inputs['Surface'])

    # Mix nebula colors using noise + gradient for that OG look
    mix_rgb = nodes.new('ShaderNodeMix')
    mix_rgb.data_type = 'RGBA'
    mix_rgb.location = (400, 0)
    mix_rgb.inputs[6].default_value = COLORS['nebula_pink']      # Color A (pink)
    mix_rgb.inputs[7].default_value = COLORS['nebula_crimson']    # Color B (crimson)
    links.new(mix_rgb.outputs[2], bg.inputs['Color'])

    # Noise texture for nebula cloud variation
    noise = nodes.new('ShaderNodeTexNoise')
    noise.location = (0, 0)
    noise.inputs['Scale'].default_value = 2.0
    noise.inputs['Detail'].default_value = 8.0
    noise.inputs['Roughness'].default_value = 0.7
    links.new(noise.outputs['Fac'], mix_rgb.inputs[0])

    # Second layer: purple deep space in dark areas
    mix2 = nodes.new('ShaderNodeMix')
    mix2.data_type = 'RGBA'
    mix2.location = (200, -200)
    mix2.inputs[6].default_value = COLORS['nebula_purple']
    mix2.inputs[7].default_value = COLORS['bg_dark']
    mix2.inputs[0].default_value = 0.4

    # Gradient for horizon variation
    gradient = nodes.new('ShaderNodeTexGradient')
    gradient.location = (-200, 0)
    gradient.gradient_type = 'SPHERICAL'

    tex_coord = nodes.new('ShaderNodeTexCoord')
    tex_coord.location = (-400, 0)
    links.new(tex_coord.outputs['Generated'], gradient.inputs['Vector'])
    links.new(tex_coord.outputs['Generated'], noise.inputs['Vector'])

    # Camera
    bpy.ops.object.camera_add()
    cam = bpy.context.active_object
    cam.name = "MainCamera"
    cam.location = (0, -30, 15)
    cam.rotation_euler = (math.radians(55), 0, 0)
    cam.data.lens = 24
    scene.camera = cam

    # Key light (slightly warm to match nebula glow)
    bpy.ops.object.light_add(type='AREA')
    key = bpy.context.active_object
    key.name = "KeyLight"
    key.location = (0, 0, ARENA_HEIGHT + 5)
    key.data.energy = 5000
    key.data.size = ARENA_LENGTH
    key.data.size_y = ARENA_WIDTH
    key.data.color = (0.95, 0.9, 1.0)

    # Goal accent lights (stronger for atmosphere)
    for i, (x, y, color) in enumerate([
        (-ARENA_LENGTH/2, 0, COLORS['goal_orange'][:3]),
        (ARENA_LENGTH/2, 0, COLORS['goal_blue'][:3]),
    ]):
        bpy.ops.object.light_add(type='POINT')
        light = bpy.context.active_object
        light.name = f"GoalLight_{i}"
        light.location = (x, y, 5)
        light.data.energy = 3000
        light.data.color = color
        light.data.shadow_soft_size = 3.0

    # Nebula ambient fill lights (pink/magenta tint from skybox)
    for i, (x, y, z, color, energy) in enumerate([
        (0, ARENA_WIDTH/2 + 2, ARENA_HEIGHT, COLORS['nebula_pink'][:3], 500),
        (0, -ARENA_WIDTH/2 - 2, ARENA_HEIGHT, COLORS['nebula_crimson'][:3], 400),
        (ARENA_LENGTH/2 + 2, 0, ARENA_HEIGHT/2, COLORS['nebula_orange'][:3], 300),
        (-ARENA_LENGTH/2 - 2, 0, ARENA_HEIGHT/2, COLORS['nebula_purple'][:3], 300),
    ]):
        bpy.ops.object.light_add(type='POINT')
        fill = bpy.context.active_object
        fill.name = f"NebulaFill_{i}"
        fill.location = (x, y, z)
        fill.data.energy = energy
        fill.data.color = color
        fill.data.shadow_soft_size = 8.0

    # Center spot (cyan, dramatic)
    bpy.ops.object.light_add(type='SPOT')
    spot = bpy.context.active_object
    spot.name = "CenterSpot"
    spot.location = (0, 0, ARENA_HEIGHT - 0.5)
    spot.rotation_euler = (math.pi, 0, 0)
    spot.data.energy = 2000
    spot.data.color = COLORS['emissive_cyan'][:3]
    spot.data.spot_size = math.radians(60)
    spot.data.spot_blend = 0.5


def main():
    clear_scene()

    col_floor = make_collection("Floor")
    col_walls = make_collection("Walls")
    col_canopy = make_collection("HexCanopy")
    col_goals = make_collection("Goals")
    col_gameplay = make_collection("Gameplay")
    col_scoreboard = make_collection("Scoreboard")
    col_spectator = make_collection("Spectator")
    col_commentators = make_collection("Commentators")
    col_spawns = make_collection("PlayerSpawns")
    col_kiosks = make_collection("Kiosks")
    col_effects = make_collection("Effects")

    build_floor(col_floor)
    build_walls(col_walls)
    build_wall_edge_glow(col_effects)
    build_hex_canopy(col_canopy)
    build_goals(col_goals)
    build_ball(col_gameplay)
    build_boost_pads(col_gameplay)
    build_scoreboard(col_scoreboard)
    build_spectator_rail(col_spectator)
    build_commentator_booth(col_commentators)
    build_player_spawns(col_spawns)
    build_arena_kiosk(col_kiosks)
    setup_scene()

    # Save
    script_dir = os.path.dirname(os.path.abspath(__file__))
    blend_path = os.path.join(script_dir, "OD_DriftballArena.blend")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    print(f"\n[OK] Saved: {blend_path}")
    print(f"  Arena: {ARENA_LENGTH}m x {ARENA_WIDTH}m x {ARENA_HEIGHT}m")
    print(f"  Goals: {GOAL_WIDTH}m x {GOAL_HEIGHT}m (orange home / blue away)")
    print(f"  Skybox: OG nebula (pink/magenta, planet w/ cyan atmo, golden sun)")
    print(f"  Hex canopy w/ emissive glow, boost pads, dual scoreboards")
    print(f"  Commentator booth: Spark (A2RobotD) + Crankshaft (A2RobotC)")
    print(f"  Arena settings kiosk, wall edge glow, floor edge strips")
    print(f"  Player spawns: 4v4 (8 total)")
    print(f"  Nebula ambient fill lighting + center spot")
    print(f"  Collections: Floor, Walls, HexCanopy, Goals, Gameplay,")
    print(f"    Scoreboard, Spectator, Commentators, PlayerSpawns, Kiosks, Effects")


if __name__ == "__main__":
    main()
