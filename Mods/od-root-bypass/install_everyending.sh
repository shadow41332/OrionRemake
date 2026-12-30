#!/bin/bash
# ============================================================
# Install Every Ending mod for OD (Quest, root required)
# Pushes pak files directly into OD's pak loading path
# ============================================================

PACKAGE="com.AnotherAxiom.A2"
QUEST_TMP="/data/local/tmp"

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
NC='\033[0m'

echo -e "${CYAN}================================================${NC}"
echo -e "${CYAN}  Every Ending Installer${NC}"
echo -e "${CYAN}================================================${NC}"

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

# Find the pak files
PAK_DIR=""
for dir in "$SCRIPT_DIR/everyending" "$SCRIPT_DIR" "$HOME/OrionRemake/Mods/od-root-bypass/everyending" "$HOME/OrionRemake/Mods/everyending" "$HOME/Downloads" "/mnt/chromeos/MyFiles/Downloads"; do
    if [ -f "$dir/A2-Android_ASTC_EveryEnding_P.pak" ]; then
        PAK_DIR="$dir"
        break
    fi
done

if [ -z "$PAK_DIR" ]; then
    echo -e "${RED}Cannot find Every Ending pak files.${NC}"
    echo "  Place A2-Android_ASTC_EveryEnding_P.pak, .ucas, .utoc in:"
    echo "  $SCRIPT_DIR/everyending/"
    exit 1
fi

echo -e "${GREEN}Found pak files in: $PAK_DIR${NC}"

# Check ADB
if ! adb devices | grep -q "device$"; then
    echo -e "${RED}No Quest connected.${NC}"
    exit 1
fi
echo -e "${GREEN}Quest connected.${NC}"

# Check root
ROOT_CHECK=$(adb shell "su -c 'id'" 2>/dev/null)
if ! echo "$ROOT_CHECK" | grep -q "uid=0"; then
    echo -e "${RED}No root.${NC}"
    exit 1
fi
echo -e "${GREEN}Root OK.${NC}"

# Find OD's pak directory
echo -e "\n${YELLOW}Finding OD pak directory...${NC}"

# Method 1: Check standard UE4 Android paths
OD_DATA=$(adb shell "pm path $PACKAGE" 2>/dev/null | head -1 | sed 's/package://' | sed 's/base.apk//')
echo "  APK path: $OD_DATA"

# Method 2: Search for existing paks
echo "  Searching for existing pak files..."
PAK_LOCATIONS=$(adb shell "su -c 'find /data/app -name \"*.pak\" 2>/dev/null | head -5'")
echo "  Found: $PAK_LOCATIONS"

# Common UE4 Android pak locations with root
GAME_DIR=$(adb shell "su -c 'ls -d /data/app/*AnotherAxiom* 2>/dev/null || ls -d /data/app/*A2* 2>/dev/null'" | head -1 | tr -d '\r\n')
echo "  Game dir: $GAME_DIR"

# Check for Paks subdirectory
echo "  Checking pak locations..."
adb shell "su -c 'find $GAME_DIR -name \"*.pak\" -o -name \"*.ucas\" -o -name \"*.utoc\" 2>/dev/null'" 2>/dev/null | head -10

# Also check external storage
adb shell "ls /sdcard/Android/data/$PACKAGE/ 2>/dev/null" | head -5
adb shell "ls /sdcard/Android/obb/$PACKAGE/ 2>/dev/null" | head -5

# Try multiple installation methods
echo -e "\n${YELLOW}Installing pak files...${NC}"

# Method A: Push to /sdcard location (game might read from here)
SDCARD_PAKS="/sdcard/Android/data/$PACKAGE/files/UE4Game/A2/Content/Paks"
echo "  Trying: $SDCARD_PAKS"
adb shell "mkdir -p '$SDCARD_PAKS'" 2>/dev/null
adb push "$PAK_DIR/A2-Android_ASTC_EveryEnding_P.pak" "$SDCARD_PAKS/" 2>&1 | tail -1
adb push "$PAK_DIR/A2-Android_ASTC_EveryEnding_P.ucas" "$SDCARD_PAKS/" 2>&1 | tail -1
adb push "$PAK_DIR/A2-Android_ASTC_EveryEnding_P.utoc" "$SDCARD_PAKS/" 2>&1 | tail -1

