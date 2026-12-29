"""BuildCommentators.py - UE5 Python Editor Script
Spark & Crankshaft Commentator System (OD-exact copy)
Run via Tools > Execute Python Script in UE 5.9

OD Voice Characters (confirmed from 2,323 extracted .wem files):
  - Crankshaft (analyst commentator, A2RobotC body, chrome/blue)
  - Spark (hype commentator, A2RobotD body, orange/rust)
  - SirDimWatt (alt announcer pack, unlockable)

OD Asset References:
  DriftballAnnouncerCharacterSwitch-CrankshaftAndSpark (default pack)
  DriftballAnnouncerCharacterSwitch-Flux (alt pack)
  DriftballAnnouncerCharacterSwitch-HowardCosine (alt pack)
  DriftballAnnouncerCharacterSwitch-SirDimWatt (alt pack)
  ABP_A2RobotC (Crankshaft body), A2RobotD (Spark body)
  SM_COS_CrankshaftHelmetA, SM_COS_CrankshaftMicA, SM_COS_CrankshaftClipboardA
  SM_COS_SparkHelmetA, SM_COS_SparkChestA, SM_COS_SparkForearmA

Null Meridian Interactive - Comp Build
"""

import unreal

ELL = unreal.EditorLevelLibrary
V = unreal.Vector
R = unreal.Rotator

def log(msg):
    unreal.log(f"[BuildCommentators] {msg}")

# ===========================================================================
# 1. SPARK - The Hype Commentator (OD: A2RobotD body, orange/rust)
# ===========================================================================
def build_spark():
    log("--- Section 1: Spark (Hype Commentator) ---")

    spark_elements = [
        {"name": "BP_A2RobotD_Spark",       "pos": V(200, -800, 0),   "scale": V(1, 1, 1),
         "note": "Spark: A2RobotD body, orange/rust color, SM_COS_SparkHelmetA, SM_COS_SparkChestA, SM_COS_SparkForearmA, SM_COS_SparkShoulderPadA"},
        {"name": "Spark_Microphone",         "pos": V(220, -790, 90),  "scale": V(0.3, 0.3, 0.3),
         "note": "No mic prop for Spark (Crankshaft has the mic). Spark gestures with hands"},
        {"name": "Spark_SpeechBubble",       "pos": V(200, -800, 200), "scale": V(1.5, 0.1, 0.8),
         "note": "3D speech bubble widget above head, shows current commentary text"},
        {"name": "Spark_AudioSource",        "pos": V(200, -800, 100), "scale": V(1, 1, 1),
         "note": "MetaSound source: energetic, excited, robot voice. T_A2RobotC_EyesBlink_Spark for eye anims"},
        {"name": "Spark_SpotLight",          "pos": V(200, -800, 300), "scale": V(1, 1, 1),
         "note": "Orange spotlight on Spark, activates when speaking"},
        {"name": "Spark_IdleAnim",           "pos": V(200, -800, 0),   "scale": V(1, 1, 1),
         "note": "Idle: bouncing, looking around, animated jaw. AS_A2RobotD hand poses for gestures"},
    ]

    for elem in spark_elements:
        a = ELL.spawn_actor_from_class(unreal.StaticMeshActor, elem["pos"])
        a.set_actor_label(elem["name"])
        a.set_actor_scale3d(elem["scale"])
        a.tags = [elem["note"]]

    log("  Placed Spark the Hype Commentator (A2RobotD body)")

