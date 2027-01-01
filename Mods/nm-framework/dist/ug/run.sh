#!/system/bin/sh
# NM | Underground (UG) - Native Mod Launcher with Unbanner
# Runs ON DEVICE (no adb commands)
# 1) Spoofs device identity via resetprop BEFORE game launch
# 2) Removes ban caches (NO pm clear - that kills the game)
# 3) Kills anti-cheat, root detection, telemetry processes
# 4) Injects native mod payload

PACK_DIR="$(cd "$(dirname "$0")" && pwd)"
PKG="com.ContinuumXR.UG"
LOG="/sdcard/Download/nm_ug.log"
TMP="/data/local/tmp/NMUnderground"

log() { echo "[NM-UG] $1" >> "$LOG"; echo "[NM-UG] $1"; }

mkdir -p "$TMP"
echo "" > "$LOG"
log "=== NM | Underground v2.1 ==="
log "Pack: $PACK_DIR"
log "$(date)"

# ============================================================
# PHASE 1: DEVICE IDENTITY SPOOF (before game launch)
# ============================================================
log "--- PHASE 1: HWID SPOOF ---"

randhex() { head -c "$1" /dev/urandom | od -An -tx1 | tr -d ' \n' | head -c "$(($1 * 2))"; }

FAKE_SERIAL="QST$(randhex 5 | tr 'a-f' 'A-F')"
FAKE_ANDROID_ID=$(randhex 8)
FAKE_UUID="$(randhex 4)-$(randhex 2)-4$(randhex 1)$(randhex 1 | cut -c1)-a$(randhex 1)$(randhex 1 | cut -c1)$(randhex 1 | cut -c1)-$(randhex 6)"
FAKE_FP="meta/hollywood/hollywood:12/SQ3A.$(randhex 3 | tr 'a-f' 'A-F').$(randhex 2 | tr 'a-f' 'A-F')/$(randhex 4):user/release-keys"
FAKE_HOST="quest3-$(randhex 3)"

log "New serial:     $FAKE_SERIAL"
log "New android_id: $FAKE_ANDROID_ID"
log "New UUID:       $FAKE_UUID"

if command -v resetprop >/dev/null 2>&1; then
    resetprop ro.serialno "$FAKE_SERIAL"
    resetprop ro.boot.serialno "$FAKE_SERIAL"
    resetprop persist.sys.serialno "$FAKE_SERIAL"
    resetprop ro.boot.hardware.serial "$FAKE_SERIAL"
    resetprop ro.build.serial "$FAKE_SERIAL"
    resetprop gsm.serial "$FAKE_SERIAL"
    resetprop ro.build.fingerprint "$FAKE_FP"
    resetprop ro.bootimage.build.fingerprint "$FAKE_FP"
    resetprop net.hostname "$FAKE_HOST"
    resetprop persist.net.hostname "$FAKE_HOST"
    resetprop ro.oculus.deviceid "$FAKE_UUID"
    resetprop ro.oculus.hwid "$FAKE_UUID"
    resetprop ro.oculus.serial "$FAKE_SERIAL"
    resetprop persist.oculus.deviceid "$FAKE_UUID"
    resetprop persist.oculus.hwid "$FAKE_UUID"
    resetprop ro.debuggable 0
    resetprop ro.secure 1
    resetprop ro.build.tags "release-keys"
    resetprop ro.build.type "user"
    log "Properties spoofed via resetprop"
else
    setprop net.hostname "$FAKE_HOST" 2>/dev/null
    setprop persist.net.hostname "$FAKE_HOST" 2>/dev/null
    log "WARNING: No resetprop found, limited spoof"
fi

settings put secure android_id "$FAKE_ANDROID_ID" 2>/dev/null
log "android_id set"

cat > "$TMP/identity.txt" << IDEOF
serial=$FAKE_SERIAL
android_id=$FAKE_ANDROID_ID
device_id=$FAKE_UUID
fingerprint=$FAKE_FP
hostname=$FAKE_HOST
timestamp=$(date +%s)
IDEOF

# ============================================================
# PHASE 2: CLEAR BAN CACHES ONLY (no pm clear!)
# ============================================================
log "--- PHASE 2: CLEAR BAN CACHES ---"

am force-stop "$PKG" 2>/dev/null
sleep 1

# Remove ONLY ban/analytics/telemetry files, NOT the whole app data
rm -rf "/data/data/$PKG/shared_prefs/"*ban* 2>/dev/null
rm -rf "/data/data/$PKG/shared_prefs/"*device* 2>/dev/null
rm -rf "/data/data/$PKG/shared_prefs/"*hwid* 2>/dev/null
rm -rf "/data/data/$PKG/shared_prefs/"*identity* 2>/dev/null
rm -rf "/data/data/$PKG/shared_prefs/"*analytics* 2>/dev/null
rm -rf "/data/data/$PKG/shared_prefs/"*telemetry* 2>/dev/null
rm -rf "/data/data/$PKG/shared_prefs/"*playfab* 2>/dev/null
rm -rf "/data/data/$PKG/shared_prefs/"*photon* 2>/dev/null
rm -rf "/data/data/$PKG/shared_prefs/"*cheat* 2>/dev/null
rm -rf "/data/data/$PKG/shared_prefs/"*security* 2>/dev/null
rm -rf "/data/data/$PKG/cache/" 2>/dev/null
rm -rf "/data/data/$PKG/code_cache/" 2>/dev/null
rm -rf "/data/data/$PKG/files/Unity/"*Analytics* 2>/dev/null
rm -rf "/data/data/$PKG/files/Unity/"*Crash* 2>/dev/null
rm -rf "/data/data/$PKG/files/"*playfab* 2>/dev/null
rm -rf "/data/data/$PKG/files/"*photon* 2>/dev/null
log "Ban caches purged (app data preserved)"

