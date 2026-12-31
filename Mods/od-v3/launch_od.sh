#!/bin/bash
# ================================================
#  Orion Drift v3 - Complete Mod Launcher
#  Same-size OBB patch + Signing bypass + Root hide
#  For OD v1.0.85682 (versionCode 101077954)
# ================================================
set -euo pipefail

PACKAGE="com.AnotherAxiom.A2"
ACTIVITY="com.epicgames.unreal.GameActivity"
VERSION_CODE=101077954
OBB_DIR="/sdcard/Android/obb/$PACKAGE"
OBB_NAME="main.${VERSION_CODE}.${PACKAGE}.obb"
OBB_REMOTE="$OBB_DIR/$OBB_NAME"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
WORK_DIR="$HOME/od_v3_work"
FRIDA_REMOTE="/data/local/tmp/frida-inject"
# Default pak dirs: cosmetics + everyending
PAK_DIR_1="$SCRIPT_DIR/../od-root-bypass/paks"
PAK_DIR_2="$SCRIPT_DIR/../od-root-bypass/everyending"

echo "================================================"
echo "  Orion Drift v3 - Mod Launcher"
echo "  OBB patch + Signing bypass + Root hide"
echo "================================================"

# ---- Parse args ----
MODE="full"       # full, patch-only, launch-only, restore
MANUAL_PAK=""
for arg in "$@"; do
    case "$arg" in
        --patch-only)  MODE="patch-only" ;;
        --launch-only) MODE="launch-only" ;;
        --restore)     MODE="restore" ;;
        --help|-h)
            echo "Usage: $0 [options] [pak_dir]"
            echo "  --patch-only   Only patch OBB, don't launch"
            echo "  --launch-only  Only launch (OBB already patched)"
            echo "  --restore      Restore stock OBB"
            echo "  pak_dir        Custom pak directory"
            exit 0
            ;;
        *)
            if [ -d "$arg" ]; then
                MANUAL_PAK="$arg"
            fi
            ;;
    esac
done

# ---- Checks ----
echo ""
echo "=== Checks ==="

# use adb shell builtins instead of piping through grep (Chromebook low-memory segfault fix)
ADB_DEVS=$(adb devices 2>/dev/null || true)
case "$ADB_DEVS" in
    *"device"*) ;;
    *)
        echo "[!] No Quest connected"
        exit 1
        ;;
esac
echo "[+] Quest connected"

ROOT_ID=$(adb shell "su -c 'id'" 2>/dev/null || true)
case "$ROOT_ID" in
    *"uid=0"*) ;;
    *)
        echo "[!] Root not available"
        exit 1
        ;;
esac
echo "[+] Root OK"

