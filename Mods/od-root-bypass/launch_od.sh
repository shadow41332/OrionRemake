#!/bin/bash
# ================================================
#  OD Launcher v4 - Root Hide + Signing Bypass
#  Patches OBB (run patch_obb.py first), hides root,
#  bypasses pak signature check, launches game.
# ================================================
set -euo pipefail

PACKAGE="com.AnotherAxiom.A2"
ACTIVITY="com.epicgames.unreal.GameActivity"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

# Find files in script dir or assets subdir
find_file() {
    for dir in "$SCRIPT_DIR/assets" "$SCRIPT_DIR"; do
        [ -f "$dir/$1" ] && echo "$dir/$1" && return 0
    done
    return 1
}

FRIDA=$(find_file "frida-inject" 2>/dev/null || echo "")
ROOT_HIDE=$(find_file "root_hide.js" 2>/dev/null || echo "")
APPSAFETY=$(find_file "appsafety.js" 2>/dev/null || echo "")
SIGNING_BYPASS=$(find_file "od_signing_bypass.js" 2>/dev/null || echo "")

echo "================================================"
echo "  OD Launcher v4 (root + signing bypass)"
echo "================================================"

if ! adb devices 2>/dev/null | grep -q "device$"; then
    echo "[!] No Quest connected"; exit 1
fi
echo "[+] Quest connected"

if ! adb shell "su -c 'id'" 2>/dev/null | grep -q "uid=0"; then
    echo "[!] No root"; exit 1
fi
echo "[+] Root OK"

if [ -z "$FRIDA" ]; then
    echo "[!] frida-inject not found in $SCRIPT_DIR or assets/"; exit 1
fi
if [ -z "$ROOT_HIDE" ]; then
    echo "[!] root_hide.js not found"; exit 1
fi
echo "[+] frida-inject found"
echo "[+] root_hide.js found"
[ -n "$APPSAFETY" ] && echo "[+] appsafety.js found"
[ -n "$SIGNING_BYPASS" ] && echo "[+] od_signing_bypass.js found"

# Phase 1: Root hardening
echo ""
echo "=== Root hardening ==="
adb shell "su -c 'magisk --denylist add $PACKAGE'" 2>/dev/null || true
echo "[+] DenyList updated"

adb shell "su -c 'am force-stop $PACKAGE'" 2>/dev/null || true
adb shell "su -c 'pkill -f frida'" 2>/dev/null || true
sleep 0.5

# Push tools
adb push "$FRIDA" /data/local/tmp/frida-inject 2>/dev/null
adb shell "su -c 'chmod 755 /data/local/tmp/frida-inject'"
adb push "$ROOT_HIDE" /data/local/tmp/root_hide.js 2>/dev/null

# Phase 2: App Safety bypass
if [ -n "$APPSAFETY" ]; then
    echo ""
    echo "=== App Safety bypass ==="
    adb push "$APPSAFETY" /data/local/tmp/appsafety.js 2>/dev/null
    SAFETY_PID=$(adb shell "su -c 'pidof com.oculus.appsafety'" 2>/dev/null | tr -d '\r')
    if [ -n "$SAFETY_PID" ]; then
        echo "[*] Injecting into App Safety (PID $SAFETY_PID)..."
        timeout 5 adb shell "su -c '/data/local/tmp/frida-inject -p $SAFETY_PID -s /data/local/tmp/appsafety.js -R v8 -e'" 2>/dev/null || true
        echo "[+] App Safety hooks done"
    else
        echo "[*] App Safety not running, skipping"
    fi
fi

# Phase 3: Launch with root hiding
echo ""
echo "=== Launching OD ==="
echo "[*] Spawning with root_hide.js..."
adb shell "su -c '/data/local/tmp/frida-inject -f $PACKAGE -s /data/local/tmp/root_hide.js -R v8'" &
SPAWN_PID=$!
sleep 8

GAME_PID=$(adb shell "su -c 'pidof $PACKAGE'" 2>/dev/null | tr -d '\r')
if [ -n "$GAME_PID" ]; then
    echo "[+] OD running (PID $GAME_PID)"
else
    echo "[!] Game may not have started, check headset"
fi

# Phase 4: Signing bypass (patches pak signature verification)
if [ -n "$SIGNING_BYPASS" ]; then
    echo ""
    echo "=== Signing Bypass ==="
    adb push "$SIGNING_BYPASS" /data/local/tmp/od_signing_bypass.js 2>/dev/null
    GAME_PID=$(adb shell "su -c 'pidof $PACKAGE'" 2>/dev/null | tr -d '\r')
    if [ -n "$GAME_PID" ]; then
        echo "[*] Injecting signing bypass into OD (PID $GAME_PID)..."
        timeout 20 adb shell "su -c '/data/local/tmp/frida-inject -p $GAME_PID -s /data/local/tmp/od_signing_bypass.js -R v8 -e'" 2>/dev/null || true
        echo "[+] Signing bypass injected"
    else
        echo "[!] Game not running, cannot inject signing bypass"
    fi
fi

# Detach frida after hooks are loaded
(
    sleep 15
    kill $SPAWN_PID 2>/dev/null || true
    adb shell "su -c 'pkill -f frida-inject'" 2>/dev/null || true
) &

echo ""
echo "================================================"
echo "  OD launched with mods"
echo "================================================"
echo ""
echo "  1. Root hiding active"
echo "  2. Signing bypass patches RegisterSigningKeyCallback"
echo "  3. Pak mods load from inside the patched OBB"
echo ""
echo "  Frida disconnects in ~15s (hooks stay in memory)."
echo ""

wait 2>/dev/null || true
echo "[+] Done"
