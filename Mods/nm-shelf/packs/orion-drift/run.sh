#!/system/bin/sh
# NM Mod Pack: Orion Drift (UE5.4)
# Package: com.AnotherAxiom.A2 v1.0.85682
GAME_PKG="com.AnotherAxiom.A2"
GAME_NAME="Orion Drift"
TAG="[NM-OD]"
TMP="/data/local/tmp"
FRIDA="$TMP/frida-inject"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

log() { echo "$TAG $1"; }

if [ "$1" = "--restore" ]; then
    log "Restoring stock"
    am force-stop "$GAME_PKG" 2>/dev/null || true
    pkill -f "frida.*$GAME_PKG" 2>/dev/null || true
    exit 0
fi

log "=== $GAME_NAME ==="

# Check root
if [ "$(id -u)" != "0" ]; then
    log "ERROR: requires root. Run: su -c 'sh $0'"
    exit 1
fi

if [ ! -x "$FRIDA" ]; then
    log "ERROR: frida-inject missing at $FRIDA"
    exit 1
fi

# Copy scripts to tmp
cp "$SCRIPT_DIR/root_hide.js" "$TMP/nm_root_hide.js" 2>/dev/null || true
[ -f "$SCRIPT_DIR/game_mods.js" ] && cp "$SCRIPT_DIR/game_mods.js" "$TMP/nm_${GAME_PKG}.js"

# Kill any existing Frida sessions for this game
pkill -f "frida.*${GAME_PKG}" 2>/dev/null || true
am force-stop "$GAME_PKG" 2>/dev/null || true
sleep 1

log "Starting $GAME_NAME..."
# Use am start for UE5 games (monkey can cause issues with UE5 input)
ACTIVITY=$(cmd package resolve-activity --brief -a android.intent.action.MAIN -c android.intent.category.LAUNCHER "$GAME_PKG" 2>/dev/null | tail -n 1 | tr -d '\r')
if [ -n "$ACTIVITY" ]; then
    am start -n "$ACTIVITY" 2>/dev/null || true
else
    monkey -p "$GAME_PKG" -c android.intent.category.LAUNCHER 1 2>/dev/null || true
fi

# Wait for process to appear
log "Waiting for process..."
PID=""
for i in $(seq 1 40); do
    PID=$(pidof "$GAME_PKG" 2>/dev/null || true)
    [ -n "$PID" ] && break
    sleep 0.5
done

if [ -z "$PID" ]; then
    log "ERROR: process not found after 20s"
    exit 1
fi
log "PID: $PID"

# For UE5: wait a moment for the native libs to start loading
# libUnreal.so is massive (198MB), needs time to map
log "Waiting for UE5 engine init..."
sleep 3

SCRIPTS="-s $TMP/nm_root_hide.js"
[ -f "$TMP/nm_${GAME_PKG}.js" ] && SCRIPTS="$SCRIPTS -s $TMP/nm_${GAME_PKG}.js"

log "Injecting (Frida)..."
$FRIDA -p "$PID" $SCRIPTS --eternalize 2>&1 &
FRIDA_PID=$!

# Wait and check injection status
sleep 5

if kill -0 "$FRIDA_PID" 2>/dev/null; then
    log "Frida active (PID $FRIDA_PID)"
else
    wait "$FRIDA_PID" 2>/dev/null
    RC=$?
    if [ "$RC" -eq 0 ]; then
        log "Frida injected and detached (--eternalize)"
    else
        log "WARNING: Frida exited with code $RC"
    fi
fi

log "armed"
log "NOTE: If game infinite loads, the signing bypass is working but"
log "the game may need a server connection or compatible OBB/paks."
log "The signing verification at RVA 0x41D805C is patched."
