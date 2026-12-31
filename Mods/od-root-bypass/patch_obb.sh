#!/bin/bash
# ================================================
#  OD OBB Patcher - runs on Chromebook
#  Pulls OBB, injects pak mods via Python, pushes back
# ================================================
set -euo pipefail

PACKAGE="com.AnotherAxiom.A2"
OBB_DIR="/sdcard/Android/obb/$PACKAGE"
OBB_NAME="main.101077954.com.AnotherAxiom.A2.obb"
OBB_REMOTE="$OBB_DIR/$OBB_NAME"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
WORK_DIR="$HOME/obb_patch_work"
PAK_DIR="$SCRIPT_DIR/everyending"

echo "================================================"
echo "  OD OBB Patcher (Chromebook-side)"
echo "================================================"

# Check adb
if ! adb devices 2>/dev/null | grep -q "device$"; then
    echo "[!] No Quest connected"
    exit 1
fi
echo "[+] Quest connected"

# Check root
if ! adb shell "su -c 'id'" 2>/dev/null | grep -q "uid=0"; then
    echo "[!] Root not available"
    exit 1
fi
echo "[+] Root OK"

# Check python3
if ! command -v python3 &>/dev/null; then
    echo "[!] python3 not found on Chromebook"
    exit 1
fi
echo "[+] python3 OK"

# Check pak files
if [ ! -d "$PAK_DIR" ]; then
    echo "[!] No everyending/ directory at $PAK_DIR"
    exit 1
fi
PAK_COUNT=$(find "$PAK_DIR" -maxdepth 1 \( -name "*.pak" -o -name "*.ucas" -o -name "*.utoc" \) | wc -l)
if [ "$PAK_COUNT" -eq 0 ]; then
    echo "[!] No .pak/.ucas/.utoc files in $PAK_DIR"
    exit 1
fi
echo "[+] $PAK_COUNT pak files to inject:"
find "$PAK_DIR" -maxdepth 1 \( -name "*.pak" -o -name "*.ucas" -o -name "*.utoc" \) -exec basename {} \; | sort | while read f; do
    SIZE=$(stat -c %s "$PAK_DIR/$f" 2>/dev/null || echo "?")
    echo "    $f ($SIZE bytes)"
done

# Check OBB on Quest
OBB_SIZE=$(adb shell "su -c 'wc -c < \"$OBB_REMOTE\"'" 2>/dev/null | tr -d '\r\n ')
if [ -z "$OBB_SIZE" ] || [ "$OBB_SIZE" = "0" ]; then
    echo "[!] OBB not found at $OBB_REMOTE"
    exit 1
fi
echo "[+] OBB on Quest: $OBB_SIZE bytes ($(echo "scale=2; $OBB_SIZE / 1073741824" | bc) GB)"

# Work directory
mkdir -p "$WORK_DIR"

# Check for existing backup/OBB
HAVE_ORIGINAL=0
if [ -f "$WORK_DIR/$OBB_NAME.original" ]; then
    ORIG_SIZE=$(stat -c %s "$WORK_DIR/$OBB_NAME.original" 2>/dev/null || echo 0)
    echo "[+] Original backup: $ORIG_SIZE bytes"
    HAVE_ORIGINAL=1
fi

HAVE_OBB=0
if [ -f "$WORK_DIR/$OBB_NAME" ]; then
    LOCAL_SIZE=$(stat -c %s "$WORK_DIR/$OBB_NAME" 2>/dev/null || echo 0)
    if [ "$LOCAL_SIZE" = "$OBB_SIZE" ]; then
        echo "[+] OBB already pulled (size matches Quest)"
        HAVE_OBB=1
    else
        echo "[*] Local OBB size differs, will re-pull"
    fi
fi

# Pull OBB
if [ "$HAVE_OBB" = "0" ]; then
    echo ""
    echo "=== Pulling OBB from Quest ==="
    echo "    ~2.8 GB over USB, expect 3-8 minutes..."
    adb pull "$OBB_REMOTE" "$WORK_DIR/$OBB_NAME"
    echo "[+] Pull complete"
fi

# Save original backup
if [ "$HAVE_ORIGINAL" = "0" ]; then
    cp "$WORK_DIR/$OBB_NAME" "$WORK_DIR/$OBB_NAME.original"
    echo "[+] Original backup saved"
