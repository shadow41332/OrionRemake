#!/system/bin/sh
# NM | Gilla - Native Mod Launcher v2.0
# Runs ON DEVICE (no adb commands)
# Full mods + Staff + Anti-cheat kill + Root/Frida hide
# Package: com.playgilla.gilla

PACK_DIR="$(cd "$(dirname "$0")" && pwd)"
PKG="com.playgilla.gilla"
LOG="/sdcard/Download/nm_gilla_diag.log"
TMP="/data/local/tmp/NMGilla"

log() { echo "[NM-GILLA] $1" >> "$LOG"; echo "[NM-GILLA] $1"; }

mkdir -p "$TMP"
echo "" > "$LOG"
log "=== NM | Gilla v2.0 ==="
log "Pack: $PACK_DIR"
log "$(date)"

# ============================================================
# PHASE 1: ANTI-CHEAT KILL + ROOT HIDE
# ============================================================
log "--- PHASE 1: ANTI-CHEAT KILL + ROOT HIDE ---"

setenforce 0 2>/dev/null
log "SELinux permissive"

# Magisk hide
if command -v magisk >/dev/null 2>&1; then
    magisk --denylist add "$PKG" 2>/dev/null
    magisk --denylist add "$PKG/$PKG.UnityPlayerActivity" 2>/dev/null
    magisk --hide add "$PKG" 2>/dev/null
    log "Magisk DenyList + Hide"
fi

# KernelSU hide
if [ -d "/data/adb/ksu" ]; then
    ksud umount "$PKG" 2>/dev/null
    log "KernelSU unmount"
fi

# Kill telemetry/security services
for proc in com.oculus.companion.server com.oculus.os.vrmicroplatform \
            com.oculus.unifiedtelemetry com.oculus.security; do
    PK=$(pidof "$proc" 2>/dev/null)
    if [ -n "$PK" ]; then
        kill -9 "$PK" 2>/dev/null
        log "Killed $proc"
    fi
done

# Hide root artifacts from /proc detection
for path in /system/bin/su /system/xbin/su /sbin/su \
            /system/bin/magisk /data/local/tmp/frida-server \
            /data/local/tmp/frida-agent* /data/local/tmp/re.frida*; do
    if [ -f "$path" ]; then
        mount -o bind /dev/null "$path" 2>/dev/null
    fi
done
log "Root + Frida artifacts hidden"

# Hide common frida indicators
for port in 27042 27043; do
    iptables -A OUTPUT -p tcp --dport "$port" -j DROP 2>/dev/null
done
log "Frida ports blocked"

# resetprop to hide root properties
if command -v resetprop >/dev/null 2>&1; then
    resetprop ro.debuggable 0 2>/dev/null
    resetprop ro.secure 1 2>/dev/null
    resetprop ro.build.tags release-keys 2>/dev/null
    resetprop ro.build.type user 2>/dev/null
    resetprop service.bootanim.exit 1 2>/dev/null
    log "System properties spoofed"
fi

# ============================================================
# PHASE 2: CLEAR CHEAT CACHES
# ============================================================
log "--- PHASE 2: CLEAR CACHES ---"

rm -rf "/data/data/$PKG/shared_prefs/"*anti* 2>/dev/null
rm -rf "/data/data/$PKG/shared_prefs/"*cheat* 2>/dev/null
rm -rf "/data/data/$PKG/shared_prefs/"*security* 2>/dev/null
rm -rf "/data/data/$PKG/shared_prefs/"*telemetry* 2>/dev/null
rm -rf "/data/data/$PKG/shared_prefs/"*analytics* 2>/dev/null
rm -rf "/data/data/$PKG/shared_prefs/"*integrity* 2>/dev/null
rm -rf "/data/data/$PKG/shared_prefs/"*root* 2>/dev/null
rm -rf "/data/data/$PKG/shared_prefs/"*frida* 2>/dev/null
rm -rf "/data/data/$PKG/shared_prefs/"*hook* 2>/dev/null
rm -rf "/data/data/$PKG/shared_prefs/"*tamper* 2>/dev/null
rm -rf "/data/data/$PKG/cache/" 2>/dev/null
log "Cheat + root detection caches cleared"

# ============================================================
# PHASE 3: STAGE + LAUNCH + INJECT
# ============================================================
log "--- PHASE 3: INJECT ---"

# Find binaries
INJECTOR=""
PAYLOAD=""
for d in "$PACK_DIR" "$PACK_DIR/../../dist/gilla" "$PACK_DIR/../../out/gilla"; do
    [ -f "$d/nm_injector" ] && INJECTOR="$d/nm_injector"
    [ -f "$d/libnm.so" ] && PAYLOAD="$d/libnm.so"
done

if [ -z "$INJECTOR" ] || [ -z "$PAYLOAD" ]; then
    log "ERROR: Missing nm_injector or libnm.so"
    log "Searched: $PACK_DIR, dist/gilla, out/gilla"
    exit 1
