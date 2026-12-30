#!/bin/bash
# ============================================================
# OD Two-Phase Mod Launcher v2
# Null Meridian Interactive
#
# Phase 1: Spawn-inject root_hide.js ONLY (game loads clean)
# Phase 2: Attach to running game, inject mods separately
# ============================================================

PACKAGE="com.AnotherAxiom.A2"
APPSAFETY_PKG="com.oculus.appsafety"
QUEST_TMP="/data/local/tmp"

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
NC='\033[0m'

echo -e "${CYAN}================================================${NC}"
echo -e "${CYAN}  OD Two-Phase Mod Launcher${NC}"
echo -e "${CYAN}  Null Meridian Interactive${NC}"
echo -e "${CYAN}================================================${NC}"

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
ASSETS_DIR="$SCRIPT_DIR/../jollys-loader/assets"

# Find files (same search as launch.sh)
APPSAFETY_JS=""
ROOT_HIDE_JS=""
MODS_JS=""
FRIDA_FILE=""

echo "  Script dir: $SCRIPT_DIR"
echo "  Assets dir: $ASSETS_DIR"

for dir in "$ASSETS_DIR" "$SCRIPT_DIR" "$SCRIPT_DIR/../jollys-loader/assets" "$HOME/OrionRemake/Mods/jollys-loader/assets" "$HOME/orionremake/Mods/jollys-loader/assets"; do
    [ -f "$dir/appsafety.js" ] && [ -z "$APPSAFETY_JS" ] && APPSAFETY_JS="$dir/appsafety.js"
    [ -f "$dir/root_hide.js" ] && [ -z "$ROOT_HIDE_JS" ] && ROOT_HIDE_JS="$dir/root_hide.js"
    [ -f "$dir/frida-inject" ] && [ -z "$FRIDA_FILE" ] && FRIDA_FILE="$dir/frida-inject"
done

[ -f "$SCRIPT_DIR/od_mods.js" ] && MODS_JS="$SCRIPT_DIR/od_mods.js"

for dir in "$SCRIPT_DIR/../gilla-root-bypass" "$HOME/OrionRemake/Mods/gilla-root-bypass" "$HOME/orionremake/Mods/gilla-root-bypass" "$HOME"; do
    [ -f "$dir/frida-inject" ] && [ -z "$FRIDA_FILE" ] && FRIDA_FILE="$dir/frida-inject"
done

MISSING=""
[ -z "$APPSAFETY_JS" ] && MISSING="$MISSING appsafety.js"
[ -z "$ROOT_HIDE_JS" ] && MISSING="$MISSING root_hide.js"
[ -z "$MODS_JS" ] && MISSING="$MISSING od_mods.js"
[ -z "$FRIDA_FILE" ] && MISSING="$MISSING frida-inject"

if [ -n "$MISSING" ]; then
    echo -e "${RED}Missing:$MISSING${NC}"
    exit 1
fi
echo -e "${GREEN}Files found.${NC}"

# Check adb
echo -e "\n${YELLOW}[1/6] Checking ADB...${NC}"
if ! adb devices | grep -q "device$"; then
    echo -e "${RED}No Quest.${NC}"
    exit 1
fi
echo -e "${GREEN}Quest connected.${NC}"

# Check root
echo -e "\n${YELLOW}[2/6] Checking root...${NC}"
ROOT_CHECK=$(adb shell "su -c 'id'" 2>/dev/null)
if ! echo "$ROOT_CHECK" | grep -q "uid=0"; then
    echo -e "${RED}No root.${NC}"
    exit 1
fi
echo -e "${GREEN}Root OK.${NC}"

# Check OD
echo -e "\n${YELLOW}[3/6] Checking OD...${NC}"
OD_PATH=$(adb shell "pm path $PACKAGE" 2>/dev/null)
if [ -z "$OD_PATH" ]; then
    echo -e "${RED}OD not installed.${NC}"
    exit 1
