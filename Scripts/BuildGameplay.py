"""
OrionRemake - Full Gameplay Systems (Comp Build)
Run in UE5: Tools > Execute Python Script > select this file

Creates ALL remaining gameplay framework:
  - VR Pawn setup (thrusters, hit mechanic, climbing, braking)
  - Driftball game mode (timer, scoring, rounds, overtime)
  - Ball physics entity (hit response, not grab/throw)
  - Boost pad triggers
  - RES-Q Bot respawn system
  - Game state replication framework
  - Player HUD (minimal: RTT + speed only)
  - Spectator API server framework (port 5420, matches OD openapi.json)

Based on OD .pak physics extraction + openapi.json spec API
"""

import unreal
import math

editor = unreal.EditorLevelLibrary

# ============================================================
#  OD PHYSICS CONSTANTS (extracted from A2-Windows.pak)
# ============================================================
GRAVITY = 550
THRUSTER_BEGIN = 275
THRUSTER_END = 75
THRUSTER_MAX_SPEED = 500
THRUSTER_WHILE_HOLDING = 400
BRAKE_STRENGTH = 1000
BRAKE_WHILE_HOLDING = 400
PUSHOFF_SPEEDS = [150, 80, 50, 0]
BALL_SPEED_LIMIT_HOLDING = 450
BALL_CLAMP_GRABBED = 2000
BOOST_ECONOMY = True
DEACCEL_ON_THRUST = True

# Arena dimensions
ARENA_LENGTH = 5000.0
ARENA_WIDTH = 3000.0
GOAL_DEPTH = 300.0
WALL_HEIGHT = 200.0

# Game rules (supports 4v4 default + 2v2 EU mode)
MATCH_TIME = 300.0        # 5:00 countdown
OVERTIME_TIME = 120.0     # 2:00 overtime
MAX_ROUNDS = 5            # best of 5
WINS_TO_WIN = 3           # first to 3
PLAYERS_PER_TEAM_4V4 = 4  # 4v4 (default comp)
PLAYERS_PER_TEAM_2V2 = 2  # 2v2 (EU mode)

# API
SPEC_API_PORT = 5420

CUBE = "/Engine/BasicShapes/Cube"
SPHERE = "/Engine/BasicShapes/Sphere"
CYL = "/Engine/BasicShapes/Cylinder"


def log(msg):
    unreal.log(msg)


def spawn_mesh(name, location, scale, mesh_path=CUBE, tags=None):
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
        if tags:
            for t in tags:
                actor.tags.append(t)
        return actor
    except Exception as e:
        unreal.log_warning(f"Error spawning {name}: {e}")
        return None


def spawn_trigger(name, location, scale, tags=None):
    try:
        trigger = editor.spawn_actor_from_class(unreal.TriggerBox, location)
        if trigger:
            trigger.set_actor_label(name)
            trigger.set_actor_scale3d(scale)
            if tags:
                for t in tags:
                    trigger.tags.append(t)
        return trigger
    except:
        return None


def spawn_point(name, location, tags=None):
    try:
        pt = editor.spawn_actor_from_class(unreal.TargetPoint, location)
        if pt:
            pt.set_actor_label(name)
            if tags:
                for t in tags:
                    pt.tags.append(t)
        return pt
    except:
        return None


