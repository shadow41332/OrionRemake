"""
OrionRemake Arena - Blender Generator
Replicates the OD comp build curved arena style.

HOW TO USE:
1. Open Blender (3.6+ or 4.x)
2. Go to Scripting workspace (top tab)
3. Click "New" to create a new text block
4. Paste this entire script
5. Click "Run Script" (play button)
6. File > Export > FBX (.fbx)
   - Scale: 1.0
   - Apply Transform: checked
7. In UE5: Content Browser > Import > select the .fbx
   - Import Uniform Scale: 1.0

Arena shape: Rounded rectangle (like a hockey rink / OD comp arena)
"""

import bpy
import bmesh
import math
from mathutils import Vector, Matrix

# ========== CLEANUP ==========
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete()

for c in bpy.data.collections:
    if c.name != "Scene Collection":
        bpy.data.collections.remove(c)

# ========== COLLECTIONS ==========
arena_col = bpy.data.collections.new("Arena")
bpy.context.scene.collection.children.link(arena_col)

floor_col = bpy.data.collections.new("Floor")
arena_col.children.link(floor_col)

walls_col = bpy.data.collections.new("Walls")
arena_col.children.link(walls_col)

goals_col = bpy.data.collections.new("Goals")
arena_col.children.link(goals_col)

struct_col = bpy.data.collections.new("Structures")
arena_col.children.link(struct_col)

boost_col = bpy.data.collections.new("BoostPads")
arena_col.children.link(boost_col)

# ========== DIMENSIONS (meters, 1 BU = 1m) ==========
ARENA_LENGTH = 50.0       # total length
ARENA_WIDTH = 30.0         # total width
CORNER_RADIUS = 8.0        # rounded corner radius
WALL_HEIGHT = 2.0          # low wall height
WALL_THICKNESS = 0.3       # wall thickness
RAIL_HEIGHT = 3.5          # railing height
GOAL_WIDTH = 4.0           # goal opening width
GOAL_HEIGHT = 4.5          # goal structure height
GOAL_DEPTH = 3.0           # how far goal sticks out
TRUSS_HEIGHT = 8.0         # overhead truss framework height
FLOOR_THICKNESS = 0.2

CORNER_SEGMENTS = 16       # smoothness of corners


# ========== MATERIALS ==========
def make_mat(name, color, emission=0.0, metallic=0.0, roughness=0.5):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = color
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if emission > 0:
        bsdf.inputs["Emission Color"].default_value = color
        bsdf.inputs["Emission Strength"].default_value = emission
    return mat

mat_floor_blue = make_mat("Floor_Blue", (0.15, 0.45, 0.75, 1.0), 0, 0, 0.3)
mat_floor_white = make_mat("Floor_White", (0.9, 0.92, 0.95, 1.0), 0, 0, 0.2)
mat_wall = make_mat("Wall_White", (0.88, 0.9, 0.93, 1.0), 0, 0.1, 0.3)
mat_cyan_glow = make_mat("Cyan_Glow", (0.0, 0.85, 1.0, 1.0), 5.0, 0.3, 0.1)
mat_magenta = make_mat("Magenta_Accent", (0.9, 0.0, 0.75, 1.0), 3.0, 0.2, 0.1)
mat_goal_a = make_mat("Goal_Cyan", (0.1, 0.6, 0.85, 1.0), 1.0, 0.2, 0.2)
mat_goal_b = make_mat("Goal_Magenta", (0.7, 0.1, 0.6, 1.0), 1.0, 0.2, 0.2)
mat_metal = make_mat("Metal_Dark", (0.2, 0.22, 0.25, 1.0), 0, 0.9, 0.4)
mat_truss = make_mat("Truss_Metal", (0.15, 0.17, 0.2, 1.0), 0, 0.95, 0.35)
mat_boost_gold = make_mat("Boost_Gold", (0.85, 0.65, 0.1, 1.0), 2.0, 0.5, 0.2)
mat_boost_ring = make_mat("Boost_Ring", (0.0, 0.9, 1.0, 1.0), 4.0, 0.3, 0.1)


