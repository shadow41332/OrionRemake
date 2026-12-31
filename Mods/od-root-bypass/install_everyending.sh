#!/bin/bash
# ============================================================
# Install Every Ending mod for OD (Quest, root required)
# Tries multiple UE4 pak loading paths
# ============================================================

PACKAGE="com.AnotherAxiom.A2"
PROJECT="A2"

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
NC='\033[0m'

echo -e "${CYAN}================================================${NC}"
echo -e "${CYAN}  Every Ending Pak Mod Installer${NC}"
echo -e "${CYAN}================================================${NC}"

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

# Find pak files
PAK_DIR=""
for dir in "$SCRIPT_DIR/everyending" "$SCRIPT_DIR" "$HOME/OrionRemake/Mods/od-root-bypass/everyending"; do
    if [ -f "$dir/A2-Android_ASTC_EveryEnding_P.pak" ]; then
        PAK_DIR="$dir"
        break
    fi
done
if [ -z "$PAK_DIR" ]; then
    echo -e "${RED}Cannot find pak files.${NC}"
    exit 1
fi
echo -e "${GREEN}Pak files: $PAK_DIR${NC}"

# Check ADB + root
if ! adb devices | grep -q "device$"; then
    echo -e "${RED}No Quest.${NC}"; exit 1
fi
echo -e "${GREEN}Quest connected.${NC}"

ROOT_CHECK=$(adb shell "su -c 'id'" 2>/dev/null)
if ! echo "$ROOT_CHECK" | grep -q "uid=0"; then
    echo -e "${RED}No root.${NC}"; exit 1
fi
echo -e "${GREEN}Root OK.${NC}"

# Step 1: Find the OBB
echo -e "\n${YELLOW}=== Locating OD files ===${NC}"
echo "  OBB directory:"
adb shell "ls -la /sdcard/Android/obb/$PACKAGE/ 2>/dev/null"
echo "  Data directory:"
adb shell "ls /sdcard/Android/data/$PACKAGE/ 2>/dev/null"
echo "  Internal data:"
adb shell "su -c 'ls /data/data/$PACKAGE/ 2>/dev/null'"

# Step 2: Push pak files to Quest temp
echo -e "\n${YELLOW}=== Pushing pak files to Quest ===${NC}"
adb push "$PAK_DIR/A2-Android_ASTC_EveryEnding_P.pak" /data/local/tmp/
adb push "$PAK_DIR/A2-Android_ASTC_EveryEnding_P.ucas" /data/local/tmp/
adb push "$PAK_DIR/A2-Android_ASTC_EveryEnding_P.utoc" /data/local/tmp/

# Step 3: Try ALL known UE4 Android pak paths
echo -e "\n${YELLOW}=== Installing to UE4 pak paths ===${NC}"

PATHS=(
    # Standard UE4 external content paths
    "/sdcard/UE4Game/$PROJECT/$PROJECT/Content/Paks"
    "/sdcard/UE4Game/$PROJECT/Content/Paks"
    "/sdcard/Android/data/$PACKAGE/files/UE4Game/$PROJECT/Content/Paks"
    "/sdcard/Android/data/$PACKAGE/files/UE4Game/$PROJECT/$PROJECT/Content/Paks"
    # OBB directory (some games read extra paks from here)
    "/sdcard/Android/obb/$PACKAGE"
    # Direct Content/Paks alongside OBB
    "/sdcard/Android/data/$PACKAGE/files/Content/Paks"
    "/sdcard/Android/data/$PACKAGE/files/$PROJECT/Content/Paks"
)

