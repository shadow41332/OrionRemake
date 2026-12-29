# OD Solara Backend Deep Dive
## Complete Server Architecture Reference

Extracted from rianfuller3's Go port of the OD backend (Halcyon/Solara).
All game-relevant source files read. See also: OD_DllMain50451_Reference.md for the C++ game server DLL.

---

## 1. EOS Gateway Server (:50)

### JWT System (jwt.go)
- **Algorithm:** RS256 (2048-bit RSA, regenerated per process)
- **UserToken:** 10-year expiry, includes account object (idp, displayName, platformId, platformType)
- **ClientToken:** 1-hour expiry, tokenType="clientToken"
- **IdToken:** 10-year expiry, includes aud, sub, pfsid, act (platform info)
- **JWKS endpoint:** `/auth/v1/oauth/.well-known/jwks.json`
- **ProductUserIdFor(name):** SHA-1 of "puid:"+name, "0002" + first 28 hex chars
- **OrgUserIdFor(name):** SHA-1 of "ouid:"+name, "0001" + first 28 hex chars
- **15 EOS Features:** Achievements, AntiCheat, Connect, Leaderboards, Lobbies, Matchmaking, Metrics, Notifications, PlayerDataStorage, PlayerReports, ProgressionSnapshot, Sanctions, Stats, TitleStorage, Voice

### Auth Flows (gateway_handlers.go)
- **DeviceIdLogin:** form-encoded, derives PUID from "device:"+nonce
- **OAuthToken grant types:**
  - `client_credentials` -> ClientToken
  - `external_auth` with subtypes:
    - `steam_encrypted_appticket` -> PUID from steam ID (SHA-256 ticket, low 52 bits, "7656119" prefix)
    - `deviceid_access_token` -> PUID from "devicejwt:"+JWT
    - `oculus_userid_nonce` -> PUID from display name directly
- **TURN Credentials:** HMAC-SHA1 with TURN_SECRET, server 94.72.120.104:3478 (stun + turn UDP + turn TCP)

### Matchmaking Sessions (gateway.go)
- Persisted to `sessions.json` on disk, seeded from `matchmaking.json`
- Station whitelist system: per-station ACL, case-insensitive matching
- Session attributes: SERVERNAME_s, ADDRESS_s, PUBLICPORT_s, BUILDUNIQUEID_l, IMGUIPORT_s, plus boolean flags
- **JoinSession auto-removes player from ALL other sessions** (prevents ghost players)
- Max 100 results from MatchmakingFilter

### Lobby System (gateway_handlers.go + lobbyws.go)
- Player-hosted rooms persisted to `lobbies.json`
- 90s TTL reaper every 30s; infra-managed lobbies (with ADDRESS_s attribute) never reaped
- **Lobby WebSocket Protocol (lobbyws.go):**
  - `create` -> creates lobby, returns lobbyinfo
  - `join` -> joins lobby, broadcasts memberjoined to all
  - `lobbydata` -> updates lobby attributes, broadcasts lobbydatachange
  - `memberdata` -> updates member data, broadcasts memberdatachange
  - `heartbeat` -> refreshes TTL
  - `kick` -> owner kicks member, broadcasts memberkicked
  - `delete` -> deletes lobby, broadcasts lobbydeleted
  - `leave` -> leaves lobby
- Lobby destroyed when empty OR owner leaves
- First real player to join a community lobby (owner=dummyPuid) becomes owner
- Lobby ownership transfer broadcast: `lobbyownerchange`
- LobbyFilter supports criteria matching with EQUAL/NOT_EQUAL ops

### STOMP Protocol (stomp.go)
- EOS notifications WebSocket at `/notifications/v1/.../connect`
- Implements STOMP 1.2 (CONNECT, SUBSCRIBE, UNSUBSCRIBE, SEND, DISCONNECT)
- 30s heartbeat (newline character) sent to keep connection alive
- Session tracking with OpenClient/CloseClient per WebSocket connection

### WebSocket Infrastructure (websocket.go)
- System.Net.WebSockets semantics on gorilla/websocket
- 30s keep-alive interval (pong messages)
- States: None, Connecting, Open, CloseSent, CloseReceived, Closed, Aborted
- Subprotocol negotiation support

