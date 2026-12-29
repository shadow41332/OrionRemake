"""
OrionRemake - Comp Build Physics & Driftball System
Run in UE5: Tools > Execute Python Script > select this file

Creates the full competitive Driftball game framework:
  - VR Pawn physics config (gravity, thrusters, braking, push-off)
  - Driftball disc entity with hit/slap physics (NO grab/throw)
  - Goal trigger volumes with score detection
  - Boost pads with impulse zones
  - Game state manager (rounds, 5:00 timer, overtime)
  - HUD widget (scoreboard, timer, team rosters)
  - Ball spawner at center

Physics values extracted from OD spec source A2-Windows.pak
"""

import unreal
import math

editor = unreal.EditorLevelLibrary
asset_tools = unreal.AssetToolsHelpers.get_asset_tools()
asset_reg = unreal.AssetRegistryHelpers.get_asset_registry()

# ============================================================
#  OD COMP BUILD PHYSICS CONSTANTS (from .pak extraction)
# ============================================================

# Player movement
PLAYER_GRAVITY = 550.0
THRUSTER_BEGIN_STRENGTH = 275.0
THRUSTER_END_STRENGTH = 75.0
MAX_THRUSTER_SPEED = 500.0
THRUSTER_WHILE_HOLDING = 400.0
BRAKE_STRENGTH = 1000.0
BRAKE_WHILE_HOLDING = 400.0

# Push-off (wall climbing - diminishing returns)
PUSHOFF_SPEED_1 = 150.0
PUSHOFF_SPEED_2 = 80.0
PUSHOFF_SPEED_3 = 50.0
PUSHOFF_SPEED_4 = 0.0

# Ball/disc physics
BALL_CLAMP_SPEED_GRABBED = 2000.0
SHOULD_CLAMP_SPEED_GRABBED = False
THRUSTER_CAUSES_DEACCEL = True
BALL_SMALL_ANGLE_START = 60.0
BALL_MAX_STRENGTH = 50.0

# Boost
BOOST_ECONOMY_ENABLED = True
BOOST_IMPULSE = 2500.0
BOOST_PAD_COOLDOWN = 3.0

# Game rules
MATCH_TIME = 300.0  # 5:00
OVERTIME_TIME = 120.0  # 2:00 OT
MAX_ROUNDS = 5
WIN_ROUNDS = 3
TEAM_SIZE = 4  # 4v4

# Arena dimensions (matching BuildArena.py, in cm)
ARENA_LENGTH = 5000.0
ARENA_WIDTH = 3000.0
GOAL_WIDTH = 350.0
GOAL_HEIGHT = 400.0

# Sideline camera dimensions (from OD spectator source)
ARENA_MAX = (2271.0, 3300.0, 1350.0)
ARENA_MIN = (-2271.0, -3300.0, -100.0)
SIDELINE_X_OFFSET = 2100.0
SIDELINE_MIN_Z = 300.0
SIDELINE_MAX_Z = 1115.0
SIDELINE_MAX_Y = 1300.0

# Haptics (Meta Touch Pro)
HAPTICS_PCM_BATCH_SIZE = 72
HAPTICS_SAMPLE_RATE = 2000  # Hz
HAPTICS_RENDER_MODE = "Synthesis"

CUBE = "/Engine/BasicShapes/Cube"
SPHERE = "/Engine/BasicShapes/Sphere"
CYL = "/Engine/BasicShapes/Cylinder"


def log(msg):
    unreal.log(msg)


def make_folder(path):
    """Create content browser folder if it doesn't exist."""
    if not unreal.EditorAssetLibrary.does_directory_exist(path):
        unreal.EditorAssetLibrary.make_directory(path)


def spawn_mesh(name, location, scale, mesh_path=CUBE, tag=""):
    try:
        actor = editor.spawn_actor_from_class(unreal.StaticMeshActor, location)
        if not actor:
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


def spawn_trigger_box(name, location, extent, tag=""):
    """Spawn a trigger box volume."""
    try:
        actor = editor.spawn_actor_from_class(unreal.TriggerBox, location)
        if actor:
            actor.set_actor_label(name)
            actor.set_actor_scale3d(extent)
            if tag:
                actor.tags.append(tag)
        return actor
    except Exception as e:
        unreal.log_warning(f"Error spawning trigger {name}: {e}")
        return None


