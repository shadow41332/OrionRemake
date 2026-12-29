# Orion Drift / Solara Complete Server Reference
## Extracted from rianfuller3's Solara Go Port (C# Halcyon -> Go)

---

## 1. Architecture Overview

Solara is a Go port of the original .NET 6 Halcyon backend. It runs 6 server components:

| Server | Port | Package | Purpose |
|--------|------|---------|---------|
| MothershipServer | :90 | `internal/mothership` | Auth, inventory, commerce, moderation, progression, shared groups |
| A2StationDbServer | :78 | `internal/ares` | Station DB, spec levels, netvar overrides, match results |
| AresDashboardServer | :8080 | `internal/ares` | Admin dashboard (React/Next.js), player management, grants |
| EosGatewayServer | :50 / :80 | `internal/eos` | Matchmaking gateway, lobby WebSocket, session management |
| HalcyonSocketServer | :9095 / :9100 | `internal/halcyonsocket` | Game server orchestration (HTTP + raw TCP agent hub) |
| EosWsServer | :80 WS | `internal/eos` | WebSocket relay for real-time events |

### Infrastructure
- **Hub:** Ubuntu at 20.55.26.98 (private 10.10.1.4), runs all Solara services + dashboard + halcyon-dist file server
- **Game Box 1:** Windows at 20.55.48.184 (private 10.10.1.10), agent `win-gamebox-1`
- **Game Box 2:** Windows at 20.83.58.255 (private 10.20.1.10), agent `win-gamebox-2`
- **Storage:** bbolt DB (production.solara.db), AES-256-GCM encrypted with PRODUCTION_DB_PASSWORD
- **Dashboard UI:** TypeScript/Next.js (web/dashboard/), served from :8080

---

## 2. Constants & IDs

```
ENVIRONMENT_ID  = "7f3a99dd-5598-4725-98cf-6538d28feb9f"
TENANT_ID       = "f3e9fb19"
META_APP_ID     = "2236834297114138"   (OD's Meta app, used for Quest attestation)
PORT            = 90                    (Mothership)
QUEST_EXPECTED_PACKAGE = "com.AnotherSaxaphone.GayTwo"
NONCE_CACHE_TTL = 12 hours
QUEST_BAN_MINUTES = 10080  (7 days)
```

### Secret Names (config/legacy-secrets.env)
- `JWT_SECRET` (HS256 signing)
- `META_APP_SECRET` (Meta Graph API)
- `AUTOMATION_KEY` (Mothership automation)
- `SERVER_API_KEY` (legacy server auth)
- `ServerMasterKey`
- `QUEST_APP_SECRET` (Station DB)
- `TURN_SECRET` (EOS Gateway)
- `RTC_API_KEY` / `RTC_API_SECRET` (WebRTC helper)
- `PRODUCTION_DB_PASSWORD` (bbolt encryption)

---

## 3. Authentication

### Quest Auth Flow (2-step)
1. **BeginQuestAuth** (POST /v1/auth/quest/begin)
   - Client sends device nonce
   - Server generates challenge nonce, caches it (12hr TTL)
   - Returns nonce for Meta attestation

2. **CompleteQuestAuth** (POST /v1/auth/quest/complete)
   - Client sends Meta attestation token from graph.oculus.com
   - Server verifies: package name, cert SHA256, nonce match, device integrity
   - On success: creates/links player, issues JWT session token
   - On failure: 7-day device ban (QUEST_BAN_MINUTES = 10080)

### JWT Structure (HS256)
```json
{
  "sub": "<playerId>",
  "did": "<deploymentId>",
  "env": "7f3a99dd-5598-4725-98cf-6538d28feb9f",
  "externalService": "quest",
  "externalServiceId": "<metaUserId>",
  "tid": "f3e9fb19",
  "exp": "+24 hours"
}
```

### Auth Hierarchy
1. `isTrustedServer` (x-server-api-key header, static key or per-server token)
2. `isAdmin` (server key OR session token with admin flag)
3. `isClient` (valid session token)

### Per-Server Identity Tokens (Solara Addition)
- Validates tokens in `x-server-api-key` via serverid package
- Compat mode: static SERVER_API_KEY still works with rate-limited deprecation warning
- `SOLARA_REQUIRE_SERVER_TOKENS=1` rejects static keys entirely

---

## 4. Storage

### 22 Collections (bbolt)
players, sessions, bans, mutes, reports, shared_groups, titles, environments, deployments, user_data, title_data, offers, offer_bindings, offer_displays, entitlements, transactions, inventory, progression_tracks, progression_trees, api_keys, notifications, analytics_events

