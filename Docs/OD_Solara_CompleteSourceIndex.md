# OD Solara Complete Source Index

**Total files read: 85 Go source files + specedit.h (9324 lines) + 3 Server/ C++ headers**
**All mothership (32), ares (30), eos (6), halcyonsocket (5), docdb (6), and hosting (6) source files fully read.**

## Package: mothership (Halcyon API port, :90)

| File | Lines | Description |
|------|-------|-------------|
| server.go | 276 | Bootstrap: PORT=90, META_APP_ID, ENVIRONMENT_ID, TENANT_ID, session tracking, startup goroutines |
| routes.go | ~350 | 110 Mothership API routes, middleware setup |
| auth_handlers.go | ~500 | Quest/Rift/Steam auth, JWT issuance, nonce validation, Celestial gate |
| helpers.go | 369 | JWT HS256, isTrustedServer/isAdmin/isClient guards, generic collection accessor |
| inventory.go | 445 | Item catalog (609 items), GetInventoryClient, fullCatalogueUser allowlist, currency aliases |
| commerce.go | 370 | Offers/Entitlements/Transactions CRUD, ClientPurchase, a2ApplyPurchase (atomic debit/credit) |
| storefront50451.go | ~300 | 4 display categories (IAP/Alacarte/DriftiumPacks/HypercubePacks), ATM packs, Christmas CLB |
| userdata.go | 372 | GetUserData/PostUserData, auto-completed quests, quest blob encoding (base64 + byte-1) |
| titles.go | 309 | Title/Environment/Deployment CRUD, TitleDataExtra (board URLs), dashboard editor |
| progression.go | 279 | Tracks/Trees with deployment bindings, ServerProgression echo |
| techtree50451.go | 279 | Embedded tech tree TSV, socket costs (100/250/500 Hypercubes), unlock/lock |
| progression50451.go | 27 | Empty Results[] stub (prevents 404) |
| players.go | 228 | Associations, Links, BulkPlayerLookup, BulkLinkLookup |
| moderation.go | 236 | ClientCreateReport, ServerCreateBan, ServerBulkBans, ListModeration, ServerActiveBan, ServerUnban |
| globalban.go | 178 | 100-year permanent bans, ban cache (3s refresh), banDenied error shape, loginBanCheck |
| celestial.go | 178 | IP-based anticheat trust (2hr TTL), OBB SHA256 validation, modes: off/log/enforce |
| questrewards.go | 235 | Embedded reward TSVs, ApplyQuestReward (idempotent), backfillQuestRewards at startup |
| iap.go | 152 | Meta Quest IAP SKUs, graph.oculus.com verify/consume, atomic consume-then-credit |
| grants.go | 126 | Admin dashboard grant/revoke for cosmetics and currency |
| sharedgroup.go | 151 | Shared group CRUD with key-value data store |
| meta.go | 311 | graph.oculus.com attestation verify, nonce verify, device ban |
| playername.go | 132 | "Player_<first8>" fallback, station-login username sync, backfillPlayerNames |
| jsonnode.go | 303 | System.Text.Json.Nodes compat layer, mutable JSON tree |
| strnull.go | 51 | Null-safe string helpers |
| bans_export.go | 57 | ActiveBans(), LiftBans() for dashboard |
| mutes_export.go | 135 | ActiveMutes(), AddMute(), LiftMutes(), 120 char reason max, 1 year max |
| serverlogin.go | 43 | Maps game-server DLL quest-fetch login to real player |
| static.go | 45 | Serves static.aa-mothership.com objects (index.json, TOS, PrivacyPolicy) |
| serverid_auth.go | 46 | Per-server identity tokens, strict/compat key policy |

## Package: ares (Station/Dashboard backend, :78 station, :8080 dashboard)

