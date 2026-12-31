#!/bin/bash
# NM Mod Shelf - Reel (com.mostsanestudios.reel)
# Anti-cheat: MINIMAL (entitlement + attestation, no native AC)
# Engine: Unity IL2CPP, Photon Fusion
set -e
TAG="[NM-REEL]"
PKG="com.mostsanestudios.reel"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

log() { echo "$TAG $1"; }

log "=== Reel Mod Launcher ==="

# Check root
if ! su -c "id" >/dev/null 2>&1; then
    log "ERROR: Root access required"
    exit 1
fi

# Kill existing
log "Stopping $PKG..."
su -c "am force-stop $PKG" 2>/dev/null || true
sleep 1

# Launch game
log "Launching $PKG..."
su -c "am start -n $PKG/com.unity3d.player.UnityPlayerActivity" 2>/dev/null
sleep 3

# Wait for process
PID=""
for i in $(seq 1 15); do
    PID=$(su -c "pidof $PKG" 2>/dev/null || true)
    if [ -n "$PID" ]; then break; fi
    sleep 1
done

if [ -z "$PID" ]; then
    log "ERROR: Game process not found"
    exit 1
fi
log "Game PID: $PID"

# Wait for libil2cpp.so to load
log "Waiting for IL2CPP..."
for i in $(seq 1 20); do
    if su -c "cat /proc/$PID/maps" 2>/dev/null | grep -q "libil2cpp.so"; then
        break
    fi
    sleep 1
done

# Inject with Frida
log "Injecting mods..."
FRIDA_SCRIPT="$SCRIPT_DIR/game_mods.js"

if [ -f "$FRIDA_SCRIPT" ]; then
    frida -U -p "$PID" -l "$FRIDA_SCRIPT" --no-pause 2>&1 &
    FRIDA_PID=$!
    log "Frida injected (PID: $FRIDA_PID)"
    log "Press Ctrl+C to detach"
    wait $FRIDA_PID 2>/dev/null || true
else
    log "ERROR: Mod script not found: $FRIDA_SCRIPT"
    exit 1
fi

log "=== Done ==="
