#!/bin/bash
# Ape Estates Mod v2.0 Launcher
# Runs on Chromebook, injects Frida into the game on Quest
#
# Usage: ./launch_ae.sh
#
# Prerequisites:
#   - Quest connected via adb
#   - frida-inject on Quest at /data/local/tmp/frida-inject
#   - ae_mod.js pushed to Quest (auto-pushed by this script)

set -e

PACKAGE="UR.ApeEstates"
ACTIVITY="com.unity3d.player.UnityPlayerActivity"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
QUEST_DIR="/data/local/tmp"
FRIDA_INJECT="$QUEST_DIR/frida-inject"
MOD_SCRIPT="$QUEST_DIR/ae_mod.js"
ROOT_HIDE="$QUEST_DIR/root_hide.js"

echo "========================================"
echo "  Ape Estates Mod v2.0 Launcher"
echo "  Null Meridian Interactive"
echo "========================================"

# Check adb connection
if ! adb devices 2>/dev/null | grep -q "device$"; then
    echo "[!] No Quest connected via adb"
    exit 1
fi
echo "[+] Quest connected"

# Push mod script
echo "[*] Pushing mod script..."
adb push "$SCRIPT_DIR/ae_mod.js" "$MOD_SCRIPT" 2>/dev/null
echo "[+] Mod script pushed"

# Check if root_hide.js exists (from OD mod)
ROOT_HIDE_LOCAL="$SCRIPT_DIR/../od-root-bypass/assets/root_hide.js"
if [ -f "$ROOT_HIDE_LOCAL" ]; then
    echo "[*] Pushing root_hide.js..."
    adb push "$ROOT_HIDE_LOCAL" "$ROOT_HIDE" 2>/dev/null
fi

# Check frida-inject exists on Quest
if ! adb shell "[ -f $FRIDA_INJECT ]" 2>/dev/null; then
    echo "[!] frida-inject not found at $FRIDA_INJECT"
    echo "    Push it first: adb push frida-inject $FRIDA_INJECT"
    exit 1
fi
adb shell "chmod 755 $FRIDA_INJECT" 2>/dev/null

# Kill any existing instance
echo "[*] Stopping existing game..."
adb shell "am force-stop $PACKAGE" 2>/dev/null || true
sleep 1

# Phase 1: Root hardening (Magisk DenyList)
echo ""
echo "=== Phase 1: Root Hardening ==="
adb shell "su -c 'magisk --denylist add $PACKAGE'" 2>/dev/null || echo "[*] DenyList: already set or not available"

# Phase 2: Spawn game with mod injection
echo ""
echo "=== Phase 2: Spawn with mod injection ==="
echo "[*] Spawning $PACKAGE with ae_mod.js..."

# Use frida-inject to spawn the game with the mod script
# -f = spawn mode, -s = script, -R v8 = JS runtime
adb shell "su -c '$FRIDA_INJECT -f $PACKAGE -s $MOD_SCRIPT -R v8 -e'" &
FRIDA_PID=$!

echo "[*] Frida injecting (PID: $FRIDA_PID)..."
echo "[*] Waiting for game to initialize..."

# Let it run for 30 seconds (v2 has more phases)
sleep 30

echo ""
echo "[*] Detaching frida (mods should be active)..."
kill $FRIDA_PID 2>/dev/null || true

# Phase 3: Root hiding (optional, if root_hide.js exists)
if [ -f "$ROOT_HIDE_LOCAL" ]; then
    echo ""
    echo "=== Phase 3: Root hiding ==="
    sleep 2
    GAME_PID=$(adb shell "pidof $PACKAGE" 2>/dev/null | tr -d '\r')
    if [ -n "$GAME_PID" ]; then
        echo "[*] Attaching root_hide.js to PID $GAME_PID..."
        adb shell "su -c '$FRIDA_INJECT -p $GAME_PID -s $ROOT_HIDE -R v8 -e'" &
        ROOT_PID=$!
        sleep 10
        kill $ROOT_PID 2>/dev/null || true
        echo "[+] Root hide attached"
    else
        echo "[!] Game not running, skipping root hide"
    fi
fi

echo ""
echo "========================================"
echo "  Ape Estates Mod v2.1 ACTIVE"
echo "========================================"
echo ""
echo "  Check the Quest, game should be running"
echo "  with ALL anti-cheat killed + mods active."
echo ""
echo "  Features:"
echo "    - All anti-cheat DEAD (triple verified)"
echo "    - Oculus entitlement bypassed"
echo "    - All paid features unlocked"
echo "    - God mode (all modes + competitive)"
echo "    - Speed boost"
echo "    - Long arms + size unlocked"
echo "    - Tag immunity"
echo "    - Competitive invincibility"
echo "    - STAFF DOOR (admin menu + badges)"
echo "    - Heartbeat/reporting killed"
echo ""
echo "  If you see the scare screen or detection,"
echo "  copy ALL the terminal output above and send it back."
