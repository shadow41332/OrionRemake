# Orion Drift Mod Suite v2.0
## Null Meridian Interactive

Runtime injection mod suite for Orion Drift on rooted Meta Quest.
No APK modification. Hooks everything at runtime via Frida.

## Features

### Entitlement Bypass
- Hooks `ovr_Message_IsError` to force successful entitlement response
- Blocks force-quit during 30s startup window (exit, System.exit, Activity.finish, UE5 RequestExit)
- SSL pinning bypass for custom server routing

### All Cosmetics Unlocked
- All 1,179 OD cosmetics + 22 NM badges show as owned
- Shop prices forced to 0 (free shop)
- Infinite Driftium (999,999 DFT)
- All goal explosions available (including staff-only)
- All name colors accessible
- Hooks at 3 layers: network responses, local SharedPreferences cache, UE5 ownership checks

### Admin Panel / Role Spoof
- Forces player role to "admin" (unlocks full admin panel)
- All permission checks return true
- God Mic enabled (5x volume, global range, priority speaker)
- Dev Camera enabled (free-fly, 10x speed)
- All 19 dev commands unlocked
- Admin tab in settings shows player list with Mute for All + KICK
- Role comparison intercepted via strcmp hook

### Interactive Mod Menu
- Full CLI menu accessible from the Python loader
- Real-time toggle commands via Frida RPC
- UE5 console command execution
- Library/export discovery tools

## Requirements

1. **Rooted Quest** (Quest 2 or 3)
2. **ADB** (`sudo apt install adb`)
3. **Python 3 + Frida** (`pip3 install frida frida-tools`)
4. **Orion Drift** installed (`com.AnotherAxiom.A2`)

## Quick Start

```bash
# One-time setup
./setup_quest.sh
pip3 install frida frida-tools

# Launch and mod
python3 loader.py --spawn
```

## Mod Menu Commands

After injection, the interactive menu opens automatically:

```
=== TOGGLES ===
god          Toggle god mode
fly          Toggle fly mode
noclip       Walk through walls
boost        Infinite boost
invis        Toggle invisibility
freeze       Freeze the ball
slowmo [x]   Slow motion (default 0.5x)

=== PARAMETERS ===
speed [x]    Speed multiplier (e.g. speed 3.0)
gravity [x]  Gravity scale (e.g. gravity 0.3)
dft [n]      Set Driftium balance

=== ADMIN ===
ball         Spawn a driftball
noball       Remove all balls
score [a/b]  Force goal for team
start        Force start match
end          Force end match
time [s]     Set match timer
reset        Reset arena
yeet [id] [f] Launch a player
ragdoll [id] Ragdoll a player
tp [x y z]   Teleport to coordinates

=== INFO ===
status       Hook status and mod state
modules      List loaded libraries
exports [lib] Library exports
scan [str]   Scan binary for string
exec [cmd]   Raw UE5 console command
```

## Configuration

Edit the CONFIG block at the top of `od_bypass.js`:

```javascript
var CONFIG = {
    // Core
    BYPASS_ENTITLEMENT: true,
    BYPASS_SSL_PINNING: true,
    BLOCK_QUIT_ON_FAIL: true,

    // Server redirect (off by default)
    REDIRECT_SERVER: false,
    CUSTOM_SERVER_URL: "https://na.orionremake.game:8080",

    // Cosmetics
    UNLOCK_ALL_COSMETICS: true,
    FREE_SHOP: true,
    INFINITE_DRIFTIUM: true,
    DRIFTIUM_AMOUNT: 999999,

    // Admin
    SPOOF_ADMIN: true,
    SPOOF_ROLE: "admin",
    ENABLE_GOD_MIC: true,
    ENABLE_DEV_CAM: true,

    // Mod menu
    ENABLE_MOD_MENU: true,
};
```

## How It Works

### Entitlement (Layer 1: OVR Platform)
1. Game calls `ovr_Entitlement_GetIsViewerEntitled()`
2. OVR Platform contacts Meta servers
3. Response arrives via `ovr_PopMessage()`
4. Game calls `ovr_Message_IsError()` to check
5. **Hook returns 0 (no error) = entitled**

### Cosmetics (Layer 2: JSON + Cache + UE5)
1. Network: `JSONObject.put/getBoolean/getInt` hooks force owned=true, price=0, balance=999999
2. Cache: `SharedPreferences.getBoolean/getInt` hooks force ownership in local storage
3. Engine: UE5 exports matching "HasCosmetic/IsOwned/IsPurchased" return 1

### Admin (Layer 3: Role + Permissions)
1. `JSONObject.getString` for "role" returns "admin"
2. `JSONObject.optBoolean` for all permission keys returns true
3. UE5 exports matching "IsAdmin/HasPermission/CanAccess" return 1
4. `strcmp` intercepted for role string comparisons

### Mod Menu (Layer 4: RPC)
1. Frida `rpc.exports` expose toggle/setter functions
2. Python loader calls them via `script.exports_sync`
3. UE5 console commands executed via `APlayerController::ConsoleCommand`

## Files

```
od_bypass.js     - Main hook script (965 lines)
loader.py        - Python loader + interactive mod menu (420 lines)
setup_quest.sh   - Quest frida-server setup
README.md        - This file
```
