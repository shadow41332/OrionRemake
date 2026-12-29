# ADDITIONAL INTEL FOR ORION DRIFT REMAKE
## Paste this whole block to your other Claude session
## December 29, 2026

---

## HIT MECHANIC (exact from BuildGameplay.py)

- Hit detection: hand sphere overlap, radius 15cm per hand
- Force multiplier: 1.5x hand velocity
- Min hand speed to register hit: 0.5 m/s
- Max ball speed after hit: 2000
- Direction: from hand velocity vector
- Haptic on hit: intensity 0.6, duration 0.05s
- Cooldown between hits: 0.1s
- NO grab, NO carry, NO throw. HIT ONLY.

---

## DRIFTBALL ENTITY PHYSICS

- Mass: 1.0, Linear Damping: 0.1, Angular Damping: 0.05
- Bounciness: 0.7, Friction: 0.3
- Gravity scale: 0.56 (which is 550/980)
- Max speed: 2000
- Collision profile: PhysicsActor
- Generates hit + overlap events for scoring

---

## BOOST PADS (8 total)

Positions (% of arena half dimensions):
- 4 corner pads at 50% arena length, 50% arena width
- 2 center side pads at 0% length, 70% width
- 2 center front/back pads at 75% length, 0% width

Config:
- Impulse: 800 in player's forward direction
- Cooldown: 5.0s per pad
- Boost economy enabled
- VFX + SFX on activate, cyan glow

---

## RES-Q BOT

- Hold A or X button for 1.5 seconds to request
- Respawns player at team spawn point
- Auto-triggers when player > 8000 units from arena center
- Visual: arch/portal frame structure, brown/tan platform base, two red fins/wings, robot icon on top
- Animation: flies out to player, teleport flash
- Audio: Play_ResQ_Arrive sound
- In-game text: "HOLD A/X TO REQUEST RES-Q BOT" in red at bottom of screen

---

## GAME STATE FLOW

Phases: WaitingForPlayers > Countdown(3..2..1..GO, 4s, freeze players+ball) > Playing(5:00) > GoalScored > GoalReplay(3s) > RoundEnd > Overtime(2:00 if tied) > MatchEnd

- Swap sides each round
- Best of 5, first to 3
- 2v2 uses "EU_2v2_MiniArenaOffset_0_-4000_0" tag
- Reset ball on goal, do NOT reset player positions on goal

---

## PLAYER SPAWNS

- 4 per team, all at X = 30% of half arena length
- Team A: positive X side, spread along Y at -300, -100, 100, 300, height 100
- Team B: negative X side, same spread

---

## VR PAWN REPLICATION (from BuildNetworking.py)

- Replicated properties: head transform, left hand transform, right hand transform, body velocity, isBoosting
- Local update: 72Hz. Network replication: 30Hz
- Client-side interpolation between network updates
- Server validates movement (anti-cheat)
- Hand hit: ServerRPC `ServerHitBall(HitDirection, HitForce)`, server validates distance/velocity/cooldown
- Multicast RPC: `MulticastPlayHitVFX(HitPoint, Force)`

---

## BALL REPLICATION

- Server owns physics simulation (authoritative)
- NetUpdateFrequency: 60 (high for responsive ball)
- MinNetUpdateFrequency: 30
- Client prediction: predict trajectory between updates
- Correction: snap if delta > 10cm, lerp if < 10cm
- Goal detection: server-authoritative overlap check

---

## GAME STATE REPLICATION

Replicated vars:
- Score_TeamA, Score_TeamB
- MatchTimeRemaining (counts DOWN from 300.0)
- CurrentMatchState
- TeamA_PlayerNames, TeamB_PlayerNames
- bIsOvertime, MatchID

Match state enum: WaitingForPlayers, Warmup, Countdown, InProgress, Overtime, Ended

---

## PLAYER STATE REPLICATION

Replicated:
- PlayerDisplayName
- TeamIndex (0=A 1=B)
- Goals, Assists, Saves, Hits
- EquippedCosmetics
- PlayerRank
- NameColor
- bIsReady

NameColor is white for regular players, custom for STAFF ONLY.