# ============================================================
#  1. DATA TABLE - PHYSICS CONFIG
# ============================================================

def build_physics_config():
    """Create a DataTable-style config actor that holds all physics values.
    Since UE5 Python can't easily create DataTables from scratch,
    we create a tagged actor with all values stored as properties
    via a note actor, plus print them for manual DataTable creation."""

    log("=== [1/8] Physics Config ===")

    config_actor = editor.spawn_actor_from_class(
        unreal.TargetPoint, unreal.Vector(0, 0, -500))
    if config_actor:
        config_actor.set_actor_label("PHYSICS_CONFIG")
        config_actor.tags.append("PhysicsConfig")
        config_actor.tags.append(f"Gravity_{int(PLAYER_GRAVITY)}")
        config_actor.tags.append(f"ThrusterBegin_{int(THRUSTER_BEGIN_STRENGTH)}")
        config_actor.tags.append(f"ThrusterEnd_{int(THRUSTER_END_STRENGTH)}")
        config_actor.tags.append(f"MaxThruster_{int(MAX_THRUSTER_SPEED)}")
        config_actor.tags.append(f"Brake_{int(BRAKE_STRENGTH)}")
        config_actor.tags.append(f"BallSpeedLimit_{int(BALL_SPEED_LIMIT_HOLDING)}")
        config_actor.tags.append(f"BoostImpulse_{int(BOOST_IMPULSE)}")
        config_actor.tags.append(f"MatchTime_{int(MATCH_TIME)}")

    log("  Player Gravity: 550")
    log("  Thruster: 275 begin, 75 end, 500 max")
    log("  Brake: 1000 (400 while holding)")
    log("  Ball speed limit while holding: 450")
    log("  Boost impulse: 2500")
    log("  Match time: 5:00, OT: 2:00")

    make_folder("/Game/OrionRemake")
    make_folder("/Game/OrionRemake/Config")
    make_folder("/Game/OrionRemake/Blueprints")
    make_folder("/Game/OrionRemake/Blueprints/Core")
    make_folder("/Game/OrionRemake/Blueprints/Arena")
    make_folder("/Game/OrionRemake/Blueprints/UI")
    make_folder("/Game/OrionRemake/Materials")
    make_folder("/Game/OrionRemake/Materials/Team")

    log("  Content folders created")


# ============================================================
#  2. DRIFTBALL ENTITY (The Disc)
# ============================================================

def build_driftball():
    """Spawn the Driftball disc entity at center court.
    Physics-enabled sphere with specific damping and collision."""

    log("=== [2/8] Driftball Entity ===")

    ball_loc = unreal.Vector(0, 0, 200)
    ball = spawn_mesh("Driftball", ball_loc,
                      unreal.Vector(0.5, 0.5, 0.5), SPHERE, "Driftball")

    if ball:
        mesh_comp = ball.static_mesh_component
        mesh_comp.set_simulate_physics(True)
        mesh_comp.set_enable_gravity(True)
        mesh_comp.set_mass_override_in_kg(unreal.Name("NAME_None"), 2.0, True)
        mesh_comp.set_linear_damping(0.3)
        mesh_comp.set_angular_damping(0.5)
        mesh_comp.set_collision_profile_name(unreal.Name("PhysicsActor"))
        mesh_comp.set_notify_rigid_body_collision(True)
        ball.tags.append("Grabbable")
        ball.tags.append(f"SpeedLimit_{int(BALL_SPEED_LIMIT_HOLDING)}")

    # Ball spawn marker
    ball_spawn = editor.spawn_actor_from_class(
        unreal.TargetPoint, unreal.Vector(0, 0, 200))
    if ball_spawn:
        ball_spawn.set_actor_label("BallSpawn_Center")
        ball_spawn.tags.append("BallSpawn")
        ball_spawn.tags.append("Driftball")

    # Ball reset trigger (below floor, catches ball that falls off)
    kill_plane = spawn_trigger_box("Ball_KillPlane",
        unreal.Vector(0, 0, -500),
        unreal.Vector(100, 100, 1), "KillPlane")

    log("  Driftball spawned at center (mass: 2kg, damping: 0.3)")
    log("  Kill plane at Z=-500")


