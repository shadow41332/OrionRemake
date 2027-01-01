#!/system/bin/sh
# NM UG Mod Pack v1.0.0 - Null Meridian Interactive
# com.ContinuumXR.UG native mod loader with ImGui menu
set -e

TAG="[NM-UG]"
PKG="com.ContinuumXR.UG"
PACK_DIR="$(cd "$(dirname "$0")" && pwd)"
TMP="/data/local/tmp"
LOG_FILE="$TMP/nm_ug.log"

log() { echo "$TAG $*" | tee -a "$LOG_FILE" 2>/dev/null; }
fail() { log "FATAL: $*"; exit 1; }

log "starting UG pack v1.0.0"
log "pack dir: $PACK_DIR"

# clean old runs
rm -f "$LOG_FILE" 2>/dev/null
killall nm_injector 2>/dev/null || true

# stage binaries
log "staging binaries..."
cp "$PACK_DIR/libs/nm_injector" "$TMP/nm_injector" || fail "cp injector"
cp "$PACK_DIR/libs/libnm_ug.so" "$TMP/libnm_ug.so" || fail "cp payload"
chmod 755 "$TMP/nm_injector"
chmod 644 "$TMP/libnm_ug.so"

# root hiding: add to Magisk DenyList
log "setting up root hiding..."
su -c "magisk --denylist add $PKG" 2>/dev/null || true
su -c "magisk --denylist add com.oculus.horizon" 2>/dev/null || true

# run rootbypass.js into Meta App Safety if frida_injector exists
if [ -f "$PACK_DIR/libs/frida_injector" ] && [ -f "$PACK_DIR/libs/rootbypass.js" ]; then
    log "injecting root bypass into App Safety..."
    SAFETY_PID=$(pidof com.oculus.os.vrappsafety 2>/dev/null || echo "")
    if [ -n "$SAFETY_PID" ]; then
        chmod 755 "$PACK_DIR/libs/frida_injector"
        su -c "$PACK_DIR/libs/frida_injector -p $SAFETY_PID -s $PACK_DIR/libs/rootbypass.js -R qjs" &
        sleep 3
        log "root bypass injected"
    else
        log "App Safety not running, skip"
    fi
fi

# resetprop for root hiding
log "hiding root properties..."
su -c "resetprop ro.debuggable 0" 2>/dev/null || true
su -c "resetprop ro.secure 1" 2>/dev/null || true
su -c "resetprop ro.build.type user" 2>/dev/null || true

# force stop and launch game
log "launching $PKG..."
am force-stop "$PKG" 2>/dev/null || true
sleep 1

# try vrshell launch first
cmd vrshell library-launch --package "$PKG" 2>/dev/null || true
sleep 2

# check if game started
GAME_PID=$(pidof "$PKG" 2>/dev/null || echo "")
if [ -z "$GAME_PID" ]; then
    log "vrshell launch failed, trying am start..."
    am start -n "$PKG/com.unity3d.player.UnityPlayerActivity" 2>/dev/null || true
    sleep 3
    GAME_PID=$(pidof "$PKG" 2>/dev/null || echo "")
fi

if [ -z "$GAME_PID" ]; then
    log "trying monkey launch..."
    monkey -p "$PKG" -c android.intent.category.LAUNCHER 1 2>/dev/null || true
    sleep 3
    GAME_PID=$(pidof "$PKG" 2>/dev/null || echo "")
fi

if [ -z "$GAME_PID" ]; then
    fail "game process not found after all launch methods"
fi

log "game running PID=$GAME_PID"

# inject payload
log "injecting libnm_ug.so..."
su -c "$TMP/nm_injector --package $PKG --payload $TMP/libnm_ug.so --wait 60" 2>&1 | tee -a "$LOG_FILE"
RC=$?

if [ $RC -eq 0 ]; then
    log "=== INJECTION OK ==="
    log "menu should appear on screen"
    log "press Y button to toggle menu"
else
    log "injection failed (rc=$RC)"
fi

# keep running to tail logs
log "tailing payload log..."
sleep 2
logcat -d -s NMPayload NMHook NMImGui NM-INJ 2>/dev/null | tail -50 | tee -a "$LOG_FILE"

log "=== UG pack done ==="
exit $RC