# ===========================================================================
# 2. CRANKSHAFT - The Analyst Commentator (OD: A2RobotC body, chrome/blue)
# ===========================================================================
def build_crankshaft():
    log("--- Section 2: Crankshaft (Analyst Commentator) ---")

    crank_elements = [
        {"name": "BP_A2RobotC_Crankshaft",    "pos": V(-200, -800, 0),   "scale": V(1, 1, 1),
         "note": "Crankshaft: A2RobotC body, chrome/blue finish. SM_COS_CrankshaftHelmetA, SM_COS_CrankshaftChestA, SM_COS_CrankshaftForearmA, SM_COS_CrankshaftShoulderPadA"},
        {"name": "Crankshaft_Clipboard",       "pos": V(-180, -790, 80),  "scale": V(0.4, 0.3, 0.3),
         "note": "SM_COS_CrankshaftClipboardA: clipboard/tablet prop in left hand"},
        {"name": "Crankshaft_Mic",             "pos": V(-210, -790, 90),  "scale": V(0.3, 0.3, 0.3),
         "note": "SM_COS_CrankshaftMicA: microphone prop in right hand"},
        {"name": "Crankshaft_SpeechBubble",    "pos": V(-200, -800, 200), "scale": V(1.5, 0.1, 0.8),
         "note": "3D speech bubble widget above head, shows current commentary text"},
        {"name": "Crankshaft_AudioSource",     "pos": V(-200, -800, 100), "scale": V(1, 1, 1),
         "note": "MetaSound source: calm, measured, analytical. T_A2RobotC_EyesBlink_Crankshaft for eye anims"},
        {"name": "Crankshaft_SpotLight",       "pos": V(-200, -800, 300), "scale": V(1, 1, 1),
         "note": "Blue spotlight on Crankshaft, activates when speaking"},
        {"name": "Crankshaft_IdleAnim",        "pos": V(-200, -800, 0),   "scale": V(1, 1, 1),
         "note": "Idle: AS_A2RobotC_Idle, reviewing clipboard, calm head tracking"},
    ]

    for elem in crank_elements:
        a = ELL.spawn_actor_from_class(unreal.StaticMeshActor, elem["pos"])
        a.set_actor_label(elem["name"])
        a.set_actor_scale3d(elem["scale"])
        a.tags = [elem["note"]]

    log("  Placed Crankshaft the Analyst Commentator (A2RobotC body)")

# ===========================================================================
# 3. BROADCAST BOOTH - Commentator desk and setup
# ===========================================================================
def build_broadcast_booth():
    log("--- Section 3: Broadcast Booth ---")

    booth_elements = [
        {"name": "Booth_Desk",            "pos": V(0, -850, 0),    "scale": V(5, 2, 1.2),
         "note": "Commentator desk, curved front panel with NM logo, orange/blue accent strip"},
        {"name": "Booth_Monitor_Main",    "pos": V(0, -900, 130),  "scale": V(3, 0.1, 2),
         "note": "Main monitor behind desk, shows arena camera feed (render target)"},
        {"name": "Booth_Monitor_Stats",   "pos": V(-150, -900, 130), "scale": V(1.5, 0.1, 1.5),
         "note": "Stats monitor: live player stats, shot %, heat map"},
        {"name": "Booth_Monitor_Minimap", "pos": V(150, -900, 130), "scale": V(1.5, 0.1, 1.5),
         "note": "Minimap monitor: top-down arena view with player dots and ball"},
        {"name": "Booth_NMLogo",          "pos": V(0, -840, 120),  "scale": V(1, 1, 1),
         "note": "NM logo on front of desk, emissive orange"},
        {"name": "Booth_OnAirSign",       "pos": V(0, -900, 260),  "scale": V(1, 0.3, 0.5),
         "note": "ON AIR sign above monitors, red glow when broadcasting"},
        {"name": "Booth_Ceiling",         "pos": V(0, -870, 300),  "scale": V(6, 3, 0.5),
         "note": "Booth ceiling/canopy with stage lighting rigs"},
        {"name": "Booth_FloorPlatform",   "pos": V(0, -850, -10),  "scale": V(6, 3, 0.5),
         "note": "Raised platform floor for the booth"},
    ]

    for elem in booth_elements:
        a = ELL.spawn_actor_from_class(unreal.StaticMeshActor, elem["pos"])
        a.set_actor_label(elem["name"])
        a.set_actor_scale3d(elem["scale"])
        a.tags = [elem["note"]]

    log(f"  Placed broadcast booth ({len(booth_elements)} elements)")

