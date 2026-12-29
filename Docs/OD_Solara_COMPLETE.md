# OD Solara Complete Server Reference
## Comprehensive Backend Architecture for OrionRemake

> Compiled from full reading of rianfuller3's Solara source (Go port of .NET Halcyon backend).
> Every endpoint, system, constant, and data structure documented.

---

## 1. SERVER ARCHITECTURE (6 Servers)

### 1A. MothershipServer (:90)
**Purpose:** Client authentication, JWT tokens, player data, inventory, progression, tech tree, quest rewards, global bans.

**Key Constants:**
- ENVIRONMENT_ID: `7f3a99dd-5598-4725-98cf-6538d28feb9f`
- TENANT_ID: `f3e9fb19`
- META_APP_ID: `2236834297114138`
- JWT: HS256, 24-hour expiry

**Auth Flow (Quest/Meta):**
1. `POST /v1/auth/quest/begin` with meta_user_id, nonce
2. Client gets Meta attestation (integrity token)
3. `POST /v1/auth/quest/complete` with integrity_token
4. Server validates: package integrity (com.AnotherSaxaphone.GayTwo), app integrity, cert digest, device integrity
5. Returns JWT with claims: sub, did, env, externalService (quest), externalServiceId, tid, nbf, exp, iat

**Auth Hierarchy:** isTrustedServer > isAdmin > isClient > isAuthorized

**Collections:** players, inventory, progression, techtree, grants, questrewards, globalban

### 1B. A2StationDbServer (:78)
**Purpose:** Station-scoped database, board images, server registration, player names, server login.

