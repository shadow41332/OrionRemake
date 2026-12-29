# ORION DRIFT REMAKE - COMPLETE TECHNICAL REFERENCE
## For the Claude session building the UE5 remake
## Updated: December 29, 2026 (v2 with corrections)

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
3. **HIT THE BALL**: Players HIT the ball (punch/slap). There is NO grab and throw in Driftball. Period. No Z-Drift mode exists in this build.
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

BRAKE CONFIG:
  brakeStrength: 700-2000 (varies by mode)

WALL PUSH-OFF SPEEDS (Climbing/Wall Push):
  pushOffSpeedValue1: 150
  pushOffSpeedValue2: 80
  pushOffSpeedValue3: 50
  pushOffSpeedValue4: 0

BALL SETTINGS:
  enableThrustersCausesDeAccel: true
  smallAngleStart: 60
  maxStrength: 50
```

---

## DRIFTIUM ECONOMY

- **50 DFT per win** (requires 4+ players in match)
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
SM_Hex_1m / SM_Hex_2m / SM_Hex_4m / SM_Hex_8m
SM_GoalFrame_A
SM_GoalNet_A
SM_BoostPad_Base
SM_BoostPad_Ring
SM_Scoreboard_Frame
SM_Station_Floor / SM_Station_Wall_A / SM_Station_Ceiling
```

### OD Creator Kit Assets (actual FBX/mesh names):
```
Player mesh:    SK_A2RobotD.FBX
Driftball:      SM_BallTackleBallA01.FBX
Handball:       SM_HandBallA_v02.FBX
Heartball:      SM_A2HeartBallA01.FBX

Cosmetic meshes:
  Helmets:      Devault, Breakaway, QuantumCleats, Sunburst, HatDrift, FaceMic
  Shoulder Pads: Devault, Breakaway L/R, Sunburst, RebarRunner, QuantumCleats
  Backpack, Forearm

Eye expressions: Default, Angry, Sleepy, Gear, Karat, Drop, Blink (A-D variants)
```

