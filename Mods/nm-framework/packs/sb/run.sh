#!/system/bin/sh
# NM | Scary Baboon (SB) - Native Mod Launcher
# Runs ON DEVICE (no adb commands)
# Mods + Staff, NO unbanner
# Anti-cheat kill + root hide + inject

PACK_DIR="$(cd "$(dirname "$0")" && pwd)"
PKG="com.BabTeam.Baboon"
LOG="/sdcard/Download/nm_sb_diag.log"
TMP="/data/local/tmp/NMScaryBaboon"

log() { echo "[NM-SB] $1" >> "$LOG"; echo "[NM-SB] $1"; }

mkdir -p "$TMP"
echo "" > "$LOG"
log "=== NM | Scary Baboon v1.0 ==="
log "Pack: $PACK_DIR"
log "$(date)"

# ============================================================
# PHASE 1: ANTI-CHEAT KILL + ROOT HIDE
# ============================================================
log "--- PHASE 1: ANTI-CHEAT KILL ---"

setenforce 0 2>/dev/null
log "SELinux permissive"

if command -v magisk >/dev/null 2>&1; then
    magisk --denylist add "$PKG" 2>/dev/null
    magisk --denylist add "$PKG/$PKG.UnityPlayerActivity" 2>/dev/null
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
rm -rf "/data/data/$PKG/cache/" 2>/dev/null
log "Cheat caches cleared"

# ============================================================
# PHASE 3: STAGE + LAUNCH + INJECT
# ============================================================
log "--- PHASE 3: INJECT ---"

# Find our binaries
INJECTOR=""
PAYLOAD=""
for d in "$PACK_DIR" "$PACK_DIR/../../dist/sb" "$PACK_DIR/../../out/sb"; do
    [ -f "$d/nm_injector" ] && INJECTOR="$d/nm_injector"
    [ -f "$d/libnm.so" ] && PAYLOAD="$d/libnm.so"
done

if [ -z "$INJECTOR" ] || [ -z "$PAYLOAD" ]; then
    log "ERROR: Cannot find nm_injector or libnm.so"
    log "Searched: $PACK_DIR, dist/sb, out/sb"
    exit 1
fi

cp "$INJECTOR" "$TMP/nm_injector" 2>/dev/null
cp "$PAYLOAD" "$TMP/libnm.so" 2>/dev/null
chmod 755 "$TMP/nm_injector"
chmod 644 "$TMP/libnm.so"
log "Binaries staged from $(dirname "$INJECTOR")"

# Launch game
log "Stopping $PKG..."
am force-stop "$PKG" 2>/dev/null
sleep 2

log "Launching $PKG..."
monkey -p "$PKG" -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1
sleep 1

PID=$(pidof "$PKG" 2>/dev/null)
if [ -z "$PID" ]; then
    log "monkey failed, trying am start..."
    am start -n "$PKG/com.unity3d.player.UnityPlayerActivity" >/dev/null 2>&1
    sleep 1
fi

log "Waiting for game process..."
PID=""
for i in $(seq 1 30); do
    PID=$(pidof "$PKG" 2>/dev/null)
    [ -n "$PID" ] && break
    sleep 1
done

if [ -z "$PID" ]; then
    log "ERROR: Game not found after 30s"
    pm list packages 2>/dev/null | grep -i "bab\|baboon" >> "$LOG" 2>&1
    exit 1
fi
log "Game PID: $PID"

log "Waiting for il2cpp..."
IL2CPP_OK=0
for i in $(seq 1 60); do
    if grep -q "libil2cpp.so" "/proc/$PID/maps" 2>/dev/null; then
        IL2CPP_OK=1
        log "il2cpp loaded after ${i}s"
        break
    fi
    if ! kill -0 "$PID" 2>/dev/null; then
        log "ERROR: Game crashed during load"
        exit 1
    fi
    sleep 1
done

if [ "$IL2CPP_OK" -ne 1 ]; then
    log "WARNING: il2cpp not seen after 60s, trying anyway"
fi
sleep 3

PID=$(pidof "$PKG" 2>/dev/null)
if [ -z "$PID" ]; then
    log "ERROR: Game died before injection"
    exit 1
fi

log "Injecting into PID $PID..."
"$TMP/nm_injector" -p "$PID" -s "$TMP/libnm.so" >> "$LOG" 2>&1
RESULT=$?

if [ $RESULT -eq 0 ]; then
    log "=== INJECTION SUCCESS ==="
else
    log "Exit code $RESULT, retrying..."
    sleep 5
    PID=$(pidof "$PKG" 2>/dev/null)
    if [ -n "$PID" ]; then
        "$TMP/nm_injector" -p "$PID" -s "$TMP/libnm.so" >> "$LOG" 2>&1
        [ $? -eq 0 ] && log "=== SUCCESS (retry) ===" || log "=== FAILED ==="
    else
        log "=== Game died ==="
    fi
fi

log "Diag: $LOG"
log "Logcat: logcat -s NM-MOD"
log "=== Done ==="