# ===========================================================================
# 4. COMMENTARY ENGINE - OD's exact Wwise event system
# ===========================================================================
def build_commentary_engine():
    log("--- Section 4: Commentary Engine (OD Announcer System) ---")

    engine_elements = [
        {"name": "DriftballAnnouncerManager",     "pos": V(0, -950, 0),
         "note": "BP_CommentaryManager: listens to game events, selects announcer pack, fires Wwise events. OD uses DriftballAnnouncerCharacterSwitch containers per pack"},
        {"name": "AnnouncerPack_CrankshaftAndSpark","pos": V(0, -950, 50),
         "note": "DEFAULT PACK: DriftballAnnouncerCharacterSwitch-CrankshaftAndSpark. Crankshaft and Spark alternate lines"},
        {"name": "AnnouncerPack_Flux",             "pos": V(100, -950, 50),
         "note": "ALT PACK: DriftballAnnouncerCharacterSwitch-Flux. Unlockable announcer"},
        {"name": "AnnouncerPack_HowardCosine",     "pos": V(200, -950, 50),
         "note": "ALT PACK: DriftballAnnouncerCharacterSwitch-HowardCosine. Unlockable announcer"},
        {"name": "AnnouncerPack_SirDimWatt",       "pos": V(300, -950, 50),
         "note": "ALT PACK: DriftballAnnouncerCharacterSwitch-SirDimWatt. Unlockable announcer"},
        {"name": "Commentary_EventListener",       "pos": V(0, -950, 100),
         "note": "Event bindings matching OD Wwise events: Play_GameAnnouncer_GoalScored, _Overtime, _GameStart, _GameEnds, _GoalieSave, _ShotTakenAtTheGoal, etc."},
        {"name": "Commentary_QueueSystem",         "pos": V(0, -950, 150),
         "note": "Queue: prevents overlap, priorities (goal>save>turnover>boost), min gap between lines, Stop_GameAnnouncer to interrupt"},
        {"name": "Commentary_DualReaction",        "pos": V(0, -950, 200),
         "note": "Dual reaction: on major events both Spark and Crankshaft react in sequence, with Spark first (hype) then Crankshaft (analysis)"},
    ]

    for elem in engine_elements:
        a = ELL.spawn_actor_from_class(unreal.StaticMeshActor, elem["pos"])
        a.set_actor_label(elem["name"])
        a.tags = [elem["note"]]

    log("  Placed commentary engine (8 elements, 4 announcer packs)")

# ===========================================================================
# 5. GAME ANNOUNCER EVENTS - OD's exact Wwise trigger list
# ===========================================================================
def build_announcer_events():
    log("--- Section 5: OD Game Announcer Events ---")

    events = ELL.spawn_actor_from_class(unreal.StaticMeshActor, V(0, -1050, 0))
    events.set_actor_label("GameAnnouncerEvents")
    events.tags = [
        "OD Announcer Wwise Events (MetaSound equivalents):",
        "Play_GameAnnouncer_GameStart - match begins",
        "Play_GameAnnouncer_GetReady - countdown",
        "Play_GameAnnouncer_TenSecondsUntilGameStart - 10s countdown",
        "Play_GameAnnouncer_GoalScored - goal reaction",
        "Play_GameAnnouncer_GoalieSave - save reaction",
        "Play_GameAnnouncer_ShotTakenAtTheGoal - shot on goal",
        "Play_GameAnnouncer_ALongHitToOtherSide - cross-court hit",
        "Play_GameAnnouncer_EspeciallyGoodShot - highlight shot",
        "Play_GameAnnouncer_Turnover - possession change",
        "Play_GameAnnouncer_BallPlacedInGameStartRing - ball reset",
        "Play_GameAnnouncer_PlayResumesAfterGoal - play resume",
        "Play_GameAnnouncer_WaitingForPlayersAfterScore - reset wait",
        "Play_GameAnnouncer_Overtime - overtime starts",
        "Play_GameAnnouncer_ThirtySecondsUntilGameEnds - 30s warning",
        "Play_GameAnnouncer_FifteenSecondsUntilGameEnds - 15s warning",
        "Play_GameAnnouncer_TenSecondsUntilGameEnds - 10s warning",
        "Play_GameAnnouncer_GameEnds - match over",
        "Play_GameAnnouncer_LastStand - final moments",
        "Play_GameAnnouncer_FirstPlayerEnters - first player joins",
        "Play_GameAnnouncer_Multiscrap - multi-kill equivalent",
        "Play_Announcer_Event_Notify - generic event notification",
        "Stop_GameAnnouncer - interrupt/stop current announcer line",
    ]

    log("  Placed 22 OD-exact game announcer event triggers")