### Skyboxes (from Creator Kit):
```
Astraeus01, Nebreya01, Vespera06, Kronalia
```
USE the OG light pink/magenta nebula skybox (the one from Jolly's uncut test before it disappeared). NOT a dark skybox.

### Sideline Camera Dimensions:
```
arenaMax = (2271, 3300, 1350)
arenaMin = (-2271, -3300, -100)
Sideline xOffset = 2100
minZ = 300, maxZ = 1115, maxY = 1300
```

### NEW ARENAS Section:
- Existing OG arenas with the Anvil overhead structure
- Commentator booth with Crankshaft and Spark drifters with mics
- This is a SEPARATE section called "NEW ARENAS" alongside the OG comp arenas

### STORMS FARM (Secret Area):
- Located ~6km from arena (2 min at 50 m/s, 1 min at 100 m/s)
- **Entrance**: White arch with "STORMS FARM" in bold orange text, yellow/gold hazard dashed striping along arch edges, white junction box at corner, curved white ramp with yellow center dashes leading up
- Brown/rocky terrain inside
- Red barriers/boundaries
- Robot NPC
- Secret area players can discover by flying far out from the comp build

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
The actual OD spectator client uses **Photon PUN 2** networking. Full source code is in the OrionRemake repo at `Docs/SpectatorClient/`.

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
- **Mothership WebSocket**: `api.us-west-2.amazonaws.com/prod-A2-ws-stage` (returns 401, their auth endpoint)
- **OVR Platform SDK** for Meta entitlement/auth
- **Photon PUN 2** for spectator client networking (separate from game servers)
- **Wwise** for audio
- **Haptics**: Touch Pro controllers, PCM batch size 72, sample rate 2000Hz, Synthesis render mode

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

### Comp Build Mode:
- **Driftball ONLY**. HIT the ball into goals. No grab, no throw. 2v2 and 4v4. Best of 5 rounds, 5:00 timer counting DOWN, overtime on tie.
- NO Z-Drift. NO grab/throw mechanics. This is Driftball only.

### 2v2 vs 4v4:
- **4v4**: Main arena (Ares_Arenas_4v4_01/02)
- **2v2**: SEPARATE mini Driftball arena behind main spawn at offset (0, -4000, 0). NOT the same 4v4 arena with different spawns. Has its own scaled-down court, goals, walls, boost pads, spawns, and scoreboard.

### Ball Types (from extraction):
Driftball (SM_BallTackleBallA01.FBX), Handball (SM_HandBallA_v02.FBX), Heartball (SM_A2HeartBallA01.FBX), Basketball, BeachBall, Golfball, HolidayMug, PingPong, Rock, RubberDuck, Small, SuperBouncy, TowbotBall, Turkey, D20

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

### Wrist Tablet (from Air's build):
- **CAMERA tab**: SELFIE / FIRST / THIRD modes, FIELD OF VIEW: 80, SMOOTHNESS: 0.0, FOLLOW: NO, FOLLOW DISTANCE: 2.0
- **SAFETY tab**: Safety settings
- **HIDE button** top right
- "HOLD A/X TO REQUEST RES-Q BOT" in red text at bottom

### Settings Panel Tabs:
SAFETY, AUDIO, GAME, CREDITS, LOG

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
Scripts/              - UE5 Python editor scripts (BuildArena, BuildPhysics, BuildGameplay,
                        BuildStation, BuildSpectator, BuildCommentators, BuildNetworking,
                        BuildBootScreen, BuildSettingsPanel, BuildTraining, BlenderArena)
server/               - Python backend (server.py 2000+ lines, dashboard.html, cosmetics_data.json)
spectator/            - Spectator overlay (overlay.html) + SpectatorClient C# source copy
Docs/                 - All reference data:
  OD_PhysicsReference.txt    - Extracted physics values
  OD_AllAssets.txt            - 10,399 asset names from UTOC
  OD_FULL_REFERENCE.md        - Complete game reference
  OD_DevTalk_Intel.md         - DevTalk intel from Discord
  REMAKE_INTEL_FOR_CLAUDE.md  - This file
  SpectatorClient/            - Full spectator C# source (8 files, 1,242 lines)
  OD_Cosmetics/               - Cosmetics data
  OD_SpectatorAPI/            - Spectator API docs
  OD_CameraScripts/           - Camera config scripts
  OD_Levels/                  - Level definitions
Blender/              - Arena generator for Blender (GenerateArena.py)
Audio/                - Extracted commentator voice clips (8 WAV)
Replays/              - 77 OD replay files
Config/               - UE5 project config (DefaultEngine.ini with Meta App ID)
Assets/               - UE5 project structure
Content/              - Game content
_cpp_backup/          - Original C++ source (backed up, project is Blueprint-only now)
```

### Key Files to Read First:
1. `Docs/REMAKE_INTEL_FOR_CLAUDE.md` - This file (start here)
2. `Docs/OD_PhysicsReference.txt` - All physics values
3. `Docs/OD_AllAssets.txt` - 10,399 asset names from UTOC extraction
4. `Docs/OD_FULL_REFERENCE.md` - Complete game reference
5. `Docs/SpectatorClient/` - Full spectator C# source (1,242 lines)
6. `server/cosmetics_data.json` - 1,179 cosmetic items with prices
7. `Scripts/BuildArena.py` - Arena construction with actual OD asset names
8. `Scripts/BuildPhysics.py` - Physics setup with extracted values
9. `Scripts/BuildStation.py` - Station layout (13 sections)
10. `Scripts/BuildCommentators.py` - Announcer system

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

---

## NULL MERIDIAN DISCORD STAFF (as of Dec 29, 2026)

- **Developer (3)**: 55fs/JEEJ, @kjiu/NULL, NGL I'm the goat Jolly
- **Community Manager (1)**: QB15TheBest/KORD ("comp build is backkkkkkk...")
- **Designers (1)**: s.lug
- **Moderator (1)**: YART
- **Helper (1)**: burger (£T)/TETO
- **Bots (2)**: Carl-bot, Dyno
- **Drifter**: 30 members

### Community Polls (Dec 28-29, 2026):
- "When do you want the game come out?" - **"Take your time (almost no bugs)" won 14 to 9**
- "Where should Storms Farm be?" - **"Takes 100 m/s to get there" won 18 to 3** (confirms: far out, not close)

### Discord channels:
Info: announcementika, patch-notes, known-issues, dev-talk, applications
Community: chatty, mediasy, suggestions, bug-reports, feedback
Closed Early Access: announcements, cea-build