### Key Models
- **MothershipV2PlayerDbObject**: PlayerId, ExternalProviderId (Meta ID), ExternalProviderUsername, LinkedAccountIds
- **MothershipBanDbObject**: BanId, PlayerId, Category, Reason, DurationMinutes, Metadata (source), CreatedAt, ExpiresAt
- **MothershipMuteDbObject**: MuteId, PlayerId, DurationMinutes (0=permanent), CreatedAt
- **MothershipSharedGroupDbObject**: SharedGroupId, Data (JSON object), Members (string array)
- **MothershipSessionDbObject**: SessionId, PlayerId, Token, Environment, ExpiresAt

### Collation Rule
LiteDB predicates (Find/FindOne/Count/Exists/DeleteMany) are **case-insensitive**. LINQ in-memory (.FindAll().Where()) is **case-sensitive**.

### Inventory Encoding
`base64(each_byte - 1 of UTF-8 JSON)` for quest blob data

### Snapshots
- Auto every 6 hours (SOLARA_SNAPSHOT_INTERVAL_HOURS), on startup (SOLARA_SNAPSHOT_ON_START)
- Keep 28 (SOLARA_SNAPSHOT_KEEP), AES-256-GCM encrypted
- Atomic writes: `.tmp-<name>` dir, fsync, rename
- Captures: production.solara.db, .meta sidecar, sessions.json, lobbies.json, manifest.json

---

## 5. Currencies & Commerce

### Currency Types
| Currency | Alias | Purpose |
|----------|-------|---------|
| HardCurrencyDriftium | Driftium | Premium currency (IAP or earned) |
| HardCurrencyTechPoints | Hypercubes | Tech tree socket currency |
| HardCurrencyJoules | Joules | Additional currency |

### Tech Tree (Mainframe / Upgrade Hive)
- Socket Costs: Lv1=100, Lv2=250, Lv3=500, PVP=500 Hypercubes
- Defined in techtree50451.go
- Unlock flow: check cost, deduct Hypercubes, mark node unlocked

### Meta IAP SKUs
| SKU | Type | Contents |
|-----|------|----------|
| driftium_1000 | consumable | 1000 Driftium |
| driftium_2200 | consumable | 2200 Driftium |
| driftium_5000 | consumable | 5000 Driftium |
| driftium_11000 | consumable | 11000 Driftium |
| hypercubes_200 | consumable | 200 Hypercubes |
| hypercubes_440 | consumable | 440 Hypercubes |
| hypercubes_1000 | consumable | 1000 Hypercubes |
| hypercubes_2200 | consumable | 2200 Hypercubes |
| bundle_klaus_breaker | durable | 7 items |

### Storefront Display Categories
1. **IAP** (real-money packs)
2. **Alacarte** (individual items for Driftium)
3. **DriftiumPacks** (Driftium bundles)
4. **HypercubePacks** (Hypercube bundles)

### Purchase Flow
1. Client sends purchase request with Meta receipt
2. Server verifies entitlement via Meta Graph API (`verify_entitlement`)
3. Consumes entitlement (`consume_entitlement`)
4. Grants items/currency to player inventory

### Full Catalog User Allowlist
3 player IDs get `a2CurrencyQuantity = 1,000,000` (dev/test accounts with full catalog access)

---

## 6. Moderation

### Bans
- **Global Ban**: Permanent = 100 years (52,560,000 min), 3-second cache refresh, error code 40301
- **Mothership Bans**: Timed bans with category, reason, source metadata
- Ban message format includes player-visible reason
- `LiftBans(playerId)`: Sets ExpiresAt to now (records kept), resolves linked Meta IDs
- `ActiveBans()`: Lists unexpired bans newest-first with Meta ID/username resolution

### Mutes (Voice Mutes)
- Separate from bans, stored in MothershipMuteDbObject collection
- DurationMinutes = 0 means permanent
- Max reason length: 120 characters
- Solara-only MothershipMuteNoteDbObject stores reason + moderator name
- Game servers fetch active mute list via GET /v1/deployments/{id}/mutes
- `AddMute(playerId, minutes, reason, by)`: Replaces existing active mute
- `LiftMutes(playerId)`: Removes all mutes + notes for player

### Reports
- `ClientCreateReport`: Players report other players with category + reason
- `ListModeration`: Dashboard lists all reports/bans/mutes

### Celestial Anticheat
- Native library: `libmidnight.so`
- IP-based trust window: 2 hours
- JWT: HS256 for client-server trust
- Modes: `off` / `log` / `enforce` (CELESTIAL_MODE env var)
- OBB hash validation for APK integrity

---

## 7. EOS Gateway (Matchmaking)

### Core Structure (gateway.go, gateway_handlers.go)
- Runs on :50 (HTTP) and :80 (HTTP/WS)
- Session management: create/update/delete player sessions
- Lobby system: create/join/leave/update lobbies
- WebSocket (lobbyws.go): Real-time lobby state updates
- JWT factory (jwt.go): Session token issuance

