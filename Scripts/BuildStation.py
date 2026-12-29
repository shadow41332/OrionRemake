"""BuildStation.py - UE5 Python Editor Script
Station Hub, Customization Kiosks, Social Systems, LRU Cam
Run via Tools > Execute Python Script in UE 5.9

Null Meridian Interactive - Comp Build
"""

import unreal

EAL = unreal.EditorAssetLibrary
ELL = unreal.EditorLevelLibrary
ESSS = unreal.EditorLevelLibrary.spawn_actor_from_class
V = unreal.Vector
R = unreal.Rotator

def log(msg):
    unreal.log(f"[BuildStation] {msg}")

# ===========================================================================
# 1. STATION SHELL - Main hub geometry anchors
# ===========================================================================
def build_station_shell():
    log("--- Section 1: Station Shell ---")
    station_parts = [
        {"name": "Station_Floor",        "pos": V(0, 0, -50),       "scale": V(200, 200, 1),  "note": "Main platform floor"},
        {"name": "Station_Ceiling",      "pos": V(0, 0, 1200),      "scale": V(200, 200, 1),  "note": "Domed ceiling shell"},
        {"name": "Station_WallRing",     "pos": V(0, 0, 600),       "scale": V(200, 200, 12), "note": "Circular wall boundary"},
        {"name": "Station_CenterColumn", "pos": V(0, 0, 0),         "scale": V(5, 5, 12),     "note": "Central pillar / nav beacon"},
        {"name": "Station_LandingPad",   "pos": V(0, -2000, -40),   "scale": V(30, 30, 1),    "note": "Shuttle landing zone"},
        {"name": "Station_Skybox",       "pos": V(0, 0, 0),         "scale": V(500, 500, 500), "note": "Space skybox sphere"},
    ]
    for part in station_parts:
        a = ELL.spawn_actor_from_class(unreal.StaticMeshActor, part["pos"])
        a.set_actor_label(part["name"])
        a.set_actor_scale3d(part["scale"])
        a.tags = [part["note"]]
    log(f"  Placed {len(station_parts)} station shell pieces")

# ===========================================================================
# 2. WELCOME GREETING - "WELCOME DRIFTER" hologram
# ===========================================================================
def build_welcome():
    log("--- Section 2: Welcome Greeting ---")
    welcome_elements = [
        {"name": "Welcome_HoloText",      "pos": V(0, -1800, 400), "note": "WELCOME DRIFTER hologram text, Excluded font, cyan glow"},
        {"name": "Welcome_NMLogo",         "pos": V(0, -1800, 550), "note": "Null Meridian logo above greeting"},
        {"name": "Welcome_ParticleRing",   "pos": V(0, -1800, 300), "note": "Rotating particle ring around text"},
        {"name": "Welcome_FloorLight",     "pos": V(0, -1800, -40), "note": "Floor glow pad under greeting"},
        {"name": "Welcome_PlayerNameText", "pos": V(0, -1800, 340), "note": "Dynamic text showing player's name below greeting"},
    ]
    for elem in welcome_elements:
        a = ELL.spawn_actor_from_class(unreal.StaticMeshActor, elem["pos"])
        a.set_actor_label(elem["name"])
        a.tags = [elem["note"]]
    log("  Placed welcome greeting system (5 elements)")

