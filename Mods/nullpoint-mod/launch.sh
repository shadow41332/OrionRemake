#!/bin/bash
# ============================================================
# Null Point Mod Launcher
# Null Meridian Interactive
#
# Root-based mod using Frida injection:
#   Phase 1: Inject appsafety.js into com.oculus.appsafety
#   Phase 2: Spawn-inject mod bundle into Null Point
#            (root_hide + hooks)
# ============================================================

PACKAGE="com.nullpoint.game"
ACTIVITY="com.unity3d.player.UnityPlayerActivity"
APPSAFETY_PKG="com.oculus.appsafety"
FRIDA_BIN="frida-inject"
QUEST_TMP="/data/local/tmp"

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
NC='\033[0m'

echo -e "${CYAN}================================================${NC}"
echo -e "${CYAN}  Null Point Mod Launcher${NC}"
echo -e "${CYAN}  Null Meridian Interactive${NC}"
echo -e "${CYAN}================================================${NC}"

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
ASSETS_DIR="$SCRIPT_DIR/assets"

# Locate required files
APPSAFETY_JS=""
ROOT_HIDE_JS=""
HOOKS_JS=""
FRIDA_FILE=""

for dir in "$ASSETS_DIR" "$SCRIPT_DIR"; do
    [ -f "$dir/appsafety.js" ] && APPSAFETY_JS="$dir/appsafety.js"
    [ -f "$dir/root_hide.js" ] && ROOT_HIDE_JS="$dir/root_hide.js"
    [ -f "$dir/np_hooks.js" ] && HOOKS_JS="$dir/np_hooks.js"
    [ -f "$dir/$FRIDA_BIN" ] && FRIDA_FILE="$dir/$FRIDA_BIN"
done

# Also check sibling mod dirs and home for frida-inject
for dir in "$SCRIPT_DIR/../jollys-loader/assets" "$SCRIPT_DIR/../od-root-bypass" "$HOME"; do
    [ -f "$dir/$FRIDA_BIN" ] && [ -z "$FRIDA_FILE" ] && FRIDA_FILE="$dir/$FRIDA_BIN"
done

MISSING=""
[ -z "$APPSAFETY_JS" ] && MISSING="$MISSING appsafety.js"
[ -z "$HOOKS_JS" ] && MISSING="$MISSING np_hooks.js"
[ -z "$FRIDA_FILE" ] && MISSING="$MISSING frida-inject"

if [ -n "$MISSING" ]; then
    echo -e "${RED}Missing files:$MISSING${NC}"
    echo -e "Expected in: $ASSETS_DIR"
    exit 1
fi

echo -e "${GREEN}Files found.${NC}"

# Build mod bundle
echo -e "\n${YELLOW}[1/6] Building mod bundle...${NC}"
BUNDLE_FILE="/tmp/jl_np_bundle.js"

: > "$BUNDLE_FILE"

# Root hide first (polyfill + Java hiding)
if [ -n "$ROOT_HIDE_JS" ]; then
    cat "$ROOT_HIDE_JS" >> "$BUNDLE_FILE"
    printf '\n' >> "$BUNDLE_FILE"
    echo "  + root_hide.js"
fi

# Game hooks
printf '\n;(function(){\n' >> "$BUNDLE_FILE"
cat "$HOOKS_JS" >> "$BUNDLE_FILE"
printf '\n})();\n' >> "$BUNDLE_FILE"
echo "  + np_hooks.js"

BUNDLE_SIZE=$(wc -c < "$BUNDLE_FILE" | tr -d ' ')
echo -e "${GREEN}Bundle: ${BUNDLE_SIZE} bytes${NC}"

# Check adb
echo -e "\n${YELLOW}[2/6] Checking ADB connection...${NC}"
if ! adb devices | grep -q "device$"; then
    echo -e "${RED}No Quest detected.${NC}"
    exit 1
fi
echo -e "${GREEN}Quest connected.${NC}"