for P in "${PATHS[@]}"; do
    echo -e "  ${CYAN}Trying: $P${NC}"
    adb shell "su -c 'mkdir -p \"$P\"'" 2>/dev/null
    adb shell "su -c 'cp /data/local/tmp/A2-Android_ASTC_EveryEnding_P.pak \"$P/\"'" 2>/dev/null
    adb shell "su -c 'cp /data/local/tmp/A2-Android_ASTC_EveryEnding_P.ucas \"$P/\"'" 2>/dev/null
    adb shell "su -c 'cp /data/local/tmp/A2-Android_ASTC_EveryEnding_P.utoc \"$P/\"'" 2>/dev/null
    adb shell "su -c 'chmod 644 \"$P\"/A2-Android_ASTC_EveryEnding_P.*'" 2>/dev/null
    # Verify
    CHECK=$(adb shell "su -c 'ls \"$P/A2-Android_ASTC_EveryEnding_P.pak\" 2>/dev/null'")
    if [ -n "$CHECK" ]; then
        echo -e "    ${GREEN}Installed OK${NC}"
    fi
done

# Step 4: Also try to find and patch alongside existing paks inside the APK split
echo -e "\n${YELLOW}=== Checking APK/split locations ===${NC}"
APK_BASE=$(adb shell "pm path $PACKAGE" 2>/dev/null | head -1 | sed 's/package://' | tr -d '\r\n')
APK_DIR=$(dirname "$APK_BASE" 2>/dev/null)
echo "  APK dir: $APK_DIR"

# List all split APKs (OD may use split APKs with paks inside)
adb shell "ls -la $APK_DIR/" 2>/dev/null

# Look for pak files in the APK directory
echo "  Searching for paks in app directory..."
FOUND_PAKS=$(adb shell "su -c 'find \"$APK_DIR\" -name \"*.pak\" 2>/dev/null'")
if [ -n "$FOUND_PAKS" ]; then
    echo -e "  ${GREEN}Found existing paks:${NC}"
    echo "  $FOUND_PAKS"
    # Install alongside them
    FIRST_PAK=$(echo "$FOUND_PAKS" | head -1 | tr -d '\r\n')
    PAK_PARENT=$(dirname "$FIRST_PAK")
    echo "  Installing to: $PAK_PARENT"
    adb shell "su -c 'cp /data/local/tmp/A2-Android_ASTC_EveryEnding_P.pak \"$PAK_PARENT/\"'"
    adb shell "su -c 'cp /data/local/tmp/A2-Android_ASTC_EveryEnding_P.ucas \"$PAK_PARENT/\"'"
    adb shell "su -c 'cp /data/local/tmp/A2-Android_ASTC_EveryEnding_P.utoc \"$PAK_PARENT/\"'"
    adb shell "su -c 'chmod 644 \"$PAK_PARENT\"/A2-Android_ASTC_EveryEnding_P.*'"
    echo -e "  ${GREEN}Done${NC}"
else
    echo "  No pak files found in APK dir"
fi

# Check OBB structure
echo -e "\n${YELLOW}=== OBB info ===${NC}"
OBB_FILE=$(adb shell "ls /sdcard/Android/obb/$PACKAGE/*.obb 2>/dev/null" | head -1 | tr -d '\r\n')
if [ -n "$OBB_FILE" ]; then
    echo "  OBB: $OBB_FILE"
    OBB_SIZE=$(adb shell "su -c 'wc -c < \"$OBB_FILE\"'" | tr -d '\r\n')
    echo "  Size: $OBB_SIZE bytes"
    # Check OBB magic bytes
    echo "  Header (hex):"
    adb shell "su -c 'xxd -l 32 \"$OBB_FILE\"'" 2>/dev/null
else
    echo "  No OBB file found (game might use split APKs)"
fi

echo -e "\n${GREEN}================================================${NC}"
echo -e "${GREEN}  Installation complete${NC}"
echo -e "${GREEN}================================================${NC}"
echo ""
echo "  Pak files installed to all UE4 paths."
echo "  Try launching OD now."
echo ""
echo "  If the mod loads, the Every Ending menu opens with:"
echo "    LEFT thumbstick click"
echo ""
echo "  If the mod doesn't load, the game likely only reads"
echo "  paks from inside its OBB. In that case you need the"
echo "  OBB patcher (orion_obbpatch.jar from Kestrel/Driftrinth)."
echo ""
