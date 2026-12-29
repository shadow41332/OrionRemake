# Orion Drift Server Architecture (from Solara/Halcyon Source)
# Extracted from rianfuller3's Solara Go port of the original .NET 6 backend
# For use as reference in building NM Comp Build remake

## Overview
Halcyon = OD's original .NET 6 backend (OrionDriftBackend.sln)
Solara = Go port by rianfuller3, 282 HTTP endpoints, 91+ data models, 47 persisted

## 6 Server Components

| Server | Port | Purpose |
|--------|------|---------|
| MothershipServer | :90 | Player auth, JWT, user data, inventory, storefront, purchases, progression, friends, moderation, analytics |
| A2StationDbServer | :78 | Game server DLL API, station management, deployments, users/roles/permissions, bans, events, server registration |
| AresDashboardServer | :8080 | Admin dashboard, Meta OAuth, user/station/event CRUD, netvar viewer, telemetry |
| EosGatewayServer | :50/:80 | EOS stand-in (device auth, OAuth, JWKS, TURN, matchmaking, lobby CRUD, sessions, presence) |
| HalcyonSocketServer | :9095/:9100 | Game server orchestration (agent mgmt, spin-up, watchdog, liveness/restart) |
| EosWsServer | :80 WS | STOMP v12 WebSocket (lobby broadcasts) |

## Authentication Mechanisms

### Mothership JWT (Player Auth)
- Algorithm: HS256
- Secret: JWT_SECRET (from legacy-secrets.env)
- Quest auth flow: `/v2/player/client/auth/begin/QUEST` -> `/v2/player/client/auth/complete/QUEST`
- Also supports: Rift, Steam, Google, Apple platforms

### Server Authentication
- x-server-api-key: Game server shared key (HALCYON_SERVER_API_KEY env, or server_api_key.txt, or baked fallback)
- x-api-key: Dashboard/master key (ServerMasterKey)
- x-automation-key: Automation key
- Per-server tokens (Solara addition): sst1_ prefix, SHA-256 hashed, deployment-bound

### Dashboard Auth
- DASHBOARD_ADMIN_KEY + DASHBOARD_SESSION_SECRET
- a2dash_session HMAC JWT cookie
- Meta OAuth for admin login

### EOS Auth
- RS256 tokens + JWKS endpoint
- Device auth flow for game clients

## Key API Endpoints (For Our Remake)

### Player Auth
- POST /v1/client/player/auth/QUEST - Legacy Quest auth
- POST /v2/player/client/auth/begin/QUEST - Begin Quest auth (returns challenge)
- POST /v2/player/client/auth/complete/QUEST - Complete Quest auth (returns JWT)

### User Data
- GET /v1/userdata/client - Get player data (JWT auth)
- POST /v1/userdata/client - Save player data (JWT auth)

### Inventory & Shop
- GET /v1/inventory/client - Get player inventory
- GET /v1/storefront/client - Get shop catalog
- POST /v1/purchase/client - Purchase item

### Friends
- GET /api/GetFriendsV2 - Get friends list
- POST /api/RequestFriend - Send friend request
- POST /api/RemoveFriend - Remove friend

### Moderation
- POST /v1/moderation/server/ban - Ban player (server auth)
- GET /v1/moderation - Check moderation status

### Game Server Registration
- POST /register_server - Register game server instance
- POST /update_player_count - Update player count
- POST /server_heartbeat - Server heartbeat (every 5s)

### Matchmaking & Lobbies (EOS Gateway)
- POST /matchmaking/v1/{deployment_id}/filter - Find matches
- POST /lobby/v1/{deployment_id}/lobbies - Create lobby
- GET /lobby/v1/{deployment_id}/lobbies/{id} - Get lobby
- PUT /lobby/v1/{deployment_id}/lobbies/{id} - Update lobby
- POST /lobby/v1/{deployment_id}/lobbies/{id}/members - Join lobby
- DELETE /lobby/v1/{deployment_id}/lobbies/{id}/members/{user} - Leave lobby

### Station Management
- POST /v2/users/log_in - Station login
- GET /api/stats - Dashboard stats
- GET /api/users - User list
- GET /api/stations - Station list

## Database

### Original: LiteDB 5.0.21
- Collection naming: _<md5[:7]>_<Type>
- AES-256-GCM encryption for production
- Case-insensitive predicate collation

### Solara Port: bbolt
- Same collection naming preserved
- Same encryption scheme
- Crash-consistent (no graceful shutdown needed)

## Configuration

### Environment Variables
| Variable | Purpose |
|----------|---------|
| MOTHERSHIP_INSECURE | Disable all identity checks (auth bypass) |
| MOTHERSHIP_ALLOW_NONSTORE | Relax store-recognized check |
| HALCYON_SERVER_API_KEY | Game server shared key |
| DASHBOARD_AUTH_ENFORCE | Dashboard auth switch |
| DASHBOARD_ADMIN_KEY | Dashboard login secret |
| DASHBOARD_SESSION_SECRET | Dashboard session signing |
| BOARD_PUBLIC_BASE | Public base URL for board links |

### Secrets (Hard-coded in original C#, extracted to config)
- JWT_SECRET
- META_APP_SECRET
- AUTOMATION_KEY
- SERVER_API_KEY (legacy fallback)
- ServerMasterKey
- QUEST_APP_SECRET
- TURN_SECRET
- RTC_API_KEY / RTC_API_SECRET
- PRODUCTION_DB_PASSWORD

