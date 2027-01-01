#!/system/bin/sh
# NM | Gilla - Frida Mod Launcher v3.0
# Runs ON DEVICE as root (adb shell su)
# Uses Frida injection (like Anomaly/Marshmallow/Zako loaders)
# Package: com.playgilla.gilla

PACK_DIR="$(cd "$(dirname "$0")" && pwd)"
PKG="com.playgilla.gilla"
LOG="/sdcard/Download/nm_gilla_diag.log"

log() { echo "[NM-GILLA] $1" >> "$LOG"; echo "[NM-GILLA] $1"; }

echo "" > "$LOG"
log "=== NM | Gilla v3.0 (Frida) ==="
log "Pack: $PACK_DIR"
log "$(date)"

# ============================================================
# PHASE 1: PRE-LAUNCH ROOT HIDE
# ============================================================
log "--- PHASE 1: ROOT HIDE ---"

setenforce 0 2>/dev/null
log "SELinux permissive"

# Magisk DenyList
if command -v magisk >/dev/null 2>&1; then
    magisk --denylist add "$PKG" 2>/dev/null
    magisk --hide add "$PKG" 2>/dev/null
    log "Magisk DenyList + Hide"
fi

# KernelSU unmount
if [ -d "/data/adb/ksu" ]; then
    ksud umount "$PKG" 2>/dev/null
    log "KernelSU unmount"
fi

# Kill telemetry
for proc in com.oculus.companion.server com.oculus.unifiedtelemetry com.oculus.security; do
    PK=$(pidof "$proc" 2>/dev/null)
    [ -n "$PK" ] && kill -9 "$PK" 2>/dev/null && log "Killed $proc"
done

# Hide root artifacts from /proc
for path in /system/bin/su /system/xbin/su /sbin/su \
            /system/bin/magisk /data/local/tmp/frida-server; do
    [ -f "$path" ] && mount -o bind /dev/null "$path" 2>/dev/null
done

# Block Frida default ports
for port in 27042 27043; do
    iptables -A OUTPUT -p tcp --dport "$port" -j DROP 2>/dev/null
done

# resetprop
if command -v resetprop >/dev/null 2>&1; then
    resetprop ro.debuggable 0 2>/dev/null
    resetprop ro.secure 1 2>/dev/null
    resetprop ro.build.tags release-keys 2>/dev/null
    resetprop ro.build.type user 2>/dev/null
    log "Properties spoofed"
fi
log "Root hide done"

# ============================================================
# PHASE 2: CLEAR DETECTION CACHES
# ============================================================
log "--- PHASE 2: CLEAR CACHES ---"

rm -rf "/data/data/$PKG/shared_prefs/"*anti* 2>/dev/null
rm -rf "/data/data/$PKG/shared_prefs/"*cheat* 2>/dev/null
rm -rf "/data/data/$PKG/shared_prefs/"*security* 2>/dev/null
rm -rf "/data/data/$PKG/shared_prefs/"*integrity* 2>/dev/null
rm -rf "/data/data/$PKG/shared_prefs/"*root* 2>/dev/null
rm -rf "/data/data/$PKG/shared_prefs/"*frida* 2>/dev/null
rm -rf "/data/data/$PKG/shared_prefs/"*hook* 2>/dev/null
rm -rf "/data/data/$PKG/shared_prefs/"*tamper* 2>/dev/null
rm -rf "/data/data/$PKG/shared_prefs/"*ban* 2>/dev/null
rm -rf "/data/data/$PKG/cache/" 2>/dev/null
log "Detection caches cleared"

# ============================================================
# PHASE 3: FRIDA INJECTION
# ============================================================
log "--- PHASE 3: FRIDA INJECT ---"

# Find frida-inject binary
FRIDA_DIR="$PACK_DIR/frida"
INJECT="$FRIDA_DIR/frida-inject"

if [ ! -f "$INJECT" ]; then
    # Check alternate locations
    for d in "$PACK_DIR" "/data/adb/gilla" "/data/local/tmp/nm_frida"; do
        [ -f "$d/frida-inject" ] && INJECT="$d/frida-inject" && break
    done
fi

if [ ! -f "$INJECT" ]; then
    log "ERROR: frida-inject not found"
    log "Expected at: $FRIDA_DIR/frida-inject"
    exit 1
fi

# Rename frida-inject to hide process name from detection
HIDDEN_INJECT="$FRIDA_DIR/app_process64"
cp "$INJECT" "$HIDDEN_INJECT" 2>/dev/null
chmod 755 "$HIDDEN_INJECT"
INJECT="$HIDDEN_INJECT"
log "frida-inject: $INJECT (renamed to hide process name)"

# Apply SELinux policy
[ -f "$FRIDA_DIR/frida-selinux.rule" ] && {
    for k in /data/adb/ksud /data/adb/ksu/bin/ksud /data/adb/ap/bin/ksud /data/adb/sukisu/bin/ksud; do
        [ -x "$k" ] && "$k" sepolicy apply "$FRIDA_DIR/frida-selinux.rule" >> "$LOG" 2>&1 && break
    done
    command -v magiskpolicy >/dev/null 2>&1 && \
        magiskpolicy --live --apply "$FRIDA_DIR/frida-selinux.rule" >> "$LOG" 2>&1
    log "SELinux policy applied"
}

# Build the combined Frida script bundle
BUNDLE="$FRIDA_DIR/run.js"
: > "$BUNDLE"

# Debug: show what files are in frida dir
log "Files in $FRIDA_DIR:"
ls -la "$FRIDA_DIR/" >> "$LOG" 2>&1