| File | Lines | Description |
|------|-------|-------------|
| program.go | 9 | Package-level Database variable |
| dashboard_server.go | 828 | AresDashboardServer :8080, 80+ dashboard routes, Meta SSO, board upload, netvars, config, whitelist |
| fleet.go | 70 | fleetLiveDeployments (3min heartbeat window), fleet-wide actions |
| gaia.go | 238 | Station announcer system (Wwise events), queue/poll, persistent event lists |
| notify.go | 211 | Player notification system, fleet-wide text notifications to chosen/all players |
| match_results.go | 218 | Match result tracking (500 per station), winner calc, seq-based polling |
| mutes.go | 96 | Voice mute API (game server poll + dashboard CRUD), fleet-wide |
| drafter_permissions.go | 152 | Spec editor drafting permissions (global/per-station scopes) |
| district_pops.go | 96 | Per-district player counts for station browser |
| netvar_overrides_file.go | 270 | Dashboard netvar overrides pushed as files, SHA1 version, atomic writes |
| netvar_dump_store.go | 280 | Full netvar/state dump per deployment (1.6MB netvars), memory + disk persistence |
| spec_levels_store.go | 524 | Saved Spec Editor levels (TSV files), CRUD, autoload, boot/status/desired |
| sandbox_proxy.go | 310 | Read-through S3 cache for sandbox content, dashboard listing |
| station_acl.go | 83 | Station access control whitelist, EOS gateway sync |
| titledata_boards.go | 110 | Feeds station board image URLs into Mothership client title data |
| dashboard_handlers.go | 751 | Station/deployment/event CRUD, bans, roles, role assignment, EOS sessions, telemetry, WS clients, members |
| dashboard_scoped_tokens.go | 525 | Scoped API tokens (20 permission types, station-scoped, SHA-256 hashed, expiry, revocation) |
| dashboard_auth.go | 242 | Auth preprocessor (admin key + session cookie + scoped token), Meta SSO JWT validation, brute-force lockout |
| dashboard_dtos.go | 206 | All dashboard request/response DTOs (Stats, User, Station, Deployment, Event, Ban, Role, Member, etc.) |
| dashboard_util.go | 198 | .NET semantics helpers (string comparison, list ops, JSON deserialization, stable sort) |
| dashboard_hardening.go | 167 | SEC-DASH-1 through 5: brute force throttle (10 fails/5min = 15min lockout), security headers, CSP, secret persistence |
| dashboard_users_admin.go | 201 | Paged user search (GET /api/users/search), per-user global permissions (role on station "global") |
| dashboard_drafters.go | 77 | Drafter (LE access) grant/revoke endpoints for Spec Editor |
| dashboard_gamebans.go | 55 | Mothership game bans: list active, lift, add (global ban, 0=permanent) |
| dashboard_grants.go | 69 | Item grant/revoke: grantable catalog, user inventory, give/take items and currency |
| dashboard_audit.go | 120 | Audit log: every mutating dashboard action recorded (actor, method, path, status, detail), durable docdb storage |
| dashboard_server_tokens.go | 81 | Per-server identity token listing and revocation (SEC-SID) |
| dashboard_titledata.go | 110 | Title data editor: known keys (motd, credits, boards, VoipSettings), CRUD with JSON validation |
| fuzzysharp.go | 473 | FuzzySharp 2.0.2 port: weighted ratio scorer, Levenshtein edit distance, min-heap top-5 extraction |

## Package: eos (EOS SDK port, WebSocket/STOMP layer)

| File | Lines | Description |
|------|-------|-------------|
| wsserver.go | 80 | EosWsServer :80, routes STOMP and lobby WebSocket connections |
| websocket.go | 274 | System.Net.WebSockets port on gorilla/websocket, keepalive, state machine |
| stomp.go | 202 | STOMP 1.2 protocol handler, heartbeat, frame encode/parse |
| rtc.go | 46 | LiveKit-style HS256 room tokens, SERVER_URL=ws://94.72.120.104:7880 |
| observability.go | 217 | Telemetry (1000 ring buffer), WS client sessions (200 cap), message tracking |
| netcompat.go | 198 | .NET runtime helpers (UTF-8/16 conversion, path combine, indented JSON) |