# ========== HELPER: Rounded rectangle outline ==========
def rounded_rect_points(length, width, radius, segments, z=0):
    """Generate points for a rounded rectangle (like a hockey rink)."""
    points = []
    hl = length / 2.0 - radius
    hw = width / 2.0 - radius

    corners = [
        (hl, hw, 0),          # top-right
        (-hl, hw, math.pi/2), # top-left
        (-hl, -hw, math.pi),  # bottom-left
        (hl, -hw, 3*math.pi/2), # bottom-right
    ]

    for cx, cy, start_angle in corners:
        for i in range(segments + 1):
            angle = start_angle + (math.pi / 2) * (i / segments)
            x = cx + radius * math.cos(angle)
            y = cy + radius * math.sin(angle)
            points.append((x, y, z))

    return points


# ========== FLOOR ==========
def build_floor():
    # Create rounded rectangle floor
    pts = rounded_rect_points(ARENA_LENGTH, ARENA_WIDTH, CORNER_RADIUS, CORNER_SEGMENTS, 0)

    mesh = bpy.data.meshes.new("Arena_Floor_Mesh")
    bm = bmesh.new()

    # Create floor face from outline
    verts = [bm.verts.new((p[0], p[1], 0)) for p in pts]
    bm.verts.ensure_lookup_table()
    face = bm.faces.new(verts)

    # Extrude down for thickness
    bmesh.ops.extrude_face_region(bm, geom=[face])
    bm.verts.ensure_lookup_table()
    for v in bm.verts:
        if v.co.z == 0 and not any(f in face.verts for f in [v]):
            pass
    # Move extruded verts down
    top_verts = set(face.verts)
    for v in bm.verts:
        if v not in top_verts and v.co.z == 0:
            v.co.z = -FLOOR_THICKNESS

    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new("Arena_Floor", mesh)
    obj.data.materials.append(mat_floor_blue)
    floor_col.objects.link(obj)

    # Center line
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0.01))
    cl = bpy.context.active_object
    cl.name = "Center_Line"
    cl.scale = (0.03, ARENA_WIDTH / 2 - 1, 0.005)
    cl.data.materials.append(mat_floor_white)
    floor_col.objects.link(cl)
    if cl.name in bpy.context.scene.collection.objects:
        bpy.context.scene.collection.objects.unlink(cl)

    # Center circle
    bpy.ops.mesh.primitive_torus_add(
        major_radius=3.5, minor_radius=0.03,
        major_segments=48, minor_segments=8,
        location=(0, 0, 0.01)
    )
    cc = bpy.context.active_object
    cc.name = "Center_Circle"
    cc.data.materials.append(mat_floor_white)
    floor_col.objects.link(cc)
    if cc.name in bpy.context.scene.collection.objects:
        bpy.context.scene.collection.objects.unlink(cc)

    # Floor logo area (white geometric shapes on the blue floor)
    # Large center diamond
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0.005))
    diamond = bpy.context.active_object
    diamond.name = "Floor_Diamond"
    diamond.scale = (6, 6, 0.005)
    diamond.rotation_euler.z = math.radians(45)
    diamond.data.materials.append(mat_floor_white)
    floor_col.objects.link(diamond)
    if diamond.name in bpy.context.scene.collection.objects:
        bpy.context.scene.collection.objects.unlink(diamond)

    # Arrow shapes pointing toward each goal
    for x_sign, name in [(1, "Arrow_A"), (-1, "Arrow_B")]:
        bpy.ops.mesh.primitive_cone_add(
            vertices=3, radius1=2.5, depth=0.01,
            location=(x_sign * 12, 0, 0.005)
        )
        arrow = bpy.context.active_object
        arrow.name = name
        arrow.rotation_euler.z = math.radians(90 if x_sign > 0 else -90)
        arrow.data.materials.append(mat_floor_white)
        floor_col.objects.link(arrow)
        if arrow.name in bpy.context.scene.collection.objects:
            bpy.context.scene.collection.objects.unlink(arrow)

    return obj


