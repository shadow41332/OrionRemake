#!/bin/bash
# ============================================================
# OD Pak Mod Installer (root required)
# Pushes .pak/.ucas/.utoc mods to the game's Paks directory
# ============================================================

PACKAGE="com.AnotherAxiom.A2"
RED='\033[0;31m'; GREEN='\033[0;32m'
YELLOW='\033[1;33m'; CYAN='\033[0;36m'; NC='\033[0m'

echo -e "${CYAN}=== OD Pak Mod Installer ===${NC}"

# Check args
MOD_DIR="$1"
if [ -z "$MOD_DIR" ]; then
    echo "Usage: $0 <mod_folder_or_zip>"
    echo "  e.g. $0 ./every_ending_2.zip"
    echo "  e.g. $0 ./every_ending/"
    exit 1
fi

# If zip, extract first
if [[ "$MOD_DIR" == *.zip ]]; then
    TMP_DIR="/tmp/od_pakmod_$$"
    mkdir -p "$TMP_DIR"
    unzip -o "$MOD_DIR" -d "$TMP_DIR"
    MOD_DIR="$TMP_DIR"
fi

# Find .pak files
PAK_FILES=$(find "$MOD_DIR" -name "*.pak" 2>/dev/null)
UCAS_FILES=$(find "$MOD_DIR" -name "*.ucas" 2>/dev/null)
UTOC_FILES=$(find "$MOD_DIR" -name "*.utoc" 2>/dev/null)

if [ -z "$PAK_FILES" ]; then
    echo -e "${RED}No .pak files found in $MOD_DIR${NC}"
    exit 1
fi

echo -e "${GREEN}Found:${NC}"
echo "  .pak: $(echo "$PAK_FILES" | wc -l) files"
echo "  .ucas: $(echo "$UCAS_FILES" | wc -l) files"
echo "  .utoc: $(echo "$UTOC_FILES" | wc -l) files"

# Check device
adb devices | grep -q "device$" || { echo -e "${RED}No Quest.${NC}"; exit 1; }
adb shell "su -c 'id'" 2>/dev/null | grep -q "uid=0" || { echo -e "${RED}No root.${NC}"; exit 1; }

# Find game's pak directory
echo -e "\n${YELLOW}Locating OD's pak directory...${NC}"

# Check common UE5 paths
OBB_DIR="/sdcard/Android/obb/$PACKAGE"
DATA_DIR="/sdcard/Android/data/$PACKAGE"
INTERNAL_DIR="/data/data/$PACKAGE"

echo "  Checking OBB dir..."
adb shell "ls $OBB_DIR/" 2>/dev/null | head -5

echo "  Checking data dir..."
adb shell "ls $DATA_DIR/files/" 2>/dev/null | head -10

echo "  Looking for existing .pak files..."
PAK_LOCS=$(adb shell "su -c 'find /sdcard/Android/obb/$PACKAGE /sdcard/Android/data/$PACKAGE /data/data/$PACKAGE -name \"*.pak\" 2>/dev/null'" | head -20)
echo "$PAK_LOCS"

echo "  Looking for Patchbay..."
PB_CHECK=$(adb shell "pm path com.patchbay.app 2>/dev/null" | tr -d '\r')
if [ -n "$PB_CHECK" ]; then
    echo -e "${GREEN}  Patchbay is installed!${NC}"
    echo -e "${CYAN}  You can install the mod through Patchbay instead:${NC}"
    echo -e "${CYAN}  Open Patchbay > Install local > select the zip > enable > Apply${NC}"
fi

# Try multiple pak loading locations
echo -e "\n${YELLOW}Pushing mod files...${NC}"

# Method 1: UE5 loose pak directory (most UE5 games check here)
PAKS_PATH="$DATA_DIR/files/UE5Game/A2/Content/Paks"
echo "  Creating $PAKS_PATH..."
adb shell "su -c 'mkdir -p $PAKS_PATH'" 2>/dev/null

for f in $PAK_FILES $UCAS_FILES $UTOC_FILES; do
    fname=$(basename "$f")
    echo "  Pushing $fname..."
    adb push "$f" "/sdcard/Download/$fname" 2>/dev/null
    adb shell "su -c 'cp /sdcard/Download/$fname $PAKS_PATH/$fname'" 2>/dev/null
    adb shell "su -c 'chmod 644 $PAKS_PATH/$fname'" 2>/dev/null
done

# Method 2: Also try the OBB-adjacent directory
PAKS_PATH2="$OBB_DIR"
for f in $PAK_FILES $UCAS_FILES $UTOC_FILES; do
    fname=$(basename "$f")
    adb shell "su -c 'cp /sdcard/Download/$fname $PAKS_PATH2/$fname'" 2>/dev/null
done

# Method 3: internal data paks dir
PAKS_PATH3="$INTERNAL_DIR/files/Content/Paks"
adb shell "su -c 'mkdir -p $PAKS_PATH3'" 2>/dev/null
for f in $PAK_FILES $UCAS_FILES $UTOC_FILES; do
    fname=$(basename "$f")
    adb shell "su -c 'cp /sdcard/Download/$fname $PAKS_PATH3/$fname'" 2>/dev/null
    adb shell "su -c 'chmod 644 $PAKS_PATH3/$fname'" 2>/dev/null
done

echo -e "\n${GREEN}Mod files pushed to 3 locations:${NC}"
echo "  1. $PAKS_PATH"
echo "  2. $PAKS_PATH2"
echo "  3. $PAKS_PATH3"

echo -e "\n${YELLOW}Verifying...${NC}"
adb shell "su -c 'ls -la $PAKS_PATH/*.pak'" 2>/dev/null
adb shell "su -c 'ls -la $PAKS_PATH3/*.pak'" 2>/dev/null

echo -e "\n${CYAN}Now launch OD with launch2.sh and check if the mod loads.${NC}"
echo -e "${CYAN}If it doesn't auto-load, Patchbay is needed to patch the OBB.${NC}"
echo -e "${CYAN}Or use the Kestrel app which handles OBB patching automatically.${NC}"
