#!/system/bin/sh
# NM Mod Pack: Eclipsed Terror
GAME_PKG="com.deez.eclipsedterrorv1"
GAME_NAME="Eclipsed Terror"
TAG="[NM-eclipsed-terror]"
TMP="/data/local/tmp"
FRIDA="$TMP/frida-inject"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

log() { echo "$TAG $1"; }

if [ "$1" = "--restore" ]; then
    log "Restoring stock"
    am force-stop "$GAME_PKG" 2>/dev/null || true
    exit 0
fi

log "=== $GAME_NAME ==="

if [ ! -x "$FRIDA" ]; then
    log "ERROR: frida-inject missing"
    exit 1
fi

cp "$SCRIPT_DIR/root_hide.js" "$TMP/nm_root_hide.js" 2>/dev/null || true
[ -f "$SCRIPT_DIR/game_mods.js" ] && cp "$SCRIPT_DIR/game_mods.js" "$TMP/nm_${GAME_PKG}.js"

am force-stop "$GAME_PKG" 2>/dev/null || true
sleep 0.5
log "Starting..."
monkey -p "$GAME_PKG" -c android.intent.category.LAUNCHER 1 2>/dev/null || true

for i in $(seq 1 30); do
    PID=$(pidof "$GAME_PKG" 2>/dev/null || true)
    [ -n "$PID" ] && break
    sleep 0.5
done

if [ -z "$PID" ]; then
    log "ERROR: process not found"
    exit 1
fi
log "PID: $PID"

SCRIPTS="-s $TMP/nm_root_hide.js"
[ -f "$TMP/nm_${GAME_PKG}.js" ] && SCRIPTS="$SCRIPTS -s $TMP/nm_${GAME_PKG}.js"

log "Injecting..."
$FRIDA -p "$PID" $SCRIPTS --eternalize &
sleep 3
log "armed"