# ============================================================
#  3. GOAL VOLUMES
# ============================================================

def build_goals():
    """Create goal trigger volumes for both teams.
    Each goal has: trigger volume, visual indicator, and glow dome."""

    log("=== [3/8] Goal Trigger Volumes ===")

    half_l = ARENA_LENGTH / 2.0

    for team, x_sign, color_tag in [("TeamA", 1, "Cyan"), ("TeamB", -1, "Purple")]:
        gx = x_sign * (half_l - 15)

        # Goal trigger volume (the actual scoring zone)
        goal_trigger = spawn_trigger_box(
            f"Goal_{team}_Trigger",
            unreal.Vector(gx, 0, GOAL_HEIGHT / 2),
            unreal.Vector(1.2, GOAL_WIDTH / 100, GOAL_HEIGHT / 100),
            f"Goal_{team}")

        if goal_trigger:
            goal_trigger.tags.append("GoalTrigger")
            goal_trigger.tags.append(team)
            goal_trigger.tags.append(color_tag)

        # Goal detection plane (thin trigger behind the goal frame)
        goal_plane = spawn_trigger_box(
            f"Goal_{team}_DetectPlane",
            unreal.Vector(gx + (x_sign * 60), 0, GOAL_HEIGHT / 2),
            unreal.Vector(0.1, GOAL_WIDTH / 100 + 0.5, GOAL_HEIGHT / 100 + 0.5),
            f"GoalDetect_{team}")

        # Glowing dome on top of goal
        dome = spawn_mesh(f"Goal_{team}_Dome",
            unreal.Vector(gx, 0, GOAL_HEIGHT + 80),
            unreal.Vector(1.5, 1.5, 1.5), SPHERE, f"GoalDome_{team}")
        if dome:
            dome.tags.append(color_tag)
            dome.tags.append("GoalDome")

        # Goal explosion spawn point
        fx_point = editor.spawn_actor_from_class(
            unreal.TargetPoint,
            unreal.Vector(gx, 0, GOAL_HEIGHT / 2))
        if fx_point:
            fx_point.set_actor_label(f"GoalFX_{team}")
            fx_point.tags.append("GoalExplosion")
            fx_point.tags.append(team)

    log("  TeamA goal (Cyan) at +X end")
    log("  TeamB goal (Purple) at -X end")
    log("  Each has: trigger volume, detect plane, glow dome, FX point")


# ============================================================
#  4. BOOST PADS
# ============================================================

def build_boost_pads():
    """Create 8 boost pads with trigger volumes.
    OD comp has boost pads with gold center, cyan rings, dark base."""

    log("=== [4/8] Boost Pads (8 total) ===")

    half_l = ARENA_LENGTH / 2.0
    half_w = ARENA_WIDTH / 2.0

    # 8 boost pad positions (symmetric layout)
    pads = [
        # Midfield boosts (4)
        (half_l * 0.35, -half_w * 0.35, "Mid_FR"),
        (half_l * 0.35,  half_w * 0.35, "Mid_FL"),
        (-half_l * 0.35, -half_w * 0.35, "Mid_BR"),
        (-half_l * 0.35,  half_w * 0.35, "Mid_BL"),
        # Wing boosts (2)
        (0, -half_w * 0.65, "Wing_R"),
        (0,  half_w * 0.65, "Wing_L"),
        # Corner boosts (2)
        (half_l * 0.65, 0, "Front_Center"),
        (-half_l * 0.65, 0, "Back_Center"),
    ]

    for i, (px, py, label) in enumerate(pads):
        # Visual base (dark metal disc)
        base = spawn_mesh(f"Boost_{label}_Base",
            unreal.Vector(px, py, 5),
            unreal.Vector(1.0, 1.0, 0.1), CYL, "BoostBase")

        # Visual pad (gold center)
        pad = spawn_mesh(f"Boost_{label}_Pad",
            unreal.Vector(px, py, 12),
            unreal.Vector(0.6, 0.6, 0.05), CYL, "BoostPad")

        # Cyan ring (outer glow)
        ring = spawn_mesh(f"Boost_{label}_Ring",
            unreal.Vector(px, py, 10),
            unreal.Vector(1.1, 1.1, 0.03), CYL, "BoostRing")

        # Trigger volume (activation zone)
        trigger = spawn_trigger_box(f"Boost_{label}_Trigger",
            unreal.Vector(px, py, 50),
            unreal.Vector(1.2, 1.2, 1.0), "BoostTrigger")

        if trigger:
            trigger.tags.append(f"Impulse_{int(BOOST_IMPULSE)}")
            trigger.tags.append(f"Cooldown_{int(BOOST_PAD_COOLDOWN)}")
            trigger.tags.append("BoostPad")

    log(f"  8 boost pads placed (impulse: {int(BOOST_IMPULSE)}, cooldown: {BOOST_PAD_COOLDOWN}s)")


