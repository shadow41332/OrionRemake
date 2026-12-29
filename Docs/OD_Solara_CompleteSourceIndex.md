# OD Solara Complete Source Index

**Total files read: 48+ Go source files + specedit.h (9324 lines) + 3 Server/ C++ headers**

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