---

## SESSION SETTINGS

- bIsLANMatch=false, bUsesPresence=true
- bAllowJoinInProgress=false (comp mode)
- NumPublicConnections=8
- Settings: MAPNAME=DriftballArena, GAMEMODE=DriftballComp, REGION=NA/EU/ASIA

---

## PLAYER HUD (from actual gameplay screenshots)

EXTREMELY MINIMAL. The player sees:
- Bottom center: "RTT: Xms X.XX m/s" (round trip time + speed)
- Corner brackets (white) around the viewport edges
- Top right corner: "BAT: XX" (battery %), "FPS: XX", "PRED: XX" (prediction ms)
- NO scoreboard widget on screen (physical in-world scoreboard only)
- NO timer widget, NO minimap, NO crosshair, NO health bar
- Red text "HOLD A/X TO REQUEST RES-Q BOT" shows when out of bounds

---

## GOAL EXPLOSIONS (from server.py, 10 total with exact DFT prices)

1. Nova (free) - bright star burst, expanding light sphere
2. Event Horizon (free) - dark matter implosion with warped space
3. Tempest (1700 DFT) - lightning storm with wind particles
4. Permafrost (free) - ice crystal explosion with frozen particles
5. Jubilee (1400 DFT) - golden fireworks with confetti
6. Firewhirl (2150 DFT) - spinning fire tornado
7. Resistance (free) - energy pulse expanding outward
8. Vengeful (2096 DFT) - dark vortex with skull particle flash
9. Mainframe (2200 DFT) - digital grid matrix with data fragments
10. Null Meridian (free, NM exclusive) - cyan-purple vortex with NM logo flash

Internal IDs: GoalFX_Nova, GoalFX_EventHorizon, GoalFX_Tempest, GoalFX_Permafrost, GoalFX_Jubilee, GoalFX_Firewhirl, GoalFX_Resistance, GoalFX_Vengeful, GoalFX_Mainframe, GoalFX_NullMeridian

---

## STAFF TOOLS

**God Mic** (mod/dev/admin):
- volume_multiplier: 5.0
- distance_falloff: false (global range)
- priority_speaker: true
- override_mute: false (does NOT override player mute)

**Dev Camera** (dev/admin only):
- Free-fly spectator cam
- Speed: 10.0x

---

## STAFF ROLES AND PERMISSIONS (from server.py PLAYER_ROLES)

