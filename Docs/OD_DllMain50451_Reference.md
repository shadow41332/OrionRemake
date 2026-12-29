# OD DllMain 50451 Reference (HalcyonA2 Server DLL)

Extracted from `dllmain_50451.cpp` (22,940 lines, 1.4MB), the C++ DLL injected into A2-Win64-Shipping.exe via LoadLibrary. This flips the UE4 client into a dedicated server.

---

## 1. Architecture Overview

The DLL hooks into the UE4 game binary using **MinHook** (MH_CreateHook/MH_EnableHook). It intercepts ~40+ functions by their RVA (Relative Virtual Address) offsets from the module base. The DLL:
- Flips `GIsServer = true`, `GIsClient = false`
- Hooks `UWorld::GetNetMode` to return DedicatedServer (1) instead of Client (3)
- Patches netmode==2 (ListenServer) authority gates to ==1
- Opens `Station_Prime_P.umap` (or custom map via `-HxMap=`)
- Registers with the backend (A2StationDbServer on port 78)
- Installs ~40 gameplay/stability hooks

## 2. Server Boot Sequence

1. **DLL_PROCESS_ATTACH**: Parse command-line flags, init MinHook
2. **Hook exit handlers**: TerminateProcess_Hook, ExitProcess_Hook (trace deliberate exits)
3. **Install crash guards**: FStrCopy null-guard, ServerDispatch null-guard, PreLogin join-bypass
4. **Install gameplay hooks**: ArrCopyDrv (corrupt array fix), CosmeticCmp (FName crash), GetBoolCfg/GetNumCfg/GetStrCfg (netvar overrides), UpdGameState (match state machine), StartTimerCd (timer driver), ReplayPostStep/Snapshot (skip recording)
5. **Hook GetNetMode** -> return DedicatedServer, patch netmode==2 gates
6. **Hook RollbackManager::BeginPlay** -> scope-spoof netmode for drive-flag
7. **Travel to real map**: `open /Game/A2/Maps/Station_Prime/Station_Prime_P.umap`
8. **Disable texture streaming** (nullrhi server has no renderer)
9. **Configure GC**: disable clusters, disable parallel GC, set 60s purge interval
10. **Detect listen port** (7777 auto-increments if taken)
11. **Register with backend**: POST /register_server (name, IP, port, build, deployment_id)
12. **Set station ID**: Write the returned station_id into the game's FString global
13. **Start heartbeat worker**: 5s interval, POST /server_heartbeat

## 3. Game State Machine

States (uint8 enum, from Deathrun2/Driftball conductor):
- 0: NOT_RUNNING
- 1: WAITING_TO_START
- 2: GAME_BEGIN_ENTER
- 3: GAME_BEGIN (10s countdown)
- 4: GAME_START_COUNTDOWN
- 5: RUNNING
- 6: TEAM_SCORED_ENTER
- 7: TEAM_SCORED
- 10: GAME_EXIT
- 12: OVERTIME_COUNTDOWN
- 13: OVERTIME_RUNNING
- 14: BEGIN_PLAY

**UpdGameState_Hook** logs every transition. GAME_BEGIN(3) has an 11s watchdog that forces RUNNING(5) since headless servers don't run the Luau countdown properly.

## 4. Ball Simulation (Jakeball/Rollback)

