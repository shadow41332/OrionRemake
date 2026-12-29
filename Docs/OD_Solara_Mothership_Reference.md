# Solara Mothership Complete Reference
## Extracted from rianfuller3's Go port of OD's Halcyon backend

---

## Architecture Overview
Solara is a Go port of OD's original .NET 6 Halcyon Mothership backend.
- **Port:** 90
- **Environment ID:** 7f3a99dd-5598-4725-98cf-6538d28feb9f
- **Tenant ID:** f3e9fb19
- **Meta App ID:** 2236834297114138 (Halcyon's, not ours)
- **Expected Package:** com.AnotherSaxaphone.GayTwo
- **Expected Cert SHA:** db0b8c3dffbe2aa9ce36b5bdd83884052d26e685c2d372befabffbb2d88a846a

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

## Internal Packages (not fully read, infrastructure)
- **ares/** (~50 files): Dashboard server, station DB, spec levels, game server fleet, match results, drafters, notifications, sandbox proxy, netvar overrides, audit logging, dashboard auth/hardening/grants/gamebans/users
- **halcyonsocket/** (~10 files): WebSocket server, STOMP protocol, RTC, observability, netcompat, models, security, watchdog (24KB)
- **docdb/**: LiteDB Go port (collection, database, codec, bytedata, import, snapshot_support)
- **eos/**: EOS Gateway (responses, models, testdata)
- **hosting/**: HTTP server framework
- Other: host, pak, secrets, serverid, logging, snapshot, stj (System.Text.Json), di, dotnet
