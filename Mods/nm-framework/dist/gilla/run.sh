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

# Stage to tmp
cp "$INJECTOR" "$TMP/nm_injector"
cp "$PAYLOAD" "$TMP/libnm.so"
chmod 755 "$TMP/nm_injector" "$TMP/libnm.so"
log "Staged to $TMP"

# Force stop and relaunch
am force-stop "$PKG" 2>/dev/null
sleep 1

# Launch game (Gilla uses custom guard activity, NOT standard Unity)
log "Launching $PKG..."
am start -n "$PKG/com.gilla.guard.GillaGameActivity" 2>/dev/null
LAUNCH_RET=$?
if [ $LAUNCH_RET -ne 0 ]; then
    log "Guard activity failed ($LAUNCH_RET), trying monkey launch..."
    monkey -p "$PKG" -c android.intent.category.LAUNCHER 1 2>/dev/null
fi

# Wait for game process
log "Waiting for game process..."
TRIES=0
MAX_TRIES=60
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
    exit 1
fi
log "Game PID: $PID"

# Wait for IL2CPP to load
sleep 5
log "Waiting for libil2cpp.so..."
IL2CPP_TRIES=0
while [ $IL2CPP_TRIES -lt 30 ]; do
    if grep -q "libil2cpp.so" "/proc/$PID/maps" 2>/dev/null; then
        break
    fi
    sleep 1
    IL2CPP_TRIES=$((IL2CPP_TRIES + 1))
done

if ! grep -q "libil2cpp.so" "/proc/$PID/maps" 2>/dev/null; then
    log "WARNING: libil2cpp.so not found in maps, injecting anyway"
fi
log "IL2CPP loaded, injecting..."

# Inject - use -P (package name) so injector finds PID itself
log "CMD: $TMP/nm_injector -P $PKG -s $TMP/libnm.so"
"$TMP/nm_injector" -P "$PKG" -s "$TMP/libnm.so" >> "$LOG" 2>&1
RESULT=$?

if [ $RESULT -eq 0 ]; then
    log "=== INJECTION SUCCESS ==="
    log "Gilla mods active!"
    log "Menu: In-game ImGui overlay"
else
    log "ERROR: Injection failed (code $RESULT)"
fi

log "=== Done ==="
log "Diag log: $LOG"
