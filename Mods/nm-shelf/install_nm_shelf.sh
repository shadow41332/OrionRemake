#!/bin/bash
# NM Mod Shelf - Full installer
# Installs the NM Shelf APK and stages mod packs on Quest
# Usage: bash install_nm_shelf.sh [game-id|all]
set -e
TAG="[NM-INSTALL]"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
APK="$SCRIPT_DIR/nm-shelf-1.0.0.apk"
TMP="/data/local/tmp"
NM_PKG="com.gut.loader"

log() { echo "$TAG $1"; }
err() { echo "$TAG ERROR: $1" >&2; }

log "=== NM Mod Shelf Installer ==="

# Check adb
if ! adb devices 2>/dev/null | grep -q "device$"; then
    err "No adb device connected"
    exit 1
fi

# Install APK if present
if [ -f "$APK" ]; then
    log "Installing NM Shelf APK..."
    adb install -r "$APK" 2>&1 || log "WARNING: APK install may have failed"
    log "APK installed: $NM_PKG"
else
    log "APK not found, skipping install (staging mods only)"
fi

# Push frida-inject (needed for frida-based games like OD)
if ! adb shell "[ -x $TMP/frida-inject ]" 2>/dev/null; then
    if [ -f "$SCRIPT_DIR/../od-v3/frida-inject" ]; then
        log "Pushing frida-inject..."
        adb push "$SCRIPT_DIR/../od-v3/frida-inject" "$TMP/"
        adb shell chmod +x "$TMP/frida-inject"
    else
        log "NOTE: frida-inject not found locally, some games need it"
    fi
fi

# Push universal root hide
if [ -f "$SCRIPT_DIR/universal_root_hide.js" ]; then
    adb push "$SCRIPT_DIR/universal_root_hide.js" "$TMP/nm_root_hide.js"
    log "Root hide pushed"
fi

# Recursive push: stages entire directory tree to Quest
# Uses adb push for the whole dir, then fixes ownership/perms via su
stage_pack() {
    local GAME_ID="$1"
    local VERSION="$2"
    local PACK_DIR="$SCRIPT_DIR/packs/$GAME_ID"

    if [ ! -d "$PACK_DIR" ]; then
        return 0
    fi

    # Check if pack has any run.sh (top-level or nested)
    if ! find "$PACK_DIR" -name "run.sh" -type f 2>/dev/null | grep -q .; then
        log "  SKIP $GAME_ID (no run.sh)"
        return 0
    fi

    local DEST="$TMP/nm_stage/$GAME_ID"
    local FINAL="/data/data/$NM_PKG/files/.stage/$GAME_ID/$VERSION"
    log "  $GAME_ID v$VERSION"

    # Push entire pack dir to tmp staging area
    adb shell "mkdir -p $DEST" 2>/dev/null || true
    adb push "$PACK_DIR/." "$DEST/" 2>/dev/null || {
        log "    WARNING: adb push failed for $GAME_ID"
        return 0
    }

    # Move from tmp to app data via su, preserving structure
    adb shell "su -c 'mkdir -p $FINAL'" 2>/dev/null
    # Use tar to preserve directory structure (cp -r with .* can copy .. on some shells)
    adb shell "su -c 'cd $DEST && tar cf - . | (cd $FINAL && tar xf -)'" 2>/dev/null || \
        adb shell "su -c 'cp -r $DEST/* $FINAL/'" 2>/dev/null || true
    adb shell "su -c 'chmod -R 755 $FINAL'" 2>/dev/null

    # Also copy root hide into the pack
    if [ -f "$SCRIPT_DIR/universal_root_hide.js" ]; then
        adb shell "su -c 'cp $TMP/nm_root_hide.js $FINAL/root_hide.js'" 2>/dev/null
    fi

    # Create .ks-ready marker (tells NM Shelf to skip download)
    adb shell "su -c 'touch $FINAL/.ks-ready'" 2>/dev/null

    log "    OK ($GAME_ID staged)"
}

# Game definitions
declare -A GAMES
GAMES[orion-drift]="1.0.85682"
GAMES[ape-estates]="0.1.48"
GAMES[gilla]="1.0.20"
GAMES[monkrot]="1.4.19"
GAMES[vail-vr]="1.0.0"
GAMES[gorilla-tag]="1.0.15"
GAMES[scary-baboon]="1.0.20"
GAMES[animal-company]="1.0.25"
GAMES[animal-rivals]="1.0.9"
GAMES[argos]="1.2.4"
GAMES[big-scary]="1.0.6"
GAMES[grum]="1.0.6"
GAMES[ug]="1.2.21"
GAMES[eclipsed-terror]="1.0.11"
GAMES[lethal-ape]="1.0.0"
GAMES[reel]="0.1.52"

TARGET="${1:-all}"

log "Staging mod packs..."
# Clean tmp staging area
adb shell "rm -rf $TMP/nm_stage" 2>/dev/null || true
adb shell "mkdir -p $TMP/nm_stage" 2>/dev/null || true

if [ "$TARGET" = "all" ]; then
    for gid in "${!GAMES[@]}"; do
        stage_pack "$gid" "${GAMES[$gid]}"
    done
else
    if [ -n "${GAMES[$TARGET]}" ]; then
        stage_pack "$TARGET" "${GAMES[$TARGET]}"
    else
        err "Unknown game: $TARGET"
        exit 1
    fi
fi

# Fix ownership on the whole staging tree
# Use ls -n to get uid:gid (more portable than stat -c on Android)
adb shell "su -c 'OWNER=\$(ls -ldn /data/data/$NM_PKG/files/ 2>/dev/null | awk \"{print \\\$3\\\":\\\"\\\$4}\"); \
    [ -z \"\$OWNER\" ] && OWNER=\"10000:10000\"; \
    chown -R \$OWNER /data/data/$NM_PKG/files/.stage'" 2>/dev/null || true

# Clean tmp
adb shell "rm -rf $TMP/nm_stage" 2>/dev/null || true

log ""
log "=== DONE ==="
log ""
log "Games with FULL MOD MENUS (kernel-launcher native injectors):"
log "  gorilla-tag    - Seralyth Menu (Frida IL2CPP bridge)"
log "  scary-baboon   - JKL Mod Menu (Silverback AC bypass)"
log "  animal-company - BuniMod (native injector)"
log "  animal-rivals  - Stripes AR Menu (ImGui)"
log "  lethal-ape     - s1lent menu (native injector)"
log ""
log "Games with custom mods + root hide (Frida):"
log "  orion-drift    - Signing + SSL + auth chain bypass"
log "  argos          - Staff console unlock + OVR bypass"
log "  reel           - Entitlement + attestation bypass"
log "  gilla          - OVR bypass + IL2CPP scanner"
log "  monkrot        - OVR bypass + IL2CPP scanner"
log ""
log "Games with root bypass only (universal root hide v2.0):"
log "  big-scary, grum, ug, eclipsed-terror, vail-vr, ape-estates"
log ""
log "Open NM Shelf on your Quest to run mods."
