#!/bin/bash
# deploy_od.sh - Push Orion Drift mod files to Quest
# Run from PC/Chromebook: bash deploy_od.sh
# Requires: adb connected to Quest, root (Magisk)

set -e

ADB="${ADB:-adb}"
DEST="/data/local/tmp/od_mod"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
FRIDA_DIR="$SCRIPT_DIR/../common/frida"

echo "[deploy] === Orion Drift Mod Deployment ==="

# Check adb
if ! "$ADB" devices 2>/dev/null | grep -q "device$"; then
    echo "[deploy] ERROR: No device connected via adb"
    exit 1
fi

# Create target directory
"$ADB" shell su -c "mkdir -p $DEST" 2>/dev/null || true

echo "[deploy] pushing files to $DEST..."

# Push Frida scripts
"$ADB" push "$SCRIPT_DIR/frida/od_mod.js" "$DEST/od_mod.js"
"$ADB" push "$SCRIPT_DIR/frida/od_discover.js" "$DEST/od_discover.js"

# Push watch script
"$ADB" push "$SCRIPT_DIR/watch_od.sh" "$DEST/watch_od.sh"

# Push frida-inject (from common framework dir)
if [ -f "$FRIDA_DIR/frida-inject" ]; then
    echo "[deploy] pushing frida-inject..."
    "$ADB" push "$FRIDA_DIR/frida-inject" "$DEST/frida-inject"
else
    echo "[deploy] WARNING: frida-inject not found at $FRIDA_DIR/frida-inject"
    echo "[deploy] Push it manually: adb push frida-inject $DEST/"
fi

# Push native menu library (from VMX reference or pre-built)
NATIVE_SO="$SCRIPT_DIR/../common/native/libvmxmenu.so"
if [ ! -f "$NATIVE_SO" ]; then
    NATIVE_SO="$SCRIPT_DIR/../../vmx_ref/libvmxmenu.so"
fi
if [ ! -f "$NATIVE_SO" ]; then
    # Check scratchpad
    NATIVE_SO="/tmp/claude-0/s/080182807795/scratchpad/vmx/vmx_mod/menu/native/libvmxmenu.so"
fi
if [ -f "$NATIVE_SO" ]; then
    echo "[deploy] pushing libvmxmenu.so..."
    "$ADB" push "$NATIVE_SO" "$DEST/libvmxmenu.so"
else
    echo "[deploy] WARNING: libvmxmenu.so not found"
    echo "[deploy] The mod will run without the native ImGui menu overlay"
    echo "[deploy] Push it manually: adb push libvmxmenu.so $DEST/"
fi

# Set permissions
"$ADB" shell su -c "chmod 755 $DEST/frida-inject 2>/dev/null; chmod 755 $DEST/watch_od.sh 2>/dev/null; chmod 644 $DEST/*.js 2>/dev/null"

echo ""
echo "[deploy] === DONE ==="
echo ""
echo "[deploy] To run DISCOVERY (find UE5 offsets first):"
echo "  adb shell su -c 'sh $DEST/watch_od.sh discover'"
echo "  Then launch Orion Drift and check: adb shell su -c 'cat $DEST/watch.log'"
echo ""
echo "[deploy] To run MOD:"
echo "  adb shell su -c 'sh $DEST/watch_od.sh'"
echo "  Then launch Orion Drift"
echo ""
echo "[deploy] To check logs:"
echo "  adb shell su -c 'cat $DEST/watch.log'"
