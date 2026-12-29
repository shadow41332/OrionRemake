"""
OrionRemake Arena - Blender Generator v3
Matches the OD comp build visual style from reference videos.
v3: hex wireframe canopy ceiling, improved wall capping, cyan grid lines.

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
   - Import Uniform Scale: 100 (Blender m -> UE cm)

Arena: Rounded rectangle, white floor with team color patterns,
glass walls, stadium platforms, hex canopy ceiling, OD lamp posts,
hexagonal tunnel goals with domes.
"""

import bpy
import bmesh
import math
from mathutils import Vector, Matrix

# ========== CLEANUP ==========
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete()
for m in list(bpy.data.meshes):
    bpy.data.meshes.remove(m)
for m in list(bpy.data.materials):
    bpy.data.materials.remove(m)
for c in list(bpy.data.collections):
    if c.name != "Scene Collection":
        bpy.data.collections.remove(c)

# ========== COLLECTIONS ==========
def col(name, parent=None):
    c = bpy.data.collections.new(name)
    (parent or bpy.context.scene.collection).children.link(c)
    return c

arena_col = col("Arena")
floor_col = col("Floor", arena_col)
walls_col = col("Walls", arena_col)
platform_col = col("Platforms", arena_col)
goals_col = col("Goals", arena_col)
struct_col = col("Structures", arena_col)
boost_col = col("BoostPads", arena_col)
lamps_col = col("LampPosts", arena_col)
canopy_col = col("HexCanopy", arena_col)

# ========== DIMENSIONS (meters) ==========
ARENA_LENGTH = 50.0
ARENA_WIDTH = 30.0
CORNER_RADIUS = 8.0
WALL_HEIGHT = 1.8
WALL_THICKNESS = 0.25
PLATFORM_HEIGHT = 2.5
PLATFORM_WIDTH = 5.0
GOAL_WIDTH = 5.0
GOAL_HEIGHT = 5.0
GOAL_DEPTH = 4.0
FLOOR_THICKNESS = 0.2
CORNER_SEGMENTS = 20
LAMP_HEIGHT = 7.0

