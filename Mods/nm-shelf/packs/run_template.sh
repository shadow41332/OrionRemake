#!/system/bin/sh
# NM Mod Pack Runner - Universal Template
# Usage: sh run.sh [--restore] [--clean]
# Expects: GAME_PKG, GAME_NAME set by wrapper, or passed as env vars
# Frida inject binary at /data/local/tmp/frida-inject

set -e
TAG="[NM]"
TMP="/data/local/tmp"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
FRIDA="$TMP/frida-inject"

log() { echo "$TAG $1"; }

if [ "$1" = "--restore" ]; then
    log "Restoring stock for $GAME_PKG"
    am force-stop "$GAME_PKG" 2>/dev/null || true
    pkill -f "frida.*$GAME_PKG" 2>/dev/null || true
    log "Stock restored"
    exit 0
fi

if [ "$1" = "--clean" ]; then
    log "Cleaning NM files for $GAME_PKG"
    rm -f "$TMP/nm_root_hide.js" "$TMP/nm_${GAME_PKG}.js"
    rm -f "$TMP/nm_*.log"
    log "Cleaned"
    exit 0
fi

log "=== NM Mod Pack: $GAME_NAME ==="
log "Package: $GAME_PKG"

# Check frida
if [ ! -x "$FRIDA" ]; then
    log "ERROR: frida-inject not found at $FRIDA"
    log "Push it with: adb push frida-inject $TMP/ && adb shell chmod +x $TMP/frida-inject"
    exit 1
fi

# Copy scripts to tmp
cp "$SCRIPT_DIR/root_hide.js" "$TMP/nm_root_hide.js" 2>/dev/null || true
if [ -f "$SCRIPT_DIR/game_mods.js" ]; then
    cp "$SCRIPT_DIR/game_mods.js" "$TMP/nm_${GAME_PKG}.js"
fi

# Force stop first
am force-stop "$GAME_PKG" 2>/dev/null || true
sleep 0.5

# Start the game
log "Starting $GAME_NAME..."
monkey -p "$GAME_PKG" -c android.intent.category.LAUNCHER 1 2>/dev/null || \
    am start -n "$GAME_PKG/$(cmd package resolve-activity --brief "$GAME_PKG" 2>/dev/null | tail -1)" 2>/dev/null || \
    am start "$(cmd package resolve-activity --brief "$GAME_PKG" 2>/dev/null | tail -1)" 2>/dev/null || true

# Wait for process
log "Waiting for process..."
for i in $(seq 1 30); do
    PID=$(pidof "$GAME_PKG" 2>/dev/null || true)
    if [ -n "$PID" ]; then
        break
    fi
    sleep 0.5
done

if [ -z "$PID" ]; then
    log "ERROR: Game process not found after 15s"
    exit 1
fi
log "PID: $PID"

# Build frida script list
SCRIPTS=""
if [ -f "$TMP/nm_root_hide.js" ]; then
    SCRIPTS="-s $TMP/nm_root_hide.js"
fi
if [ -f "$TMP/nm_${GAME_PKG}.js" ]; then
    SCRIPTS="$SCRIPTS -s $TMP/nm_${GAME_PKG}.js"
fi

if [ -z "$SCRIPTS" ]; then
    log "WARNING: No scripts to inject"
    log "armed"
    exit 0
fi

# Inject
log "Injecting into PID $PID..."
$FRIDA -p "$PID" $SCRIPTS --eternalize &
FRIDA_PID=$!
sleep 3

if kill -0 $FRIDA_PID 2>/dev/null; then
    log "injection active"
    log "armed"
else
    wait $FRIDA_PID 2>/dev/null || true
    log "WARNING: frida-inject exited"
    log "armed"
fi
