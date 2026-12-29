# Solara Mothership Complete Reference
## Extracted from rianfuller3's Go port of OD's Halcyon backend

---

## Architecture Overview
Solara is a Go port of OD's original .NET 6 Halcyon Mothership backend.

### 6-Server Architecture (Boot Order)
1. **A2StationDb** :78 (station database, game server registration, player counts)
2. **AresDashboard** :8080 (admin dashboard, Meta SSO, station/fleet management)
3. **Mothership** :90 (main API: auth, inventory, commerce, matchmaking)
4. **EosGateway** :50 (EOS SDK relay)
5. **EosWs** :80 (EOS WebSocket: STOMP notifications + lobby matchmaking)
6. **HalcyonSocket** :9095 HTTP + :9100 TCP (game server allocator + agent hub)

### Key Constants
- **Environment ID:** 7f3a99dd-5598-4725-98cf-6538d28feb9f
- **Tenant ID:** f3e9fb19
- **Meta App ID:** 2236834297114138 (Halcyon's, not ours)
- **Expected Package:** com.AnotherSaxaphone.GayTwo
- **Expected Cert SHA:** db0b8c3dffbe2aa9ce36b5bdd83884052d26e685c2d372befabffbb2d88a846a

### Azure Infrastructure (OD's deployment)
- Hub `halcyon-hub` (Ubuntu): Solara backend + dashboard + file dist server
- Game box 1 `halcyon-game1` (Windows): agent `win-gamebox-1`
- Game box 2 `halcyon-game2` (Windows): agent `win-gamebox-2`
- DLL: `C:\Halcyon\HalcyonA2.dll` (injected by agent ~60s after process start)
- All servers run: `-SpecEdit -SpecEditSandbox -ServerName=Halcyon`
- Build: `MSBuild.exe HalcyonA2.vcxproj -p:GameBuild=50451 -p:Configuration=Release -p:Platform=x64`

## Authentication

### Quest Auth (2-step)
1. `POST /v2/player/client/auth/begin/QUEST` - Client sends UserId, server returns AttestationNonce
2. `POST /v2/player/client/auth/complete/QUEST` - Client sends UserId + AttestationToken + MetaNonce
   - Server verifies via graph.oculus.com Meta attestation
   - Celestial anticheat gate BEFORE graph call
   - Tamper checks: package_id, app_integrity (StoreRecognized), cert_digest, device_integrity
   - On tamper: 7-day device ban
   - Issues JWT: sub=playerId, did=newId, env=ENVIRONMENT_ID, externalService="QUEST", externalServiceId=userId, tid=TENANT_ID, exp=1hr

### Rift Auth (single step)
- Fixed IDs: RIFT_EXTERNAL_ID="4649330831842445", RIFT_ORG_SCOPED_ID="4322323827863641"
- All PC players share ONE player record (Solara fixed by keying on actual UserId)

### Steam Auth (2-step)
- BeginSteamAuth returns nonce, CompleteSteamAuth accepts Nonce+SteamTicket
- Currently hardcoded steamId

### JWT Format
- HS256 signed, base64url encoded
- Fields: sub (playerId), did (deviceId), env, externalService, externalServiceId, tid, exp (1hr)
- Session JWTs: 24hr expiry
- Dashboard sessions: 12hr

### Server Auth
- `isTrustedServer`: checks server token OR x-server-api-key (static key, being deprecated)
- `isAdmin`: checks server key OR automation key
- `isClient`: checks valid JWT
- Per-server identity tokens (serverid_auth.go) replacing static API key

## Celestial Anticheat
- libmidnight.so calls POST /v1/celestial/token with X-Celestial-IP header
- Server validates OBB hash against SOLARA_CELESTIAL_OBB_SHA256 allowlist
- Marks IP trusted for 2 hours
- Issues HS256 JWT
- Quest login checks IP trust via celestialGate
- Modes: off / log / enforce (default: enforce)

## Inventory System
- Full catalogue allowlist: 3 Meta account IDs (28147570424869138, 27955102177488739, 28327711050183927)
- Allowlisted users get ALL items + currencies at 1,000,000
- Non-allowlisted users get only owned items + currencies at 0
- Equipped items: base64 blob, each byte stored +1
- Currency aliases: HardCurrencyTechPoints = TechPoints (for tech tree pods)
- StableId via SHA1 hash
- GetInventoryClient returns QUEST platform with entitlements
- Results is OBJECT keyed by platform, NOT array

## Commerce / Purchases
- ClientPurchase validates offer, checks if real-money (refuses with PlatformPurchaseRequired) or Driftium
- a2ApplyPurchase charges debits/grants credits with mutex lock
- Changes response is OBJECT keyed by in_game_id (not array)
- currencyBalance: stored quantity, then allowlisted default, then 0

## In-App Purchases (Meta Store)
- Real-money SKUs verified via Meta server-to-server API (graph.oculus.com)
- Consumables (currency packs): consumed FIRST, credited only on success
- Durables (bundles): granted once, never consumed
- **Driftium packs:** driftium_1000, driftium_2200, driftium_5000, driftium_11000
- **Hypercube packs:** hypercubes_200, hypercubes_440, hypercubes_1000, hypercubes_2200
- **Bundle:** bundle_klaus_breaker (Klaus Breaker set, durable)
- IAP secrets: IAP_APP_ID / IAP_APP_SECRET (separate from main Meta app)

## Storefront
- 4 display categories: IAP, Alacarte, DriftiumPacks, HypercubePacks
- Driftium ATM packs, Hypercube packs
- Alacarte kiosks: index 0-150, 800 Driftium each
- CLB Christmas Kiosk: free Circuit Spryte rotation at index 42
- Klaus Breaker Bundle: special real-money bundle

## Tech Tree (Upgrade Hive)
- 4 trees: SportsTree, PVPTree, SocialTree (Freeplay), Winter25Tree
- Socket costs: Lv1=100, Lv2=250, Lv3=500 Hypercubes, PVP=500
- UnlockTechTreeNode enforces parent-node order + Hypercube price
- Grants item on unlock
- Tree state served per player with unlocked flags

## User Data Storage
- Keys: player_quests, player_inventory, etc.
- Auto-completed quests: auto_complete_quests.txt with quest IDs
- Quest blob encoding: base64, every byte -1 for encode / +1 for decode, UTF-8 JSON
- GetUserDataClient: returns bootstrap empty value for new keys (generation 0, not 404)
- PostUserDataClient: triggers grantQuestRewardsOnSave for player_quests saves
- Required fields: metadata_id, created_by, last_written_by, generation

## Quest Rewards
- Embedded known_rewards.tsv: maps transaction IDs to items + quantities
- Currency rewards: HardCurrencyDriftium (200/250/500), HardCurrencyTechPoints (5/10/15/20/25/50/100/150/200)
- Cosmetic rewards: badges, color presets, teams, eyes, patterns
- ApplyQuestReward: grants cosmetics (once) and currencies (additive)
- Idempotent per (player, quest, version, transaction)
- backfillQuestRewards runs at startup

## Title Data
- Key-value store with environment/deployment CRUD
- TitleDataExtra: board image URLs (BoardTextureUrl1/2/11, ShuttlePosterUrl, ShuttleUrl4-6)
- ClientGetTitleData: Results ARRAY with title_id, updated_at, key, data, server_only strings

## Player Names
- Quest sign-in carries NO name, generates "Player_<first 8 chars of Meta id>"
- Real name from station login (Ares) via UsernameLookup callback
- SyncPlayerName copies station-login username to all Mothership records
- backfillPlayerNames runs 20s after startup

## Moderation

### Bans
- ClientCreateReport, ServerCreateReport, ServerCreateBan, ServerBulkBans
- ServerActiveBan: Solara extension for game server DLL check
- ServerUnban: lifts all active bans
- Permanent bans stored as 100 years

### Global Bans
- Cached with 3-second TTL refresh
- banDenied returns 403 with nested JSON format
- loginBanCheck called by all auth flows (server requests exempt)
- resolveBanTargets maps platform IDs to Mothership IDs

### Mutes
- Voice mutes for dashboard and game servers
- DurationMinutes 0 = permanent
- Mute notes stored separately (Solara-only collection)
- Game servers fetch active list via GET /v1/deployments/{id}/mutes

## Friends System
- GetFriendsV2: FriendLinkId, UserName, RoomId, Zone, Region, IsPublic presence
- Privacy states: PUBLIC_ONLY=1, HIDDEN=2

## Grants (Admin Dashboard)
- GrantItem: stores/replaces entitlement with quantity
- RevokeItem: deletes stored row
- ResolvePlayerId: maps Meta ID or Mothership ID to inventory key
- OwnedItems: lists player's stored inventory rows
- HasFullCatalogue: checks if player is on allowlist

## Shared Groups
- CRUD operations: Create, Get, Update, Delete
- Member management: Add/Remove members
- Key-value data store per group

## Server Login
- DLL signs in AS a player through QUEST auth with player's Mothership PlayerId as "Meta" UserId
- Creates separate record: ExternalService QUEST, ExternalProviderId = real PlayerId
- serverLoginRealPlayer() maps back to the actual player for inventory reads

## Static Assets
- Serves index.json, TOS0302.txt, PrivacyPolicy0302.txt
- Exact bytes from live CDN (captured 2026-10-31)
- static.aa-mothership.com redirected to this server via midnight

## Progression
- GET /v1/progression/client: empty Results array (no track definitions available)
- GET /v1/progression-tree/client: empty Results array

## Analytics & Debug
- Analytics batch storage
- GetStorage: raw collection dump by key name
- Debug: counts all collections

## Key Constants
- QUEST_BAN_MINUTES: 10080 (7 days)
- NONCE_CACHE_TTL_SEC: 43200 (12 hours)
- Celestial trust duration: 2 hours
- Dashboard session: 12 hours
- JWT expiry: 1 hour
- Session JWT: 24 hours
- Ban cache TTL: 3 seconds
- Global ban permanent: 100 years

## Kiosk Item Mapping (50451)
Fixed kiosk display index to item mappings:
- 14: WearableArmsFestiveFist
- 15: WearableHelmetDriftBeanie
- 16: WearableBackCrumbUnit
- 53: WearableHelmetRedNoseProtocol
- 67: EyesBlinkKlausBreaker
- 71: EyesBlinkFrostline
- 72: EyesBlinkSigmaKlaus
- 79: HeartBallPatternFlames
- 85-88: Frostline set (Helmet/Shoulder/Chest/Arms)
- 94-97: SigmaKlaus set (Helmet/Shoulder/Chest/Arms)
- 108: WearableFoamHandRustRunners
- 111: WearableFoamHandDriftball
- 112: WearableFoamHandCircuitSamurais
- 113: WearableFoamHandCobbs
- 118: WearableChestFrostReign
- 123: WieldablePeppermintPunisher
- 126-132: Winter color presets (Gingerglaze/Icelock/Snowmageddon/SnowShadow/FrostbornHide/Flannelfied)
- 7-12, 74, 77: Winter patterns + Flames

## Items Never Sold at Kiosks
- **staff:** IntegrityToolA, CreatorMic, CrankshaftMic, CrankshaftClipboard, RocketeerMic
- **tech:** All tech tree rewards (sports equipment, PVP weapons, freeplay items, winter items)
- **quest:** Badges (ParkourPro6, Parkour, Climber), color presets, team items, eyes
- **starter:** Default chassis/colors/pattern/eyes/team/shoulder/heartball, IntegrityPledge, HardCurrencyDefault
- **special:** GoldMicA, GoldMicB
- **bundle:** Klaus Breaker set (Helmet/Shoulder/Arms/Chest/Color/Badge)
- **christmas-rotation:** Circuit Spryte set + PepperMatrix (free at CLB kiosk 42 only)

## Dashboard Server (Ares, port 8080)
- Ports AUnrealFeatures.Ares/Servers/DashboardServer.cs
- Meta SSO via auth.oculus.com (Meta Org ID: 1458804674917108)
- API key signing: HMAC-SHA256 with literal key "astra-api-key-secret"
- Global admin role: `__global_admin__`
- Station config broadcast: fleet-wide via `?fleet=1`

### Dashboard Routes (all /api/* gated by DashboardAuthPreprocessor)
- `GET /` - Dashboard HTML (embedded)
- `GET /auth/login` - Meta SSO redirect
- `GET /auth/meta` - SSO callback capture
- `GET/POST/DELETE /api/stations/*` - Station CRUD, config, whitelist, board upload
- `GET/POST/DELETE /api/stations/{id}/deployments` - Deployment management
- `POST /api/stations/{id}/spinup` - Spin up game server on agent box
- `GET/POST/DELETE /api/stations/{id}/events` - Station events
- `GET/POST/DELETE /api/stations/{id}/roles/*` - Role management
- `POST/DELETE /api/stations/{id}/users/{id}/roles/{id}` - Role assignment
- `POST/PATCH /api/users/{id}/ban|unban` - Ban/unban
- `GET /api/users` - 50 most recent users
- `GET /api/users/search` - Paged user search (Solara)
- `POST/DELETE /api/users/{id}/grant_admin` - Grant/revoke admin
- `GET/PUT /api/users/{id}/global_permissions` - User global perms (Solara)
- `GET/PUT /api/users/{id}/inventory` - View/grant/revoke items (Solara)
- `GET /api/netvars/dumps|dump` - Netvar dump viewer
- `GET/PATCH/DELETE /api/spec/levels/*` - Spec editor saved levels
- `GET/POST /api/stations/{id}/gaia/play` - GAIA announcer system (Solara)
- `GET/POST /api/stations/{id}/notify` - In-game notifications (Solara)
- `GET/POST/DELETE /api/mutes/*` - Voice mute management (Solara)
- `GET/PUT/DELETE /api/titledata/*` - Title data admin (Solara)
- `GET/POST/DELETE /api/scoped-tokens/*` - Scoped access tokens (Solara)
- `GET/PUT/DELETE /api/anonymous-names` - Anonymous name generator (Solara)
- `GET /api/sandbox/objects` - Sandbox content viewer (Solara)
- `GET/POST /api/audit` - Dashboard audit log (Solara)
- `GET/POST/DELETE /api/server-tokens/*` - Per-server tokens (Solara)
- `GET/POST /api/game_bans/*` - Game bans (Solara)
- `GET /api/sessions` - EOS sessions
- `GET /api/telemetry` - Telemetry events
- `GET /api/ws-clients` - WebSocket client monitor
- `GET /api/agents` - Connected allocator agents
- `GET /api/stats` - Dashboard stats

### Board Upload System
- `POST /api/stations/{id}/board?key=<slot>` - Upload image (8MB max, png/jpg/gif/webp)
- Board config keys: BoardTextureUrl1/2/11, ShuttlePosterUrl, ShuttleUrl4-6
- Served from BOARD_PUBLIC_BASE env var (default: http://209.126.2.136:78)
- Station whitelist: `acl.whitelist` key, comma-separated usernames

## Game Server Allocator (HalcyonSocket)

### Ports
- **HTTP control:** 9095 (admin-gated)
- **TCP agent hub:** 9100 (raw TCP, newline-delimited JSON)

### HalcyonAllocatorAgent Protocol
- Agents connect to TCP port 9100 (the "Agent Hub")
- Each agent represents a physical/virtual "box" that runs game server processes
- Agents report: box name, capacity, running count
- Agents send: hello, spunup, exited, probe_result messages
- Server sends: spinup, probe, kill messages

### Spin-Up Flow
1. Dashboard POST /api/stations/{id}/spinup (or POST /spinup direct)
2. Server picks agent (least-loaded box, or named box)
3. Mints unique deployment ID + per-server identity token (SEC-SID)
4. Sends JSON spinup command to agent over TCP
5. Agent launches game server with injected DLL
6. Game server self-registers via /register_server
7. PendingNames/PendingStations map deployment ID to station

### Server Token Security (SEC-SID)
- Each game server gets unique token at spin-up: `-ServerApiKey=<token> -DashboardApiKey=<token>`
- Token bound to: deployment ID, station ID, box name
- Revoked on: server exit, watchdog restart, server stop, give-up
- Replaces static API key (deprecated SOLARA_STATIC_SERVER_KEY)

## Server Watchdog

### Decision Engine
- Evaluates every 10s (HALCYON_WD_TICK_MS)
- Three certain verdicts trigger restart:
  1. **process-exited** - Agent confirms process terminated
  2. **engine-frozen** - Heartbeats arrive but no UFunction dispatch for 90s
  3. **silent** - Agent confirms alive, box online, but no heartbeat for 180s

### Timing Constants (env-overridable)
- Heartbeat grace: 60s (HALCYON_WD_HB_GRACE_MS)
- Freeze dispatch: 90s (HALCYON_WD_FREEZE_MS)
- Silent timeout: 180s (HALCYON_WD_SILENT_MS)
- Startup grace: 300s / 5min (HALCYON_WD_STARTUP_MS)
- Cooldown after action: 180s (HALCYON_WD_COOLDOWN_MS)
- Max restarts: 3 (HALCYON_WD_MAX_RESTARTS)
- Restart window: 30min (HALCYON_WD_WINDOW_MS)
- Game heartbeat interval: 5s (from DLL kHeartbeatMs)

### Restart Behavior
- Reuses SAME deployment ID (register_server upserts)
- Circuit breaker: 3 restarts in 30min = "GIVING UP" (retired)
- Kill first, ALWAYS (frozen server still owns game port)
- TakeDeploymentOffline hook drops EOS session + marks DB offline
- Probe handshake: asks agent "is this pid alive?" before silent verdict

### Adoption
- Servers the watchdog didn't launch can be adopted via heartbeat
- Asks all connected boxes "which one runs this pid?"
- Adopts only on a single claim (refuses if multiple boxes claim same pid)

## GAIA Announcer System (Solara)
- Game server DLL reports Wwise events loaded (POST /v1/deployments/{id}/gaia/events)
- Dashboard can queue events for play (POST /api/stations/{id}/gaia/play)
- Game server polls GET /v1/deployments/{id}/gaia/next (FIFO queue, max 20)
- Plays through UA2AnnouncementManagerComponent::Broadcast_PlayAnnouncementEvent (reliable NetMulticast)
- Event lists persisted in DB; dead deployment lists pruned
- "!report" signal asks DLL to re-report if backend lost the list
- Players who turned off "Play GAIA" in settings won't hear it

## Match Results System (Solara)
- Game server POST /v1/deployments/{deployment_id}/match_result (server-credential only)
- Body: `{slot_id, started_ms_ago, duration_ms, teams:[{team, score, rounds}], players:[{name, team}]}`
- Winner determination: highest score, then most rounds won, then draw (-1)
- 500 results kept per station (oldest pruned)
- Dashboard GET /api/stations/{station_id}/matches?since=<seq>&limit=<n>&slot=<slot>
- Polled via seq numbers: since=last_seen_seq, results arrive oldest-first
- Max page size: 200 results
- Match IDs: base36 timestamp + base36 seq

## In-Game Notification System (Solara)
- Game server reports connected players: POST /v1/deployments/{id}/notify/players (tab-separated id\tname per line)
- Game server polls: GET /v1/deployments/{id}/notify/next (returns "<targets>\n<message>" or empty)
- Dashboard view: GET /api/stations/{id}/notify (fleet-wide player list + queued notifications)
- Dashboard send: POST /api/stations/{id}/notify `{to: "all" | ["<player_id>", ...], message}`
- Targets: "*" for everyone, comma-separated player IDs for specific players
- Displays via UA2NotificationComponent::Client_ShowNotification(FString Message) RPC
- Max queue: 20 per deployment, max message: 400 chars
- Player list stale after 2 minutes (server down)
- Fleet-wide: message sent to ALL live game servers on the station

## Scoped Dashboard Tokens (Solara)
- Master key (DASHBOARD_ADMIN_KEY) can mint scoped tokens with limited permissions
- Token format: `sdt1_<random>` (SHA-256 hash stored, secret shown once)
- 21 permission types: fleets.view, stats.read, users.read, users.ban, users.mute, users.inventory, catalog.read, stations.read, stations.config, stations.manage, stations.delete, stations.events, stations.roles, stations.gaia, stations.notify, spec.read, spec.write, drafters.read, drafters.write, sessions.read, sessions.write
- Station-scoped: token's stations list limits which stations it can access
- Permission+station combo: "perm@station_id" or "perm@*" for per-station control
- Routes: GET/POST/DELETE /api/scoped-tokens (master only), GET /api/scoped-tokens/self (any valid)
- Expiry: optional expires_in_days or expires_in_minutes
- Revocable: DELETE /api/scoped-tokens/{id}
- Use case: Discord ranked bot gets stations.read scoped to its station for match results

## Spec Editor Saved Levels
- File-based storage: spec_levels/<name>.txt + _index.json
- Level names: [A-Za-z0-9 _-]{1,64}
- Index entry: autoload (bool), loaded (bool), updated (timestamp), size (bytes), serverLoaded (server list), serverSeen
- Dashboard routes: GET/PATCH/DELETE /api/spec/levels/{name}
- Autoload: levels flagged as autoload are loaded by game servers on startup
- Server-reported: game servers tell backend which levels they've loaded
- Trusted server gate: only trusted servers can push level content

## EOS Gateway (WebSocket/STOMP)
- Runs on port 80 (localhost)
- Accepts EOS SDK WebSocket connections for notifications and lobby
- Two protocols:
  1. **STOMP** (notifications): path /notifications/v1/{id}/connect
     - STOMP 1.2 protocol over WebSocket
     - Commands: CONNECT/STOMP, SUBSCRIBE, UNSUBSCRIBE, SEND, DISCONNECT
     - Server responds: CONNECTED (version 1.2, session ID), RECEIPT
     - 30-second heartbeat (newline)
     - Session tracking: OpenClient/CloseClient for connected session monitoring
     - WebSocket message logging: PushWsMessage tracks all in/out frames
  2. **Lobby** (matchmaking): path detected by IsLobbyPath
     - Bearer auth extracts PUID from Authorization header
     - Runs LobbyWsHelperRunAsync for lobby lifecycle

## Voice Chat (LiveKit RTC)
- LiveKit server: ws://94.72.120.104:7880
- HS256 JWT tokens (6hr expiry)
- Room names: "lobby-{lobbyId}"
- Token claims: iss=API_KEY, sub=puid, jti=puid, video={room, roomJoin:true, canPublish:true, canSubscribe:true}
- API key/secret from secrets store (RTC_API_KEY, RTC_API_SECRET)

## Dashboard DTOs (Data Models)
- **DashboardStats**: total_users, total_stations, total_deployments, online_deployments, total_players, total_events
- **DashboardUser**: user_id, username, platform, last_login, created_at, role_count, banned, is_admin
- **DashboardStation**: station_id, station_name, created_at, online, last_online, deployments, online_deps, player_count
- **DashboardDeployment**: deployment_id, station_id, deployment_name, ip_address, region, version, online, player_count, last_event, created_at
- **DashboardEvent**: event_id, deployment_id, event_name, created_at
- **DashboardBan**: user_id, username, station_id, reason, expiration, revoked
- **DashboardRole**: role_id, station_id, role_name, role_description, permissions[]
- **DashboardMember**: user_id, username, platform, roles[]
- **SpinUpBody**: box, map, region, args, name
- **SpinUpResult**: success, request_id, agent, error
- **AgentInfo**: box, capacity, running, free, last_seen
- **WatchdogRow**: deployment_id, name, box, pid, players, uptime_minutes, last_heartbeat, dispatch_age_ms, tick_age_ms, verdict, restarts, last_restart, retired, retired_reason

## Security Hardening

### Agent Hub Security (agenthub_security.go)
- Agent line cap: 64KB (overflow disconnects)
- Hello may carry token: agent token (Kind "agent") bound to box name
- SOLARA_AGENT_ALLOWED_IPS: IP/CIDR allowlist for agents without tokens
- SOLARA_REQUIRE_AGENT_AUTH=1: agents with neither token nor allowed IP are rejected
- Box name hijack protection: second connection claiming same box refused unless it has valid token for that box, or same remote IP
- Launch ownership: spunup/exited reports accepted only from launching connection, same IP, or token holder
- Heartbeat re-validates token (sliding expiry)

### Control Surface Security (security.go)
- All :9095 HTTP routes require admin credential
- Auth chain: x-dashboard-key (HMAC-signed or env DASHBOARD_ADMIN_KEY), then x-api-key (static ServerMasterKey in compat mode)
- Spin-up input validation: map/region/box/name/args all regex-validated
- Max 32 spin-up args, each validated against `^-[A-Za-z][A-Za-z0-9_]*(=[A-Za-z0-9_./:,+-]*)?$`
- Prevents command injection via Unreal flags (original passed raw args to game command line)

### Dashboard Auth (dashboard_auth.go)
- Gates /api/* routes on :8080 only
- Two auth methods: session cookie (a2dash_session, JWT HMAC-SHA256) OR admin key header (x-dashboard-key / x-api-key)
- Scoped tokens checked after admin/session: permission + station/fleet scope gates
- Rate limiting: lockout on too many failed attempts (429)
- Env vars: DASHBOARD_SESSION_SECRET, DASHBOARD_ADMIN_KEY (auto-generated if missing, written to 0600 file)
- DASHBOARD_AUTH_ENFORCE (default "1"): "0" = log-only mode (no blocking)
- JWT format: base64url(header).base64url(payload{sub,exp}).base64url(HMAC-SHA256(header.payload, secret))
- Constant-time comparison for all secret checks

### StationDb Auth (a2station_auth.go)
- Three-tier authorization for :78 API:
  - **a2Open**: logins, reads, game server ingest (register_server, update_player_count, server_heartbeat), spec levels, drafters, board images
  - **a2Writer**: deployment/station CRUD, events, config, challenge records, quest rewards, match results
  - **a2Admin**: user CRUD, role management, bans, permissions, API key minting
- Credential priority: server token > dashboard admin key > static master key > static server key > user API key > deployment API key
- Per-server token binding: request's deployment_id/station_id must match token's (case-insensitive)
- Strict mode (SOLARA_REQUIRE_SERVER_TOKENS=1): ingest routes require valid server token
- Compat mode: static keys accepted with deprecation warning (once per hour per route)
- Maintenance routes (purge/prune): dashboard admin or static master key ONLY, never server tokens
- Admin with server token: restricted to own station only, station-less admin routes rejected

## EOS Matchmaking & Lobby System

### Session Model (Game Servers)
- Sessions registered via POST /register_server -> EosGatewayServer.UpsertSession()
- matchmaking.json seed file MUST stay empty in production
- Session attributes: SERVERNAME_s, ADDRESS_s, PUBLICPORT_s, BUILDUNIQUEID_l, BANTICHEATPROTECTED_b, BISDEDICATED_b, IMGUIPORT_s
- Filter criteria: key/op/value with maxResults (default 100)
- Player tracking: publicPlayers[], privatePlayers[], totalPlayers, openPublicPlayers

### Lobby Model (Player Lobbies)
- Bucket: "main" (default)
- Max public players: 10 (default)
- Platform ID: 4000 = "other" (default)
- Per-member data: platformId, platform string, custom data Dict
- Lock token: issued at create, echoed on every mutating frame
- Owner migration supported (allowMigration: true default)
- Settings: allowJoinInProgress, shouldAdvertise, allowReadById, allowJoinViaPresence, allowConferenceRoom, checkSanctions, rejoinAfterKick="open"
- Platforms filter: allowType ("any" default), allowedPlatformIds[]

### EOS OAuth Token
- access_token, token_type="bearer", expires_at/in, nonce (optional)
- features[], organization_id, product_id, sandbox_id, deployment_id
- product_user_id (optional, created flag), id_token, client_id

### EOS Session Info (Server Browser)
- id (GUID-N), server_name, ip_address, port, max_players=10
- bucket="A2_4729", build_id=4729, imgui_port
- station_id, deployment_id, public_players[]

### TURN Credentials (WebRTC relay)
- username, password, ttl, uris[] (TURN server URIs)

### WebSocket Protocol
- Lobby WS: bearer auth extracts PUID, path detected by IsLobbyPath
- STOMP WS: /notifications/v1/{id}/connect, STOMP 1.2 protocol
- RTC voice: LiveKit HS256 JWT, room "lobby-{lobbyId}", 6hr expiry

## Voice Mutes System (mutes.go)
- Fleet-wide voice mutes, enforced via game server DLL
- Voice: client -> Vivox (not through game server), DLL enforces bMutedForAll + bMothershipMuted
- Game server polls GET /v1/deployments/{id}/mutes every 5s
- Format: "<player_id>\t<seconds_left>\t<reason>" per line (0 = permanent)
- Dashboard: GET/POST /api/mutes, POST /api/mutes/{player_id}/unmute

## Title Data System (dashboard_titledata.go)
- Client downloads once at game start (GET /v1/title-data/client)
- Known 50451 keys: motd, credits, StationBrowserFlair (JSON), VoipSettings (JSON), BoardTextureUrl1/2/11, ShuttlePosterUrl, ShuttleUrl4/5/6
- CRUD: GET/PUT/DELETE /api/titledata (master key only)
- Max 64KB per value, stored row wins over generated board URLs

## Drafter Permissions (drafter_permissions.go)
- Controls who can use Spec Editor on a station
- DrafterGrant: user_id, scope (global or station_id), granted_at
- Game server feed: GET /v1/spec/drafters/{deployment_id} -> "halcyon-drafters-v1\nG|user\nS|user\n"
- G| = global grant, S| = station-specific grant

## Netvar Overrides (netvar_overrides_file.go)
- Dashboard pushes game config as files to game servers
- Config keys: nv.module.<SlotID|*>.<Variable> and nv.world.<path>
- Written to netvar_overrides/<deploymentId>.txt + _latest.txt
- Format: v=<SHA1 hash>\nmodule\t<slotid>\t<variable>\t<value>
- Station config world lines: board/sign images as world netvar overrides

## Fleet Management (fleet.go)
- Fleet-wide dashboard actions (GAIA plays, notifications, netvar edits)
- Live window: 3 minutes (deployment heartbeat timeout)
- ?fleet=1 query param for fleet-wide scope

## Game Bans (dashboard_gamebans.go)
- Mothership-level bans (separate from station ban list)
- GET /api/game_bans, POST /api/game_bans (player_id, duration_minutes, reason)
- POST /api/game_bans/{player_id}/unban
- Duration 0 = permanent

## Inventory Grants (dashboard_grants.go)
- Dashboard give/take cosmetics and currency
- GET /api/catalog/items (grantable 50451 catalogue)
- GET/POST /api/users/{user_id}/inventory, DELETE .../inventory/{item_id}
- Max quantity: 2,000,000,000. Grants apply at player's next login
- user_id: Meta account id OR Mothership player id

## Quest Rewards (questrewards.go)
- Game server forwards quest completion events to StationDb
- Only "on_permanent_quest_cosmetic_grant" is processed
- Trusted server credential required (player keys cannot self-grant)
- Maps quest_id + reward_version to item grants via OD_QuestRewards_50451.tsv

## Station ACL (station_acl.go)
- Config key: "acl.whitelist" (comma/semicolon/newline separated usernames)
- Pushed to EOS gateway on every config change + at startup
- Empty whitelist = station visible to everyone

## Internal Packages
- **ares/** (~50 files): Dashboard server (34KB), handlers (25KB), scoped tokens (20KB), spec levels (14KB), sandbox proxy (9KB), auth (8KB), netvar overrides (8KB), gaia (8KB), DTOs (7KB), notify (7KB), match results (7KB), users admin (6KB), fuzzysharp search (11KB), hardening (5KB), drafter perms (5KB), util (5KB), audit (4KB), titledata (4KB), boards (3KB), mutes (3KB), district pops (3KB), drafters (3KB), grants (2KB), station ACL (2KB), fleet (2KB), server tokens (2KB), gamebans (2KB), questrewards (1.9KB), program (361B), plus models/, assets/, testdata/
- **halcyonsocket/** (7 files + tests): watchdog (24KB), agenthub (14KB), server (12KB), agenthub_security (8KB), security (6KB), netcompat (7KB), models (3KB)
- **eos/** (6 files + subfolders): websocket (7.5KB), observability (6.7KB), stomp (5.2KB), netcompat (4.8KB), wsserver (2.3KB), rtc (1.3KB); models/: matchmaking (5.5KB), lobby (6.3KB), dict (4.4KB), misc (4KB); responses/: matchmaking.json (seed, empty), default_endpoints.json (26KB), custom_endpoints.json (26KB)
- **docdb/**: LiteDB Go port (codec 11KB, database 8KB, collection 7.5KB, snapshot 6.5KB, bytedata 4.7KB, import 3KB)
- **serverid/**: Per-server identity token system (issue, revoke, validate)
- Other: host, pak, secrets, logging, snapshot, stj (System.Text.Json mutable tree port 7.4KB), di, dotnet (DateTime/GUID/C# compat), hosting (HTTP server framework)
- **hosting/**: HTTP server framework with request preprocessors, routing, CORS
