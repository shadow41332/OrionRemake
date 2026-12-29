# OD SpecEdit Reference (from specedit.h, 9324 lines)
## Game Server DLL - Spec Editor / Level Editor System

**Source:** rianfuller3's Solara repo, Server/specedit.h (504KB)
**Build targets:** 22284, 47031, 50451

---

## Architecture Overview

The Spec Editor is a **server-side level editor** injected into the OD game server DLL.
Editor commands are tunneled over `ALevelEditorPawn::Server_AttemptLockObject` RPC
(and also `AVRPlayerController::Server_SetVivoxParticipantID` as a second transport).
Commands use the `SE|` prefix to distinguish from genuine lock requests.

### Security Model (5 Fences)
1. **OFF by default** - requires `-SpecEdit` flag (50451: on by default, `-NoSpecEdit` to disable)
2. **Dashboard Drafter grants** - scoped per deployment, polled every 10s from backend
3. **Only LE_ prefixed classes** (level editor prefabs) can be spawned/edited
4. **Transform/delete restricted** to editor-spawned actors only
5. **Rate limited** to 60 commands/second, bounded to 1024 bytes

### Two Transports
- `Server_AttemptLockObject` on `ALevelEditorPawn` (the editor pawn path)
- `Server_SetVivoxParticipantID` on `AVRPlayerController` (normal path, since every client has a controller)
- Real Vivox IDs never start with "SE|", so voice keeps working

---

## Build-Specific Memory Offsets

### AActor::RootComponent
- Build 22284: `0x1A8`
- Build 47031/50451: `0x1C8`

### USceneComponent::ComponentToWorld
- Build 22284/47031: `0x1D0`
- Build 50451: `0x1E0`

### Object-Node Child Containers (50451 offset -96 from 47031)
- serverData: `456`
- gameData: `464`
- outgoingConnections: `512`
- references: `520`

### ADiscEntity::Spawner
- Build 22284: `0x328`
- Build 47031: `0x418`
- Build 50451: `0x428`

### ULuauBehavior vtable slots (50451)
- ADDPROPS: slot 206
- FILLDATA: slot 205

### TicketManager
- Located at `slot + 0x488`
- MaxTeamSizes at `TM + 0x3E8` (50451) or `slot + 0x428` (older)
- VerifiedTicketHolders at `TM + 0x3A0`
- Dirty flag at `TM + 0x3B0`

### Player Identity
- AVRPlayerController org-scoped ID: `+0x960` (50451) or `+0xA30` (47031)
- APawn::Controller: `+0x2E8`
- PlayerQuestComponent: `PC + 0xCD8` (50451) or `Pawn + 0x1E70` (22284)

---

## Sandbox Object System

### SbOwned Structure
Each editor-placed object is tracked with:
- `idx` - unique sandbox index (GUID format)
- `uniqueId` - the prefab/catalogue entry name
- `cls` - UE class name
- `path` - palette path for reload
- `loc[3], rot[3], scl[3]` - transform
- `lgm` - hosting LoadedGameMode
- `level` - which saved level it belongs to
- `scripts` - attached Luau scripts (name, source pairs)
- `refs` - script slot references (script, slot, targetIdx, key)
- `props` - offline Properties values
- `data` - Game data edits (path, kind, value triples)

### Sandbox Spawn Pipeline
1. Resolve class from path (LE_ prefix check, /Game/ path only)
2. Check for known crashers (A2KinematicsSync, LuauBlueprintComponent)
3. If sandbox mode: spawn through game's object system (SeSandboxSpawn)
4. If plain mode: BeginDeferredActorSpawnFromClass + FinishSpawningActor
5. Enable replication (SetReplicates, SetReplicateMovement)
6. Force net update for all connected clients

### Collision Stand-ins (Proxy System)
Editor objects need collision proxies because:
- Quest clients need visible collision for placed objects
- PhysicalComponent doesn't auto-enable collision
- Proxies are dirty-marked and rebuilt when objects change

---

## Luau Scripting System

