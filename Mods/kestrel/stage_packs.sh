#!/bin/bash
# stage_packs.sh - Pre-stage NM mod packs for Phobos NM Loader
# Run this after installing phobos-nm-2.5.0.apk and before launching
# Requires: adb connected, device rooted

PACK_DIR="/data/data/com.phobos.loader/files/packs"
NM_PACKS="$(dirname "$0")/../nm-shelf/packs"

echo "[NM] Staging mod packs for Phobos NM Loader..."

# Create the packs directory owned by the app
adb shell su -c "mkdir -p $PACK_DIR"
adb shell su -c "chmod 755 $PACK_DIR"

# Stage each pack that has a run.sh
for pack_dir in "$NM_PACKS"/*/; do
    pack_name=$(basename "$pack_dir")
    if [ -f "$pack_dir/run.sh" ]; then
        echo "[NM] Staging: $pack_name"

        # Create pack directory on device
        adb shell su -c "mkdir -p $PACK_DIR/$pack_name"

        # Push all files in the pack
        for f in "$pack_dir"/*; do
            fname=$(basename "$f")
            adb push "$f" "/data/local/tmp/nm_stage_$fname" 2>/dev/null
            adb shell su -c "cp /data/local/tmp/nm_stage_$fname $PACK_DIR/$pack_name/$fname"
            adb shell su -c "chmod 755 $PACK_DIR/$pack_name/$fname"
            adb shell rm "/data/local/tmp/nm_stage_$fname"
        done

        echo "  -> $pack_name staged OK"
    fi
done

# Fix ownership (com.phobos.loader UID)
APPUID=$(adb shell pm list packages -U com.phobos.loader 2>/dev/null | grep -o 'uid:[0-9]*' | cut -d: -f2)
if [ -n "$APPUID" ]; then
    adb shell su -c "chown -R $APPUID:$APPUID $PACK_DIR"
    echo "[NM] Ownership set to uid $APPUID"
else
    echo "[NM] Warning: Could not find app UID, packs may not be accessible"
fi

# Also create .ks-ready marker
adb shell su -c "touch /data/data/com.phobos.loader/files/.ks-ready"
adb shell su -c "chown $APPUID:$APPUID /data/data/com.phobos.loader/files/.ks-ready 2>/dev/null"

echo "[NM] Done. Launch NM Loader and tap a game."
