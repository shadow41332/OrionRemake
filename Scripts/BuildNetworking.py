"""BuildNetworking.py - UE5 Python Editor Script
Network Replication Framework, Dedicated Server, Session Management
Run via Tools > Execute Python Script in UE 5.9

Null Meridian Interactive - Comp Build
"""

import unreal

ELL = unreal.EditorLevelLibrary
V = unreal.Vector
R = unreal.Rotator

def log(msg):
    unreal.log(f"[BuildNetworking] {msg}")

# ===========================================================================
# 1. GAME INSTANCE CONFIG - Session and server settings
# ===========================================================================
def build_game_instance():
    log("--- Section 1: Game Instance Config ---")

    gi = ELL.spawn_actor_from_class(unreal.StaticMeshActor, V(0, 0, 0))
    gi.set_actor_label("NET_GameInstance")
    gi.tags = [
        "BP_CompBuildGameInstance",
        "Manages online session lifecycle",
        "Config: MaxPlayers=8, MaxPlayersPerTeam=4",
        "ServerList: api.oriondrift.net (primary), localhost:8000 (fallback to our server.py)",
        "Auth endpoint: /v1/client/player/auth/QUEST",
        "Cosmetics endpoint: our server.py /api/player/<id>/cosmetics",
        "Handles: CreateSession, FindSession, JoinSession, DestroySession",
        "OnLoginComplete > FetchPlayerProfile > LoadCosmetics > JoinLobby",
    ]

    settings = ELL.spawn_actor_from_class(unreal.StaticMeshActor, V(0, 0, 50))
    settings.set_actor_label("NET_SessionSettings")
    settings.tags = [
        "FOnlineSessionSettings",
        "bIsLANMatch=false (online), bUsesPresence=true",
        "bAllowJoinInProgress=false (comp mode)",
        "NumPublicConnections=8",
        "SETTING_MAPNAME=DriftballArena",
        "SETTING_GAMEMODE=DriftballComp",
        "SETTING_REGION=NA/EU/ASIA (from queue terminal selection)",
    ]

    log("  Placed game instance and session settings anchors")

# ===========================================================================
# 2. GAME MODE (SERVER AUTHORITY) - Runs on dedicated server only
# ===========================================================================
def build_game_mode():
    log("--- Section 2: Game Mode (Server Authority) ---")

    gm = ELL.spawn_actor_from_class(unreal.StaticMeshActor, V(100, 0, 0))
    gm.set_actor_label("NET_GameMode")
    gm.tags = [
        "BP_DriftballGameMode (server-only, never replicated to clients)",
        "Handles: player login/logout, team assignment, spawn points",
        "PostLogin: assign to Team_A or Team_B (balance by count then MMR)",
        "HandleStartingNewPlayer: spawn VR pawn at team spawn point",
        "ReadyCheck: all 8 players ready > start countdown",
        "Match flow: Warmup(30s) > Countdown(3s) > Playing(5:00) > Overtime(2:00 if tied) > End",
    ]

    gm_state = ELL.spawn_actor_from_class(unreal.StaticMeshActor, V(100, 0, 50))
    gm_state.set_actor_label("NET_GameModeState")
    gm_state.tags = [
        "EMatchState: WaitingForPlayers, Warmup, Countdown, InProgress, Overtime, Ended",
        "Server transitions state, replicates to all clients via GameState",
        "OnMatchEnd: report results to server.py /api/match/report",
        "OnMatchEnd: update MMR on server.py /api/ranked/update",
    ]

    log("  Placed game mode anchors (server authority)")