### Other EOS Endpoints
- **Player Data Storage:** GET/PUT per-player files at `/datastorage/v2/...`
- **ProductUserSearch:** Resolves PUIDs to display names
- **Telemetry sink:** POST `/telemetry/data/datarouter/api/v1/public/data`
- **Presence:** POST `/epic/presence/internal/v1/_/{account_id}/presence/{connection_id}`
- **RTC Room Token:** GET `/rtc/v1/{deployment}/room/{roomName}`

### EOS Constants
```
PRODUCT_ID   = "472bc2b0df5c4a78921dbc8d6d70b7e7"
SANDBOX_ID   = "2a166d77d93144289a40283f5d1d70ca"
DEPLOYMENT_ID = "e203ea2f9d70483fb6149107d52c25b5"
ORG_ID       = "o-p2vxwcxe6x6wv45luacent56lxbgun"
CLIENT_ID    = "xyza7891wH5ksxQFbH850JkfRrnz4RGe"
```

---

## 2. HalcyonSocket Server (:9095 HTTP + :9100 TCP)

### AgentHub (agenthub.go) - TCP :9100
- Raw TCP hub for game server box agents (HalcyonAllocatorAgent)
- Newline-delimited JSON protocol both directions
- **Agent Messages:**
  - `hello` -> box name, capacity, running count (agent comes online)
  - `heartbeat` -> running count update (every 30s)
  - `spunup` -> launch result (id, pid, status, msg)
  - `exited` -> process exit report (running count, pid, exit code)
  - `probe_result` -> alive/dead answer for a PID
- **Outbound Commands:**
  - `spinup` -> launch a game server (id, map, region, args, server_token)
  - `probe` -> check if a PID is alive
  - `kill` -> force-stop a PID (pid, reason)
- **90s stale reaper** (agents heartbeat every 30s)
- Capacity-based box picking: exact box name or least-loaded box
- Agent authentication: token-based, IP allowlisting, box-name hijack protection
- Max line size limit to prevent memory exhaustion

### HalcyonSocketServer (server.go) - HTTP :9095
- **Endpoints:**
  - `GET /agents` -> list connected boxes + capacity
  - `POST /spinup` -> request game server launch
  - `GET /watchdog` -> watchdog status for all deployments
  - `POST /watchdog/retire` -> stop watching a deployment
  - `POST /watchdog/resume` -> resume watching a deployment
- Spin-up flow:
  1. Pick an agent box (explicit or least-loaded)
  2. Generate unique deployment ID
  3. Issue per-server token (serverid.IssueSpec)
  4. Store pending name and station ID
  5. Send spinup command to agent
  6. Record launch in watchdog
- Server token passed as both `-ServerApiKey` and `-DashboardApiKey` to game server
- PendingNames/PendingStations carried forward to register_server

### ServerWatchdog (watchdog.go)
- **3 Verdicts (the ONLY reasons to restart):**
  1. `process-exited` -> agent confirms PID is gone
  2. `engine-frozen` -> heartbeats arrive but no UFunction dispatch for 90s
  3. `silent` -> alive but no heartbeat for 180s, agent confirms PID is running
- **Timing Defaults (env-overridable):**
  - Heartbeat grace: 60s (HALCYON_WD_HB_GRACE_MS)
  - Freeze dispatch: 90s (HALCYON_WD_FREEZE_MS)
  - Silent threshold: 180s (HALCYON_WD_SILENT_MS)
  - Startup grace: 300s / 5 min (HALCYON_WD_STARTUP_MS)
  - Cooldown after restart: 180s (HALCYON_WD_COOLDOWN_MS)
  - Max restarts: 3 in 30 min window (HALCYON_WD_MAX_RESTARTS / HALCYON_WD_WINDOW_MS)
  - Evaluate interval: 10s (HALCYON_WD_TICK_MS)
- **Circuit breaker:** After 3 restarts in 30 min -> GIVING UP (retired permanently)
- **Restart flow:**
  1. Take deployment offline (remove EOS session, mark DB offline)
  2. Kill old process on box
  3. Spin up replacement with SAME deployment ID
  4. Revoke old server tokens
- **Adoption:** Servers not launched by this instance can be adopted via probe (single box claim)
- Deliberate stop (Retire) prevents automatic restart
- Resume puts a retired deployment back under watch

---

