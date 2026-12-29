"""
OrionRemake - Spectator System (Comp Build Spec)
Run in UE5: Tools > Execute Python Script > select this file

Creates the full spectator/broadcast framework:
  - Spectator pawn with free camera
  - 10 fixed camera positions (overhead, sidelines, goals, corners)
  - Camera rail splines for smooth transitions
  - Spec overlay HUD anchors (minimap, rosters, stats, possession)
  - Replay capture framework
  - Commentator audio points
  - Player-follow camera targets

Based on OD's Content/UI/Spectator/ (HTML + API overlay system)
"""

import unreal
import math

editor = unreal.EditorLevelLibrary

ARENA_LENGTH = 5000.0
ARENA_WIDTH = 3000.0
GOAL_HEIGHT = 400.0
WALL_HEIGHT = 200.0

CUBE = "/Engine/BasicShapes/Cube"
SPHERE = "/Engine/BasicShapes/Sphere"
CYL = "/Engine/BasicShapes/Cylinder"


def log(msg):
    unreal.log(msg)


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


def build_spec():
    log("")
    log("╔══════════════════════════════════════════════╗")
    log("║  ORIONREMAKE - SPECTATOR SYSTEM (SPEC)       ║")
    log("║  Null Meridian Interactive                    ║")
    log("╚══════════════════════════════════════════════╝")
    log("")

    half_l = ARENA_LENGTH / 2.0
    half_w = ARENA_WIDTH / 2.0

    # ===========================================================
    #  1. SPECTATOR SPAWN POINTS
    # ===========================================================
    log("=== [1/7] Spectator Spawns ===")

    spec_spawns = [
        ("Spec_Spawn_Main",    unreal.Vector(0, -half_w - 800, 1000),  unreal.Rotator(-30, 90, 0)),
        ("Spec_Spawn_High",    unreal.Vector(0, 0, 2000),              unreal.Rotator(-85, 0, 0)),
        ("Spec_Spawn_GoalA",   unreal.Vector(half_l + 500, 0, 400),    unreal.Rotator(-15, 180, 0)),
        ("Spec_Spawn_GoalB",   unreal.Vector(-half_l - 500, 0, 400),   unreal.Rotator(-15, 0, 0)),
    ]

    for name, loc, rot in spec_spawns:
        try:
            sp = editor.spawn_actor_from_class(unreal.PlayerStart, loc)
            if sp:
                sp.set_actor_label(name)
                sp.tags.append("SpectatorSpawn")
                sp.tags.append("Spectator")
                sp.set_actor_rotation(rot, False)
        except:
            pass

    log("  4 spectator spawn points (main, overhead, goal A, goal B)")

    # ===========================================================
    #  2. FIXED BROADCAST CAMERAS (10 positions)
    # ===========================================================
    log("")
    log("=== [2/7] Broadcast Cameras (10) ===")

    cameras = [
        # Overhead / bird's eye
        ("BCam_Overhead",       unreal.Vector(0, 0, 1800),              unreal.Rotator(-90, 0, 0),   "Overview"),
        ("BCam_BirdEye",        unreal.Vector(0, -300, 1400),           unreal.Rotator(-75, 90, 0),  "Overview"),
        # Sideline cameras
        ("BCam_Sideline_R",     unreal.Vector(0, -half_w - 500, 400),   unreal.Rotator(-12, 90, 0),  "Sideline"),
        ("BCam_Sideline_L",     unreal.Vector(0, half_w + 500, 400),    unreal.Rotator(-12, -90, 0), "Sideline"),
        # Goal cameras (behind each goal looking in)
        ("BCam_GoalA_Behind",   unreal.Vector(half_l + 300, 0, 250),    unreal.Rotator(-8, 180, 0),  "Goal"),
        ("BCam_GoalB_Behind",   unreal.Vector(-half_l - 300, 0, 250),   unreal.Rotator(-8, 0, 0),    "Goal"),
        # Corner cameras (elevated diagonal views)
        ("BCam_Corner_AR",      unreal.Vector(half_l, -half_w - 300, 700),  unreal.Rotator(-30, 135, 0), "Corner"),
        ("BCam_Corner_BL",      unreal.Vector(-half_l, half_w + 300, 700),  unreal.Rotator(-30, -45, 0), "Corner"),
        # Center close-up (low angle for action shots)
        ("BCam_Center_Low",     unreal.Vector(0, -half_w - 200, 100),   unreal.Rotator(5, 90, 0),    "Action"),
        # Scoreboard camera (shows the floating scoreboard)
        ("BCam_Scoreboard",     unreal.Vector(0, -100, 850),            unreal.Rotator(-5, 0, 0),    "Scoreboard"),
    ]

    for cam_name, cam_loc, cam_rot, cam_type in cameras:
        try:
            cam = editor.spawn_actor_from_class(unreal.CameraActor, cam_loc)
            if cam:
                cam.set_actor_label(cam_name)
                cam.set_actor_rotation(cam_rot, False)
                cam.tags.append("BroadcastCam")
                cam.tags.append(cam_type)
                cam.tags.append("SpectatorSystem")
                cc = cam.get_component_by_class(unreal.CameraComponent)
                if cc:
                    cc.set_field_of_view(90.0)
        except:
            pass

    log("  2 overview, 2 sideline, 2 goal, 2 corner, 1 action, 1 scoreboard")
    log("  All at 90 FOV")

    # ===========================================================
    #  3. CAMERA RAIL POINTS (for smooth tracking shots)
    # ===========================================================
    log("")
    log("=== [3/7] Camera Rail Points ===")

    # Orbital rail around arena (12 points in a circle)
    rail_radius = max(half_l, half_w) + 600
    rail_height = 600.0
    for i in range(12):
        angle = (2 * math.pi * i) / 12
        rx = rail_radius * math.cos(angle)
        ry = rail_radius * math.sin(angle)
        pt = editor.spawn_actor_from_class(
            unreal.TargetPoint, unreal.Vector(rx, ry, rail_height))
        if pt:
            pt.set_actor_label(f"CamRail_Orbit_{i:02d}")
            pt.tags.append("CameraRail")
            pt.tags.append("OrbitRail")
            pt.tags.append(f"Index_{i}")

    # Sideline tracking rail (follows action along the length)
    for i in range(8):
        x = -half_l + (i * ARENA_LENGTH / 7)
        pt = editor.spawn_actor_from_class(
            unreal.TargetPoint, unreal.Vector(x, -half_w - 400, 350))
        if pt:
            pt.set_actor_label(f"CamRail_Sideline_{i:02d}")
            pt.tags.append("CameraRail")
            pt.tags.append("SidelineRail")
            pt.tags.append(f"Index_{i}")

    log("  12-point orbital rail (radius: {:.0f})".format(rail_radius))
    log("  8-point sideline tracking rail")

    # ===========================================================
    #  4. SPECTATOR OVERLAY HUD FRAMEWORK
    # ===========================================================
    log("")
    log("=== [4/7] Spec Overlay HUD ===")

    # OD spec overlay layout (from Salvatorefr VRML footage):
    #   TOP CENTER: [TeamA Logo] TeamA [Score] [Round X] [Timer MM:SS] [Score] TeamB [TeamB Logo]
    #   LEFT SIDE:  Team A roster (player names stacked, with colored indicators)
    #   RIGHT SIDE: Team B roster (player names stacked)
    #   BOTTOM LEFT: Current player stats card
    #   BOTTOM RIGHT: Ball possession indicator
    #   CENTER: "GOAL!", "OVERTIME!", "3..2..1..GO" announcements

    hud_elements = [
        # Top bar
        ("SpecHUD_TopBar",          "TopCenter",    "ScoreBar"),
        ("SpecHUD_TeamA_Name",      "TopLeft",      "TeamName_A"),
        ("SpecHUD_TeamB_Name",      "TopRight",     "TeamName_B"),
        ("SpecHUD_TeamA_Score",     "TopCenter",    "Score_A"),
        ("SpecHUD_TeamB_Score",     "TopCenter",    "Score_B"),
        ("SpecHUD_RoundCounter",    "TopCenter",    "RoundCounter"),
        ("SpecHUD_Timer",           "TopCenter",    "MatchTimer"),
        ("SpecHUD_TeamA_Logo",      "TopLeft",      "TeamLogo_A"),
        ("SpecHUD_TeamB_Logo",      "TopRight",     "TeamLogo_B"),
        # Side rosters
        ("SpecHUD_RosterA",         "Left",         "TeamRoster_A"),
        ("SpecHUD_RosterB",         "Right",        "TeamRoster_B"),
        # Bottom elements
        ("SpecHUD_PlayerCard",      "BottomLeft",   "PlayerStatsCard"),
        ("SpecHUD_Possession",      "BottomRight",  "BallPossession"),
        # Center announcements
        ("SpecHUD_GoalBanner",      "Center",       "GoalAnnouncement"),
        ("SpecHUD_OvertimeBanner",  "Center",       "OvertimeAnnouncement"),
        ("SpecHUD_CountdownText",   "Center",       "CountdownDisplay"),
        ("SpecHUD_RoundBanner",     "Center",       "RoundStartBanner"),
        # Minimap (spec only)
        ("SpecHUD_Minimap",         "BottomRight",  "Minimap"),
    ]

    for elem_name, position, feature in hud_elements:
        pt = editor.spawn_actor_from_class(
            unreal.TargetPoint, unreal.Vector(0, 0, -500))
        if pt:
            pt.set_actor_label(elem_name)
            pt.tags.append("SpecHUD")
            pt.tags.append(position)
            pt.tags.append(feature)

    log("  Top bar: team names, logos, scores, round, timer")
    log("  Side panels: team rosters (L/R)")
    log("  Bottom: player stats card, ball possession")
    log("  Center: goal/overtime/countdown/round banners")
    log("  Minimap (spec only)")

    # ===========================================================
    #  5. PLAYER FOLLOW TARGETS
    # ===========================================================
    log("")
    log("=== [5/7] Player Follow Targets ===")

    # Create follow target points for each player slot (8 total, 4v4)
    for team, team_tag in [("A", "TeamA"), ("B", "TeamB")]:
        for slot in range(4):
            ft = editor.spawn_actor_from_class(
                unreal.TargetPoint, unreal.Vector(0, 0, -510))
            if ft:
                ft.set_actor_label(f"FollowTarget_{team}_{slot}")
                ft.tags.append("PlayerFollowTarget")
                ft.tags.append(team_tag)
                ft.tags.append(f"Slot_{slot}")

    # Ball follow target
    bf = editor.spawn_actor_from_class(
        unreal.TargetPoint, unreal.Vector(0, 0, -510))
    if bf:
        bf.set_actor_label("FollowTarget_Ball")
        bf.tags.append("BallFollowTarget")
        bf.tags.append("Driftball")

    log("  8 player follow targets (4 per team)")
    log("  1 ball follow target")
    log("  Spec can cycle: Free > Player 1-8 > Ball")

    # ===========================================================
    #  6. COMMENTATOR SYSTEM
    # ===========================================================
    log("")
    log("=== [6/7] Commentator System ===")

    # Commentator booth position (elevated, behind sideline)
    booth = spawn_mesh("Commentator_Booth",
        unreal.Vector(0, -half_w - 1000, 800),
        unreal.Vector(3.0, 2.0, 2.0), CUBE, "CommentatorBooth")

    # Commentator audio source
    try:
        comm_audio = editor.spawn_actor_from_class(
            unreal.AmbientSound, unreal.Vector(0, -half_w - 1000, 850))
        if comm_audio:
            comm_audio.set_actor_label("Commentator_Audio")
            comm_audio.tags.append("CommentatorAudio")
            comm_audio.tags.append("VoiceChat")
    except:
        pass

    # God Mic position (admin/commentator broadcast to all)
    god_mic = editor.spawn_actor_from_class(
        unreal.TargetPoint, unreal.Vector(0, 0, -520))
    if god_mic:
        god_mic.set_actor_label("GodMic_Anchor")
        god_mic.tags.append("GodMic")
        god_mic.tags.append("AdminOnly")
        god_mic.tags.append("BroadcastToAll")

    log("  Commentator booth (elevated behind sideline)")
    log("  Commentator audio source")
    log("  God Mic anchor (admin broadcast)")

    # ===========================================================
    #  7. REPLAY SYSTEM FRAMEWORK
    # ===========================================================
    log("")
    log("=== [7/7] Replay Framework ===")

    # Replay manager actor
    replay = editor.spawn_actor_from_class(
        unreal.TargetPoint, unreal.Vector(0, 0, -530))
    if replay:
        replay.set_actor_label("REPLAY_MANAGER")
        replay.tags.append("ReplaySystem")
        replay.tags.append("RecordOnMatchStart")
        replay.tags.append("StopOnMatchEnd")
        replay.tags.append("SaveGoalReplays")

    # Replay camera (follows ball with slight delay for replays)
    try:
        replay_cam = editor.spawn_actor_from_class(
            unreal.CameraActor, unreal.Vector(0, -half_w - 300, 500))
        if replay_cam:
            replay_cam.set_actor_label("ReplayCam_Main")
            replay_cam.tags.append("ReplayCamera")
            replay_cam.tags.append("FollowBall")
            replay_cam.tags.append("DelayedTracking")
            cc = replay_cam.get_component_by_class(unreal.CameraComponent)
            if cc:
                cc.set_field_of_view(80.0)
    except:
        pass

    # Goal replay trigger (auto-replay on goal scored)
    for team in ["TeamA", "TeamB"]:
        rp = editor.spawn_actor_from_class(
            unreal.TargetPoint, unreal.Vector(0, 0, -535))
        if rp:
            rp.set_actor_label(f"GoalReplay_{team}")
            rp.tags.append("GoalReplayTrigger")
            rp.tags.append(team)
            rp.tags.append("RewindSeconds_5")
            rp.tags.append("SlowMo_0.5")

    log("  Replay manager (auto-record matches)")
    log("  Replay camera (ball-following, delayed tracking)")
    log("  Goal replay triggers (5s rewind, 0.5x slow-mo)")

    # ===========================================================
    #  SUMMARY
    # ===========================================================
    log("")
    log("╔══════════════════════════════════════════════╗")
    log("║         SPECTATOR SYSTEM COMPLETE             ║")
    log("╚══════════════════════════════════════════════╝")
    log("")
    log("CREATED:")
    log("  - 4 spectator spawn points")
    log("  - 10 broadcast cameras (overview, sideline, goal, corner, action)")
    log("  - Camera rails (12 orbital + 8 sideline tracking points)")
    log("  - 18 spec overlay HUD elements")
    log("  - 9 player/ball follow targets")
    log("  - Commentator booth + God Mic")
    log("  - Replay system with goal replay triggers")
    log("")
    log("BLUEPRINT WIRING NEEDED:")
    log("  1. BP_SpectatorPawn:")
    log("     - Free camera movement (WASD + mouse, or VR controller)")
    log("     - Tab to cycle cameras: Free > Fixed 1-10 > Follow Player 1-8 > Follow Ball")
    log("     - Smooth interpolation between camera positions")
    log("     - No collision (ghost mode)")
    log("")
    log("  2. BP_SpecOverlay (UMG Widget):")
    log("     - Bind to game state for scores, timer, round")
    log("     - Team roster pulls player names from server")
    log("     - Ball possession tracks which team last touched ball")
    log("     - Minimap renders top-down arena with player dots")
    log("     - Goal/Overtime/Countdown banners animate in/out")
    log("")
    log("  3. BP_ReplayManager:")
    log("     - UE5 DemoNetDriver for recording")
    log("     - On goal: rewind 5s, play at 0.5x speed")
    log("     - Switch to replay camera during playback")
    log("")
    log("  4. Commentator Voice Chat:")
    log("     - Vivox or built-in voice chat")
    log("     - Commentator booth = broadcast channel")
    log("     - God Mic = admin-only broadcast to all players")
    log("")


build_spec()
