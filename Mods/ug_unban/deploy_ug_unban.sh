#!/bin/bash
# ============================================================
# Null Meridian - UG Unbanner Deploy
# Push to Quest via ADB, setup /data/adb/ug_unban
# ============================================================
set -e
TAG="[NM-UG-DEPLOY]"
MODDIR="/data/adb/ug_unban"
TMP="/data/local/tmp"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
ADB="${ADB:-adb}"

log() { echo "$TAG $1"; }

if ! "$ADB" devices 2>/dev/null | grep -q "device$"; then
    log "ERROR: No ADB device connected"
    exit 1
fi

log "=== Deploying UG Unbanner v2.0 ==="

# Push files
log "Pushing files..."
"$ADB" push "$SCRIPT_DIR/ug_unban.js" "$TMP/ug_unban.js"
"$ADB" push "$SCRIPT_DIR/ug_unban.sh" "$TMP/ug_unban.sh"

# Push frida-inject if present and is ELF
if [ -f "$SCRIPT_DIR/frida-inject" ]; then
    ftype=$(file "$SCRIPT_DIR/frida-inject" 2>/dev/null || echo "unknown")
    if echo "$ftype" | grep -q "ELF"; then
        "$ADB" push "$SCRIPT_DIR/frida-inject" "$TMP/frida-inject"
    else
        log "WARNING: frida-inject not ELF ($ftype)"
        log "  Decompress first: xz -d frida-inject.xz"
    fi
fi

# Root setup
log "Setting up $MODDIR..."
"$ADB" shell "su -c 'mkdir -p $MODDIR'"

for f in ug_unban.js ug_unban.sh; do
    "$ADB" shell "su -c 'dd if=$TMP/$f of=$MODDIR/$f 2>/dev/null'"
    log "  Copied $f"
done

if "$ADB" shell "[ -f $TMP/frida-inject ]" 2>/dev/null; then
    "$ADB" shell "su -c 'dd if=$TMP/frida-inject of=$MODDIR/frida-inject 2>/dev/null'"
    log "  Copied frida-inject"
fi

"$ADB" shell "su 0 sh -c 'chmod 755 $MODDIR/frida-inject $MODDIR/ug_unban.sh 2>/dev/null; chmod 644 $MODDIR/ug_unban.js 2>/dev/null'"

# Verify
log ""
log "=== Verification ==="
"$ADB" shell "su -c 'ls -la $MODDIR/'"

FTYPE=$("$ADB" shell "su -c 'file $MODDIR/frida-inject 2>/dev/null || echo missing'" | tr -d '\r')
log "frida-inject: $FTYPE"
if echo "$FTYPE" | grep -q "ELF"; then
    log "frida-inject OK"
else
    log "WARNING: frida-inject is NOT an ELF binary. Fix it first."
fi

log ""
log "=== Deploy Complete ==="
log ""
log "To unban (first time, wipes data + new identity):"
log "  adb shell \"su 0 sh -c 'sh $MODDIR/ug_unban.sh unban'\""
log ""
log "To unban with fresh identity:"
log "  adb shell \"su 0 sh -c 'sh $MODDIR/ug_unban.sh unban --new'\""
log ""
log "To launch with existing identity (daily use):"
log "  adb shell \"su 0 sh -c 'sh $MODDIR/ug_unban.sh launch'\""
log ""
log "To stop:"
log "  adb shell \"su 0 sh -c 'sh $MODDIR/ug_unban.sh stop'\""