## 3. Ares Dashboard Server (:8080)

### Route Table (90+ endpoints) from dashboard_server.go

**Core Dashboard:**
- `GET /` -> embedded index.html
- `GET /auth/login` -> Meta SSO redirect
- `GET /auth/meta` -> Meta SSO callback
- `GET /api/stats` -> total users, stations, deployments, online counts, players, events

**Users:**
- `GET /api/users` -> 50 most recent users
- `POST /api/users/{user_id}/grant_admin` -> grant global admin role
- `DELETE /api/users/{user_id}/grant_admin` -> revoke global admin role
- `GET /api/users/search` -> paged search over all users
- `GET /api/users/{user_id}/global_permissions` -> per-user global permissions
- `PUT /api/users/{user_id}/global_permissions` -> set per-user global permissions

**Stations (Fleets):**
- `GET /api/stations` -> list all stations
- `POST /api/stations` -> create station
- `DELETE /api/stations/{station_id}` -> delete station (cascades: deployments, EOS sessions, roles, events, kills servers)
- `GET /api/stations/{station_id}/config` -> station config key/values
- `PATCH /api/stations/{station_id}/config` -> merge config (supports ?fleet=1 for all stations)
- `DELETE /api/stations/{station_id}/config` -> remove config key (supports ?fleet=1)

**Deployments:**
- `GET /api/deployments` -> 100 most recent deployments
- `GET /api/stations/{station_id}/deployments` -> deployments for station
- `POST /api/stations/{station_id}/deployments` -> create deployment
- `POST /api/stations/{station_id}/spinup` -> spin up game server via HalcyonSocket

**Agents:**
- `GET /api/agents` -> connected allocator agents + capacity

**Events:**
- `GET /api/events` -> 100 most recent server events
- `GET /api/stations/{station_id}/events` -> station events
- `POST /api/stations/{station_id}/events` -> create event
- `DELETE /api/stations/{station_id}/events/{event_id}` -> delete event

**Moderation (Bans):**
- `POST /api/users/{user_id}/ban` -> ban user per station
- `PATCH /api/users/{user_id}/unban` -> unban user per station
- `GET /api/stations/{station_id}/bans` -> active bans for station
- `GET /api/game_bans` -> global game bans (Solara)
- `POST /api/game_bans` -> add global ban
- `POST /api/game_bans/{player_id}/unban` -> lift global ban

**Roles:**
- `GET /api/stations/{station_id}/roles` -> station roles
- `POST /api/stations/{station_id}/roles` -> create role
- `DELETE /api/stations/{station_id}/roles/{role_id}` -> delete role (cascades from users)
- `PATCH /api/stations/{station_id}/roles/{role_id}/permissions` -> set role permissions
- `POST /api/stations/{station_id}/users/{user_id}/roles/{role_id}` -> assign role
- `DELETE /api/stations/{station_id}/users/{user_id}/roles/{role_id}` -> remove role
- `GET /api/stations/{station_id}/members` -> users with roles for station

**Board Images:**
- `POST /api/stations/{station_id}/board?key=<key>` -> upload board image (max 8MB, png/jpg/gif/webp)
- `GET /api/board/keys` -> uploadable slot names
- `GET /api/stations/{station_id}/board` -> current board URLs
- `DELETE /api/stations/{station_id}/board?key=<key>` -> clear board

**Netvars:**
- `GET /api/netvars/dumps` -> which deployments reported dumps
- `GET /api/netvars/dump?deployment_id=X&type=netvars|state` -> raw JSON dump

**Spec Editor Levels:**
- `GET /api/spec/levels` -> list saved levels
- `GET /api/spec/levels/{name}` -> level text
- `PATCH /api/spec/levels/{name}` -> update autoload/loaded state
- `DELETE /api/spec/levels/{name}` -> delete level

**Station Whitelist (ACL):**
- `GET /api/stations/{station_id}/whitelist` -> current whitelist + all accounts
- `PUT /api/stations/{station_id}/whitelist` -> set whitelist usernames

**EOS Sessions:**
- `GET /api/sessions` -> all EOS sessions
- `POST /api/sessions` -> add/upsert session
- `DELETE /api/sessions/{session_id}` -> remove session

**Telemetry:**
- `GET /api/telemetry?limit=N` -> recent telemetry events (default 200)

