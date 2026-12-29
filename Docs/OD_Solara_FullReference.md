# OD Solara Full Reference — Comp Build
> Complete technical reference extracted from the Solara source code (Go port of Halcyon .NET 6)
> For use in the OrionRemake project by Null Meridian Interactive

---

## 1. Architecture Overview

### 6 Server Components
| Server | Port(s) | Purpose |
|--------|---------|---------|
| **MothershipServer** | :90 | Core API: auth, inventory, commerce, progression, moderation, shared groups |
| **A2StationDbServer (Ares)** | :78 | Station/fleet config, spec levels, netvar overrides, match results, notifications |
| **AresDashboardServer** | :8080 | Admin dashboard web UI + REST API, scoped tokens, user admin |
| **EosGatewayServer** | :50/:80 | Matchmaking gateway, session management, server lifecycle |
| **HalcyonSocketServer** | :9095 (HTTP) + :9100 (TCP) | Game server agent management, watchdog, spin-up |
| **EosWsServer** | :80 (WS) | WebSocket relay for real-time game communication |

### Key Constants
- `ENVIRONMENT_ID`: `7f3a99dd-5598-4725-98cf-6538d28feb9f`
- `TENANT_ID`: `f3e9fb19`
- `META_APP_ID`: `2236834297114138` (OD's original)
- `OUR_META_APP_ID`: `1532012226671580` (Null Meridian)
- `OD_OCULUS_APP_ID`: `1226887463152993` (Air's)

---

## 2. Authentication

### Quest Auth Flow (2-Step)
1. **BeginQuestAuth** (POST `/v1/authentication/quest/begin`)
   - Client sends: `{UserId}`
   - Server generates 40 random bytes, base64url encodes as `AttestationNonce`
   - Returns: `{AttestationNonce}` (stored for 5 min)

2. **CompleteQuestAuth** (POST `/v1/authentication/quest/complete`)
   - Client sends: `{UserId, AttestationToken, MetaNonce}`
   - Server verifies via `graph.oculus.com/WEB_TOKEN/WEB_TOKEN?fields=is_valid,integrity_verdict`
   - Checks: package name, app integrity (StoreRecognized), cert digest
   - Issues JWT on success

### Meta Attestation Checks
- Package: `com.AnotherSaxaphone.GayTwo`
- App integrity: must be `StoreRecognized`
- Cert digest: `db0b8c3d...`
- Device integrity verified
- Security patch days checked
- 7-day device ban on tamper detection

### JWT Structure
- Algorithm: HS256 with `JWT_SECRET` env var
- Expiry: 24 hours
- Claims: `sub` (playerId), `did` (deploymentId), `env` (ENVIRONMENT_ID), `externalService`, `externalServiceId`, `tid` (TENANT_ID), `nbf`, `exp`, `iat`

### Auth Hierarchy
1. `isTrustedServer` (SERVER_API_KEY or per-server token)
2. `isAdmin` (ADMIN_API_KEY or SERVER_API_KEY + admin flag)
3. `isClient` (valid JWT)
4. `isAuthorized` (any of the above)

### Per-Server Identity Tokens
- Static SERVER_API_KEY still works in compat mode
- Per-server tokens (Kind "server") issued via `serverid.IssueSpec`
- `SOLARA_REQUIRE_SERVER_TOKENS=1` rejects static keys

---

## 3. Player Data

### 22 Storage Collections
players, sessions, bans, mutes, reports, shared_groups, titles, environments, deployments, user_data, title_data, offers, offer_bindings, offer_displays, entitlements, transactions, inventory, progression_tracks, progression_trees, api_keys, notifications, analytics_events

### Inventory Encoding
- Base64 of (each byte - 1) JSON blob
- Same encoding for `player_inventory` and `player_quests`
- Decode: `base64decode(value)` then increment each byte by 1, then parse as JSON

### Player Associations (V2)
- Links Meta account to Mothership player ID
- Fields: PlayerId, ExternalProviderId (Meta ID), ExternalProviderUsername
- BulkPlayerLookup: batch resolve player IDs to Meta info
- BulkLinkLookup: batch resolve Meta IDs to player IDs

### Full Catalogue Allowlist
Only these Meta account IDs get all cosmetics unlocked:
- `28147570424869138`
- `27955102177488739`
- `28327711050183927`

---

## 4. Ranked System (COMP BUILD)

### Tiers (from Dev GC)
| Tier | Min Rating | Max Rating | Icon |
|------|-----------|-----------|------|
| Bronze | 0 | 999 | bronze |
| Silver | 1000 | 1499 | silver |
| Gold | 1500 | 1999 | gold |
| Platinum | 2000 | 2499 | platinum |
| Diamond | 2500 | 2999 | diamond |
| All Star | 3000+ | - | allstar |
| **Top #50** | Leaderboard | Top 50 players | - |

---

## 5. Currencies & Commerce

### Currency Types
- `HardCurrencyDriftium` — primary premium currency
- `HardCurrencyTechPoints` — Hypercubes
- `HardCurrencyJoules` — third currency

### Meta IAP SKUs
| SKU | Type | Contents |
|-----|------|----------|
| `driftium_1000` | consumable | 1000 Driftium |
| `driftium_2200` | consumable | 2200 Driftium |
| `driftium_5000` | consumable | 5000 Driftium |
| `driftium_11000` | consumable | 11000 Driftium |
| `hypercubes_200` | consumable | 200 Hypercubes |
| `hypercubes_440` | consumable | 440 Hypercubes |
| `hypercubes_1000` | consumable | 1000 Hypercubes |
| `hypercubes_2200` | consumable | 2200 Hypercubes |
| `bundle_klaus_breaker` | durable | 7 items bundle |

### IAP Flow
1. `verify_entitlement` — check Meta entitlement exists
2. `consume_entitlement` — consume and credit currencies/items

### Storefront
- 4 display categories: IAP, Alacarte, DriftiumPacks, HypercubePacks
- Alacarte items: 800 Driftium each
- Item catalog: 609+ items from build 50451

### Tech Tree (Mainframe/Upgrade Hive)
Socket costs:
- Level 1: 100 Hypercubes
- Level 2: 250 Hypercubes
- Level 3: 500 Hypercubes
- PVP: 500 Hypercubes

---

## 6. Moderation System

### Bans
- **Permanent ban** = 100 years (52,560,000 minutes)
- Error code: 40301
- 3-second cache refresh
- Resolves across linked accounts (Meta ID lifts all linked players)
- Ban message format includes time-based display

### Ban Endpoints
- `ClientCreateReport` — player files report
- `ServerCreateReport` — server files report
- `ServerCreateBan` — issue ban
- `ServerBulkBans` — batch ban
- `ListModeration` — list all moderation actions
- `ServerActiveBan` — check active ban
- `ServerUnban` — lift ban

### Mutes (Voice)
- Permanent (0 min) or timed (max 525,600 min = 1 year)
- Reason: max 120 characters
- Active mute replaces existing one
- Game servers fetch active list via GET `/v1/deployments/{id}/mutes`
- Muted player silenced for everyone, sees "MUTED FOR N MINUTES" board

---

## 7. Celestial Anticheat

- Native library: `libmidnight.so`
- POST `/v1/celestial/token`
- IP-based trust: 2 hours
- JWT: HS256
- Modes: `off`, `log`, `enforce`
- OBB hash validation
- Device ban on tamper: 7 days

---

## 8. Quest Reward System

- TSV-based mapping (quest ID -> transaction ID)
- Idempotent per (player, quest, rewardVersion, transaction)
- Backfill at startup
- Quest blob: decoded by incrementing each byte then parsing JSON
- Auto-complete from file
- Rewards granted on save of `player_quests`

### Known Reward Values
- Driftium: 200, 250, 500
- Hypercubes: 5, 10, 25, 50, 100, 200
- Plus cosmetic item rewards

---

## 9. HalcyonSocket (Game Server Management)

### Agent Hub (TCP :9100)
- Raw TCP, newline-delimited JSON
- Agent heartbeat: every 30 seconds
- Stale reap: 90 seconds (checked every 15s)
- IP allowlist: `SOLARA_AGENT_ALLOWED_IPS`

### Message Types (Agent -> Hub)
- `hello`: register agent with box name + capacity
- `heartbeat`: update running count
- `spunup`: report game server launch result
- `exited`: report game server process exit
- `probe_result`: answer liveness probe

### Message Types (Hub -> Agent)
- `probe`: ask if process alive
- `kill`: force-stop process
- `spinup`: launch game server

### Spin-Up Flow
1. Validate inputs
2. Pick target agent (by box name or least-loaded)
3. Generate unique deployment ID
4. Issue per-server token (`serverid.IssueSpec`)
5. Store pending name and station
6. Send spinup JSON with `-ServerApiKey=<token>` and `-DashboardApiKey=<token>`
7. Track launch in watchdog

### Watchdog
- Monitors every game server deployment
- Game server heartbeat: every 5 seconds
- Three restart verdicts: `process-exited`, `engine-frozen`, `silent`

| Setting | Default | Description |
|---------|---------|-------------|
| Heartbeat grace | 60s | Still "arriving" within this |
| Freeze detect | 90s | No UFunction dispatch = engine wedged |
| Silent detect | 180s (3min) | Alive but saying nothing |
| Startup grace | 300s (5min) | Let fresh server boot |
| Cooldown | 180s (3min) | After acting, leave it alone |
| Max restarts | 3 | Circuit breaker limit |
| Restart window | 1800s (30min) | Restart count window |
| Tick interval | 10s | Evaluate every N ms |

### Restart Flow
1. Check circuit breaker (3 in 30 min = GIVING UP)
2. Take deployment offline (remove from EOS sessions)
3. Kill old process via agent hub
4. Revoke old server identity tokens
5. Spin up replacement with same deployment ID
6. Start cooldown timer (3 min)

---

## 10. Ares (Station DB)

### Spec Levels Store
- File-based level storage in `spec_levels/` directory
- Atomic file writes
- Case-insensitive names
- Autoload/loaded flags
- Multi-server sync via serverLoaded arrays
- `IsTrustedServer` auth required

### In-Game Notifications
- POST `/v1/deployments/{id}/notify/players` — game server reports connected players
- GET `/v1/deployments/{id}/notify/next` — game server polls for next message
- Max queue: 20 per deployment
- Max message: 400 characters
- Stale after: 2 minutes
- Max 256 players per report
- Client RPC: `UA2NotificationComponent::Client_ShowNotification(FString Message)`

### Netvar Override System
- Dashboard overrides game config variables per station
- Format: `nv.module.<SlotID|*>.<Variable>` or `nv.world.<path>`
- Written as atomic files in `netvar_overrides/<deploymentId>.txt`
- Station config world lines: board/sign image URLs auto-injected

### Station Config Netvar Keys
- `BoardTextureUrl1`, `BoardTextureUrl2`, `BoardTextureUrl11`
- `ShuttlePosterUrl`, `ShuttleUrl4`, `ShuttleUrl5`, `ShuttleUrl6`

### Dashboard Security
- Brute force: 10 failed attempts in 5 min = 15 min lockout
- Browser headers: nosniff, DENY frames, no-referrer, CSP
- API: no-store cache
- Secret persistence: `config/generated-<envvar>.txt` with 0600 permissions

### Scoped Dashboard Tokens
- Format: `sdt1_<64 hex chars>`
- Stored as SHA-256 hash only
- 21 permission categories (fleets.view, stats.read, users.ban, users.mute, stations.manage, spec.read/write, etc.)
- Station-scoped: `perm@<station>` or `perm@*`

---

## 11. Shared Groups

- CRUD operations: Create, Get, Update, Delete
- Member management: Add/Remove
- Data: key-value store per group
- Used for player teams/groups
- DB comparison: case-insensitive (LiteDB IgnoreCase collation)

---

## 12. Static Assets (Client Boot)

Client fetches at boot from `static.aa-mothership.com`:
- `/index.json` — boot config
- `/TOS0302.txt` — Terms of Service
- `/PrivacyPolicy0302.txt` — Privacy Policy

---

## 13. Progression (Build 50451)

- GET `/v1/progression/client` -> `{"Results": []}` (empty, no track data available)
- GET `/v1/progression-tree/client` -> `{"Results": []}` (empty, no tree data available)
- Original service's track/tree definitions not available in Solara

---

## 14. TitleData System

- Title > Environment > Deployment hierarchy
- Key-value store per title
- Client downloads title data once at game start (GET `/v1/title-data/client`)
- Changes show on next player launch
- Client expects Results as ARRAY with: title_id, updated_at, key, data, server_only fields
- Max value size: 64 KB

### Known TitleData Keys (50451 Client)
| Key | Reader | Purpose | Format |
|-----|--------|---------|--------|
| `motd` | Hangar spawn text sign (AxTitleDataTextRenderActor) | Message of the day | text |
| `credits` | Settings & Safety menu (AxTitleDataTextBlock) | Credits list | text |
| `StationBrowserFlair` | Station browser (AA2StationBrowser) | "NEW" badge per game-mode tile | json |
| `VoipSettings` | Game server (UAxTitleDataSubsystem) | Voice chat tuning | json |
| `StationAnnouncement` | Station config | Station announcement | text |
| `BoardTextureUrl1` | Promo boards (Club golf, TKB landing, transit pad) | Board image | url |
| `BoardTextureUrl2` | Promo boards (Club golf, TKB landing, transit pad) | Board image | url |
| `BoardTextureUrl7-14` | Additional board slots | Board images | url |
| `BoardTextureUrl11` | Parkour quests, ScrapRun entrance, TKB grand entrance | Board image | url |
| `ShuttlePosterUrl` | Hangar shuttle poster | Poster image | url |
| `ShuttleUrl4-6` | Hangar shuttle posters | Poster images | url |

### StationBrowserFlair JSON Format
```json
{"ClubNewFlair":false,"DriftballNewFlair":false,"DriftblitzNewFlair":false,
 "ParkourNewFlair":false,"ScraprunNewFlair":false}
```

### VoipSettings JSON Format
```json
{"SsrTriggerPercentage":0}
```

### Voice System
- Voice goes: Client -> Vivox (not through game server)
- Game server enforces mutes via client-side replicated settings
- `bMutedForAll + bMothershipMuted` flags
- `Client_SetMutedHud` RPC for muted player
- "MUTED FOR N MINUTES FOR <reason>" board
- Game servers poll mutes every 5 seconds
- Mutes are fleet-wide

### Station ACL (Whitelist)
- Config key: `acl.whitelist`
- Comma/semicolon/newline separated usernames
- Empty = visible to everyone
- Pushed to EOS gateway on every config change

---

## 15. Key API Endpoints (282 Total)

See `Docs/OD_OriginalRoutes.tsv` for full list.

### Critical Comp Build Endpoints
| Method | Path | Server | Purpose |
|--------|------|--------|---------|
| POST | `/v1/authentication/quest/begin` | Mothership | Start Quest auth |
| POST | `/v1/authentication/quest/complete` | Mothership | Complete Quest auth |
| POST | `/v1/server/register` | Mothership | Game server registers |
| GET | `/v1/client/leaderboard` | Mothership | Ranked leaderboard |
| POST | `/v1/client/inventory` | Mothership | Player inventory |
| POST | `/v1/commerce/client/storefront` | Mothership | Shop display |
| POST | `/v1/moderation/server/ban` | Mothership | Issue ban |
| GET | `/v1/deployments/{id}/notify/next` | Ares | Poll notifications |
| GET | `/v1/spec-levels` | Ares | Level editor data |
| POST | `/v1/sessions` | EOS Gateway | Create match session |
| POST | `/halcyon/spinup` | HalcyonSocket | Launch game server |

---

## 16. Data Files Reference

| File | Contents |
|------|----------|
| `OD_ItemCatalog_50451.tsv` | 609 items from build 50451 |
| `OD_TechTree_50451.tsv` | 79 tech tree entries |
| `OD_QuestRewards_50451.tsv` | 75 quest reward mappings |
| `OD_KnownRewards_50451.tsv` | 35 reward definitions |
| `OD_KioskItems_50451.tsv` | 55 kiosk display items |
| `OD_KioskExclude_50451.tsv` | Kiosk excluded items |
| `OD_OriginalRoutes.tsv` | 282 HTTP endpoints |
| `OD_AllAssets.txt` | 10,399 OD assets |
| `OD_SpecEdit_Reference.md` | specedit.h analysis |

---

## 17. Environment Variables

### Mothership
- `JWT_SECRET` — JWT signing key
- `SERVER_API_KEY` — static server auth key
- `ADMIN_API_KEY` — admin auth key
- `META_APP_ID` — Meta/Oculus app ID
- `META_APP_SECRET` — Meta app secret
- `ENVIRONMENT_ID` — deployment environment
- `TENANT_ID` — tenant identifier
- `SOLARA_REQUIRE_SERVER_TOKENS` — reject static keys when 1
- `SOLARA_AGENT_ALLOWED_IPS` — agent IP allowlist

### Ares Dashboard
- `DASHBOARD_ADMIN_KEY` — master admin key
- `DASHBOARD_AUTH_ENFORCE` — 0 to disable auth
- `DASHBOARD_BIND_ADDRESS` — optional bind address

### HalcyonSocket Watchdog
- `HALCYON_WD_HB_GRACE_MS` — heartbeat grace (60s)
- `HALCYON_WD_FREEZE_MS` — engine freeze detect (90s)
- `HALCYON_WD_SILENT_MS` — silent detect (180s)
- `HALCYON_WD_STARTUP_MS` — startup grace (300s)
- `HALCYON_WD_COOLDOWN_MS` — cooldown (180s)
- `HALCYON_WD_MAX_RESTARTS` — circuit breaker (3)
- `HALCYON_WD_WINDOW_MS` — restart window (1800s)
- `HALCYON_WD_TICK_MS` — tick interval (10s)

---

## 18. Name Colors (STAFF ONLY)

| Color | Hex | Role |
|-------|-----|------|
| White | #FFFFFF | player (default) |
| Green | #00FF00 | event_staff |
| Yellow | #FFFF00 | mod |
| Red | #FF0000 | dev |
| Blue | #0000FF | admin (owner/co-owner) |

---

## 19. Game Server Heartbeat Format

Every 5 seconds (`kHeartbeatMs`):
```json
{
  "deploymentId": "...",
  "pid": 1234,
  "seq": 42,
  "dispatchAgeMs": 50,
  "tickAgeMs": 16,
  "uptimeMs": 300000,
  "players": 8,
  "box": "na-east-1"
}
```

---

## 20. Comp Build Specifics

- **Game Mode:** Driftball ONLY (no districts, no Scraprun, no parkour, no Z-Drift)
- **Format:** 4v4 competitive (main arena), 2v2 mini arena behind spawn
- **Mechanic:** HIT (punch/slap the ball), NOT grab/throw
- **Timer:** Counts DOWN from 5:00, overtime 2:00 if tied
- **Driftium per win:** Requires 4+ players
- **Client-authoritative movement:** Player positions come from client
- **Servers:** NA (still making), EU (still making)
- **Minimap:** Spectator-only, NOT in player HUD
- **Robot model:** SK_A2RobotD.FBX
- **Skybox:** OG LIGHT nebula (pink/magenta), NOT dark
- **Arenas:** OG arenas + new arenas on separate thing. Alpha 3 NOT needed.
