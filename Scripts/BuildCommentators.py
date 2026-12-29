"""BuildCommentators.py - UE5 Python Editor Script
Scrap & Crankshaft Commentator System
Run via Tools > Execute Python Script in UE 5.9

Null Meridian Interactive - Comp Build
"""

import unreal

ELL = unreal.EditorLevelLibrary
V = unreal.Vector
R = unreal.Rotator

def log(msg):
    unreal.log(f"[BuildCommentators] {msg}")

# ===========================================================================
# 1. SCRAP - The Hype Commentator
# ===========================================================================
def build_scrap():
    log("--- Section 1: Scrap (Hype Commentator) ---")

    scrap_elements = [
        {"name": "Scrap_Model",          "pos": V(200, -800, 0),   "scale": V(1, 1, 1),
         "note": "Scrap character model: scrappy robot, welded plates, orange/rust accents, glowing visor, animated jaw for speech"},
        {"name": "Scrap_Microphone",     "pos": V(220, -790, 90),  "scale": V(0.3, 0.3, 0.3),
         "note": "Handheld microphone prop, orange glow tip, held in right hand"},
        {"name": "Scrap_SpeechBubble",   "pos": V(200, -800, 200), "scale": V(1.5, 0.1, 0.8),
         "note": "3D speech bubble widget above head, shows current commentary text"},
        {"name": "Scrap_AudioSource",    "pos": V(200, -800, 100), "scale": V(1, 1, 1),
         "note": "Audio component for Scrap voice lines, MetaSound source, energetic/raspy tone"},
        {"name": "Scrap_SpotLight",      "pos": V(200, -800, 300), "scale": V(1, 1, 1),
         "note": "Orange spotlight on Scrap, activates when speaking"},
        {"name": "Scrap_IdleAnim",       "pos": V(200, -800, 0),   "scale": V(1, 1, 1),
         "note": "Idle animation: bouncing on feet, looking around, excited energy"},
    ]

    for elem in scrap_elements:
        a = ELL.spawn_actor_from_class(unreal.StaticMeshActor, elem["pos"])
        a.set_actor_label(elem["name"])
        a.set_actor_scale3d(elem["scale"])
        a.tags = [elem["note"]]

    log("  Placed Scrap the Hype Commentator (6 elements)")

# ===========================================================================
# 2. CRANKSHAFT - The Analyst Commentator
# ===========================================================================
def build_crankshaft():
    log("--- Section 2: Crankshaft (Analyst Commentator) ---")

    crank_elements = [
        {"name": "Crankshaft_Model",       "pos": V(-200, -800, 0),   "scale": V(1, 1, 1),
         "note": "Crankshaft character model: sleek robot, chrome/blue finish, data visor, calm posture, analytical stance"},
        {"name": "Crankshaft_Tablet",      "pos": V(-180, -790, 80),  "scale": V(0.4, 0.3, 0.3),
         "note": "Holographic data tablet prop, held in left hand, shows stats"},
        {"name": "Crankshaft_SpeechBubble","pos": V(-200, -800, 200), "scale": V(1.5, 0.1, 0.8),
         "note": "3D speech bubble widget above head, shows current commentary text"},
        {"name": "Crankshaft_AudioSource", "pos": V(-200, -800, 100), "scale": V(1, 1, 1),
         "note": "Audio component for Crankshaft voice lines, MetaSound source, calm/measured tone"},
        {"name": "Crankshaft_SpotLight",   "pos": V(-200, -800, 300), "scale": V(1, 1, 1),
         "note": "Blue spotlight on Crankshaft, activates when speaking"},
        {"name": "Crankshaft_IdleAnim",    "pos": V(-200, -800, 0),   "scale": V(1, 1, 1),
         "note": "Idle animation: reviewing tablet, nodding, calm head tracking"},
    ]

    for elem in crank_elements:
        a = ELL.spawn_actor_from_class(unreal.StaticMeshActor, elem["pos"])
        a.set_actor_label(elem["name"])
        a.set_actor_scale3d(elem["scale"])
        a.tags = [elem["note"]]

    log("  Placed Crankshaft the Analyst Commentator (6 elements)")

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
         "note": "Stats monitor, shows live player stats, heat map"},
        {"name": "Booth_Monitor_Minimap", "pos": V(150, -900, 130), "scale": V(1.5, 0.1, 1.5),
         "note": "Minimap monitor, shows top-down arena view with player dots and ball"},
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
# 4. COMMENTARY ENGINE - Event triggers and line selection
# ===========================================================================
def build_commentary_engine():
    log("--- Section 4: Commentary Engine ---")

    engine_elements = [
        {"name": "Commentary_Manager",     "pos": V(0, -950, 0),
         "note": "BP_CommentaryManager: listens to game events, picks commentator, selects line, plays audio"},
        {"name": "Commentary_EventListener","pos": V(0, -950, 50),
         "note": "Event bindings: OnGoalScored, OnSave, OnMatchStart, OnMatchEnd, OnOvertime, OnBoostPickup, OnBigHit"},
        {"name": "Commentary_LineDatabase", "pos": V(0, -950, 100),
         "note": "DataTable of commentary lines: EventType, Commentator, Text, AudioCue, Priority, Cooldown"},
        {"name": "Commentary_QueueSystem",  "pos": V(0, -950, 150),
         "note": "Queue system: prevents overlap, priorities (goal>save>boost), 5s min gap between lines"},
        {"name": "Commentary_DualReaction", "pos": V(0, -950, 200),
         "note": "Dual reaction: on major events (goal, overtime) both commentators react in sequence"},
    ]

    for elem in engine_elements:
        a = ELL.spawn_actor_from_class(unreal.StaticMeshActor, elem["pos"])
        a.set_actor_label(elem["name"])
        a.tags = [elem["note"]]

    log("  Placed commentary engine (5 elements)")