fi
echo -e "${GREEN}OD found.${NC}"

# Push files
echo -e "\n${YELLOW}[4/6] Pushing files...${NC}"
QUEST_BIN="jl_rt"
adb push "$FRIDA_FILE" "$QUEST_TMP/$QUEST_BIN"
adb push "$APPSAFETY_JS" "$QUEST_TMP/jl_appsafety.js"
adb push "$ROOT_HIDE_JS" "$QUEST_TMP/od_roothide.js"
adb push "$MODS_JS" "$QUEST_TMP/od_mods.js"
adb shell "chmod 755 $QUEST_TMP/$QUEST_BIN"
echo -e "${GREEN}Files pushed.${NC}"

# Phase 1: Appsafety bypass
echo -e "\n${YELLOW}[5/6] Phase 1: Appsafety bypass...${NC}"
APS_PID=$(adb shell "pidof $APPSAFETY_PKG" 2>/dev/null | tr -d '\r\n' | awk '{print $1}')
if [ -n "$APS_PID" ]; then
    echo "  appsafety PID: $APS_PID"
    adb shell "su -c '$QUEST_TMP/$QUEST_BIN -p $APS_PID -s $QUEST_TMP/jl_appsafety.js -R v8 -e'" 2>&1 | tail -3
    echo -e "${GREEN}  Appsafety bypass done.${NC}"
    sleep 1
else
    echo -e "${YELLOW}  appsafety not running (skipping)${NC}"
fi

# Phase 2: Spawn OD with ONLY root_hide (eternalize + exit)
echo -e "\n${YELLOW}[6/6] Phase 2: Spawn game with root hide...${NC}"
adb shell "am force-stop $PACKAGE" 2>/dev/null
sleep 1
adb shell "su -c 'pkill -f jl_rt'" 2>/dev/null
sleep 0.5

echo "  Spawning with root_hide only (eternalized)..."
adb shell "su -c '$QUEST_TMP/$QUEST_BIN -f $PACKAGE -s $QUEST_TMP/od_roothide.js -R v8 -e'" 2>&1 &
SPAWN_PID=$!

echo "  Waiting for game to start..."
sleep 8

# Check if game is running
OD_PID=$(adb shell "pidof $PACKAGE" 2>/dev/null | tr -d '\r\n' | awk '{print $1}')
if [ -z "$OD_PID" ]; then
    echo -e "${RED}  Game didn't start. Trying longer wait...${NC}"
    sleep 7
    OD_PID=$(adb shell "pidof $PACKAGE" 2>/dev/null | tr -d '\r\n' | awk '{print $1}')
fi

if [ -z "$OD_PID" ]; then
    echo -e "${RED}  Game process not found. Something killed it.${NC}"
    exit 1
fi

echo -e "${GREEN}  Game running (PID: $OD_PID)${NC}"
echo ""

# Phase 3: Attach mods to running game
echo -e "${YELLOW}  Attaching mods to running game...${NC}"
echo ""

echo -e "${GREEN}================================================${NC}"
echo -e "${GREEN}  OD MODDED${NC}"
echo -e "${GREEN}================================================${NC}"
echo -e "  OD PID:     $OD_PID"
echo -e ""
echo -e "  Features:"
echo -e "    ${CYAN}Root hidden (spawn-injected)${NC}"
echo -e "    ${CYAN}All cosmetics unlocked${NC}"
echo -e "    ${CYAN}Moderator role (yellow tag)${NC}"
echo -e "    ${CYAN}Equip/purchase fix${NC}"
echo -e ""
echo -e "  ${CYAN}Press Ctrl+C to stop.${NC}"
echo -e "${GREEN}================================================${NC}"

# Attach mods via PID (separate injection)
adb shell "su -c '$QUEST_TMP/$QUEST_BIN -p $OD_PID -s $QUEST_TMP/od_mods.js -R v8'"
