#!/bin/bash
# ============================================================
# Jolly's Gilla Mod Launcher
# Null Meridian Interactive
#
# Two-phase injection based on TruffleLoader architecture:
#   Phase 1: Inject appsafety.js into com.oculus.appsafety
#            (hides root from Meta so Quest stays online)
#   Phase 2: Inject mod bundle into Gilla
#            (truffle_menu.js base + gilla_hooks.js addon)
#
# Requirements:
#   - Quest connected via USB with adb
#   - Quest is ROOTED (Magisk, adb root works)
#   - Gilla installed (com.playgilla.gilla)
# ============================================================

PACKAGE="com.playgilla.gilla"
ACTIVITY="com.gilla.guard.GillaGameActivity"
APPSAFETY_PKG="com.oculus.appsafety"
FRIDA_BIN="frida-inject"
QUEST_DIR="/data/local/tmp/jl"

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

# Also check for frida-inject in common locations
for dir in "$SCRIPT_DIR/../od-root-bypass" "/data/local/tmp" "$HOME"; do
    [ -f "$dir/$FRIDA_BIN" ] && [ -z "$FRIDA_FILE" ] && FRIDA_FILE="$dir/$FRIDA_BIN"
done

# Validate files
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

echo -e "${GREEN}Files found:${NC}"
echo "  appsafety.js:    $APPSAFETY_JS"
echo "  truffle_menu.js: $TRUFFLE_MENU_JS"
echo "  gilla_hooks.js:  $ADDON_JS"
echo "  frida-inject:    $FRIDA_FILE"
[ -n "$ROOT_HIDE_JS" ] && echo "  root_hide.js:    $ROOT_HIDE_JS"

# Build the mod bundle: truffle_menu.js + wrapped addon scripts
echo -e "\n${YELLOW}[1/7] Building mod bundle...${NC}"
BUNDLE_FILE="/tmp/jl_gilla_bundle.js"

# Root hide runs first (Java-level root hiding)
if [ -n "$ROOT_HIDE_JS" ]; then
    cat "$ROOT_HIDE_JS" > "$BUNDLE_FILE"
    printf '\n' >> "$BUNDLE_FILE"
else
    : > "$BUNDLE_FILE"
fi

# TruffleLoader base (encrypted menu with IL2CPP framework + mod features)
cat "$TRUFFLE_MENU_JS" >> "$BUNDLE_FILE"

# Addon script (cosmetics + tags + dupe, wrapped in IIFE)
printf '\n;(function(){\n' >> "$BUNDLE_FILE"
cat "$ADDON_JS" >> "$BUNDLE_FILE"
printf '\n})();\n' >> "$BUNDLE_FILE"

BUNDLE_SIZE=$(wc -c < "$BUNDLE_FILE" | tr -d ' ')
echo -e "${GREEN}Bundle built: ${BUNDLE_SIZE} bytes${NC}"

# Check adb connection
echo -e "\n${YELLOW}[2/7] Checking ADB connection...${NC}"
if ! adb devices | grep -q "device$"; then
    echo -e "${RED}No Quest detected. Connect via USB and enable ADB.${NC}"
    exit 1
fi
echo -e "${GREEN}Quest connected.${NC}"

# Check root
echo -e "\n${YELLOW}[3/7] Checking root access...${NC}"
ROOT_CHECK=$(adb shell "su -c 'id'" 2>/dev/null)
if echo "$ROOT_CHECK" | grep -q "uid=0"; then
    echo -e "${GREEN}Root access confirmed.${NC}"
    SU_PREFIX="su -c"
else
    echo -e "${RED}Root access failed. Is your Quest rooted?${NC}"
    exit 1
fi

# Check Gilla installed
echo -e "\n${YELLOW}[4/7] Checking Gilla installation...${NC}"
GILLA_PATH=$(adb shell "pm path $PACKAGE" 2>/dev/null)
if [ -z "$GILLA_PATH" ]; then
    echo -e "${RED}Gilla not installed ($PACKAGE)${NC}"
    exit 1
fi
echo -e "${GREEN}Gilla found: $GILLA_PATH${NC}"

# Push files to Quest
echo -e "\n${YELLOW}[5/7] Pushing files to Quest...${NC}"
adb shell "su -c 'mkdir -p $QUEST_DIR'" 2>/dev/null

adb push "$FRIDA_FILE" "$QUEST_DIR/$FRIDA_BIN"
adb push "$APPSAFETY_JS" "$QUEST_DIR/appsafety.js"
adb push "$BUNDLE_FILE" "$QUEST_DIR/bundle.js"
adb shell "su -c 'chmod 755 $QUEST_DIR/$FRIDA_BIN'"

echo -e "${GREEN}Files pushed.${NC}"