# ========== WALLS ==========
def build_walls():
    pts_outer = rounded_rect_points(ARENA_LENGTH, ARENA_WIDTH, CORNER_RADIUS, CORNER_SEGMENTS, 0)
    pts_inner = rounded_rect_points(
        ARENA_LENGTH - WALL_THICKNESS * 2,
        ARENA_WIDTH - WALL_THICKNESS * 2,
        CORNER_RADIUS - WALL_THICKNESS, CORNER_SEGMENTS, 0)

    mesh = bpy.data.meshes.new("Arena_Walls_Mesh")
    bm = bmesh.new()

    n = len(pts_outer)
    # Create outer and inner rings at bottom and top
    for z in [0, WALL_HEIGHT]:
        for p in pts_outer:
            bm.verts.new((p[0], p[1], z))
        for p in pts_inner:
            bm.verts.new((p[0], p[1], z))

    bm.verts.ensure_lookup_table()

    # Connect faces: outer wall (bottom ring to top ring)
    for i in range(n):
        i_next = (i + 1) % n
        # Outer face
        v1 = bm.verts[i]
        v2 = bm.verts[i_next]
        v3 = bm.verts[2 * n + i_next]
        v4 = bm.verts[2 * n + i]
        try:
            bm.faces.new([v1, v2, v3, v4])
        except:
            pass

        # Inner face
        v1 = bm.verts[n + i]
        v2 = bm.verts[n + i_next]
        v3 = bm.verts[3 * n + i_next]
        v4 = bm.verts[3 * n + i]
        try:
            bm.faces.new([v4, v3, v2, v1])
        except:
            pass

        # Top face (connecting outer top to inner top)
        v1 = bm.verts[2 * n + i]
        v2 = bm.verts[2 * n + i_next]
        v3 = bm.verts[3 * n + i_next]
        v4 = bm.verts[3 * n + i]
        try:
            bm.faces.new([v1, v2, v3, v4])
        except:
            pass

    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new("Arena_Walls", mesh)
    obj.data.materials.append(mat_wall)
    walls_col.objects.link(obj)

    # Cyan glow strip on top of walls
    for i, p in enumerate(pts_outer):
        if i % 4 == 0:
            p_next = pts_outer[(i + 4) % n]
            mid_x = (p[0] + p_next[0]) / 2
            mid_y = (p[1] + p_next[1]) / 2
            dx = p_next[0] - p[0]
            dy = p_next[1] - p[1]
            length = math.sqrt(dx*dx + dy*dy)
            angle = math.atan2(dy, dx)

            bpy.ops.mesh.primitive_cube_add(size=1,
                location=(mid_x, mid_y, WALL_HEIGHT + 0.03))
            strip = bpy.context.active_object
            strip.name = f"CyanStrip_{i}"
            strip.scale = (length / 2, 0.15, 0.03)
            strip.rotation_euler.z = angle
            strip.data.materials.append(mat_cyan_glow)
            walls_col.objects.link(strip)
            if strip.name in bpy.context.scene.collection.objects:
                bpy.context.scene.collection.objects.unlink(strip)

    # Railing posts along the wall
    for i in range(0, n, 8):
        p = pts_outer[i]
        bpy.ops.mesh.primitive_cylinder_add(
            radius=0.04, depth=RAIL_HEIGHT,
            location=(p[0], p[1], RAIL_HEIGHT / 2))
        post = bpy.context.active_object
        post.name = f"RailPost_{i}"
        post.data.materials.append(mat_metal)
        walls_col.objects.link(post)
        if post.name in bpy.context.scene.collection.objects:
            bpy.context.scene.collection.objects.unlink(post)

    # Railing bars (horizontal)
    for rail_z in [RAIL_HEIGHT - 0.3, RAIL_HEIGHT]:
        for i in range(0, n, 8):
            i_next = (i + 8) % n
            p1 = pts_outer[i]
            p2 = pts_outer[i_next]
            mid_x = (p1[0] + p2[0]) / 2
            mid_y = (p1[1] + p2[1]) / 2
            dx = p2[0] - p1[0]
            dy = p2[1] - p1[1]
            length = math.sqrt(dx*dx + dy*dy)
            angle = math.atan2(dy, dx)

            bpy.ops.mesh.primitive_cylinder_add(
                radius=0.025, depth=length,
                location=(mid_x, mid_y, rail_z))
            bar = bpy.context.active_object
            bar.name = f"RailBar_{i}_{rail_z:.0f}"
            bar.rotation_euler.y = math.pi / 2
            bar.rotation_euler.z = angle
            bar.data.materials.append(mat_wall)
            walls_col.objects.link(bar)
            if bar.name in bpy.context.scene.collection.objects:
                bpy.context.scene.collection.objects.unlink(bar)

    # Magenta accent stripe along floor edge
    for i in range(0, n, 2):
        i_next = (i + 2) % n
        p1 = pts_inner[i]
        p2 = pts_inner[i_next]
        mid_x = (p1[0] + p2[0]) / 2
        mid_y = (p1[1] + p2[1]) / 2
        dx = p2[0] - p1[0]
        dy = p2[1] - p1[1]
        length = math.sqrt(dx*dx + dy*dy)
        angle = math.atan2(dy, dx)

        bpy.ops.mesh.primitive_cube_add(size=1,
            location=(mid_x, mid_y, 0.01))
        stripe = bpy.context.active_object
        stripe.name = f"MagentaStripe_{i}"
        stripe.scale = (length / 2, 0.15, 0.005)
        stripe.rotation_euler.z = angle
        stripe.data.materials.append(mat_magenta)
        walls_col.objects.link(stripe)
        if stripe.name in bpy.context.scene.collection.objects:
            bpy.context.scene.collection.objects.unlink(stripe)

    return obj