# 1. Root hide (Java layer + native Frida hide)
if [ -f "$FRIDA_DIR/root_hide.js" ]; then
    cat "$FRIDA_DIR/root_hide.js" >> "$BUNDLE"
    echo "" >> "$BUNDLE"
    log "Added: root_hide.js ($(wc -c < "$FRIDA_DIR/root_hide.js") bytes)"
else
    log "WARNING: root_hide.js NOT FOUND at $FRIDA_DIR/root_hide.js"
fi

# 2. Anti-cheat kill (IL2CPP layer)
if [ -f "$FRIDA_DIR/anti_cheat_kill.js" ]; then
    echo ";(function(){" >> "$BUNDLE"
    cat "$FRIDA_DIR/anti_cheat_kill.js" >> "$BUNDLE"
    echo "})();" >> "$BUNDLE"
    log "Added: anti_cheat_kill.js ($(wc -c < "$FRIDA_DIR/anti_cheat_kill.js") bytes)"
else
    log "WARNING: anti_cheat_kill.js NOT FOUND at $FRIDA_DIR/anti_cheat_kill.js"
fi

# 3. Extra scripts
if [ -d "$FRIDA_DIR/scripts" ]; then
    for f in "$FRIDA_DIR/scripts"/*.js; do
        [ -f "$f" ] || continue
        echo ";(function(){" >> "$BUNDLE"
        cat "$f" >> "$BUNDLE"
        echo "})();" >> "$BUNDLE"
        log "Added: $(basename "$f")"
    done
fi

chmod 644 "$BUNDLE"
BSIZE=$(wc -c < "$BUNDLE")
log "Bundle: $BSIZE bytes"

if [ "$BSIZE" -lt 100 ]; then
    log "ERROR: Bundle is too small! JS files missing from $FRIDA_DIR"
    log "Try: adb push root_hide.js $FRIDA_DIR/"
    log "     adb push anti_cheat_kill.js $FRIDA_DIR/"
    exit 1
fi

# Stop existing game
am force-stop "$PKG" 2>/dev/null
sleep 1

# Kill old injectors
for p in $(pgrep -f "frida-inject" 2>/dev/null); do
    kill "$p" 2>/dev/null
done

# ---- SPAWN MODE (preferred) ----
log "Attempting spawn injection (v8)..."
setsid "$INJECT" -f "$PKG" -s "$BUNDLE" -R v8 </dev/null >> "$LOG" 2>&1 &
INJ_PID=$!
log "frida-inject spawned pid=$INJ_PID"

# Wait for game
TRIES=0
GAME_PID=""
while [ $TRIES -lt 60 ]; do
    if ! kill -0 "$INJ_PID" 2>/dev/null; then
        log "Injector exited early"
        break
    fi
    GAME_PID=$(pidof "$PKG" 2>/dev/null | tr ' ' '\n' | head -n 1)
    [ -n "$GAME_PID" ] && break
    sleep 1
    TRIES=$((TRIES + 1))
done

if [ -n "$GAME_PID" ]; then
    log "Game PID: $GAME_PID"
    # Wait for hooks
    sleep 5
    if grep -q '\[nm-' "$LOG" 2>/dev/null; then
        log "=== INJECTION SUCCESS (spawn v8) ==="
        log "NM hooks active in Gilla!"
        exit 0
    fi
fi

# ---- SPAWN FAILED, TRY QJS ----
log "v8 spawn failed, trying QJS..."
kill "$INJ_PID" 2>/dev/null
am force-stop "$PKG" 2>/dev/null
sleep 1

setsid "$INJECT" -f "$PKG" -s "$BUNDLE" -R qjs </dev/null >> "$LOG" 2>&1 &
INJ_PID=$!
log "frida-inject spawned (qjs) pid=$INJ_PID"

TRIES=0
GAME_PID=""
while [ $TRIES -lt 60 ]; do
    GAME_PID=$(pidof "$PKG" 2>/dev/null | tr ' ' '\n' | head -n 1)
    [ -n "$GAME_PID" ] && break
    kill -0 "$INJ_PID" 2>/dev/null || break
    sleep 1
    TRIES=$((TRIES + 1))
done

if [ -n "$GAME_PID" ]; then
    sleep 5
    if grep -q '\[nm-' "$LOG" 2>/dev/null; then
        log "=== INJECTION SUCCESS (spawn qjs) ==="
        exit 0
    fi
fi

# ---- ATTACH MODE (last resort) ----
log "Spawn failed, trying attach..."
kill "$INJ_PID" 2>/dev/null
am force-stop "$PKG" 2>/dev/null
sleep 1
am start -n "$PKG/com.gilla.guard.GillaGameActivity" 2>/dev/null
sleep 3

GAME_PID=$(pidof "$PKG" 2>/dev/null | tr ' ' '\n' | head -n 1)
if [ -n "$GAME_PID" ]; then
    # Wait for il2cpp
    TRIES=0
    while [ $TRIES -lt 40 ]; do
        grep -q 'libil2cpp.so' "/proc/$GAME_PID/maps" 2>/dev/null && break
        sleep 0.5
        TRIES=$((TRIES + 1))
    done

    setsid "$INJECT" -p "$GAME_PID" -s "$BUNDLE" -R v8 </dev/null >> "$LOG" 2>&1 &
    INJ_PID=$!
    log "Attach inject pid=$INJ_PID game=$GAME_PID"
    sleep 8
    if grep -q '\[nm-' "$LOG" 2>/dev/null; then
        log "=== INJECTION SUCCESS (attach) ==="
        exit 0
    fi
fi

log "=== ALL METHODS FAILED ==="
log "Check: frida-inject=$INJECT bundle=$BUNDLE"
log "SELinux=$(getenforce 2>/dev/null)"
log "Diag: $LOG"
exit 1
