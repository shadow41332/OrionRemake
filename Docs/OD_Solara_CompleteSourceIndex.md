# OD Solara Complete Source Index

**Total files read: 118 Go source files + specedit.h (9324 lines) + 3 Server/ C++ headers**
**ALL Go source fully read: mothership (32), ares (30), eos (6+4 models), halcyonsocket (5), docdb (6), hosting (6), secrets (1), serverid (2), logging (1), stj (3), dotnet (2), di (1), snapshot (4), host (5), pak (6), cmd/solara (3), cmd/a2inject (1), cmd/pak-editor (6).**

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

## Package: secrets (Credential Management)

| File | Lines | Description |
|------|-------|-------------|
| secrets.go | 76 | Env-first credential loader. Lookup: SOLARA_<NAME> env var, then config/legacy-secrets.env (KEY=VALUE). 10 known secrets: JWT_SECRET, META_APP_SECRET, AUTOMATION_KEY, SERVER_API_KEY, ServerMasterKey, QUEST_APP_SECRET, TURN_SECRET, RTC_API_KEY, RTC_API_SECRET, PRODUCTION_DB_PASSWORD. Missing() reports unconfigured. |

## Package: serverid (Per-Server Identity Tokens, SEC-SID)

| File | Lines | Description |
|------|-------|-------------|
| serverid.go | 460 | Token store: sst1_ prefix + 32 random bytes (base64url), only SHA-256 hash stored. Two kinds: "server" (bound to deployment ID) and "agent" (bound to box name). Sliding idle expiry + absolute expiry. Issue/Validate/Revoke/RevokeDeployment/Prune/List. Default TTLs: server 24h idle/30d max, agent 30d idle/365d max. Env-tunable via SOLARA_SERVER_TOKEN_IDLE_HOURS/MAX_DAYS. |
| policy.go | 92 | Strict mode (SOLARA_REQUIRE_SERVER_TOKENS=1): rejects static shared keys, requires per-server tokens. StaticKeyAllowed: deprecation warnings rate-limited 1/hr/route. TokenFromHeaders: checks x-server-api-key then x-api-key headers. |

## Package: logging (Serilog Port)

| File | Lines | Description |
|------|-------|-------------|
| logging.go | 143 | Serilog reproduction: console + daily rolling file sinks. Per-bucket Logger (Debug/Information/Warning/Error/Fatal). Serilog message template rendering with :lj semantics. Rolling file with sequence numbering. Main = global "Main" bucket. |

## Package: stj (System.Text.Json Port)

| File | Lines | Description |
|------|-------|-------------|
| element.go | 574 | JsonElement/JsonDocument reproduction: ValueKind enum (Undefined/Object/Array/String/Number/True/False/Null), case-sensitive GetProperty, TryGetProperty (last-wins), GetString/GetBoolean/GetInt32/GetInt64/GetDouble, EnumerateObject/Array, GetRawText. Full JSON parser with UTF-16 surrogate support. |
| encode.go | 413 | Marshal/MustMarshal/MarshalString: struct -> JSON with PascalCase field names, Marshaler interface, Raw type for pre-encoded JSON, Obj (ordered object via KV pairs), O() builder. Field cache with JsonPropertyName/JsonIgnore tags. WriteString with \uXXXX escaping. |
| decode.go | 309 | Unmarshal/FromElement/MustUnmarshal: JSON -> struct, case-sensitive by default (CaseInsensitive option), AllowReadingFromString for numbers. DateTime deserialization via dotnet.ParseSTJ. Unknown properties ignored. |

## Package: dotnet (.NET Compatibility Layer)

| File | Lines | Description |
|------|-------|-------------|
| datetime.go | 293 | System.DateTime reproduction: 100ns ticks since 0001-01-01, Kind (Unspecified/Utc/Local), FromTicks/FromTime/UtcNow/Now, Add/Sub/Compare, ToString() with format strings, ParseSTJ for System.Text.Json round-trip format. Ticks constants: TicksPerMillisecond=10000, unixEpochTicks=621355968000000000. |
| misc.go | 164 | .NET primitives: Exception type (Type+Message), Throw (panic), NewGuid/NewGuidN/FormatGuid/TryParseGuid, CreateRandomString, RandomNext, ObjectId (LiteDB 12-byte: timestamp+machine+pid+increment), FormatDouble/FormatSingle (.NET shortest round-trip), FormatBool ("True"/"False"). |