# ============================================================
#  5. PLAYER SPAWNS (4v4)
# ============================================================

def build_spawns():
    """Create 4v4 team spawn points with team-colored markers."""

    log("=== [5/8] Player Spawns (4v4) ===")

    half_l = ARENA_LENGTH / 2.0

    # TeamA spawns (Cyan side, +X)
    team_a_y = [-450, -150, 150, 450]
    for i, y in enumerate(team_a_y):
        try:
            sp = editor.spawn_actor_from_class(unreal.PlayerStart,
                unreal.Vector(half_l * 0.3, y, 50))
            if sp:
                sp.set_actor_label(f"Spawn_TeamA_{i}")
                sp.tags.append("TeamA")
                sp.tags.append("PlayerSpawn")
                sp.set_actor_rotation(unreal.Rotator(0, 180, 0), False)
        except:
            pass

        # Spawn ring marker (cyan torus visual)
        ring = spawn_mesh(f"SpawnRing_A_{i}",
            unreal.Vector(half_l * 0.3, y, 5),
            unreal.Vector(0.8, 0.8, 0.03), CYL, "SpawnMarker_TeamA")

    # TeamB spawns (Purple side, -X)
    for i, y in enumerate(team_a_y):
        try:
            sp = editor.spawn_actor_from_class(unreal.PlayerStart,
                unreal.Vector(-half_l * 0.3, y, 50))
            if sp:
                sp.set_actor_label(f"Spawn_TeamB_{i}")
                sp.tags.append("TeamB")
                sp.tags.append("PlayerSpawn")
        except:
            pass

        ring = spawn_mesh(f"SpawnRing_B_{i}",
            unreal.Vector(-half_l * 0.3, y, 5),
            unreal.Vector(0.8, 0.8, 0.03), CYL, "SpawnMarker_TeamB")

    log("  TeamA: 4 spawns at +X (facing center)")
    log("  TeamB: 4 spawns at -X (facing center)")


# ============================================================
#  6. GAME STATE MANAGER
# ============================================================

def build_game_state():
    """Create the game state manager actor with all match config.
    Stores match rules as tags for Blueprint reference."""

    log("=== [6/8] Game State Manager ===")

    gs = editor.spawn_actor_from_class(
        unreal.TargetPoint, unreal.Vector(0, 0, -400))
    if gs:
        gs.set_actor_label("GAME_STATE_MANAGER")
        gs.tags.append("GameState")
        gs.tags.append("Driftball")
        gs.tags.append(f"MatchTime_{int(MATCH_TIME)}")
        gs.tags.append(f"OvertimeTime_{int(OVERTIME_TIME)}")
        gs.tags.append(f"MaxRounds_{MAX_ROUNDS}")
        gs.tags.append(f"WinRounds_{WIN_ROUNDS}")
        gs.tags.append(f"TeamSize_{TEAM_SIZE}")
        gs.tags.append("TimerCountsDown")
        gs.tags.append("OvertimeOnTie")
        gs.tags.append("BestOf5")

    # Score tracker actors
    for team in ["TeamA", "TeamB"]:
        score = editor.spawn_actor_from_class(
            unreal.TargetPoint, unreal.Vector(0, 0, -450))
        if score:
            score.set_actor_label(f"Score_{team}")
            score.tags.append("ScoreTracker")
            score.tags.append(team)
            score.tags.append("Score_0")
            score.tags.append("RoundWins_0")

    log("  Driftball Comp: Best of 5 rounds")
    log("  5:00 timer (counts down), overtime on tie")
    log("  4v4 teams")

    # Round state actor
    rs = editor.spawn_actor_from_class(
        unreal.TargetPoint, unreal.Vector(0, 0, -460))
    if rs:
        rs.set_actor_label("ROUND_STATE")
        rs.tags.append("RoundState")
        rs.tags.append("CurrentRound_1")
        rs.tags.append("State_PreMatch")
        # States: PreMatch, Countdown, Playing, GoalScored, RoundEnd, Overtime, MatchEnd

    log("  Round states: PreMatch > Countdown > Playing > GoalScored > RoundEnd > Overtime > MatchEnd")


