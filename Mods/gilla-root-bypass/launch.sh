#!/bin/bash
# ============================================================
# Jolly's Gilla Mod Launcher
# Null Meridian Interactive
#
# Two-phase injection based on TruffleLoader architecture:
#   Phase 1: Inject appsafety.js into com.oculus.appsafety
#   Phase 2: Spawn-inject mod bundle into Gilla
#            (root_hide + truffle menu + addon)
#
# Uses spawn mode (-f) so root hiding runs BEFORE the app's
# own root detection, preventing "this headset is rooted."
# ============================================================

PACKAGE="com.playgilla.gilla"
ACTIVITY="com.gilla.guard.GillaGameActivity"
APPSAFETY_PKG="com.oculus.appsafety"
FRIDA_BIN="frida-inject"
QUEST_TMP="/data/local/tmp"

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
NC='\033[0m'

echo -e "${CYAN}================================================${NC}"
echo -e "${CYAN}  Jolly's Gilla Mod Launcher${NC}"
echo -e "${CYAN}  Null Meridian Interactive${NC}"
echo -e "${CYAN}================================================${NC}"

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
ASSETS_DIR="$SCRIPT_DIR/../jollys-loader/assets"

# Locate required files
APPSAFETY_JS=""
ROOT_HIDE_JS=""
TRUFFLE_MENU_JS=""
ADDON_JS=""
FRIDA_FILE=""

for dir in "$ASSETS_DIR" "$SCRIPT_DIR" "$SCRIPT_DIR/../jollys-loader/assets"; do
    [ -f "$dir/appsafety.js" ] && APPSAFETY_JS="$dir/appsafety.js"
    [ -f "$dir/root_hide.js" ] && ROOT_HIDE_JS="$dir/root_hide.js"
    [ -f "$dir/truffle_menu.js" ] && TRUFFLE_MENU_JS="$dir/truffle_menu.js"
    [ -f "$dir/gilla_hooks.js" ] && ADDON_JS="$dir/gilla_hooks.js"
    [ -f "$dir/$FRIDA_BIN" ] && FRIDA_FILE="$dir/$FRIDA_BIN"
done

for dir in "$SCRIPT_DIR/../od-root-bypass" "$HOME"; do
    [ -f "$dir/$FRIDA_BIN" ] && [ -z "$FRIDA_FILE" ] && FRIDA_FILE="$dir/$FRIDA_BIN"
done

MISSING=""
[ -z "$APPSAFETY_JS" ] && MISSING="$MISSING appsafety.js"
[ -z "$TRUFFLE_MENU_JS" ] && MISSING="$MISSING truffle_menu.js"
[ -z "$ADDON_JS" ] && MISSING="$MISSING gilla_hooks.js"
[ -z "$FRIDA_FILE" ] && MISSING="$MISSING frida-inject"

if [ -n "$MISSING" ]; then
    echo -e "${RED}Missing files:$MISSING${NC}"
    echo -e "Expected in: $ASSETS_DIR"
    exit 1
fi

echo -e "${GREEN}Files found.${NC}"

# Build the mod bundle
echo -e "\n${YELLOW}[1/8] Building mod bundle...${NC}"
BUNDLE_FILE="/tmp/jl_gilla_bundle.js"

: > "$BUNDLE_FILE"

# Root hide must be FIRST (polyfill + Java root hiding before anything else)
if [ -n "$ROOT_HIDE_JS" ]; then
    cat "$ROOT_HIDE_JS" >> "$BUNDLE_FILE"
    printf '\n' >> "$BUNDLE_FILE"
    echo "  + root_hide.js"
fi

# TruffleLoader base (encrypted menu with IL2CPP framework + mod features)
cat "$TRUFFLE_MENU_JS" >> "$BUNDLE_FILE"
echo "  + truffle_menu.js"

# Addon script (tags)
printf '\n;(function(){\n' >> "$BUNDLE_FILE"
cat "$ADDON_JS" >> "$BUNDLE_FILE"
printf '\n})();\n' >> "$BUNDLE_FILE"
echo "  + gilla_hooks.js (tags)"

BUNDLE_SIZE=$(wc -c < "$BUNDLE_FILE" | tr -d ' ')
echo -e "${GREEN}Bundle: ${BUNDLE_SIZE} bytes${NC}"

# Check adb
echo -e "\n${YELLOW}[2/8] Checking ADB connection...${NC}"
if ! adb devices | grep -q "device$"; then
    echo -e "${RED}No Quest detected.${NC}"
    exit 1
fi
echo -e "${GREEN}Quest connected.${NC}"

# Check root
echo -e "\n${YELLOW}[3/8] Checking root access...${NC}"
ROOT_CHECK=$(adb shell "su -c 'id'" 2>/dev/null)
if echo "$ROOT_CHECK" | grep -q "uid=0"; then
    echo -e "${GREEN}Root access confirmed.${NC}"
else
    echo -e "${RED}Root access failed.${NC}"
    exit 1
fi

# Check Gilla
echo -e "\n${YELLOW}[4/8] Checking Gilla...${NC}"
GILLA_PATH=$(adb shell "pm path $PACKAGE" 2>/dev/null)
if [ -z "$GILLA_PATH" ]; then
    echo -e "${RED}Gilla not installed.${NC}"
    exit 1
fi
echo -e "${GREEN}Gilla found.${NC}"

