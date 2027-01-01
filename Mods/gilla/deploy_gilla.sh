#!/bin/bash
# ============================================================
# Null Meridian - Gilla Root Mod Deployer
# Pushes mod files to Quest via ADB and sets up /data/adb/gillamod
# ============================================================
set -e
TAG="[NM-GILLA-DEPLOY]"
MODDIR="/data/adb/gillamod"
TMP="/data/local/tmp"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

ADB="${ADB:-adb}"

log() { echo "$TAG $1"; }

# Check ADB
if ! "$ADB" devices 2>/dev/null | grep -q "device$"; then
    log "ERROR: No ADB device connected"
    log "Connect Quest and enable USB debugging"
    exit 1
fi

log "=== Deploying Gilla Root Mod ==="

# Push files to /data/local/tmp first (no root needed)
log "Pushing files to Quest..."
"$ADB" push "$SCRIPT_DIR/gilla_bypass.js" "$TMP/gilla_bypass.js"
"$ADB" push "$SCRIPT_DIR/watch_gilla.sh" "$TMP/watch_gilla.sh"

# Push root_hide.js if it exists (from universal or local)
if [ -f "$SCRIPT_DIR/../nm-shelf/universal_root_hide.js" ]; then
    "$ADB" push "$SCRIPT_DIR/../nm-shelf/universal_root_hide.js" "$TMP/root_hide.js"
elif [ -f "$SCRIPT_DIR/root_hide.js" ]; then
    "$ADB" push "$SCRIPT_DIR/root_hide.js" "$TMP/root_hide.js"
fi

# Push frida-inject if present locally
if [ -f "$SCRIPT_DIR/frida-inject" ]; then
    file_type=$(file "$SCRIPT_DIR/frida-inject" 2>/dev/null || echo "unknown")
    if echo "$file_type" | grep -q "ELF"; then
        "$ADB" push "$SCRIPT_DIR/frida-inject" "$TMP/frida-inject"
    else
        log "WARNING: frida-inject is not an ELF binary ($file_type)"
        log "Download the correct one:"
        log "  curl -L -o frida-inject.xz https://github.com/frida/frida/releases/download/16.1.4/frida-inject-16.1.4-android-arm64.xz"
        log "  xz -d frida-inject.xz"
    fi
fi

# Root commands: create dir, copy files, set permissions
log "Setting up $MODDIR (root)..."
"$ADB" shell "su -c 'mkdir -p $MODDIR'"

# Use dd for reliable root copy (cp can fail with SELinux)
for f in gilla_bypass.js watch_gilla.sh root_hide.js; do
    if "$ADB" shell "[ -f $TMP/$f ]" 2>/dev/null; then
        "$ADB" shell "su -c 'dd if=$TMP/$f of=$MODDIR/$f 2>/dev/null'"
        log "  Copied $f"
    fi
done

# Copy frida-inject if present
if "$ADB" shell "[ -f $TMP/frida-inject ]" 2>/dev/null; then
    "$ADB" shell "su -c 'dd if=$TMP/frida-inject of=$MODDIR/frida-inject 2>/dev/null'"
    log "  Copied frida-inject"
fi

# Set permissions
"$ADB" shell "su 0 sh -c 'chmod 755 $MODDIR/frida-inject $MODDIR/watch_gilla.sh 2>/dev/null; chmod 644 $MODDIR/gilla_bypass.js $MODDIR/root_hide.js 2>/dev/null'"

# Write default config
"$ADB" shell "su -c 'cat > $MODDIR/gilla_config.json << CONF
{
  \"owner_menu\": true,
  \"mod_menu\": true,
  \"staff_door\": true,
  \"staff_role\": true,
  \"all_cosmetics\": true,
  \"all_bundles\": true,
  \"free_shop\": true,
  \"inf_currency\": true,
  \"godmode\": true,
  \"long_arms\": true,
  \"pull_mod\": true,
  \"speed_boost\": true,
  \"fly_mode\": true,
  \"noclip\": false,
  \"monster_mode\": false,
  \"all_maps\": true,
  \"custom_holdable\": true,
  \"anti_ban\": true,
  \"root_hide\": true,
  \"arm_length\": 1.6,
  \"pull_force\": 2.5,
  \"speed_mult\": 2.0,
  \"fly_speed\": 12.0
}
CONF'"

# Verify
log ""
log "=== Verification ==="
"$ADB" shell "su -c 'ls -la $MODDIR/'"
log ""

# Check frida-inject is real ELF
FTYPE=$("$ADB" shell "su -c 'file $MODDIR/frida-inject 2>/dev/null || echo missing'" | tr -d '\r')
log "frida-inject: $FTYPE"
if echo "$FTYPE" | grep -q "ELF"; then
    log "frida-inject OK (ELF binary)"
else
    log "WARNING: frida-inject is NOT an ELF binary"
    log "Fix: decompress it first (xz -d frida-inject.xz) then re-deploy"
fi

log ""
log "=== Deploy Complete ==="
log ""
log "To run:"
log "  adb shell \"su 0 sh -c 'sh $MODDIR/watch_gilla.sh auto'\""
log ""
log "To stop:"
log "  adb shell \"su 0 sh -c 'sh $MODDIR/watch_gilla.sh stop'\""
log ""
log "Config file: $MODDIR/gilla_config.json"
log "Log file:    $MODDIR/gilla_watch.log"