# ===========================================================================
# 3. CUSTOMIZATION KIOSKS - Head, Shoulder, Heartcore, Back, Arms, Color
# ===========================================================================
def build_customization_kiosks():
    log("--- Section 3: Customization Kiosks (OD-exact) ---")

    kiosk_radius = 800
    import math

    # OD uses BP_SharedCustomizationKiosk for all cosmetic categories
    # Cosmetic mesh metadata from DT_CosmeticMeshMetaData
    # Color system uses ReplayCosmeticMaterialMetadata: baseColor, maskColor1-3, maskAtlasUVOffsets, logoAtlasUVOffsets
    # From in-game footage: main customization tabs are HEAD, SHOULDER, HEARTCORE, BACK
    # Plus Color, GoalExplosion, Pattern from the shop/kiosk system
    categories = [
        {"name": "Head",         "bp": "BP_SharedCustomizationKiosk",
         "items": ["SM_COS_CrankshaftHelmetA", "SM_COS_SparkHelmetA", "COS_SM_Aristobot", "Helmet_Default"]},
        {"name": "Shoulder",     "bp": "BP_SharedCustomizationKiosk",
         "items": ["SM_COS_CrankshaftShoulderPadA", "SM_COS_SparkShoulderPadA", "Shoulder_Default"]},
        {"name": "Heartcore",    "bp": "BP_SharedCustomizationKiosk",
         "items": ["SM_COS_CrankshaftChestA", "SM_COS_SparkChestA", "Heartcore_Default"]},
        {"name": "Back",         "bp": "BP_SharedCustomizationKiosk",
         "items": ["SM_COS_CrankshaftBackpackA", "SM_COS_SparkBackpackA", "Back_Default"]},
        {"name": "Color",        "bp": "BP_SharedCustomizationKiosk",
         "items": ["baseColor", "maskColor1", "maskColor2", "maskColor3", "14Color_Spookitty", "14Fade"]},
        {"name": "GoalExplosion","bp": "BP_SharedCustomizationKiosk",
         "items": ["GE_Nova", "GE_EventHorizon", "GE_Tempest", "GE_Permafrost", "GE_Jubilee", "GE_Firewhirl",
                   "GE_Resistance", "GE_Vengeful", "GE_Mainframe", "GE_Kapow", "GE_Medusae"]},
        {"name": "Pattern",      "bp": "BP_SharedCustomizationKiosk",
         "items": ["T_Thumbnail_PatternFlux", "T_Thumbnail_PatternSparkle", "T_Thumbnail_PatternSparkleEmissive"]},
    ]

    # Place main customization kiosk and cosmetic preview renderer
    preview_renderer = ELL.spawn_actor_from_class(unreal.StaticMeshActor, V(0, 0, 0))
    preview_renderer.set_actor_label("BP_PlayerRenderer_CosmeticPreview")
    preview_renderer.tags = ["OD: BP_PlayerRenderer_CosmeticPreview. Central 3D mannequin showing current loadout. Rotates, responds to VR hand interaction"]

    for i, cat in enumerate(categories):
        angle = (2 * math.pi / len(categories)) * i
        x = kiosk_radius * math.cos(angle)
        y = kiosk_radius * math.sin(angle)

        kiosk = ELL.spawn_actor_from_class(unreal.StaticMeshActor, V(x, y, 0))
        kiosk.set_actor_label(f"{cat['bp']}_{cat['name']}")
        kiosk.set_actor_scale3d(V(2, 2, 3))
        kiosk.tags = [f"OD: {cat['bp']} for {cat['name']} category", f"Items: {','.join(cat['items'])}"]

        label = ELL.spawn_actor_from_class(unreal.StaticMeshActor, V(x, y, 320))
        label.set_actor_label(f"KioskLabel_{cat['name']}")
        label.tags = [f"Hologram label: {cat['name'].upper()}", "Orbitron font, category icon"]

        preview = ELL.spawn_actor_from_class(unreal.StaticMeshActor, V(x, y, 180))
        preview.set_actor_label(f"KioskPreview_{cat['name']}")
        preview.tags = ["3D preview: DT_CosmeticMeshMetaData lookup, shows equipped item on mannequin"]

        pad = ELL.spawn_actor_from_class(unreal.StaticMeshActor, V(x, y, -40))
        pad.set_actor_label(f"KioskPad_{cat['name']}")
        pad.set_actor_scale3d(V(4, 4, 0.5))
        pad.tags = ["Floor pad with category color glow, hex grid pattern"]

    log(f"  Placed {len(categories)} kiosks + cosmetic preview renderer ({len(categories) * 4 + 1} actors)")

# ===========================================================================
# 4. ORION ARRAY BROWSER - Terminal panel for browsing loadouts
# ===========================================================================
def build_array_browser():
    log("--- Section 4: Orion Array Browser ---")

    terminal_elements = [
        {"name": "ArrayBrowser_Terminal",   "pos": V(400, -600, 0),   "scale": V(3, 0.5, 4), "note": "Main terminal panel, gold/orange border frame"},
        {"name": "ArrayBrowser_Screen",     "pos": V(400, -595, 160), "scale": V(2.5, 0.1, 3), "note": "UMG render target screen, shows loadout grid"},
        {"name": "ArrayBrowser_Title",      "pos": V(400, -595, 360), "scale": V(1, 1, 1), "note": "ORION ARRAY BROWSER header text, Excluded font"},
        {"name": "ArrayBrowser_Keyboard",   "pos": V(400, -550, 80),  "scale": V(2, 1, 0.5), "note": "Holographic keyboard for search/filter"},
        {"name": "ArrayBrowser_FloorLight", "pos": V(400, -600, -40), "scale": V(5, 5, 0.5), "note": "Floor accent lighting under terminal"},
    ]

    for elem in terminal_elements:
        a = ELL.spawn_actor_from_class(unreal.StaticMeshActor, elem["pos"])
        a.set_actor_label(elem["name"])
        a.set_actor_scale3d(elem["scale"])
        a.tags = [elem["note"]]

    log("  Placed Array Browser terminal (5 elements)")