**player** (default):
- Name color: white (#FFFFFF)
- Cannot hide name, no free cosmetics, no goal explosion grants

**mod** (moderator):
- Name color: green (#10B981)
- Can hide name, can grant items, all cosmetics free
- Gets all 11 goal explosion IDs
- Can mute/kick/ban players

**dev** (developer):
- Name color: red (#EF4444), also has yellow (#FBBF24) and green (#10B981) options
- Can hide name, can grant items, all cosmetics free
- Gets all 11 goal explosion IDs
- Full admin access

**admin**:
- Name color: red (#EF4444)
- Can hide name, can grant items, all cosmetics free
- Gets all 11 goal explosion IDs
- Full system access

---

## DEV COMMANDS (19 total from server.py)

Regular dev commands:
- fly: Toggle flight mode
- noclip: Toggle noclip (pass through walls)
- spawn_ball: Spawn a driftball at your position
- despawn_ball: Remove all spawned balls
- tp: Teleport to coordinates (args: x, y, z)
- tp_player: Teleport to another player (args: target_id)
- speed: Set movement speed multiplier
- reset_arena: Reset the arena to default state
- god_mode: Toggle invincibility
- invisible: Toggle invisibility
- boost_infinite: Toggle infinite boost
- spawn_fx: Spawn a visual effect at position (args: fx_id, x, y, z)
- ragdoll: Ragdoll a player (args: target_id)
- yeet: Launch a player into the air (args: target_id, force)

Admin-only commands:
- gravity: Set gravity scale
- slow_mo: Toggle slow motion (args: time_scale 0.1-1.0)
- force_score: Force a goal for a team (args: team a/b)
- end_match: Force end the current match
- start_match: Force start a match
- set_time: Set match timer (args: seconds)

---

## SPECTATOR BOT CONFIG

**20 face expressions:**
default, happy, angry, sad, sleepy, shocked, cool, heart_eyes, skull, robot, alien, ghost, fire, ice, glitch, void, nm_logo, star, diamond, crown

**11 trail styles:**
solid, dashed, dotted, rainbow, fire, ice, plasma, sparkle, neon, ghost, glitch

**Follow modes:** free, follow_player, follow_ball, orbit

**Camera modes:** first_person, third_person

Can be picked up by owner. Name label visible. Controlled via PC companion app, staff only.

---

## NAME COLORS AND PRICES (22 options from server.py)

Purchasable by players (DFT):
- default (white #FFFFFF): free
- red (#EF4444): 500 DFT
- blue (#3B82F6): 500 DFT
- green (#10B981): 500 DFT
- orange (#F59E0B): 500 DFT
- purple (#8B5CF6): 750 DFT
- cyan (#06B6D4): 750 DFT
- pink (#EC4899): 750 DFT
- gold (#FFD700): 2000 DFT
- rainbow: 5000 DFT
- fire (gradient red to amber): 3000 DFT
- ice (gradient cyan to white): 3000 DFT

Staff only (free):
- vela (gradient purple to pink)
- nm (gradient cyan to purple, NM Special)
- admin (red)
- dev (red)
- dev_yellow (yellow #FBBF24)
- dev_green (green)
- mod (green)
- streamer (purple)
- og (gradient gold to red)
- champion (gradient gold, white, gold)

---

## TRAINING ROOM (from BuildTraining.py)

**Arena:** Smaller practice arena, 8000x5000 units (vs 5000x3000 comp)

**5 Ball Launchers:**
1. Launcher_Front (2000, 0, 200) - shoots straight at player
2. Launcher_Left (0, 1500, 200) - cross shots from left
3. Launcher_Right (0, -1500, 200) - cross shots from right
4. Launcher_High (1500, 0, 600) - lob shots for aerial practice
5. Launcher_Random (-1000, 0, 400) - varies direction and speed each shot

**Control Panel** at (-2000, 0, 100):
- Speed slider: Slow / Medium / Fast / Insane
- Frequency slider: 1s / 2s / 3s / 5s between shots
- Pattern: Single / Burst(3) / Random / Sequence
- Active launchers: toggle each on/off
- Start/Stop all button

**Target Wall** for accuracy practice (hit targets at set positions)

---

## BOOT SCREEN (from BuildBootScreen.py)

Replicates OD's boot sequence exactly:

1. Background: #050510 (near-black deep space)
2. NM Logo center: "NM" in Roboto Bold 120pt, white. Below: "ORION REMAKE" in Roboto Bold 48pt, letter spacing 800
3. Startup text: "Begin NM Startup Sequence..." in Roboto Regular 16pt, color #00D4FF (cyan)
4. Loading dots: 3 circles pulsing in sequence
5. Version text: "v1.0.0 | NM-OR" bottom right, dim gray

**Timeline (5 seconds):**
- 0.0s: black screen
- 0.5s: logo fades in (0.5s animation)
- 1.5s: startup text fades in
- 2.0s: loading dots start pulsing
- 4.0s: everything fades out (0.5s)
- 4.5s: transition to Arena_Classic level

---

## SETTINGS PANEL (from BuildSettingsPanel.py)

**Visual:** Magenta header (#CC00CC), dark blue background (#0A1628)

**SAFETY tab:**
- [x] Personal Space Bubble
- Bubble Size slider
- [x] Mute All Players
- [ ] Block Friend Requests

**AUDIO tab:**
- Master Volume slider
- Voice Volume slider
- SFX Volume slider
- Music Volume slider
- [ ] Push to Talk

**GAME tab:**
- [x] Thumbstick Turns Player + [ ] SMALL option
- [ ] Personal Bubble
- [x] Show HUD Brackets
- Turn Acceleration slider (0-1)
- [ ] Show Spectators
- [ ] Hide Names

**CREDITS tab:**
- "ORION REMAKE"
- "by Null Meridian Interactive"
- "Development: NM Team"
- "Server Infrastructure: NM"
- "Season 1: Ignition"

**LOG tab (dev/admin only):**
- Monospace text, color #88BBFF on #0A1628
- [x] KEEP LOGGING WHEN AWAY
- [x] STAY AT BOTTOM
- Shows: connection status, server logs, RTT

**ADMIN tab (from in-game screenshot of Air's build):**
- Player list with names (bapku, IAA, lucius, M.W.7, poor, S.creach visible)
- "Mute for All" checkbox per player
- KICK button per player
- "COMP LOU..." header visible at top
- Settings header is magenta, ADMIN is a separate tab alongside SAFETY

---

## ARENA ZONE LAYOUT (FULL Makotoo map with ALL zone names)

The arena has named zones used for callouts. From the official Makotoo zone map:

**Center:**
- Trophy (exact center, circular)
- Mound (the elevated center area around Trophy)
- Sewer (channels running through center, N and S of Trophy)
- Cloud (areas flanking the Sewers)
- Trench (small zones between Cloud and Sewer)
- Slab (small zones at edges of Trench)

**Mid-field:**
- Nest (large zones, one per side, left and right of center)
- Lt Nest / Rt Nest / At Nest (sub-zones of each Nest)
- Pit (between Nests, 3 per side)
- Fin (N and S, extending from center toward sidelines)

**Wings:**
- Centre/Mid (between Nests and Goals)
- Left Wing / Right Wing (flanking the goal areas)
- Backyard (behind each goal)

**Elevated:**
- Mount (4 total, one in each quadrant)
- Ramp (4 total, connecting to Mounts)
- Bridge (4 total, spanning across the arena width)
- Island (4 total, elevated platforms at the cardinal edges)
- High Sidewalk (long platforms along N and S edges)
- Low Sidewalk (lower platforms along N and S edges)

**Corners and edges:**
- Claw (4 corners)
- Upper Claw (above each Claw)
- Shoulder (between Claws and Bridges)
- Halo / Crown (top center of each end, between High Sidewalks)

**Logos:**
- Left Logo / Right Logo (team logo positions on the arena surface)

**Overhead:**
- Anvil (the big structure in the sky above the arena)

---

## OD STATIC MESH PATHS (exact from extraction)

```
SM_ArenaFull_4m_01a         /Game/Driftball/Meshes/
SM_TKB_Arena4v4             /Game/Driftball/Meshes/
SM_TKB_Arena4v4_BridgesA    /Game/Driftball/Meshes/
SM_TKB_Arena4v4_FrameworkA  /Game/Driftball/Meshes/
SM_TKB_Arena4v4_GoalLineA   /Game/Driftball/Meshes/
SM_Hex_1m                   /Game/Environment/Meshes/
SM_Hex_1m_01a               /Game/Environment/Meshes/
SM_ArenaForceFieldC/D/E/F2  /Game/Driftball/Meshes/
GoalA / GoalC / GoalD       /Game/Driftball/Meshes/
GoalStaticMesh              /Game/Driftball/Meshes/
SM_TKB_ArenaBoostLargeA     /Game/Driftball/Meshes/
SM_TKB_ArenaBoostSmallA     /Game/Driftball/Meshes/
SM_TKB_ArenaShieldA/B/C3    /Game/Driftball/Meshes/
SM_SkySphere_225            /Game/Environment/Meshes/
```

---

## OD BLUEPRINT PATHS (exact from extraction)

```
BP_Goal                     /Game/Driftball/Blueprints/
BP_GoalHome                 /Game/Driftball/Blueprints/
BP_ForceFieldA-F            /Game/Driftball/Blueprints/
BP_ArenaWall                /Game/Driftball/Blueprints/
BP_HalfArenaWall            /Game/Driftball/Blueprints/
BP_ZDriftBall               /Game/Driftball/Blueprints/
BP_ZDriftBallRenderer       /Game/Driftball/Blueprints/
BP_ZDriftBallSpawner        /Game/Driftball/Blueprints/
BP_ScoreboardA              /Game/Driftball/Blueprints/
BP_ScoreboardA_Sideboard    /Game/Driftball/Blueprints/
BP_ArenaSettingsKiosk       /Game/Station/Blueprints/
BP_DriftballControlPanel    /Game/Driftball/Blueprints/
BP_ArenaModerationPanel     /Game/Station/Blueprints/
BP_DriftballMatchmaker_Kiosk /Game/Driftball/Blueprints/
BP_Skybox                   /Game/Environment/Blueprints/
BP_LF_TKB_Hex_08m_01       /Game/Environment/Blueprints/
BP_LF_TKB_Hex_12m_01       /Game/Environment/Blueprints/
BP_LF_TKB_Hex_HF_Blue      /Game/Environment/Blueprints/
BP_LF_TKB_Hex_HF_Orange    /Game/Environment/Blueprints/
BP_LF_TKB_Hex_HF_Cool      /Game/Environment/Blueprints/
BP_LF_TKB_CeilingLight_01a /Game/Environment/Blueprints/
BP_LF_TKB_DetailPillar_01a /Game/Environment/Blueprints/
BP_LF_TKB_DetailPillar_02a /Game/Environment/Blueprints/
BP_LF_TKB_Light_Post_01_Warm /Game/Environment/Blueprints/
BP_LF_TKB_Tube_01          /Game/Environment/Blueprints/
```

---

## NEBULA SKYBOX EXACT COLORS (RGB float values)

```
NEBULA_PINK    = (0.831, 0.149, 0.494)
NEBULA_CRIMSON = (0.545, 0.102, 0.322)
NEBULA_PURPLE  = (0.329, 0.102, 0.306)
NEBULA_ORANGE  = (0.898, 0.659, 0.153)
PLANET_ATMO    = (0.0,   0.898, 0.784)
DEEP_SPACE     = (0.051, 0.012, 0.102)
```

USE the OG light pink/magenta nebula skybox. NOT a dark skybox.

---

## ARENA DIMENSIONS (UE units, 1 unit = 1cm)

```
ARENA_LENGTH  = 5000  (50m end to end)
ARENA_WIDTH   = 3000  (30m side to side)
WALL_HEIGHT   = 400
GOAL_WIDTH    = 350
GOAL_HEIGHT   = 400
CANOPY_HEIGHT = 800
ANVIL_HEIGHT  = 1200
```

---

## ANNOUNCER PACKS (4 from extraction)

1. DriftballAnnouncerCharacterSwitch-CrankshaftAndSpark (DEFAULT)
2. Flux (alt pack)
3. HowardCosine (alt pack)
4. SirDimWatt (alt pack)

---

## COMMENTATOR COSMETIC MESH NAMES (from BuildCommentators.py)

```
SM_COS_CrankshaftHelmetA
SM_COS_CrankshaftMicA
SM_COS_CrankshaftClipboardA
SM_COS_SparkHelmetA
SM_COS_SparkChestA
SM_COS_SparkForearmA
```

Spark: hype commentator, A2RobotD body, orange/rust colors
Crankshaft: analyst commentator, A2RobotC body, chrome/blue colors

---

## SERVER API ENDPOINTS (from server.py)

```
GET  /news                  - Game news feed
GET  /regions               - Available server regions
GET  /leaderboard           - Top players by MMR
GET  /ranked/tiers           - Ranked tier definitions
GET  /player/stats           - Player statistics
GET  /player/matches         - Match history
GET  /player/cosmetics       - Owned cosmetics
GET  /player/profile         - Player profile data
GET  /player/nametag         - Name color settings
GET  /cosmetics/catalog      - Full cosmetics shop
GET  /arenas                 - Arena definitions
GET  /shop                   - Current shop rotation
GET  /shop/bundles           - Bundle deals
GET  /store/items            - All store items
GET  /nametags/catalog       - Name color options + prices
GET  /matchmaking/status     - Queue status
GET  /admin/players          - All registered players
GET  /admin/dashboard        - Admin panel data
GET  /admin/users            - User management
GET  /admin/audit            - Audit log
GET  /admin/stations         - Station management
GET  /admin/events           - Active events
GET  /admin/apikeys          - API key management
GET  /admin/banned           - Banned player list
```

---

## RANK DISTRIBUTION (from OD DevTalk, November 2026)

Official AA rank distribution across the playerbase:
- SCRAP: 19.0%
- BRONZE: 19.3%
- SILVER: 19.5%
- GOLD: 15.9%
- CRYSTAL: 5.1%
- STELLAR: very small %

Each tier has 3 sub-tiers with distinct visual icons (shield/gem/star shapes in tier colors).

---

## OD PATCH NOTES (from DevTalk, features to replicate)

- Queue from shuttle or the Orion (station)
- Show off your rank in your name tag. Can show or hide rank AND level individually in Settings and Safety Panel
- No more goalie tackling (this applies in both Orion and Ares arenas)
- Cross-region matching happens when not enough players nearby
- Bug: Players appearing as "DEFAULT" name (fix: proper name sync)
- Bug: Asia routes to OCE instead of EU (fix: proper region routing)
- Bug: Arena sounds occasionally muffled (fix: audio reset)

---

## AIR'S PROJECT COMP DASHBOARD TABS (from VR screenshot)

Air's station dashboard has these tabs across the top:
Stations, Users, Deployments, Events, Quest Items, Info board, GIFs, Title data, Anonymous names, API keys, Audit log, Sandbox, More...

Shows "Welcome ! Air!" with a blue robot mascot icon.
Logged in as "! Air" with Logout button.
"ADMIN" indicator visible.

---

## SEASON INFO (from server.py)

Current season: Season 1: Ignition
Start: 2026-12-01
End: 2027-03-01
Season ID: S1

---

## REGIONS (from server.py)

```
NA: North America, address: na.orionremake.game, port: 7777
EU: Europe, address: eu.orionremake.game, port: 7777
```

---

## RANDOM MOD NAMES (32 names from server.py for anonymous moderation)

Drifter, Phantom, Shadow, Ghost, Nomad, Specter, Cipher, Raven, Onyx, Flicker, Drift, Pulse, Volt, Nebula, Prism, Echo, Wraith, Mirage, Stealth, Null, Veil, Haze, Storm, Blitz, Comet, Spark, Flare, Surge, Glitch, Zero, Apex

---

## FLAG: RANKED TIER DISCREPANCY

The reference doc (REMAKE_INTEL_FOR_CLAUDE.md) says ranked tiers are:
Scrap, Bronze, Silver, Gold, Crystal, Stellar

But server.py currently has:
Bronze, Silver, Gold, Diamond, Celestial, Vela

The OD DevTalk screenshots confirm the CORRECT tiers are:
**Scrap, Bronze, Silver, Gold, Crystal, Stellar**

server.py needs updating to match.

---

## NEW DISCORD INTEL (Dec 29, 2026)

From #chatty:
- @kjiu says "Unity" then corrects to "ue" (UE is the engine, confirmed)
- fame is confused about movement being "hard coded into ue"
- @kjiu says he "finished the spec build built it myself with my own coding"

Comp Build Project DM group (7 members):
- La gankes, fame, Ruxe (ARGO), 0/JEEJ, fgnhdrshht, Liuearm, ! Air (NULL)

---

## STATION INTERIOR REFERENCE (from screenshots)

- "@CUSTOMIZE" sign above customization area
- "SALE" sign visible for shop promotions
- Purple and blue color scheme throughout
- Multiple robot players visible in station
- Kiosks arranged around the station floor
- Central fountain/feature in the middle
- Large overhead screens showing "ORION DRIFT" branding

---

## ARENA COLOR SCHEMES (from DevTalk renders)

Arena skins use team-colored hex tile patterns:
- Default: Red team vs Blue team (red/brown vs blue/dark blue hex tiles)
- Green/Purple skin: Bright green vs deep purple hex patterns
- Purple/Green with structural framework visible

The arena renders show the full 3D structure with:
- Canopy over the top
- Framework girders/beams around the edges
- Clear red vs blue zone coloring
- Bridges connecting across
- Goals at each end with colored goal lines