# ========== MATERIALS ==========
def make_mat(name, rgba, emission=0.0, metallic=0.0, roughness=0.5, alpha=1.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = rgba
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        mat.blend_method = 'BLEND' if hasattr(mat, 'blend_method') else None
        mat.use_backface_culling = False
    if emission > 0:
        bsdf.inputs["Emission Color"].default_value = rgba
        bsdf.inputs["Emission Strength"].default_value = emission
    return mat

# Floor and walls
mat_floor_white = make_mat("Floor_White", (0.92, 0.93, 0.95, 1), 0, 0, 0.15)
mat_wall_glass = make_mat("Wall_Glass", (0.85, 0.9, 0.95, 1), 0.2, 0.1, 0.1, 0.4)
mat_wall_solid = make_mat("Wall_Solid", (0.9, 0.92, 0.94, 1), 0, 0.1, 0.25)
mat_platform_base = make_mat("Platform_Base", (0.88, 0.9, 0.93, 1), 0, 0.05, 0.3)

# Team colors
mat_cyan_floor = make_mat("Cyan_Floor", (0.1, 0.65, 0.85, 1), 0.3, 0, 0.2)
mat_purple_floor = make_mat("Purple_Floor", (0.45, 0.1, 0.7, 1), 0.3, 0, 0.2)
mat_cyan_glow = make_mat("Cyan_Glow", (0.0, 0.85, 1.0, 1), 6.0, 0.3, 0.1)
mat_magenta_glow = make_mat("Magenta_Glow", (0.95, 0.0, 0.8, 1), 6.0, 0.3, 0.1)
mat_purple_glow = make_mat("Purple_Glow", (0.5, 0.05, 0.85, 1), 5.0, 0.2, 0.15)
mat_orange_accent = make_mat("Orange_Accent", (0.95, 0.6, 0.05, 1), 2.0, 0.3, 0.2)

# Goals
mat_goal_cyan = make_mat("Goal_Cyan", (0.15, 0.7, 0.9, 1), 1.5, 0.15, 0.2)
mat_goal_purple = make_mat("Goal_Purple", (0.5, 0.1, 0.75, 1), 1.5, 0.15, 0.2)

# Metal and structures
mat_metal = make_mat("Metal_Dark", (0.2, 0.22, 0.25, 1), 0, 0.9, 0.4)
mat_metal_light = make_mat("Metal_Light", (0.85, 0.87, 0.9, 1), 0, 0.5, 0.3)
mat_truss = make_mat("Truss_Metal", (0.12, 0.14, 0.18, 1), 0, 0.95, 0.3)

# Boost pads
mat_boost_gold = make_mat("Boost_Gold", (0.9, 0.7, 0.1, 1), 2.5, 0.5, 0.2)
mat_boost_ring = make_mat("Boost_Ring", (0.0, 0.95, 1.0, 1), 5.0, 0.3, 0.1)

# Station
mat_screen = make_mat("Screen_Blue", (0.1, 0.4, 0.8, 1), 3.0, 0, 0.1)
mat_magenta_bar = make_mat("Magenta_Bar", (0.9, 0.0, 0.7, 1), 2.0, 0.3, 0.2)

# Canopy
mat_canopy_beam = make_mat("Canopy_Beam", (0.08, 0.1, 0.14, 1), 0, 0.95, 0.35)
mat_canopy_edge = make_mat("Canopy_Edge_Cyan", (0.0, 0.7, 0.9, 1), 3.0, 0.3, 0.15)


# ========== HELPERS ==========
def link_to(obj, collection):
    collection.objects.link(obj)
    for c in obj.users_collection:
        if c != collection:
            c.objects.unlink(obj)

def rounded_rect_points(length, width, radius, segments, z=0):
    points = []
    hl = length / 2.0 - radius
    hw = width / 2.0 - radius
    corners = [
        (hl, hw, 0),
        (-hl, hw, math.pi / 2),
        (-hl, -hw, math.pi),
        (hl, -hw, 3 * math.pi / 2),
    ]
    for cx, cy, start_angle in corners:
        for i in range(segments + 1):
            angle = start_angle + (math.pi / 2) * (i / segments)
            x = cx + radius * math.cos(angle)
            y = cy + radius * math.sin(angle)
            points.append((x, y, z))
    return points

def add_cube(name, loc, scale, mat, collection):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    obj.data.materials.append(mat)
    link_to(obj, collection)
    return obj

def add_cyl(name, loc, radius, depth, mat, collection):
    bpy.ops.mesh.primitive_cylinder_add(radius=radius, depth=depth, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.data.materials.append(mat)
    link_to(obj, collection)
    return obj

def seg_between(p1, p2):
    dx = p2[0] - p1[0]
    dy = p2[1] - p1[1]
    length = math.sqrt(dx * dx + dy * dy)
    angle = math.atan2(dy, dx)
    mid = ((p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2)
    return mid, length, angle


# ========== FLOOR ==========
def build_floor():
    pts = rounded_rect_points(ARENA_LENGTH, ARENA_WIDTH, CORNER_RADIUS, CORNER_SEGMENTS, 0)
    mesh = bpy.data.meshes.new("Floor_Mesh")
    bm = bmesh.new()
    verts = [bm.verts.new((p[0], p[1], 0)) for p in pts]
    bm.verts.ensure_lookup_table()
    bm.faces.new(verts)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("Arena_Floor", mesh)
    obj.data.materials.append(mat_floor_white)
    floor_col.objects.link(obj)

    # Floor underside (thickness)
    add_cube("Floor_Base", (0, 0, -FLOOR_THICKNESS / 2),
             (ARENA_LENGTH / 2, ARENA_WIDTH / 2, FLOOR_THICKNESS / 2),
             mat_metal, floor_col)

    # ---- TEAM COLOR ZONES ----
    # Cyan half (positive X)
    for i, (x, y, sx, sy) in enumerate([
        (12, 0, 12, 14),    # main zone fill
        (18, 6, 4, 5),      # corner accent
        (18, -6, 4, 5),     # corner accent
        (8, 0, 3, 8),       # center strip
    ]):
        add_cube(f"CyanZone_{i}", (x, y, 0.005), (sx, sy, 0.003), mat_cyan_floor, floor_col)

    # Purple half (negative X)
    for i, (x, y, sx, sy) in enumerate([
        (-12, 0, 12, 14),
        (-18, 6, 4, 5),
        (-18, -6, 4, 5),
        (-8, 0, 3, 8),
    ]):
        add_cube(f"PurpleZone_{i}", (x, y, 0.005), (sx, sy, 0.003), mat_purple_floor, floor_col)

    # ---- GEOMETRIC PATTERNS (white shapes on colored zones) ----
    # Triangles pointing at goals
    for x_sign, name in [(1, "ArrowCyan"), (-1, "ArrowMag")]:
        bpy.ops.mesh.primitive_cone_add(
            vertices=3, radius1=3.5, depth=0.008,
            location=(x_sign * 14, 0, 0.008))
        t = bpy.context.active_object
        t.name = name
        t.rotation_euler.z = math.radians(90 if x_sign > 0 else -90)
        t.data.materials.append(mat_floor_white)
        link_to(t, floor_col)

    # Diamond shapes scattered on team zones
    for i, (x, y, s) in enumerate([
        (10, 5, 2), (10, -5, 2), (16, 0, 1.5),
        (-10, 5, 2), (-10, -5, 2), (-16, 0, 1.5),
        (6, 8, 1.2), (-6, 8, 1.2), (6, -8, 1.2), (-6, -8, 1.2),
    ]):
        c = add_cube(f"FloorDiamond_{i}", (x, y, 0.008), (s, s, 0.003), mat_floor_white, floor_col)
        c.rotation_euler.z = math.radians(45)

    # Center line
    add_cube("CenterLine", (0, 0, 0.008), (0.04, ARENA_WIDTH / 2 - 2, 0.003), mat_floor_white, floor_col)

    # Center circle ring
    bpy.ops.mesh.primitive_torus_add(
        major_radius=4.0, minor_radius=0.06,
        major_segments=48, minor_segments=8,
        location=(0, 0, 0.01))
    cc = bpy.context.active_object
    cc.name = "CenterCircle"
    cc.data.materials.append(mat_floor_white)
    link_to(cc, floor_col)

    # Center dot
    add_cyl("CenterDot", (0, 0, 0.008), 0.3, 0.008, mat_floor_white, floor_col)


# ========== WALLS (glass-like curved) ==========
def build_walls():
    pts_o = rounded_rect_points(ARENA_LENGTH, ARENA_WIDTH, CORNER_RADIUS, CORNER_SEGMENTS, 0)
    pts_i = rounded_rect_points(
        ARENA_LENGTH - WALL_THICKNESS * 2,
        ARENA_WIDTH - WALL_THICKNESS * 2,
        CORNER_RADIUS - WALL_THICKNESS, CORNER_SEGMENTS, 0)

    n = len(pts_o)
    mesh = bpy.data.meshes.new("Walls_Mesh")
    bm = bmesh.new()

    for z in [0, WALL_HEIGHT]:
        for p in pts_o:
            bm.verts.new((p[0], p[1], z))
        for p in pts_i:
            bm.verts.new((p[0], p[1], z))
    bm.verts.ensure_lookup_table()

    for i in range(n):
        j = (i + 1) % n
        try:
            bm.faces.new([bm.verts[i], bm.verts[j],
                          bm.verts[2*n+j], bm.verts[2*n+i]])
        except: pass
        try:
            bm.faces.new([bm.verts[n+i], bm.verts[3*n+i],
                          bm.verts[3*n+j], bm.verts[n+j]])
        except: pass
        try:
            bm.faces.new([bm.verts[2*n+i], bm.verts[2*n+j],
                          bm.verts[3*n+j], bm.verts[3*n+i]])
        except: pass

    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("Arena_Walls", mesh)
    obj.data.materials.append(mat_wall_glass)
    walls_col.objects.link(obj)

    # Solid base rail at floor level
    for i in range(0, n, 3):
        j = (i + 3) % n
        mid, length, angle = seg_between(pts_o[i], pts_o[j])
        if length < 0.1:
            continue
        c = add_cube(f"BaseRail_{i}", (mid[0], mid[1], 0.1),
                     (length / 2, 0.12, 0.1), mat_wall_solid, walls_col)
        c.rotation_euler.z = angle

    # Top rail (white solid bar on top of glass)
    for i in range(0, n, 3):
        j = (i + 3) % n
        mid, length, angle = seg_between(pts_o[i], pts_o[j])
        if length < 0.1:
            continue
        c = add_cube(f"TopRail_{i}", (mid[0], mid[1], WALL_HEIGHT),
                     (length / 2, 0.1, 0.05), mat_wall_solid, walls_col)
        c.rotation_euler.z = angle

    # Cyan glow strip on top of walls
    for i in range(0, n, 4):
        j = (i + 4) % n
        mid, length, angle = seg_between(pts_o[i], pts_o[j])
        if length < 0.1:
            continue
        c = add_cube(f"CyanStrip_{i}", (mid[0], mid[1], WALL_HEIGHT + 0.06),
                     (length / 2, 0.08, 0.02), mat_cyan_glow, walls_col)
        c.rotation_euler.z = angle


# ========== ELEVATED STADIUM PLATFORMS ==========
def build_platforms():
    pts_out = rounded_rect_points(
        ARENA_LENGTH + PLATFORM_WIDTH * 2 + 2,
        ARENA_WIDTH + PLATFORM_WIDTH * 2 + 2,
        CORNER_RADIUS + PLATFORM_WIDTH + 1, CORNER_SEGMENTS, 0)
    pts_in = rounded_rect_points(
        ARENA_LENGTH + 1, ARENA_WIDTH + 1,
        CORNER_RADIUS + 0.5, CORNER_SEGMENTS, 0)

    n = len(pts_out)
    mesh = bpy.data.meshes.new("Platform_Mesh")
    bm = bmesh.new()

    # Platform surface at PLATFORM_HEIGHT
    for p in pts_out:
        bm.verts.new((p[0], p[1], PLATFORM_HEIGHT))
    for p in pts_in:
        bm.verts.new((p[0], p[1], PLATFORM_HEIGHT))
    bm.verts.ensure_lookup_table()

    # Create faces between outer and inner rings
    for i in range(n):
        j = (i + 1) % n
        try:
            bm.faces.new([bm.verts[i], bm.verts[j],
                          bm.verts[n + j], bm.verts[n + i]])
        except: pass

    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("Stadium_Platform", mesh)
    obj.data.materials.append(mat_platform_base)
    platform_col.objects.link(obj)

    # Platform front face (vertical face from floor to platform)
    for i in range(0, n, 4):
        j = (i + 4) % n
        p1 = pts_in[i]
        p2 = pts_in[j]
        mid, length, angle = seg_between(p1, p2)
        if length < 0.1:
            continue
        c = add_cube(f"PlatformFace_{i}",
                     (mid[0], mid[1], PLATFORM_HEIGHT / 2),
                     (length / 2, 0.08, PLATFORM_HEIGHT / 2),
                     mat_wall_solid, platform_col)
        c.rotation_euler.z = angle

    # Curved magenta rails along platform inner edge (thick tubular pipes)
    for i in range(0, n, 3):
        j = (i + 3) % n
        p1 = pts_in[i]
        p2 = pts_in[j]
        mid, length, angle = seg_between(p1, p2)
        if length < 0.3:
            continue
        bpy.ops.mesh.primitive_cylinder_add(
            radius=0.12, depth=length,
            location=(mid[0], mid[1], PLATFORM_HEIGHT + 0.15))
        rail = bpy.context.active_object
        rail.name = f"MagentaRail_{i}"
        rail.rotation_euler.y = math.pi / 2
        rail.rotation_euler.z = angle
        rail.data.materials.append(mat_magenta_glow)
        link_to(rail, platform_col)

    # Orange accent bars on outer platform edge
    for i in range(0, n, 8):
        j = (i + 8) % n
        p1 = pts_out[i]
        p2 = pts_out[j]
        mid, length, angle = seg_between(p1, p2)
        if length < 0.5:
            continue
        c = add_cube(f"OrangeEdge_{i}",
                     (mid[0], mid[1], PLATFORM_HEIGHT + 0.03),
                     (length / 2, 0.15, 0.03),
                     mat_orange_accent, platform_col)
        c.rotation_euler.z = angle


# ========== LAMP POSTS (OD signature style) ==========
def build_lamps():
    pts = rounded_rect_points(
        ARENA_LENGTH + PLATFORM_WIDTH + 1,
        ARENA_WIDTH + PLATFORM_WIDTH + 1,
        CORNER_RADIUS + PLATFORM_WIDTH / 2, CORNER_SEGMENTS, 0)
    n = len(pts)

    for idx in range(0, n, 4):
        p = pts[idx]
        # Compute outward direction for arm angle
        cx, cy = 0, 0
        dx = p[0] - cx
        dy = p[1] - cy
        dist = math.sqrt(dx*dx + dy*dy)
        if dist < 0.1:
            continue
        nx = dx / dist
        ny = dy / dist
        arm_angle = math.atan2(ny, nx)

        # Main pole (white/light metal)
        pole = add_cyl(f"Lamp_Pole_{idx}", (p[0], p[1], LAMP_HEIGHT / 2),
                       0.06, LAMP_HEIGHT, mat_metal_light, lamps_col)

        # Angled arm (the characteristic OD street-lamp arm)
        arm_len = 1.8
        arm_tip_x = p[0] + nx * arm_len * 0.7
        arm_tip_y = p[1] + ny * arm_len * 0.7
        arm_mid_x = (p[0] + arm_tip_x) / 2
        arm_mid_y = (p[1] + arm_tip_y) / 2

        bpy.ops.mesh.primitive_cylinder_add(
            radius=0.04, depth=arm_len,
            location=(arm_mid_x, arm_mid_y, LAMP_HEIGHT - 0.3))
        arm = bpy.context.active_object
        arm.name = f"Lamp_Arm_{idx}"
        arm.rotation_euler.y = math.radians(70)
        arm.rotation_euler.z = arm_angle
        arm.data.materials.append(mat_metal_light)
        link_to(arm, lamps_col)

        # Second arm (opposite side, angling inward over arena)
        arm2_tip_x = p[0] - nx * arm_len * 0.5
        arm2_tip_y = p[1] - ny * arm_len * 0.5
        arm2_mid_x = (p[0] + arm2_tip_x) / 2
        arm2_mid_y = (p[1] + arm2_tip_y) / 2

        bpy.ops.mesh.primitive_cylinder_add(
            radius=0.04, depth=arm_len * 0.8,
            location=(arm2_mid_x, arm2_mid_y, LAMP_HEIGHT + 0.2))
        arm2 = bpy.context.active_object
        arm2.name = f"Lamp_Arm2_{idx}"
        arm2.rotation_euler.y = math.radians(60)
        arm2.rotation_euler.z = arm_angle + math.pi
        arm2.data.materials.append(mat_metal_light)
        link_to(arm2, lamps_col)

        # Light fitting at end of outer arm
        add_cyl(f"Lamp_Light_{idx}",
                (arm_tip_x, arm_tip_y, LAMP_HEIGHT - 0.1),
                0.12, 0.06, mat_cyan_glow, lamps_col)


# ========== GOALS (hexagonal tunnel with dome) ==========
def build_goals():
    for side, x_sign, mat_g, mat_glow in [
        ("A", 1, mat_goal_cyan, mat_cyan_glow),
        ("B", -1, mat_goal_purple, mat_purple_glow)
    ]:
        gx = x_sign * (ARENA_LENGTH / 2 + GOAL_DEPTH / 2 - 0.5)
        front_x = gx - x_sign * (GOAL_DEPTH / 2)

        # Hexagonal tunnel body (the main goal structure)
        # Create hexagonal prism using bmesh
        hex_mesh = bpy.data.meshes.new(f"Goal_{side}_Hex_Mesh")
        hbm = bmesh.new()
        hex_r_outer = GOAL_WIDTH / 2 + 0.3
        hex_r_inner = GOAL_WIDTH / 2 - 0.3
        hex_height_center = GOAL_HEIGHT * 0.45

        # Outer hex ring at front and back
        for x_off in [0, x_sign * GOAL_DEPTH]:
            for r, tag in [(hex_r_outer, "out"), (hex_r_inner, "in")]:
                for k in range(6):
                    angle = math.pi / 6 + (2 * math.pi * k) / 6
                    y = r * math.cos(angle)
                    z = hex_height_center + r * math.sin(angle)
                    hbm.verts.new((front_x + x_off, y, z))
        hbm.verts.ensure_lookup_table()

        # Connect outer faces (front hex to back hex)
        for k in range(6):
            k2 = (k + 1) % 6
            # front outer: 0..5, back outer: 6..11
            try:
                hbm.faces.new([hbm.verts[k], hbm.verts[k2],
                               hbm.verts[6 + k2], hbm.verts[6 + k]])
            except: pass

        # Connect inner faces (tunnel interior)
        for k in range(6):
            k2 = (k + 1) % 6
            # front inner: 12..17, back inner: 18..23
            try:
                hbm.faces.new([hbm.verts[12 + k], hbm.verts[18 + k],
                               hbm.verts[18 + k2], hbm.verts[12 + k2]])
            except: pass

        # Front face ring (outer to inner)
        for k in range(6):
            k2 = (k + 1) % 6
            try:
                hbm.faces.new([hbm.verts[k], hbm.verts[12 + k],
                               hbm.verts[12 + k2], hbm.verts[k2]])
            except: pass

        # Back face ring
        for k in range(6):
            k2 = (k + 1) % 6
            try:
                hbm.faces.new([hbm.verts[6 + k], hbm.verts[6 + k2],
                               hbm.verts[18 + k2], hbm.verts[18 + k]])
            except: pass

        hbm.to_mesh(hex_mesh)
        hbm.free()
        hex_obj = bpy.data.objects.new(f"Goal_{side}_Tunnel", hex_mesh)
        hex_obj.data.materials.append(mat_g)
        goals_col.objects.link(hex_obj)

        # Tunnel interior dark fill (the inside of the goal)
        interior_mat = make_mat(f"GoalInterior_{side}",
                                (0.05, 0.15, 0.2, 1) if side == "A" else (0.15, 0.05, 0.2, 1),
                                0.5, 0, 0.3)
        add_cube(f"Goal_{side}_Interior",
                 (gx, 0, hex_height_center),
                 (GOAL_DEPTH / 2 - 0.2, GOAL_WIDTH / 2 - 0.5, GOAL_WIDTH / 2 - 0.5),
                 interior_mat, goals_col)

        # Sloped roof cap
        c = add_cube(f"Goal_{side}_Roof",
                     (gx, 0, GOAL_HEIGHT + 0.2),
                     (GOAL_DEPTH / 2 + 0.3, GOAL_WIDTH / 2 + 0.5, 0.25),
                     mat_g, goals_col)
        c.rotation_euler.y = x_sign * math.radians(6)

        # Side wing walls
        for ys, wn in [(-1, "WingL"), (1, "WingR")]:
            add_cube(f"Goal_{side}_{wn}",
                     (gx - x_sign * 0.5,
                      ys * (GOAL_WIDTH / 2 + 0.5),
                      GOAL_HEIGHT * 0.35),
                     (GOAL_DEPTH / 3, 0.2, GOAL_HEIGHT * 0.35),
                     mat_g, goals_col)

        # White frame edges on the hexagonal opening
        for k in range(6):
            angle = math.pi / 6 + (2 * math.pi * k) / 6
            angle2 = math.pi / 6 + (2 * math.pi * ((k + 1) % 6)) / 6
            y1 = hex_r_outer * 0.95 * math.cos(angle)
            z1 = hex_height_center + hex_r_outer * 0.95 * math.sin(angle)
            y2 = hex_r_outer * 0.95 * math.cos(angle2)
            z2 = hex_height_center + hex_r_outer * 0.95 * math.sin(angle2)
            mid_y = (y1 + y2) / 2
            mid_z = (z1 + z2) / 2
            edge_len = math.sqrt((y2 - y1)**2 + (z2 - z1)**2)
            edge_angle = math.atan2(z2 - z1, y2 - y1)

            bpy.ops.mesh.primitive_cylinder_add(
                radius=0.06, depth=edge_len,
                location=(front_x, mid_y, mid_z))
            edge = bpy.context.active_object
            edge.name = f"Goal_{side}_Edge_{k}"
            edge.rotation_euler.x = edge_angle
            edge.data.materials.append(mat_metal_light)
            link_to(edge, goals_col)

        # Glowing dome on top
        dome_mat = mat_purple_glow if side == "B" else mat_cyan_glow
        bpy.ops.mesh.primitive_uv_sphere_add(
            radius=1.3, segments=24, ring_count=16,
            location=(gx, 0, GOAL_HEIGHT + 1.5))
        dome = bpy.context.active_object
        dome.name = f"Goal_{side}_Dome"
        dome.data.materials.append(dome_mat)
        link_to(dome, goals_col)

        # Dome ring
        bpy.ops.mesh.primitive_torus_add(
            major_radius=1.4, minor_radius=0.07,
            major_segments=32, minor_segments=8,
            location=(gx, 0, GOAL_HEIGHT + 1.5))
        ring = bpy.context.active_object
        ring.name = f"Goal_{side}_DomeRing"
        ring.rotation_euler.x = math.radians(90)
        ring.data.materials.append(mat_metal_light)
        link_to(ring, goals_col)

        # Orange accent bars on goal edges
        for ys in [-1, 1]:
            add_cube(f"Goal_{side}_OrangeBar_{ys}",
                     (gx, ys * (GOAL_WIDTH / 2 + 0.6), 0.15),
                     (GOAL_DEPTH / 2 + 0.2, 0.08, 0.08),
                     mat_orange_accent, goals_col)


# ========== BOOST PADS ==========
def build_boost_pads():
    positions = [
        (15, -9), (15, 9),
        (0, -12), (0, 12),
        (-15, -9), (-15, 9),
        (8, 0), (-8, 0),
    ]
    for i, (bx, by) in enumerate(positions):
        add_cyl(f"Boost_Base_{i}", (bx, by, 0.06), 0.9, 0.12, mat_metal, boost_col)
        bpy.ops.mesh.primitive_torus_add(
            major_radius=0.75, minor_radius=0.05,
            major_segments=32, minor_segments=8,
            location=(bx, by, 0.13))
        r = bpy.context.active_object
        r.name = f"Boost_Ring_{i}"
        r.data.materials.append(mat_boost_ring)
        link_to(r, boost_col)
        add_cyl(f"Boost_Pad_{i}", (bx, by, 0.15), 0.55, 0.06, mat_boost_gold, boost_col)
        for j in range(8):
            a = (2 * math.pi * j) / 8
            add_cyl(f"Boost_Dot_{i}_{j}",
                    (bx + 0.65 * math.cos(a), by + 0.65 * math.sin(a), 0.13),
                    0.04, 0.02, mat_boost_ring, boost_col)


# ========== STATION KIOSK (tall dark tablet on pedestal) ==========
def build_station():
    sx = 0
    sy = -(ARENA_WIDTH / 2 + 3)

    # Pedestal base
    add_cube("Station_Pedestal", (sx, sy, 0.4), (0.5, 0.5, 0.4), mat_metal, struct_col)

    # Tall dark tablet body (rounded rectangle shape)
    add_cube("Station_Body", (sx, sy, 1.8), (0.15, 0.8, 1.2), mat_metal, struct_col)

    # Screen face (dark blue/teal)
    bpy.ops.mesh.primitive_plane_add(size=1, location=(sx, sy + 0.08, 1.8))
    s = bpy.context.active_object
    s.name = "Station_Screen"
    s.scale = (0.12, 1, 0.9)
    s.rotation_euler.y = math.pi / 2
    s.data.materials.append(mat_screen)
    link_to(s, struct_col)

    # Orange/gold frame edges
    for zo, zn in [(0.75, "Bot"), (2.85, "Top")]:
        add_cube(f"Station_Frame_{zn}", (sx, sy, zo), (0.17, 0.82, 0.04), mat_orange_accent, struct_col)
    for yo, yn in [(-0.41, "L"), (0.41, "R")]:
        add_cube(f"Station_Frame_{yn}", (sx, sy + yo, 1.8), (0.17, 0.04, 1.2), mat_orange_accent, struct_col)

    # Cyan glow dot (indicator light)
    add_cyl("Station_Light", (sx, sy + 0.08, 2.6), 0.05, 0.02, mat_cyan_glow, struct_col)


# ========== SCOREBOARD ==========
def build_scoreboard():
    sz = LAMP_HEIGHT + 1.5
    add_cube("Scoreboard", (0, 0, sz), (2.5, 0.8, 0.4), mat_metal, struct_col)
    for ys, nm in [(0.42, "Score_Front"), (-0.42, "Score_Back")]:
        bpy.ops.mesh.primitive_plane_add(size=1, location=(0, ys, sz))
        sc = bpy.context.active_object
        sc.name = nm
        sc.scale = (2.3, 1, 0.3)
        sc.rotation_euler.x = math.pi / 2
        sc.data.materials.append(mat_screen)
        link_to(sc, struct_col)

    # Suspension cables
    for xo in [-2, 2]:
        add_cyl(f"Score_Cable_{xo}", (xo, 0, sz + 1.5), 0.02, 3.0, mat_truss, struct_col)


# ========== TRUSS RING ==========
def build_truss():
    pts = rounded_rect_points(
        ARENA_LENGTH + PLATFORM_WIDTH * 2 + 4,
        ARENA_WIDTH + PLATFORM_WIDTH * 2 + 4,
        CORNER_RADIUS + PLATFORM_WIDTH + 2, 10, LAMP_HEIGHT + 2)
    n = len(pts)

    for i in range(n):
        j = (i + 1) % n
        mid, length, angle = seg_between(pts[i], pts[j])
        if length < 0.1:
            continue
        bpy.ops.mesh.primitive_cylinder_add(
            radius=0.07, depth=length,
            location=(mid[0], mid[1], LAMP_HEIGHT + 2))
        b = bpy.context.active_object
        b.name = f"Truss_Ring_{i}"
        b.rotation_euler.y = math.pi / 2
        b.rotation_euler.z = angle
        b.data.materials.append(mat_truss)
        link_to(b, struct_col)

    # Cross beams
    for x in [-18, -9, 0, 9, 18]:
        hw = ARENA_WIDTH / 2 + PLATFORM_WIDTH + 2
        bpy.ops.mesh.primitive_cylinder_add(
            radius=0.05, depth=hw * 2,
            location=(x, 0, LAMP_HEIGHT + 2))
        cb = bpy.context.active_object
        cb.name = f"Truss_Cross_{x}"
        cb.rotation_euler.x = math.pi / 2
        cb.data.materials.append(mat_truss)
        link_to(cb, struct_col)


# ========== HEXAGONAL WIREFRAME CANOPY ==========
def build_hex_canopy():
    """OD signature hex mesh ceiling above the arena."""
    canopy_z = LAMP_HEIGHT + 3.5
    hex_size = 2.4
    beam_radius = 0.04
    edge_radius = 0.025

    half_l = ARENA_LENGTH / 2 + PLATFORM_WIDTH + 2
    half_w = ARENA_WIDTH / 2 + PLATFORM_WIDTH + 2

    # hex grid spacing
    dx = hex_size * 1.5
    dy = hex_size * math.sqrt(3)

    cols = int(half_l * 2 / dx) + 2
    rows = int(half_w * 2 / dy) + 2

    drawn_edges = set()
    idx = 0

    for col_i in range(-cols, cols + 1):
        for row_i in range(-rows, rows + 1):
            cx = col_i * dx
            cy = row_i * dy + (col_i % 2) * dy / 2

            if abs(cx) > half_l + 1 or abs(cy) > half_w + 1:
                continue

            for k in range(6):
                a1 = math.pi / 3 * k
                a2 = math.pi / 3 * (k + 1)
                x1 = cx + hex_size * math.cos(a1)
                y1 = cy + hex_size * math.sin(a1)
                x2 = cx + hex_size * math.cos(a2)
                y2 = cy + hex_size * math.sin(a2)

                if abs(x1) > half_l + 3 or abs(y1) > half_w + 3:
                    continue
                if abs(x2) > half_l + 3 or abs(y2) > half_w + 3:
                    continue

                # deduplicate shared edges between adjacent hexagons
                edge_key = (round(min(x1, x2) * 10), round(min(y1, y2) * 10),
                            round(max(x1, x2) * 10), round(max(y1, y2) * 10))
                if edge_key in drawn_edges:
                    continue
                drawn_edges.add(edge_key)

                mid_x = (x1 + x2) / 2
                mid_y = (y1 + y2) / 2
                seg_len = math.sqrt((x2 - x1)**2 + (y2 - y1)**2)
                seg_angle = math.atan2(y2 - y1, x2 - x1)

                # dark structural beam
                bpy.ops.mesh.primitive_cylinder_add(
                    radius=beam_radius, depth=seg_len,
                    location=(mid_x, mid_y, canopy_z))
                b = bpy.context.active_object
                b.name = f"Hex_Beam_{idx}"
                b.rotation_euler.y = math.pi / 2
                b.rotation_euler.z = seg_angle
                b.data.materials.append(mat_canopy_beam)
                link_to(b, canopy_col)

                # cyan edge glow (thinner, slightly below)
                bpy.ops.mesh.primitive_cylinder_add(
                    radius=edge_radius, depth=seg_len,
                    location=(mid_x, mid_y, canopy_z - 0.05))
                e = bpy.context.active_object
                e.name = f"Hex_Edge_{idx}"
                e.rotation_euler.y = math.pi / 2
                e.rotation_euler.z = seg_angle
                e.data.materials.append(mat_canopy_edge)
                link_to(e, canopy_col)

                idx += 1


# ========== PLAYER SPAWNS (markers) ==========
def build_spawns():
    team_a_spawns = [(8, -4), (8, 4), (16, -7), (16, 7)]
    team_b_spawns = [(-8, -4), (-8, 4), (-16, -7), (-16, 7)]

    for i, (x, y) in enumerate(team_a_spawns):
        bpy.ops.mesh.primitive_torus_add(
            major_radius=0.5, minor_radius=0.03,
            location=(x, y, 0.02))
        s = bpy.context.active_object
        s.name = f"Spawn_A_{i}"
        s.data.materials.append(mat_cyan_glow)
        link_to(s, floor_col)

    for i, (x, y) in enumerate(team_b_spawns):
        bpy.ops.mesh.primitive_torus_add(
            major_radius=0.5, minor_radius=0.03,
            location=(x, y, 0.02))
        s = bpy.context.active_object
        s.name = f"Spawn_B_{i}"
        s.data.materials.append(mat_magenta_glow)
        link_to(s, floor_col)

    # Ball spawn (center)
    bpy.ops.mesh.primitive_torus_add(
        major_radius=0.4, minor_radius=0.04,
        location=(0, 0, 0.02))
    bs = bpy.context.active_object
    bs.name = "BallSpawn"
    bs.data.materials.append(mat_boost_gold)
    link_to(bs, floor_col)


# ========== BUILD EVERYTHING ==========
print("=" * 50)
print("Building OrionRemake Comp Arena v3...")
print("=" * 50)

build_floor()
print("  [1/10] Floor with team color zones")
build_walls()
print("  [2/10] Glass walls with glow strips")
build_platforms()
print("  [3/10] Stadium platforms with magenta glow")
build_lamps()
print("  [4/10] OD-style lamp posts")
build_goals()
print("  [5/10] Hex tunnel goals with glow domes")
build_boost_pads()
print("  [6/10] Boost pads (8 total)")
build_station()
print("  [7/10] Station kiosk")
build_scoreboard()
print("  [8/10] Scoreboard")
build_truss()
print("  [9/10] Truss ring")
build_hex_canopy()
print("  [10/10] Hexagonal wireframe canopy")
build_spawns()
print("  [+] Spawn markers")

# Set viewport to Material Preview
for area in bpy.context.screen.areas:
    if area.type == 'VIEW_3D':
        for space in area.spaces:
            if space.type == 'VIEW_3D':
                space.shading.type = 'MATERIAL'
                space.clip_end = 500

# Set world background to dark space
world = bpy.context.scene.world
if world is None:
    world = bpy.data.worlds.new("SpaceSky")
    bpy.context.scene.world = world
world.use_nodes = True
bg = world.node_tree.nodes["Background"]
bg.inputs["Color"].default_value = (0.01, 0.005, 0.03, 1)
bg.inputs["Strength"].default_value = 0.5

print("")
print("=== OrionRemake Comp Arena v3 COMPLETE ===")
print("50m x 30m rounded arena")
print("White floor, cyan/purple team zones, glass walls")
print("Stadium platforms, OD lamp posts, hex tunnel goals with domes")
print("Hex wireframe canopy ceiling, 8 boost pads, station, scoreboard")
print("")
print("EXPORT: File > Export > FBX")
print("  Scale: 1.0, Apply Transform: ON")
print("IMPORT in UE5: Content Browser > Import")
print("  Import Uniform Scale: 100")