# ===========================================================================
# 3. GAME STATE (REPLICATED) - Shared state all clients can read
# ===========================================================================
def build_game_state():
    log("--- Section 3: Game State (Replicated) ---")

    gs = ELL.spawn_actor_from_class(unreal.StaticMeshActor, V(200, 0, 0))
    gs.set_actor_label("NET_GameState")
    gs.tags = [
        "BP_DriftballGameState extends AGameStateBase",
        "bReplicates=true, bAlwaysRelevant=true",
        "REPLICATED: Score_TeamA (int), Score_TeamB (int)",
        "REPLICATED: MatchTimeRemaining (float, counts DOWN from 300.0)",
        "REPLICATED: CurrentMatchState (EMatchState enum)",
        "REPLICATED: TeamA_PlayerNames (TArray<FString>)",
        "REPLICATED: TeamB_PlayerNames (TArray<FString>)",
        "REPLICATED: bIsOvertime (bool)",
        "REPLICATED: MatchID (FString, from matchmaking server)",
        "OnRep_Score: update scoreboard widget on all clients",
        "OnRep_MatchState: trigger state transitions on all clients",
    ]

    log("  Placed game state anchor (replicated to all clients)")

# ===========================================================================
# 4. PLAYER STATE (PER-PLAYER REPLICATED) - Each player's data
# ===========================================================================
def build_player_state():
    log("--- Section 4: Player State (Per-Player Replicated) ---")

    ps = ELL.spawn_actor_from_class(unreal.StaticMeshActor, V(300, 0, 0))
    ps.set_actor_label("NET_PlayerState")
    ps.tags = [
        "BP_CompPlayerState extends APlayerState",
        "bReplicates=true",
        "REPLICATED: PlayerDisplayName (FString)",
        "REPLICATED: TeamIndex (int, 0=A 1=B)",
        "REPLICATED: Goals (int)",
        "REPLICATED: Assists (int)",
        "REPLICATED: Saves (int)",
        "REPLICATED: Hits (int)",
        "REPLICATED: EquippedCosmetics (FPlayerCosmetics struct)",
        "REPLICATED: PlayerRank (EPlayerRank enum)",
        "REPLICATED: NameColor (FLinearColor, white for players, custom for STAFF ONLY)",
        "REPLICATED: bIsReady (bool)",
        "OnRep_Cosmetics: apply visual cosmetics to pawn mesh",
        "OnRep_Goals: update scoreboard and trigger goal VFX",
    ]

    log("  Placed player state anchor (per-player replicated)")

# ===========================================================================
# 5. VR PAWN REPLICATION - Movement and input sync
# ===========================================================================
def build_pawn_replication():
    log("--- Section 5: VR Pawn Replication ---")

    pawn = ELL.spawn_actor_from_class(unreal.StaticMeshActor, V(400, 0, 0))
    pawn.set_actor_label("NET_VRPawnReplication")
    pawn.tags = [
        "BP_CompVRPawn extends APawn, bReplicates=true",
        "REPLICATED: ReplicatedHeadTransform (FTransform, compressed)",
        "REPLICATED: ReplicatedLeftHandTransform (FTransform, compressed)",
        "REPLICATED: ReplicatedRightHandTransform (FTransform, compressed)",
        "REPLICATED: ReplicatedBodyVelocity (FVector, for speed bar display)",
        "REPLICATED: bIsBoosting (bool)",
        "Update rate: 72Hz local, replicate at NetUpdateFrequency=30Hz",
        "Interpolation: client-side smoothing between network updates",
        "Ownership: each client owns their pawn, server validates movement",
    ]

    hands = ELL.spawn_actor_from_class(unreal.StaticMeshActor, V(400, 0, 50))
    hands.set_actor_label("NET_HandSync")
    hands.tags = [
        "Hand tracking replication for hit detection",
        "Server RPC: ServerHitBall(FVector HitDirection, float HitForce)",
        "Server validates: hand was near ball, force within allowed range",
        "Multicast RPC: MulticastPlayHitVFX(FVector HitPoint, float Force)",
        "Anti-cheat: server checks hit distance, velocity, cooldown (0.1s)",
    ]

    log("  Placed VR pawn replication anchors")

