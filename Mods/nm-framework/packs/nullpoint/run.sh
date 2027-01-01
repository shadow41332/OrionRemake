#!/system/bin/sh
# NM | NullPoint - Native Mod Launcher
# Runs ON DEVICE (no adb commands)
# Aimbot + ESP + 150 Dmg + Inf Ammo + No Reload + Auth Bypass + Root Hide
# NO cosmetic unlocks. Working servers.

PACK_DIR="$(cd "$(dirname "$0")" && pwd)"
PKG="com.nullpoint.game"
LOG="/sdcard/Download/nm_nullpoint_diag.log"
TMP="/data/local/tmp/NMNullPoint"

log() { echo "[NM-NP] $1" >> "$LOG"; echo "[NM-NP] $1"; }

mkdir -p "$TMP"
echo "" > "$LOG"
log "=== NM | NullPoint v1.0 ==="
log "Pack: $PACK_DIR"
log "$(date)"

# ============================================================
# PHASE 1: ANTI-CHEAT KILL + ROOT HIDE
# ============================================================
log "--- PHASE 1: ANTI-CHEAT KILL + ROOT HIDE ---"

setenforce 0 2>/dev/null
log "SELinux permissive"

if command -v magisk >/dev/null 2>&1; then
    magisk --denylist add "$PKG" 2>/dev/null
    magisk --denylist add "$PKG/com.unity3d.player.UnityPlayerActivity" 2>/dev/null
    magisk --hide add "$PKG" 2>/dev/null
    log "Magisk DenyList + Hide"
fi

if [ -d "/data/adb/ksu" ]; then
    ksud umount "$PKG" 2>/dev/null
    log "KernelSU unmount"
fi

for proc in com.oculus.companion.server com.oculus.os.vrmicroplatform \
            com.oculus.unifiedtelemetry com.oculus.security; do
    PK=$(pidof "$proc" 2>/dev/null)
    if [ -n "$PK" ]; then
        kill -9 "$PK" 2>/dev/null
        log "Killed $proc"
    fi
done

for path in /system/bin/su /system/xbin/su /sbin/su \
            /system/bin/magisk /data/local/tmp/frida-server; do
    if [ -f "$path" ]; then
        mount -o bind /dev/null "$path" 2>/dev/null
    fi
done
log "Root artifacts hidden"

# ============================================================
# PHASE 2: CLEAR CHEAT CACHES
# ============================================================
log "--- PHASE 2: CLEAR CACHES ---"

rm -rf "/data/data/$PKG/shared_prefs/"*anti* 2>/dev/null
rm -rf "/data/data/$PKG/shared_prefs/"*cheat* 2>/dev/null
rm -rf "/data/data/$PKG/shared_prefs/"*security* 2>/dev/null
rm -rf "/data/data/$PKG/shared_prefs/"*telemetry* 2>/dev/null
rm -rf "/data/data/$PKG/shared_prefs/"*analytics* 2>/dev/null
rm -rf "/data/data/$PKG/shared_prefs/"*ban* 2>/dev/null
rm -rf "/data/data/$PKG/shared_prefs/"*report* 2>/dev/null
rm -rf "/data/data/$PKG/cache/" 2>/dev/null
log "Caches cleared"

# ============================================================
# PHASE 3: STAGE + LAUNCH + INJECT
# ============================================================
log "--- PHASE 3: INJECT ---"

INJECTOR=""
PAYLOAD=""
for d in "$PACK_DIR" "$PACK_DIR/../../dist/nullpoint" "$PACK_DIR/../../out/nullpoint"; do
    [ -f "$d/nm_injector" ] && INJECTOR="$d/nm_injector"
    [ -f "$d/libnm.so" ] && PAYLOAD="$d/libnm.so"
done

if [ -z "$INJECTOR" ] || [ -z "$PAYLOAD" ]; then
    log "ERROR: Cannot find nm_injector or libnm.so"
    exit 1
fi

cp "$INJECTOR" "$TMP/nm_injector" 2>/dev/null
cp "$PAYLOAD" "$TMP/libnm.so" 2>/dev/null
chmod 755 "$TMP/nm_injector"
chmod 644 "$TMP/libnm.so"
log "Binaries staged"

log "Stopping $PKG..."
am force-stop "$PKG" 2>/dev/null
sleep 2

log "Launching $PKG..."
monkey -p "$PKG" -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1
sleep 1

PID=$(pidof "$PKG" 2>/dev/null)
if [ -z "$PID" ]; then
    am start -n "$PKG/com.unity3d.player.UnityPlayerActivity" >/dev/null 2>&1
    sleep 1
fi

log "Waiting for game..."
PID=""
for i in $(seq 1 30); do
    PID=$(pidof "$PKG" 2>/dev/null)
    [ -n "$PID" ] && break
    sleep 1
done

if [ -z "$PID" ]; then
    log "ERROR: Game not found after 30s"
    exit 1
fi
log "PID: $PID"

log "Waiting for il2cpp..."
for i in $(seq 1 60); do
    if grep -q "libil2cpp.so" "/proc/$PID/maps" 2>/dev/null; then
        log "il2cpp loaded (${i}s)"
        break
    fi
    kill -0 "$PID" 2>/dev/null || { log "ERROR: Game crashed"; exit 1; }
    sleep 1
done
sleep 3

PID=$(pidof "$PKG" 2>/dev/null)
if [ -z "$PID" ]; then
    log "ERROR: Game died"
    exit 1
fi

log "Injecting PID $PID..."
"$TMP/nm_injector" -p "$PID" -s "$TMP/libnm.so" >> "$LOG" 2>&1
RESULT=$?

if [ $RESULT -eq 0 ]; then
    log "=== INJECTION SUCCESS ==="
else
    log "Exit $RESULT, retrying..."
    sleep 5
    PID=$(pidof "$PKG" 2>/dev/null)
    if [ -n "$PID" ]; then
        "$TMP/nm_injector" -p "$PID" -s "$TMP/libnm.so" >> "$LOG" 2>&1
        [ $? -eq 0 ] && log "=== SUCCESS ===" || log "=== FAILED ==="
    fi
fi

log "Logcat: logcat -s NM-MOD"
log "=== Done ==="