# ========== GOALS (angled hexagonal structures) ==========
def build_goals():
    for side, x_sign, mat_goal in [("A", 1, mat_goal_a), ("B", -1, mat_goal_b)]:
        gx = x_sign * (ARENA_LENGTH / 2 - 0.5)

        # Main goal backboard (angled hexagonal shape)
        bpy.ops.mesh.primitive_cube_add(size=1, location=(gx, 0, GOAL_HEIGHT / 2))
        back = bpy.context.active_object
        back.name = f"Goal_{side}_Backboard"
        back.scale = (GOAL_DEPTH / 2, GOAL_WIDTH, GOAL_HEIGHT / 2)
        back.data.materials.append(mat_goal)
        goals_col.objects.link(back)
        if back.name in bpy.context.scene.collection.objects:
            bpy.context.scene.collection.objects.unlink(back)

        # Angled top (sloped roof of the goal)
        bpy.ops.mesh.primitive_cube_add(size=1,
            location=(gx - x_sign * 0.8, 0, GOAL_HEIGHT + 0.3))
        roof = bpy.context.active_object
        roof.name = f"Goal_{side}_Roof"
        roof.scale = (GOAL_DEPTH / 2 + 0.5, GOAL_WIDTH + 0.5, 0.15)
        roof.rotation_euler.y = x_sign * math.radians(15)
        roof.data.materials.append(mat_goal)
        goals_col.objects.link(roof)
        if roof.name in bpy.context.scene.collection.objects:
            bpy.context.scene.collection.objects.unlink(roof)

        # Goal opening frame (the actual target)
        # Left pillar
        bpy.ops.mesh.primitive_cube_add(size=1,
            location=(gx - x_sign * 0.1, -GOAL_WIDTH / 2 + 0.15, GOAL_HEIGHT * 0.4))
        pillar = bpy.context.active_object
        pillar.name = f"Goal_{side}_PillarL"
        pillar.scale = (0.15, 0.15, GOAL_HEIGHT * 0.4)
        pillar.data.materials.append(mat_metal)
        goals_col.objects.link(pillar)
        if pillar.name in bpy.context.scene.collection.objects:
            bpy.context.scene.collection.objects.unlink(pillar)

        # Right pillar
        bpy.ops.mesh.primitive_cube_add(size=1,
            location=(gx - x_sign * 0.1, GOAL_WIDTH / 2 - 0.15, GOAL_HEIGHT * 0.4))
        pillar = bpy.context.active_object
        pillar.name = f"Goal_{side}_PillarR"
        pillar.scale = (0.15, 0.15, GOAL_HEIGHT * 0.4)
        pillar.data.materials.append(mat_metal)
        goals_col.objects.link(pillar)
        if pillar.name in bpy.context.scene.collection.objects:
            bpy.context.scene.collection.objects.unlink(pillar)

        # Top crossbar
        bpy.ops.mesh.primitive_cube_add(size=1,
            location=(gx - x_sign * 0.1, 0, GOAL_HEIGHT * 0.8))
        crossbar = bpy.context.active_object
        crossbar.name = f"Goal_{side}_Crossbar"
        crossbar.scale = (0.12, GOAL_WIDTH / 2, 0.12)
        crossbar.data.materials.append(mat_metal)
        goals_col.objects.link(crossbar)
        if crossbar.name in bpy.context.scene.collection.objects:
            bpy.context.scene.collection.objects.unlink(crossbar)

        # Glow fill (the goal target area, emissive)
        glow_mat = mat_cyan_glow if side == "A" else mat_magenta
        bpy.ops.mesh.primitive_plane_add(size=1,
            location=(gx - x_sign * 0.05, 0, GOAL_HEIGHT * 0.4))
        glow = bpy.context.active_object
        glow.name = f"Goal_{side}_GlowTarget"
        glow.scale = (1, GOAL_WIDTH / 2 - 0.3, GOAL_HEIGHT * 0.4 - 0.2)
        glow.rotation_euler.y = math.pi / 2
        glow.data.materials.append(glow_mat)
        goals_col.objects.link(glow)
        if glow.name in bpy.context.scene.collection.objects:
            bpy.context.scene.collection.objects.unlink(glow)

        # Side walls of goal box
        for y_sign, wname in [(-1, "WallL"), (1, "WallR")]:
            bpy.ops.mesh.primitive_cube_add(size=1,
                location=(gx - x_sign * GOAL_DEPTH / 4,
                          y_sign * (GOAL_WIDTH / 2),
                          GOAL_HEIGHT / 2))
            gwall = bpy.context.active_object
            gwall.name = f"Goal_{side}_{wname}"
            gwall.scale = (GOAL_DEPTH / 4, 0.1, GOAL_HEIGHT / 2)
            gwall.data.materials.append(mat_goal)
            goals_col.objects.link(gwall)
            if gwall.name in bpy.context.scene.collection.objects:
                bpy.context.scene.collection.objects.unlink(gwall)


