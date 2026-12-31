#!/bin/bash
# stage_packs.sh - Stage NM mod packs for Phobos NM Loader
# Run ONCE after installing phobos-nm-2.5.0.apk
# Requires: adb connected to rooted Quest

PACK_DIR="/data/data/com.phobos.loader/files/packs"
NM_PACKS="$(cd "$(dirname "$0")/../nm-shelf/packs" && pwd)"

echo "[NM] Staging mod packs for Phobos NM Loader"
echo "[NM] Source: $NM_PACKS"

# Ensure app data dir exists (app must be installed first)
if ! adb shell pm path com.phobos.loader >/dev/null 2>&1; then
    echo "[!] com.phobos.loader not installed. Install APK first:"
    echo "    adb install -r Mods/kestrel/phobos-nm-2.5.0.apk"
    exit 1
fi

# Get the app's UID
APPUID=$(adb shell stat -c '%u' /data/data/com.phobos.loader 2>/dev/null | tr -d '\r')
if [ -z "$APPUID" ]; then
    APPUID=$(adb shell ls -ldn /data/data/com.phobos.loader | awk '{print $3}' | tr -d '\r')
fi
echo "[NM] App UID: $APPUID"

# Create packs base dir
adb shell su -c "mkdir -p $PACK_DIR"

STAGED=0
for pack_dir in "$NM_PACKS"/*/; do
    pack_name=$(basename "$pack_dir")

    # Must have run.sh
    if [ ! -f "$pack_dir/run.sh" ]; then
        continue
    fi

    echo "[NM] Staging: $pack_name"
    adb shell su -c "mkdir -p $PACK_DIR/$pack_name"

    # Push each file
    for f in "$pack_dir"*; do
        [ -f "$f" ] || continue
        fname=$(basename "$f")
        adb push "$f" "/data/local/tmp/_nm_$fname" >/dev/null 2>&1
        adb shell su -c "cp /data/local/tmp/_nm_$fname $PACK_DIR/$pack_name/$fname && chmod 755 $PACK_DIR/$pack_name/$fname"
        adb shell rm -f "/data/local/tmp/_nm_$fname"
    done

    # Also copy universal root_hide.js if present
    if [ -f "$NM_PACKS/../universal_root_hide.js" ]; then
        adb push "$NM_PACKS/../universal_root_hide.js" "/data/local/tmp/_nm_root_hide.js" >/dev/null 2>&1
        adb shell su -c "cp /data/local/tmp/_nm_root_hide.js $PACK_DIR/$pack_name/root_hide.js && chmod 755 $PACK_DIR/$pack_name/root_hide.js"
        adb shell rm -f "/data/local/tmp/_nm_root_hide.js"
    fi

    STAGED=$((STAGED + 1))
    echo "  -> OK"
done

# Fix ownership
adb shell su -c "chown -R $APPUID:$APPUID $PACK_DIR"

# Create .ks-ready marker (tells Java the vault is set up)
adb shell su -c "mkdir -p /data/data/com.phobos.loader/files"
adb shell su -c "touch /data/data/com.phobos.loader/files/.ks-ready"
adb shell su -c "chown $APPUID:$APPUID /data/data/com.phobos.loader/files/.ks-ready"

# Also stage frida-inject if available
if [ -f "$NM_PACKS/../../kestrel/frida-inject" ] || [ -f "/data/local/tmp/frida-inject" ]; then
    echo "[NM] frida-inject found"
else
    echo "[!] frida-inject NOT found at /data/local/tmp/frida-inject"
    echo "    Mods that use Frida injection will not work without it."
    echo "    Download from: https://github.com/frida/frida/releases"
    echo "    Push with: adb push frida-inject /data/local/tmp/ && adb shell chmod 755 /data/local/tmp/frida-inject"
fi

echo ""
echo "[NM] Staged $STAGED packs to $PACK_DIR"
echo "[NM] Verify: adb shell su -c 'ls -la $PACK_DIR/'"
echo "[NM] Now open NM Loader and tap Launch on any game."