# ===========================================================================
# 5. LRU CAM (LIV CAM) - Wrist tablet camera system
#    From Air's build video: wrist-mounted tablet with CAMERA and SAFETY tabs.
#    CAMERA tab: SELFIE/FIRST/THIRD person modes, FOV 80, SMOOTHNESS 0.0,
#    FOLLOW NO, FOLLOW DISTANCE 2.0. HIDE button top right.
#    "HOLD A/X TO REQUEST RES-Q BOT" in red text at bottom.
# ===========================================================================
def build_lru_cam():
    log("--- Section 5: LRU Cam (Wrist Tablet) ---")

    lru_elements = [
        # Wrist tablet body (attaches to player's left wrist in VR)
        {"name": "WristTablet_Body",         "pos": V(-500, -400, 120), "scale": V(0.8, 0.5, 0.05),
         "note": "OD: BP_A2LCKTablet. Wrist-mounted tablet, appears when player looks at wrist"},
        {"name": "WristTablet_Screen",        "pos": V(-500, -400, 123), "scale": V(0.75, 0.45, 0.01),
         "note": "Tablet screen render target. UMG widget displayed on surface"},
        # Camera tab UI elements
        {"name": "WristTablet_CameraTab",     "pos": V(-500, -420, 130),
         "note": "CAMERA tab button (active tab). Switches to camera controls"},
        {"name": "WristTablet_SafetyTab",     "pos": V(-500, -380, 130),
         "note": "SAFETY tab button. Switches to safety/comfort settings"},
        {"name": "WristTablet_HideButton",    "pos": V(-500, -360, 130),
         "note": "HIDE button (top right). Dismisses tablet overlay"},
        # Camera mode buttons (SELFIE / FIRST / THIRD)
        {"name": "WristTablet_Btn_Selfie",    "pos": V(-500, -430, 115),
         "note": "SELFIE mode button. Front-facing camera view of player robot"},
        {"name": "WristTablet_Btn_First",     "pos": V(-500, -400, 115),
         "note": "FIRST person mode button. Default VR view"},
        {"name": "WristTablet_Btn_Third",     "pos": V(-500, -370, 115),
         "note": "THIRD person mode button. Chase cam behind player"},
        # Camera settings sliders
        {"name": "WristTablet_FOV",           "pos": V(-500, -420, 105),
         "note": "FIELD OF VIEW slider. Default: 80. Range ~40-110"},
        {"name": "WristTablet_Smoothness",    "pos": V(-500, -420, 95),
         "note": "SMOOTHNESS slider. Default: 0.0. Camera follow smoothing"},
        {"name": "WristTablet_Follow",        "pos": V(-500, -420, 85),
         "note": "FOLLOW toggle. Default: NO. Camera auto-follows ball"},
        {"name": "WristTablet_FollowDist",    "pos": V(-500, -420, 75),
         "note": "FOLLOW DISTANCE slider. Default: 2.0 meters"},
        # RES-Q Bot prompt
        {"name": "WristTablet_ResQPrompt",    "pos": V(-500, -400, 65),
         "note": "Red text: HOLD A/X TO REQUEST RES-Q BOT. Appears when out of bounds"},
        # Station display stand for LRU cam demo
        {"name": "LRUCam_DisplayStand",       "pos": V(-500, -400, 200), "scale": V(1.5, 1.0, 0.1),
         "note": "Display stand in station showing wrist tablet preview"},
    ]

    for elem in lru_elements:
        a = ELL.spawn_actor_from_class(unreal.StaticMeshActor, elem["pos"])
        a.set_actor_label(elem["name"])
        if "scale" in elem:
            a.set_actor_scale3d(elem["scale"])
        a.tags = [elem["note"]]

    log(f"  Placed LRU Cam / Wrist Tablet ({len(lru_elements)} elements)")