### Files Next to Binary
- server_api_key.txt (game server API key)
- cosmetic_catalogue.txt (Mothership cosmetics data)
- auto_complete_quests.txt (quest completion data)
- sessions*.json / lobbies*.json (EOS gateway state)
- config/legacy-secrets.env (Solara: extracted secrets)

## Game Server DLL Architecture (HalcyonA2)

### Build Versions
- 20996: Nov 2024 Rift build (A2-Win64-Shipping.exe, 166MB)
- 22284: "Nov15" build (166MB)
- 47031: 5.5.3 hotfix
- 50451: 5.5.3 "Christmas" / pod-cosmetics (the comp build APK version)

### VR Pawn Struct Offsets (Build 50451, from GameOffsets.h)
| Field | Offset | Notes |
|-------|--------|-------|
| VRPawn_BallSimManager | 0x1B38 | Ball simulation manager |
| VRPawn_Entity | 0x928 | Player entity |
| VRPawn_PlayerIndex | 0x1C22 | Player index (uint8) |
| VRPawn_CurrentDisc | 0x1210 | Current disc entity |
| VRPawn_HeartBall | 0x1E60 | Heart ball |
| VRPawn_CurrentTicketMgr | 0x1208 | Current ticket manager |
| VRPawn_GamemodeSlot | 0x1D18 | Gamemode slot |
| VRPawn_SlotIdNum | 0x1D88 | Slot ID string |
| VRPawn_PawnCurrentTicket | 0x1D90 | Current ticket |

### Player Entity Struct (Build 50451)
| Field | Offset | Notes |
|-------|--------|-------|
| FrequentData | 0x0F0 | Ping at +8, replicated |
| TeamIndex | 0x208 | In FA2PlayerCosmeticsFragment |
| CurrentTeamColor | 0x2D0 | Team color |
| TeamColor_Size | 0x1C | sizeof(FTeamColor) |

### VOIP Subsystem Offsets
| Field | Offset |
|-------|--------|
| Voip_Issuer | 0x0F0 |
| Voip_Domain | 0x0D0 |
| Voip_SigningKey | 0x138 |
| Voip_Server | 0x128 |

### Hooked Functions (Build 20996 reference)
- JwtBuild: Vivox JWT assembler
- ReqLogin: RequestVivoxLoginToken_Implementation
- JoinBuild: Vivox join-token builder
- SendJoin: ReceiveChannelJoinTokens sender
- SendPhysImpl: SendPhysicsPropData impl
- SimIntegrate: Ball sim integrate
- IngestInput: Ball sim input ingest
- SendResults: Client_SendServerSimResults
- StepSim: Ball sim step
- NotifyLeftArena: Server_NotifyPlayerLeftArena
- EvtDispatch: UNetEventsBridge dispatch
- GiveCheck: ATicketManager::GiveAndCheckTicket
- FetchRoles: A2Station__FetchUserRoles
- NetVarReg: Netvar register
- BallSimManager: Runs in code range 0x5400000-0x5480000

### Key Game Internals
- Player movement is CLIENT-AUTHORITATIVE (Server_SetFrequentData overwrites server teleport within frames)
- Client_TeleportPawnWithLoading: Server-to-client RPC for teleportation (with loading fade)
- A2 replication graph routes actors BY CLASS (Spatialized, NonSpatialized, AlwaysRelevant)
- Destroying a pawn leaves client body-less (A2's game mode never spawns a new one)

## Agent Protocol (:9100 TCP)
- Newline-delimited JSON
- Messages: hello (with box name), spinup, spunup, exited, heartbeat
- Line cap: 64 KiB
- Agent token format: sst1_ + base64url(32 bytes)
- Manages game server processes on Windows boxes

## EOS WebSocket Protocol
- STOMP v12 over WebSocket
- Used for lobby broadcasts (player join/leave, settings changes)

## Pak Editor (Solara Tool)
- Edits DefaultEngine.ini / DefaultGame.ini inside .pak files
- Supports pak v8 (PC) and v11 (Quest, Oodle compressed)
- Safety: write to temp, verify SHA-1, backup, atomic swap
- Quest builds: pak lives inside OBB (APK expansion file)
- MobileAppId in DefaultEngine.ini under [OnlineSubsystemOculus]
- Example: MobileAppId changed from 7181769438517329 to 2236834297114138

## Known Preserved Bugs (from original)
- MS-BUG-001 through MS-BUG-005: Mothership bugs
- ARES-BUG-001 through ARES-BUG-003: Station DB bugs
- EOS-BUG-001: EOS gateway bug
- HS-BUG-001: HalcyonSocket bug

## Security Hardening Applied
- SEC-F1: Path traversal fix
- SEC-F2: A2StationDb auth
- SEC-F4: Slow client protection
- SEC-F5: Spin-up injection prevention
- SEC-F6: Agent auth
- SEC-DASH-1: Dashboard brute force (10 attempts/5min = 429 for 15min)
- SEC-DASH-2: Security headers
- SEC-SID-0: Server identity tokens

## Erebus Protocol (Live Event, NOT comp build)
Seven-zone objective chain: relays -> grid -> valves -> cores -> resonators -> conduits -> shards
Server-side event director in erebus_director.inc (included by dllmain_50451.cpp)
Uses LevelSequence actors for replicated state changes (door opening, bridge activation)