# ============================================================
#  7. HUD FRAMEWORK
# ============================================================

def build_hud():
    """Create HUD anchor points for the in-game scoreboard.
    OD HUD layout:
      - Top center: team names, scores, round indicator, timer
      - Left side: your team roster
      - Right side: enemy team roster
      - Bottom left: player stats
      - Bottom center: momentum/boost bar
      - Bottom right: minimap
    """

    log("=== [7/8] HUD Framework ===")

    # Floating scoreboard (physical in-world for VR)
    sb_z = 800.0
    scoreboard = spawn_mesh("HUD_Scoreboard",
        unreal.Vector(0, 0, sb_z),
        unreal.Vector(6.0, 0.08, 0.6), CUBE, "Scoreboard")

    # Scoreboard screen
    screen = spawn_mesh("HUD_ScoreScreen",
        unreal.Vector(0, -5, sb_z),
        unreal.Vector(5.8, 0.02, 0.5), CUBE, "ScoreboardScreen")

    # Timer display position
    timer_pt = editor.spawn_actor_from_class(
        unreal.TargetPoint, unreal.Vector(0, -6, sb_z + 10))
    if timer_pt:
        timer_pt.set_actor_label("HUD_TimerAnchor")
        timer_pt.tags.append("HUD_Timer")
        timer_pt.tags.append("Format_MMSS")  # MM:SS.ms format

    # Score display positions (left and right of timer)
    for team, x_off, color in [("TeamA", -150, "Cyan"), ("TeamB", 150, "Purple")]:
        score_pt = editor.spawn_actor_from_class(
            unreal.TargetPoint, unreal.Vector(x_off, -6, sb_z + 10))
        if score_pt:
            score_pt.set_actor_label(f"HUD_Score_{team}")
            score_pt.tags.append(f"HUD_Score")
            score_pt.tags.append(team)
            score_pt.tags.append(color)

    # Round indicator (between scores)
    round_pt = editor.spawn_actor_from_class(
        unreal.TargetPoint, unreal.Vector(0, -6, sb_z + 30))
    if round_pt:
        round_pt.set_actor_label("HUD_RoundIndicator")
        round_pt.tags.append("HUD_Round")

    # Team roster anchors (floating panels on left/right of player view)
    for side, x_off, team in [("Left", -400, "TeamA"), ("Right", 400, "TeamB")]:
        roster = spawn_mesh(f"HUD_Roster_{side}",
            unreal.Vector(x_off, 0, sb_z - 100),
            unreal.Vector(1.5, 0.05, 2.0), CUBE, f"Roster_{team}")

    # Ball possession indicator
    poss_pt = editor.spawn_actor_from_class(
        unreal.TargetPoint, unreal.Vector(300, -6, sb_z - 20))
    if poss_pt:
        poss_pt.set_actor_label("HUD_BallPossession")
        poss_pt.tags.append("HUD_Possession")

    # Suspension cables for scoreboard
    for x_off in [-200, 200]:
        cable = spawn_mesh(f"Scoreboard_Cable_{x_off}",
            unreal.Vector(x_off, 0, sb_z + 200),
            unreal.Vector(0.02, 0.02, 4.0), CUBE, "ScoreboardCable")

    log("  Floating scoreboard at Z=800")
    log("  Timer (MM:SS), team scores, round indicator")
    log("  Team roster panels (L/R)")
    log("  Ball possession indicator")
    log("  Suspension cables")


# ============================================================
#  8. ANNOUNCER SYSTEM
# ============================================================

