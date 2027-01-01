#!/system/bin/sh
# NM | Underground (UG) - Native Mod Launcher
# Injects libnm.so into com.ContinuumXR.UG using nm_injector (ptrace)

PACK_DIR="$(cd "$(dirname "$0")" && pwd)"
PKG="com.ContinuumXR.UG"
LOG="/sdcard/Download/nm_ug.log"
TMP="/data/local/tmp"

log() { echo "[NM-UG] $1" >> "$LOG"; echo "[NM-UG] $1"; }

echo "" > "$LOG"
log "=== NM | Underground v1.0 ==="
log "Pack: $PACK_DIR"
log "$(date)"

# Stage files to /data/local/tmp
log "Staging files..."
cp "$PACK_DIR/nm_injector" "$TMP/nm_injector"
cp "$PACK_DIR/libnm.so" "$TMP/libnm.so"
chmod 755 "$TMP/nm_injector"
chmod 644 "$TMP/libnm.so"

# Root/Frida bypass (if available)
if [ -f "$PACK_DIR/frida_injector" ] && [ -f "$PACK_DIR/rootbypass.js" ]; then
    log "Injecting root bypass..."
    cp "$PACK_DIR/frida_injector" "$TMP/frida_injector"
    cp "$PACK_DIR/rootbypass.js" "$TMP/rootbypass.js"
    chmod 755 "$TMP/frida_injector"

    # Inject into Meta App Safety (root/Frida detection)
    SAFETY_PID=$(pidof com.oculus.os.clearactivity 2>/dev/null)
    if [ -n "$SAFETY_PID" ]; then
        "$TMP/frida_injector" -p "$SAFETY_PID" -s "$TMP/rootbypass.js" -R qjs -e &
        sleep 2
        log "Root bypass injected into Safety (PID $SAFETY_PID)"
    else
        log "Safety process not found, skipping root bypass"
    fi
fi

# Kill existing game instance
log "Killing existing $PKG..."
am force-stop "$PKG" 2>/dev/null
sleep 1

# Launch game
log "Launching $PKG..."
monkey -p "$PKG" -c android.intent.category.LAUNCHER 1 2>/dev/null
sleep 1

# Wait for game process
log "Waiting for game process..."
for i in $(seq 1 30); do
    PID=$(pidof "$PKG" 2>/dev/null)
    if [ -n "$PID" ]; then
        log "Game PID: $PID"
        break
    fi
    sleep 1
done

if [ -z "$PID" ]; then
    log "ERROR: Game process not found after 30s"
    exit 1
fi

# Wait for IL2CPP to load
log "Waiting for libil2cpp.so..."
for i in $(seq 1 60); do
    if grep -q "libil2cpp.so" "/proc/$PID/maps" 2>/dev/null; then
        log "libil2cpp.so loaded"
        break
    fi
    sleep 1
done

# Extra wait for IL2CPP init
sleep 3

# Verify game is still running
PID=$(pidof "$PKG" 2>/dev/null)
if [ -z "$PID" ]; then
    log "ERROR: Game died before injection"
    exit 1
fi

# Inject native payload
log "Injecting libnm.so into PID $PID..."
"$TMP/nm_injector" -p "$PID" -s "$TMP/libnm.so" >> "$LOG" 2>&1
RESULT=$?

if [ $RESULT -eq 0 ]; then
    log "=== INJECTION SUCCESS ==="
else
    log "Injection failed (code $RESULT), retrying in 10s..."
    sleep 10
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
        log "Game died during retry wait"
    fi
fi

log "Done"