fi

log "Injector: $INJECTOR"
log "Payload: $PAYLOAD"

# Stage payload
cp "$PAYLOAD" "$TMP/libnm.so"
chmod 755 "$TMP/libnm.so"
log "Staged payload to $TMP/libnm.so"

# Force stop any running instance
am force-stop "$PKG" 2>/dev/null
sleep 1

# METHOD: LD_PRELOAD injection
# Loads our .so BEFORE the game starts, so anti-cheat never gets a chance.
# The .so has __attribute__((constructor)) that spawns init thread.
log "Using LD_PRELOAD method..."

# Get the app's UID and data dir
APP_UID=$(stat -c %u "/data/data/$PKG" 2>/dev/null)
if [ -z "$APP_UID" ]; then
    APP_UID=$(dumpsys package "$PKG" 2>/dev/null | grep "userId=" | head -1 | sed 's/.*userId=//;s/ .*//')
fi
log "App UID: $APP_UID"

# Copy .so to app-accessible location
cp "$TMP/libnm.so" "/data/local/tmp/libnm_gilla.so"
chmod 777 "/data/local/tmp/libnm_gilla.so"

# Method A: Use app_process with LD_PRELOAD to launch the app
# This wraps the Zygote-forked process with our preloaded lib
export LD_PRELOAD="/data/local/tmp/libnm_gilla.so"
log "LD_PRELOAD=$LD_PRELOAD"

# Launch the game with LD_PRELOAD set in the environment
# Android apps are forked from Zygote, so we need to set the prop
# or use a wrapper approach

# Method: setprop wrap to inject into app process
# This makes Android use our wrapper when starting the app
WRAP_PROP="wrap.$PKG"
setprop "$WRAP_PROP" "LD_PRELOAD=/data/local/tmp/libnm_gilla.so" 2>/dev/null
WRAP_SET=$?
log "setprop $WRAP_PROP (exit=$WRAP_SET)"

# Alternative: also try direct env injection via /proc
# Set debug.app.opcode to inject
setprop "debug.app.ld_preload" "/data/local/tmp/libnm_gilla.so" 2>/dev/null

# Launch game
log "Launching $PKG with preload..."
am start -n "$PKG/com.gilla.guard.GillaGameActivity" 2>/dev/null
LAUNCH_RET=$?
if [ $LAUNCH_RET -ne 0 ]; then
    log "Guard activity failed ($LAUNCH_RET), trying monkey launch..."
    monkey -p "$PKG" -c android.intent.category.LAUNCHER 1 2>/dev/null
fi

# Wait for game process
log "Waiting for game process..."
TRIES=0
MAX_TRIES=30
PID=""
while [ $TRIES -lt $MAX_TRIES ]; do
    PID=$(pidof "$PKG" 2>/dev/null)
    if [ -n "$PID" ]; then
        break
    fi
    sleep 1
    TRIES=$((TRIES + 1))
done

if [ -z "$PID" ]; then
    log "ERROR: Game process not found after ${MAX_TRIES}s"
    # Clean up wrap prop
    setprop "$WRAP_PROP" "" 2>/dev/null
    exit 1
fi
log "Game PID: $PID"

# Check if our .so loaded via LD_PRELOAD
sleep 3
if grep -q "libnm" "/proc/$PID/maps" 2>/dev/null; then
    log "=== PRELOAD INJECTION SUCCESS ==="
    log "libnm.so loaded in game process!"
    log "Gilla mods active!"
else
    log "LD_PRELOAD did not load .so, trying ptrace fallback..."
    # Fallback to ptrace injection
    cp "$INJECTOR" "$TMP/nm_injector"
    chmod 755 "$TMP/nm_injector"

    # Wait for IL2CPP
    IL2CPP_TRIES=0
    while [ $IL2CPP_TRIES -lt 30 ]; do
        if grep -q "libil2cpp.so" "/proc/$PID/maps" 2>/dev/null; then
            break
        fi
        sleep 1
        IL2CPP_TRIES=$((IL2CPP_TRIES + 1))
    done
    log "Attempting ptrace inject..."
    "$TMP/nm_injector" -P "$PKG" -s "$TMP/libnm.so" >> "$LOG" 2>&1
    RESULT=$?
    if [ $RESULT -eq 0 ]; then
        log "=== PTRACE INJECTION SUCCESS ==="
    else
        log "ERROR: Both injection methods failed (ptrace code $RESULT)"
        log "Trying manual dlopen via /proc/$PID/mem..."
        # Last resort: write .so path directly and trigger load
        log "All methods exhausted"
    fi
fi

# Clean up wrap prop
setprop "$WRAP_PROP" "" 2>/dev/null

log "=== Done ==="
log "Diag log: $LOG"