### Halcyon API (injected into every Luau script)
```lua
Halcyon.isGameMode()          -- bool: is this a game mode?
Halcyon.name()                -- string: mode name
Halcyon.state()               -- "none"|"idle"|"countdown"|"running"|"ended"
Halcyon.isRunning()           -- bool
Halcyon.round()               -- number
Halcyon.timeLeft()            -- number (seconds)
Halcyon.teams()               -- number of teams
Halcyon.teamName(team)        -- string
Halcyon.teamSize(team)        -- current players on team
Halcyon.teamMax(team)         -- max players
Halcyon.score(team)           -- current score
Halcyon.roundsWon(team)       -- rounds won
Halcyon.players()             -- total players
Halcyon.winner()              -- winning team number
Halcyon.setting(key)          -- game mode setting value
Halcyon.settingNumber(key)    -- same as number

-- Actions (server-side):
Halcyon.startRound()          -- start a round
Halcyon.ringStart()           -- ball carried into start ring
Halcyon.startNow()            -- skip countdown
Halcyon.endRound(winner?)     -- end round (optional winner)
Halcyon.resetGame()           -- full reset
Halcyon.resetBalls()          -- reset all balls to spawners
Halcyon.addScore(team, amt?)  -- add points
Halcyon.goal(team, amt?, key?)-- goal scored (de-duped by key)
Halcyon.setScore(team, val)   -- set score directly
Halcyon.setCustom(key, val)   -- set custom setting
Halcyon.setText(name, val)    -- set text template value

-- Callbacks (0.2s poll):
Halcyon.onStateChanged(fn)    -- (newState, oldState)
Halcyon.onTeamChanged(fn)     -- (team, newSize, oldSize)
Halcyon.onScoreChanged(fn)    -- (team, newScore, oldScore)
Halcyon.onTimeChanged(fn)     -- (timeLeft)
```

### Script Safety
- Type annotations that aren't properties (number, string, boolean, *Component) are stripped
- Prevents crashes from unsupported types in the property system
- Scripts get a safety guard appended (`kSeLuauGuard`)
- Scripts are sanitized before storage (SeLuauSanitize)

### Script Slots (Object References)
- Scripts declare typed slots: `local Target: PhysicalComponent = nil`
- Wired by dragging objects onto slots in the editor
- Stored as references/<script> blobs with GUID-based targeting
- Target must be in same gamemode slot (auto-moved if not)

---

## Game Mode Fabricator

### Game Mode Structure (SeGameMode)
- `id` - unique identifier (e.g. "HalcyonMode1")
- `name` - display name (max 32 chars)
- `nTeams` - 1 to 8 teams
- `teamMax[8]` - max players per team (1-64 each)
- `teamName[8]` - default: Blue, Red, Green, Yellow, Purple, Orange, Pink, White
- `settings` - key-value config map
- `state` - idle/countdown/running/ended
- `score[8], wins[8], teamSize[8]`
- `round, winner, timeLeft`

### Game Mode Defaults
| Setting | Default | Description |
|---------|---------|-------------|
| start_mode | manual | manual / button / auto |
| min_players | 1 | per team, for auto start |
| countdown | 5 | seconds before round |
| round_time | 180 | seconds (0 = no limit) |
| score_to_win | 0 | 0 = none |
| end_delay | 10 | seconds result shows |
| auto_restart | 0 | 1 = auto restarts after round |
| stop_when_empty | 1 | end round when all teams empty |
| reset_after_goal | 1 | ball returns to spawner after goal |
| script_flow | 0 | 1 = script controls kickoffs/goals/clock |

### Game Mode Box Size
Half-size: `3881 x 4733 x 950 cm` (~78 x 95 x 19 meters)

### State Machine
```
idle -> countdown -> running -> ended -> idle
         |                        |
         v (auto, not enough)     v (auto_restart)
        idle                     idle
```

### Ball System
- Ball spawners have "ball" role in mode settings
- Balls are spawned/reset by SERVER only (client spawns cause "failed to resolve clientassigned ref")
- Ball is FROZEN after spawn/reset until UnFreeze is called
- Ball size = 1 / spawner scale (server must match client size)
- Ball scale does NOT replicate (each machine sizes its own copy)
- Ball carry: swept steps, 4/sec, game-aware (lets go if game moves ball)
- Goal de-duplication: same key ignored within 2.5s