# ========== TRUSS FRAMEWORK (overhead scaffold) ==========
def build_truss():
    # Main ring of truss beams around the arena
    pts = rounded_rect_points(ARENA_LENGTH + 4, ARENA_WIDTH + 4, CORNER_RADIUS + 2, 8, TRUSS_HEIGHT)
    n = len(pts)

    for i in range(n):
        i_next = (i + 1) % n
        p1 = pts[i]
        p2 = pts[i_next]
        mid_x = (p1[0] + p2[0]) / 2
        mid_y = (p1[1] + p2[1]) / 2
        dx = p2[0] - p1[0]
        dy = p2[1] - p1[1]
        length = math.sqrt(dx*dx + dy*dy)
        angle = math.atan2(dy, dx)

        if length < 0.1:
            continue

        # Horizontal beam
        bpy.ops.mesh.primitive_cylinder_add(
            radius=0.08, depth=length,
            location=(mid_x, mid_y, TRUSS_HEIGHT))
        beam = bpy.context.active_object
        beam.name = f"Truss_Beam_{i}"
        beam.rotation_euler.y = math.pi / 2
        beam.rotation_euler.z = angle
        beam.data.materials.append(mat_truss)
        struct_col.objects.link(beam)
        if beam.name in bpy.context.scene.collection.objects:
            bpy.context.scene.collection.objects.unlink(beam)

    # Vertical support columns (every few points around the perimeter)
    wall_pts = rounded_rect_points(ARENA_LENGTH + 2, ARENA_WIDTH + 2, CORNER_RADIUS + 1, CORNER_SEGMENTS, 0)
    for i in range(0, len(wall_pts), 12):
        p = wall_pts[i]
        bpy.ops.mesh.primitive_cylinder_add(
            radius=0.1, depth=TRUSS_HEIGHT,
            location=(p[0], p[1], TRUSS_HEIGHT / 2))
        col = bpy.context.active_object
        col.name = f"Truss_Column_{i}"
        col.data.materials.append(mat_truss)
        struct_col.objects.link(col)
        if col.name in bpy.context.scene.collection.objects:
            bpy.context.scene.collection.objects.unlink(col)

    # Cross beams (spanning the arena at intervals)
    for x_pos in [-15, -7.5, 0, 7.5, 15]:
        bpy.ops.mesh.primitive_cylinder_add(
            radius=0.06, depth=ARENA_WIDTH + 4,
            location=(x_pos, 0, TRUSS_HEIGHT))
        xbeam = bpy.context.active_object
        xbeam.name = f"Truss_Cross_{x_pos:.0f}"
        xbeam.rotation_euler.x = math.pi / 2
        xbeam.data.materials.append(mat_truss)
        struct_col.objects.link(xbeam)
        if xbeam.name in bpy.context.scene.collection.objects:
            bpy.context.scene.collection.objects.unlink(xbeam)

    # Diagonal bracing on the truss
    for x_pos in [-11, -4, 4, 11]:
        for y_sign in [-1, 1]:
            hw = ARENA_WIDTH / 2 + 2
            bpy.ops.mesh.primitive_cylinder_add(
                radius=0.04,
                depth=math.sqrt(7.5**2 + hw**2) * 0.3,
                location=(x_pos, y_sign * hw * 0.5, TRUSS_HEIGHT))
            diag = bpy.context.active_object
            diag.name = f"Truss_Diag_{x_pos:.0f}_{y_sign}"
            diag.rotation_euler.z = math.atan2(y_sign * 1, 1) * 0.5
            diag.rotation_euler.y = math.pi / 2
            diag.data.materials.append(mat_truss)
            struct_col.objects.link(diag)
            if diag.name in bpy.context.scene.collection.objects:
                bpy.context.scene.collection.objects.unlink(diag)


