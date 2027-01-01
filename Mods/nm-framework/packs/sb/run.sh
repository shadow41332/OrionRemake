#!/bin/bash
# Deploy and run SB (Scary Baboon) native mod on Quest
# Usage: bash run.sh [device-ip]
set -e
DIR="$(cd "$(dirname "$0")" && pwd)"
DIST="$DIR/../../dist/sb"
PKG="com.BabTeam.Baboon"
IP="${1:-}"

if [ -n "$IP" ]; then
    adb connect "$IP:5555" 2>/dev/null || true
fi

echo "[*] Pushing files..."
adb push "$DIST/nm_injector" /data/local/tmp/nm_injector
adb push "$DIST/libnm.so" /data/local/tmp/libnm.so
adb shell chmod 755 /data/local/tmp/nm_injector

echo "[*] Waiting for $PKG..."
while true; do
    PID=$(adb shell pidof "$PKG" 2>/dev/null | tr -d '\r')
    [ -n "$PID" ] && break
    sleep 1
done
echo "[+] Found PID: $PID"

echo "[*] Injecting..."
adb shell /data/local/tmp/nm_injector "$PID" /data/local/tmp/libnm.so

echo "[+] Done. Check logcat: adb logcat -s NM-SB"
