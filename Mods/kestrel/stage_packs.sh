#!/bin/bash
# stage_packs.sh v3.0 - Stage NM mod packs for Phobos NM 3.0
# Run ONCE after installing phobos-nm-3.0.0.apk
# Requires: adb connected to rooted Quest

PKG="com.phobos.loader"
BASE="/data/data/$PKG/files"
PACK_DIR="$BASE/packs"
NM_PACKS="$(cd "$(dirname "$0")/../nm-shelf/packs" && pwd)"
GAMES_JSON="$(cd "$(dirname "$0")" && pwd)/games.json"

echo "[NM] Phobos NM 3.0 Pack Stager"
echo "[NM] Source: $NM_PACKS"

# Check app installed
if ! adb shell pm path $PKG >/dev/null 2>&1; then
    echo "[!] $PKG not installed. Install APK first:"
    echo "    adb install -r Mods/kestrel/phobos-nm-3.0.0.apk"
    exit 1
fi

# Get UID
APPUID=$(adb shell stat -c '%u' /data/data/$PKG 2>/dev/null | tr -d '\r')
if [ -z "$APPUID" ]; then
    APPUID=$(adb shell ls -ldn /data/data/$PKG | awk '{print $3}' | tr -d '\r')
fi
echo "[NM] App UID: $APPUID"

# Create base dirs
adb shell su -c "mkdir -p $PACK_DIR"

# Read game entries from games.json to get correct id/version pairs
STAGED=0

# Parse games.json with python to get id,version pairs
if [ -f "$GAMES_JSON" ]; then
    echo "[NM] Reading catalog from games.json"
    ENTRIES=$(python3 -c "
import json, sys
with open('$GAMES_JSON') as f:
    data = json.load(f)
for g in data.get('games', []):
    for v in g.get('versions', []):
        print(g['id'] + '|' + v['version'] + '|' + v.get('entry', 'run.sh'))
" 2>/dev/null)
else
    echo "[!] games.json not found, using default version names"
    ENTRIES=""
fi

# Stage each pack
for pack_dir in "$NM_PACKS"/*/; do
    pack_name=$(basename "$pack_dir")

    # Must have run.sh
    if [ ! -f "$pack_dir/run.sh" ]; then
        echo "[NM] Skip $pack_name (no run.sh)"
        continue
    fi

    # Find the version string from games.json
    VERSION=""
    ENTRY="run.sh"
    if [ -n "$ENTRIES" ]; then
        LINE=$(echo "$ENTRIES" | grep "^${pack_name}|" | head -1)
        if [ -n "$LINE" ]; then
            VERSION=$(echo "$LINE" | cut -d'|' -f2)
            ENTRY=$(echo "$LINE" | cut -d'|' -f3)
        fi
    fi

    # Sanitize version for directory name (same as Java: [^A-Za-z0-9._-] -> _)
    if [ -n "$VERSION" ]; then
        SAFE_VER=$(echo "$VERSION" | sed 's/[^A-Za-z0-9._-]/_/g')
    else
        SAFE_VER="nm-1.0.0"
    fi

    DEST="$PACK_DIR/$pack_name/$SAFE_VER"
    echo "[NM] Staging: $pack_name -> $DEST"
    adb shell su -c "mkdir -p $DEST"

    # Push all files from the pack
    for f in "$pack_dir"*; do
        [ -f "$f" ] || continue
        fname=$(basename "$f")
        adb push "$f" "/data/local/tmp/_nm_$fname" >/dev/null 2>&1
        adb shell su -c "cp /data/local/tmp/_nm_$fname $DEST/$fname && chmod 755 $DEST/$fname"
        adb shell rm -f "/data/local/tmp/_nm_$fname"
    done

    # Copy universal root_hide.js
    if [ -f "$NM_PACKS/../universal_root_hide.js" ]; then
        adb push "$NM_PACKS/../universal_root_hide.js" "/data/local/tmp/_nm_root_hide.js" >/dev/null 2>&1
        adb shell su -c "cp /data/local/tmp/_nm_root_hide.js $DEST/root_hide.js && chmod 755 $DEST/root_hide.js"
        adb shell rm -f "/data/local/tmp/_nm_root_hide.js"
    fi

    # Create .ks-ready marker INSIDE the version directory
    adb shell su -c "touch $DEST/.ks-ready"

    STAGED=$((STAGED + 1))
    echo "  -> OK ($SAFE_VER)"
done

# Fix all ownership
adb shell su -c "chown -R $APPUID:$APPUID $PACK_DIR"
adb shell su -c "chown -R $APPUID:$APPUID $BASE"

# Check frida-inject
FRIDA_OK=0
if adb shell "[ -f /data/local/tmp/frida-inject ]" 2>/dev/null; then
    echo "[NM] frida-inject found on device"
    FRIDA_OK=1
else
    echo ""
    echo "[!] frida-inject NOT found at /data/local/tmp/frida-inject"
    echo "    Most mods need Frida. Download arm64 build from:"
    echo "    https://github.com/frida/frida/releases"
    echo "    Then: adb push frida-inject-16.*-android-arm64 /data/local/tmp/frida-inject"
    echo "    Then: adb shell chmod 755 /data/local/tmp/frida-inject"
fi

echo ""
echo "[NM] Staged $STAGED packs"
echo "[NM] Verify: adb shell su -c 'ls -R $PACK_DIR/'"
echo "[NM] Now open NM Loader and tap Launch on any game."
