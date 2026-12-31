#!/bin/bash
# Restore OD's OBB from backup (undo patch_obb.py)
OBB="/sdcard/Android/obb/com.AnotherAxiom.A2/main.101077954.com.AnotherAxiom.A2.obb"
BACKUP="${OBB}.backup"

echo "=== Restoring OBB from backup ==="

if ! adb devices | grep -q "device$"; then
    echo "[!] No Quest connected"; exit 1
fi

EXISTS=$(adb shell "su -c 'ls \"$BACKUP\" 2>/dev/null'")
if [ -z "$EXISTS" ] || echo "$EXISTS" | grep -q "No such"; then
    echo "[!] No backup found at $BACKUP"
    echo "    The OBB patcher creates a backup before patching."
    exit 1
fi

echo "  Restoring (2.78 GB, takes about a minute)..."
adb shell "su -c 'cp \"$BACKUP\" \"$OBB\"'"
adb shell "su -c 'chown u0_a162:ext_obb_rw \"$OBB\"'"
adb shell "su -c 'chmod 660 \"$OBB\"'"

SIZE=$(adb shell "su -c 'stat -c %s \"$OBB\"'" | tr -d '\r')
echo "  Restored: $SIZE bytes"
echo "  Done. OBB is back to stock."