- **Rollback netcode**: The game uses client-authoritative rollback physics for the ball
- Clients send input frames at 90Hz (VR refresh rate)
- Server maintains per-player input buffers with frame indices
- `g_simDelay = 2` frames (~22ms) of input buffer (tunable via `-SimDelay=N`)
- **BallSim manager** (`g_ballSimMgr`) drives the physics step
- **Jakeball lookup null-guard** prevents 2nd-player join crash in ballsim player-index lookup
- Ball position tracked via `ProbeBallPositions`
- **Goal detection is GEOMETRIC**: server-side overlap check against GoalComponent colliders (the native collision system doesn't fire on headless servers)
- **FName crash guard**: Unseated ball-sim produces garbage FName (simId 0xFFFFFFFF), VEH handler skips the ToString
- **Frame rebase** (disabled by default): Maps staggered-join client epochs onto shared wall-clock. Disabled because in-place frame rewrite feeds back and bricks clients.

## 5. Goal Detection & Scoring

- **EnableGoals**: Forces `UGoalComponent::EnableGoal(true)` on all goals (native enable never fires headless)
- **DetectGoals**: Geometric AABB check: ball position vs goal collider bounds + margin
- When overlap detected: calls `GoalComponent::OverlapBegin(goal, ball)` via ProcessEvent
- Native goal handler then runs: `incrementScore`, `SwitchState(TEAM_SCORED)` or `GAME_EXIT`
- Goal state byte at component offset checked before firing
- Z Drift goals also detected geometrically (same pattern)

## 6. Vivox Voice Chat

**Config values (build 50451):**
- Issuer: `20066-a2-61679-udash`
- Domain: `mt2p.vivox.com`
- Signing Key: `1i5DWqTkWfNctrpVhiI6yvFyf8woZ6jZ` (22284 key, 50451 ini key rejected)
- Server: `https://mt2p.www.vivox.com/api2`

**Subsystem offsets (50451):**
- Issuer @0x1F0, SigningKey @0x250
- AudibleDistance @0x1B8 (default 16000)
- AudioFadeIntensityByDistance @0x1C0 (default 0.1)
- ConversationalDistance @0x1C8 (default 50)

**Three hooks for voice:**
1. **ApplyVoipConfigIfNeeded**: Writes Issuer + SigningKey onto the live UA2VOIPSubsystem
2. **ReqLogin_Hook**: Captures AccountId, builds the Vivox user URI (`sip:.<issuer>.<id>.@<domain>`) for the "f" claim that the stock code leaves empty
3. **JwtBuild_Hook**: Injects the "f" URI into the Vivox JWT assembly so claims check passes

**Channel system:**
- **Positional by default** (confctl-d): `sip:confctl-d-<issuer>.<id>!p-<audible>-<conv>-<fade>-<fadeModel>@<domain>`
- Each server gets its own channel (scoped by deployment_id)
- PTT channel is non-positional (confctl-g)
- Fade format MUST be `%.3f` (3 decimals) to match VivoxCore's SIP re-serialization
- Command-line overrides: `-VoipAudible=`, `-VoipConv=`, `-VoipFade=`, `-VoipModel=`
- Kill-switch: `GS_VOIP_POSITIONAL=0` falls back to group channel

## 7. Backend Communication

**Backend (A2StationDbServer, port 78):**
- POST `/register_server` (name, IP, port, build, deployment_id)
- POST `/server_heartbeat` (deployment_id, pid, seq, dispatch_age_ms, tick_age_ms, uptime_ms, players)
- POST `/update_player_count` (deployment_id, count, district_populations)
- GET `/v1/deployments/{id}/gaia/next?report=1` (GAIA announcer poll)
- POST `/v1/deployments/{id}/gaia/events` (report available Wwise events)

**Mothership server:**
- POST `/v2/player/client/auth/begin/QUEST` (Quest auth begin)
- POST `/v2/player/client/auth/complete/QUEST` (Quest auth complete)
- GET `/v1/userdata/client?key_name=player_quests` (player data)
- GET `/v1/server/authorized?id=<orgId>` (authorization gate)
- POST `/v1/moderation/server/ban` (server-side bans)

**Heartbeat worker:**
- Runs on a detached thread, every 5000ms
- Posts to /server_heartbeat with: deployment_id, pid, seq (atomic counter bumped on every ProcessEvent), dispatch_age_ms, tick_age_ms, uptime_ms, player count
- Three states the backend reads: posts arriving + seq advancing = healthy; posts arriving + seq stuck = engine wedged (freeze); posts stopped = process gone

## 8. Network Tuning

- `g_netScale = true`: Scale player relevancy/rate with population
- `g_netCrowd = 12`: Above this many, hand culling back to engine
- `g_netCullM = 150`: Distance cull for player pawns when crowded (metres)
- `g_netBudgetKB = 120`: Per-client pose budget for relevancy radius
- `g_netPoseHz = 45`: Measured pose arrival rate (client-bound ~30-46Hz)
- Spectator fix: When spectators present, full configured radius kept (spectators sit outside play space, need full reach)
- **Ping stamp fix**: Server copies actual RTT into FrequentData.Ping (headless relay never does this natively, leaving 0 which collapses client interpolation)
- **Team color stamp fix**: Writes team colors directly on entity's replicated data (the fragment-to-replicated sync only carries pose, not color)

## 9. GAIA Announcer System

- **Polling loop**: Background thread polls GET `/v1/deployments/{id}/gaia/next?report=1` every ~2s
- When response body is a Wwise event name, queued into `g_gaiaPending` (max 20)
- Game thread picks from queue, looks up event in GObjects by name
- Calls `UA2AnnouncementManagerComponent::Broadcast_PlayAnnouncementEvent(UAkAudioEvent*)`
- This is a reliable NetMulticast: server calls it, every client plays the event
- **Event reporting**: On first tick or when backend has no list, game thread scans all UAkAudioEvent objects and POST's the name list to `/v1/deployments/{id}/gaia/events`
- **EREBUS cues**: Format `EREBUS_CUE|<seq seconds>|<Wwise event path>` for timed show events

## 10. Spectator System

- Spectators counted via `CountSpectators()`: walks GameState PlayerArray, checks `bIsSpectator@0x2A2 bit1`
- Spectator count affects network relevancy: when spectators present, full radius kept
- Rollback sim has spectator fill logic (`RbSpectatorFill`)
- Spectators receive sim results but don't contribute inputs

## 11. Game Modes

**Driftball (Jakeball)**: Primary mode. Rollback physics, 90Hz sim, goal detection.
**ScrapRun (Deathrun)**: Obstacle course mode. Has its own GameStateManager, team-changer overlaps, finish gate detection.
**Golf**: Stroke/sink detection, golf cup overlap. BallInCup at RVA 0x55E6400.
**Volleyfall (Spleef)**: Break-panel detection (tile overlap when ball hits), floor-fall reset.
**Z Drift**: Mentioned but separate. Ball movement differs. Goal detection added in 2026-11-06.

## 12. Module Slot / Gamemode Loading

- Gamemodes load via UGamemodesManager::AddSlot
- Module slots have: SlotID @0x3F0, DefaultGamemodePath @0x478, LoadedGameMode @0x490 (50451 offsets)
- Empty custom slots (PKR_Custom_Full, Station_Full_1) can have path set + AddSlot re-called
- `-LoadGamemode=<path>` loads a gamemode into a slot at boot
- `-GamemodePos=X,Y,Z` positions the slot
- After async load, `PushSpawnedSlotNetVars()` pushes slot + gamemode netvars for client replication

## 13. Player Authorization Gate

- Background thread checks GET `/v1/server/authorized?id=<orgId>` for each player
- States: 1=authorized, 2=not authorized, 0=unknown (fail-open, retry)
- Grace period for new connections (org field populates ~11s after connect via dashboard login)
- After grace: no org = kick (IP-bypass); org + state 2 = kick; org + state 1 = keep

## 14. District Population Tracking

Districts (EDistrictZone uint8):
- 0: space, 1: driftball, 2: parkour, 3: club, 4: scrap, 5: spine
- 6-7: driftblitz, 8-9: driftball, 10-11: weekly, 12: ctb
- Reported to backend in /update_player_count as `district_populations` JSON map
- Used by station browser's district sort buttons

## 15. Cosmetic System

- `-NoCosmeticSave` disables item storage/restore
- `-CosmeticTestUser=<id>` mock user for testing
- CosmeticCmp_Hook guards against half-loaded cosmetic archetypes with garbage FNames
- Equipped items stored/restored per player

## 16. Command-Line Flags

**Core:**
- `-BackendHost=<host>` `-BackendPort=<n>` Override backend address
- `-ServerName=<name>` Station name in browser
- `-RegisterIp=<ip>` Public IP for registration
- `-DashboardDeploymentId=<id>` Deployment ID
- `-DashboardApiUrl=<url>` `-DashboardApiKey=<key>` Dashboard auth
- `-HxMap=<path>` Open custom map instead of Station Prime

**Physics/Sim:**
- `-SimDelay=N` Input delay frames (default 2, ~22ms at 90Hz)
- `-HoldTarget` Hold sim behind slowest player (disabled by default)
- `-FrameRebase` Epoch alignment (disabled by default)
- `-NoBallTune` Disable ball network tuning
- `-QuietSims` Kill all ball net sends (A/B test)

**Network:**
- `-NoNetScale` Max relevancy regardless of population
- `-NetCrowd=N` Crowd threshold (default 12)
- `-NetCullM=N` Distance cull metres (default 150)
- `-NetBudgetKB=N` Per-client pose budget (default 120)
- `-NetPoseHz=N` Measured pose rate (default 45)
- `-NetRateThrottle` Old population-throttled rate
- `-NetSpeed=N` Bytes/s per connection

**Voice:**
- `-VoipAudible=N` Audible distance
- `-VoipConv=N` Conversational distance
- `-VoipFade=N` Fade intensity
- `-VoipModel=N` Fade model

**Debug:**
- `-HalcyonDiag` Enable diagnostic probes
- `-HalcyonMinimal` Skip optional detectors
- `-ParallelGC` Re-enable parallel GC
- `-NoFNameGuard` Disable FName crash guard
- `-ReapOrphans` Destroy leaked VRPawns
- `-AllowReplaySnapshot` Re-enable replay recording
- `-NoReplayGuard` Disable replay system guard

## 17. Key Stability Fixes (Build 50451)

1. **ArrCopyDrv_Hook**: Sanitizes corrupt array Num field on half-loaded BP archetypes (root cause of multi-minute grind + AV on join)
2. **CosmeticCmp_Hook**: Guards against garbage FName in cosmetic-mesh comparator
3. **FName VEH**: Vectored exception handler catches FName::ToString on garbage names from unseated ball-sim
4. **ServerDispatch null-guard**: Prevents physics tick crash on uninitialized component
5. **PreLogin join-bypass**: Clears "Error initializing server" so joins are accepted
6. **GC guards**: Disable parallel GC + object clusters to prevent background worker crash
7. **ReplayGuard**: Skips dead UA2ReplaySystem post-step (uninitialised CRITICAL_SECTION)
8. **Jakeball lookup null-guard**: Prevents 2nd-player join AV in ballsim player lookup
9. **Ping stamp**: Writes real RTT into FrequentData to prevent client interpolation collapse
10. **Team color stamp**: Writes team colors into replicated data