# Phase 1: Inject appsafety bypass into com.oculus.appsafety
echo -e "\n${YELLOW}[6/7] Phase 1: Injecting appsafety bypass...${NC}"
APS_PID=$(adb shell "pidof $APPSAFETY_PKG" 2>/dev/null | tr -d '\r\n' | awk '{print $1}')
if [ -n "$APS_PID" ]; then
    echo "  com.oculus.appsafety PID: $APS_PID"
    echo "  Injecting root-hiding hooks..."
    # Run with -e flag (early return) so it injects and exits
    adb shell "$SU_PREFIX '$QUEST_DIR/$FRIDA_BIN -p $APS_PID -s $QUEST_DIR/appsafety.js -R v8 -e'" 2>&1 | head -20
    APS_RC=$?
    if [ $APS_RC -eq 0 ]; then
        echo -e "${GREEN}  Appsafety bypass injected.${NC}"
    else
        echo -e "${YELLOW}  Appsafety injection returned $APS_RC (may still work)${NC}"
    fi
    sleep 1
else
    echo -e "${YELLOW}  com.oculus.appsafety not running (may not be needed)${NC}"
fi

# Phase 2: Start Gilla and inject mod bundle
echo -e "\n${YELLOW}[7/7] Phase 2: Starting Gilla + injecting mods...${NC}"
adb shell "am force-stop $PACKAGE" 2>/dev/null
sleep 1

adb shell "am start -n $PACKAGE/$ACTIVITY"
echo "  Waiting for Gilla to start..."
sleep 4

GILLA_PID=$(adb shell "pidof $PACKAGE" 2>/dev/null | tr -d '\r\n' | awk '{print $1}')
if [ -z "$GILLA_PID" ]; then
    echo -e "${YELLOW}  Waiting longer...${NC}"
    sleep 4
    GILLA_PID=$(adb shell "pidof $PACKAGE" 2>/dev/null | tr -d '\r\n' | awk '{print $1}')
    if [ -z "$GILLA_PID" ]; then
        echo -e "${RED}  Gilla process not found.${NC}"
        exit 1
    fi
fi
echo -e "${GREEN}  Gilla running (PID: $GILLA_PID)${NC}"

# Wait for libil2cpp.so to be mapped (IL2CPP needs to be loaded before injection)
echo "  Waiting for IL2CPP to load..."
IL2CPP_WAIT=0
while [ $IL2CPP_WAIT -lt 60 ]; do
    if adb shell "su -c 'grep -q libil2cpp.so /proc/$GILLA_PID/maps'" 2>/dev/null; then
        break
    fi
    # Check game still running
    if ! adb shell "kill -0 $GILLA_PID" 2>/dev/null; then
        echo -e "${RED}  Gilla crashed before IL2CPP loaded.${NC}"
        exit 1
    fi
    sleep 0.5
    IL2CPP_WAIT=$((IL2CPP_WAIT + 1))
done

if [ $IL2CPP_WAIT -ge 60 ]; then
    echo -e "${YELLOW}  IL2CPP wait timed out, injecting anyway...${NC}"
else
    echo -e "${GREEN}  IL2CPP loaded after ~$((IL2CPP_WAIT / 2))s${NC}"
fi

# Give IL2CPP time to fully initialize
sleep 5

# Re-check PID (game may have restarted)
GILLA_PID=$(adb shell "pidof $PACKAGE" 2>/dev/null | tr -d '\r\n' | awk '{print $1}')
if [ -z "$GILLA_PID" ]; then
    echo -e "${RED}  Gilla died during IL2CPP init.${NC}"
    exit 1
fi

echo "  Injecting mod bundle into Gilla (PID: $GILLA_PID)..."
adb shell "$SU_PREFIX '$QUEST_DIR/$FRIDA_BIN -p $GILLA_PID -s $QUEST_DIR/bundle.js -R v8'" &
INJECT_PID=$!

echo -e "\n${GREEN}================================================${NC}"
echo -e "${GREEN}  INJECTED${NC}"
echo -e "${GREEN}================================================${NC}"
echo -e "  Gilla:      PID $GILLA_PID"
echo -e "  Appsafety:  ${APS_PID:-not running}"
echo -e ""
echo -e "  Features:"
echo -e "    ${CYAN}All fur colors unlocked (server-sided)${NC}"
echo -e "    ${CYAN}Staff/Mod/Owner/Dev tags (server-sided)${NC}"
echo -e "    ${CYAN}VIP title + server panel${NC}"
echo -e "    ${CYAN}Server-sided item dupe${NC}"
echo -e "    ${CYAN}Infinite bolts + free shop${NC}"
echo -e "    ${CYAN}All anti-cheat disabled${NC}"
echo -e "    ${CYAN}TruffleLoader mod menu (full feature set)${NC}"
echo -e ""
echo -e "  ${CYAN}Press Ctrl+C to stop.${NC}"
echo -e "${GREEN}================================================${NC}"

wait $INJECT_PID 2>/dev/null