# ============================================================
# PHASE 3: KILL ANTI-CHEAT AND ROOT DETECTION
# ============================================================
log "--- PHASE 3: ANTI-CHEAT KILL ---"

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

for proc in com.oculus.os.clearactivity com.oculus.companion.server \
            com.oculus.os.vrmicroplatform com.oculus.unifiedtelemetry; do
    PK=$(pidof "$proc" 2>/dev/null)
    if [ -n "$PK" ]; then
        kill -9 "$PK" 2>/dev/null
        log "Killed $proc"
    fi
done

for path in /system/app/Superuser.apk /system/xbin/su /sbin/su /system/bin/su \
            /data/adb/magisk /data/local/tmp/frida-server; do
    if [ -f "$path" ]; then
        mount -o bind /dev/null "$path" 2>/dev/null
    elif [ -d "$path" ]; then
        mount -t tmpfs tmpfs "$path" 2>/dev/null
    fi
done
log "Root artifacts hidden"

# ============================================================
# PHASE 4: STAGE AND INJECT
# ============================================================
log "--- PHASE 4: INJECT ---"
log "Staging files..."

# Find our binaries: in pack dir, or in dist/ for dev
INJECTOR=""
PAYLOAD=""
for d in "$PACK_DIR" "$PACK_DIR/../../dist/ug" "$PACK_DIR/../../out/ug"; do
    [ -f "$d/nm_injector" ] && INJECTOR="$d/nm_injector"
    [ -f "$d/libnm.so" ] && PAYLOAD="$d/libnm.so"
done

if [ -z "$INJECTOR" ] || [ -z "$PAYLOAD" ]; then
    log "ERROR: Cannot find nm_injector or libnm.so"
    log "Searched: $PACK_DIR, dist/ug, out/ug"
    exit 1
fi

cp "$INJECTOR" "$TMP/nm_injector" 2>/dev/null
cp "$PAYLOAD" "$TMP/libnm.so" 2>/dev/null
chmod 755 "$TMP/nm_injector"
chmod 644 "$TMP/libnm.so"
log "Binaries staged from $(dirname "$INJECTOR")"

# Launch game
log "Killing existing $PKG..."
am force-stop "$PKG" 2>/dev/null
sleep 2

log "Launching $PKG..."
monkey -p "$PKG" -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1
sleep 1

# Fallback launch method
PID=$(pidof "$PKG" 2>/dev/null)
if [ -z "$PID" ]; then
    log "monkey launch failed, trying am start..."
    am start -n "$PKG/com.unity3d.player.UnityPlayerActivity" >/dev/null 2>&1
    sleep 1
fi

# Wait for process
log "Waiting for game process..."
PID=""
for i in $(seq 1 30); do
    PID=$(pidof "$PKG" 2>/dev/null)
    [ -n "$PID" ] && break
    sleep 1
done

if [ -z "$PID" ]; then
    log "ERROR: Game process not found after 30s"
    log "Is the game installed? pm list packages | grep ContinuumXR"
    pm list packages 2>/dev/null | grep -i "continuumxr\|underground\|ug" >> "$LOG" 2>&1
    exit 1
fi
log "Game PID: $PID"

# Wait for il2cpp
log "Waiting for libil2cpp.so..."
IL2CPP_OK=0
for i in $(seq 1 60); do
    if grep -q "libil2cpp.so" "/proc/$PID/maps" 2>/dev/null; then
        IL2CPP_OK=1
        log "il2cpp loaded after ${i}s"
        break
    fi
    # Check if game died
    if ! kill -0 "$PID" 2>/dev/null; then
        log "ERROR: Game crashed during load"
        exit 1
    fi
    sleep 1
done

if [ "$IL2CPP_OK" -ne 1 ]; then
    log "WARNING: il2cpp not detected after 60s, injecting anyway"
fi
sleep 3

# Re-check PID
PID=$(pidof "$PKG" 2>/dev/null)
if [ -z "$PID" ]; then
    log "ERROR: Game died before injection"
    exit 1
fi

# Inject
log "Injecting libnm.so into PID $PID..."
"$TMP/nm_injector" -p "$PID" -s "$TMP/libnm.so" >> "$LOG" 2>&1
RESULT=$?

if [ $RESULT -eq 0 ]; then
    log "=== INJECTION SUCCESS ==="
else
    log "Injection exit code $RESULT, retrying in 5s..."
    sleep 5
    PID=$(pidof "$PKG" 2>/dev/null)
    if [ -n "$PID" ]; then
        "$TMP/nm_injector" -p "$PID" -s "$TMP/libnm.so" >> "$LOG" 2>&1
        RESULT=$?
        if [ $RESULT -eq 0 ]; then
            log "=== INJECTION SUCCESS (retry) ==="
        else
            log "=== INJECTION FAILED (code $RESULT) ==="
        fi
    else
        log "=== Game died, cannot retry ==="
    fi
fi

log "Diag: $LOG"
log "Logcat: logcat -s NM-MOD"
log "=== Done ==="