### Ball Sim Seating
- Players on a mode's teams are "seated" in the ball sim
- Removing ball while players are seated crashes clients
- Must unseat players (GetTicketManagerAndClearTeam) before removing ball objects
- 1.5s delay after unseat for clients to tear down their sims
- bUseRollbackNetcode flag must be on for ball sim to work

---

## Saved Levels System

### Level Format (plain text, tab-separated)
```
L	<name>	1                                    -- header
O	<n>	S	<uniqueId>	<cls>	<path>	<loc>	<rot>	<scl>  -- sandbox object
O	<n>	P	-	<cls>	<path>	<loc>	<rot>	<scl>          -- plain object
D	<n>	<path>	<kind>	<value>                    -- data edit
E	<n>	<path>	<value>                            -- property edit
X	<n>	<script name>	<hex source>               -- Luau script
W	<from>	<script>	<slot>	<target>	<key>        -- script wiring
Q	<id>	<title>	<glyph>	<rep>	<desc>	<radius>	<time>	<steps>	<children>  -- quest
R	<questRef>	<duration>	<threshold>	<at>	<button>	<coins>  -- coin run
G	<id>	<name>	<at>	<teams>	<names>	<maxes>	<settings hex>  -- game mode
```

### Level I/O
- Backend polling every 15s for desired levels
- Save: PUT /v1/spec/levels/<name>
- Load: GET /v1/spec/levels/<name>
- Status: POST /v1/spec/status?deployment=<id>
- Boot: POST /v1/spec/boot?deployment=<id>
- Local .a2level files: same format, importable/exportable

### Level Security
- Global Drafter role required for shared level library changes
- Station Drafters can edit, export and import locally

---

## Text Template System
- Text objects use `{variable}` templates
- Scripts set values via `Gamemode:broadcastEventString(name, value)`
- Server fills templates and writes results through synced Game data
- 0.2s poll for changes, max 200 objects updated per tick
- Mode values auto-published as `{modeName.key}` templates

---

## Editor Camera Markers
- Each editor gets a floating cube (BP_LevelEditor_Pawn)
- Camera position reported via SE|CAMPOS at ~8/s
- Markers expire 20s after last report
- Editor hides their own marker (SetOwner to their controller)

---

## Player Join Handling
- When player joins: ticket managers stop replicating
- Module slots push netvars at 2s, 5s, 9s after join
- Ticket managers resume replicating at 12s
- Prevents crash in OnRep_VerifiedTicketHolders (AV 0x300/0x744)

---

## Key Constants
- `kBackendHost` / `kBackendPort` - backend server for level storage
- `kServerApiKey` - server authentication key
- Max game modes per server: 12
- Max commands/second: 60
- Max command size: 1024 bytes
- Level import max: 4MB

---

## Editor Commands (SE| protocol)
| Command | Args | Description |
|---------|------|-------------|
| SPAWN | path, loc, rot[, scl] | Place an object |
| XFORM | ident, loc, rot, scl | Move/rotate/scale |
| DELETE | ident | Remove an object |
| SBSET | ident, path, kind, value | Set Game data |
| PROP | ident, path, value | Set property |
| LUAU | ident, scriptName | Attach Luau script |
| LUAUDEL | ident, script | Remove script |
| LUAUREF | ident, script, slot, type, target | Wire script slot |
| LUAUPART | name, hex | Script source chunk |
| LUAUSRC | name | Script updated (rebuild all) |
| LVSAVE | name | Save level to backend |
| LVLOAD | name | Load level |
| LVUNLOAD | name | Unload level |
| LVLIST | | List saved levels |
| LVEXPORT | name | Export level to editor |
| LVIMPORT | name, mode | Import level file |
| LVCLOSE | name | Close editor's scene |
| GMNEW | name, loc, teams, maxes, names | Create game mode |
| GMSET | id, key, value | Set mode setting |
| GMCTL | id, action | Control mode (start/stop/reset) |
| GMDEL | id | Delete game mode |
| GMLIST | | List game modes |
| GMTEAM | id, team, loc[, yaw] | Place team changer |
| CAMPOS | loc, rot | Update editor camera |
| OWNLOCK | ident, on/off | Lock/unlock object |
| SBDUP | ident, loc, rot, scl | Duplicate object |
| BALLPUT | ident, loc, seconds | Carry ball to point |
| COINRUN | ... | Create coin run |
| QUEST | ... | Create quest |