# ===========================================================================
# 6. QUEUE TERMINAL - Matchmaking kiosk
# ===========================================================================
def build_queue_terminal():
    log("--- Section 6: Queue Terminal ---")

    queue_elements = [
        {"name": "BP_DriftballMatchmaker_Kiosk", "pos": V(-400, 600, 0),  "scale": V(3, 0.5, 4),
         "note": "OD: BP_DriftballMatchmaker_Kiosk. Main matchmaking terminal for Driftball comp"},
        {"name": "Queue_Screen",          "pos": V(-400, 605, 160), "scale": V(2.5, 0.1, 3),
         "note": "UMG screen: queue status, player count, region, estimated wait time"},
        {"name": "Queue_RankedButton",    "pos": V(-350, 605, 250),
         "note": "RANKED queue button, shows current rank tier and MMR"},
        {"name": "Queue_CasualButton",    "pos": V(-350, 605, 180),
         "note": "CASUAL queue button"},
        {"name": "Queue_PrivateButton",   "pos": V(-350, 605, 110),
         "note": "PRIVATE match button, enter room code"},
        {"name": "Queue_RegionDisplay",   "pos": V(-400, 605, 350),
         "note": "Region selector: NA / EU / ASIA. Uses api.oriondrift.net /v1/fleets"},
        {"name": "Queue_PlayerCount",     "pos": V(-400, 605, 380),
         "note": "Live player count display"},
        {"name": "Queue_FloorPad",        "pos": V(-400, 600, -40), "scale": V(5, 5, 0.5),
         "note": "Floor pad, pulses when in queue, team color when match found"},
        {"name": "BP_SettingsAndSafetyKiosk", "pos": V(-500, 700, 0), "scale": V(2, 0.5, 3),
         "note": "OD: BP_SettingsAndSafetyKiosk. Settings and safety/moderation panel near queue"},
        {"name": "BP_Station_Nameplate",  "pos": V(-400, 600, 400),
         "note": "OD: BP_Station_Nameplate. Player nameplate display above kiosk"},
    ]

    for elem in queue_elements:
        a = ELL.spawn_actor_from_class(unreal.StaticMeshActor, elem["pos"])
        a.set_actor_label(elem["name"])
        if "scale" in elem:
            a.set_actor_scale3d(elem["scale"])
        a.tags = [elem["note"]]

    log(f"  Placed queue terminal ({len(queue_elements)} elements)")

# ===========================================================================
# 7. SOCIAL BOARD - Friends, party, recent players
# ===========================================================================
def build_social_board():
    log("--- Section 7: Social Board ---")

    social_elements = [
        {"name": "Social_Board",          "pos": V(600, 400, 0),   "scale": V(3, 0.5, 4), "note": "Social/friends board terminal"},
        {"name": "Social_Screen",         "pos": V(600, 405, 160), "scale": V(2.5, 0.1, 3), "note": "UMG screen: friends list, party invite, recent players"},
        {"name": "Social_FriendsList",    "pos": V(600, 405, 280), "note": "Scrollable friends list with online status"},
        {"name": "Social_PartyPanel",     "pos": V(600, 405, 180), "note": "Party panel: invite, kick, ready up, 4 slots"},
        {"name": "Social_RecentPlayers",  "pos": V(600, 405, 100), "note": "Recent players list with add friend button"},
    ]

    for elem in social_elements:
        a = ELL.spawn_actor_from_class(unreal.StaticMeshActor, elem["pos"])
        a.set_actor_label(elem["name"])
        if "scale" in elem:
            a.set_actor_scale3d(elem["scale"])
        a.tags = [elem["note"]]

    log(f"  Placed social board ({len(social_elements)} elements)")

# ===========================================================================
# 8. LEADERBOARD WALL - Ranked standings display
# ===========================================================================
def build_leaderboard():
    log("--- Section 8: Leaderboard Wall ---")

    lb_elements = [
        {"name": "Leaderboard_Wall",      "pos": V(0, 1200, 0),    "scale": V(8, 0.5, 6), "note": "Large leaderboard wall panel"},
        {"name": "Leaderboard_Screen",    "pos": V(0, 1205, 200),  "scale": V(7, 0.1, 5), "note": "UMG render target, top 100 ranked players"},
        {"name": "Leaderboard_Title",     "pos": V(0, 1205, 520),  "note": "RANKED LEADERBOARD header, Excluded font"},
        {"name": "Leaderboard_Season",    "pos": V(0, 1205, 480),  "note": "Current season name and time remaining"},
        {"name": "Leaderboard_YourRank",  "pos": V(0, 1205, 50),   "note": "Your Rank panel: rank icon, MMR, win/loss, tier"},
        {"name": "Leaderboard_TopThree",  "pos": V(0, 1205, 400),  "note": "Gold/Silver/Bronze podium models for top 3"},
        {"name": "Leaderboard_FloorGlow", "pos": V(0, 1200, -40),  "scale": V(10, 3, 0.5), "note": "Floor accent glow strip"},
    ]

    for elem in lb_elements:
        a = ELL.spawn_actor_from_class(unreal.StaticMeshActor, elem["pos"])
        a.set_actor_label(elem["name"])
        if "scale" in elem:
            a.set_actor_scale3d(elem["scale"])
        a.tags = [elem["note"]]

    log(f"  Placed leaderboard wall ({len(lb_elements)} elements)")