## Server/ (Game Server DLL, C++ headers)

| File | Lines | Description |
|------|-------|-------------|
| specedit.h | 9324 | Full Spec Editor server-side level editing system |
| GameOffsets.h | ~600 | Build-specific memory offsets for all game objects |
| erebus_director.inc | ~1000 | Erebus match director (ranked matchmaking orchestrator) |

## Key Architecture

### 6-Server Architecture
1. **Mothership** (:90) - Halcyon API (auth, inventory, commerce, progression, moderation)
2. **A2StationDbServer** (:78) - Game server API (deployments, heartbeat, GAIA, notify, mutes, match results, spec levels, sandbox proxy)
3. **AresDashboardServer** (:8080) - Admin dashboard (80+ routes, Meta SSO, board upload, config, whitelist, grants, bans)
4. **EosGatewayServer** (:443) - EOS SDK intercept (sessions, lobbies, matchmaking, friends, telemetry)
5. **EosWsServer** (:80) - WebSocket STOMP + lobby sockets
6. **LiveKit RTC** (ws://94.72.120.104:7880) - Voice chat rooms

### Auth Chain
1. Quest: BeginQuestAuth (nonce) -> CompleteQuestAuth (Meta attestation verify) -> Celestial anticheat gate -> JWT
2. Rift: ClientAuthRift (single step, fixed IDs, nonce verify)
3. Steam: 2-step, hardcoded steamId
4. All: JWT HS256 with sub/did/env/externalService/tid, 1hr expiry (session JWT: 24hr)

### Database: LiteDB (docdb package)
Collections: players, sessions, bans, mutes, reports, shared_groups, titles, environments, deployments, stations, roles, server_events, user_data, offers, entitlements, transactions, api_keys, gaia_events, match_results, drafter_grants, spec_levels, etc.

### Fleet Management
- Deployments heartbeat every few seconds (LastEvent timestamp)
- 3-minute live window (fleetLiveWindow)
- GAIA plays, notifications, netvar overrides all fleet-wide
- Match results tracked per station (500 kept, seq-based polling)

### Station Board System
- 14 board texture slots + shuttle poster + station announcement
- Images uploaded via dashboard -> written to disk -> URL in station config -> pushed via netvar overrides
- Board keys: BoardTextureUrl1-14, ShuttlePosterUrl, ShuttleUrl4-6, StationAnnouncement

### Spec Editor Saved Levels
- Tab-separated format files stored on disk
- CRUD via dashboard API
- Autoload/loaded flags, boot sequence, server status polling
- Level names: [A-Za-z0-9 _-]{1,64}

### Dashboard Auth System
- **Three credential types:** Master admin key (x-dashboard-key/x-api-key), session cookie (a2dash_session, HMAC-SHA256 JWT), scoped tokens (sdt1_ prefix)
- **Brute force protection:** 10 failed attempts in 5 minutes = 15 minute lockout per IP (SEC-DASH-1)
- **Security headers:** X-Content-Type-Options, X-Frame-Options, Referrer-Policy, CSP on index, no-store on /api/* (SEC-DASH-2)
- **Generated secrets:** Written to 0600 files instead of console (SEC-DASH-3)
- **Startup warnings:** Disabled enforcement, weak keys (SEC-DASH-4)
- **Bind address:** Optional DASHBOARD_BIND_ADDRESS for localhost-only (SEC-DASH-5)
- **Meta SSO:** auth.oculus.com, org ID 1458804674917108

### Scoped Token System (Solara Addition)
- 20 permission types: fleets.view, stats.read, users.read/ban/mute/inventory, catalog.read, stations.read/config/manage/delete/events/roles/gaia/notify, spec.read/write, drafters.read/write, sessions.read/write
- Station-scoped: tokens limited to specific stations/fleets, "*" for all
- SHA-256 hashed storage (secret shown once at creation)
- Expiry: by days or minutes (for Discord-signed short-lived sessions)
- Permission entries support "@station" scoping (e.g. "stations.read@fleet123")
- Route-level authorization via dashScopedRoutes table
- last_used tracking (at most once per minute)

### Audit Log System (Solara Addition)
- Every mutating dashboard action recorded via Next.js proxy
- Fields: timestamp, actor (Discord ID + name), method, path, status, detail (truncated to 500 chars), IP
- Durable docdb storage, survives restarts
- Searchable by actor, path, detail
- Master key only (not available to scoped tokens)

### Title Data System
- Known client keys: motd, credits, StationBrowserFlair, VoipSettings, BoardTextureUrl1-14, ShuttlePosterUrl, ShuttleUrl4-6
- Stored values override generated board URLs
- Clients download once at game start
- JSON validation for JSON-typed keys
- Max value size: 64KB

### Game Ban System
- Mothership bans (global, in-game moderation panel)
- Separate from station bans (per-station, dashboard)
- Dashboard can list, lift, and add global bans
- Duration in minutes (0 = permanent)

### Server Identity Tokens (SEC-SID)
- Issued via CLI only (never shown over HTTP)
- Dashboard can list and revoke
- Fields: prefix, kind, deployment_id, station_id, box, issued/expires/revoked timestamps

## Package: halcyonsocket (Game Server Allocator, :9095 HTTP + :9100 TCP)

| File | Lines | Description |
|------|-------|-------------|
| server.go | 329 | HalcyonSocketServer: HTTP control on 9095, agent TCP hub on 9100, RequestSpinUp with SEC-SID token binding, PendingNames/PendingStations for station-aware launches, WatchdogRows, retire/resume endpoints |
| watchdog.go | 743 | ServerWatchdog: 3 verdicts (process-exited, engine-frozen, silent), env-tunable knobs (60s heartbeat grace, 90s freeze, 180s silent, 300s startup, 180s cooldown), circuit breaker (3 restarts in 30min = GIVING UP), box adoption via probe, TakeDeploymentOffline hook, kill-then-replace restart, SEC-SID token revocation on exit/retire/give-up |
| security.go | 152 | :9095 auth (admin key or ServerMasterKey), spin-up input validation: map/region/box/name/args regex, max 32 args/2048 chars, denied flags (execcmds, exec, run, serverapikey, dashboardapikey, dashboarddeploymentid, registerip, etc.), prevents command injection |
| netcompat.go | 283 | ConcurrentDictionary[K,V], .NET string helpers, parseInt32 (invariant culture), decodeUTF8 (maximal subpart replacement), compareOrdinal (UTF-16), containsASCIIFold, formatF0 |
| models.go | 91 | DTOs: WatchdogBody, SuccessResult, WatchdogRow, WatchdogStatusResult, SpinUpBody/Result, AgentInfo/AgentListResult |

### Watchdog Decision Flow
1. **Retired?** Skip
2. **Cooldown?** (180s after last restart) Skip
3. **No box?** Ask all agents which box owns this pid (adoption)
4. **Agent disconnected?** Hold
5. **Process-exited reported by agent?** Restart immediately
6. **Never heartbeated?** Startup grace (300s), then hold
7. **Heartbeating + DispatchAge >= 90s?** -> `engine-frozen` restart
8. **Heartbeating normally?** -> `healthy`
9. **Silent < 180s?** -> `quiet, waiting`
10. **Silent >= 180s, agent just reconnected?** Wait for fresh heartbeat
11. **Silent >= 180s, probe not sent?** Ask agent if pid alive
12. **Probe says dead?** -> `process-exited` restart
13. **Probe says alive but silent?** -> `silent` restart

### Restart Circuit Breaker
- 3 restarts in 30 minutes = GIVING UP (retired permanently)
- Restart window resets after 30 minutes
- Each restart: TakeDeploymentOffline -> kill old pid -> spin up replacement with SAME deployment ID
- Server tokens revoked on exit, give-up, and deliberate stop

## Package: docdb (Database Layer, bbolt-backed LiteDB replacement)

| File | Lines | Description |
|------|-------|-------------|
| database.go | 315 | Database/Manager/Builder: bbolt storage, AES-256-GCM encryption (PBKDF2-SHA256 key, 100k iterations), FileSuffix=".solara.db", CollectionName = "_" + MD5(typeName)[:7] + "_" + lower(typeName), .meta sidecar |
| collection.go | 311 | Collection[T]: scan (cursor iteration), FindAll/Find/FindOne/FindById/Count/Exists, Insert (dup panics)/Update/Upsert/Delete/DeleteMany/DeleteAll/InsertBulk, PutRaw for imports |
| codec.go | 442 | LiteDB BsonMapper reproduction: extended JSON ($oid, $date, $binary, $numberLong, $numberDecimal), DateTime UTC ms storage, TrimWhitespace+EmptyStringToNull, EqFold/ContainsFold/HasPrefixFold for case-insensitive queries |
| bytedata.go | 176 | .meta sidecar: BinaryWriter format (7-bit length-prefixed UTF-8 strings), CollectionMetadata (name, type, MaxItems=100000), Created/LastModified timestamps, path fixup for cross-platform copies |
| import.go | 122 | ImportLiteDBExport: reads .jsonl files (one doc per line, LiteDB extended JSON), preserves original _id ordering, collections.meta sidecar for type mapping |
| snapshot_support.go | 216 | WriteSnapshot (live, read-tx consistent), SnapshotFile (offline), InspectFile (structural check + password verify), ProbeUnlocked, CollectionCount stats |

## Package: hosting (HTTP Framework, .NET AstraHttpServer port)

| File | Lines | Description |
|------|-------|-------------|
| server.go | 485 | Server: serial request pipeline (one at a time, as original), WebSocket upgrade detection, preprocessor chain, CORS auto-headers, OPTIONS 204, {param} route patterns, endpoint dispatch, 500 HTML error page, transport limits (2min read/write timeout, 64MB body cap) |
| request.go | 377 | Request: NameValues (case-insensitive query/form), path canonicalization (backslash, .., %2e normalization, security F1), JsonBody/.FormBody, Remote (Cf-Connecting-Ip > X-Real-Ip > socket), slash collapsing |
| results.go | 217 | Result interface + 40 status code factories (Ok through HttpVersionNotSupported), HtmlDocument, Configurable, ExceptionText (.NET exception formatting), serialize (primitive=text/plain, complex=JSON) |
| binding.go | 144 | Parameter binding: BindString/Int/Int64/Bool/Double, NullableInt, hex prefix support (0x, &h), Context helpers (QueryString/Int/Bool, HeaderString, BodyString/Value, RouteInt) |
| storage_container.go | 249 | StorageContainerProcessor: file storage with metadata.json, container CRUD endpoints, download/upload/delete (note: upload/delete broken in original due to JsonElement cast bug, preserved verbatim) |
| static_files.go | 115 | StaticFilesProcessor: file serving with extension lookup, index file fallback, MimeType map (40+ MIME types) |

### Remaining Unread Files
- **Test files** (~20 _test.go files): Lower priority, test coverage for all above systems
- **Internal packages:** host (process host), pak (PAK reader), secrets (env/file secrets), serverid (token identity), logging, snapshot, stj (JSON), di (dependency injection), dotnet (.NET compat)
- **EOS sub-packages:** responses/, models/ (EOS SDK type definitions)
- **web/ folder:** Next.js dashboard frontend
- **cmd/ folder:** CLI entry points
