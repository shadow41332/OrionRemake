#!/bin/bash
# stage_packs.sh v4.0 - Stage NM mod packs for Phobos NM 3.0
# Run ONCE after installing phobos-nm-3.0.0.apk
# Requires: adb connected to rooted Quest

PKG="com.phobos.loader"
BASE="/data/data/$PKG/files"
PACK_DIR="$BASE/packs"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
NM_PACKS="$SCRIPT_DIR/../nm-shelf/packs"
GAMES_JSON="$SCRIPT_DIR/games.json"
TMP_STAGE="/data/local/tmp/_nm_stage"

echo "[NM] Phobos NM 3.0 Pack Stager v4.0"
echo "[NM] Source: $NM_PACKS"

# Resolve NM_PACKS to absolute
if [ ! -d "$NM_PACKS" ]; then
    echo "[!] Pack directory not found: $NM_PACKS"
    exit 1
fi
NM_PACKS="$(cd "$NM_PACKS" && pwd)"

# Check adb
if ! command -v adb >/dev/null 2>&1; then
    echo "[!] adb not found in PATH"
    exit 1
fi

# Check device connected
if ! adb get-state >/dev/null 2>&1; then
    echo "[!] No device connected. Connect Quest via USB and enable USB debugging."
    exit 1
fi

# Check app installed
if ! adb shell pm path $PKG >/dev/null 2>&1; then
    echo "[!] $PKG not installed. Install APK first:"
    echo "    adb install -r Mods/kestrel/phobos-nm-3.0.0.apk"
    exit 1
fi

# Check root
if ! adb shell su -c "id" >/dev/null 2>&1; then
    echo "[!] Root (su) not available. Grant superuser access first."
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

# Clean staging area
adb shell rm -rf "$TMP_STAGE" 2>/dev/null
adb shell mkdir -p "$TMP_STAGE"

# Parse games.json to get id,version,entry triples
STAGED=0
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
    echo "[NM] Staging: $pack_name v$SAFE_VER"

    # Push the entire pack directory recursively via adb push
    adb shell rm -rf "$TMP_STAGE/$pack_name" 2>/dev/null
    adb push "$pack_dir" "$TMP_STAGE/$pack_name/" 2>/dev/null
    if [ $? -ne 0 ]; then
        echo "  -> FAILED (adb push error)"
        continue
    fi

    # Copy universal root_hide.js into the staged pack
    if [ -f "$NM_PACKS/../universal_root_hide.js" ]; then
        adb push "$NM_PACKS/../universal_root_hide.js" "$TMP_STAGE/$pack_name/root_hide.js" >/dev/null 2>&1
    fi

    # Move everything into the final destination with correct ownership
    adb shell su -c "
        rm -rf '$DEST' 2>/dev/null
        mkdir -p '$DEST'
        cp -r '$TMP_STAGE/$pack_name/'* '$DEST/'
        touch '$DEST/.ks-ready'
        chmod -R 755 '$DEST'
        chown -R $APPUID:$APPUID '$DEST'
    "

    # Verify
    MARKER=$(adb shell su -c "[ -f '$DEST/.ks-ready' ] && echo ok" | tr -d '\r')
    RUNSH=$(adb shell su -c "[ -f '$DEST/run.sh' ] && echo ok" | tr -d '\r')
    if [ "$MARKER" = "ok" ] && [ "$RUNSH" = "ok" ]; then
        STAGED=$((STAGED + 1))
        echo "  -> OK"
    else
        echo "  -> WARNING: marker=$MARKER run.sh=$RUNSH"
    fi
done

# Clean staging area
adb shell rm -rf "$TMP_STAGE" 2>/dev/null

# Fix ownership on the whole packs tree
adb shell su -c "chown -R $APPUID:$APPUID $PACK_DIR 2>/dev/null"
adb shell su -c "chown -R $APPUID:$APPUID $BASE 2>/dev/null"

# Check frida-inject
echo ""
if adb shell "[ -f /data/local/tmp/frida-inject ]" 2>/dev/null; then
    adb shell chmod 755 /data/local/tmp/frida-inject
    echo "[NM] frida-inject found on device"
else
    echo "[!] frida-inject NOT found at /data/local/tmp/frida-inject"
    echo "    Gorilla Tag, Gilla, MonkRot, ARGOS, Reel, and Vail need it."
    echo "    Download arm64 from: https://github.com/frida/frida/releases"
    echo "    Then:"
    echo "      adb push frida-inject-*-android-arm64 /data/local/tmp/frida-inject"
    echo "      adb shell chmod 755 /data/local/tmp/frida-inject"
fi

# Summary
echo ""
echo "[NM] Staged $STAGED packs to $PACK_DIR"
echo "[NM] Verify:"
echo "  adb shell su -c 'ls $PACK_DIR/'"
echo "  adb shell su -c 'find $PACK_DIR -name .ks-ready'"
echo ""
echo "[NM] Open NM Loader and tap Launch on any game."