# ===========================================================================
# 9. SHOP / DRIFTIUM STORE - Cosmetics storefront
# ===========================================================================
def build_shop():
    log("--- Section 9: Sparks Supplies (OD Shop) ---")

    shop_elements = [
        {"name": "BP_SharedIAPKiosk",         "pos": V(-800, 0, 0),    "scale": V(4, 0.5, 5),
         "note": "SPARKS SUPPLIES main IAP kiosk (OD: BP_SharedIAPKiosk). Driftium shop storefront"},
        {"name": "SparksSupplies_Logo",       "pos": V(-800, 5, 420),
         "note": "SM_TKB_SparkySuppliesLogo: shop logo sign. T_SparksSupplies_Logo texture, MI_SHP_SparkysSuppliesLogo material"},
        {"name": "SparksSupplies_LogoAnim",   "pos": V(-800, 5, 450),
         "note": "SM_TKB_SparkySuppliesLogo_Animated2: animated logo, spins/glows. MI_CLB_SparkysSuppliesLogo_Annimated1, MI_TKB_SparkysSuppliesLogo_Annimated materials"},
        {"name": "BP_SharedIAPBundleKiosk",   "pos": V(-900, 0, 0),    "scale": V(3, 0.5, 4),
         "note": "Bundle kiosk (OD: BP_SharedIAPBundleKiosk). Shows discounted bundles"},
        {"name": "BP_SharedATMKiosk",         "pos": V(-700, 0, 0),    "scale": V(2, 0.5, 3),
         "note": "ATM kiosk for Driftium purchase (OD: BP_SharedATMKiosk). Also BP_SharedATMKiosk_Hypercubes variant"},
        {"name": "BP_TrialItemKiosk",         "pos": V(-600, 100, 0),  "scale": V(2, 0.5, 3),
         "note": "Trial item kiosk (OD: BP_TrialItemKiosk). Try before you buy, timed cosmetics"},
        {"name": "SparksSupplies_Screen",     "pos": V(-800, 5, 160),  "scale": V(3.5, 0.1, 4),
         "note": "UMG shop screen: featured items, daily rotation, Driftium prices"},
        {"name": "SparksSupplies_Welcome",    "pos": V(-800, 100, 100),
         "note": "Audio: Play_Sparks_Supplies_Welcome_01 through _20 (20 welcome voice lines). Play_Amb_SparksSupplies ambient. Stop_Spark_SparksSupplies to stop"},
        {"name": "SparksSupplies_FloorPad",   "pos": V(-800, 0, -40),  "scale": V(8, 6, 0.5),
         "note": "Shop floor with hex lights: BP_LF_TKB_Hex_HF_Cool, BP_LF_TKB_Hex_HF_Blue, BP_LF_TKB_Hex_HF_Orange. BP_LF_TKB_CeilingLight_01a"},
        {"name": "SparksSupplies_BalanceDisplay", "pos": V(-800, 5, 380),
         "note": "Driftium balance display, MI_DriftiumKioskA material, MI_CosmeticsKioskIAP for item prices"},
        {"name": "SparksSupplies_NewEyes",    "pos": V(-800, 200, 100),
         "note": "GAIA announcement: Play_GAIA_Sarah_Announcements_SparksSupplies_NewEyes_01-04 (new cosmetic eyes available)"},
        # Goal Explosion display stands (from Air's build prices + uncut test shop UI):
        # Page 1/2 of the GOAL EXPLOSIONS shop screen (from in-game footage):
        # None (default, free), Nova, Event Horizon, Tempest, Permafrost, Jubilee, Firewhirl, Resistance
        {"name": "GoalExplosion_Nova",        "pos": V(-920, -300, 0),  "scale": V(1, 0.5, 2.5),
         "note": "Goal explosion kiosk: NOVA, Driftium price, PREVIEW/BUY buttons"},
        {"name": "GoalExplosion_EventHorizon","pos": V(-920, -200, 0),  "scale": V(1, 0.5, 2.5),
         "note": "Goal explosion kiosk: EVENT HORIZON, Driftium price, PREVIEW/BUY buttons"},
        {"name": "GoalExplosion_Tempest",     "pos": V(-920, -100, 0),  "scale": V(1, 0.5, 2.5),
         "note": "Goal explosion kiosk: TEMPEST, D 1700, PREVIEW/BUY buttons, lightning bolt VFX preview"},
        {"name": "GoalExplosion_Permafrost",  "pos": V(-920, 0, 0),     "scale": V(1, 0.5, 2.5),
         "note": "Goal explosion kiosk: PERMAFROST, Driftium price, PREVIEW/BUY buttons, ice crystal VFX preview"},
        {"name": "GoalExplosion_Jubilee",     "pos": V(-920, 100, 0),   "scale": V(1, 0.5, 2.5),
         "note": "Goal explosion kiosk: JUBILEE, D 1400, PREVIEW/BUY buttons, golden fireworks VFX preview"},
        {"name": "GoalExplosion_Firewhirl",   "pos": V(-920, 200, 0),   "scale": V(1, 0.5, 2.5),
         "note": "Goal explosion kiosk: FIREWHIRL, D 2150, PREVIEW/BUY buttons, fire tornado VFX preview"},
        {"name": "GoalExplosion_Resistance",  "pos": V(-920, 300, 0),   "scale": V(1, 0.5, 2.5),
         "note": "Goal explosion kiosk: RESISTANCE, Driftium price, PREVIEW/BUY buttons"},
        {"name": "GoalExplosion_Vengeful",    "pos": V(-920, 400, 0),   "scale": V(1, 0.5, 2.5),
         "note": "Goal explosion kiosk: VENGEFUL, D 2096, PREVIEW/BUY buttons, STEP CLOSER TO BUY prompt"},
        {"name": "GoalExplosion_Mainframe",   "pos": V(-920, 500, 0),   "scale": V(1, 0.5, 2.5),
         "note": "Goal explosion kiosk: MAINFRAME, D 2200, PREVIEW/BUY buttons, digital grid VFX preview"},
        {"name": "GoalExplosion_SectionSign", "pos": V(-920, 0, 350),
         "note": "GOAL EXPLOSIONS section header sign above display stands, cyan text on dark panel"},
        {"name": "DailyRotation_Sign",        "pos": V(-920, -250, 150),
         "note": "DAILY ROTATION sign: 6 ITEMS - TODAY ONLY. Daily rotating shop items"},
        {"name": "DriftiumInfo_Board",        "pos": V(-920, 300, 150), "scale": V(1, 0.1, 2),
         "note": "EARN DRIFTIUM info board (yellow header, gold bordered panel): WIN MATCHES - Earn Driftium by winning a match with at least 6 players in the arena, DAILY ITEMS - Six items out front new ones every day, YOURS TO KEEP - What you buy is yours on every station, YOUR DRIFTIUM: [balance]. Hexagonal D icon on each row."},
    ]

    for elem in shop_elements:
        a = ELL.spawn_actor_from_class(unreal.StaticMeshActor, elem["pos"])
        a.set_actor_label(elem["name"])
        if "scale" in elem:
            a.set_actor_scale3d(elem["scale"])
        a.tags = [elem["note"]]

    log(f"  Placed Sparks Supplies shop ({len(shop_elements)} elements)")