# ===========================================================================
# 5. SCRAP VOICE LINES - All Scrap commentary triggers
# ===========================================================================
def build_scrap_lines():
    log("--- Section 5: Scrap Voice Lines ---")

    lines = ELL.spawn_actor_from_class(unreal.StaticMeshActor, V(300, -950, 0))
    lines.set_actor_label("Scrap_VoiceLines")
    lines.tags = [
        "Scrap personality: HYPE, ENERGY, LOUD, excitable, loves big plays",
        "Tone: raspy robot voice, slightly distorted, enthusiastic",
        "GOAL lines (8): explosive reactions, 'WHAT A SHOT!', 'BOOM!', etc.",
        "SAVE lines (4): 'DENIED!', 'Stone wall!', etc.",
        "OVERTIME lines (3): 'BUCKLE UP!', 'legends are MADE!', etc.",
        "MATCH START lines (3): 'LET'S GO!', 'arena is buzzing!', etc.",
        "MATCH END lines (3): 'WHAT A GAME!', 'incredible fight!', etc.",
        "BOOST lines (2): speed reactions",
        "BIG HIT lines (3): 'That hand speed!', 'CRUSHED it!', 'Feel that impact!'",
        "COMEBACK lines (2): 'They're climbing back!', 'Never count them out!'",
        "Audio: MetaSound cue per line, pitch variation +/- 5% for variety",
    ]

    log("  Placed Scrap voice line reference")

# ===========================================================================
# 6. CRANKSHAFT VOICE LINES - All Crankshaft commentary triggers
# ===========================================================================
def build_crankshaft_lines():
    log("--- Section 6: Crankshaft Voice Lines ---")

    lines = ELL.spawn_actor_from_class(unreal.StaticMeshActor, V(-300, -950, 0))
    lines.set_actor_label("Crankshaft_VoiceLines")
    lines.tags = [
        "Crankshaft personality: ANALYTICAL, CALM, MEASURED, tactical insight",
        "Tone: smooth robot voice, clear, professional caster delivery",
        "GOAL lines (8): tactical analysis, 'Textbook finish', 'Perfect trajectory', etc.",
        "SAVE lines (4): 'Great read', 'Positional awareness', etc.",
        "OVERTIME lines (3): 'composure separates good from great', etc.",
        "MATCH START lines (3): 'interesting compositions', 'MMR gap is tight', etc.",
        "MATCH END lines (3): 'stats tell the story', 'decisive victory', etc.",
        "BOOST lines (2): efficiency analysis",
        "STAT CALLOUT lines (3): 'Player X is 3 for 3 on shots', MMR mentions, win streaks",
        "ROTATION lines (2): 'Smart defensive rotation', 'Watch the spacing'",
        "Audio: MetaSound cue per line, consistent pitch, slight reverb",
    ]

    log("  Placed Crankshaft voice line reference")

# ===========================================================================
# 7. SPECTATOR API BRIDGE - Pushes data to overlay app
# ===========================================================================
def build_spectator_api():
    log("--- Section 7: Spectator API Bridge ---")

    api_elements = [
        {"name": "SpectatorAPI_Server",    "pos": V(0, -1050, 0),
         "note": "WebSocket server on port 9090, pushes live match data to spectator overlay app"},
        {"name": "SpectatorAPI_StateSync", "pos": V(0, -1050, 50),
         "note": "Sends state_update every 100ms: scores, timer, matchState, players[], ballPos"},
        {"name": "SpectatorAPI_Events",    "pos": V(0, -1050, 100),
         "note": "Sends events: goal, save, match_start, overtime, match_end, boost, player_join/leave"},
        {"name": "SpectatorAPI_Commentary","pos": V(0, -1050, 150),
         "note": "Sends commentary triggers to overlay: commentator name, line text, event type"},
    ]

    for elem in api_elements:
        a = ELL.spawn_actor_from_class(unreal.StaticMeshActor, elem["pos"])
        a.set_actor_label(elem["name"])
        a.tags = [elem["note"]]

    log("  Placed spectator API bridge (4 elements)")

# ===========================================================================
# MAIN
# ===========================================================================
def main():
    log("=" * 60)
    log("BUILDING COMMENTATOR SYSTEM - Scrap & Crankshaft")
    log("=" * 60)

    build_scrap()              # 1. Scrap character
    build_crankshaft()         # 2. Crankshaft character
    build_broadcast_booth()    # 3. Broadcast booth
    build_commentary_engine()  # 4. Commentary engine
    build_scrap_lines()        # 5. Scrap voice lines
    build_crankshaft_lines()   # 6. Crankshaft voice lines
    build_spectator_api()      # 7. Spectator API bridge

    log("=" * 60)
    log("COMMENTATOR BUILD COMPLETE")
    log("Total sections: 7")
    log("Scrap: hype/energy commentator (orange, raspy)")
    log("Crankshaft: analyst commentator (blue, measured)")
    log("Overlay: spectator/overlay.html connects via WebSocket")
    log("=" * 60)

main()
