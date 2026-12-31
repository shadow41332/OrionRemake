#!/bin/bash
# NM Mod Shelf - Full installer
# Installs the NM Shelf APK and stages mod packs on Quest
# Usage: bash install_nm_shelf.sh
set -e
TAG="[NM-INSTALL]"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
APK="$SCRIPT_DIR/nm-shelf-1.0.0.apk"
TMP="/data/local/tmp"
NM_PKG="com.nullmeridian.modshelf"

log() { echo "$TAG $1"; }
err() { echo "$TAG ERROR: $1" >&2; }

log "=== NM Mod Shelf Installer ==="

# Check adb
if ! adb devices 2>/dev/null | grep -q "device$"; then
    err "No adb device connected"
    exit 1
fi

# Check APK exists
if [ ! -f "$APK" ]; then
    err "APK not found: $APK"
    exit 1
fi

# Install APK
log "Installing NM Shelf APK..."
adb install -r "$APK" 2>&1
if [ $? -ne 0 ]; then
    err "APK install failed"
    exit 1
fi
log "APK installed: $NM_PKG"

# Check frida-inject on device
if ! adb shell "[ -x $TMP/frida-inject ]" 2>/dev/null; then
    if [ -f "$SCRIPT_DIR/../od-v3/frida-inject" ]; then
        log "Pushing frida-inject..."
        adb push "$SCRIPT_DIR/../od-v3/frida-inject" "$TMP/"
        adb shell chmod +x "$TMP/frida-inject"
    else
        log "WARNING: frida-inject not on device"
        log "Push manually: adb push frida-inject /data/local/tmp/ && adb shell chmod +x /data/local/tmp/frida-inject"
    fi
fi

# Push universal root hide to /data/local/tmp
if [ -f "$SCRIPT_DIR/universal_root_hide.js" ]; then
    adb push "$SCRIPT_DIR/universal_root_hide.js" "$TMP/nm_root_hide.js"
    log "Root hide pushed"
fi

# Stage all game packs
log "Staging mod packs..."
STAGE_BASE="/data/data/$NM_PKG/files/.stage"

stage_pack() {
    local GAME_ID="$1"
    local VERSION="$2"
    local PACK_DIR="$SCRIPT_DIR/packs/$GAME_ID"

    if [ ! -d "$PACK_DIR" ] || [ ! -f "$PACK_DIR/run.sh" ]; then
        return 0
    fi

    local DEST="$STAGE_BASE/$GAME_ID/$VERSION"
    log "  $GAME_ID v$VERSION"

    # Create dest via su
    adb shell "su -c 'mkdir -p $DEST'" 2>/dev/null || adb shell "mkdir -p $DEST" 2>/dev/null || true

    # Push pack files via tmp
    for f in "$PACK_DIR"/*; do
        [ -f "$f" ] || continue
        local fname=$(basename "$f")
        adb push "$f" "$TMP/nm_stage_tmp" 2>/dev/null
        adb shell "su -c 'cp $TMP/nm_stage_tmp $DEST/$fname && chmod 755 $DEST/$fname'" 2>/dev/null
    done

    # Copy root hide as well
    if [ -f "$SCRIPT_DIR/universal_root_hide.js" ]; then
        adb push "$SCRIPT_DIR/universal_root_hide.js" "$TMP/nm_stage_tmp" 2>/dev/null
        adb shell "su -c 'cp $TMP/nm_stage_tmp $DEST/root_hide.js'" 2>/dev/null
    fi

    # Create .ks-ready marker
    adb shell "su -c 'touch $DEST/.ks-ready'" 2>/dev/null

    # Cleanup tmp
    adb shell "su -c 'rm -f $TMP/nm_stage_tmp'" 2>/dev/null
}

# Stage each game with its latest version from the catalog
stage_pack "orion-drift" "1.0.85682"
stage_pack "ape-estates" "0.1.48"
stage_pack "gilla" "1.0.20"
stage_pack "monkrot" "1.4.19"
stage_pack "vail-vr" "1.0.0"
stage_pack "gorilla-tag" "1.0.15"
stage_pack "scary-baboon" "1.0.20"
stage_pack "animal-company" "1.0.25"
stage_pack "animal-rivals" "1.0.9"
stage_pack "argos" "1.2.4"
stage_pack "big-scary" "1.0.6"
stage_pack "grum" "1.0.6"
stage_pack "ug" "1.2.21"
stage_pack "eclipsed-terror" "1.0.11"

# Fix ownership
adb shell "su -c 'chown -R \$(stat -c %u:%g /data/data/$NM_PKG/files/ 2>/dev/null || echo 10000:10000) $STAGE_BASE'" 2>/dev/null || true

log ""
log "=== DONE ==="
log "NM Shelf installed with 14 game packs staged"
log "Open 'NM Shelf' on your Quest to see your games"
log ""
log "Each game will:"
log "  1. Launch the game"
log "  2. Inject root bypass via frida"
log "  3. Apply game-specific mods (where available)"
log ""
log "Games with full mods: Orion Drift (signing bypass)"
log "All others: root bypass only (games will launch on rooted Quest)"