# ===========================================================================
# 10. STATION AMBIENCE - Lighting, particles, audio zones
# ===========================================================================
def build_ambience():
    log("--- Section 10: Station Ambience ---")

    ambience_elements = [
        {"name": "Amb_SkyLight",          "pos": V(0, 0, 1000),    "note": "Main skylight, cool blue tint for space station feel"},
        {"name": "Amb_CenterSpot",        "pos": V(0, 0, 1100),    "note": "Downward spotlight on center column"},
        {"name": "Amb_RimLight_N",        "pos": V(0, 1500, 600),  "note": "Rim light north, warm accent"},
        {"name": "Amb_RimLight_S",        "pos": V(0, -1500, 600), "note": "Rim light south, cool accent"},
        {"name": "Amb_RimLight_E",        "pos": V(1500, 0, 600),  "note": "Rim light east, purple accent"},
        {"name": "Amb_RimLight_W",        "pos": V(-1500, 0, 600), "note": "Rim light west, orange accent"},
        {"name": "Amb_DustParticles",     "pos": V(0, 0, 500),     "note": "Floating dust/spark particles throughout station"},
        {"name": "Amb_HoloRings",         "pos": V(0, 0, 400),     "note": "Rotating holographic rings around center column"},
        {"name": "Amb_FloorGrid",         "pos": V(0, 0, -45),     "note": "Hex grid floor pattern emissive, subtle glow"},
        {"name": "Amb_MusicZone",         "pos": V(0, 0, 0),       "note": "Background music audio component, station ambience loop"},
        {"name": "Amb_AnnouncerZone",     "pos": V(0, 0, 500),     "note": "Announcer audio zone for queue found, match ready callouts"},
        {"name": "Amb_WindowPanels",      "pos": V(0, 0, 600),     "note": "Transparent window panels showing space exterior"},
        # NAVIGATION PROTOCOL panel (from in-game footage, key station interior element)
        {"name": "Nav_ProtocolPanel",     "pos": V(-500, 800, 200),
         "note": "NAVIGATION PROTOCOL display panel: Transit Window (bar charts), wireframe planet sphere, trajectory cone, STELLAR ALIGNMENT status, APPROACH VECTOR: CONFIRMED, JUMP POSITION: ACQUIRED, NAVIGATION MATRIX: LOCKED"},
        {"name": "Nav_TransitWindow",     "pos": V(-500, 820, 250),
         "note": "Transit Window sub-panel: bar chart visualization showing transit timing data"},
        {"name": "Nav_PlanetHolo",        "pos": V(-450, 820, 180),
         "note": "Wireframe planet hologram with cyan atmosphere ring, rotating slowly"},
        # SLIDING AND BRAKING tutorial panel (from in-game footage, station wall)
        {"name": "Tutorial_SlideBrake",   "pos": V(300, 800, 200),
         "note": "SLIDING AND BRAKING tutorial panel, orange accent stripes, movement tutorial for new players"},
    ]

    for elem in ambience_elements:
        a = ELL.spawn_actor_from_class(unreal.StaticMeshActor, elem["pos"])
        a.set_actor_label(elem["name"])
        a.tags = [elem["note"]]

    log(f"  Placed station ambience ({len(ambience_elements)} elements)")