fi

# Patch with Python
echo ""
echo "=== Patching OBB ==="
export WORK_DIR PAK_DIR OBB_NAME
python3 -I << 'PYEOF'
import zipfile, os, sys

work = os.environ["WORK_DIR"]
pak_dir = os.environ["PAK_DIR"]
obb_name = os.environ["OBB_NAME"]
obb_path = os.path.join(work, obb_name)

# Collect pak files
paks = sorted([f for f in os.listdir(pak_dir)
               if f.endswith(('.pak', '.ucas', '.utoc'))])
print(f"  OBB: {obb_path}")
print(f"  Injecting {len(paks)} files")

# Open OBB and check structure
with zipfile.ZipFile(obb_path, 'r') as z:
    names = z.namelist()
    print(f"  Entries before: {len(names)}")
    # Find where pak files should go
    # OBB uses A2/Content/... paths
    # Look for existing pak files or Content/Paks path
    pak_prefix = ""
    for n in names:
        if "/Content/Paks/" in n:
            pak_prefix = n[:n.index("/Content/Paks/") + len("/Content/Paks/")]
            break
    if not pak_prefix:
        # Check for any .pak files
        for n in names:
            if n.endswith(".pak"):
                pak_prefix = os.path.dirname(n) + "/"
                break
    if not pak_prefix:
        # Default UE5 structure based on OBB entries
        # Entries start with A2/Content/...
        for n in names:
            if n.startswith("A2/Content/"):
                pak_prefix = "A2/Content/Paks/"
                break
    if not pak_prefix:
        pak_prefix = "A2/Content/Paks/"
    print(f"  Pak prefix: {pak_prefix}")

# Append pak files
with zipfile.ZipFile(obb_path, 'a', compression=zipfile.ZIP_STORED) as z:
    existing = set(z.namelist())
    added = 0
    for f in paks:
        src = os.path.join(pak_dir, f)
        arcname = pak_prefix + f
        if arcname in existing:
            print(f"  [skip] {arcname} (already there)")
            continue
        fsize = os.path.getsize(src)
        z.write(src, arcname)
        print(f"  [add]  {arcname} ({fsize:,} bytes)")
        added += 1
    print(f"\n  Added {added} file(s)")

# Verify
with zipfile.ZipFile(obb_path, 'r') as z:
    names = z.namelist()
    print(f"  Entries after: {len(names)}")
    found = [n for n in names if "EveryEnding" in n or "Cosmetics" in n or "Paks/" in n]
    for n in found:
        info = z.getinfo(n)
        print(f"  FOUND: {n} ({info.file_size:,} bytes)")

new_size = os.path.getsize(obb_path)
print(f"\n  Patched size: {new_size:,} bytes")
print("  OK")
PYEOF

if [ $? -ne 0 ]; then
    echo "[!] Patch failed, restoring original..."
    cp "$WORK_DIR/$OBB_NAME.original" "$WORK_DIR/$OBB_NAME"
    exit 1
fi

# Push patched OBB back
echo ""
echo "=== Pushing patched OBB to Quest ==="
echo "    ~2.8 GB over USB, expect 3-8 minutes..."
adb shell "su -c 'am force-stop $PACKAGE'" 2>/dev/null || true
adb push "$WORK_DIR/$OBB_NAME" "$OBB_REMOTE"

# Fix ownership/permissions
adb shell "su -c 'chmod 660 \"$OBB_REMOTE\"'" 2>/dev/null || true

echo "[+] Push complete"

# Verify
QUEST_SIZE=$(adb shell "su -c 'wc -c < \"$OBB_REMOTE\"'" 2>/dev/null | tr -d '\r\n ')
LOCAL_SIZE=$(stat -c %s "$WORK_DIR/$OBB_NAME")
echo "  Quest: $QUEST_SIZE bytes"
echo "  Local: $LOCAL_SIZE bytes"

echo ""
echo "================================================"
echo "  OBB patched and pushed"
echo "================================================"
echo ""
echo "  Launch OD now."
echo "  Every Ending menu: LEFT thumbstick click"
echo ""
echo "  To restore original:"
echo "    adb push $WORK_DIR/$OBB_NAME.original $OBB_REMOTE"
echo ""
