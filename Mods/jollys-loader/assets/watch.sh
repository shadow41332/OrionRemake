#!/system/bin/sh
# Jollys Loader - Watcher Daemon
# Spawn-injects Gilla so hooks are active BEFORE root detection

GILLA_PKG="com.playgilla.gilla"
GILLA_ACTIVITY="com.gilla.guard.GillaGameActivity"
SAFETY_PKG="com.oculus.appsafety"
BASE_DIR="/data/adb/gilla"
SCRIPTS_DIR="$BASE_DIR/scripts"
FRIDA_INJECT="$BASE_DIR/frida-inject"
BUNDLE="$BASE_DIR/jl_bundle.js"
LOGFILE="$BASE_DIR/jl_watcher.log"
PIDFILE="$BASE_DIR/jl_watcher.pid"

log() {
    echo "[JL $(date +%H:%M:%S)] $1" >> "$LOGFILE" 2>/dev/null
    echo "[JL] $1"
}

echo $$ > "$PIDFILE"
> "$LOGFILE"

log "Jollys Loader watcher starting"

build_bundle() {
    > "$BUNDLE"
    echo "// Jollys Loader bundle - $(date)" >> "$BUNDLE"

    # Root hide FIRST so it's active before any checks
    if [ -f "$BASE_DIR/root_hide.js" ]; then
        cat "$BASE_DIR/root_hide.js" >> "$BUNDLE"
        echo "" >> "$BUNDLE"
    fi

    # Main gilla hooks
    if [ -f "$BASE_DIR/gilla_hooks.js" ]; then
        cat "$BASE_DIR/gilla_hooks.js" >> "$BUNDLE"
        echo "" >> "$BUNDLE"
    fi

    # Addon scripts
    if [ -d "$SCRIPTS_DIR" ]; then
        for s in "$SCRIPTS_DIR"/*.js; do
            [ -f "$s" ] && cat "$s" >> "$BUNDLE" && echo "" >> "$BUNDLE"
        done
    fi

    chmod 644 "$BUNDLE"
    log "Bundle: $(wc -c < "$BUNDLE") bytes"
}

hook_appsafety() {
    if [ ! -f "$BASE_DIR/appsafety.js" ]; then return; fi
    local spid=$(pidof "$SAFETY_PKG" 2>/dev/null | awk '{print $1}')
    if [ -n "$spid" ]; then
        log "Hooking appsafety PID $spid"
        "$FRIDA_INJECT" -p "$spid" -s "$BASE_DIR/appsafety.js" --eternalize &
        sleep 2
    fi
}

spawn_inject() {
    log "=== SPAWN INJECT ==="

    # Kill Gilla if running (we need a clean spawn)
    local old=$(pidof "$GILLA_PKG" 2>/dev/null)
    if [ -n "$old" ]; then
        log "Killing existing Gilla ($old)..."
        am force-stop "$GILLA_PKG" 2>/dev/null
        kill -9 $old 2>/dev/null
        sleep 2
    fi

    # Hook appsafety BEFORE Gilla starts
    hook_appsafety

    # Build the hook bundle
    build_bundle

    # Spawn-inject: starts Gilla suspended, injects hooks, then resumes
    # This means root_hide and all hooks are active before ANY game code runs
    log "Spawning $GILLA_PKG with hooks..."
    "$FRIDA_INJECT" -f "$GILLA_PKG" -s "$BUNDLE" -R v8 --eternalize &
    INJECT_PID=$!
    sleep 5

    # Check if it worked
    local gpid=$(pidof "$GILLA_PKG" 2>/dev/null | awk '{print $1}')
    if [ -n "$gpid" ]; then
        log "Gilla running (PID $gpid), hooks injected at spawn"
        log "ALL MODS ACTIVE"
    else
        log "Spawn failed, trying attach mode..."
        # Fallback: launch normally then attach fast
        am start -n "$GILLA_PKG/$GILLA_ACTIVITY" 2>/dev/null
        sleep 1
        gpid=$(pidof "$GILLA_PKG" 2>/dev/null | awk '{print $1}')
        if [ -n "$gpid" ]; then
            "$FRIDA_INJECT" -p "$gpid" -s "$BUNDLE" -R v8 --eternalize &
            sleep 3
            log "Fallback attach to PID $gpid"
        else
            log "Could not start Gilla"
        fi
    fi
}

# Verify frida-inject
if [ ! -f "$FRIDA_INJECT" ]; then
    log "ERROR: frida-inject not at $FRIDA_INJECT"
    exit 1
fi
chmod 755 "$FRIDA_INJECT"

# Do the initial spawn inject
spawn_inject

# Watch for Gilla restarts and re-inject
LAST_PID=$(pidof "$GILLA_PKG" 2>/dev/null | awk '{print $1}')

while true; do
    CUR_PID=$(pidof "$GILLA_PKG" 2>/dev/null | awk '{print $1}')

    # Gilla restarted (new PID)
    if [ -n "$CUR_PID" ] && [ "$CUR_PID" != "$LAST_PID" ]; then
        log "Gilla restarted (new PID $CUR_PID)"
        # Re-inject on the new process
        hook_appsafety
        build_bundle

        # Wait for libil2cpp.so
        local count=0
        while [ $count -lt 15 ]; do
            cat "/proc/$CUR_PID/maps" 2>/dev/null | grep -q "libil2cpp" && break
            sleep 1
            count=$((count + 1))
        done

        "$FRIDA_INJECT" -p "$CUR_PID" -s "$BUNDLE" -R v8 --eternalize &
        sleep 2
        log "Re-injected into PID $CUR_PID"
        LAST_PID="$CUR_PID"
    fi

    # Gilla closed
    if [ -z "$CUR_PID" ] && [ -n "$LAST_PID" ]; then
        log "Gilla closed"
        LAST_PID=""
    fi

    sleep 2
done