### Key Endpoints
- POST /sessions: Create matchmaking session
- DELETE /sessions/{id}: Remove session
- POST /lobbies: Create lobby
- POST /lobbies/{id}/join: Join lobby
- POST /lobbies/{id}/leave: Leave lobby
- WebSocket /lobbies/ws: Real-time lobby updates (subprotocol negotiation)

### State Files
- sessions.json: Serialized session state (captured in snapshots)
- lobbies.json: Serialized lobby state (captured in snapshots)

---

## 8. HalcyonSocket (Game Server Orchestration)

### Agent Hub (TCP :9100)
- Raw TCP, newline-delimited JSON protocol
- IP allowlist authentication
- Message types inbound: `hello`, `heartbeat`, `spunup`, `exited`, `probe_result`
- Message types outbound: `probe`, `kill`, `spinup`
- Agent heartbeat: every 30 seconds
- Stale reap: 90 seconds without heartbeat
- Pick algorithm: most free capacity on agent

### HTTP Control (:9095)
- GET /agents: List connected agents with server counts
- POST /spinup: Request new game server launch
- GET /watchdog: Current watchdog state for all servers
- POST /watchdog/retire: Mark server as retired
- POST /watchdog/resume: Resume retired server

### Watchdog (Game Server Health)
- Tick interval: 10 seconds
- Game server heartbeat: expected every 5 seconds
- **3 Restart Verdicts:**
  1. `process-exited`: Agent reported process exit
  2. `engine-frozen`: No heartbeat for 90 seconds
  3. `silent`: No heartbeat for 180 seconds
- Startup grace: 300 seconds (5 min)
- Cooldown between restarts: 180 seconds
- **Circuit breaker**: 3 restarts within 30 minutes = server held, manual intervention needed
- Per-server token issuance on spin-up

---

## 9. Ares (Station DB / Dashboard)

### Spec Levels Store (spec_levels_store.go)
- File-based level storage in `spec_levels/` directory
- Atomic writes (write to .tmp, rename)
- Case-insensitive level names
- Autoload flags (mark levels to load on server start)
- Server auth: `x-server-api-key` header
- CRUD: Create/Read/Update/Delete/List levels

### Dashboard Server (:8080)
- Serves Next.js dashboard (web/dashboard/)
- Admin authentication via dashboard key
- Player lookup, ban/mute management, grants, server status
- Scoped tokens: Fine-grained permissions for dashboard users
- Dashboard hardening: Rate limiting, IP restrictions, CSRF protection

### Gaia (Matchmaking/Server Allocation)
- Server allocation for matches
- Integration with HalcyonSocket for game server spin-up

### Match Results
- POST match results from game servers
- Stats tracking, win/loss recording

### Netvar Overrides
- File-based network variable override storage
- Apply runtime config changes to game servers without restart

### Notifications
- In-game notification delivery system
- Stored notification templates

---

## 10. Shared Groups

### CRUD Endpoints
- POST /v1/server/sharedgroup (create, requires admin)
- GET /v1/sharedgroup/{group_id} (read)
- PUT /v1/sharedgroup/{group_id} (update data/remove keys)
- DELETE /v1/sharedgroup/{group_id} (delete)
- GET /v1/sharedgroup/{group_id}/data (get group data)
- POST /v1/sharedgroup/{group_id}/members (add members)
- DELETE /v1/sharedgroup/{group_id}/members (remove members)

### Structure
- SharedGroupId (auto-generated or specified)
- Data: JSON key-value store (stj.Obj, ordered)
- Members: Array of player IDs

---

## 11. Progression System

### Build 50451 State
- ClientGetProgression returns empty Results array (no progression data from original service)
- Track/tree definitions not available
- XP/progress increment via progression.go

### Quest Rewards
- TSV-based mapping (quest ID -> transaction ID)
- Idempotent grants (safe to re-grant)
- Backfill at startup
- 75 quest reward mappings

---

## 12. Static Content

### Served from Mothership (static.go)
- `/index.json` (application/octet-stream, captured from CDN 2026-10-26)
- `/TOS0302.txt` (text/plain, 2026-03-02)
- `/PrivacyPolicy0302.txt` (text/plain, 2026-03-02)
- Exact ETags and Last-Modified headers preserved from original CDN

### Titles System
- Title/Environment/Deployment hierarchy
- TitleData for board textures

---

## 13. 282 HTTP Endpoints (Full Route Table)

See `Docs/OD_OriginalRoutes.tsv` for the complete list of all 282 endpoints across all 6 servers.