# ===========================================================================
# 11. NPC / BOT CHARACTERS - Practice dummy, tutorial guide
# ===========================================================================
def build_npcs():
    log("--- Section 11: NPCs ---")

    npc_elements = [
        {"name": "NPC_PracticeDummy",     "pos": V(300, 300, 0),   "note": "Practice dummy for testing hit mechanic, takes hits and shows damage numbers"},
        {"name": "NPC_TutorialBot",       "pos": V(-300, -300, 0), "note": "Tutorial bot NPC, guides new players, speech bubble UI"},
        {"name": "NPC_Spark",             "pos": V(200, -800, 0),  "note": "Spark (A2RobotD body): hype commentator, orange/rust, SM_COS_SparkHelmetA. Standing near booth"},
        {"name": "NPC_Crankshaft",        "pos": V(-200, -800, 0), "note": "Crankshaft (A2RobotC body): analyst commentator, chrome/blue, SM_COS_CrankshaftHelmetA, SM_COS_CrankshaftMicA"},
        {"name": "NPC_BroadcastBooth",    "pos": V(0, -900, 0),    "scale": V(4, 3, 3), "note": "Commentator broadcast booth with desk and monitors"},
        {"name": "NPC_SparksSupplies",    "pos": V(-800, 100, 0),  "note": "Sparks Supplies shop NPC. Play_Sparks_Supplies_Welcome_01-20 (20 voice lines) on player approach"},
    ]

    for elem in npc_elements:
        a = ELL.spawn_actor_from_class(unreal.StaticMeshActor, elem["pos"])
        a.set_actor_label(elem["name"])
        if "scale" in elem:
            a.set_actor_scale3d(elem["scale"])
        a.tags = [elem["note"]]

    log(f"  Placed NPCs ({len(npc_elements)} elements)")