# ========== BOOST PADS ==========
def build_boost_pads():
    positions = [
        (15, -9), (15, 9),
        (0, -12), (0, 12),
        (-15, -9), (-15, 9),
    ]

    for i, (bx, by) in enumerate(positions):
        # Base platform (circular)
        bpy.ops.mesh.primitive_cylinder_add(
            radius=0.8, depth=0.15,
            location=(bx, by, 0.075))
        base = bpy.context.active_object
        base.name = f"Boost_Base_{i}"
        base.data.materials.append(mat_metal)
        boost_col.objects.link(base)
        if base.name in bpy.context.scene.collection.objects:
            bpy.context.scene.collection.objects.unlink(base)

        # Glowing ring
        bpy.ops.mesh.primitive_torus_add(
            major_radius=0.7, minor_radius=0.04,
            major_segments=32, minor_segments=8,
            location=(bx, by, 0.16))
        ring = bpy.context.active_object
        ring.name = f"Boost_Ring_{i}"
        ring.data.materials.append(mat_boost_ring)
        boost_col.objects.link(ring)
        if ring.name in bpy.context.scene.collection.objects:
            bpy.context.scene.collection.objects.unlink(ring)

        # Center pad (gold)
        bpy.ops.mesh.primitive_cylinder_add(
            radius=0.5, depth=0.08,
            location=(bx, by, 0.19))
        pad = bpy.context.active_object
        pad.name = f"Boost_Pad_{i}"
        pad.data.materials.append(mat_boost_gold)
        boost_col.objects.link(pad)
        if pad.name in bpy.context.scene.collection.objects:
            bpy.context.scene.collection.objects.unlink(pad)

        # Small dots around the pad (like OD)
        for j in range(6):
            angle = (2 * math.pi * j) / 6
            dx = 0.6 * math.cos(angle)
            dy = 0.6 * math.sin(angle)
            bpy.ops.mesh.primitive_cylinder_add(
                radius=0.05, depth=0.02,
                location=(bx + dx, by + dy, 0.16))
            dot = bpy.context.active_object
            dot.name = f"Boost_Dot_{i}_{j}"
            dot.data.materials.append(mat_boost_ring)
            boost_col.objects.link(dot)
            if dot.name in bpy.context.scene.collection.objects:
                bpy.context.scene.collection.objects.unlink(dot)