### Key Route Groups
- `/v1/auth/*` (Quest/Rift/Steam auth, session management)
- `/v1/client/*` (Inventory, equipped, currency, commerce, progression)
- `/v1/server/*` (Server-side operations, bans, mutes, shared groups)
- `/v1/moderation/*` (Reports, ban automation)
- `/v1/associations/*` (Player linking)
- `/v1/sessions/*` (EOS matchmaking sessions)
- `/v1/lobbies/*` (EOS lobby management)
- `/api/*` (Dashboard REST API)
- `/agents` (HalcyonSocket agent management)
- `/spinup` (Game server launch)
- `/watchdog` (Health monitoring)

---

## 14. DLL Injection System

### Server/ C++ Code
- `HalcyonA2.dll`: Injected into UE game server process
- Build: `MSBuild.exe HalcyonA2.vcxproj -p:GameBuild=50451 -p:Configuration=Release -p:Platform=x64`
- All servers run with `-SpecEdit -SpecEditSandbox` flags
- All servers run with `-ServerName=Halcyon`
- Agent injects ~60s after process starts

### specedit.h (9324 lines)
- Level editor (spec editor) functionality
- Luau behavior system field probing
- Build-specific memory offsets for game internals
- Full reference in `Docs/OD_SpecEdit_Reference.md`

### Deploy Flow
1. Build DLL on Windows with VS 2022+
2. SCP to hub's /opt/halcyon-dist/
3. Dry run on each game box
4. Deploy with owner's go-ahead (1 server at a time)
5. Rollback: upload previous DLL and redeploy

---

## 15. Infrastructure Packages

| Package | Files | Purpose |
|---------|-------|---------|
| docdb | bytedata, codec, collection, database, import, snapshot_support | LiteDB-compatible bbolt storage |
| hosting | binding, request, results, server, static_files, storage_container | HTTP server framework (C# Halcyon compat) |
| host | host, snapshots, module_initialization, elevate_* | Process hosting, snapshot scheduling |
| stj | decode, encode, element | System.Text.Json compatible JSON (byte-exact) |
| dotnet | datetime, misc | .NET semantics (DateTime, Guid, string formatting) |
| di | di | Dependency injection |
| secrets | secrets | config/legacy-secrets.env + env var loader |
| serverid | serverid, policy | Per-server identity tokens |
| logging | logging | Serilog-compatible logging |
| snapshot | snapshot, scheduler, restore, verify | Database snapshot system |
| pak | v11, save, rebuild, verify, writer, writer11 | PAK file manipulation |

---

## 16. Data Files Reference

All in `Docs/` directory:

| File | Lines | Description |
|------|-------|-------------|
| OD_ItemCatalog_50451.tsv | 612 | Full 609-item catalog from build 50451 |
| OD_TechTree_50451.tsv | 79 | Complete tech tree structure |
| OD_QuestRewards_50451.tsv | 75 | Quest ID to transaction ID mappings |
| OD_KnownRewards_50451.tsv | 35 | Transaction reward definitions |
| OD_KioskItems_50451.tsv | 55 | Kiosk display index to item mappings |
| OD_KioskExclude_50451.tsv | varies | Items excluded from kiosk sale |
| OD_OriginalRoutes.tsv | 282+ | All HTTP endpoints across 6 servers |
| OD_SpecEdit_Reference.md | varies | specedit.h analysis |
| OD_Solara_ServerArchitecture.md | varies | Earlier architecture overview |

---

## 17. Deployment & Migration

### Deployment
- Azure subscription with private network between hub and game boxes
- Game boxes only reachable via hub SSH tunnel
- Ed25519 SSH keys per person, IP allowlisted in Azure NSG
- Dashboard admin key in `/etc/halcyon/dashboard.env` (root only)

### Data Migration (LiteDB to Solara)
1. Stop original backend
2. Export with litedb-export tool (requires .NET 6+, LITEDB_PASSWORD for production)
3. Import: `solara import-litedb --from ./export --config Release`
4. Same collection names, document member names, _id ObjectIds

### Snapshot Restore
1. Stop service
2. `solara snapshot list --verify`
3. `solara snapshot restore <name>` (takes safety snapshot first)
4. Start service

---

## 18. Key Behavioral Notes

### JSON Fidelity
- stj package reproduces System.Text.Json byte-exact output
- Anonymous objects: `stj.O("key", value)` preserves insertion order
- Dictionary maps: `stj.Obj` with `.Set(k, v)` for ordered output
- jsonnode.go: Full mutable JSON tree (System.Text.Json.Nodes) for quest data manipulation

### Null String Handling
- C# string? -> Go *string
- LiteDB EmptyStringToNull: "" stored as nil on reload
- sv() helper: nil -> "" for display
- dbEq(): Case-insensitive comparison for LiteDB predicates

### Request Processing
- One request at a time per server (hosting layer mutex)
- Matches original single-threaded listener behavior

### Error Format
- JSON error body: `{"error": true, "code": <int>, "message": "<text>", "details": "<text>"}`
- Global ban: code 40301
- 500 errors: HTML page "Error while processing <MethodName>..."