# ===========================================================================
# 6. DRIFTBALL REPLICATION - Ball physics sync
# ===========================================================================
def build_ball_replication():
    log("--- Section 6: Driftball Replication ---")

    ball = ELL.spawn_actor_from_class(unreal.StaticMeshActor, V(500, 0, 0))
    ball.set_actor_label("NET_DriftballReplication")
    ball.tags = [
        "BP_Driftball extends AActor, bReplicates=true, bReplicateMovement=true",
        "AUTHORITY: Server owns ball physics simulation",
        "REPLICATED: ball position, rotation, velocity (FRepMovement)",
        "NetUpdateFrequency=60 (high freq for responsive ball)",
        "MinNetUpdateFrequency=30",
        "Client prediction: clients predict ball trajectory between updates",
        "Correction: snap to server position if delta > 10cm, lerp if < 10cm",
        "OnHit (server): apply force, check goal overlap, replicate new velocity",
        "Goal detection: server-authoritative overlap check on goal volumes",
    ]

    spawner = ELL.spawn_actor_from_class(unreal.StaticMeshActor, V(500, 0, 50))
    spawner.set_actor_label("NET_BallSpawner")
    spawner.tags = [
        "Server-only ball spawner (like OD BallSpawnerComponent)",
        "SpawnBall: server spawns at center, replicates to all clients",
        "RespawnBall: after goal scored, 3 second delay, respawn at center",
        "DestroyBall: on match end, server destroys",
        "Only server can spawn/destroy the ball",
    ]

    log("  Placed driftball replication anchors")

# ===========================================================================
# 7. GOAL SCORING (SERVER RPC) - Goal detection and scoring flow
# ===========================================================================
def build_goal_scoring():
    log("--- Section 7: Goal Scoring (Server RPC) ---")

    goal = ELL.spawn_actor_from_class(unreal.StaticMeshActor, V(600, 0, 0))
    goal.set_actor_label("NET_GoalScoring")
    goal.tags = [
        "Goal scoring flow (all server-authoritative):",
        "1. Ball overlaps GoalVolume_A or GoalVolume_B (server checks)",
        "2. Server increments score in GameState (replicated)",
        "3. Server calls Multicast_GoalScored(ScoringTeam, ScorerName, GoalExplosionID)",
        "4. All clients play goal explosion VFX and sound",
        "5. Server resets ball to center after 3s delay",
        "6. If score triggers match end, server transitions to Ended state",
        "Last touch tracking: server tracks which player last hit the ball",
        "Assist tracking: second-to-last touch on same team = assist",
    ]

    log("  Placed goal scoring anchor")

# ===========================================================================
# 8. RPC DEFINITIONS - All Remote Procedure Calls
# ===========================================================================
def build_rpcs():
    log("--- Section 8: RPC Definitions ---")

    rpcs = ELL.spawn_actor_from_class(unreal.StaticMeshActor, V(700, 0, 0))
    rpcs.set_actor_label("NET_RPCDefinitions")
    rpcs.tags = [
        "SERVER RPCs (client calls, server executes, UFUNCTION Server Reliable):",
        "  ServerHitBall(FVector Direction, float Force)",
        "  ServerRequestBoost()",
        "  ServerSetReady(bool bReady)",
        "  ServerSelectTeam(int TeamIndex)",
        "  ServerSendChatMessage(FString Message)",
        "  ServerEquipCosmetic(FString SlotName, FString ItemID)",
    ]

    rpcs2 = ELL.spawn_actor_from_class(unreal.StaticMeshActor, V(700, 50, 0))
    rpcs2.set_actor_label("NET_RPCDefinitions_Client")
    rpcs2.tags = [
        "CLIENT RPCs (server calls, specific client executes, UFUNCTION Client Reliable):",
        "  ClientReceiveChatMessage(FString Sender, FString Message, FLinearColor Color)",
        "  ClientMatchFound(FString MatchID, FString ServerIP)",
        "  ClientKicked(FString Reason)",
        "  ClientReceiveServerMessage(FString Message)",
    ]

    rpcs3 = ELL.spawn_actor_from_class(unreal.StaticMeshActor, V(700, 100, 0))
    rpcs3.set_actor_label("NET_RPCDefinitions_Multicast")
    rpcs3.tags = [
        "MULTICAST RPCs (server calls, ALL clients execute, UFUNCTION NetMulticast):",
        "  MulticastGoalScored(int ScoringTeam, FString ScorerName, int GoalExplosionID)",
        "  MulticastPlayHitVFX(FVector Location, float Force, int HitSkinID)",
        "  MulticastBallReset()",
        "  MulticastMatchStateChanged(EMatchState NewState)",
        "  MulticastPlayerJoined(FString PlayerName, int TeamIndex)",
        "  MulticastPlayerLeft(FString PlayerName)",
        "  MulticastAnnouncerEvent(FString EventID)",
    ]

    log("  Placed RPC definition anchors (Server, Client, Multicast)")

