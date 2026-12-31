#!/system/bin/sh
# NM Mod Pack: ARGOS (Unity IL2CPP, encrypted metadata, TomahawkCore)
# Package: com.villanstudios.ARGOS
GAME_PKG="com.villanstudios.ARGOS"
GAME_NAME="ARGOS"
TAG="[NM-argos]"
TMP="/data/local/tmp"
FRIDA="$TMP/frida-inject"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

log() { echo "$TAG $1"; }

if [ "$1" = "--restore" ]; then
    log "Restoring stock $GAME_NAME"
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
    log "Push it: adb push frida-inject $TMP/ && adb shell chmod +x $TMP/frida-inject"
    exit 1
fi

# Copy scripts to tmp
cp "$SCRIPT_DIR/root_hide.js" "$TMP/nm_root_hide.js" 2>/dev/null || true
[ -f "$SCRIPT_DIR/game_mods.js" ] && cp "$SCRIPT_DIR/game_mods.js" "$TMP/nm_${GAME_PKG}.js"

# Clean up old sessions
pkill -f "frida.*$GAME_PKG" 2>/dev/null || true
am force-stop "$GAME_PKG" 2>/dev/null || true
sleep 1

log "Starting $GAME_NAME..."
ACTIVITY=$(cmd package resolve-activity --brief -a android.intent.action.MAIN -c android.intent.category.LAUNCHER "$GAME_PKG" 2>/dev/null | tail -n 1 | tr -d '\r')
if [ -n "$ACTIVITY" ]; then
    am start -n "$ACTIVITY" 2>/dev/null || true
else
    monkey -p "$GAME_PKG" -c android.intent.category.LAUNCHER 1 2>/dev/null || true
fi

log "Waiting for process..."
PID=""
for i in $(seq 1 40); do
    PID=$(pidof "$GAME_PKG" 2>/dev/null || true)
    [ -n "$PID" ] && break
    sleep 0.5
done

if [ -z "$PID" ]; then
    log "ERROR: $GAME_NAME process not found after 20s"
    exit 1
fi
log "PID: $PID"

# Wait for IL2CPP to init
sleep 2

SCRIPTS="-s $TMP/nm_root_hide.js"
[ -f "$TMP/nm_${GAME_PKG}.js" ] && SCRIPTS="$SCRIPTS -s $TMP/nm_${GAME_PKG}.js"

log "Injecting..."
$FRIDA -p "$PID" $SCRIPTS --eternalize 2>&1 &
FRIDA_PID=$!
sleep 4

if kill -0 "$FRIDA_PID" 2>/dev/null; then
    log "Frida active (PID $FRIDA_PID)"
else
    wait "$FRIDA_PID" 2>/dev/null
    RC=$?
    if [ "$RC" -eq 0 ]; then
        log "Injected and detached"
    else
        log "WARNING: Frida exited with code $RC"
    fi
fi

log "armed"
