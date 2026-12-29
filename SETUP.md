# OrionRemake - UE5 VR Disc Arena

## What's In This Project

Complete Unreal Engine 5.5 project source code for a competitive VR disc arena game targeting Meta Quest.

### Game Systems (C++)
- **OrionVRCharacter** - Full VR player with motion controllers, disc grab/throw physics, boost system
- **OrionDisc** - Replicated disc with projectile physics, bounce, curve, goal detection
- **OrionGameMode** - Match management (countdown, scoring, overtime, win conditions)
- **OrionArena** - Arena layout with goal zones, spawn points, bounds
- **OrionStation** - Lobby hub with walk-in zones (Customization, Leaderboard, Queue, StoreFront)
- **StationDashboard** - UMG widget for player stats, match history, queue status, news
- **OrionCosmeticsManager** - Full cosmetics system (slots, rarities, loadouts, store)
- **OrionNetworkManager** - HTTP client for auth, matchmaking, stats, cosmetics sync

### Backend Server (Python)
- Auth (register, login, guest)
- Matchmaking queue with auto-pairing
- Player stats + leaderboard
- Cosmetics store with 27 items across 10 slots
- Match result reporting

## Setup Instructions

### Requirements
- Unreal Engine 5.5 (from Epic Games Launcher)
- Visual Studio 2022 (Windows) or Xcode (Mac)
- Meta Quest Link or Quest Developer Hub
- Android SDK (NDK r25b recommended)

### Step 1: Open the Project
1. Launch UE5 Editor
2. Click "Browse" and select `OrionRemake.uproject`
3. It will prompt to build - click Yes
4. Wait for shader compilation (first time takes a while)

### Step 2: Create the Maps
The code references three maps you need to create:
- `Content/Maps/Station` - The lobby/station hub
- `Content/Maps/Arena` - The game arena
- `Content/Maps/Loading` - Loading screen

For Station:
1. File > New Level > Empty Open World
2. Place an `OrionStation` actor at origin
3. Add floor, walls, ceiling meshes (use BSP or starter content)
4. Add lighting (directional + sky + point lights)
5. Save as `/Game/Maps/Station`

For Arena:
1. File > New Level > Empty
2. Place an `OrionArena` actor at origin
3. Build the arena walls/floor around it
4. Add goal zone visuals at the GoalZoneA/GoalZoneB locations
5. Save as `/Game/Maps/Arena`

### Step 3: Create Blueprint Classes
Right-click in Content Browser > Blueprint Class:

1. **BP_VRCharacter** (parent: OrionVRCharacter)
   - Set mesh components (hands, body)
   - Create Input Actions and Mapping Context
   - Assign in Details panel

2. **BP_Disc** (parent: OrionDisc)
   - Set DiscMesh static mesh (create a disc shape)
   - Set Trail Effect (create Niagara system)

3. **BP_GameMode** (parent: OrionGameMode)
   - Set Default Pawn Class to BP_VRCharacter
   - Configure match settings

4. **WBP_Dashboard** (parent: StationDashboard)
   - Design the UMG layout matching the bound widget names
   - Required widgets: PlayerNameText, RankText, LevelText, XPBar, etc.

### Step 4: Set Up for Quest
1. Edit > Project Settings > Platforms > Android
2. Set Package Name: `com.orionremake.game`
3. Enable Vulkan
4. Set Min SDK: 29, Target SDK: 32
5. Under XR, enable OpenXR + Meta Quest plugin

### Step 5: Configure Networking
In `DefaultEngine.ini`, change the server URL:
```
# For local testing:
BaseServerURL=http://YOUR_IP:8080

# For production:
BaseServerURL=https://your-server.com
```

### Step 6: Run the Backend
```bash
cd server
python3 server.py
```
Server runs on port 8080.

### Step 7: Package for Quest
1. File > Package Project > Android (ASTC)
2. Wait for build (can take 30+ minutes first time)
3. Install via `adb install -r OrionRemake-arm64.apk`

## Project Structure
```
OrionRemake/
  OrionRemake.uproject
  Config/
    DefaultEngine.ini          - Engine + Android/VR settings
    DefaultGame.ini            - Packaging + map settings
    DefaultInput.ini           - Input settings
  Source/OrionRemake/
    Public/
      Core/
        OrionGameInstance.h    - Global state, server URL, owned cosmetics
        OrionGameMode.h        - Match logic, scoring, state machine
      Player/
        OrionVRCharacter.h     - VR character, controllers, disc interaction
      Game/
        OrionDisc.h            - Disc physics, bounce, goals
        OrionArena.h           - Arena layout, goal zones, spawns
      Station/
        OrionStation.h         - Lobby hub, interactive zones
        StationDashboard.h     - Dashboard UMG widget
      Cosmetics/
        OrionCosmeticsManager.h - Cosmetics system
      Network/
        OrionNetworkManager.h  - HTTP API client
    Private/
      (matching .cpp files)
  Content/
    Maps/                      - Create Station, Arena, Loading maps
    Blueprints/                - BP classes go here
    Materials/                 - Create materials
    Meshes/                    - 3D models
    Textures/                  - Texture files
    UI/                        - UMG widget blueprints
    Audio/                     - Sound effects
    Cosmetics/                 - Cosmetic meshes/materials/effects
    Effects/                   - Niagara systems
  server/
    server.py                  - Backend server
```

## Cosmetic Slots
| Slot | Description |
|------|-------------|
| DiscSkin | Disc mesh + material |
| TrailEffect | Disc flight trail (Niagara) |
| GoalExplosion | Goal scored VFX |
| PlayerSkin | Body material/mesh |
| Helmet | Head cosmetic |
| Gloves | Hand cosmetics |
| BoostTrail | Boost VFX |
| Emote | Victory/taunt animations |
| Banner | Player card banner |
| Title | Display title under name |