def build_announcer():
    log("=== [8/11] Announcer System ===")

    ann = editor.spawn_actor_from_class(
        unreal.TargetPoint, unreal.Vector(0, 0, -470))
    if ann:
        ann.set_actor_label("ANNOUNCER_MANAGER")
        ann.tags.append("Announcer")
        ann.tags.append("VoiceSystem")

    events = [
        "Countdown_3", "Countdown_2", "Countdown_1", "Countdown_GO",
        "Goal_TeamA", "Goal_TeamB",
        "Overtime", "FinalRound",
        "RoundStart", "RoundEnd",
        "MatchStart", "MatchEnd",
        "Winner_TeamA", "Winner_TeamB",
        "BallReset", "BallSpawned",
        "FirstBlood", "HatTrick",
        "OneMinuteWarning", "ThirtySeconds", "TenSeconds",
    ]

    for evt in events:
        pt = editor.spawn_actor_from_class(
            unreal.TargetPoint, unreal.Vector(0, 0, -480))
        if pt:
            pt.set_actor_label(f"Voice_{evt}")
            pt.tags.append("VoiceLine")
            pt.tags.append(evt)

    try:
        audio_src = editor.spawn_actor_from_class(
            unreal.AmbientSound, unreal.Vector(0, 0, 600))
        if audio_src:
            audio_src.set_actor_label("Announcer_Speaker")
            audio_src.tags.append("AnnouncerAudio")
    except:
        pass

    log("  Announcer manager + 21 voice triggers")
    log("  Countdown, Goals, Overtime, Round/Match, Time warnings")


# ============================================================
#  9. SPECTATOR SYSTEM
# ============================================================

def build_spectator():
    log("=== [9/11] Spectator System ===")

    half_l = ARENA_LENGTH / 2.0
    half_w = ARENA_WIDTH / 2.0

    try:
        spec_start = editor.spawn_actor_from_class(unreal.PlayerStart,
            unreal.Vector(0, -half_w - 800, 1000))
        if spec_start:
            spec_start.set_actor_label("Spawn_Spectator")
            spec_start.tags.append("Spectator")
            spec_start.tags.append("SpectatorSpawn")
            spec_start.set_actor_rotation(unreal.Rotator(-30, 90, 0), False)
    except:
        pass

    cameras = [
        ("Cam_Overhead",    unreal.Vector(0, 0, 1500),             unreal.Rotator(-90, 0, 0)),
        ("Cam_SidelineR",   unreal.Vector(0, -half_w - 600, 500),  unreal.Rotator(-15, 90, 0)),
        ("Cam_SidelineL",   unreal.Vector(0, half_w + 600, 500),   unreal.Rotator(-15, -90, 0)),
        ("Cam_GoalA",       unreal.Vector(half_l + 400, 0, 300),   unreal.Rotator(-10, 180, 0)),
        ("Cam_GoalB",       unreal.Vector(-half_l - 400, 0, 300),  unreal.Rotator(-10, 0, 0)),
        ("Cam_CornerHigh",  unreal.Vector(half_l + 200, -half_w - 200, 800), unreal.Rotator(-35, 135, 0)),
        ("Cam_BirdEye",     unreal.Vector(0, -200, 2000),          unreal.Rotator(-80, 90, 0)),
    ]

    for cam_name, cam_loc, cam_rot in cameras:
        try:
            cam = editor.spawn_actor_from_class(unreal.CameraActor, cam_loc)
            if cam:
                cam.set_actor_label(cam_name)
                cam.set_actor_rotation(cam_rot, False)
                cam.tags.append("SpectatorCam")
        except:
            pass

    for anchor_name, feature in [
        ("Spec_Minimap", "Minimap"),
        ("Spec_BallPossession", "BallPossession"),
        ("Spec_RosterLeft", "TeamRosterA"),
        ("Spec_RosterRight", "TeamRosterB"),
        ("Spec_PlayerStats", "PlayerStats"),
    ]:
        pt = editor.spawn_actor_from_class(
            unreal.TargetPoint, unreal.Vector(0, 0, -490))
        if pt:
            pt.set_actor_label(anchor_name)
            pt.tags.append("SpectatorHUD")
            pt.tags.append(feature)

    log("  Spectator spawn (elevated)")
    log("  7 fixed cameras: overhead, sidelines, goals, corner, bird's eye")
    log("  Spec HUD: minimap, rosters, ball possession, stats")