# Version check (avoid grep/sed pipes for low-memory systems)
PKG_INFO=$(adb shell "dumpsys package $PACKAGE" 2>/dev/null || true)
INSTALLED_VC=$(echo "$PKG_INFO" | while IFS= read -r line; do case "$line" in *versionCode=*) echo "$line" | tr -d '\r'; break ;; esac; done)
INSTALLED_VC=${INSTALLED_VC#*versionCode=}
INSTALLED_VC=${INSTALLED_VC%% *}
INSTALLED_VN=$(echo "$PKG_INFO" | while IFS= read -r line; do case "$line" in *versionName=*) echo "$line" | tr -d '\r'; break ;; esac; done)
INSTALLED_VN=${INSTALLED_VN#*versionName=}
INSTALLED_VN=${INSTALLED_VN%% *}
echo "[+] Installed: versionName=$INSTALLED_VN versionCode=$INSTALLED_VC"

if [ "$INSTALLED_VC" != "$VERSION_CODE" ]; then
    echo "[!] GAME VERSION NOT SUPPORTED"
    echo "    Expected versionCode=$VERSION_CODE, got $INSTALLED_VC"
    echo "    Signing bypass RVAs are for v1.0.85682 only"
    exit 1
fi
echo "[+] Version OK"

# Check python3
if ! command -v python3 &>/dev/null; then
    echo "[!] python3 not found (needed for OBB patcher)"
    exit 1
fi
echo "[+] python3 OK"

# Check frida-inject on Quest
if ! adb shell "su -c 'test -f $FRIDA_REMOTE && echo yes'" 2>/dev/null | grep -q "yes"; then
    # try to push from local
    LOCAL_FRIDA="$SCRIPT_DIR/../od-root-bypass/frida-inject"
    if [ -f "$LOCAL_FRIDA" ]; then
        echo "[*] Pushing frida-inject to Quest..."
        adb push "$LOCAL_FRIDA" "$FRIDA_REMOTE" 2>/dev/null
        adb shell "su -c 'chmod 755 $FRIDA_REMOTE'"
        echo "[+] frida-inject pushed"
    else
        echo "[!] frida-inject not found at $FRIDA_REMOTE or locally"
        exit 1
    fi
else
    echo "[+] frida-inject on Quest"
fi

# Check root_hide.js
ROOT_HIDE="$SCRIPT_DIR/../od-root-bypass/assets/root_hide.js"
if [ ! -f "$ROOT_HIDE" ]; then
    ROOT_HIDE="$SCRIPT_DIR/../od-root-bypass/root_hide.js"
fi
if [ ! -f "$ROOT_HIDE" ]; then
    echo "[!] root_hide.js not found"
    exit 1
fi
echo "[+] root_hide.js found"

# Check signing bypass script
SIGN_BYPASS="$SCRIPT_DIR/od_sign_bypass.js"
if [ ! -f "$SIGN_BYPASS" ]; then
    echo "[!] od_sign_bypass.js not found"
    exit 1
fi
echo "[+] od_sign_bypass.js found"

# ---- Restore mode ----
if [ "$MODE" = "restore" ]; then
    echo ""
    echo "=== Restoring stock OBB ==="
    mkdir -p "$WORK_DIR"

    OBB_LOCAL="$WORK_DIR/$OBB_NAME"
    if [ -f "$OBB_LOCAL.original" ]; then
        echo "[*] Pushing original OBB back..."
        adb shell "su -c 'am force-stop $PACKAGE'" 2>/dev/null || true
        adb push "$OBB_LOCAL.original" "$OBB_REMOTE"
        adb shell "su -c 'chmod 660 \"$OBB_REMOTE\"'" 2>/dev/null || true
        echo "[+] Stock OBB restored"
    else
        echo "[!] No original backup at $OBB_LOCAL.original"
        echo "    Pull stock OBB first with --patch-only"
    fi
    exit 0
fi

# ---- OBB Patching ----
if [ "$MODE" != "launch-only" ]; then
    echo ""
    echo "=== OBB Patching ==="
    mkdir -p "$WORK_DIR"

    # Collect pak files into a staging dir
    STAGE="$WORK_DIR/paks_stage"
    rm -rf "$STAGE"
    mkdir -p "$STAGE"

    if [ -n "$MANUAL_PAK" ]; then
        echo "[*] Using custom pak dir: $MANUAL_PAK"
        cp "$MANUAL_PAK"/*.pak "$MANUAL_PAK"/*.ucas "$MANUAL_PAK"/*.utoc "$STAGE/" 2>/dev/null || true
    else
        # copy from both default pak dirs
        for d in "$PAK_DIR_1" "$PAK_DIR_2"; do
            if [ -d "$d" ]; then
                cp "$d"/*.pak "$d"/*.ucas "$d"/*.utoc "$STAGE/" 2>/dev/null || true
            fi
        done
    fi

    PAK_COUNT=$(find "$STAGE" -maxdepth 1 \( -name "*.pak" -o -name "*.ucas" -o -name "*.utoc" \) | wc -l)
    if [ "$PAK_COUNT" -eq 0 ]; then
        echo "[!] No .pak/.ucas/.utoc files found"
        exit 1
    fi
    echo "[+] $PAK_COUNT pak files staged"

    # Pull OBB if needed
    OBB_LOCAL="$WORK_DIR/$OBB_NAME"
    OBB_SIZE=$(adb shell "su -c 'wc -c < \"$OBB_REMOTE\"'" 2>/dev/null | tr -d '\r\n ')

    NEED_PULL=1
    if [ -f "$OBB_LOCAL" ]; then
        LOCAL_SIZE=$(stat -c %s "$OBB_LOCAL" 2>/dev/null || echo 0)
        if [ "$LOCAL_SIZE" = "2782964180" ]; then
            echo "[+] Stock OBB already pulled ($LOCAL_SIZE bytes)"
            NEED_PULL=0
        elif [ -f "$OBB_LOCAL.original" ]; then
            ORIG_SIZE=$(stat -c %s "$OBB_LOCAL.original" 2>/dev/null || echo 0)
            if [ "$ORIG_SIZE" = "2782964180" ]; then
                echo "[+] Restoring local copy from .original backup"
                cp "$OBB_LOCAL.original" "$OBB_LOCAL"
                NEED_PULL=0
            fi
        fi
    fi

    if [ "$NEED_PULL" = "1" ]; then
        echo ""
        echo "[*] Pulling OBB from Quest (~2.8 GB, 3-8 min)..."
        adb pull "$OBB_REMOTE" "$OBB_LOCAL"
        echo "[+] Pull complete"
    fi

    # Save original backup
    if [ ! -f "$OBB_LOCAL.original" ]; then
        cp "$OBB_LOCAL" "$OBB_LOCAL.original"
        echo "[+] Original backup saved"
    else
        # make sure we're patching the stock copy
        ORIG_SIZE=$(stat -c %s "$OBB_LOCAL.original" 2>/dev/null || echo 0)
        CURR_SIZE=$(stat -c %s "$OBB_LOCAL" 2>/dev/null || echo 0)
        if [ "$CURR_SIZE" != "2782964180" ] && [ "$ORIG_SIZE" = "2782964180" ]; then
            echo "[*] Restoring stock OBB before patching"
            cp "$OBB_LOCAL.original" "$OBB_LOCAL"
        fi
    fi

    # Patch
    echo ""
    python3 -I "$SCRIPT_DIR/od_obb_patch.py" "$OBB_LOCAL" "$STAGE"
    PATCH_RC=$?

    if [ "$PATCH_RC" -ne 0 ]; then
        echo "[!] OBB patch failed"
        exit 1
    fi

    # Push patched OBB
    echo ""
    echo "[*] Pushing patched OBB to Quest (~2.8 GB, 3-8 min)..."
    adb shell "su -c 'am force-stop $PACKAGE'" 2>/dev/null || true
    adb push "$OBB_LOCAL" "$OBB_REMOTE"
    adb shell "su -c 'chmod 660 \"$OBB_REMOTE\"'" 2>/dev/null || true

    QUEST_SIZE=$(adb shell "su -c 'wc -c < \"$OBB_REMOTE\"'" 2>/dev/null | tr -d '\r\n ')
    echo "[+] Push complete (Quest: $QUEST_SIZE bytes)"

    if [ "$QUEST_SIZE" != "2782964180" ]; then
        echo "[!] Size mismatch on Quest! Expected 2782964180, got $QUEST_SIZE"
        exit 1
    fi
    echo "[+] Size verified: matches stock"
fi

if [ "$MODE" = "patch-only" ]; then
    echo ""
    echo "================================================"
    echo "  OBB patched. Run with --launch-only next."
    echo "================================================"
    exit 0
fi

# ---- Launch sequence ----
echo ""
echo "=== Phase 1: Root hardening ==="
adb shell "su -c 'magisk --denylist add $PACKAGE'" 2>/dev/null || true
echo "[+] DenyList updated"

adb shell "su -c 'am force-stop $PACKAGE'" 2>/dev/null || true
adb shell "su -c 'pkill -f frida'" 2>/dev/null || true
sleep 0.5

# Push scripts
adb push "$ROOT_HIDE" /data/local/tmp/root_hide.js 2>/dev/null
adb push "$SIGN_BYPASS" /data/local/tmp/od_sign_bypass.js 2>/dev/null

echo ""
echo "=== Phase 2: App Safety bypass ==="
APPSAFETY="$SCRIPT_DIR/../od-root-bypass/assets/appsafety.js"
if [ ! -f "$APPSAFETY" ]; then
    APPSAFETY="$ROOT_HIDE"  # root_hide works for App Safety too
fi

SAFETY_PID=$(adb shell "su -c 'pidof com.oculus.appsafety'" 2>/dev/null | tr -d '\r')
if [ -n "$SAFETY_PID" ]; then
    echo "[*] Injecting root hide into App Safety (PID $SAFETY_PID)..."
    adb push "$APPSAFETY" /data/local/tmp/appsafety_od.js 2>/dev/null
    timeout 8 adb shell "su -c '$FRIDA_REMOTE -p $SAFETY_PID -s /data/local/tmp/appsafety_od.js -R v8 -e'" 2>/dev/null || true
    echo "[+] App Safety bypass done"
else
    echo "[*] App Safety not running (starting it)..."
    adb shell "su -c 'am start-foreground-service -n com.oculus.appsafety/.AppSafetyService'" 2>/dev/null || true
    sleep 3
    SAFETY_PID=$(adb shell "su -c 'pidof com.oculus.appsafety'" 2>/dev/null | tr -d '\r')
    if [ -n "$SAFETY_PID" ]; then
        adb push "$APPSAFETY" /data/local/tmp/appsafety_od.js 2>/dev/null
        timeout 8 adb shell "su -c '$FRIDA_REMOTE -p $SAFETY_PID -s /data/local/tmp/appsafety_od.js -R v8 -e'" 2>/dev/null || true
        echo "[+] App Safety bypass done"
    else
        echo "[*] App Safety not found, continuing"
    fi
fi

echo ""
echo "=== Phase 3: Spawn game with root hiding ==="
echo "[*] Spawning OD with root_hide.js..."
adb shell "su -c '$FRIDA_REMOTE -f $PACKAGE -s /data/local/tmp/root_hide.js -R v8'" &
SPAWN_PID=$!
sleep 8

GAME_PID=$(adb shell "su -c 'pidof $PACKAGE'" 2>/dev/null | tr -d '\r')
if [ -z "$GAME_PID" ]; then
    echo "[!] Game process not found after spawn"
    kill $SPAWN_PID 2>/dev/null || true
    exit 1
fi
echo "[+] OD running (PID $GAME_PID)"

echo ""
echo "=== Phase 4: Signing bypass ==="
echo "[*] Injecting signing bypass into game (PID $GAME_PID)..."
adb shell "su -c '$FRIDA_REMOTE -p $GAME_PID -s /data/local/tmp/od_sign_bypass.js -R v8 -e'" &
SIGN_PID=$!

# wait for UNLOCK_OK or timeout
SIGN_OK=0
for i in $(seq 1 30); do
    sleep 1
    if ! kill -0 $SIGN_PID 2>/dev/null; then
        SIGN_OK=1
        break
    fi
done

if [ "$SIGN_OK" = "0" ]; then
    echo "[!] Signing bypass timed out"
    kill $SIGN_PID 2>/dev/null || true
else
    echo "[+] Signing bypass complete"
fi

# Detach frida from game after a bit
(
    sleep 20
    kill $SPAWN_PID 2>/dev/null || true
    adb shell "su -c 'pkill -f frida-inject'" 2>/dev/null || true
) &
CLEANUP_PID=$!
disown $CLEANUP_PID 2>/dev/null || true

echo ""
echo "================================================"
echo "  OD launched with mods"
echo "================================================"
echo ""
echo "  Pak mods loaded from patched OBB (same size)."
echo "  Signing bypass: RegisterSigningKeyCallback -> ret"
echo "  Root hiding active."
echo ""
echo "  Every Ending: LEFT thumbstick click"
echo "  Cosmetics: should load automatically"
echo ""
echo "  Frida disconnects in ~20s (patches stay in memory)."
echo ""

wait $SPAWN_PID 2>/dev/null || true
echo "[+] Done"
