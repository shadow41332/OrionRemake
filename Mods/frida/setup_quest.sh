#!/bin/bash
#
# Setup frida-server on a rooted Meta Quest
# Null Meridian Interactive
#
# Prerequisites:
#   - Quest connected via USB with developer mode on
#   - Quest is ROOTED (or has a root shell method)
#   - adb installed on host (Chromebook Linux terminal works)
#
# Usage: ./setup_quest.sh

set -e

FRIDA_VERSION="16.6.6"
ARCH="arm64"
FRIDA_SERVER="frida-server-${FRIDA_VERSION}-android-${ARCH}"
DOWNLOAD_URL="https://github.com/frida/frida/releases/download/${FRIDA_VERSION}/${FRIDA_SERVER}.xz"
QUEST_PATH="/data/local/tmp/frida-server"

echo "================================================"
echo "  Quest Frida Server Setup"
echo "  Null Meridian Interactive"
echo "================================================"

# Check adb
if ! command -v adb &>/dev/null; then
    echo "[!] adb not found."
    echo "    Install: sudo apt install adb"
    echo "    Or: sudo apt install android-tools-adb"
    exit 1
fi

# Check device connected
echo "[*] Checking ADB connection..."
DEVICE=$(adb devices | grep -w "device" | head -1 | awk '{print $1}')
if [ -z "$DEVICE" ]; then
    echo "[!] No device found. Connect Quest via USB and enable developer mode."
    echo "    Then: adb devices"
    exit 1
fi
echo "[+] Device: $DEVICE"

# Check root
echo "[*] Checking root access..."
ROOT_CHECK=$(adb shell "su -c 'id'" 2>/dev/null || echo "")
if [[ ! "$ROOT_CHECK" == *"uid=0"* ]]; then
    echo "[!] Root access not available."
    echo "    Your Quest needs to be rooted for Frida injection."
    echo ""
    echo "    Root methods:"
    echo "    - Quest 2: https://github.com/AuroraDev/QuestPatcher"
    echo "    - Quest 3: Check vrdb.app for current methods"
    echo ""
    echo "    If your Quest IS rooted, make sure the su binary works:"
    echo "    adb shell su -c id"
    exit 1
fi
echo "[+] Root access confirmed"

# Check if frida-server already exists
EXISTING=$(adb shell "su -c 'ls ${QUEST_PATH} 2>/dev/null'" || echo "")
if [ -n "$EXISTING" ]; then
    echo "[*] frida-server already exists on device"
    read -p "    Replace it? (y/N) " -n 1 -r
    echo
    if [[ ! $REPLY =~ ^[Yy]$ ]]; then
        echo "[*] Keeping existing server. Starting it..."
        adb shell "su -c 'killall frida-server 2>/dev/null; ${QUEST_PATH} -D &'"
        sleep 2
        PID=$(adb shell "su -c 'pidof frida-server'" || echo "")
        if [ -n "$PID" ]; then
            echo "[+] frida-server running (PID: $PID)"
        else
            echo "[!] Failed to start. Try running manually:"
            echo "    adb shell"
            echo "    su"
            echo "    /data/local/tmp/frida-server -D &"
        fi
        exit 0
    fi
fi

# Download frida-server
echo "[*] Downloading frida-server ${FRIDA_VERSION} for ${ARCH}..."
TMPDIR=$(mktemp -d)
cd "$TMPDIR"

if command -v curl &>/dev/null; then
    curl -L -o "${FRIDA_SERVER}.xz" "$DOWNLOAD_URL"
elif command -v wget &>/dev/null; then
    wget -O "${FRIDA_SERVER}.xz" "$DOWNLOAD_URL"
else
    echo "[!] Neither curl nor wget found. Install one:"
    echo "    sudo apt install curl"
    exit 1
fi

if [ ! -f "${FRIDA_SERVER}.xz" ]; then
    echo "[!] Download failed."
    exit 1
fi

echo "[*] Extracting..."
xz -d "${FRIDA_SERVER}.xz"
if [ ! -f "${FRIDA_SERVER}" ]; then
    echo "[!] Extraction failed. Install xz-utils:"
    echo "    sudo apt install xz-utils"
    exit 1
fi

# Push to Quest
echo "[*] Pushing frida-server to Quest..."
adb push "${FRIDA_SERVER}" "${QUEST_PATH}"

echo "[*] Setting permissions..."
adb shell "su -c 'chmod 755 ${QUEST_PATH}'"

# Kill any existing instance and start
echo "[*] Starting frida-server..."
adb shell "su -c 'killall frida-server 2>/dev/null; sleep 1; ${QUEST_PATH} -D &'"
sleep 2

PID=$(adb shell "su -c 'pidof frida-server'" || echo "")
if [ -n "$PID" ]; then
    echo "[+] frida-server running! (PID: $PID)"
else
    echo "[!] Server may not have started. Try manually:"
    echo "    adb shell"
    echo "    su"
    echo "    /data/local/tmp/frida-server -D &"
fi

# Cleanup
cd /
rm -rf "$TMPDIR"

echo ""
echo "================================================"
echo "  Setup complete!"
echo ""
echo "  Next steps:"
echo "  1. Launch Orion Drift on the Quest"
echo "  2. Run: python3 loader.py --spawn"
echo "     Or:  python3 loader.py  (if game is already running)"
echo ""
echo "  First time? Run discovery mode:"
echo "     python3 loader.py --discover"
echo "================================================"
