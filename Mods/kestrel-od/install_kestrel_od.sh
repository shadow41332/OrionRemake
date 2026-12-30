#!/bin/bash
# Kestrel OD Mod Pack Installer
# Downloads and installs the Kestrel app + Orion Drift mod pack v2.0.19
# Run from your Chromebook Linux terminal with Quest connected via ADB

set -e

KESTREL_APK_URL="https://github.com/ItsThatDevMain/Kestral/releases/download/kestrel-app-v2.1.9/kestrel.apk"
OD_PACK_URL="https://github.com/ItsThatDevMain/Kestral/releases/download/orion-v2.0.19/mods-2.0.19.zip"
OD_PACK_SHA="260cb89578b9a718cd2d35162affda6baacbc592937f80a24b46c10045c0297c"

WORK_DIR="$HOME/kestrel-install"
mkdir -p "$WORK_DIR"
cd "$WORK_DIR"

echo "=== Kestrel OD Mod Pack Installer ==="
echo ""

# Check ADB
if ! adb devices 2>/dev/null | grep -q "device$"; then
    echo "[!] No Quest detected. Connect your Quest via USB and enable ADB."
    echo "    Run: adb devices"
    exit 1
fi
DEVICE=$(adb devices | grep "device$" | head -1 | awk '{print $1}')
echo "[+] Quest connected: $DEVICE"

# Step 1: Download Kestrel APK
echo ""
echo "=== Step 1: Downloading Kestrel APK v2.1.9 ==="
if [ -f "kestrel.apk" ]; then
    echo "[*] kestrel.apk already exists, skipping download"
else
    curl -L -o kestrel.apk "$KESTREL_APK_URL"
    echo "[+] Downloaded kestrel.apk ($(wc -c < kestrel.apk) bytes)"
fi

# Step 2: Download OD mod pack
echo ""
echo "=== Step 2: Downloading OD mod pack v2.0.19 ==="
if [ -f "mods-2.0.19.zip" ]; then
    echo "[*] mods-2.0.19.zip already exists, skipping download"
else
    curl -L -o mods-2.0.19.zip "$OD_PACK_URL"
    echo "[+] Downloaded mods-2.0.19.zip ($(wc -c < mods-2.0.19.zip) bytes)"
fi

# Verify checksum
echo "[*] Verifying checksum..."
ACTUAL_SHA=$(sha256sum mods-2.0.19.zip | awk '{print $1}')
if [ "$ACTUAL_SHA" = "$OD_PACK_SHA" ]; then
    echo "[+] Checksum OK"
else
    echo "[!] Checksum MISMATCH"
    echo "    Expected: $OD_PACK_SHA"
    echo "    Got:      $ACTUAL_SHA"
    echo "    The download may be corrupt. Delete mods-2.0.19.zip and try again."
    exit 1
fi

# Step 3: Install Kestrel APK
echo ""
echo "=== Step 3: Installing Kestrel APK ==="
adb install -r kestrel.apk && echo "[+] Kestrel installed" || echo "[!] APK install failed (may already be installed)"

# Step 4: Extract mod pack
echo ""
echo "=== Step 4: Extracting mod pack ==="
rm -rf OrionRootMenu
unzip -o mods-2.0.19.zip
echo "[+] Extracted to OrionRootMenu/"
echo ""
echo "Pack contents:"
ls -la OrionRootMenu/
echo ""
echo "Included pak mods:"
echo "  - cosmeticz: Unlock all cosmetics"
echo "  - kestrel-client: Driftrinth in-game client"
ls OrionRootMenu/libs/paks-optional/ 2>/dev/null && echo "Optional pak mods:" && ls OrionRootMenu/libs/paks-optional/

# Step 5: Push to Quest (manual method, doesn't need Kestrel license)
echo ""
echo "=== Step 5: Pushing mod pack to Quest ==="
QUEST_DIR="/data/local/tmp/kestrel-od"
adb shell "su -c 'mkdir -p $QUEST_DIR'" 2>/dev/null || adb shell "mkdir -p $QUEST_DIR" 2>/dev/null || true
adb push OrionRootMenu/ "$QUEST_DIR/"
echo "[+] Mod pack pushed to $QUEST_DIR/OrionRootMenu/"

echo ""
echo "============================================"
echo "  INSTALLATION COMPLETE"
echo "============================================"
echo ""
echo "Option A: Use Kestrel App (needs license key)"
echo "  1. Open Kestrel on Quest"
echo "  2. Enter your license key"
echo "  3. Find 'Orion Drift' and tap Start"
echo "  4. It auto-downloads and runs the pack"
echo ""
echo "Option B: Run manually with root (no license needed)"
echo "  1. adb shell"
echo "  2. su"
echo "  3. cd $QUEST_DIR/OrionRootMenu"
echo "  4. sh run.sh"
echo ""
echo "The pack includes:"
echo "  - Root bypass (502KB, comprehensive)"
echo "  - OBB patcher (patches game to load pak mods)"
echo "  - All cosmetics unlock"
echo "  - Speed cap remover"
echo "  - Every Ending hand menu"
echo "  - Driftrinth in-game client"
echo ""