**Board Images:**
- Upload: Max 8MB, png/jpg/gif/webp
- Served via BOARD_PUBLIC_BASE (default http://209.126.2.136:78)
- Keys: BoardTextureUrl1-14, ShuttlePosterUrl, ShuttleUrl4/5/6
- AllBoardImageKeys = BoardTextureUrl1-14 + ShuttlePosterUrl + ShuttleUrl4-6

**Server Login:** Game servers register on startup, get deployment-scoped tokens.

### 1C. AresDashboardServer (:8080)
**Purpose:** Dashboard web UI, station management, deployments, events, bans, roles, spectator, telemetry, GAIA, notifications, netvars, match results, mutes.

**Dashboard Auth:**
- API key: HMAC-HS256 with signing key "astra-api-key-secret"
- SSO: Meta/Oculus via auth.oculus.com, org ID 1458804674917108
- Scoped tokens: 22 permission types, SHA-256 hashed, prefix "sdt1_"

**22 Scoped Token Permissions:**
fleets.view, stats.read, users.read, users.ban, users.mute, users.inventory, catalog.read, stations.read, stations.config, stations.manage, stations.delete, stations.events, stations.roles, stations.gaia, stations.notify, spec.read, spec.write, drafters.read, drafters.write, sessions.read, sessions.write

### 1D. EosGatewayServer (:50/:80)
**Purpose:** Epic Online Services gateway, sessions, lobbies, player data storage, presence, TURN relay.

**Player Data Storage:**
- Flat disk: `playerdata/{deploymentId}/{productUserId}/{filename}`
- Presigned URLs point back to gateway's /data/ endpoints
- MD5 hash validation, path traversal protection

**TURN Relay:** WebRTC TURN credentials for voice/networking.

### 1E. HalcyonSocketServer (:9095/:9100)
**Purpose:** Game server process management (watchdog), spin-up, agent hub, server identity.

**:9095 Control Surface (admin-only):**
- GET /watchdog (server status)
- POST /spinup (launch game server)
- POST /watchdog/retire (retire deployment)
- POST /watchdog/resume (resume deployment)
- Auth: x-dashboard-key or x-api-key (ServerMasterKey)

**Spin-Up Validation:**
- Map: `[A-Za-z0-9_./-]{1,128}`, no ".."
- Region: `[A-Za-z0-9_-]{1,32}`
- Box: `[A-Za-z0-9_.-]{1,64}`
- Name: `[\p{L}\p{N} _.,'!?&()#:+-]{1,64}`
- Args: max 32, max 2048 chars total
- Denied flags: execcmds, exec, dpcvars, cvarsini, run, abslog, userdir, serverapikey, dashboardapikey, dashboarddeploymentid, registerip, backendhost, backendport, mothershiphost, mothershipport, dashboardapiurl

**:9100 Agent Hub:**
- Agent authentication: tokens or IP allowlist (SOLARA_AGENT_ALLOWED_IPS)
- SOLARA_REQUIRE_AGENT_AUTH=1 mode
- Box name hijack prevention
- Max 64KB line, max 4096 tracked launches
- Heartbeat re-validates tokens

**Watchdog Row Data:**
deployment_id, name, box, pid, players, uptime_minutes, last_heartbeat, dispatch_age_ms, tick_age_ms, verdict, restarts, last_restart, retired, retired_reason

### 1F. EosWsServer (:80 WS)
**Purpose:** WebSocket notifications using STOMP 1.2 protocol.
- 30s heartbeat
- Commands: CONNECT, SUBSCRIBE, UNSUBSCRIBE, SEND, DISCONNECT
- Session-based, tracks all frames for WS client monitor

---

## 2. AUTHENTICATION & SECURITY

### 2A. JWT Structure
```
Algorithm: HS256
Expiry: 24 hours
Claims: {
  sub: <player_id>,
  did: <device_id>,
  env: "7f3a99dd-5598-4725-98cf-6538d28feb9f",
  externalService: "quest",
  externalServiceId: <meta_user_id>,
  tid: "f3e9fb19",
  nbf: <not_before>,
  exp: <expiry>,
  iat: <issued_at>
}
```

### 2B. Celestial Anticheat
- Library: libmidnight.so
- IP-based trust: 2 hours
- JWT: HS256 for client tokens
- Modes: off, log, enforce
- OBB SHA256 validation for file integrity

### 2C. Per-Server Identity (SERVER_IDENTITY)
- Each game server gets unique token from Mothership
- SOLARA_REQUIRE_SERVER_TOKENS=1 for strict mode
- Compat mode: static SERVER_API_KEY fallback

### 2D. Dashboard Hardening
- Admin key via x-dashboard-key header
- DASHBOARD_ADMIN_KEY env var
- Constant-time comparison for all key checks
- Scoped dashboard tokens (sdt1_ prefix) for granular permissions

---

## 3. GAME SYSTEMS

### 3A. Inventory System
**Encoding:** base64 of (each byte - 1) JSON blob
**Currencies:**
- HardCurrencyDriftium (Driftium, primary)
- HardCurrencyTechPoints (Hypercubes)
- HardCurrencyJoules

**Storefront Categories:**
1. IAP (real money purchases)
2. Alacarte (in-game currency, 800 Driftium each)
3. DriftiumPacks
4. HypercubePacks

**IAP Meta SKUs:**
- driftium_1000, driftium_2200, driftium_5000, driftium_11000
- hypercubes_200, hypercubes_440, hypercubes_1000, hypercubes_2200
- bundle_klaus_breaker

### 3B. Tech Tree (Mainframe/Upgrade Hive)
**Socket Costs:**
- Level 1: 100 Hypercubes
- Level 2: 250 Hypercubes
- Level 3: 500 Hypercubes
- PVP: 500 Hypercubes

### 3C. Ranked System
**Tiers:** Scrap / Bronze / Silver / Gold / Crystal / Stellar

### 3D. Match Results
- Game servers POST results with slot_id, teams, players, duration
- Winner algorithm: most goals > most rounds > draw (-1)
- Keeps 500 results per station
- Seq-based polling for new results

### 3E. Progression
- Build 50451: stub returning empty arrays (original track definitions unavailable)
- Routes: /v1/progression/client, /v1/progression-tree/client

---

## 4. DASHBOARD SYSTEMS

### 4A. Station Management
- Full CRUD for stations
- Station config with key-value pairs
- Netvar overrides under "nv." prefix in station config
- Station members with role assignments

### 4B. Deployment Management
- Spin-up, retire, resume game servers
- Watchdog monitoring with heartbeats
- Dispatch age and tick age tracking
- Auto-restart with max restart count

### 4C. GAIA Announcer System
- Game servers report loaded Wwise events
- Dashboard queues plays fleet-wide
- Max 20 events per deployment queue
- Events persisted to database
- Re-report signal: "!report"

### 4D. Notification System
- Custom text notifications to players
- Game servers report connected players (stale after 2 min)
- Max 20 queue per deployment
- Max 400 character messages
- Fleet-wide distribution

### 4E. Netvar Override System
**Format:**
```
v=<SHA1 hash>
module	<SlotID|*>	<Variable>	<value>
world		<path>	<value>
```
- Written atomically per deployment to `netvar_overrides/<deploymentId>.txt`
- `_latest.txt` for most recent online deployment's station
- Station config keys: `nv.module.<SlotID|*>.<Variable>`, `nv.world.<path>`
- Board/sign images auto-forwarded as world netvars (workaround for 50451 stale RVAs)

### 4F. Netvar Dump Store
- Game servers dump full netvar state (~1.6MB "netvars" and "state")
- In-memory per deployment, persisted to disk at most once per minute
- Directory: `netvar_dumps/<deployment>.<type>.json`
- Used for debugging/monitoring

### 4G. Title Data Editor
**Known Keys:**
- motd (message of the day)
- credits
- StationBrowserFlair (JSON)
- VoipSettings (JSON: SsrTriggerPercentage)
- BoardTextureUrl1, BoardTextureUrl2, BoardTextureUrl7-14
- ShuttlePosterUrl
- ShuttleUrl4, ShuttleUrl5, ShuttleUrl6
- Max 64KB values per key

### 4H. Fleet System
- Fleet live window: 3 minutes (heartbeat timeout)
- Lists every live deployment within window
- Used by GAIA, notifications, netvars

---

## 5. MODERATION SYSTEMS

### 5A. Bans
- Per-station bans with expiration
- Global bans: BanPermanentMinutes = 52,560,000 (100 years)
- 3-second cache refresh for global ban checks
- Error code 40301 for banned players
- Ban export resolves across linked accounts (LiftBans)
- Dashboard: GET/POST /api/bans, game bans separate from station bans

### 5B. Mutes
- Voice mute system: permanent (0 min) or timed
- Game servers enforce via `GET /v1/deployments/{id}/mutes` (poll every 5s)
- Format: `<player_id>\t<seconds_left>\t<reason>` per line
- Reason stored in separate Solara-only collection
- Dashboard: GET/POST /api/mutes, POST /api/mutes/{player_id}/unmute

### 5C. Roles & Permissions
- Per-station role system
- Global permissions (role on station "global" with prefix "__global_perms__")
- Max 200 permissions per user
- Role assignment via dashboard

---

## 6. INFRASTRUCTURE

### 6A. Azure Deployment
| Machine | Address | Role |
|---------|---------|------|
| Hub `halcyon-hub` (Ubuntu) | 20.55.26.98 (pub), 10.10.1.4 (priv) | Solara backend, dashboard, file server on 10.10.1.4:8000 |
| Game box 1 `halcyon-game1` (Win) | 20.55.48.184 (pub), 10.10.1.10 (priv) | agent win-gamebox-1 |
| Game box 2 `halcyon-game2` (Win) | 20.83.58.255 (pub), 10.20.1.10 (priv) | agent win-gamebox-2 |

**DLL Injection:** HalcyonA2.dll injected into Unreal game server processes via agent.

### 6B. Database
- Solara: bbolt (Go port of LiteDB)
- Files: production.solara.db + .meta sidecar
- Encrypted: AES-256-GCM with PRODUCTION_DB_PASSWORD
- 22 storage collections

### 6C. Snapshots
- Point-in-time bbolt copies
- Schedule: startup + every 6 hours
- Retention: 28 snapshots default
- Files: db copy, .meta sidecar, sessions.json, lobbies.json, manifest.json
- Encrypted snapshots stay encrypted

### 6D. Sandbox Proxy
- Read-through cache for Axiom's S3 bucket (a2-sandboxprojects.s3.us-east-2.amazonaws.com)
- Game server's libcurl can't verify Amazon's current cert
- DLL rewrites URLs to station backend
- Cached under sandbox_cache/

### 6E. Data Migration
- LiteDB 5.0.21 to Solara (bbolt)
- Same collection names, document names, _id ObjectIds
- Export via .NET tool, import via solara CLI
- Read-only on original files

---

## 7. SPECEDIT SYSTEM (9324 lines, specedit.h)

### 7A. Overview
C++ header implementing the spec editor and Luau behavior system field probing for the game client/server. Build-specific offsets for memory manipulation.

### 7B. Key Features
- Runtime memory offset system for different game builds
- Luau script field probing for behavior customization
- Spec editor UI for real-time game parameter tweaking
- Build-specific constants (offsets change per build number)
- Integration with Unreal Engine's reflection system

---

## 8. ALL 282 ENDPOINTS (by server)

### MothershipServer (:90)
Auth:
- POST /v1/auth/quest/begin
- POST /v1/auth/quest/complete
- POST /v1/auth/steam/begin
- POST /v1/auth/steam/complete
- POST /v1/auth/token/refresh

Player Data:
- GET /v1/users/{id}
- PUT /v1/users/{id}
- GET /v1/users/{id}/inventory
- PUT /v1/users/{id}/inventory
- GET /v1/users/{id}/currency
- POST /v1/users/{id}/currency/add
- POST /v1/users/{id}/currency/subtract

Progression:
- GET /v1/progression/client
- GET /v1/progression-tree/client
- GET /v1/users/{id}/progression
- PUT /v1/users/{id}/progression
- GET /v1/users/{id}/techtree
- PUT /v1/users/{id}/techtree

Commerce:
- GET /v1/storefront/client
- POST /v1/commerce/purchase
- POST /v1/commerce/iap/validate
- POST /v1/commerce/iap/consume

Grants:
- GET /v1/users/{id}/grants
- POST /v1/users/{id}/grants

Server Login:
- POST /v1/server/login

Global Ban:
- GET /v1/globalban/{id}
- POST /v1/globalban
- DELETE /v1/globalban/{id}

Misc:
- GET /v1/questauth/appid
- GET /health

### A2StationDbServer (:78)
- Station database CRUD
- Board image upload/serve
- Player name management
- Server registration

### AresDashboardServer (:8080)
Stations:
- GET /api/stations
- POST /api/stations
- GET /api/stations/{id}
- PUT /api/stations/{id}
- DELETE /api/stations/{id}
- GET /api/stations/{id}/config
- PUT /api/stations/{id}/config
- POST /api/stations/{id}/spinup

Deployments:
- GET /api/deployments
- GET /api/deployments/{id}
- POST /api/deployments/{id}/retire
- POST /api/deployments/{id}/resume

Events:
- GET /api/stations/{id}/events
- POST /api/stations/{id}/events

Bans:
- GET /api/bans
- POST /api/bans
- DELETE /api/bans/{id}
- GET /api/stations/{id}/bans

Mutes:
- GET /api/mutes
- POST /api/mutes
- POST /api/mutes/{player_id}/unmute

Roles:
- GET /api/stations/{id}/roles
- POST /api/stations/{id}/roles
- PUT /api/stations/{id}/roles/{role_id}
- DELETE /api/stations/{id}/roles/{role_id}
- POST /api/stations/{id}/roles/{role_id}/assign
- POST /api/stations/{id}/roles/{role_id}/unassign

GAIA:
- GET /api/stations/{id}/gaia
- POST /api/stations/{id}/gaia/play
- DELETE /api/stations/{id}/gaia/{event_id}

Notifications:
- POST /api/notifications/send

Users:
- GET /api/users/search
- GET /api/users/{id}/permissions

Match Results:
- POST /v1/match/results (from game servers)
- GET /api/match/results

Title Data:
- GET /api/titledata
- PUT /api/titledata/{key}

Netvars:
- GET /api/netvars/dumps
- GET /api/netvars/dumps/{deployment_id}/{type}

Telemetry:
- GET /api/telemetry

Scoped Tokens:
- GET /api/tokens
- POST /api/tokens
- DELETE /api/tokens/{id}

Dashboard SSO:
- GET /auth/meta/begin
- GET /auth/meta/callback

### EosGatewayServer (:50/:80)
Sessions:
- POST /sessions
- GET /sessions/{id}
- PUT /sessions/{id}
- DELETE /sessions/{id}

Lobbies:
- POST /lobbies
- GET /lobbies/{id}
- PUT /lobbies/{id}
- DELETE /lobbies/{id}

Player Data:
- GET /data/{deployment}/{user}/{file}
- PUT /data/{deployment}/{user}/{file}
- DELETE /data/{deployment}/{user}/{file}

Presence:
- POST /presence/{user}
- GET /presence/{user}

TURN:
- GET /turn/credentials

### HalcyonSocketServer (:9095/:9100)
Control (:9095):
- GET /watchdog
- POST /spinup
- POST /watchdog/retire
- POST /watchdog/resume
- GET /agents

Agent Hub (:9100):
- TCP line protocol for game server agents
- Heartbeat, launch tracking, box registration

---

## 9. ITEM CATALOG (609 items, build 50451)

Stored in OD_ItemCatalog_50451.tsv. Categories include:
- Chassis (robot bodies)
- Visors (face plates)
- Stickers (decals)
- Goal Explosions
- Boost Trails
- Emotes
- Banners
- Titles
- Currencies

---

## 10. KEY SECRETS (DO NOT COMMIT)

| Name | Purpose |
|------|---------|
| JWT_SECRET | HS256 JWT signing |
| META_APP_SECRET | Meta platform attestation |
| AUTOMATION_KEY | Mothership automation |
| SERVER_API_KEY | Legacy server auth fallback |
| ServerMasterKey | HalcyonSocket admin |
| QUEST_APP_SECRET | Quest auth validation |
| TURN_SECRET | WebRTC TURN credentials |
| RTC_API_KEY / RTC_API_SECRET | Real-time communication |
| PRODUCTION_DB_PASSWORD | Database encryption |
| DASHBOARD_ADMIN_KEY | Dashboard admin access |

Dashboard API signing key: "astra-api-key-secret" (HMAC-HS256)

---

## 11. DATA FORMATS

### Netvar Override File
```
v=<SHA1 uppercase hex>
module	<SlotID|*>	<Variable>	<value>
world		<path>	<value>
```

### Match Result POST
```json
{
  "slot_id": "string",
  "teams": [...],
  "players": [...],
  "duration": 300
}
```
Winner: most goals > most rounds > draw (-1)

### Mute Poll Response
```
<player_id>\t<seconds_left>\t<reason>
```
Per line, game servers poll every 5 seconds.

### Inventory Encoding
base64(each_byte_minus_1(json_blob))

---

## 12. WHAT THIS MEANS FOR OUR REMAKE

### What We Copy Exactly:
1. All 609 items from catalog
2. Ranked tiers: Scrap/Bronze/Silver/Gold/Crystal/Stellar
3. Match result algorithm (goals > rounds > draw)
4. Driftium/Hypercube/Joule currencies
5. Tech tree socket costs (100/250/500/500)
6. Storefront categories and pricing (Alacarte at 800 Driftium)
7. Name colors: staff-only role-based (white/green/yellow/red/blue)
8. Auth flow structure (Meta attestation, JWT)
9. Board image system
10. GAIA announcer integration

### What We Adapt:
1. Our Meta App ID: 1532012226671580 (not theirs: 2236834297114138)
2. Our package: com.nullmeridian.compbuild (not com.AnotherSaxaphone.GayTwo)
3. Our server.py replaces all 6 Go servers as a single Python backend
4. Our dashboard.html replaces the web/dashboard/ frontend
5. BBolt/LiteDB replaced with our storage (SQLite or similar)
6. No DLL injection needed (we build from source in UE5)

### What We Skip:
1. Sandbox proxy (S3 cache for Axiom content)
2. PAK editor (we build from UE5 source)
3. DLL injection deployment pipeline
4. LiteDB migration tools
5. .NET porting infrastructure (internal/ plumbing)
6. Snapshot system (we use standard backups)
7. District populations (comp build is Driftball only)
8. Drafter permissions (spec editor specific)

---

## 13. BALL SIMULATION (Driftball Physics)

> From ballsim-snapping-handoff.md (20KB agent notes). Critical for our remake.

### 13A. Core Simulation Constants
- **Sim tick rate:** Fixed 90 Hz (0.011112 seconds per frame)
- **Max steps per engine tick:** 20
- **Frame accumulator:** offset +0x338, frame counter at +0x340
- **Input rejection:** inputs >100 frames from server frame are rejected
- **Correction history window:** 20 frames
- **Player correction threshold:** 1 cm
- **Ball angle correction threshold:** 0.1

### 13B. Client-Server Flow
1. Client stamps inputs on its own clock
2. Server applies frame rebase: `want = serverF + 2 - clientLast` (2-frame / 22ms buffer)
3. Server simulates at 90 Hz with accumulated dt
4. If input arrives late (after frame simulated), server used guessed input
5. Correction check compares client-reported vs server state
6. Mismatch > threshold = snap correction sent to all players in sim

### 13C. Input Relay System
- `RBFWD`: forwards each player's rebased inputs to other seated players
- Relays to players within 80m (or same sim when sim ID is known)
- Unreliable RPC, busy server drops these (leads to snapping under load)

### 13D. Ball Push (Spectator)
- `RbBallPush`: copies sim ball state onto spectator Discs actors
- Results sender runs up to once per engine tick (deduplicated to ~90/s)

### 13E. Known Issues from OD
- Fixed 2-frame lead insufficient for Quest Wi-Fi jitter
- More players = more late inputs per second = more corrections/snaps
- Iris spam: ~720/s failed ball reference resolves at 40 players
- Duplicate sim-results sends clog unreliable channel
- Cross-match input relay when multiple matches run simultaneously

### 13F. For Our Remake
- Target 90 Hz fixed sim rate
- Use adaptive lead instead of fixed 2-frame (monitor late inputs, bump lead 1-2 frames)
- Consider 22284-style pacing: cap accumulator by slowest player's newest input
- Deduplicate sim results sends (one per sim frame, not per engine tick)
- Key input relay by sim ID, not proximity

---

## 14. VOIP (Vivox Integration)

- **Provider:** Vivox (mt2p.vivox.com for 50451)
- **Issuer:** 20066-a2-61679-udash
- **Server:** https://mt2p.www.vivox.com/api2
- **Login token:** HS256 JWT with "f" claim fix (client build has empty stubs)
- **Channel/User URIs:** built by DLL since client stubs are empty
- **For our remake:** Use Meta Platform VoIP or implement Vivox with our own account

---

## 15. LIVE EVENTS (Erebus Protocol Reference)

- **System:** GAIA announcer + DLL director + custom maps
- **Event structure:** Teaser phase > GAIA broadcast > Show (level sequence) > Objectives > Finale
- **Show delivery:** LevelSequenceActor with replicated state
- **Director:** Server-side C++ (erebus_director.inc), gates/chains
- **Objectives:** Server-authoritative, touch/hold/collect mechanics
- **Custom maps:** Cook with -iostore -VersionCookedContent, IoStore format
- **VFX:** A2's own mesh+material BPs (no Niagara in A2)
- **Audio:** UE audio mixer alongside Wwise, OGG/OPUS/BINKA decoders
- **Replication:** BP_ErebusRepMesh/RepText for objectives, doors via state sequences
- **Client teleport:** AVRPawn::Client_TeleportPawnWithLoading (server RPC)

---

*Last updated: 2026-12-29*
*Source: Solara-main (rianfuller3@gmail.com Google Drive)*
*Files read: 60+ Go source files, 9324-line specedit.h, 5 TSV data files, 7 markdown docs*
