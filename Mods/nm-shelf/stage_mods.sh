#!/bin/bash
# NM Mod Shelf - Stage mod packs to Quest via adb
# Usage: bash stage_mods.sh [game_id|all]
# Run from the nm-shelf directory

set -e
TAG="[NM-STAGE]"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PACKS="$SCRIPT_DIR/packs"
FRIDA_INJECT="/data/local/tmp/frida-inject"

# App's internal staging dir (com.nullmeridian.modshelf)
STAGE_BASE="/data/data/com.nullmeridian.modshelf/files/.stage"

log() { echo "$TAG $1"; }
err() { echo "$TAG ERROR: $1" >&2; }

# Check adb
if ! adb devices 2>/dev/null | grep -q "device$"; then
    err "No adb device connected"
    exit 1
fi

# Check frida-inject on device
if ! adb shell "[ -x $FRIDA_INJECT ]" 2>/dev/null; then
    log "frida-inject not found on Quest. Checking local..."
    if [ -f "$SCRIPT_DIR/../od-v3/frida-inject" ]; then
        log "Pushing frida-inject to Quest..."
        adb push "$SCRIPT_DIR/../od-v3/frida-inject" /data/local/tmp/
        adb shell chmod +x /data/local/tmp/frida-inject
    else
        err "frida-inject not found locally either"
        err "Download from https://github.com/frida/frida/releases (frida-inject-android-arm64)"
        exit 1
    fi
fi

stage_game() {
    local GAME_ID="$1"
    local GAME_PKG="$2"
    local GAME_NAME="$3"
    local VERSION="$4"
    local PACK_DIR="$PACKS/$GAME_ID"

    if [ ! -d "$PACK_DIR" ]; then
        log "SKIP: No pack for $GAME_NAME ($GAME_ID)"
        return 0
    fi

    log "Staging $GAME_NAME v$VERSION..."
    local DEST="$STAGE_BASE/$GAME_ID/$VERSION"

    # Create stage dir and push files
    adb shell "su -c 'mkdir -p $DEST'" 2>/dev/null || adb shell "mkdir -p $DEST" 2>/dev/null || true

    # Push all pack files
    for f in "$PACK_DIR"/*; do
        if [ -f "$f" ]; then
            local fname=$(basename "$f")
            adb push "$f" /data/local/tmp/nm_stage_tmp 2>/dev/null
            adb shell "su -c 'cp /data/local/tmp/nm_stage_tmp $DEST/$fname && chmod 755 $DEST/$fname'" 2>/dev/null
            adb shell "rm -f /data/local/tmp/nm_stage_tmp" 2>/dev/null
        fi
    done

    # Also push the universal root hide
    if [ -f "$SCRIPT_DIR/universal_root_hide.js" ]; then
        adb push "$SCRIPT_DIR/universal_root_hide.js" /data/local/tmp/nm_stage_tmp 2>/dev/null
        adb shell "su -c 'cp /data/local/tmp/nm_stage_tmp $DEST/root_hide.js && chmod 644 $DEST/root_hide.js'" 2>/dev/null
        adb shell "rm -f /data/local/tmp/nm_stage_tmp" 2>/dev/null
    fi

    # Create .ks-ready marker
    adb shell "su -c 'touch $DEST/.ks-ready'" 2>/dev/null

    # Fix ownership to the app
    adb shell "su -c 'chown -R \$(stat -c %u:%g /data/data/com.nullmeridian.modshelf/files/ 2>/dev/null || echo 0:0) $STAGE_BASE'" 2>/dev/null || true

    log "OK: $GAME_NAME staged at $DEST"
}

# Game definitions: id package name version
GAMES=(
    "orion-drift|com.AnotherAxiom.A2|Orion Drift|1.0.85682"
    "ape-estates|UR.ApeEstates|Ape Estates|0.1.48"
    "gilla|com.playgilla.gilla|Gilla|1.0.20"
    "monkrot|com.shiftworksvr.monkrot|MonkRot|1.4.19"
    "vail-vr|com.aexlab.vail|Vail VR|1.0.0"
    "gorilla-tag|com.anotheraxiom.gorillatag|Gorilla Tag|1.0.15"
    "scary-baboon|com.BabTeam.Baboon|Scary Baboon|1.0.20"
    "animal-company|woosterGames.animalCompany|Animal Company|1.0.25"
    "animal-rivals|com.dogelabs.deadeye|Animal Rivals|1.0.9"
    "argos|com.villanstudios.ARGOS|ARGOS|1.2.4"
    "big-scary|com.Axelmatic.Bigscary|Big Scary|1.0.6"
    "grum|com.Flixzy.Grum|GRUM|1.0.6"
    "ug|com.ContinuumXR.UG|UG|1.2.21"
    "eclipsed-terror|com.deez.eclipsedterrorv1|Eclipsed Terror|1.0.11"
)

TARGET="${1:-all}"

log "=== NM Mod Shelf Staging ==="

if [ "$TARGET" = "all" ]; then
    for entry in "${GAMES[@]}"; do
        IFS="|" read -r gid pkg name ver <<< "$entry"
        stage_game "$gid" "$pkg" "$name" "$ver"
    done
else
    FOUND=0
    for entry in "${GAMES[@]}"; do
        IFS="|" read -r gid pkg name ver <<< "$entry"
        if [ "$gid" = "$TARGET" ]; then
            stage_game "$gid" "$pkg" "$name" "$ver"
            FOUND=1
            break
        fi
    done
    if [ "$FOUND" -eq 0 ]; then
        err "Unknown game: $TARGET"
        log "Available: $(for e in "${GAMES[@]}"; do echo "$e" | cut -d'|' -f1; done | tr '\n' ' ')"
        exit 1
    fi
fi

log "=== Staging complete ==="
log "Open NM Shelf app on Quest to see your games"
