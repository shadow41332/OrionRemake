#!/bin/bash
# ============================================================
# OD Online Mod Launcher
# Null Meridian Interactive
#
# Two-phase injection (same architecture as Gilla launcher):
#   Phase 1: Inject appsafety.js into com.oculus.appsafety
#            (hides root from Meta so Quest stays online)
#   Phase 2: Spawn-inject OD with root_hide + mod bundle
#            (root_hide runs before app code via -f flag)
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
echo -e "${CYAN}  OD Online Mod Launcher${NC}"
echo -e "${CYAN}  Null Meridian Interactive${NC}"
echo -e "${CYAN}================================================${NC}"

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
ASSETS_DIR="$SCRIPT_DIR/../jollys-loader/assets"

# Locate required files
APPSAFETY_JS=""
ROOT_HIDE_JS=""
OD_MOD_JS=""
FRIDA_FILE=""

for dir in "$ASSETS_DIR" "$SCRIPT_DIR" "$SCRIPT_DIR/../jollys-loader/assets"; do
    [ -f "$dir/appsafety.js" ] && APPSAFETY_JS="$dir/appsafety.js"
    [ -f "$dir/root_hide.js" ] && ROOT_HIDE_JS="$dir/root_hide.js"
    [ -f "$dir/frida-inject" ] && FRIDA_FILE="$dir/frida-inject"
done

[ -f "$SCRIPT_DIR/od_online.js" ] && OD_MOD_JS="$SCRIPT_DIR/od_online.js"
[ -z "$OD_MOD_JS" ] && [ -f "$SCRIPT_DIR/od_bypass.js" ] && OD_MOD_JS="$SCRIPT_DIR/od_bypass.js"

for dir in "$SCRIPT_DIR/../gilla-root-bypass" "$HOME"; do
    [ -f "$dir/frida-inject" ] && [ -z "$FRIDA_FILE" ] && FRIDA_FILE="$dir/frida-inject"
done

MISSING=""
[ -z "$APPSAFETY_JS" ] && MISSING="$MISSING appsafety.js"
[ -z "$OD_MOD_JS" ] && MISSING="$MISSING od_online.js"
[ -z "$FRIDA_FILE" ] && MISSING="$MISSING frida-inject"

if [ -n "$MISSING" ]; then
    echo -e "${RED}Missing files:$MISSING${NC}"
    exit 1
fi

echo -e "${GREEN}Files found.${NC}"

# Build the mod bundle
echo -e "\n${YELLOW}[1/7] Building OD mod bundle...${NC}"
BUNDLE_FILE="/tmp/od_bundle.js"

: > "$BUNDLE_FILE"

# Root hide must be FIRST
if [ -n "$ROOT_HIDE_JS" ]; then
    cat "$ROOT_HIDE_JS" >> "$BUNDLE_FILE"
    printf '\n' >> "$BUNDLE_FILE"
    echo "  + root_hide.js"
fi

# OD mod script
cat "$OD_MOD_JS" >> "$BUNDLE_FILE"
echo "  + $(basename "$OD_MOD_JS")"

BUNDLE_SIZE=$(wc -c < "$BUNDLE_FILE" | tr -d ' ')
echo -e "${GREEN}Bundle: ${BUNDLE_SIZE} bytes${NC}"

# Check adb
echo -e "\n${YELLOW}[2/7] Checking ADB connection...${NC}"
if ! adb devices | grep -q "device$"; then
    echo -e "${RED}No Quest detected.${NC}"
    exit 1
fi
echo -e "${GREEN}Quest connected.${NC}"

# Check root
echo -e "\n${YELLOW}[3/7] Checking root access...${NC}"
ROOT_CHECK=$(adb shell "su -c 'id'" 2>/dev/null)
if echo "$ROOT_CHECK" | grep -q "uid=0"; then
    echo -e "${GREEN}Root access confirmed.${NC}"
else
    echo -e "${RED}Root access failed.${NC}"
    exit 1
fi

# Check OD installed
echo -e "\n${YELLOW}[4/7] Checking Orion Drift...${NC}"
OD_PATH=$(adb shell "pm path $PACKAGE" 2>/dev/null)
if [ -z "$OD_PATH" ]; then
    echo -e "${RED}Orion Drift not installed.${NC}"
    exit 1
fi
echo -e "${GREEN}OD found.${NC}"

# Push files (rename frida binary to hide from detection)
echo -e "\n${YELLOW}[5/7] Pushing files to Quest...${NC}"
QUEST_BIN="jl_rt"
adb push "$FRIDA_FILE" "$QUEST_TMP/$QUEST_BIN"
adb push "$APPSAFETY_JS" "$QUEST_TMP/jl_appsafety.js"
adb push "$BUNDLE_FILE" "$QUEST_TMP/od_bundle.js"
adb shell "chmod 755 $QUEST_TMP/$QUEST_BIN"
echo -e "${GREEN}Files pushed.${NC}"

# Phase 1: appsafety bypass (hide root from Meta -> Quest stays online)
echo -e "\n${YELLOW}[6/7] Phase 1: Appsafety bypass...${NC}"
APS_PID=$(adb shell "pidof $APPSAFETY_PKG" 2>/dev/null | tr -d '\r\n' | awk '{print $1}')
if [ -n "$APS_PID" ]; then
    echo "  appsafety PID: $APS_PID"
    adb shell "su -c '$QUEST_TMP/$QUEST_BIN -p $APS_PID -s $QUEST_TMP/jl_appsafety.js -R v8 -e'" 2>&1 | tail -5
    echo -e "${GREEN}  Appsafety bypass done.${NC}"
    sleep 1
else
    echo -e "${YELLOW}  appsafety not running (skipping)${NC}"
fi

# Phase 2: Kill OD, then SPAWN-inject
echo -e "\n${YELLOW}[7/7] Phase 2: Spawn-injecting OD...${NC}"
adb shell "am force-stop $PACKAGE" 2>/dev/null
sleep 1

# Kill any leftover injection processes
adb shell "su -c 'pkill -f jl_rt'" 2>/dev/null
sleep 0.5

echo "  Using spawn mode (-f) so root hiding runs first..."
echo "  OD will start with mods active while online."
echo ""

adb shell "su -c '$QUEST_TMP/$QUEST_BIN -f $PACKAGE -s $QUEST_TMP/od_bundle.js -R v8'" &
INJECT_PID=$!

sleep 3

OD_PID=$(adb shell "pidof $PACKAGE" 2>/dev/null | tr -d '\r\n' | awk '{print $1}')

echo -e "\n${GREEN}================================================${NC}"
echo -e "${GREEN}  OD INJECTED (online mode)${NC}"
echo -e "${GREEN}================================================${NC}"
echo -e "  OD:         PID ${OD_PID:-starting}"
echo -e "  Appsafety:  ${APS_PID:-not running}"
echo -e ""
echo -e "  Features:"
echo -e "    ${CYAN}Root hidden (spawn-injected before app code)${NC}"
echo -e "    ${CYAN}Frida hidden (native maps/file/thread hiding)${NC}"
echo -e "    ${CYAN}Attestation blocked${NC}"
echo -e "    ${CYAN}All cosmetics unlocked${NC}"
echo -e "    ${CYAN}Admin role + God Mic + Dev Cam${NC}"
echo -e "    ${CYAN}Infinite Driftium, free shop${NC}"
echo -e "    ${CYAN}Infinite boost${NC}"
echo -e ""
echo -e "  ${CYAN}Press Ctrl+C to stop.${NC}"
echo -e "${GREEN}================================================${NC}"

wait $INJECT_PID 2>/dev/null
