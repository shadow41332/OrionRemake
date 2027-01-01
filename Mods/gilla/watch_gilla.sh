#!/system/bin/sh
# ============================================================
# Null Meridian - Gilla Root Mod Watcher v1.0
# Targets: com.playgilla.gilla / com.AnotherAxiom.Gilla
# Root-based Frida injection with auto-restart
# ============================================================
TAG="[NM-GILLA]"
MODDIR="/data/adb/gillamod"
INJECT="$MODDIR/frida-inject"
BUNDLE="$MODDIR/gilla_run.js"
ROOT_HIDE="$MODDIR/root_hide.js"
BYPASS="$MODDIR/gilla_bypass.js"
LOG="$MODDIR/gilla_watch.log"
SETTLE=9

# Try both package names (Another Axiom original + PlayGilla)
GAME_PKG=""
for pkg in com.playgilla.gilla com.AnotherAxiom.Gilla; do
    if pm list packages 2>/dev/null | grep -q "$pkg"; then
        GAME_PKG="$pkg"
        break
    fi
done
if [ -z "$GAME_PKG" ]; then
    GAME_PKG="com.playgilla.gilla"
fi

ACTIVITY=""

log() { echo "$TAG $(date '+%H:%M:%S') $1" | tee -a "$LOG"; }
die() { log "FATAL: $1"; exit 1; }

# Resolve launch activity
resolve_activity() {
    ACTIVITY=$(cmd package resolve-activity --brief -a android.intent.action.MAIN -c android.intent.category.LAUNCHER "$GAME_PKG" 2>/dev/null | tail -n 1 | tr -d '\r')
    if [ -z "$ACTIVITY" ]; then
        ACTIVITY="$GAME_PKG/com.unity3d.player.UnityPlayerActivity"
    fi
}

# Build injection bundle (root_hide + bypass)
build_bundle() {
    log "Building bundle..."
    cat /dev/null > "$BUNDLE"
    [ -f "$ROOT_HIDE" ] && cat "$ROOT_HIDE" >> "$BUNDLE" && echo "" >> "$BUNDLE"
    [ -f "$BYPASS" ]     && cat "$BYPASS"     >> "$BUNDLE" && echo "" >> "$BUNDLE"
    log "Bundle: $(wc -c < "$BUNDLE") bytes"
}

# Wait for game process
wait_for_game() {
    local gp=""
    local tries=0
    while [ -z "$gp" ] && [ $tries -lt 80 ]; do
        gp=$(pidof "$GAME_PKG" 2>/dev/null || true)
        [ -z "$gp" ] && sleep 0.5
        tries=$((tries + 1))
    done
    echo "$gp"
}

# Wait for libil2cpp.so in process maps
wait_for_il2cpp() {
    local pid="$1"
    local tries=0
    while [ $tries -lt 60 ]; do
        if grep -q "libil2cpp.so" "/proc/$pid/maps" 2>/dev/null; then
            return 0
        fi
        sleep 0.5
        tries=$((tries + 1))
    done
    return 1
}

# Inject Frida
inject() {
    local pid="$1"
    log "Injecting into PID $pid..."
    setsid "$INJECT" -p "$pid" -s "$BUNDLE" -R v8 >> "$LOG" 2>&1 &
    local fpid=$!
    sleep 4
    if kill -0 "$fpid" 2>/dev/null; then
        log "Frida active (PID $fpid)"
    else
        wait "$fpid" 2>/dev/null
        local rc=$?
        if [ "$rc" -eq 0 ]; then
            log "Injected and detached"
        else
            log "WARNING: Frida exited code $rc"
        fi
    fi
}

# Full launch + inject cycle
run_once() {
    build_bundle

    # Kill old sessions
    pkill -f "frida.*$GAME_PKG" 2>/dev/null || true
    am force-stop "$GAME_PKG" 2>/dev/null || true
    sleep 1

    resolve_activity
    log "Starting: $ACTIVITY"
    am start -n "$ACTIVITY" 2>/dev/null || monkey -p "$GAME_PKG" -c android.intent.category.LAUNCHER 1 2>/dev/null || true

    local gp
    gp=$(wait_for_game)
    if [ -z "$gp" ]; then
        log "ERROR: Game process not found after 40s"
        return 1
    fi
    log "PID: $gp"

    log "Waiting for libil2cpp.so..."
    if ! wait_for_il2cpp "$gp"; then
        log "WARNING: libil2cpp.so not seen in maps, injecting anyway"
    fi

    log "Settling ${SETTLE}s..."
    sleep "$SETTLE"

    # Verify process is still alive
    if ! kill -0 "$gp" 2>/dev/null; then
        log "ERROR: Game died during settle"
        return 1
    fi

    inject "$gp"
    return 0
}

# Auto-restart loop
auto_loop() {
    log "AUTO MODE: watching $GAME_PKG"
    while true; do
        run_once
        log "Watching for crash/exit..."
        while true; do
            local gp=$(pidof "$GAME_PKG" 2>/dev/null || true)
            if [ -z "$gp" ]; then
                log "Game exited, restarting in 3s..."
                sleep 3
                break
            fi
            sleep 2
        done
    done
}

# Stop everything
stop_all() {
    log "Stopping..."
    pkill -f "frida.*$GAME_PKG" 2>/dev/null || true
    pkill -f "watch_gilla" 2>/dev/null || true
    am force-stop "$GAME_PKG" 2>/dev/null || true
    log "Stopped"
}

# Status
show_status() {
    local gp=$(pidof "$GAME_PKG" 2>/dev/null || true)
    local fp=$(pgrep -f "frida.*$GAME_PKG" 2>/dev/null || true)
    log "Game PID: ${gp:-not running}"
    log "Frida PID: ${fp:-not running}"
    [ -f "$LOG" ] && log "Last 5 log lines:" && tail -5 "$LOG"
}

# ---- PREFLIGHT ----
mkdir -p "$MODDIR" 2>/dev/null || true
[ ! -x "$INJECT" ] && die "frida-inject missing at $INJECT"
[ ! -f "$BYPASS" ] && die "gilla_bypass.js missing at $BYPASS"

case "${1:-start}" in
    start) log "=== GILLA MOD START ==="; run_once ;;
    auto)  log "=== GILLA MOD AUTO ==="; auto_loop ;;
    stop)  stop_all ;;
    status) show_status ;;
    loop)  auto_loop ;;
    *) echo "Usage: $0 {start|auto|stop|status|loop}" ;;
esac