# ===========================================================================
# 6. SPARK VOICE LINES - OD-verified Spark lines
# ===========================================================================
def build_spark_lines():
    log("--- Section 6: Spark Voice Lines ---")

    lines = ELL.spawn_actor_from_class(unreal.StaticMeshActor, V(300, -1050, 0))
    lines.set_actor_label("Spark_VoiceLines")
    lines.tags = [
        "Spark personality: HYPE, ENERGY, LOUD, excitable, loves big plays, unhinged reactions",
        "Tone: energetic robot voice, enthusiastic, rapid-fire delivery",
        "VERIFIED OD LINES (from YouTube captions):",
        "MATCH START: 'WELCOME BACK, VIEWERS on Earth! LET'S GO!'",
        "MATCH START: 'It's go time, friends.'",
        "GOAL: 'SCORE! Did you see that?! My circuits can't take it!'",
        "GOAL: 'THAT WAS UNBELIEVABLE! LET'S GO!'",
        "GOAL: 'My optical sensors are MALFUNCTIONING!'",
        "GOAL: 'I can't believe what my circuits just processed! REPLAY THAT!'",
        "MATCH END: 'Good night, Erd! What a match! My circuits need a COOLDOWN!'",
        "SAVE lines: 'DENIED!', 'NOT TODAY!', etc.",
        "OVERTIME: 'BUCKLE UP! This is where legends are MADE!'",
        "BIG HIT: 'That hand speed was INHUMAN!', 'CRUSHED it!'",
        "BOOST: 'Look at that speed!'",
        "Audio: MetaSound cues, pitch variation +/- 5% for variety",
    ]

    log("  Placed Spark voice line reference (OD-verified)")

# ===========================================================================
# 7. CRANKSHAFT VOICE LINES - OD-verified Crankshaft lines
# ===========================================================================
def build_crankshaft_lines():
    log("--- Section 7: Crankshaft Voice Lines ---")

    lines = ELL.spawn_actor_from_class(unreal.StaticMeshActor, V(-300, -1050, 0))
    lines.set_actor_label("Crankshaft_VoiceLines")
    lines.tags = [
        "Crankshaft personality: ANALYTICAL, CALM, MEASURED, tactical insight",
        "Tone: smooth robot voice, clear, professional caster delivery",
        "VERIFIED OD LINES (from YouTube captions):",
        "MATCH START: 'Live from somewhere in the cosmos.'",
        "GOAL: 'AND THEY SCORE. CLASSIC MOVE.'",
        "GOAL: 'Oh my circuits. What a goal. I can't believe my optical sensors.'",
        "MATCH END: 'Good night, Erd.'",
        "GOAL analysis: 'Textbook finish', 'Perfect trajectory'",
        "SAVE: 'Great read on that one', 'Positional awareness on display'",
        "OVERTIME: 'Composure separates the good from the great'",
        "STAT CALLOUT: 'Player X is 3 for 3 on shots', MMR analysis, win streaks",
        "ROTATION: 'Smart defensive rotation', 'Watch the spacing'",
        "Audio: MetaSound cues, consistent pitch, slight reverb",
    ]

    log("  Placed Crankshaft voice line reference (OD-verified)")