def build_all():
    log("")
    log("=" * 60)
    log("  ORIONREMAKE - FULL GAMEPLAY SYSTEMS")
    log("  Null Meridian Interactive")
    log("=" * 60)
    log("")

    half_l = ARENA_LENGTH / 2.0
    half_w = ARENA_WIDTH / 2.0

    # ===========================================================
    #  1. VR PAWN FRAMEWORK
    # ===========================================================
    log("=== [1/10] VR Pawn Framework ===")

    pawn = spawn_point("VRPAWN_CONFIG", unreal.Vector(0, 0, -600), [
        "VRPawn",
        # Movement
        f"Gravity_{GRAVITY}",
        f"ThrusterBegin_{THRUSTER_BEGIN}",
        f"ThrusterEnd_{THRUSTER_END}",
        f"ThrusterMaxSpeed_{THRUSTER_MAX_SPEED}",
        f"BrakeStrength_{BRAKE_STRENGTH}",
        f"DeAccelOnThrust_{DEACCEL_ON_THRUST}",
        # Push-off (diminishing returns: wall kick speed decreases)
        f"PushOff_0_{PUSHOFF_SPEEDS[0]}",
        f"PushOff_1_{PUSHOFF_SPEEDS[1]}",
        f"PushOff_2_{PUSHOFF_SPEEDS[2]}",
        f"PushOff_3_{PUSHOFF_SPEEDS[3]}",
        # Hand tracking
        "TrackHead", "TrackLeftHand", "TrackRightHand",
        "LeftThruster", "RightThruster",
        "LeftClimb", "RightClimb",
        "LeftCollide", "RightCollide",
        "LeftSlide", "RightSlide",
        # Haptics
        "MetaXRHaptics",
    ])

    log("  VR Pawn config: gravity 550, thrusters 275/75")
    log("  Full body tracking: head + L/R hands")
    log("  Thrusters (L/R triggers), braking (grip), climbing (grip+surface)")
    log("  Push-off diminishing: 150 > 80 > 50 > 0")
    log("  MetaXR Haptics enabled")

    # ===========================================================
    #  2. HIT MECHANIC (not grab/throw)
    # ===========================================================
    log("")
    log("=== [2/10] Hit Mechanic ===")

    hit_config = spawn_point("HIT_MECHANIC_CONFIG", unreal.Vector(0, 0, -610), [
        "HitMechanic",
        "HitType_Punch",
        "HitDetection_HandSphereOverlap",
        "HitRadius_15",
        "ForceMultiplier_1.5",
        "MinHandSpeed_0.5",
        "MaxBallSpeed_2000",
        "DirectionFromHandVelocity",
        "HapticOnHit_True",
        "HapticIntensity_0.6",
        "HapticDuration_0.05",
        "CooldownSeconds_0.1",
        # No grab/throw in Driftball (Z-Drift only)
        "NoGrab_Driftball",
        "NoCarry_Driftball",
    ])

    log("  Hit = punch/slap ball with VR hands")
    log("  Force from hand velocity (faster swing = harder hit)")
    log("  Hit radius: 15cm sphere on each hand")
    log("  Haptic feedback on contact (MetaXR)")
    log("  NO grab, NO carry, NO throw (Driftball mode)")
    log("  Grab/carry is Z-Drift only")

    # ===========================================================
    #  3. DRIFTBALL ENTITY
    # ===========================================================
    log("")
    log("=== [3/10] Driftball Entity ===")

    ball = spawn_mesh("Driftball",
        unreal.Vector(0, 0, 200),
        unreal.Vector(0.3, 0.3, 0.3), SPHERE, [
        "Driftball",
        "BallEntity",
        "PhysicsEnabled",
        "SimulatePhysics_True",
        "Mass_1.0",
        "LinearDamping_0.1",
        "AngularDamping_0.05",
        "Bounciness_0.7",
        "Friction_0.3",
        f"MaxSpeed_{BALL_CLAMP_GRABBED}",
        "EnableGravity_True",
        f"GravityScale_{GRAVITY / 980.0:.2f}",
        "CollisionProfile_PhysicsActor",
        "GenerateHitEvents_True",
        "GenerateOverlapEvents_True",
        # Ball colors (from API: color1, color2)
        "Color1_Default",
        "Color2_Default",
        # Ball type (from API: 14 types)
        "BallType_Default",
        "BallSize_1.0",
    ])

    log("  Driftball sphere (physics-enabled)")
    log("  Responds to hand hits (impulse from hand velocity)")
    log("  Gravity scale: {:.2f}".format(GRAVITY / 980.0))
    log("  Bounciness: 0.7, friction: 0.3")
    log("  Generates hit + overlap events for scoring")

    # ===========================================================
    #  4. GOAL VOLUMES
    # ===========================================================
    log("")
    log("=== [4/10] Goal Volumes ===")

    goals = [
        ("Goal_TeamA", unreal.Vector(half_l + GOAL_DEPTH / 2, 0, WALL_HEIGHT / 2),
         unreal.Vector(GOAL_DEPTH / 100, 4.0, 4.0), "TeamA"),
        ("Goal_TeamB", unreal.Vector(-half_l - GOAL_DEPTH / 2, 0, WALL_HEIGHT / 2),
         unreal.Vector(GOAL_DEPTH / 100, 4.0, 4.0), "TeamB"),
    ]

    for g_name, g_loc, g_scale, g_team in goals:
        trigger = spawn_trigger(g_name, g_loc, g_scale, [
            "GoalVolume",
            g_team,
            "OnBallEnter_Score",
            "ScoreValue_1",
            "TriggerGoalExplosion",
            "TriggerGoalReplay",
            "ResetBallAfterGoal",
            "ResetDelay_3.0",
        ])

    log("  2 goal trigger volumes (Team A at +X, Team B at -X)")
    log("  Ball entering = score + explosion + 3s replay + ball reset")

    # ===========================================================
    #  5. BOOST PADS
    # ===========================================================
    log("")
    log("=== [5/10] Boost Pads ===")

    boost_positions = [
        unreal.Vector(half_l * 0.5, half_w * 0.5, 5),
        unreal.Vector(half_l * 0.5, -half_w * 0.5, 5),
        unreal.Vector(-half_l * 0.5, half_w * 0.5, 5),
        unreal.Vector(-half_l * 0.5, -half_w * 0.5, 5),
        unreal.Vector(0, half_w * 0.7, 5),
        unreal.Vector(0, -half_w * 0.7, 5),
        unreal.Vector(half_l * 0.75, 0, 5),
        unreal.Vector(-half_l * 0.75, 0, 5),
    ]

    for i, pos in enumerate(boost_positions):
        spawn_trigger(f"BoostPad_{i:02d}", pos,
            unreal.Vector(1.5, 1.5, 0.5), [
            "BoostPad",
            "BoostImpulse_800",
            "BoostDirection_PlayerForward",
            "Cooldown_5.0",
            "BoostEconomy_True",
            "VFX_BoostActivate",
            "SFX_BoostActivate",
            "GlowColor_Cyan",
        ])

    log("  8 boost pads (trigger volumes)")
    log("  800 impulse in player's forward direction")
    log("  5s cooldown per pad, boost economy enabled")

    # ===========================================================
    #  6. PLAYER SPAWNS + RES-Q BOT
    # ===========================================================
    log("")
    log("=== [6/10] Player Spawns + RES-Q Bot ===")

    spawn_configs = [
        # Team A (positive X side)
        ("Spawn_A_0", unreal.Vector(half_l * 0.3, -300, 100), "TeamA"),
        ("Spawn_A_1", unreal.Vector(half_l * 0.3, -100, 100), "TeamA"),
        ("Spawn_A_2", unreal.Vector(half_l * 0.3, 100, 100), "TeamA"),
        ("Spawn_A_3", unreal.Vector(half_l * 0.3, 300, 100), "TeamA"),
        # Team B (negative X side)
        ("Spawn_B_0", unreal.Vector(-half_l * 0.3, -300, 100), "TeamB"),
        ("Spawn_B_1", unreal.Vector(-half_l * 0.3, -100, 100), "TeamB"),
        ("Spawn_B_2", unreal.Vector(-half_l * 0.3, 100, 100), "TeamB"),
        ("Spawn_B_3", unreal.Vector(-half_l * 0.3, 300, 100), "TeamB"),
    ]

    for sp_name, sp_loc, sp_team in spawn_configs:
        try:
            sp = editor.spawn_actor_from_class(unreal.PlayerStart, sp_loc)
            if sp:
                sp.set_actor_label(sp_name)
                sp.tags.append("PlayerSpawn")
                sp.tags.append(sp_team)
        except:
            pass

    # RES-Q Bot system (respawn when stuck or out of bounds)
    # Visual from Air's build: small rescue drone with arch/portal frame structure,
    # brown/tan colored platform base, two red fins/wings, robot icon on top.
    # Flies out to player location and teleports them back to station.
    resq = spawn_point("RESQ_BOT_CONFIG", unreal.Vector(0, 0, -620), [
        "ResQBot",
        "HoldButtonToRequest",
        "Button_A_or_X",
        "HoldDuration_1.5",
        "RespawnAtTeamSpawn",
        "ShowPrompt_HOLD_AX_TO_REQUEST_RESQ_BOT",
        "PromptColor_Red",
        "TriggerOnOutOfBounds",
        "OutOfBoundsDistance_8000",
        "BotMesh_ArchPortalFrame",
        "BotMesh_BrownPlatformBase",
        "BotMesh_RedFins_x2",
        "BotMesh_RobotIcon_Top",
        "BotAnim_FlyToPlayer",
        "BotAnim_TeleportFlash",
        "BotAudio_Play_ResQ_Arrive",
    ])

    log("  8 player spawns (4 per team)")
    log("  RES-Q Bot: Hold A/X for 1.5s to respawn at team spawn")
    log("  Auto-triggers when player > 8000 units from arena center")

    # ===========================================================
    #  7. GAME STATE MANAGER
    # ===========================================================
    log("")
    log("=== [7/10] Game State Manager ===")

    gsm = spawn_point("GAME_STATE_MANAGER", unreal.Vector(0, 0, -640), [
        "GameStateManager",
        "GameMode_Driftball",
        # Supports both 4v4 (default) and 2v2 (EU mode)
        f"Format_4v4_Default_PlayersPerTeam_{PLAYERS_PER_TEAM_4V4}",
        f"Format_2v2_EU_PlayersPerTeam_{PLAYERS_PER_TEAM_2V2}",
        "ActiveFormat_4v4",
        f"MatchTime_{MATCH_TIME:.0f}",
        f"OvertimeTime_{OVERTIME_TIME:.0f}",
        "TimerDirection_CountDown",
        f"MaxRounds_{MAX_ROUNDS}",
        f"WinsToWin_{WINS_TO_WIN}",
        "UseBestOf_True",
        # Game flow
        "Phase_WaitingForPlayers",
        "Phase_Countdown",
        "Phase_Playing",
        "Phase_GoalScored",
        "Phase_GoalReplay",
        "Phase_RoundEnd",
        "Phase_Overtime",
        "Phase_MatchEnd",
        # Scoring
        "ScoreOnBallEnterGoal",
        "ResetBallOnGoal_True",
        "ResetPlayersOnGoal_False",
        "SwapSidesEachRound_True",
        # 2v2 EU mode config (separate mini arena behind spawn)
        "EU_2v2_UseSpawns_MiniArena",
        "EU_2v2_SameArena_False",
        "EU_2v2_MiniArenaOffset_0_-4000_0",
        "EU_2v2_MinPlayers_4",
        "EU_2v2_MaxPlayers_4",
    ])

    log("  Driftball 4v4 (default) + 2v2 EU mode")
    log("  Best of 5, first to 3")
    log("  5:00 countdown, 2:00 overtime if tied")
    log("  Game phases: waiting > countdown > playing > goal > replay > round end")
    log("  Swap sides each round")
    log("  2v2 uses separate mini arena behind spawn (MiniArena tag)")

    # ===========================================================
    #  8. COUNTDOWN SYSTEM
    # ===========================================================
    log("")
    log("=== [8/10] Countdown System ===")

    countdown = spawn_point("COUNTDOWN_SYSTEM", unreal.Vector(0, 0, -650), [
        "CountdownSystem",
        "Sequence_3_2_1_GO",
        "Duration_4.0",
        "FreezePlayersUntilGo",
        "FreezeBallUntilGo",
        "ShowCountdownOverArena",
        "ScaleText_Large",
        "SFX_CountdownBeep",
        "SFX_GoHorn",
        "AnnouncerVoice_Countdown",
    ])

    log("  3..2..1..GO! sequence (4 seconds)")
    log("  Players + ball frozen until GO")
    log("  Large text displayed over arena center")
    log("  Audio: countdown beeps + GO horn")

    # ===========================================================
    #  9. PLAYER HUD (minimal, from gameplay video)
    # ===========================================================
    log("")
    log("=== [9/10] Player HUD ===")

    # From the gameplay video: player HUD is EXTREMELY minimal
    # Only RTT (ping) and speed shown at bottom center
    # No crosshair, no health bar, no minimap, no scoreboard
    # Score/timer are on physical arena scoreboard

    hud_config = spawn_point("PLAYER_HUD_CONFIG", unreal.Vector(0, 0, -660), [
        "PlayerHUD",
        "Minimal_True",
        # Bottom center readout
        "Show_RTT_True",
        "Show_Speed_True",
        "Format_RTT_Xms",
        "Format_Speed_X.XX_m/s",
        "Position_BottomCenter",
        # Viewport frame
        "ShowCornerBrackets_True",
        "BracketColor_White",
        # NO scoreboard (physical in-world)
        "Show_Scoreboard_False",
        "Show_Timer_False",
        "Show_Minimap_False",
        "Show_Crosshair_False",
        "Show_HealthBar_False",
        # Context prompts (red text)
        "Show_ResQPrompt_OnOutOfBounds",
        "PromptText_HOLD_AX_TO_REQUEST_RESQ_BOT",
        "PromptColor_Red",
    ])

    log("  MINIMAL player HUD (from OD gameplay footage):")
    log("  Bottom center: RTT: Xms  X.XX m/s")
    log("  White corner brackets (VR frame reference)")
    log("  Red RES-Q prompt when out of bounds")
    log("  NO crosshair, NO health, NO minimap, NO scoreboard")
    log("  Score/timer shown on physical in-world scoreboard only")

    # ===========================================================
    #  10. SPECTATOR API SERVER FRAMEWORK
    # ===========================================================
    log("")
    log("=== [10/10] Spectator API Server (port 5420) ===")

    api_config = spawn_point("SPECTATOR_API_CONFIG", unreal.Vector(0, 0, -670), [
        "SpectatorAPI",
        f"Port_{SPEC_API_PORT}",
        "Host_127.0.0.1",
        # Endpoints (from OD openapi.json)
        "GET_/state",
        "GET_/state/all_frames",
        "GET_/state/local_player",
        "GET_/state/gamemodes",
        "GET_/state/gamemodes/{slot_id}",
        "GET_/replays/list",
        "GET_/replays/download",
        "GET_/cameras",
        "GET_/cameras/{camera_id}/config",
        "POST_/cameras/{camera_id}/config",
    ])

    # API data model markers
    api_models = spawn_point("SPECTATOR_API_MODELS", unreal.Vector(0, 0, -680), [
        "SpectatorAPIModels",
        # ReplayFrame
        "Model_ReplayFrame",
        "RF_interpolated_bool",
        "RF_replayVersion_uint8",
        "RF_time_datetime",
        "RF_gameVersion_uint32",
        "RF_players_array",
        "RF_spectators_array",
        "RF_balls_array",
        "RF_worldTime_float",
        # ReplayPlayer (per-frame player data)
        "Model_ReplayPlayer",
        "RP_playerId_int32",
        "RP_playerName_string",
        "RP_root_transform",
        "RP_head_transform",
        "RP_leftHand_transform",
        "RP_rightHand_transform",
        "RP_velocity_vector",
        "RP_bLeftThrusterActive",
        "RP_bRightThrusterActive",
        "RP_bIsBraking",
        "RP_bIsBigBoosting",
        "RP_teamIndex_int32",
        "RP_bLeftClimbing",
        "RP_bRightClimbing",
        "RP_bLeftColliding",
        "RP_bRightColliding",
        "RP_bLeftSliding",
        "RP_bRightSliding",
        "RP_grabbedByAnotherPlayerCounter",
        "RP_cosmeticMeshMetadataName",
        "RP_equippedItems_array",
        "RP_roleColor_RGBA",
        # ReplayBall
        "Model_ReplayBall",
        "RB_transform",
        "RB_velocity_vector",
        "RB_arena_int32",
        "RB_type_uint8",
        "RB_size_float",
        "RB_color1_RGBA",
        "RB_color2_RGBA",
        # SpectatorGamemodeData
        "Model_GamemodeData",
        "GD_slotId_string",
        "GD_timeSeconds_float",
        "GD_secondaryTimeSeconds_float",
        "GD_isGameRunning_bool",
        "GD_totalRounds_int32",
        "GD_useBestOf_bool",
        "GD_teams_array",
        # TeamData
        "Model_TeamData",
        "TD_score_float",
        "TD_roundsWon_int32",
        "TD_players_array",
        "TD_teamColor_primary",
        "TD_teamColor_secondary",
        "TD_teamName_string",
        "TD_teamLogoIndex_int32",
    ])

    log("  Spectator API on localhost:5420")
    log("  Endpoints (matching OD openapi.json):")
    log("    GET /state              - Live game frame (players, balls)")
    log("    GET /state/all_frames   - All frames + replays")
    log("    GET /state/local_player - Spectator position")
    log("    GET /state/gamemodes    - List gamemode slots")
    log("    GET /state/gamemodes/X  - Scores, timer, rounds, teams")
    log("    GET /replays/list       - Available replays")
    log("    GET /replays/download   - Download replay file")
    log("    GET /cameras            - List cameras")
    log("    GET+POST /cameras/X     - Camera config (get/set)")
    log("")
    log("  Data models: ReplayFrame, ReplayPlayer, ReplayBall,")
    log("  SpectatorGamemodeData, TeamData, TeamColor")

    # ===========================================================
    #  SUMMARY
    # ===========================================================
    log("")
    log("=" * 60)
    log("  GAMEPLAY SYSTEMS COMPLETE")
    log("=" * 60)
    log("")
    log("CREATED:")
    log("  [1]  VR Pawn config (thrusters, climbing, haptics)")
    log("  [2]  Hit mechanic (punch ball, no grab/throw)")
    log("  [3]  Driftball entity (physics sphere)")
    log("  [4]  2 goal volumes (trigger scoring)")
    log("  [5]  8 boost pads (impulse + cooldown)")
    log("  [6]  8 player spawns + RES-Q Bot respawn")
    log("  [7]  Game state manager (5:00, OT 2:00, Bo5)")
    log("  [8]  Countdown system (3..2..1..GO)")
    log("  [9]  Player HUD (RTT + speed only, minimal)")
    log("  [10] Spectator API server (port 5420, OD-compatible)")
    log("")
    log("BLUEPRINT WIRING NEEDED:")
    log("")
    log("  1. BP_VRPawn (Character Blueprint):")
    log("     - Add MotionController components (L/R)")
    log("     - Add SphereCollision to each hand (radius 15)")
    log("     - Tick: apply thruster force from trigger input")
    log("     - Tick: check hand sphere overlap with Driftball")
    log("     - On overlap: apply impulse = handVelocity * 1.5")
    log("     - Climbing: grip on surface = attach to surface")
    log("     - Braking: grip in air = apply brake force")
    log("     - MetaXR Haptics on ball hit")
    log("")
    log("  2. BP_Driftball (Actor Blueprint):")
    log("     - StaticMesh sphere + physics enabled")
    log("     - On hit by hand: apply directional impulse")
    log("     - Trail VFX attached")
    log("     - Generate overlap events for goal volumes")
    log("")
    log("  3. BP_DriftballGameMode (GameMode Blueprint):")
    log("     - Timer: countdown from 5:00")
    log("     - On goal: increment score, trigger replay, reset ball")
    log("     - Round logic: best of 5, first to 3")
    log("     - Overtime: if tied at 0:00, add 2:00")
    log("     - Countdown: 3..2..1..GO before each round")
    log("")
    log("  4. BP_BoostPad (Actor Blueprint):")
    log("     - TriggerBox overlap")
    log("     - On player enter: apply 800 impulse forward")
    log("     - 5s cooldown (disable, re-enable)")
    log("     - Cyan glow VFX on/off")
    log("")
    log("  5. Spectator API (C++ or Blueprint HTTP Server):")
    log("     - FHttpServerModule on port 5420")
    log("     - Serve JSON matching OD openapi.json schema")
    log("     - HTML overlay at /ui/ (WebBrowser widget in spec)")
    log("")


build_all()
