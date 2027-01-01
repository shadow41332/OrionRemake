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
ROOT_HIDE="$WORK/od_root_hide.js"
LOG="$WORK/watch.log"

echo "$TAG === Orion Drift Mod Watcher ===" | tee "$LOG"
echo "$TAG started $(date)" | tee -a "$LOG"

# Verify required files
for f in "$FRIDA"; do
    if [ ! -f "$f" ]; then
        echo "$TAG FATAL: missing $f" | tee -a "$LOG"
        exit 1
    fi
done

chmod 755 "$FRIDA" 2>/dev/null

# Kill existing watchers
for p in $(pgrep -f "watch_od.sh" 2>/dev/null); do
    [ "$p" != "$$" ] && kill "$p" 2>/dev/null
done

pkill -f "frida-inject.*$PKG" 2>/dev/null
sleep 1

MODE="mod"
if [ "$1" = "discover" ]; then
    MODE="discover"
    SCRIPT="$DISCOVER"
    echo "$TAG running in DISCOVERY mode" | tee -a "$LOG"
fi

# Check for root hide script
HAS_ROOT_HIDE=0
if [ -f "$ROOT_HIDE" ]; then
    HAS_ROOT_HIDE=1
    echo "$TAG root hide script found" | tee -a "$LOG"
else
    echo "$TAG WARNING: no root hide script at $ROOT_HIDE" | tee -a "$LOG"
fi

echo "$TAG watching for $PKG..." | tee -a "$LOG"

INJECTED_PID=0

while true; do
    PID=$(pidof "$PKG" 2>/dev/null)

    if [ -z "$PID" ]; then
        if [ "$INJECTED_PID" != "0" ]; then
            echo "$TAG $PKG stopped (was PID $INJECTED_PID)" | tee -a "$LOG"
            INJECTED_PID=0
        fi
        sleep 2
        continue
    fi

    if [ "$PID" = "$INJECTED_PID" ]; then
        sleep 3
        continue
    fi

    echo "$TAG $PKG running PID=$PID" | tee -a "$LOG"

    # Inject root hide IMMEDIATELY (before game init completes)
    if [ "$HAS_ROOT_HIDE" = "1" ]; then
        echo "$TAG injecting root hide into PID $PID..." | tee -a "$LOG"
        "$FRIDA" -p "$PID" -s "$ROOT_HIDE" >> "$LOG" 2>&1 &
        RH_PID=$!
        sleep 2
        if kill -0 "$RH_PID" 2>/dev/null; then
            echo "$TAG root hide active (PID $RH_PID)" | tee -a "$LOG"
        else
            echo "$TAG root hide injection done" | tee -a "$LOG"
        fi
    fi

    # Wait for app to initialize before injecting mod/discover
    echo "$TAG waiting 5s for app init..." | tee -a "$LOG"
    sleep 5

    NEW_PID=$(pidof "$PKG" 2>/dev/null)
    if [ "$NEW_PID" != "$PID" ]; then
        echo "$TAG PID changed ($PID -> $NEW_PID), restarting" | tee -a "$LOG"
        continue
    fi

    echo "$TAG injecting $MODE script into PID $PID..." | tee -a "$LOG"

    "$FRIDA" -p "$PID" -s "$SCRIPT" >> "$LOG" 2>&1 &
    FRIDA_PID=$!

    echo "$TAG frida-inject PID=$FRIDA_PID" | tee -a "$LOG"
    INJECTED_PID="$PID"

    sleep 3
    if kill -0 "$FRIDA_PID" 2>/dev/null; then
        echo "$TAG injection active" | tee -a "$LOG"
    else
        echo "$TAG frida-inject exited early, check log" | tee -a "$LOG"
        INJECTED_PID=0
    fi

    sleep 5
done