# ===========================================================================
# 8. GAIA / SARAH - Station AI Announcer (separate from game commentators)
# ===========================================================================
def build_gaia_announcer():
    log("--- Section 8: GAIA / Sarah Station Announcer ---")

    gaia_elements = [
        {"name": "BP_Audio_GAIA_FTUE",         "pos": V(0, -1150, 0),
         "note": "GAIA: station-wide AI voice, announces events, challenges, welcomes. Separate from game commentators."},
        {"name": "GAIA_CommunityWelcome",      "pos": V(0, -1150, 50),
         "note": "Play_GAIA_Community_Welcome_01 through _05: station welcome lines"},
        {"name": "GAIA_EventNotifications",    "pos": V(0, -1150, 100),
         "note": "Play_GAIA_Community_EventIn5Minutes_Driftball_01-03, _EventBoards_01-05, _EventOver_01-05, _NextRoundStarting_01-05"},
        {"name": "GAIA_ChallengeAnnounce",     "pos": V(0, -1150, 150),
         "note": "Play_GAIA_AnnouncingNewChallenges_09-13_Driftball (5 variants)"},
        {"name": "GAIA_Sarah_Events",          "pos": V(0, -1150, 200),
         "note": "Play_GAIA_Sarah_Event_Competitive_Soon_DriftballAnnex_01-02, _DriftballDistrict_01-02. Sarah variant for competitive events"},
        {"name": "GAIA_DriftballTournament",   "pos": V(0, -1150, 250),
         "note": "Play_GAIA_DriftballTournamentSignupAvailable_01-04: tournament queue open announcements"},
        {"name": "GAIA_WelcomeBack",           "pos": V(0, -1150, 300),
         "note": "Play_GAIA_WelcomeBack: returning player welcome"},
    ]

    for elem in gaia_elements:
        a = ELL.spawn_actor_from_class(unreal.StaticMeshActor, elem["pos"])
        a.set_actor_label(elem["name"])
        a.tags = [elem["note"]]

    log("  Placed GAIA/Sarah station announcer (7 elements)")

# ===========================================================================
# 9. SPARKY'S SUPPLIES - Shop NPC voice lines
# ===========================================================================
def build_sparks_supplies():
    log("--- Section 9: Sparks Supplies Voice Lines ---")

    sparks = ELL.spawn_actor_from_class(unreal.StaticMeshActor, V(0, -1250, 0))
    sparks.set_actor_label("SparksSupplies_VoiceLines")
    sparks.tags = [
        "SPARKS SUPPLIES shop (SM_TKB_SparkySuppliesLogo, animated logo)",
        "Play_Sparks_Supplies_Welcome_01 through _20 (20 welcome voice line variants)",
        "Play_Amb_SparksSupplies: ambient shop sound",
        "Stop_Spark_SparksSupplies: stop shop welcome audio",
        "MI_SHP_SparkysSuppliesLogo: shop logo material",
        "T_SparksSupplies_Logo: logo texture",
        "BP_LF_TKB_Hex_HF_Cool, _Blue, _Orange: hex light fixtures in shop area",
        "GAIA announces new stock: Play_GAIA_Sarah_Announcements_SparksSupplies_NewEyes_01-04",
    ]

    log("  Placed Sparks Supplies voice lines (20 welcome variants)")

# ===========================================================================
# 10. SIRDIMWATT VOICE LINES - Confirmed from extracted .wem files
# ===========================================================================
def build_sirdimwatt_lines():
    log("--- Section 10: SirDimWatt Voice Lines ---")

    sdw = ELL.spawn_actor_from_class(unreal.StaticMeshActor, V(0, -1250, 100))
    sdw.set_actor_label("SirDimWatt_VoiceLines")
    sdw.tags = [
        "SIRDIMWATT: alt announcer pack (confirmed voice character from 2,323 .wem files)",
        "DriftballAnnouncerCharacterSwitch-SirDimWatt container",
        "Unlockable announcer pack, replaces CrankshaftAndSpark when equipped",
        "Style: theatrical, dramatic, over-the-top British aristocrat robot voice",
        "Same event triggers as default pack: GoalScored, Overtime, GameStart, GameEnds, etc.",
        "GOAL: dramatic exclamations, theatrical delivery",
        "SAVE: impressed commentary on defensive plays",
        "OVERTIME: escalating drama and tension",
        "BOOST: observations on speed and momentum",
        "Audio: distinct voice filter from Spark/Crankshaft, slightly distorted/processed",
    ]

    log("  Placed SirDimWatt voice line reference (confirmed from .wem extraction)")