# ===========================================================================
# 9. DEDICATED SERVER CONFIG - Headless server setup
# ===========================================================================
def build_dedicated_server():
    log("--- Section 9: Dedicated Server Config ---")

    ds = ELL.spawn_actor_from_class(unreal.StaticMeshActor, V(800, 0, 0))
    ds.set_actor_label("NET_DedicatedServer")
    ds.tags = [
        "Dedicated server runs headless (no rendering, no VR)",
        "Launch: CompBuildServer.exe DriftballArena -server -log -port=7777",
        "Or use Air's servers: connect to api.oriondrift.net for matchmaking",
        "Fallback: listen server mode (one player hosts) for LAN/testing",
        "Server tickrate: 60Hz (matching Quest refresh rate)",
        "Max clients per server: 8 (4v4) + 2 spectators = 10",
    ]

    travel = ELL.spawn_actor_from_class(unreal.StaticMeshActor, V(800, 0, 50))
    travel.set_actor_label("NET_ServerTravel")
    travel.tags = [
        "Server travel flow:",
        "1. Players in Station hub (listen server or standalone)",
        "2. Queue terminal sends matchmaking request to api.oriondrift.net or server.py",
        "3. Server responds with match IP:port",
        "4. Client does ClientTravel to dedicated server IP",
        "5. After match: ServerTravel back to Station hub",
        "URL format: 'open 123.45.67.89:7777?game=DriftballComp'",
    ]

    log("  Placed dedicated server config anchors")

# ===========================================================================
# 10. BACKEND API BRIDGE - Connect to Air's servers + our server.py
# ===========================================================================
def build_api_bridge():
    log("--- Section 10: Backend API Bridge ---")

    bridge = ELL.spawn_actor_from_class(unreal.StaticMeshActor, V(900, 0, 0))
    bridge.set_actor_label("NET_APIBridge")
    bridge.tags = [
        "API Bridge: connects to two backends simultaneously",
        "PRIMARY (Air's): api.oriondrift.net",
        "  POST /v1/client/player/auth/QUEST (login, get session token)",
        "  GET /v1/fleets (find available game servers)",
        "  Handles: matchmaking, server allocation, player auth",
        "SECONDARY (Ours): server.py at your hosted URL",
        "  GET /api/player/<id>/cosmetics (load equipped cosmetics)",
        "  POST /api/match/report (report match results)",
        "  POST /api/ranked/update (update MMR after match)",
        "  GET /api/shop/items (Driftium shop inventory)",
        "  POST /api/admin/* (dashboard, moderation, dev commands)",
        "All HTTP via FHttpModule (UE5 built-in), async callbacks",
    ]

    auth = ELL.spawn_actor_from_class(unreal.StaticMeshActor, V(900, 0, 50))
    auth.set_actor_label("NET_AuthFlow")
    auth.tags = [
        "Auth flow:",
        "1. App launches > get Meta Platform user token (OculusPlatform)",
        "2. Send token to api.oriondrift.net /v1/client/player/auth/QUEST",
        "3. Receive session token + player ID",
        "4. Use session token for all subsequent API calls",
        "5. Parallel: hit our server.py /api/auth with same player ID",
        "6. Load cosmetics, rank, badges from our server",
        "Meta App ID: 1532012226671580 (ours, for platform auth)",
    ]

    log("  Placed API bridge anchors (dual backend)")