# ========== STATION KIOSK ==========
def build_station():
    sx = ARENA_LENGTH / 2 + 5

    # Kiosk body
    bpy.ops.mesh.primitive_cube_add(size=1, location=(sx, 0, 1.5))
    body = bpy.context.active_object
    body.name = "Station_Body"
    body.scale = (0.8, 1.5, 1.5)
    body.data.materials.append(mat_metal)
    struct_col.objects.link(body)
    if body.name in bpy.context.scene.collection.objects:
        bpy.context.scene.collection.objects.unlink(body)

    # Screen
    bpy.ops.mesh.primitive_plane_add(size=1, location=(sx - 0.42, 0, 1.8))
    screen = bpy.context.active_object
    screen.name = "Station_Screen"
    screen.scale = (1, 1.2, 1.0)
    screen.rotation_euler.y = math.pi / 2
    screen.data.materials.append(mat_cyan_glow)
    struct_col.objects.link(screen)
    if screen.name in bpy.context.scene.collection.objects:
        bpy.context.scene.collection.objects.unlink(screen)


# ========== SCOREBOARD ==========
def build_scoreboard():
    # Floating scoreboard above center
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, TRUSS_HEIGHT - 1))
    sb = bpy.context.active_object
    sb.name = "Scoreboard"
    sb.scale = (3.0, 1.0, 0.5)
    sb.data.materials.append(mat_metal)
    struct_col.objects.link(sb)
    if sb.name in bpy.context.scene.collection.objects:
        bpy.context.scene.collection.objects.unlink(sb)

    # Screen faces (4 sides)
    for rot_z, name in [(0, "Screen_Front"), (math.pi, "Screen_Back")]:
        y_off = 0.52 if rot_z == 0 else -0.52
        bpy.ops.mesh.primitive_plane_add(size=1, location=(0, y_off, TRUSS_HEIGHT - 1))
        scr = bpy.context.active_object
        scr.name = name
        scr.scale = (2.8, 1, 0.4)
        scr.rotation_euler.x = math.pi / 2
        scr.data.materials.append(mat_cyan_glow)
        struct_col.objects.link(scr)
        if scr.name in bpy.context.scene.collection.objects:
            bpy.context.scene.collection.objects.unlink(scr)


# ========== BUILD EVERYTHING ==========
print("Building OrionRemake Arena...")
build_floor()
print("  Floor done")
build_walls()
print("  Walls done")
build_goals()
print("  Goals done")
build_truss()
print("  Truss framework done")
build_boost_pads()
print("  Boost pads done")
build_station()
print("  Station done")
build_scoreboard()
print("  Scoreboard done")

# Set viewport
for area in bpy.context.screen.areas:
    if area.type == 'VIEW_3D':
        for space in area.spaces:
            if space.type == 'VIEW_3D':
                space.shading.type = 'MATERIAL'
                space.clip_end = 500

print("")
print("=== OrionRemake Comp Arena COMPLETE ===")
print("50m x 30m rounded arena")
print("Curved walls, portal goals, overhead truss, 6 boost pads")
print("")
print("EXPORT: File > Export > FBX")
print("  Scale: 1.0, Apply Transform: ON")
print("IMPORT in UE5: Content Browser > Import")
print("  Scale: 100 (Blender meters to UE cm)")
