#!/bin/bash
# ============================================================
# OD Root Bypass Launcher
# Null Meridian Interactive
#
# Runs on your Chromebook/PC. Pushes frida-inject + script
# to Quest, starts OD, injects the bypass.
#
# Requirements:
#   - Quest connected via USB with adb
#   - Quest is ROOTED (adb root works)
#   - OD installed (com.AnotherAxiom.A2)
# ============================================================

PACKAGE="com.AnotherAxiom.A2"
SCRIPT_NAME="od_bypass.js"
FRIDA_BIN="frida-inject"
QUEST_DIR="/data/local/tmp/nm"

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
NC='\033[0m'

echo -e "${CYAN}================================================${NC}"
echo -e "${CYAN}  OD Root Bypass Launcher${NC}"
echo -e "${CYAN}  Null Meridian Interactive${NC}"
echo -e "${CYAN}================================================${NC}"

# Check adb connection
echo -e "\n${YELLOW}[1/6] Checking ADB connection...${NC}"
if ! adb devices | grep -q "device$"; then
    echo -e "${RED}No Quest detected. Connect via USB and enable ADB.${NC}"
    exit 1
fi
echo -e "${GREEN}Quest connected.${NC}"

# Check root
echo -e "\n${YELLOW}[2/6] Checking root access...${NC}"
ROOT_CHECK=$(adb shell "su -c 'id'" 2>/dev/null)
if echo "$ROOT_CHECK" | grep -q "uid=0"; then
    echo -e "${GREEN}Root access confirmed.${NC}"
    SU_PREFIX="su -c"
else
    echo -e "${RED}Root access failed. Is your Quest rooted?${NC}"
    echo -e "Output: $ROOT_CHECK"
    exit 1
fi

# Check OD installed
echo -e "\n${YELLOW}[3/6] Checking Orion Drift installation...${NC}"
OD_PATH=$(adb shell "pm path $PACKAGE" 2>/dev/null)
if [ -z "$OD_PATH" ]; then
    echo -e "${RED}Orion Drift not installed ($PACKAGE)${NC}"
    exit 1
fi
echo -e "${GREEN}OD found: $OD_PATH${NC}"

# Push files to Quest
echo -e "\n${YELLOW}[4/6] Pushing files to Quest...${NC}"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

# Find the script and binary (check multiple locations)
SCRIPT_FILE=""
FRIDA_FILE=""

for dir in "$SCRIPT_DIR" "$SCRIPT_DIR/../jollys-loader/assets" "$SCRIPT_DIR/.."; do
    [ -f "$dir/$SCRIPT_NAME" ] && SCRIPT_FILE="$dir/$SCRIPT_NAME"
    [ -f "$dir/$FRIDA_BIN" ] && FRIDA_FILE="$dir/$FRIDA_BIN"
done

if [ -z "$SCRIPT_FILE" ]; then
    echo -e "${RED}Cannot find $SCRIPT_NAME${NC}"
    exit 1
fi
if [ -z "$FRIDA_FILE" ]; then
    echo -e "${RED}Cannot find $FRIDA_BIN${NC}"
    echo -e "Download frida-inject for arm64 from: https://github.com/frida/frida/releases"
    exit 1
fi

echo "  Script: $SCRIPT_FILE"
echo "  Binary: $FRIDA_FILE"

adb shell "mkdir -p $QUEST_DIR" 2>/dev/null
adb push "$SCRIPT_FILE" "$QUEST_DIR/$SCRIPT_NAME"
adb push "$FRIDA_FILE" "$QUEST_DIR/$FRIDA_BIN"
adb shell "chmod 755 $QUEST_DIR/$FRIDA_BIN"

echo -e "${GREEN}Files pushed.${NC}"

# Kill existing OD if running
echo -e "\n${YELLOW}[5/6] Starting Orion Drift...${NC}"
adb shell "am force-stop $PACKAGE" 2>/dev/null
sleep 1

# Start OD
adb shell "am start -n $PACKAGE/com.epicgames.unreal.GameActivity"
echo "Waiting for OD to start..."
sleep 4

# Get PID
OD_PID=$(adb shell "pidof $PACKAGE" 2>/dev/null | tr -d '\r\n')
if [ -z "$OD_PID" ]; then
    echo -e "${RED}OD process not found. It may have crashed on start.${NC}"
    echo "Trying again with longer wait..."
    sleep 3
    OD_PID=$(adb shell "pidof $PACKAGE" 2>/dev/null | tr -d '\r\n')
    if [ -z "$OD_PID" ]; then
        echo -e "${RED}OD still not running. Check if the APK is installed correctly.${NC}"
        exit 1
    fi
fi
echo -e "${GREEN}OD running (PID: $OD_PID)${NC}"

# Inject
echo -e "\n${YELLOW}[6/6] Injecting bypass...${NC}"
echo "Running frida-inject as root..."
adb shell "$SU_PREFIX '$QUEST_DIR/$FRIDA_BIN -p $OD_PID -s $QUEST_DIR/$SCRIPT_NAME --no-pause'" &
INJECT_PID=$!

echo -e "\n${GREEN}================================================${NC}"
echo -e "${GREEN}  BYPASS ACTIVE${NC}"
echo -e "${GREEN}================================================${NC}"
echo -e "  Process:  $PACKAGE (PID $OD_PID)"
echo -e "  Script:   od_bypass.js v3.0"
echo -e "  Features:"
echo -e "    - Entitlement bypass (OFFLINE MODE)"
echo -e "    - Exit blocker (30s startup window)"
echo -e "    - SSL pinning bypass"
echo -e "    - All cosmetics unlocked"
echo -e "    - Admin role spoof"
echo -e "    - God Mic enabled"
echo -e "    - Infinite Driftium"
echo -e "    - Mod menu (via RPC)"
echo -e "    - Physics hacks"
echo -e "    - Mothership API blocker (offline safe)"
echo -e ""
echo -e "  ${CYAN}Press Ctrl+C to stop.${NC}"
echo -e "${GREEN}================================================${NC}"

# Keep running until user stops
wait $INJECT_PID 2>/dev/null
