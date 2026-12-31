#!/bin/bash
# ============================================================
# OBB Patcher for OD - Adds pak mods into the OBB ZIP
# The OBB is a standard ZIP, so we can add entries directly
# ============================================================

PACKAGE="com.AnotherAxiom.A2"
OBB_DIR="/sdcard/Android/obb/$PACKAGE"
OBB_NAME="main.101077954.com.AnotherAxiom.A2.obb"
OBB_PATH="$OBB_DIR/$OBB_NAME"
WORK="/data/local/tmp/obb_patch"

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
NC='\033[0m'

echo -e "${CYAN}================================================${NC}"
echo -e "${CYAN}  OD OBB Patcher${NC}"
echo -e "${CYAN}================================================${NC}"

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PAK_DIR="$SCRIPT_DIR/everyending"
if [ ! -f "$PAK_DIR/A2-Android_ASTC_EveryEnding_P.pak" ]; then
    echo -e "${RED}No pak files found in $PAK_DIR${NC}"
    exit 1
fi

if ! adb devices | grep -q "device$"; then
    echo -e "${RED}No Quest.${NC}"; exit 1
fi
echo -e "${GREEN}Quest connected.${NC}"

ROOT_CHECK=$(adb shell "su -c 'id'" 2>/dev/null)
if ! echo "$ROOT_CHECK" | grep -q "uid=0"; then
    echo -e "${RED}No root.${NC}"; exit 1
fi
echo -e "${GREEN}Root OK.${NC}"

# Check OBB exists
echo -e "\n${YELLOW}=== Checking OBB ===${NC}"
OBB_SIZE=$(adb shell "su -c 'wc -c < \"$OBB_PATH\"'" 2>/dev/null | tr -d '\r\n ')
echo "  OBB: $OBB_PATH"
echo "  Size: $OBB_SIZE bytes"

if [ -z "$OBB_SIZE" ] || [ "$OBB_SIZE" = "0" ]; then
    echo -e "${RED}OBB not found!${NC}"
    exit 1
fi

# Step 1: Push pak files to Quest
echo -e "\n${YELLOW}=== Step 1: Pushing pak files ===${NC}"
adb shell "su -c 'mkdir -p $WORK'"
adb push "$PAK_DIR/A2-Android_ASTC_EveryEnding_P.pak" "$WORK/"
adb push "$PAK_DIR/A2-Android_ASTC_EveryEnding_P.ucas" "$WORK/"
adb push "$PAK_DIR/A2-Android_ASTC_EveryEnding_P.utoc" "$WORK/"

# Step 2: Backup OBB
echo -e "\n${YELLOW}=== Step 2: Backing up OBB ===${NC}"
BACKUP="$OBB_DIR/${OBB_NAME}.backup"
HAS_BACKUP=$(adb shell "su -c 'test -f \"$BACKUP\" && echo yes'" | tr -d '\r\n')
if [ "$HAS_BACKUP" = "yes" ]; then
    echo -e "  ${GREEN}Backup already exists, skipping${NC}"
else
    echo "  Backing up OBB (2.78 GB, this takes a minute)..."
    adb shell "su -c 'cp \"$OBB_PATH\" \"$BACKUP\"'"
    echo -e "  ${GREEN}Backup saved${NC}"
fi