**WebSocket Monitor:**
- `GET /api/ws-clients` -> connected WS clients
- `GET /api/ws-clients/{session_id}/messages` -> WS message history

**Inventory / Grants (Solara):**
- `GET /api/catalog/items` -> grantable items
- `GET /api/users/{user_id}/inventory` -> user inventory
- `POST /api/users/{user_id}/inventory` -> grant item
- `DELETE /api/users/{user_id}/inventory/{item_id}` -> revoke item

**GAIA Announcer (Solara):**
- `GET /api/stations/{station_id}/gaia` -> events + queued plays (fleet-wide)
- `POST /api/stations/{station_id}/gaia/play` -> play Wwise event on all servers

**Custom Notifications (Solara):**
- `GET /api/stations/{station_id}/notify` -> online players + queued notifications
- `POST /api/stations/{station_id}/notify` -> send notification to players or all

**Voice Mutes (Solara):**
- `GET /api/mutes` -> active mutes + online players
- `POST /api/mutes` -> mute player (duration_minutes, 0=permanent)
- `POST /api/mutes/{player_id}/unmute` -> unmute player

**Title Data (Solara):**
- `GET /api/titledata` -> all title data key/values
- `PUT /api/titledata/{key}` -> set title data
- `DELETE /api/titledata/{key}` -> delete title data

**Scoped Tokens (Solara):**
- `GET /api/scoped-tokens/permissions` -> available permissions
- `GET /api/scoped-tokens/self` -> current token info
- `GET /api/scoped-tokens` -> list all tokens
- `POST /api/scoped-tokens` -> create token
- `DELETE /api/scoped-tokens/{id}` -> revoke token

**Server Tokens (Solara):**
- `GET /api/server-tokens` -> list server identity tokens
- `DELETE /api/server-tokens/{id}` -> revoke token

**Drafter Permissions:**
- `GET /api/drafters/{scope}` -> list drafters for scope
- `POST /api/drafters/{scope}/{user_id}` -> grant drafter
- `DELETE /api/drafters/{scope}/{user_id}` -> revoke drafter

**Match Results (Solara):**
- `GET /api/stations/{station_id}/matches?since=X&limit=N&slot=S` -> match history (poll-friendly)

**Sandbox:**
- `GET /api/sandbox/objects` -> Axiom S3 sandbox content

**Anonymous Names:**
- `GET /api/anonymous-names` -> name generator config
- `PUT /api/anonymous-names` -> set name generator
- `DELETE /api/anonymous-names` -> clear name generator
- `POST /api/anonymous-names/preview` -> preview generated names

**Audit Log:**
- `POST /api/audit` -> record audit event
- `GET /api/audit` -> read audit log