# ============================================================
#  10. VFX FRAMEWORK
# ============================================================

def build_vfx():
    log("=== [10/11] VFX Framework ===")

    half_l = ARENA_LENGTH / 2.0
    half_w = ARENA_WIDTH / 2.0

    for team, x_sign in [("TeamA", 1), ("TeamB", -1)]:
        gx = x_sign * (half_l - 15)
        fx = editor.spawn_actor_from_class(
            unreal.TargetPoint, unreal.Vector(gx, 0, GOAL_HEIGHT / 2))
        if fx:
            fx.set_actor_label(f"VFX_GoalExplosion_{team}")
            fx.tags.append("VFX_GoalExplosion")
            fx.tags.append(team)

    trail = editor.spawn_actor_from_class(
        unreal.TargetPoint, unreal.Vector(0, 0, 200))
    if trail:
        trail.set_actor_label("VFX_BallTrail")
        trail.tags.append("VFX_BallTrail")

    pads = [
        (half_l * 0.35, -half_w * 0.35), (half_l * 0.35,  half_w * 0.35),
        (-half_l * 0.35, -half_w * 0.35), (-half_l * 0.35,  half_w * 0.35),
        (0, -half_w * 0.65), (0,  half_w * 0.65),
        (half_l * 0.65, 0), (-half_l * 0.65, 0),
    ]
    for i, (px, py) in enumerate(pads):
        bfx = editor.spawn_actor_from_class(
            unreal.TargetPoint, unreal.Vector(px, py, 20))
        if bfx:
            bfx.set_actor_label(f"VFX_BoostActivate_{i}")
            bfx.tags.append("VFX_BoostActivate")

    cd_fx = editor.spawn_actor_from_class(
        unreal.TargetPoint, unreal.Vector(0, 0, 400))
    if cd_fx:
        cd_fx.set_actor_label("VFX_Countdown")
        cd_fx.tags.append("VFX_Countdown")

    log("  Goal explosions (2), ball trail, 8 boost VFX, countdown VFX")


# ============================================================
#  11. MATERIALS (Team Colors)
# ============================================================

def build_materials():
    """Create team color materials and arena accent materials."""

    log("=== [11/11] Team Color Materials ===")

    # We can't create material assets easily from Python,
    # but we document what needs to be created manually
    log("  CREATE THESE MATERIALS in /Game/OrionRemake/Materials/Team/:")
    log("")
    log("  M_TeamA_Cyan:")
    log("    Base Color: (0.0, 0.85, 1.0)")
    log("    Emissive: (0.0, 0.85, 1.0) * 3.0")
    log("    Metallic: 0.1, Roughness: 0.3")
    log("")
    log("  M_TeamB_Purple:")
    log("    Base Color: (0.6, 0.1, 0.9)")
    log("    Emissive: (0.6, 0.1, 0.9) * 3.0")
    log("    Metallic: 0.1, Roughness: 0.3")
    log("")
    log("  M_BoostPad_Gold:")
    log("    Base Color: (1.0, 0.75, 0.0)")
    log("    Emissive: (1.0, 0.75, 0.0) * 2.0")
    log("    Metallic: 0.8, Roughness: 0.2")
    log("")
    log("  M_AccentBar_Magenta:")
    log("    Base Color: (1.0, 0.0, 0.6)")
    log("    Emissive: (1.0, 0.0, 0.6) * 2.5")
    log("")
    log("  M_GlowStrip_Cyan:")
    log("    Base Color: (0.0, 0.7, 0.9)")
    log("    Emissive: (0.0, 0.7, 0.9) * 4.0")
    log("")
    log("  M_ArenaFloor_White:")
    log("    Base Color: (0.95, 0.95, 0.97)")
    log("    Roughness: 0.6")
    log("")
    log("  M_ArenaWall_Glass:")
    log("    Opacity: 0.15, Blend Mode: Translucent")
    log("    Base Color: (0.7, 0.85, 0.9)")
    log("    Roughness: 0.05, Metallic: 0.0")
    log("")
    log("  M_Driftball:")
    log("    Base Color: (0.9, 0.9, 0.95)")
    log("    Emissive: (0.5, 0.8, 1.0) * 1.5")
    log("    Metallic: 0.6, Roughness: 0.1")
    log("")
    log("  M_GoalDome_Cyan / M_GoalDome_Purple:")
    log("    Same as team colors but Opacity: 0.6, Translucent")


