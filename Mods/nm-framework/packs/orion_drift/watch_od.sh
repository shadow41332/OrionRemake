#!/system/bin/sh
# watch_od.sh - Orion Drift mod loader/watcher
# Runs on Quest, monitors com.AnotherAxiom.A2 and injects Frida scripts
# Deploy: adb push watch_od.sh /data/local/tmp/od_mod/
# Run:    adb shell su -c 'sh /data/local/tmp/od_mod/watch_od.sh'

TAG="[od-watch]"
WORK="/data/local/tmp/od_mod"
PKG="com.AnotherAxiom.A2"
FRIDA="$WORK/frida-inject"
SCRIPT="$WORK/od_mod.js"
DISCOVER="$WORK/od_discover.js"
LOG="$WORK/watch.log"
NATIVE_LIB="$WORK/libvmxmenu.so"

echo "$TAG === Orion Drift Mod Watcher ===" | tee "$LOG"
echo "$TAG started $(date)" | tee -a "$LOG"

# Verify required files
for f in "$FRIDA" "$SCRIPT"; do
    if [ ! -f "$f" ]; then
        echo "$TAG FATAL: missing $f" | tee -a "$LOG"
        exit 1
    fi
done

# Make frida-inject executable
chmod 755 "$FRIDA" 2>/dev/null

# Check native menu library
if [ ! -f "$NATIVE_LIB" ]; then
    echo "$TAG WARNING: $NATIVE_LIB not found (menu overlay will not render)" | tee -a "$LOG"
    echo "$TAG Push it with: adb push libvmxmenu.so $WORK/" | tee -a "$LOG"
fi

# Kill existing watchers
for p in $(pgrep -f "watch_od.sh" 2>/dev/null); do
    [ "$p" != "$$" ] && kill "$p" 2>/dev/null
done

# Kill existing frida-inject for OD
pkill -f "frida-inject.*$PKG" 2>/dev/null
sleep 1

echo "$TAG watching for $PKG..." | tee -a "$LOG"

INJECTED_PID=0
MODE="mod"  # "discover" or "mod"

# Parse arguments
if [ "$1" = "discover" ]; then
    MODE="discover"
    SCRIPT="$DISCOVER"
    echo "$TAG running in DISCOVERY mode" | tee -a "$LOG"
fi

while true; do
    # Find OD process
    PID=$(pidof "$PKG" 2>/dev/null)

    if [ -z "$PID" ]; then
        if [ "$INJECTED_PID" != "0" ]; then
            echo "$TAG $PKG stopped (was PID $INJECTED_PID)" | tee -a "$LOG"
            INJECTED_PID=0
        fi
        sleep 2
        continue
    fi

    # Already injected into this PID?
    if [ "$PID" = "$INJECTED_PID" ]; then
        sleep 3
        continue
    fi

    echo "$TAG $PKG running PID=$PID" | tee -a "$LOG"

    # Wait for the app to initialize
    echo "$TAG waiting 5s for app init..." | tee -a "$LOG"
    sleep 5

    # Re-check PID (app might have restarted)
    NEW_PID=$(pidof "$PKG" 2>/dev/null)
    if [ "$NEW_PID" != "$PID" ]; then
        echo "$TAG PID changed ($PID -> $NEW_PID), restarting wait" | tee -a "$LOG"
        continue
    fi

    echo "$TAG injecting $MODE script into PID $PID..." | tee -a "$LOG"

    # Inject
    "$FRIDA" -p "$PID" -s "$SCRIPT" --no-pause >> "$LOG" 2>&1 &
    FRIDA_PID=$!

    echo "$TAG frida-inject PID=$FRIDA_PID" | tee -a "$LOG"
    INJECTED_PID="$PID"

    # Monitor the injection
    sleep 3
    if kill -0 "$FRIDA_PID" 2>/dev/null; then
        echo "$TAG injection active" | tee -a "$LOG"
    else
        echo "$TAG frida-inject exited early" | tee -a "$LOG"
        INJECTED_PID=0
    fi

    sleep 5
done