# Push files (rename frida-inject to hide from detection)
echo -e "\n${YELLOW}[5/8] Pushing files to Quest...${NC}"
QUEST_BIN="jl_rt"
adb push "$FRIDA_FILE" "$QUEST_TMP/$QUEST_BIN"
adb push "$APPSAFETY_JS" "$QUEST_TMP/jl_appsafety.js"
adb push "$BUNDLE_FILE" "$QUEST_TMP/jl_bundle.js"
adb shell "chmod 755 $QUEST_TMP/$QUEST_BIN"
echo -e "${GREEN}Scripts pushed.${NC}"

# Deploy TruffleLoader native menu library + sounds
echo -e "\n${YELLOW}[6/8] Deploying TruffleLoader native files...${NC}"
GILLA_MENU_DIR="/data/user/0/$PACKAGE/files/gilla-menu"
SOUNDBOARD_DIR="$GILLA_MENU_DIR/soundboard"
MENU_ASSETS="$ASSETS_DIR/gilla-menu"
if [ -d "$MENU_ASSETS" ]; then
    adb shell "su -c 'mkdir -p $GILLA_MENU_DIR $SOUNDBOARD_DIR'"
    for f in "$MENU_ASSETS"/*; do
        fname=$(basename "$f")
        adb push "$f" "$QUEST_TMP/jl_$fname"
        adb shell "su -c 'cp $QUEST_TMP/jl_$fname $GILLA_MENU_DIR/$fname'"
        adb shell "rm $QUEST_TMP/jl_$fname" 2>/dev/null
    done
    # Fix ownership to match Gilla's UID/GID
    GILLA_UID=$(adb shell "su -c 'stat -c %u /data/user/0/$PACKAGE'" 2>/dev/null | tr -d '\r\n')
    GILLA_GID=$(adb shell "su -c 'stat -c %g /data/user/0/$PACKAGE'" 2>/dev/null | tr -d '\r\n')
    if [ -n "$GILLA_UID" ] && [ -n "$GILLA_GID" ]; then
        adb shell "su -c 'chown -R $GILLA_UID:$GILLA_GID $GILLA_MENU_DIR'" 2>/dev/null
    fi
    adb shell "su -c 'chmod 755 $GILLA_MENU_DIR $SOUNDBOARD_DIR'" 2>/dev/null
    adb shell "su -c 'chmod 755 $GILLA_MENU_DIR/*.so'" 2>/dev/null
    adb shell "su -c 'chmod 644 $GILLA_MENU_DIR/*.pcm'" 2>/dev/null
    # Fix SELinux context (required for game to load the native lib)
    adb shell "su -c 'restorecon -R $GILLA_MENU_DIR'" 2>/dev/null
    echo -e "${GREEN}Native menu deployed.${NC}"
else
    echo -e "${YELLOW}No gilla-menu assets found (skipping native deploy)${NC}"
fi

# Phase 1: appsafety bypass
echo -e "\n${YELLOW}[7/8] Phase 1: Appsafety bypass...${NC}"
APS_PID=$(adb shell "pidof $APPSAFETY_PKG" 2>/dev/null | tr -d '\r\n' | awk '{print $1}')
if [ -n "$APS_PID" ]; then
    echo "  appsafety PID: $APS_PID"
    adb shell "su -c '$QUEST_TMP/$QUEST_BIN -p $APS_PID -s $QUEST_TMP/jl_appsafety.js -R v8 -e'" 2>&1 | tail -5
    echo -e "${GREEN}  Appsafety bypass done.${NC}"
    sleep 1
else
    echo -e "${YELLOW}  appsafety not running (skipping)${NC}"
fi

# Phase 2: Kill Gilla, then SPAWN-inject (root_hide runs before app code)
echo -e "\n${YELLOW}[8/8] Phase 2: Spawn-injecting Gilla...${NC}"
adb shell "am force-stop $PACKAGE" 2>/dev/null
sleep 1

# Kill any leftover frida-inject / jl_rt
adb shell "su -c 'pkill -f jl_rt'" 2>/dev/null
adb shell "su -c 'pkill -f frida-inject'" 2>/dev/null
sleep 0.5

echo "  Using spawn mode (-f) so root hiding runs first..."
echo "  This will start Gilla and inject simultaneously."
echo ""

# Spawn mode: -f starts the process and injects before any app code runs
adb shell "su -c '$QUEST_TMP/$QUEST_BIN -f $PACKAGE -s $QUEST_TMP/jl_bundle.js -R v8'" &
INJECT_PID=$!

sleep 3

GILLA_PID=$(adb shell "pidof $PACKAGE" 2>/dev/null | tr -d '\r\n' | awk '{print $1}')

echo -e "\n${GREEN}================================================${NC}"
echo -e "${GREEN}  INJECTED (spawn mode)${NC}"
echo -e "${GREEN}================================================${NC}"
echo -e "  Gilla:      PID ${GILLA_PID:-starting}"
echo -e "  Appsafety:  ${APS_PID:-not running}"
echo -e ""
echo -e "  Features:"
echo -e "    ${CYAN}TruffleLoader mod menu${NC}"
echo -e "    ${CYAN}Staff/Mod/Owner/Dev tags (server-sided)${NC}"
echo -e "    ${CYAN}VIP title + server panel${NC}"
echo -e ""
echo -e "  ${CYAN}Press Ctrl+C to stop.${NC}"
echo -e "${GREEN}================================================${NC}"

wait $INJECT_PID 2>/dev/null
