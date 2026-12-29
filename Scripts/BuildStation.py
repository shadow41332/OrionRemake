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
    log("--- Section 3: Customization Kiosks ---")

    kiosk_radius = 800
    import math

    categories = [
        {"name": "Head",         "items": ["Helmet_Default", "Helmet_Viper", "Helmet_Nova", "Helmet_Crux", "Helmet_Dusk"]},
        {"name": "Shoulder",     "items": ["Shoulder_Default", "Shoulder_Plated", "Shoulder_Spike", "Shoulder_Drift"]},
        {"name": "Heartcore",    "items": ["Heartcore_Default", "Heartcore_Prism", "Heartcore_Blaze", "Heartcore_Void"]},
        {"name": "Back",         "items": ["Back_Default", "Back_Jetpack", "Back_Cape", "Back_Thrusters"]},
        {"name": "Arms",         "items": ["Arms_Default", "Arms_Gauntlet", "Arms_Sleek", "Arms_Heavy"]},
        {"name": "Color",        "items": ["Palette_Primary", "Palette_Secondary", "Palette_Accent", "Palette_Mask1", "Palette_Mask2", "Palette_Mask3"]},
        {"name": "GoalExplosion","items": ["GE_Kapow", "GE_Mainframe", "GE_Medusae", "GE_Crystal", "GE_Void"]},
    ]

    for i, cat in enumerate(categories):
        angle = (2 * math.pi / len(categories)) * i
        x = kiosk_radius * math.cos(angle)
        y = kiosk_radius * math.sin(angle)

        kiosk = ELL.spawn_actor_from_class(unreal.StaticMeshActor, V(x, y, 0))
        kiosk.set_actor_label(f"Kiosk_{cat['name']}")
        kiosk.set_actor_scale3d(V(2, 2, 3))
        kiosk.tags = [f"Customization kiosk: {cat['name']}", f"Items: {','.join(cat['items'])}"]

        label = ELL.spawn_actor_from_class(unreal.StaticMeshActor, V(x, y, 320))
        label.set_actor_label(f"KioskLabel_{cat['name']}")
        label.tags = [f"Hologram label: {cat['name'].upper()}", "Excluded font, category icon"]

        preview = ELL.spawn_actor_from_class(unreal.StaticMeshActor, V(x, y, 180))
        preview.set_actor_label(f"KioskPreview_{cat['name']}")
        preview.tags = ["3D preview mannequin showing equipped item", "Rotates slowly, VR hand interact to browse"]

        pad = ELL.spawn_actor_from_class(unreal.StaticMeshActor, V(x, y, -40))
        pad.set_actor_label(f"KioskPad_{cat['name']}")
        pad.set_actor_scale3d(V(4, 4, 0.5))
        pad.tags = ["Floor pad with category color glow"]

    log(f"  Placed {len(categories)} kiosks with labels, previews, and pads ({len(categories) * 4} actors)")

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
# 5. LRU CAM - In-game recording device
# ===========================================================================
def build_lru_cam():
    log("--- Section 5: LRU Cam ---")

    lru_elements = [
        {"name": "LRUCam_Pickup",       "pos": V(-500, -400, 100), "note": "LRU Cam pickup point, grab to equip handheld camera"},
        {"name": "LRUCam_Display",       "pos": V(-500, -400, 200), "note": "Display stand showing LRU Cam model"},
        {"name": "LRUCam_InfoPanel",     "pos": V(-500, -350, 200), "note": "Info panel: FOV slider (default 80), follow distance (2.0)"},
        {"name": "LRUCam_SDButton",      "pos": V(-500, -350, 170), "note": "SD button for standard definition toggle"},
        {"name": "LRUCam_RecordButton",  "pos": V(-500, -350, 140), "note": "RECORD button, red when active"},
    ]

    for elem in lru_elements:
        a = ELL.spawn_actor_from_class(unreal.StaticMeshActor, elem["pos"])
        a.set_actor_label(elem["name"])
        a.tags = [elem["note"]]

    log("  Placed LRU Cam station (5 elements)")