## Package: di (Dependency Injection)

| File | Lines | Description |
|------|-------|-------------|
| di.go | 153 | DependencyInjection port: singletons only, first-registration-wins, eager init in registration order. Builder/CompositeProvider/ServiceHost. Known quirk: HasCtorParams + pre-built impl = Instance stays nil (affects AstraDatabaseManager, servers use static Program.Database instead). |

## Package: snapshot (Point-in-Time Database Backup)

| File | Lines | Description |
|------|-------|-------------|
| snapshot.go | 343 | Create/CreateOffline: SHA-256 hashed files, manifest.json (solara-snapshot/1 format), .meta sidecar copy, optional EOS sessions.json/lobbies.json capture. Labels: "keep" and "pre-restore" are prune-protected. |
| verify.go | 267 | Verify: file hashes against manifest, bbolt structural check, document count comparison, password validation. VerifyResult cached in verify.json. List/Resolve/Prune helpers. |
| scheduler.go | 146 | Automatic snapshots: startup + periodic (default 6h via SOLARA_SNAPSHOT_INTERVAL_HOURS), prune to keep (default 28 via SOLARA_SNAPSHOT_KEEP). Each snapshot is verified immediately. Errors logged, never fatal. |
| restore.go | 230 | Restore: safety snapshot of live DB first (pre-restore label), then copy-and-verify from snapshot dir. Checks DB not in use (ErrInUse). Replaces .solara.db + .meta + optional EOS files. |

## Package: host (Process Host / Main Entry)

| File | Lines | Description |
|------|-------|-------------|
| host.go | 280 | Main entry point port (Program.Main + HostApplication). Build(): ModuleInitialize, open database (production.solara.db), register 18 CLR type names for collection compatibility, wire DI (di.ServiceHost), hook TakeDeploymentOffline -> serverid.RevokeDeployment + ares.TakeDeploymentOffline. Run/Shutdown lifecycle. |
| snapshots.go | 55 | StartSnapshotScheduler: wires snapshot.Scheduler to database + EOS directory. DatabasePath/DatabasePasswordFor helpers. |
| module_initialization.go | 28 | ModuleInitialize: optional self-elevation (MOTHERSHIP_SELF_ELEVATE=1), init Main logger. |
| elevate_windows.go | 25 | Windows: ShellExecute "runas" verb for privilege escalation. |
| elevate_unix.go | 29 | Unix: sudo re-exec for privilege escalation. |

## Package: pak (UE4/5 PAK File Reader/Writer)

| File | Lines | Description |
|------|-------|-------------|
| v11.go | 722 | PAK v10/v11 (UE 4.26+/UE5) index parser: primary index, path hash index (FNV64), full directory index. Encoded entries with compression method (6-bit), block count, encryption flag. Round-trip faithful (re-serializing reproduces original bytes). |
| save.go | 503 | Safe replace pipeline: write tmp, verify SHA-256, backup original (.original + timestamped .bak-*), atomic swap. DefaultKeepBackups=10. Restore from backup. ErrFileInUse detection. |
| rebuild.go | 395 | Stream-copy rebuild: replace entry data while preserving pak structure. Oodle recompression support (Kraken codec). v11 index rewrite with new offsets. Physical order preservation. |
| verify.go | 273 | Full pak verification: footer sanity, index hash, per-entry SHA-1 (skips encrypted), optional source comparison (unchanged entries must be byte-identical). |
| writer.go | 128 | WriteNew: creates v8 paks (legacy index, 5 compression slots) for testing. |
| writer11.go | 187 | writeNewV11: creates v11 paks with primary + path hash + full directory indexes for testing. |

## Package: eos/models (EOS SDK Data Types)

