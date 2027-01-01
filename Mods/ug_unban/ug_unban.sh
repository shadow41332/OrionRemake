#!/system/bin/sh
# ============================================================
# Null Meridian - UG Unbanner v2.0
# Root-based Frida HWID bypass for com.ContinuumXR.UG
# Hooks identity reads instead of trying to change properties
# ============================================================
TAG="[NM-UG-UNBAN]"
PKG="com.ContinuumXR.UG"
MODDIR="/data/adb/ug_unban"
INJECT="$MODDIR/frida-inject"
SCRIPT="$MODDIR/ug_unban.js"
IDENTITY="$MODDIR/identity.json"
LOG="$MODDIR/ug_unban.log"
SETTLE=8

log() { echo "$TAG $(date '+%H:%M:%S') $1" | tee -a "$LOG"; }
die() { log "FATAL: $1"; exit 1; }

# Random hex generator
randhex() {
    head -c "$1" /dev/urandom 2>/dev/null | od -An -tx1 2>/dev/null | tr -d ' \n' | head -c "$(($1 * 2))"
}

# Generate new persistent identity
generate_identity() {
    local serial="QST$(randhex 5 | tr 'a-f' 'A-F')"
    local android_id="$(randhex 8)"
    local hwid="$(randhex 8 | tr 'a-f' 'A-F')"
    local h=$(randhex 16)
    local device_id="${h:0:8}-${h:8:4}-4${h:13:3}-a${h:17:3}-${h:20:12}"
    local mac="02:$(randhex 1):$(randhex 1):$(randhex 1):$(randhex 1):$(randhex 1)"
    local hostname="quest3-$(randhex 3)"
    local build_num=$((170000 + RANDOM % 9999))
    local build_sub=$((RANDOM % 999))
    local fp="meta/hollywood/hollywood:14/SQ3A.${build_num}.$(printf '%03d' $build_sub):user/release-keys"
    local build_id="OPR1.${build_num}.$(printf '%03d' $build_sub)"
    local oculus_uid="1$(randhex 8 | tr -d 'a-f' | head -c 15)"
    # Ensure 16 digits
    while [ ${#oculus_uid} -lt 16 ]; do oculus_uid="${oculus_uid}$((RANDOM % 10))"; done

    cat > "$IDENTITY" << IDEOF
{
  "serial": "$serial",
  "android_id": "$android_id",
  "device_id": "$device_id",
  "hwid": "$hwid",
  "fingerprint": "$fp",
  "mac": "$mac",
  "hostname": "$hostname",
  "build_id": "$build_id",
  "oculus_user_id": "$oculus_uid",
  "created": "$(date '+%Y-%m-%d %H:%M:%S')"
}
IDEOF
    chmod 644 "$IDENTITY"
    log "New identity generated:"
    log "  Serial:      $serial"
    log "  HWID:        $hwid"
    log "  Device ID:   $device_id"
    log "  Android ID:  $android_id"
    log "  Oculus UID:  $oculus_uid"
}

# Wipe ALL UG game data
wipe_ug() {
    log "Wiping UG game data..."
    am force-stop "$PKG" 2>/dev/null || true
    sleep 1

    # Full data clear
    pm clear "$PKG" 2>/dev/null || true
    log "  pm clear done"

    # Delete any leftover ban/identity caches
    rm -rf "/data/data/$PKG/shared_prefs/" 2>/dev/null
    rm -rf "/data/data/$PKG/cache/" 2>/dev/null
    rm -rf "/data/data/$PKG/files/" 2>/dev/null
    rm -rf "/data/data/$PKG/databases/" 2>/dev/null
    rm -rf "/data/data/$PKG/app_webview/" 2>/dev/null
    rm -rf "/sdcard/Android/data/$PKG/" 2>/dev/null
    rm -rf "/data/local/tmp/NMUnderground/" 2>/dev/null
    rm -rf "/data/local/tmp/ug_ban*" 2>/dev/null

    # Unity analytics/crash caches
    rm -rf "/data/data/$PKG/files/Unity/" 2>/dev/null

    log "  All UG data wiped"
}

# Also resetprop as belt-and-suspenders (the Frida hooks are the real fix)
apply_resetprop() {
    if ! command -v resetprop >/dev/null 2>&1; then
        log "  resetprop not found, skipping (Frida hooks handle it)"
        return
    fi

    # Read identity
    local serial=$(grep '"serial"' "$IDENTITY" | cut -d'"' -f4)
    local hwid=$(grep '"hwid"' "$IDENTITY" | cut -d'"' -f4)
    local device_id=$(grep '"device_id"' "$IDENTITY" | cut -d'"' -f4)
    local fp=$(grep '"fingerprint"' "$IDENTITY" | cut -d'"' -f4)
    local hostname=$(grep '"hostname"' "$IDENTITY" | cut -d'"' -f4)
    local build_id=$(grep '"build_id"' "$IDENTITY" | cut -d'"' -f4)

    resetprop -n ro.serialno "$serial" 2>/dev/null
    resetprop -n ro.boot.serialno "$serial" 2>/dev/null
    resetprop -n ro.build.serial "$serial" 2>/dev/null
    resetprop -n ro.oculus.deviceid "$device_id" 2>/dev/null
    resetprop -n ro.oculus.hwid "$hwid" 2>/dev/null
    resetprop -n ro.oculus.serial "$serial" 2>/dev/null
    resetprop -n persist.oculus.deviceid "$device_id" 2>/dev/null
    resetprop -n ro.build.fingerprint "$fp" 2>/dev/null
    resetprop -n ro.build.display.id "$build_id" 2>/dev/null
    resetprop -n net.hostname "$hostname" 2>/dev/null
    resetprop -n ro.build.tags "release-keys" 2>/dev/null
    resetprop -n ro.build.type "user" 2>/dev/null
    resetprop -n ro.debuggable "0" 2>/dev/null
    resetprop -n ro.secure "1" 2>/dev/null

    log "  resetprop applied (belt-and-suspenders)"
}

# Spoof android_id via settings
spoof_android_id() {
    local android_id=$(grep '"android_id"' "$IDENTITY" | cut -d'"' -f4)
    settings put secure android_id "$android_id" 2>/dev/null
    log "  android_id -> $android_id"
}

# Wait for game process
wait_for_game() {
    local gp=""
    local tries=0
    while [ -z "$gp" ] && [ $tries -lt 80 ]; do
        gp=$(pidof "$PKG" 2>/dev/null || true)
        [ -z "$gp" ] && sleep 0.5
        tries=$((tries + 1))
    done
    echo "$gp"
}

# Wait for libil2cpp.so
wait_for_il2cpp() {
    local pid="$1"
    local tries=0
    while [ $tries -lt 60 ]; do
        if grep -q "libil2cpp.so" "/proc/$pid/maps" 2>/dev/null; then return 0; fi
        sleep 0.5
        tries=$((tries + 1))
    done
    return 1
}

# Inject and launch
inject_and_launch() {
    # Kill old sessions
    pkill -f "frida.*$PKG" 2>/dev/null || true
    am force-stop "$PKG" 2>/dev/null || true
    sleep 1

    # Launch game
    local activity
    activity=$(cmd package resolve-activity --brief -a android.intent.action.MAIN -c android.intent.category.LAUNCHER "$PKG" 2>/dev/null | tail -n 1 | tr -d '\r')
    if [ -z "$activity" ]; then
        activity="$PKG/com.unity3d.player.UnityPlayerActivity"
    fi

    log "Launching: $activity"
    am start -n "$activity" 2>/dev/null || monkey -p "$PKG" -c android.intent.category.LAUNCHER 1 2>/dev/null || true

    local gp
    gp=$(wait_for_game)
    if [ -z "$gp" ]; then
        log "ERROR: Game process not found"
        return 1
    fi
    log "PID: $gp"

    log "Waiting for libil2cpp.so..."
    if ! wait_for_il2cpp "$gp"; then
        log "WARNING: libil2cpp.so not in maps, injecting anyway"
    fi

    log "Settling ${SETTLE}s..."
    sleep "$SETTLE"

    if ! kill -0 "$gp" 2>/dev/null; then
        log "ERROR: Game died during settle"
        return 1
    fi

    log "Injecting HWID bypass..."
    setsid "$INJECT" -p "$gp" -s "$SCRIPT" -R v8 >> "$LOG" 2>&1 &
    local fpid=$!
    sleep 4

    if kill -0 "$fpid" 2>/dev/null; then
        log "Frida active (PID $fpid)"
    else
        wait "$fpid" 2>/dev/null
        local rc=$?
        [ "$rc" -eq 0 ] && log "Injected and detached" || log "WARNING: Frida exited code $rc"
    fi
}

# ---- MAIN ----
mkdir -p "$MODDIR" 2>/dev/null || true
[ ! -x "$INJECT" ] && die "frida-inject missing at $INJECT (must be decompressed ELF)"
[ ! -f "$SCRIPT" ] && die "ug_unban.js missing at $SCRIPT"

case "${1:-unban}" in
    unban)
        log "========================================="
        log "NM UG Unbanner v2.0"
        log "========================================="

        # Step 1: Generate new identity (or keep existing)
        if [ -f "$IDENTITY" ] && [ "$2" != "--new" ]; then
            log "Using existing identity from $IDENTITY"
            log "  (pass --new to generate fresh identity)"
            cat "$IDENTITY" | while read line; do log "  $line"; done
        else
            generate_identity
        fi

        # Step 2: Wipe game data
        wipe_ug

        # Step 3: Apply resetprop (backup layer)
        apply_resetprop

        # Step 4: Spoof android_id
        spoof_android_id

        # Step 5: Add to Magisk DenyList
        if command -v magisk >/dev/null 2>&1; then
            magisk --denylist add "$PKG" 2>/dev/null
            log "Added to Magisk DenyList"
        fi
        setenforce 0 2>/dev/null

        # Step 6: Launch with HWID bypass injection
        inject_and_launch

        log "========================================="
        log "UG should now see a brand new device."
        log "If still banned: try --new for fresh identity"
        log "  sh $MODDIR/ug_unban.sh unban --new"
        log "========================================="
        ;;

    launch)
        log "Launching with existing identity..."
        if [ ! -f "$IDENTITY" ]; then
            log "No identity found, generating..."
            generate_identity
        fi
        apply_resetprop
        spoof_android_id
        inject_and_launch
        ;;

    newid)
        log "Generating fresh identity..."
        generate_identity
        log "Run 'sh $0 unban' to wipe and launch with new ID"
        ;;

    stop)
        log "Stopping..."
        pkill -f "frida.*$PKG" 2>/dev/null || true
        am force-stop "$PKG" 2>/dev/null || true
        log "Stopped"
        ;;

    status)
        local gp=$(pidof "$PKG" 2>/dev/null || true)
        local fp=$(pgrep -f "frida.*$PKG" 2>/dev/null || true)
        log "Game PID: ${gp:-not running}"
        log "Frida PID: ${fp:-not running}"
        [ -f "$IDENTITY" ] && log "Identity:" && cat "$IDENTITY"
        [ -f "$LOG" ] && log "Last 5 log:" && tail -5 "$LOG"
        ;;

    *)
        echo "Usage: $0 {unban [--new]|launch|newid|stop|status}"
        echo ""
        echo "  unban        Wipe data + generate ID + inject (first time)"
        echo "  unban --new  Same but force new identity"
        echo "  launch       Launch with existing identity (daily use)"
        echo "  newid        Just generate a new identity"
        echo "  stop         Kill game and Frida"
        echo "  status       Show current state"
        ;;
esac