# ===========================================================================
# 6. QUEUE TERMINAL - Matchmaking kiosk
# ===========================================================================
def build_queue_terminal():
    log("--- Section 6: Queue Terminal ---")

    queue_elements = [
        {"name": "Queue_Terminal",        "pos": V(-400, 600, 0),   "scale": V(3, 0.5, 4), "note": "Matchmaking terminal, NM branded"},
        {"name": "Queue_Screen",          "pos": V(-400, 605, 160), "scale": V(2.5, 0.1, 3), "note": "UMG screen: queue status, player count, region"},
        {"name": "Queue_RankedButton",    "pos": V(-350, 605, 250), "note": "RANKED queue button, shows current rank tier"},
        {"name": "Queue_CasualButton",    "pos": V(-350, 605, 180), "note": "CASUAL queue button"},
        {"name": "Queue_PrivateButton",   "pos": V(-350, 605, 110), "note": "PRIVATE match button, enter room code"},
        {"name": "Queue_RegionDisplay",   "pos": V(-400, 605, 350), "note": "Region selector: NA / EU / ASIA"},
        {"name": "Queue_PlayerCount",     "pos": V(-400, 605, 380), "note": "Live player count display"},
        {"name": "Queue_FloorPad",        "pos": V(-400, 600, -40), "scale": V(5, 5, 0.5), "note": "Floor pad, pulses when in queue"},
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
    log("--- Section 9: Driftium Shop ---")

    shop_elements = [
        {"name": "Shop_Storefront",       "pos": V(-800, 0, 0),    "scale": V(4, 0.5, 5), "note": "Driftium shop storefront panel"},
        {"name": "Shop_Screen",           "pos": V(-800, 5, 160),  "scale": V(3.5, 0.1, 4), "note": "UMG shop screen: featured items, daily rotation"},
        {"name": "Shop_Title",            "pos": V(-800, 5, 420),  "note": "DRIFTIUM SHOP header, currency icon"},
        {"name": "Shop_FeaturedSlot1",    "pos": V(-900, 5, 280),  "note": "Featured item slot 1, 3D preview"},
        {"name": "Shop_FeaturedSlot2",    "pos": V(-700, 5, 280),  "note": "Featured item slot 2, 3D preview"},
        {"name": "Shop_DailyRotation",    "pos": V(-800, 5, 100),  "note": "Daily rotation row: 4 items cycling every 24h"},
        {"name": "Shop_BalanceDisplay",   "pos": V(-800, 5, 450),  "note": "Your Driftium balance display"},
        {"name": "Shop_FloorPad",         "pos": V(-800, 0, -40),  "scale": V(6, 4, 0.5), "note": "Shop floor pad with Driftium accent color"},
    ]

    for elem in shop_elements:
        a = ELL.spawn_actor_from_class(unreal.StaticMeshActor, elem["pos"])
        a.set_actor_label(elem["name"])
        if "scale" in elem:
            a.set_actor_scale3d(elem["scale"])
        a.tags = [elem["note"]]

    log(f"  Placed Driftium shop ({len(shop_elements)} elements)")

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
        {"name": "NPC_Scrap",             "pos": V(200, -800, 0),  "note": "Scrap commentator character model, standing pose near broadcast booth"},
        {"name": "NPC_Crankshaft",        "pos": V(-200, -800, 0), "note": "Crankshaft commentator character model, standing pose near broadcast booth"},
        {"name": "NPC_BroadcastBooth",    "pos": V(0, -900, 0),    "scale": V(4, 3, 3), "note": "Commentator broadcast booth structure with desk and monitors"},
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
        {"name": "Portal_Arena",     "angle": 0,   "note": "Portal to Driftball Arena, activates when match found"},
        {"name": "Portal_Training",  "angle": 90,  "note": "Portal to Training Room, solo practice area"},
        {"name": "Portal_Shuttle",   "angle": 180, "note": "Portal to Shuttle Bay, travel between station districts"},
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
        {"name": "Dashboard_Terminal",    "pos": V(700, -400, 0),   "scale": V(2, 0.5, 3), "note": "Staff-only dashboard access terminal, requires admin auth"},
        {"name": "Dashboard_Screen",      "pos": V(700, -395, 120), "scale": V(1.8, 0.1, 2.5), "note": "Dashboard render target, shows dashboard.html via CEF/UMG"},
        {"name": "Dashboard_AuthPanel",   "pos": V(700, -395, 300), "note": "Auth panel: enter admin password to unlock"},
        {"name": "Dashboard_StaffBadge",  "pos": V(700, -395, 340), "note": "STAFF ONLY hologram badge, red accent"},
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
    build_npcs()                # 11. NPCs (Scrap, Crankshaft, practice dummy)
    build_portals()             # 12. Portal doors
    build_dashboard_terminal()  # 13. Dashboard terminal

    log("=" * 60)
    log("STATION BUILD COMPLETE")
    log("Total sections: 13")
    log("Next: Wire Blueprints for VR interaction, UMG render targets,")
    log("      Meta Platform SDK init, and MetaSound audio triggers")
    log("=" * 60)

main()
