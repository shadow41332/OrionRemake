# ORION DRIFT REMAKE - COMPLETE TECHNICAL REFERENCE
## For the Claude session building the UE5 remake
## Updated: December 29, 2026

---

## IDENTITY

- **Game Name**: Comp Build (working title) / Null Meridian
- **Creator**: Jolly (previously @g.u.tt / "GUT" / "Ngl/Gut")
- **Organization**: Null Meridian / Null Meridian Interactive
- **Discord**: https://discord.gg/F9hGKcV5e
- **Theme**: Orange (#FF6600) primary, dark navy background (#0D0D1A)
- **Meta App ID**: 1532012226671580 (organization "Null Meridian", account "Jolly")
- **UE Package**: com.nullmeridian.compbuild
- **Target Platform**: Meta Quest (OpenXR)
- **Engine**: Unreal Engine 5.9

---

## CRITICAL RULES

1. **EXACT COPY**: Jolly has rights from Another Axiom (AA) since it's an abandoned build. Make everything an exact copy of the original Orion Drift. Use the actual asset names, physics values, and layouts from the extracted game data below.
2. **NO FABRICATION**: Do not fabricate performance measurements, screenshots, test results, or working APKs. Features must have status: PASS, FAIL, NOT TESTED, or NOT IMPLEMENTED.
3. **HIT THE BALL**: Players HIT the ball (punch/slap). There is NO grab and throw in Driftball. Grab and throw is only for Z-Drift mode.
4. **Timer counts DOWN**: Starting at 5:00 minutes. Best of 5 rounds. Overtime on tie.
5. **No minimap for players**: Minimap is spectator-only.
6. **Sparks Supplies**: The shop is called "Sparks Supplies" (not "Sparky's" or "Spark's Shop").
7. **Commentators**: Spark (hype/play-by-play), Crankshaft (analyst), SirDimWatt (additional). The commentator who says "go time" is Spark (not Scrap). "Oh my circuits" and "Live from the Cosmos" are Crankshaft lines.

---

## EXACT PHYSICS VALUES (extracted from A2-Windows.pak)

```
defaultPlayerGravity: 550 (range: -1000 to 1000)
enableBoostEconomy: true
enableThrusters: true

THRUSTER CONFIG (Standard):
  smallThrusterBeginStrength: 275 (range: 0 to 1000)
  smallThrusterEndStrength: 75-1000 (varies by config)
  maxThrusterSpeed: 400-500 (range: 0 to 1000)

THRUSTER CONFIG (While Holding Ball):
  thrusterBeginStrengthWhileHolding: 400
  brakeStrengthWhileHolding: 400

BRAKE CONFIG:
  brakeStrength: 700-2000 (varies by mode)
  clampSpeedOnGrabbed: 1800-2000 (range: 0 to 4000)
  shouldClampSpeedOnGrabbed: false

PUSH-OFF SPEEDS (Climbing/Wall Push):
  pushOffSpeedValue1: 150
  pushOffSpeedValue2: 80
  pushOffSpeedValue3: 50
  pushOffSpeedValue4: 0

BALL SETTINGS:
  speedLimitWhileHolding: 450 (comp mode)
  enableThrustersCausesDeAccel: true
  smallAngleStart: 60
  maxStrength: 50

ZERO-G MODE:
  defaultPlayerGravity: 0
  enableBoostEconomy: false
```

---

## DRIFTIUM ECONOMY

- **50 DFT per win** (requires 6+ players in match, changed from 4+)
- **Average cosmetic price**: ~500 DFT
- **Price tiers**: Common (free/100), Rare (300), Epic (600), Legendary (900)
- **1,179 original OD cosmetic IDs** extracted (full JSON in repo at server/cosmetics_data.json)
- **22 custom Null Meridian badges** added on top

### Cosmetic Categories (from extracted data):
- Chassis (robot bodies): ChassisDefault, RobotD, RobotE, etc.
- Wearable: TopHat, Sunglasses, BaseballBat, Sportsfan, etc.
- Hat: HatDrift, HatEnergizer, etc.
- Face: Breather, HelmetGlasses, Mask, Mic, Monocle, Visage, Visor
- Glasses: Flared, etc.
- Color: Body color options
- Goal Explosions: Nova, Event Horizon, Tempest, Permafrost, Jubilee, Firewhirl, Resistance, Vengeful, Mainframe
- Arms, Shoulder, Heartcore, Back customization slots

---

## RANKED SYSTEM

**Tiers** (each with 3 sub-tiers):
1. Scrap (lowest)
2. Bronze
3. Silver
4. Gold
5. Crystal
6. Stellar (highest)

**MMR System**: Standard ELO-style matchmaking rating

---

## ARENA STRUCTURE (from Makotoo map + extracted assets)

### OG Arena Zones:
- **Trophy** - Center of arena
- **Mound** - Elevated area
- **Nests** - Side areas
- **Pits** - Lower sections
- **Fins** - Side features
- **Ramps** - Inclined surfaces
- **Mounts** - Elevated platforms
- **Claws** - Structural features
- **Bridges** - Connecting pathways
- **Islands** - Floating/isolated platforms
- **Sidewalks** - Side pathways
- **Anvil** - Overhead structure (part of arena, not a separate ship)

### Arena Names:
- Ares_Arenas_4v4_01.umap (Primary 4v4)
- Ares_Arenas_4v4_02.umap (Secondary 4v4)
- Driftplex naming: "4V4 DRIFTBALL WEST 1" etc.

### Arena Blueprint Assets (from UTOC):
```
BP_ArenaWall
BP_HalfArenaWall
BP_Goal
BP_GoalHome
BP_BoostPad_Omnidirectional
BP_BoostPad_Omnidirectional_0G
BP_DiscEntity (the driftball)
BP_DiscSyncHelper
BP_BallSpawner
BP_ScoreboardA
BP_ArenaSettingsKiosk
BP_ArenaModerationPanel
BP_Station_Browser_Kiosk
BP_A2TeamColorZoneActor
```

### Static Mesh Assets (actual OD asset names from extraction):
```
SM_ArenaFull_4m_01a
SM_Hex_1m
SM_Hex_2m
SM_Hex_4m
SM_Hex_8m
SM_GoalFrame_A
SM_GoalNet_A
SM_BoostPad_Base
SM_BoostPad_Ring
SM_Scoreboard_Frame
SM_Station_Floor
SM_Station_Wall_A
SM_Station_Ceiling
```

### NEW ARENAS Section:
- Existing OG arenas with the Anvil overhead structure
- Commentator booth with Crankshaft and Spark drifters with mics
- This is a SEPARATE section called "NEW ARENAS" alongside the OG comp arenas

### STORMS FARM (Secret Area):
- Located far outside the main comp build arena
- Brown/rocky terrain
- Red barriers/boundaries
- Robot NPC
- Secret area players can discover

---

## STATION LAYOUT (13 Sections)

1. **Sparks Supplies** - The cosmetics shop
   - 7 customization kiosks: Head, Shoulder, Heartcore, Back, Arms, Color, Goal Explosions
2. **Orion Array Browser** - Game browser/server list
3. **LRU Cam** - Camera/recording feature
4. **Queue Terminal** - Matchmaking queue
5. **Social Board** - Friends/social features
6. **Leaderboard Wall** - Rankings display
7. **NPCs** - Spark + Crankshaft (interactive, with voice lines)
8. **Portal Doors** - Arena entry points
9. **Dashboard Terminal** - Admin/stats terminal
10. **Navigation Protocol** - Map/navigation panel
11. **Training Area** - Practice zone
12. **Replay Theater** - Watch replays
13. **Credits Wall** - Game credits

---

## SPECTATOR SYSTEM (from actual SpectatorClient source code)

### Architecture (Unity C# source, 1,242 lines total):
The actual OD spectator client uses **Photon PUN 2** networking. Full source code is in the OrionRemake repo at `spectator/SpectatorClient/`.

### Key Components:
- **SpectatorClient.cs** - Main entry point. Auto-creates camera, wires all subsystems via RequireComponent
- **SpectatorNetwork.cs** - Joins Photon rooms as silent observer. Tags self with custom property `spectator = true`. Auto-reconnects. Supports PlayFab auth flow.
- **SpectatorCameraController.cs** - Free-fly camera: WASD move, QE up/down, Shift boost (3x), Ctrl slow (0.25x), mouse wheel speed, right-click look
- **AstronautCameraBot.cs** - Builds astronaut camera robot from Unity primitives at runtime (helmet, gold visor, camera lens, backpack, thrusters, blinking antenna). No models needed. V key toggles first/third person.
- **SpectatorHud.cs** - REC indicator (blinking red), room name, player count, ping, FPS, quality level, speed. Room code panel on F2.
- **SpectatorPerformance.cs** - 60 FPS cap (10 FPS background), adaptive quality (4 tiers: resolution scale, LOD bias, shadow distance, pixel lights), physics disabled
- **SpectatorInput.cs** - Dual support for old Input Manager and new Input System

### Spectator Network Details:
- Joins as normal Photon client (occupies one player slot)
- Sends no gameplay data
- SendRate = 4 (minimal, since spectator sends nothing)
- GameVersion must match the game's PhotonNetwork.GameVersion
- Room codes entered via F2 panel or preset in component
- Auto-reconnect with configurable retry delay (default 3s)
- PlayFab integration optional (SPECTATOR_PLAYFAB define)

### For the UE5 Remake:
Convert this Photon PUN 2 architecture to UE5 networking. The spectator should:
- Connect to dedicated server as observer (not a player)
- Free-fly camera with same controls
- HUD showing: REC indicator, room, players, ping, FPS
- Camera robot visual (astronaut bot with thrusters)
- 7 preset camera positions around arena
- Broadcast overlay system (separate HTML app on port 5420)

### Spectator REST API (OD's actual endpoints on port 5420):
```
GET /state    - Current game state (scores, time, players)
GET /cameras  - Available camera positions
GET /replays  - Replay data
```

---

## COMMENTATOR / ANNOUNCER SYSTEM

### Voice Characters:
1. **Spark** - Hype/play-by-play commentator
   - Lines: "Go time!", goal celebrations, match flow
2. **Crankshaft** - Analyst commentator
   - Lines: "Live from the Cosmos!", "Oh my circuits!", tactical analysis
3. **SirDimWatt** - Additional commentator voice

### Announcer Packs (4 total):
Different voice packs selectable in settings

### Station AI:
- **GAIA/Sarah** - Station AI voice for announcements, navigation

### Audio System:
- Wwise audio engine
- 2,323 .wem audio files extracted from OD game data
- Audio events use Wwise event system (Play_Ball_Collision_Wall, Play_BoostPad_Deploy, etc.)

### Key Wwise Sound Banks:
```
Play_Ball_Collision_Wall.bnk
Play_BoostPad_Deploy.bnk
Play_BoostPad_Jump.bnk
Play_BoostPad_OnPull.bnk
Play_BoostPad_OnRelease.bnk
Play_Player_BigBooster.bnk
Play_Player_Slide_Brake.bnk
Play_Tackleball_CenterRing_Ball_Launch.bnk
Play_Training_Ball_Spawn.bnk
Play_Training_Ball_Through_Ring.bnk
```

---

## NETWORKING ARCHITECTURE

### Original OD Stack:
- **UE5 Dedicated Servers** for game instances
- **Mothership** (api.oriondrift.net) for auth, matchmaking, economy
- **OVR Platform SDK** for Meta entitlement/auth
- **Photon PUN 2** for spectator client networking (separate from game servers)
- **Wwise** for audio

### For the Remake:
- UE5 dedicated server model
- Python backend server (server.py, 2000+ lines, already built)
  - Auth system, ranked MMR, Driftium economy
  - Admin dashboard with player management
  - Cosmetics shop (1,201 items)
  - Moderation (timed bans/kicks/mutes)
  - Dev panel, spectator bot, God Mic
  - Multi-region support (NA/EU)
- Use Air's servers later (Air gave permission) or run own

### Server Features (already built in server.py):
- `/api/auth` - Authentication
- `/api/ranked` - Ranked matchmaking and MMR
- `/api/cosmetics` - Shop and inventory
- `/api/admin` - Admin panel (behind "BackDoorAdmin" password)
- `/api/moderation` - Ban/kick/mute with duration pickers
- `/api/spectator` - Spectator bot control
- `/api/godmic` - Global voice for staff
- Dev commands for spawning balls, flying, giving items

---

## STAFF / ROLE SYSTEM

### Roles:
1. **Developers** - Full access: fly, spawn balls, give cosmetics/driftium/goal explosions, custom goal explosions, all cosmetics free, can see all admin panels
2. **Moderators** - Can mute/kick/ban players, give goal explosions
3. **Staff** - General staff tag, can see staff-only panels
4. **Drifters** - Regular players (cannot see staff panels)

### Staff Features:
- Name colors: Staff only (players get plain white)
- God Mic: Global voice broadcast (staff only)
- Dashboard shows who's logged in (staff only)
- Custom goal explosions for developers (super cool looking ones)
- Dev panel shows staff login list

---

## GOAL EXPLOSIONS

### Standard (purchasable):
Nova, Event Horizon, Tempest, Permafrost, Jubilee, Firewhirl, Resistance, Vengeful, Mainframe

### Developer-exclusive:
Custom goal explosions that look extra cool (developer only, not purchasable)

---

## GAME MODES

### Primary (Comp Build):
- **Driftball** - Main competitive mode. HIT the ball into goals. 2v2 and 4v4. Best of 5 rounds, 5:00 timer, overtime on tie.

### Additional (from OD):
- Z-Drift (zero-gravity, grab and throw allowed)
- Tackleball
- Disc Golf
- Scraprun
- Basketball
- Capture The Flag
- Capture The Beacon

### Ball Types (from extraction):
Basketball, BeachBall, Golfball, Heartball, HolidayMug, PingPong, Rock, RubberDuck, Small, SuperBouncy, Tackleball, TowbotBall, Turkey, D20

---

## UI / DASHBOARD

### Admin Dashboard:
- **Player View**: Stats, shop, leaderboard
- **Admin View**: Behind "BackDoorAdmin" password
  - MUTE/KICK/BAN/DFT/TAG/ROLE/ALL buttons
  - Duration pickers for bans
  - Player search, online player list
  - Staff login tracking

### In-Game HUD:
- Scoreboard (team scores, round indicator)
- Timer (counting DOWN from 5:00)
- Player names (white for regular, colored for staff)
- Boost meter
- NO minimap (spectator only)

---

## BOOT / LOADING SEQUENCE

Based on OD's actual flow:
1. Null Meridian logo
2. Loading screen with progress
3. Station spawn (not shuttle, load directly into station)
4. Queue terminal to find matches

---

## GITHUB REPO STRUCTURE

All reference data is in `github.com/shadow41332/OrionRemake`:
```
Scripts/           - UE5 Python editor scripts (arena, physics, gameplay, etc.)
server/            - Python backend (server.py, dashboard.html, cosmetics_data.json)
spectator/         - Spectator overlay + SpectatorClient C# source
Docs/              - Physics reference, all assets list, cosmetics data, DevTalk intel
Blender/           - Arena generator for Blender
Audio/             - Extracted commentator voice clips
Replays/           - 77 OD replay files
Config/            - UE5 project config (DefaultEngine.ini with Meta App ID)
Assets/            - UE5 project structure
```

### Key Files to Read:
- `Docs/OD_PhysicsReference.txt` - All physics values
- `Docs/OD_AllAssets.txt` - 10,399 asset names from UTOC extraction
- `Docs/OD_FULL_REFERENCE.md` - Complete game reference
- `Docs/OD_DevTalk_Intel.md` - DevTalk intel from Discord
- `server/cosmetics_data.json` - 1,179 cosmetic items with prices
- `spectator/SpectatorClient/` - Full spectator C# source (1,242 lines)
- `Scripts/BuildArena.py` - Arena construction with actual OD asset names
- `Scripts/BuildPhysics.py` - Physics setup with extracted values
- `Scripts/BuildStation.py` - Station layout (13 sections)
- `Scripts/BuildCommentators.py` - Announcer system

---

## WHAT MAKES THIS BETTER THAN AIR'S BUILD

Air's comp build exists but Jolly wants ours to be BETTER:
1. OG nebula skybox (the light one from before it disappeared, from Jolly's uncut test)
2. Better dashboard with more controls
3. Custom Sparks Supplies shop (not generic)
4. Commentator booth in new arenas (Crankshaft + Spark drifters with mics)
5. Storms Farm secret area
6. Full spectator system with broadcast overlay
7. 1,201 cosmetics (more than Air's)
8. God Mic for staff
9. Better admin panel with more granular moderation
10. Developer-exclusive custom goal explosions

---

## QUICK REFERENCE NUMBERS

- **14,088** game assets cataloged from UTOC
- **10,399** asset names extracted
- **2,323** Wwise audio files extracted
- **1,179** OD cosmetic IDs (+ 22 NM custom)
- **77** replay files
- **8** commentator WAV clips split from recording
- **1,242** lines of SpectatorClient C# source
- **2,000+** lines of Python backend server
- **13** station sections
- **7** spectator camera positions
- **6** ranked tiers (Scrap through Stellar)
- **4** announcer packs
- **9** goal explosion types