# Step 3: List current OBB contents (first few entries)
echo -e "\n${YELLOW}=== Step 3: OBB contents (first entries) ===${NC}"
# Use Python on Quest to list zip entries since unzip may not exist
adb shell "su -c 'cd $WORK && cat > list_obb.py << \"PYEOF\"
import zipfile, sys
try:
    z = zipfile.ZipFile(sys.argv[1], \"r\")
    for i, e in enumerate(z.namelist()):
        if i < 20: print(e, z.getinfo(e).file_size)
    print(\"... total entries:\", len(z.namelist()))
    z.close()
except Exception as ex:
    print(\"ERROR:\", ex)
PYEOF
'" 2>/dev/null

# Try python3 first, then python
PYOUT=$(adb shell "su -c 'python3 $WORK/list_obb.py \"$OBB_PATH\" 2>/dev/null || python $WORK/list_obb.py \"$OBB_PATH\" 2>/dev/null'")
if [ -n "$PYOUT" ]; then
    echo "$PYOUT"
else
    echo "  No python on Quest, using zip command..."
    adb shell "su -c 'unzip -l \"$OBB_PATH\" 2>/dev/null | head -25'"
fi

# Step 4: Patch the OBB by appending pak files into the ZIP
echo -e "\n${YELLOW}=== Step 4: Patching OBB ===${NC}"
echo "  Adding pak mod files into the OBB ZIP..."

# Use the zip command on Quest to add files to the existing ZIP
# The -j flag stores just the filename without the path
# The -0 flag stores without compression (paks are already compressed)
adb shell "su -c 'which zip'" 2>/dev/null
HAS_ZIP=$(adb shell "su -c 'which zip 2>/dev/null'" | tr -d '\r\n')

if [ -n "$HAS_ZIP" ]; then
    echo "  Using zip command on Quest..."
    # Add the pak files into a subdirectory matching the game's pak structure
    # First find the existing pak path inside the OBB
    PAK_PREFIX=$(echo "$PYOUT" | grep "\.pak" | head -1 | awk '{print $1}' | sed 's|/[^/]*$||')
    if [ -z "$PAK_PREFIX" ]; then
        PAK_PREFIX="Engine/Content/Paks"
    fi
    echo "  Pak prefix in OBB: $PAK_PREFIX"

    # Create directory structure and add
    adb shell "su -c 'cd $WORK && mkdir -p \"$PAK_PREFIX\" && cp A2-Android_ASTC_EveryEnding_P.* \"$PAK_PREFIX/\"'"
    adb shell "su -c 'cd $WORK && zip -r -0 \"$OBB_PATH\" \"$PAK_PREFIX/A2-Android_ASTC_EveryEnding_P.pak\" \"$PAK_PREFIX/A2-Android_ASTC_EveryEnding_P.ucas\" \"$PAK_PREFIX/A2-Android_ASTC_EveryEnding_P.utoc\"'"
    echo -e "  ${GREEN}Patched with zip${NC}"
else
    echo "  No zip command on Quest. Using Python to patch..."
    # Write a Python script to add entries to the ZIP
    adb shell "su -c 'cat > $WORK/patch_obb.py << \"PYEOF\"
import zipfile, sys, os

obb = sys.argv[1]
work = sys.argv[2]

# Find the pak directory prefix inside the OBB
z = zipfile.ZipFile(obb, \"r\")
names = z.namelist()
pak_prefix = \"\"
for n in names:
    if n.endswith(\".pak\"):
        pak_prefix = os.path.dirname(n)
        break
if not pak_prefix:
    # Default UE4 structure
    pak_prefix = next((os.path.dirname(n) for n in names if \"/Content/Paks/\" in n), \"\")
z.close()

print(\"Existing pak prefix:\", pak_prefix if pak_prefix else \"(root)\")
print(\"Total entries before:\", len(names))

# Add the mod paks into the OBB ZIP
z = zipfile.ZipFile(obb, \"a\", compression=zipfile.ZIP_STORED)

files = [
    \"A2-Android_ASTC_EveryEnding_P.pak\",
    \"A2-Android_ASTC_EveryEnding_P.ucas\",
    \"A2-Android_ASTC_EveryEnding_P.utoc\",
]

for f in files:
    src = os.path.join(work, f)
    if not os.path.exists(src):
        print(\"SKIP (missing):\", f)
        continue
    # Add at the same level as existing paks
    if pak_prefix:
        arcname = pak_prefix + \"/\" + f
    else:
        arcname = f
    # Remove existing entry if present
    if arcname in names:
        print(\"Already in OBB:\", arcname)
        continue
    z.write(src, arcname, compress_type=zipfile.ZIP_STORED)
    print(\"Added:\", arcname, os.path.getsize(src), \"bytes\")

z.close()

# Verify
z2 = zipfile.ZipFile(obb, \"r\")
print(\"Total entries after:\", len(z2.namelist()))
for n in z2.namelist():
    if \"EveryEnding\" in n:
        print(\"FOUND:\", n, z2.getinfo(n).file_size)
z2.close()
print(\"DONE\")
PYEOF
'"

    RESULT=$(adb shell "su -c 'python3 $WORK/patch_obb.py \"$OBB_PATH\" \"$WORK\" 2>&1 || python $WORK/patch_obb.py \"$OBB_PATH\" \"$WORK\" 2>&1'")
    echo "$RESULT"

    if echo "$RESULT" | grep -q "DONE"; then
        echo -e "  ${GREEN}OBB patched successfully!${NC}"
    else
        echo -e "  ${RED}Python patch failed. Trying manual append...${NC}"
        # Last resort: use dd/cat to append (won't work for ZIP but worth trying)
        echo "  Manual ZIP patching not available without zip or python."
        echo "  Install python3 on Quest: pkg install python"
        exit 1
    fi
fi

# Step 5: Verify new OBB size
echo -e "\n${YELLOW}=== Step 5: Verify ===${NC}"
NEW_SIZE=$(adb shell "su -c 'wc -c < \"$OBB_PATH\"'" | tr -d '\r\n ')
echo "  Original: $OBB_SIZE bytes"
echo "  Patched:  $NEW_SIZE bytes"

if [ "$NEW_SIZE" -gt "$OBB_SIZE" ] 2>/dev/null; then
    DIFF=$((NEW_SIZE - OBB_SIZE))
    echo -e "  ${GREEN}OBB grew by $DIFF bytes (mod files added)${NC}"
else
    echo -e "  ${YELLOW}Size unchanged, patch may not have worked${NC}"
fi

# Step 6: Force stop and relaunch
echo -e "\n${YELLOW}=== Step 6: Restart OD ===${NC}"
adb shell "am force-stop $PACKAGE" 2>/dev/null
echo "  OD stopped. Launch it now."

echo -e "\n${GREEN}================================================${NC}"
echo -e "${GREEN}  OBB Patch Complete${NC}"
echo -e "${GREEN}================================================${NC}"
echo ""
echo "  Launch OD and click LEFT thumbstick for menu."
echo ""
echo "  To restore original OBB:"
echo "    adb shell \"su -c 'cp \\\"$BACKUP\\\" \\\"$OBB_PATH\\\"'\""
echo ""

# Cleanup
adb shell "su -c 'rm -rf $WORK'" 2>/dev/null