### Authentication
- **Meta SSO:** Oculus sign-in redirect flow (org ID: 1458804674917108)
- **Dashboard API Key:** HS256 JWT signed with literal "astra-api-key-secret"
- **DashboardAuthPreprocessor:** gates all /api/* routes
- **Scoped Tokens:** fine-grained access per station/permission
- **Global Admin Role:** `__global_admin__` with `global:admin` permission

---

## 4. Ares Support Systems

### GAIA Announcer (gaia.go)
- Station announcer that plays Wwise events for everyone
- Game server reports loaded events: `POST /v1/deployments/{id}/gaia/events`
- Game server polls for play requests: `GET /v1/deployments/{id}/gaia/next`
- Dashboard triggers play across fleet: `POST /api/stations/{id}/gaia/play`
- Max 20 queued plays per deployment
- Event lists persisted to database, survive backend restart
- If backend has no list for a polling server, responds "!report" to trigger re-report

### Match Results (match_results.go)
- Game server reports finished matches: `POST /v1/deployments/{id}/match_result`
- Body: `{slot_id, started_ms_ago, duration_ms, teams:[{team, score, rounds}], players:[{name, team}]}`
- Winner: most goals; on tie, most rounds; else draw (-1)
- Dashboard polls with `since=<seq>` for new results (no duplicates, nothing missed)
- 500 results kept per station, 200 max per page
- Only game-server credentials can report (prevents forgery)

### Custom Notifications (notify.go)
- Send text notifications to specific players or everyone
- Game server reports connected players: `POST /v1/deployments/{id}/notify/players`
- Game server polls for queued notifications: `GET /v1/deployments/{id}/notify/next`
- Format: "<targets>\n<message>" (targets = "*" for all, or comma-separated player IDs)
- Max 20 queued, max 400 characters
- Player lists stale after 2 minutes
- Fleet-wide: targets resolved across all live servers

### Voice Mutes (mutes.go)
- Backend voice mutes pushed to every live game server
- Game servers poll: `GET /v1/deployments/{id}/mutes` (every 5s)
- Format: "<player_id>\t<seconds_left>\t<reason>" (0 seconds = permanent)
- Mutes stored in Mothership mutes collection
- Enforced client-side via game's bMutedForAll + bMothershipMuted
- Shows "MUTED FOR N MINUTES FOR <reason>" board to muted player

### Netvar Overrides (netvar_overrides_file.go)
- Dashboard config pushed to game servers as files
- Config keys under "nv." prefix: `nv.module.<SlotID|*>.<Variable>`, `nv.world.<path>`
- Written to `netvar_overrides/<deploymentId>.txt` atomically
- Format: `v=<SHA1>\nmodule\t<slot>\t<var>\t<value>\nworld\t\t<path>\t<value>`
- Station board texture URLs included as world netvars for 50451 compatibility

### Station ACL (station_acl.go)
- Controls who can SEE a station in the EOS station browser
- Stored in station Config under "acl.whitelist" (comma-separated usernames)
- Empty = visible to everyone
- Pushed to EOS gateway (SetStationWhitelist) on every config change and at startup

### Fleet System (fleet.go)
- Fleet-wide dashboard actions target every live game server
- A deployment is "live" while heartbeating within 3-minute window
- Used by GAIA, notifications, netvars, mutes

### District Populations (district_pops.go)
- Per-district player counts for the 50451 station browser
- Districts: driftball, parkour, club, scrap, spine, space
- Game server DLL counts players per district (AAxPlayerState.District)
- Sent with /update_player_count, 2-minute TTL
- Station browser shows "<district>: <n> drifters"

### Spec Levels Store (spec_levels_store.go)
- Saved Spec Editor levels on disk: `spec_levels/<name>.txt` + `_index.json`
- CRUD operations, autoload/loaded state per level
- Boot resets all levels to their autoload state
- Server auth via x-server-api-key header (constant-time compare)
- Level names: [A-Za-z0-9 _-]{1,64}
- Per-server token also accepted (Solara SEC-SID)

---

## 5. Scoped Tokens System (dashboard_scoped_tokens.go)
- Fine-grained API access tokens for the dashboard
- Prefix: `sdt1_` + 32 random bytes hex
- Stored as SHA-256 hashes (secret shown once at creation)
- 21 permission types: fleets.view, stats.read, users.read, users.ban, users.mute, users.inventory, catalog.read, stations.read, stations.config, stations.manage, stations.delete, stations.events, stations.roles, stations.gaia, stations.notify, spec.read, spec.write, drafters.read, drafters.write, sessions.read, sessions.write
- Station scoping: tokens can be limited to specific stations or "*" for all
- Expiry: by days or minutes (Discord sign-in gets short-lived per-session tokens)
- Last-used tracking (at most once per minute)
- Master key (DASHBOARD_ADMIN_KEY) required to create/list/revoke tokens
- Route permission mapping table covers all /api/* endpoints

## 6. Sandbox S3 Cache (sandbox_proxy.go)
- Caches Axiom's S3 sandbox content (ScrapRun trap bundles, sandbox projects)
- Upstream: `https://a2-sandboxprojects.s3.us-east-2.amazonaws.com/`
- Game server DLL rewrites S3 URLs to backend (`/sandboxprojects/<path>`)
- Reason: game's libcurl can't verify Amazon's certificates
- Cache dir: `sandbox_cache/` under working dir
- 64MB max per object, only 200 responses cached
- Dashboard tab shows all cached objects + request stats

## 7. Title Data System (dashboard_titledata.go + titledata_boards.go)
- Key/value store for client configuration, downloaded once at game start
- Known keys from 50451 client (IDA + asset export):
  - `motd`: Message of the day (hangar spawn text sign)
  - `credits`: Settings & Safety menu credit names
  - `StationBrowserFlair`: JSON for "NEW" badges per game-mode tile
  - `VoipSettings`: Voice chat tuning (SsrTriggerPercentage)
  - `BoardTextureUrl1`, `BoardTextureUrl2`, `BoardTextureUrl11`: Promo boards
  - `ShuttlePosterUrl`, `ShuttleUrl4-6`: Hangar shuttle posters
  - `BoardTextureUrl7-14`: Additional board slots
- Board images from station config are auto-injected as title data
- Station selection: SOLARA_TITLEDATA_STATION env, or newest online deployment with boards

## 8. Drafter Permissions (drafter_permissions.go)
- Controls who can use the Spec Editor (level creation tool)
- Scopes: "global" (all stations) or specific station ID
- User IDs: 1-128 chars of [A-Za-z0-9_-]
- Feed format: `halcyon-drafters-v1\n` + `G|<userId>` (global) or `S|<userId>` (station)
- Game server fetches at `GET /v1/spec/drafters/{deployment_id}`

## 9. Dashboard Security (dashboard_hardening.go)
- SEC-DASH-1: Per-IP brute force throttling (10 failures in 5 min = 15 min lockout)
- SEC-DASH-2: Security headers (CSP, X-Frame-Options DENY, no-store on /api/*)
- SEC-DASH-3: Generated secrets written to 0600 files, not console/logs
- SEC-DASH-4: Startup warnings for weak keys or disabled enforcement
- SEC-DASH-5: Optional DASHBOARD_BIND_ADDRESS (127.0.0.1 for local-only)

## 10. EOS Observability (observability.go)
- Telemetry ring buffer: 1000 events max, newest last
- WebSocket client monitor: 200 sessions max, 500 messages per session
- Tracks: session ID, path, connected/disconnected timestamps, message direction/command/headers/body

## 11. EOS Player Data Storage (gateway_playerdata.go)
- Files stored flat on disk: `playerdata/{deploymentId}/{productUserId}/{filename}`
- Access endpoint returns "presigned" URLs pointing back at the gateway
- Read/write through separate /data/ endpoints
- MD5 hash + last modified reported for existing files
- Path traversal protection (security review finding F1)

## 12. RTC / Voice (rtc.go)
- LiveKit-style HS256 room tokens for voice chat
- Server: `ws://94.72.120.104:7880`
- Room names: `lobby-{lobbyId}`
- Tokens: 6-hour expiry, canPublish + canSubscribe
- Secrets from env: RTC_API_KEY, RTC_API_SECRET

## 13. HalcyonSocket Security (agenthub_security.go + security.go)
- **Agent authentication:** Token-based (kind "agent") or IP allowlist (SOLARA_AGENT_ALLOWED_IPS)
- **Line size cap:** 64KB per protocol line (prevents memory exhaustion)
- **Box-name hijack protection:** New connection claiming existing box name requires valid token or same IP
- **Launch ownership tracking:** Only the connection that received a spinup can report its result
- **Heartbeat re-validation:** Agent tokens checked on every heartbeat, revoked = disconnect
- **Spin-up input validation:** Regex validation for map, region, box, name, args
- **Denied flags:** execcmds, exec, run, abslog, userdir, serverapikey, dashboardapikey, registerip, backendhost, etc.
- **Control surface auth:** All :9095 HTTP routes require admin credential

## 14. Mothership Shared Groups (sharedgroup.go)
- Key/value data store shared between players (PlayFab-style)
- CRUD: create, get, update (merge/remove keys), delete
- Member management: add/remove members per group
- Used for shared game state across players

## 15. Mothership Moderation Exports (bans_export.go + mutes_export.go)
- **Bans:** ActiveBans lists all unexpired bans, includes Meta ID + username resolution
- **LiftBans:** Sets ExpiresAt=now, resolves across linked accounts
- **Mutes:** Stored in MothershipMuteDbObject, with optional reason in separate collection
- **ActiveMutes:** Newest first, includes seconds_left calculation
- **AddMute:** Replaces existing active mute, 0=permanent, max 525600 minutes (1 year)
- **LiftMutes:** Deletes mute + its note

## 16. Mothership Static Content (static.go)
- Serves static.aa-mothership.com objects (midnight redirects traffic here)
- Embedded files: index.json, TOS0302.txt, PrivacyPolicy0302.txt
- Exact bytes from live CDN (2026-10-31), matching ETags and timestamps

## 17. Per-Server Identity (serverid_auth.go)
- Server tokens (kind "server") accepted alongside static SERVER_API_KEY
- Static key works in compat mode (with deprecation warning)
- SOLARA_REQUIRE_SERVER_TOKENS=1 rejects static keys entirely
- Route labels sanitize paths (digits replaced with "*")

## 18. Server Bootstrap (host/host.go + main.go)
- Entry: `solara serve [--config Release|Debug]`
- Subcommands: serve, import-litedb, check-secrets, snapshot (create/list/verify/restore/prune), server-token
- Build() startup order (mirrors Program.cs exactly):
  1. ModuleInitialize() (optional self-elevation)
  2. Check legacy secrets configured
  3. Open database (Release=production.solara.db encrypted, Debug=development.solara.db unencrypted)
  4. Register 18 database collections in original order
  5. Add servers in registration order: A2StationDb(:78), AresDashboard(:8080), Mothership(:90), EosGateway(:50), EosWs(:80), HalcyonSocket(:9095/:9100)
  6. Wire ServerWatchdog.TakeDeploymentOffline hook + HalcyonSocket admin key to dashboard auth
  7. Push station ACLs to EOS gateway, build service provider (constructs + starts all servers in order)
  8. Start snapshot scheduler
- Shutdown: reverse order, then close database

## 19. Database Collections (18 pre-registered)
- Ares (9): UserDataResponse, RoleResponse, DrafterGrant, StationDbObject, DeploymentDbObject, ServerEventDbObject, StationEventDbObject, EventSignupDbObject, UserApiKeyDbObject
- Mothership (9): MothershipPlayerDbObject, MothershipSessionDbObject, MothershipV2PlayerDbObject, MothershipAssociationDbObject, MothershipLinkDbObject, MothershipSharedGroupDbObject, MothershipReportDbObject, MothershipBanDbObject, MothershipMuteDbObject
- Solara: ServerTokenDbObject

## 20. Database Engine (docdb package)
- Storage: bbolt (Go B+tree), one bucket per collection, keyed by 12-byte ObjectId
- Encryption: AES-256-GCM with PBKDF2-SHA256 (100k iterations, 32-byte key)
- Collection naming: "_" + first 7 hex of MD5(typeName) + "_" + lower(typeName)
- Document codec: LiteDB extended-JSON ($oid, $date, $binary, $numberLong)
- BsonMapper defaults: TrimWhitespace=true, EmptyStringToNull=true, Id->_id, case-insensitive queries

## 21. Secrets Configuration (10 required)
- JWT_SECRET, META_APP_SECRET, AUTOMATION_KEY, SERVER_API_KEY, ServerMasterKey
- QUEST_APP_SECRET, TURN_SECRET, RTC_API_KEY, RTC_API_SECRET, PRODUCTION_DB_PASSWORD

## 22. CLI Tools
- **a2inject:** DLL injector (LoadLibrary into A2-Win64-Shipping.exe, tails HalcyonA2.log)
- **pak-editor:** Web UI PAK file editor (.ini files, Oodle compression, backup/restore)
- **snapshot:** Database backup system (create/list/verify/restore/prune, safety snapshots, EOS state)

---

## 23. Key Architecture Patterns

### Server Identity (SEC-SID)
- Per-server tokens issued at spin-up, bound to deployment ID + station + box
- Token passed as both -ServerApiKey and -DashboardApiKey
- Revoked on: server exit, watchdog give-up, deliberate stop, restart
- Validated via serverid.Validate() with kind=KindServer
- Static key fallback with HALCYON_SERVER_API_KEY env var

### Database (docdb)
- Document-oriented storage (LiteDB-like) with collections
- Collections: users, stations, deployments, events, roles, bans, mutes, match_results, gaia_events, etc.
- FindOne/Find/FindAll/Insert/Update/Delete pattern
- 22 total storage collections across all services

### Fleet Architecture
- Multiple stations, each with multiple deployments (game server instances)
- Dashboard actions can be fleet-wide (?fleet=1) or station-scoped
- Cascading deletes: station deletion stops servers, removes EOS sessions, roles, events
- Deployment watchdog ensures servers stay up (auto-restart with circuit breaker)