# Method B: Push alongside the game's existing pak (needs root)
echo ""
echo "  Finding game's Content/Paks directory..."
INTERNAL_PAKS=$(adb shell "su -c 'find /data/app -path \"*AnotherAxiom*\" -name \"*.pak\" 2>/dev/null'" | head -1 | tr -d '\r\n')
if [ -n "$INTERNAL_PAKS" ]; then
    INTERNAL_DIR=$(dirname "$INTERNAL_PAKS")
    echo "  Found internal Paks at: $INTERNAL_DIR"
    adb push "$PAK_DIR/A2-Android_ASTC_EveryEnding_P.pak" "$QUEST_TMP/ee_pak.pak" 2>&1 | tail -1
    adb push "$PAK_DIR/A2-Android_ASTC_EveryEnding_P.ucas" "$QUEST_TMP/ee_pak.ucas" 2>&1 | tail -1
    adb push "$PAK_DIR/A2-Android_ASTC_EveryEnding_P.utoc" "$QUEST_TMP/ee_pak.utoc" 2>&1 | tail -1
    adb shell "su -c 'cp $QUEST_TMP/ee_pak.pak $INTERNAL_DIR/A2-Android_ASTC_EveryEnding_P.pak'"
    adb shell "su -c 'cp $QUEST_TMP/ee_pak.ucas $INTERNAL_DIR/A2-Android_ASTC_EveryEnding_P.ucas'"
    adb shell "su -c 'cp $QUEST_TMP/ee_pak.utoc $INTERNAL_DIR/A2-Android_ASTC_EveryEnding_P.utoc'"
    adb shell "su -c 'chmod 644 $INTERNAL_DIR/A2-Android_ASTC_EveryEnding_P.*'"
    echo -e "${GREEN}  Copied to internal Paks directory.${NC}"
else
    echo -e "${YELLOW}  No internal pak found. Checking OBB...${NC}"
    # Method C: Check OBB directory
    OBB_DIR="/sdcard/Android/obb/$PACKAGE"
    adb shell "ls $OBB_DIR 2>/dev/null"
fi

# Method C: Patchbay directory (if Patchbay is installed)
PB_CHECK=$(adb shell "pm path com.patchbay.app 2>/dev/null || pm path quest.patchbay 2>/dev/null || pm path com.patchbay 2>/dev/null")
if [ -n "$PB_CHECK" ]; then
    echo -e "${GREEN}  Patchbay detected!${NC}"
    PB_MODS="/sdcard/Patchbay/$PACKAGE/mods"
    adb shell "mkdir -p '$PB_MODS/every_ending'" 2>/dev/null
    adb push "$PAK_DIR/A2-Android_ASTC_EveryEnding_P.pak" "$PB_MODS/every_ending/" 2>&1 | tail -1
    adb push "$PAK_DIR/A2-Android_ASTC_EveryEnding_P.ucas" "$PB_MODS/every_ending/" 2>&1 | tail -1
    adb push "$PAK_DIR/A2-Android_ASTC_EveryEnding_P.utoc" "$PB_MODS/every_ending/" 2>&1 | tail -1
    adb push "$PAK_DIR/mod.json" "$PB_MODS/every_ending/" 2>&1 | tail -1
    echo -e "${GREEN}  Installed to Patchbay mods.${NC}"
    echo "  Open Patchbay, enable every_ending, hit Apply."
else
    echo -e "${YELLOW}  Patchbay not installed.${NC}"
    echo "  Install Patchbay from: https://patchbay.dev"
    echo "  Then run this script again."
fi

echo -e "\n${GREEN}================================================${NC}"
echo -e "${GREEN}  Installation attempted.${NC}"
echo -e "${GREEN}================================================${NC}"
echo ""
echo "  Pak files pushed to multiple locations."
echo "  If the mod doesn't load, you need Patchbay:"
echo "    1. Install Patchbay on your Quest"
echo "    2. Open Patchbay, go to OD"
echo "    3. Install local -> select the zip"
echo "    4. Enable every_ending, hit Apply"
echo "    5. Launch OD (click left stick for menu)"
echo ""
echo "  Every Ending controls:"
echo "    Open menu:  Click LEFT thumbstick"
echo "    Navigate:   Point with RIGHT hand"
echo "    Select:     Squeeze RIGHT GRIP or trigger"
echo ""