# ===========================================================================
# 12. PORTAL DOORS - Transitions to arena, training, shuttle
# ===========================================================================
def build_portals():
    log("--- Section 12: Portal Doors ---")

    import math
    portal_radius = 1800
    portals = [
        {"name": "Portal_DriftballWest", "angle": 0,
         "note": "4V4 DRIFTBALL WEST 1 entrance (OD: Driftplex West 1). Gold/yellow bordered banner with cyan chevrons, two entry doors (magenta + cyan team colors), yellow runway guide lines on floor. BP_ArenaEntrance archway. Arena complex visible through opening with magenta glow."},
        {"name": "Portal_DriftballEast", "angle": 180,
         "note": "4V4 DRIFTBALL EAST 1 entrance (OD: Driftplex East 1). Mirror of West entrance. Same gold/yellow banner, team-colored doors, yellow runway lines"},
        {"name": "Portal_Training",  "angle": 90,  "note": "Portal to Training Room, solo practice area"},
        {"name": "Portal_Workshop",  "angle": 270, "note": "Portal to Workshop, test cosmetics and loadouts in private space"},
    ]

    for portal in portals:
        angle_rad = math.radians(portal["angle"])
        x = portal_radius * math.cos(angle_rad)
        y = portal_radius * math.sin(angle_rad)

        frame = ELL.spawn_actor_from_class(unreal.StaticMeshActor, V(x, y, 0))
        frame.set_actor_label(portal["name"] + "_Frame")
        frame.set_actor_scale3d(V(3, 1, 4))
        frame.tags = [portal["note"], "Archway frame with energy portal effect"]

        vfx = ELL.spawn_actor_from_class(unreal.StaticMeshActor, V(x, y, 200))
        vfx.set_actor_label(portal["name"] + "_VFX")
        vfx.tags = ["Swirling energy portal VFX, team color when match found"]

        label_actor = ELL.spawn_actor_from_class(unreal.StaticMeshActor, V(x, y, 420))
        label_actor.set_actor_label(portal["name"] + "_Label")
        label_actor.tags = [f"Portal label: {portal['name'].replace('Portal_', '').upper()}"]

    log(f"  Placed {len(portals)} portal doors ({len(portals) * 3} actors)")

# ===========================================================================
# 13. DASHBOARD ACCESS POINT - In-station dashboard terminal
# ===========================================================================
def build_dashboard_terminal():
    log("--- Section 13: Dashboard Terminal ---")

    dash_elements = [
        {"name": "BP_A2LCKTablet",        "pos": V(700, -400, 0),   "scale": V(2, 0.5, 3),
         "note": "OD: BP_A2LCKTablet (LCKTabletOD plugin). Staff dashboard tablet. LCKDisplayMat/LCKDisplayMat_Inst materials, LCK_Tablet_UIElements_Button_TopSelector, LCK_Tablet_UIElements_Monitor"},
        {"name": "Dashboard_Screen",      "pos": V(700, -395, 120), "scale": V(1.8, 0.1, 2.5),
         "note": "Dashboard render target. OD uses A2StationDashboardClient subsystem with Admin/EventHost/Debug/Moderation permission levels"},
        {"name": "Dashboard_AuthPanel",   "pos": V(700, -395, 300),
         "note": "Auth panel: LckButtonMat/LckButtonMat_Inst for button materials. Admin password required"},
        {"name": "Dashboard_StaffBadge",  "pos": V(700, -395, 340),
         "note": "STAFF ONLY hologram badge, red accent. Only visible to users with roleColor set"},
        {"name": "BP_ArenaSettingsKiosk",  "pos": V(800, -400, 0),   "scale": V(2, 0.5, 3),
         "note": "OD: BP_ArenaSettingsKiosk. Arena configuration panel for admins. BP_DriftballControlPanel for in-match settings"},
        {"name": "BP_ArenaModerationPanel","pos": V(600, -400, 0),   "scale": V(2, 0.5, 3),
         "note": "OD: BP_ArenaModerationPanel. Moderation tools: kick, ban, mute, timeout. LE_BP_ArenaModerationPanel level editor variant"},
    ]

    for elem in dash_elements:
        a = ELL.spawn_actor_from_class(unreal.StaticMeshActor, elem["pos"])
        a.set_actor_label(elem["name"])
        if "scale" in elem:
            a.set_actor_scale3d(elem["scale"])
        a.tags = [elem["note"]]

    log(f"  Placed dashboard terminal ({len(dash_elements)} elements)")

# ===========================================================================
# MAIN - Run all sections
# ===========================================================================
def main():
    log("=" * 60)
    log("BUILDING STATION HUB - Null Meridian Comp Build")
    log("=" * 60)

    build_station_shell()       # 1. Station geometry
    build_welcome()             # 2. Welcome greeting
    build_customization_kiosks()# 3. Customization kiosks
    build_array_browser()       # 4. Orion Array Browser
    build_lru_cam()             # 5. LRU Cam
    build_queue_terminal()      # 6. Queue/matchmaking
    build_social_board()        # 7. Social/friends
    build_leaderboard()         # 8. Leaderboard wall
    build_shop()                # 9. Driftium shop
    build_ambience()            # 10. Station ambience
    build_npcs()                # 11. NPCs (Spark, Crankshaft, practice dummy)
    build_portals()             # 12. Portal doors
    build_dashboard_terminal()  # 13. Dashboard terminal

    log("=" * 60)
    log("STATION BUILD COMPLETE")
    log("Total sections: 13")
    log("Next: Wire Blueprints for VR interaction, UMG render targets,")
    log("      Meta Platform SDK init, and MetaSound audio triggers")
    log("=" * 60)

main()
