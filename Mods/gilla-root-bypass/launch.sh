#!/bin/bash
# ============================================================
# Gilla Root Bypass Launcher
#
# Runs on your Chromebook/PC. Pushes frida-inject + script
# to Quest, starts Gilla, injects the bypass.
#
# Requirements:
#   - Quest connected via USB with adb
#   - Quest is ROOTED (adb root works)
#   - Gilla installed (com.playgilla.gilla)
# ============================================================

PACKAGE="com.playgilla.gilla"
ACTIVITY="com.gilla.guard.GillaGameActivity"
SCRIPT_NAME="gilla_hooks.js"
FRIDA_BIN="frida-inject"
QUEST_DIR="/data/local/tmp/nm"

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
NC='\033[0m'

echo -e "${CYAN}================================================${NC}"
echo -e "${CYAN}  Gilla Root Bypass Launcher${NC}"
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
    exit 1
fi

# Check Gilla installed
echo -e "\n${YELLOW}[3/6] Checking Gilla installation...${NC}"
GILLA_PATH=$(adb shell "pm path $PACKAGE" 2>/dev/null)
if [ -z "$GILLA_PATH" ]; then
    echo -e "${RED}Gilla not installed ($PACKAGE)${NC}"
    exit 1
fi
echo -e "${GREEN}Gilla found: $GILLA_PATH${NC}"

# Push files to Quest
echo -e "\n${YELLOW}[4/6] Pushing files to Quest...${NC}"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

SCRIPT_FILE=""
FRIDA_FILE=""

for dir in "$SCRIPT_DIR" "$SCRIPT_DIR/../jollys-loader/assets" "$SCRIPT_DIR/../od-root-bypass"; do
    [ -f "$dir/$SCRIPT_NAME" ] && SCRIPT_FILE="$dir/$SCRIPT_NAME"
    [ -f "$dir/$FRIDA_BIN" ] && FRIDA_FILE="$dir/$FRIDA_BIN"
done

if [ -z "$SCRIPT_FILE" ]; then
    echo -e "${RED}Cannot find $SCRIPT_NAME${NC}"
    exit 1
fi
if [ -z "$FRIDA_FILE" ]; then
    echo -e "${RED}Cannot find $FRIDA_BIN${NC}"
    exit 1
fi

echo "  Script: $SCRIPT_FILE"
echo "  Binary: $FRIDA_FILE"

adb shell "mkdir -p $QUEST_DIR" 2>/dev/null
adb push "$SCRIPT_FILE" "$QUEST_DIR/$SCRIPT_NAME"
adb push "$FRIDA_FILE" "$QUEST_DIR/$FRIDA_BIN"
adb shell "chmod 755 $QUEST_DIR/$FRIDA_BIN"

echo -e "${GREEN}Files pushed.${NC}"

# Kill existing Gilla if running
echo -e "\n${YELLOW}[5/6] Starting Gilla...${NC}"
adb shell "am force-stop $PACKAGE" 2>/dev/null
sleep 1

# Start Gilla
adb shell "am start -n $PACKAGE/$ACTIVITY"
echo "Waiting for Gilla to start..."
sleep 4

# Get PID
GILLA_PID=$(adb shell "pidof $PACKAGE" 2>/dev/null | tr -d '\r\n')
if [ -z "$GILLA_PID" ]; then
    echo -e "${RED}Gilla process not found. Trying with longer wait...${NC}"
    sleep 3
    GILLA_PID=$(adb shell "pidof $PACKAGE" 2>/dev/null | tr -d '\r\n')
    if [ -z "$GILLA_PID" ]; then
        echo -e "${RED}Gilla still not running.${NC}"
        exit 1
    fi
fi
echo -e "${GREEN}Gilla running (PID: $GILLA_PID)${NC}"

# Inject
echo -e "\n${YELLOW}[6/6] Injecting bypass...${NC}"
echo "Running frida-inject as root..."
adb shell "$SU_PREFIX '$QUEST_DIR/$FRIDA_BIN -p $GILLA_PID -s $QUEST_DIR/$SCRIPT_NAME'" &
INJECT_PID=$!

echo -e "\n${GREEN}================================================${NC}"
echo -e "${GREEN}  INJECTED${NC}"
echo -e "${GREEN}================================================${NC}"
echo -e "  Process: $PACKAGE (PID $GILLA_PID)"
echo -e ""
echo -e "  ${CYAN}Press Ctrl+C to stop.${NC}"
echo -e "${GREEN}================================================${NC}"

wait $INJECT_PID 2>/dev/null