# ===========================================================================
# 11. VOICE CHAT - In-game comms
# ===========================================================================
def build_voice_chat():
    log("--- Section 11: Voice Chat ---")

    voice = ELL.spawn_actor_from_class(unreal.StaticMeshActor, V(1000, 0, 0))
    voice.set_actor_label("NET_VoiceChat")
    voice.tags = [
        "Voice chat options:",
        "Option A: UE5 built-in voice (simple, free, works for small scale)",
        "Option B: Vivox (what OD uses, requires Vivox account)",
        "Option C: Meta Platform voice (Quest native, free for Quest apps)",
        "For comp build: start with UE5 built-in voice",
        "Channels: Team only (default), All (toggle), Muted",
        "Proximity voice in station hub (3D spatialized)",
        "Team-only voice during matches",
        "God Mic: admin broadcasts to all players (from server.py admin panel)",
    ]

    log("  Placed voice chat anchor")

# ===========================================================================
# 12. ANTI-CHEAT / VALIDATION - Server-side checks
# ===========================================================================
def build_anticheat():
    log("--- Section 12: Anti-Cheat / Validation ---")

    ac = ELL.spawn_actor_from_class(unreal.StaticMeshActor, V(1100, 0, 0))
    ac.set_actor_label("NET_AntiCheat")
    ac.tags = [
        "Server-side validation (no client trust):",
        "Hit validation: server checks hand proximity to ball (<1m), hit cooldown (0.1s)",
        "Movement validation: server checks velocity within boost limits",
        "Score validation: only server can increment score",
        "Spawn validation: only server spawns/destroys ball",
        "Rate limiting: max 10 RPCs/second per client, kick on exceed",
        "Timeout: kick client if no input for 120 seconds",
        "Server is AUTHORITATIVE for all game state changes",
    ]

    log("  Placed anti-cheat anchor")

# ===========================================================================
# 13. SPECTATOR NETWORKING - Broadcast data to spectator clients
# ===========================================================================
def build_spectator_networking():
    log("--- Section 13: Spectator Networking ---")

    spec = ELL.spawn_actor_from_class(unreal.StaticMeshActor, V(1200, 0, 0))
    spec.set_actor_label("NET_SpectatorNetworking")
    spec.tags = [
        "Spectator connects as non-playing client (ASpectatorPawn)",
        "Receives all replicated state (scores, ball, player positions)",
        "Does NOT send any gameplay RPCs (read-only connection)",
        "Camera switching: local only, no server RPCs needed",
        "Spectator API server: separate WebSocket from dedicated server",
        "Pushes live data to external overlay app (scores, events, player stats)",
        "Max 2 spectator slots per match (configurable)",
    ]

    log("  Placed spectator networking anchor")

# ===========================================================================
# MAIN - Run all sections
# ===========================================================================
def main():
    log("=" * 60)
    log("BUILDING NETWORKING FRAMEWORK - Null Meridian Comp Build")
    log("=" * 60)

    build_game_instance()         # 1. Session management
    build_game_mode()             # 2. Server authority game mode
    build_game_state()            # 3. Replicated game state
    build_player_state()          # 4. Per-player replicated state
    build_pawn_replication()      # 5. VR pawn movement sync
    build_ball_replication()      # 6. Driftball physics sync
    build_goal_scoring()          # 7. Goal scoring flow
    build_rpcs()                  # 8. All RPC definitions
    build_dedicated_server()      # 9. Dedicated server config
    build_api_bridge()            # 10. Dual backend API bridge
    build_voice_chat()            # 11. Voice chat
    build_anticheat()             # 12. Anti-cheat validation
    build_spectator_networking()  # 13. Spectator networking

    log("=" * 60)
    log("NETWORKING BUILD COMPLETE")
    log("Total sections: 13")
    log("Backends: api.oriondrift.net (Air's, matchmaking/auth)")
    log("          + server.py (ours, cosmetics/ranked/admin)")
    log("Next: Wire Blueprints for replication, RPCs, and server travel")
    log("=" * 60)

main()
