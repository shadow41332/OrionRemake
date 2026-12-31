#!/system/bin/sh
# ARGOS Mod Launcher - Null Meridian Interactive
# Requires: root, frida-inject on device

set -e
PKG="com.villanstudios.ARGOS"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
MODS_JS="$SCRIPT_DIR/game_mods.js"
BRIDGE_JS="$SCRIPT_DIR/../frida-il2cpp-bridge.js"
INJECT="$SCRIPT_DIR/../frida-inject"

echo "[NM] ARGOS Mod Launcher"
echo "[NM] Package: $PKG"

# Check root
if [ "$(id -u)" -ne 0 ]; then
    echo "[NM] ERROR: Root required. Run with su."
    exit 1
fi

# Check frida-inject
if [ ! -x "$INJECT" ]; then
    echo "[NM] ERROR: frida-inject not found at $INJECT"
    echo "[NM] Run download_mods.sh first to fetch mod binaries."
    exit 1
fi

# Check mod script
if [ ! -f "$MODS_JS" ]; then
    echo "[NM] ERROR: game_mods.js not found"
    exit 1
fi

# Force stop if running
am force-stop "$PKG" 2>/dev/null || true
sleep 1

# Resolve activity
ACTIVITY=""
ACTIVITY=$(cmd package resolve-activity --brief "$PKG" 2>/dev/null | tail -n1) || true
if [ -z "$ACTIVITY" ] || echo "$ACTIVITY" | grep -q "No activity"; then
    ACTIVITY=$(dumpsys package "$PKG" 2>/dev/null | grep -A1 "android.intent.action.MAIN" | grep -oP '[a-zA-Z0-9_.]+/[a-zA-Z0-9_.]+' | head -n1) || true
fi
if [ -z "$ACTIVITY" ]; then
    ACTIVITY="$PKG/com.unity3d.player.UnityPlayerActivity"
fi

echo "[NM] Launching: $ACTIVITY"
am start -n "$ACTIVITY" 2>/dev/null || monkey -p "$PKG" 1 2>/dev/null || true

# Wait for process
echo "[NM] Waiting for process..."
PID=""
for i in $(seq 1 30); do
    PID=$(pidof "$PKG" 2>/dev/null) || true
    if [ -n "$PID" ]; then break; fi
    sleep 1
done

if [ -z "$PID" ]; then
    echo "[NM] ERROR: Process not found after 30s"
    exit 1
fi
echo "[NM] PID: $PID"

# Inject with frida-il2cpp-bridge prepended
echo "[NM] Injecting mods..."
if [ -f "$BRIDGE_JS" ]; then
    TMP_SCRIPT="/data/local/tmp/argos_combined.js"
    cat "$BRIDGE_JS" "$MODS_JS" > "$TMP_SCRIPT"
    chmod 644 "$TMP_SCRIPT"
    "$INJECT" -p "$PID" -s "$TMP_SCRIPT" --no-pause &
else
    "$INJECT" -p "$PID" -s "$MODS_JS" --no-pause &
fi
INJECT_PID=$!

# Monitor logcat for ready signal
echo "[NM] Monitoring for mod load..."
timeout 30 logcat -s "Frida" --pid="$PID" 2>/dev/null | while IFS= read -r line; do
    echo "[NM] $line"
    if echo "$line" | grep -q "UI ready:"; then
        echo "[NM] ARGOS mods loaded successfully!"
        break
    fi
done || true

echo "[NM] Mod injection complete. Frida PID: $INJECT_PID"
echo "[NM] To stop: kill $INJECT_PID && am force-stop $PKG"