# Check root
echo -e "\n${YELLOW}[3/6] Checking root access...${NC}"
ROOT_CHECK=$(adb shell "su -c 'id'" 2>/dev/null)
if echo "$ROOT_CHECK" | grep -q "uid=0"; then
    echo -e "${GREEN}Root access confirmed.${NC}"
else
    echo -e "${RED}Root access failed.${NC}"
    exit 1
fi

# Check game
echo -e "\n${YELLOW}[4/6] Checking Null Point...${NC}"
GAME_PATH=$(adb shell "pm path $PACKAGE" 2>/dev/null)
if [ -z "$GAME_PATH" ]; then
    echo -e "${RED}Null Point not installed ($PACKAGE).${NC}"
    exit 1
fi
echo -e "${GREEN}Null Point found.${NC}"

# Push files
echo -e "\n${YELLOW}[5/6] Pushing files to Quest...${NC}"
QUEST_BIN="jl_rt"
adb push "$FRIDA_FILE" "$QUEST_TMP/$QUEST_BIN"
adb push "$APPSAFETY_JS" "$QUEST_TMP/jl_appsafety.js"
adb push "$BUNDLE_FILE" "$QUEST_TMP/jl_np_bundle.js"
adb shell "chmod 755 $QUEST_TMP/$QUEST_BIN"

# Appsafety bypass
APS_PID=$(adb shell "pidof $APPSAFETY_PKG" 2>/dev/null | tr -d '\r\n' | awk '{print $1}')
if [ -n "$APS_PID" ]; then
    echo "  appsafety PID: $APS_PID"
    adb shell "su -c '$QUEST_TMP/$QUEST_BIN -p $APS_PID -s $QUEST_TMP/jl_appsafety.js -R v8 -e'" 2>&1 | tail -3
    sleep 1
fi
echo -e "${GREEN}Files pushed.${NC}"

# Spawn-inject
echo -e "\n${YELLOW}[6/6] Spawn-injecting Null Point...${NC}"
adb shell "am force-stop $PACKAGE" 2>/dev/null
sleep 1

adb shell "su -c 'pkill -f jl_rt'" 2>/dev/null
adb shell "su -c 'pkill -f frida-inject'" 2>/dev/null
sleep 0.5

echo "  Spawn mode: root hiding runs before game code..."
echo ""

adb shell "su -c '$QUEST_TMP/$QUEST_BIN -f $PACKAGE -s $QUEST_TMP/jl_np_bundle.js -R v8'" &
INJECT_PID=$!

sleep 3

GAME_PID=$(adb shell "pidof $PACKAGE" 2>/dev/null | tr -d '\r\n' | awk '{print $1}')

echo -e "\n${GREEN}================================================${NC}"
echo -e "${GREEN}  INJECTED${NC}"
echo -e "${GREEN}================================================${NC}"
echo -e "  Null Point:   PID ${GAME_PID:-starting}"
echo -e "  Appsafety:    ${APS_PID:-not running}"
echo -e ""
echo -e "  Features:"
echo -e "    ${CYAN}ESP: enemies glow/flash (Dazzle loop)${NC}"
echo -e "    ${CYAN}120 body dmg + stealth ammo (shows real count)${NC}"
echo -e "    ${CYAN}Headshot zones forced on all hitboxes${NC}"
echo -e "    ${CYAN}Full auto (all guns) + laser aim${NC}"
echo -e "    ${CYAN}No recoil / no spread / no reload${NC}"
echo -e "    ${CYAN}Speed boost + inf boost + inf fly${NC}"
echo -e "    ${CYAN}Max credits (rifle every round)${NC}"
echo -e "    ${CYAN}Anti-cheat bypass (DmgAllowed + Harms)${NC}"
echo -e ""
echo -e "  ${CYAN}Press Ctrl+C to stop.${NC}"
echo -e "${GREEN}================================================${NC}"

wait $INJECT_PID 2>/dev/null