| File | Lines | Description |
|------|-------|-------------|
| misc.go | 100 | EosOAuthTokenResponse (bearer token, org/product/sandbox/deployment IDs), EosSessionInfo (server browser entry, default bucket "A2_4729" build 4729), EosTelemetryRequest/Event, EosTurnCredentialsResponse (TURN relay creds). |
| matchmaking.go | 140 | EosFilterCriterion (key/op/value), EosFilterRequest (default maxResults=100), EosMatchmakingResponse/Session (full session state: players, settings, attributes), EosSessionAttributes (SERVERNAME_s, ADDRESS_s, PUBLICPORT_s, BUILDUNIQUEID_l, BANTICHEATPROTECTED_b=true, BISDEDICATED_b=true). |
| lobby.go | 170 | EosLobbyFilterRequest, EosLobbyResponse/Session (bucket "main", maxPublicPlayers=10, ownerPlatformId=4000, per-member MemberData, Lock token for mutations), EosLobbySettings (shouldAdvertise=true, allowMigration=true, rejoinAfterKick="open"), EosLobbyPlatforms (allowType="any"), EosLobbyMemberEntry (platformId=4000, platform="other"), EosLobbyCreateRequest/UpdateRequest. |
| dict.go | 110 | Insertion-ordered Dict[V] (Dictionary<string,V>), Set/TryGetValue/ContainsKey/Remove/Count/Clone, MarshalSTJ/UnmarshalSTJ. WriteElement/CompactElement for JsonElement.WriteTo reproduction. |

## Command: cmd/solara (Main CLI Entry)

| File | Lines | Description |
|------|-------|-------------|
| main.go | 100 | CLI dispatcher: `solara [serve]` (default), `solara import-litedb`, `solara check-secrets`. Subcommand registry for extensible commands. serve(): host.Build(config) then Run, clean shutdown on SIGINT/SIGTERM. |
| cmd_snapshot.go | 240 | `solara snapshot create/list/verify/restore/prune` CLI. Database lock detection (bbolt exclusive), offline-only CLI operations (live snapshots via scheduler). Full interactive restore with safety snapshot. |
| cmd_servertoken.go | 240 | `solara server-token issue/list/revoke/prune` and `solara agent-token issue/list/revoke` CLI. Database lock detection with 10s timeout. Token printed exactly once at issue (hash-only storage). |

## Command: cmd/a2inject (DLL Injector)

| File | Lines | Description |
|------|-------|-------------|
| main.go | 160 | Windows x64 DLL injector for HalcyonA2.dll into A2-Win64-Shipping.exe. LoadLibrary remote thread injection. Injects a COPY to avoid file locks during rebuilds. tailLog: watches %TEMP%\HalcyonA2.log for server-flip and crash markers. Default DLL path: C:\Users\drych\ProjectDrift\Solara\build\47031\x64\Release\HalcyonA2.dll. |

## Command: cmd/pak-editor (Local PAK Config Editor)

| File | Lines | Description |
|------|-------|-------------|
| main.go | 80 | Entry point: local HTTP server on 127.0.0.1 (random port), session token auth, Oodle DLL auto-detection, opens browser automatically. Graceful shutdown waits for running saves. |
| server.go | 380 | HTTP API + embedded UI server. Routes: POST /api/scan, GET /api/file, POST /api/validate, POST /api/save, GET /api/jobs/{id}, GET /api/backups, POST /api/restore, GET/POST /api/settings. DNS rebinding protection (127.0.0.1/localhost only). Security headers. Session token via X-Session-Token. One save/restore at a time (channel semaphore). |
| scan.go | 155 | Scan: resolves user path to Content/Paks/*.pak files (up to 6 levels deep). describePak: version, entries, config .ini files, Oodle requirement detection. Config file priority: DefaultEngine.ini, DefaultGame.ini first. |
| settings.go | 130 | Oodle DLL management: settings.json persistence (%APPDATA%\pak-editor\), DLL resolution chain (settings > PAK_EDITOR_OODLE_DLL env > exe-dir), hot-reload on settings change. |
| jobs.go | 50 | Background job manager for save/restore operations. Phase-weighted progress (writing 0-45%, verifying 45-85%, backing-up 85-97%, swapping 97-100%). |
| ui.go | 15 | Embedded React UI via go:embed all:ui (built from web/pak-editor). |

## Remaining

### Web Frontends (TypeScript/React, not Go)
- **web/dashboard/**: Next.js dashboard frontend (components/, app/, lib/, public/, tests/)
- **web/pak-editor/**: Vite + React PAK editor UI (src/)

### EOS Responses (JSON seed data)
- **eos/responses/matchmaking.json**: Empty session seed (must stay empty in production)
- **eos/responses/default_endpoints.json**: EOS endpoint configuration (~26KB)
- **eos/responses/custom_endpoints.json**: Custom EOS endpoint overrides (~26KB)

### Test Files
- ~20 _test.go files across all packages (lower priority)