# ============================================================
#  MAIN BUILD
# ============================================================

def build_all():
    log("")
    log("╔══════════════════════════════════════════════════╗")
    log("║  ORIONREMAKE - COMP BUILD PHYSICS & DRIFTBALL   ║")
    log("║  Null Meridian Interactive                       ║")
    log("╚══════════════════════════════════════════════════╝")
    log("")

    build_physics_config()
    log("")
    build_driftball()
    log("")
    build_goals()
    log("")
    build_boost_pads()
    log("")
    build_spawns()
    log("")
    build_game_state()
    log("")
    build_hud()
    log("")
    build_announcer()
    log("")
    build_spectator()
    log("")
    build_vfx()
    log("")
    build_materials()

    log("")
    log("╔══════════════════════════════════════════════════╗")
    log("║              BUILD COMPLETE                      ║")
    log("╚══════════════════════════════════════════════════╝")
    log("")
    log("WHAT WAS CREATED:")
    log("  - Physics config actor with OD comp values")
    log("  - Driftball disc (physics-enabled, grabbable)")
    log("  - 2 goal trigger volumes (TeamA cyan, TeamB purple)")
    log("  - 2 goal glow domes + FX points")
    log("  - 8 boost pads with trigger zones")
    log("  - 8 player spawns (4 per team)")
    log("  - Game state manager (best of 5, 5:00 timer)")
    log("  - Floating VR scoreboard with suspension cables")
    log("  - Ball kill plane below arena")
    log("  - Announcer system (21 voice triggers)")
    log("  - Spectator system (7 cameras + spec HUD anchors)")
    log("  - VFX framework (goal explosions, ball trail, boost FX, countdown)")
    log("")
    log("NEXT STEPS (Blueprint wiring):")
    log("  1. Create BP_VRPawn Blueprint:")
    log("     - Add MotionController components (L/R)")
    log("     - Movement: use THRUSTER values from PHYSICS_CONFIG tags")
    log("     - Gravity: 550 cm/s2 (CharacterMovement gravity scale)")
    log("     - Grab: Overlap check on hands, attach Driftball on grip")
    log("     - Throw: On grip release, launch ball with hand velocity")
    log("     - Brake: On trigger squeeze, apply deceleration (1000)")
    log("     - Push-off: On grab geo, apply diminishing push (150/80/50/0)")
    log("")
    log("  2. Create BP_DriftballGameMode Blueprint:")
    log("     - On BeginPlay: start PreMatch state")
    log("     - Countdown (3..2..1..GO)")
    log("     - Timer: 5:00 counting down (MM:SS)")
    log("     - On GoalTrigger overlap with Driftball:")
    log("       > Increment opposite team score")
    log("       > Play goal explosion VFX")
    log("       > Reset ball to center after 3s")
    log("       > Reset players to spawns")
    log("     - If timer hits 0:00 and tied: OVERTIME (2:00)")
    log("     - If timer hits 0:00 and not tied: round over")
    log("     - Best of 5 rounds, first to 3 wins match")
    log("")
    log("  3. Create BP_BoostPad Blueprint:")
    log("     - On overlap with VRPawn: apply impulse 2500")
    log("     - 3s cooldown per player")
    log("     - Visual: gold pad glows brighter on use")
    log("")
    log("  4. Apply materials (listed above) to arena meshes")
    log("")
    log("OD COMP PHYSICS REFERENCE:")
    log("  Gravity:        550 cm/s2")
    log("  Thruster begin: 275 (end: 75, max speed: 500)")
    log("  Brake:          1000 (400 while holding)")
    log("  Ball speed cap: 450 (while held)")
    log("  Boost impulse:  2500")
    log("  Push-off:       150 > 80 > 50 > 0 (diminishing)")
    log("")


build_all()