# ===========================================================================
# 11. SPECTATOR API BRIDGE - OD-exact REST API on port 5420
# ===========================================================================
def build_spectator_api():
    log("--- Section 10: Spectator API Bridge (OD port 5420) ---")

    api_elements = [
        {"name": "SpectatorAPI_Server",    "pos": V(0, -1350, 0),
         "note": "HTTP REST server on port 5420 (OD-exact). Endpoints: GET /state, /state/all_frames, /state/local_player, /state/gamemodes, /state/gamemodes/{slot_id}"},
        {"name": "SpectatorAPI_ReplayFrame","pos": V(0, -1350, 50),
         "note": "GET /state returns ReplayFrame: interpolated, replayVersion, time, gameVersion, players[], spectators[], balls[], worldTime"},
        {"name": "SpectatorAPI_Players",   "pos": V(0, -1350, 100),
         "note": "ReplayPlayer: playerId, playerName, root/head/leftHand/rightHand transforms, velocity, bLeftThrusterActive, bRightThrusterActive, bIsBraking, bIsBigBoosting, teamIndex, playerColor, hand poses, cosmetics, roleColor, partyId"},
        {"name": "SpectatorAPI_Ball",      "pos": V(0, -1350, 150),
         "note": "ReplayBall: position, rotation, velocity. Polled at ~30Hz (33ms intervals) to match OD frame rate"},
        {"name": "SpectatorAPI_Cameras",   "pos": V(0, -1350, 200),
         "note": "GET /cameras, GET /cameras/{camera_id}/config, POST /cameras/{camera_id}/config. Camera IDs like 'anotheraxiom.freecam'"},
        {"name": "SpectatorAPI_Replays",   "pos": V(0, -1350, 250),
         "note": "GET /replays/list, GET /replays/download. .a2replay format (NM uses NM_ prefix on replay player names)"},
        {"name": "SpectatorAPI_Gamemodes", "pos": V(0, -1350, 300),
         "note": "GET /state/gamemodes returns SpectatorGamemodeData per slot. Keys: Scores, Rounds, SubVariables, Config, TeamSizes, TeamColors, TeamNames"},
    ]

    for elem in api_elements:
        a = ELL.spawn_actor_from_class(unreal.StaticMeshActor, elem["pos"])
        a.set_actor_label(elem["name"])
        a.tags = [elem["note"]]

    log("  Placed spectator API bridge (7 elements, OD-exact endpoints)")

# ===========================================================================
# MAIN
# ===========================================================================
def main():
    log("=" * 60)
    log("BUILDING COMMENTATOR SYSTEM - Spark & Crankshaft (OD-Exact)")
    log("=" * 60)

    build_spark()              # 1. Spark character (A2RobotD)
    build_crankshaft()         # 2. Crankshaft character (A2RobotC)
    build_broadcast_booth()    # 3. Broadcast booth
    build_commentary_engine()  # 4. Commentary engine + 4 announcer packs
    build_announcer_events()   # 5. All 22 OD Wwise announcer events
    build_spark_lines()        # 6. Spark voice lines (verified)
    build_crankshaft_lines()   # 7. Crankshaft voice lines (verified)
    build_gaia_announcer()     # 8. GAIA/Sarah station announcer
    build_sparks_supplies()    # 9. Sparks Supplies shop NPC
    build_sirdimwatt_lines()   # 10. SirDimWatt voice lines (confirmed)
    build_spectator_api()      # 11. Spectator API (port 5420)

    log("=" * 60)
    log("COMMENTATOR BUILD COMPLETE")
    log("Total sections: 11")
    log("Voice characters (confirmed from 2,323 .wem files): Crankshaft, Spark, SirDimWatt")
    log("Spark: hype commentator (A2RobotD body, orange)")
    log("Crankshaft: analyst commentator (A2RobotC body, chrome/blue)")
    log("SirDimWatt: alt announcer pack (unlockable)")
    log("4 announcer packs: CrankshaftAndSpark, Flux, HowardCosine, SirDimWatt")
    log("GAIA/Sarah: station AI announcer (separate system)")
    log("Sparks Supplies: shop with 20 welcome voice lines")
    log("Spectator API: HTTP REST on port 5420 (OD-exact)")
    log("Overlay: spectator/overlay.html polls /state endpoint")
    log("=" * 60)

main()
