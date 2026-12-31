#!/system/bin/sh
# Seralyth Menu 5.0.1 - root launcher (run inside Magisk su on the headset)
# Usage: su -c "sh /sdcard/Download/SeralythRootMenu/run.sh"
#        su -c "sh /sdcard/Download/seralyth-menu-quest-android/run.sh"
#        sh run.sh --manual
#
# Works in both pack layouts:
#   SeralythRootMenu/             -> libs/seralyth_injector + libs/libseralyth.js
#   seralyth-menu-quest-android/  -> android/vendor/frida-inject + android/agent.js
#
# Runs fully on the headset with no PC: it stages the injector and the menu
# payload, launches Gorilla Tag itself, waits for the game's IL2CPP runtime
# (libil2cpp.so) to be mapped, then injects the Seralyth Menu and detaches.
# Use --manual to skip auto-launch and open Gorilla Tag yourself. If your su
# app hides all output until the command ends, run `su` first and then:
#   sh /sdcard/Download/SeralythRootMenu/run.sh

PKG="com.AnotherAxiom.GorillaTag"
GAME="Gorilla Tag"
TMP="/data/local/tmp"
RUNDIR="$TMP/seralyth-menu-quest"
INJ="$RUNDIR/frida-inject"
AGENT="$RUNDIR/agent.js"
STATE="$RUNDIR/attached.pid"
RUNLOG="$TMP/SeralythRootMenu.run.log"
LOG="$TMP/SeralythRootMenu.log"

# Colours only on a real terminal, so logs and pipes stay clean.
if [ -t 1 ] && [ "${TERM:-dumb}" != "dumb" ]; then
    C0=$(printf '\033[0m'); CB=$(printf '\033[1m'); CD=$(printf '\033[2m')
    CBL=$(printf '\033[94m'); CC=$(printf '\033[96m'); CG=$(printf '\033[92m')
    CY=$(printf '\033[93m'); CR=$(printf '\033[91m')
else
    C0=""; CB=""; CD=""; CBL=""; CC=""; CG=""; CY=""; CR=""
fi

print_banner() {
    printf '\n%s%s\n' "$CBL$CB"
    printf '%s\n' \
' ####  #####  ####   ###   #      #   # ##### #   #' \
'#      #      #   # #   #  #      #   #   #   #   #' \
' ####  ####   ####  #####  #      #   #   #   #####' \
'     # #      #  #  #   #  #       # #    #   #   #' \
' ####  #####  #   # #   #  #####    #     #   #   #'
    printf '%s\n' "$C0"
    printf '  %sSERALYTH MENU 5.0.1%s   %s//  Quest root port  //  root launcher%s\n\n' "$CB$CC" "$C0" "$CD" "$C0"
}
say() { printf '%s[Seralyth]%s %s\n' "$CBL" "$C0" "$*"; }
step() { printf '  %s>>%s %s\n' "$CC$CB" "$C0" "$*"; }
note() { printf '     %s%s%s\n' "$CD" "$*" "$C0"; }
fail() { printf '  %s[!] ERROR:%s %s\n' "$CR$CB" "$C0" "$*"; exit 1; }
box() { # box <color> <text, max 37 chars>
    _c=$1
    _t=$2
    printf '\n  %s+-----------------------------------------+%s\n' "$_c" "$C0"
    printf '  %s|%s  %s%-37s%s  %s|%s\n' "$_c" "$C0" "$CB" "$_t" "$C0" "$_c" "$C0"
    printf '  %s+-----------------------------------------+%s\n\n' "$_c" "$C0"
}

usage() {
    printf '%s\n' \
'usage: sh run.sh [options]' \
'  --manual           do not launch Gorilla Tag automatically; open it yourself' \
'                     (alias: --no-launch; run.sh waits up to --wait seconds)' \
'  --launch-delay SEC wait SEC seconds before injecting (default: 20 when the game' \
'                     was not already running; 0 when it was already running)' \
'  --wait SEC         seconds to wait for the game process (default: 90)' \
'  --runtime NAME     Frida JavaScript runtime: qjs or v8 (default: qjs)' \
'  --foreground       keep the injector attached and show logs (Ctrl-C unloads)' \
'  --force            inject even if this launcher already injected this process' \
'  -h, --help         show this help' \
'' \
'Normal launch from Termux:' \
'  su -c "sh /sdcard/Download/SeralythRootMenu/run.sh"' \
'' \
'If Gorilla Tag is closed, run.sh opens it, waits for it to load, then injects' \
'the menu. Keep Termux open until the command finishes.'
}

is_number() {
    case "$1" in
        ''|*[!0-9]*) return 1 ;;
        *) return 0 ;;
    esac
}

# Ask Android for Gorilla Tag's launcher activity, then start it. All of this
# runs on the headset, so no PC or adb is needed.
resolve_activity() {
    if command -v cmd >/dev/null 2>&1; then
        _act=$(cmd package resolve-activity --brief -a android.intent.action.MAIN -c android.intent.category.LAUNCHER "$PKG" 2>/dev/null | tail -n 1 | tr -d '\r')
        case "$_act" in
            */*) printf '%s\n' "$_act"; return 0 ;;
        esac
    fi
    return 1
}

launch_game() {
    if command -v am >/dev/null 2>&1; then
        _act=$(resolve_activity 2>/dev/null) || _act=""
        if [ -n "$_act" ]; then
            _out=$(am start -n "$_act" 2>&1)
            case "$_out" in
                *"Starting: Intent"*)
                    case "$_out" in
                        *"Error"*|*"Exception"*|*"Permission Denial"*) ;;
                        *) return 0 ;;
                    esac
                    ;;
            esac
        fi
    fi
    if command -v monkey >/dev/null 2>&1; then
        _out=$(monkey -p "$PKG" -c android.intent.category.LAUNCHER 1 2>&1)
        case "$_out" in
            *"Events injected: 1"*) return 0 ;;
        esac
    fi
    if command -v am >/dev/null 2>&1; then
        _out=$(am start -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -p "$PKG" 2>&1)
        case "$_out" in
            *"Starting: Intent"*)
                case "$_out" in
                    *"Error"*|*"Exception"*|*"Permission Denial"*) ;;
                    *) return 0 ;;
                esac
                ;;
        esac
    fi
    return 1
}

# PID of the running game (first match), or nothing.
game_pid() {
    _p=$(pidof "$PKG" 2>/dev/null | tr ' ' '\n' | head -n 1 | tr -d '\r')
    if [ -n "$_p" ]; then
        printf '%s\n' "$_p"
        return 0
    fi
    for _d in /proc/[0-9]*; do
        [ -r "$_d/cmdline" ] || continue
        _c=$(tr '\0' '\n' < "$_d/cmdline" 2>/dev/null | head -n 1)
        if [ "$_c" = "$PKG" ]; then
            printf '%s\n' "${_d#/proc/}"
            return 0
        fi
    done
    return 1
}

# The menu uses the IL2CPP bridge, so wait until the game maps libil2cpp.so.
il2cpp_mapped() {
    [ -n "$1" ] && grep -q "libil2cpp.so" "/proc/$1/maps" 2>/dev/null
}

AUTO_LAUNCH=1
FOREGROUND=0
FORCE=0
RUNTIME="qjs"
WAIT=90
LAUNCH_DELAY=20
LAUNCH_DELAY_SET=0
IL_WAIT_MAX=60

print_banner

while [ "$#" -gt 0 ]; do
    case "$1" in
        --manual|--no-launch)
            AUTO_LAUNCH=0
            ;;
        --foreground)
            FOREGROUND=1
            ;;
        --force)
            FORCE=1
            ;;
        --launch-delay)
            [ "$#" -ge 2 ] || fail "--launch-delay needs a whole number of seconds"
            is_number "$2" || fail "--launch-delay needs a whole number of seconds"
            LAUNCH_DELAY="$2"
            LAUNCH_DELAY_SET=1
            shift
            ;;
        --launch-delay=*)
            LAUNCH_DELAY=${1#--launch-delay=}
            is_number "$LAUNCH_DELAY" || fail "--launch-delay needs a whole number of seconds"
            LAUNCH_DELAY_SET=1
            ;;
        --wait)
            [ "$#" -ge 2 ] || fail "--wait needs a whole number of seconds"
            is_number "$2" || fail "--wait needs a whole number of seconds"
            WAIT="$2"
            shift
            ;;
        --wait=*)
            WAIT=${1#--wait=}
            is_number "$WAIT" || fail "--wait needs a whole number of seconds"
            ;;
        --runtime)
            [ "$#" -ge 2 ] || fail "--runtime needs a value (qjs or v8)"
            RUNTIME="$2"
            shift
            ;;
        --runtime=*)
            RUNTIME=${1#--runtime=}
            ;;
        --help|-h)
            usage
            exit 0
            ;;
        *)
            fail "unknown option: $1 (try --help)"
            ;;
    esac
    shift
done
case "$RUNTIME" in
    qjs|v8) ;;
    *) fail "unsupported runtime '$RUNTIME' (use qjs or v8)" ;;
esac

if [ "$(id -u 2>/dev/null || echo unknown)" != "0" ]; then
    fail 'root required. Run: su -c "sh /sdcard/Download/SeralythRootMenu/run.sh"'
fi
step "root shell ready"

ABI=$(getprop ro.product.cpu.abi 2>/dev/null || true)
case "$ABI" in
    arm64-v8a|aarch64|"") ;;
    *) fail "this package has an ARM64 injector, but the device reports '$ABI'" ;;
esac

SCRIPT_DIR=$(CDPATH= cd "$(dirname "$0")" 2>/dev/null && pwd)
[ -n "$SCRIPT_DIR" ] || SCRIPT_DIR="/sdcard/Download/SeralythRootMenu"

# Find the payload kit next to run.sh. Two layouts are accepted:
#   libs/    -> seralyth_injector + libseralyth.js      (SeralythRootMenu pack)
#   android/ -> vendor/frida-inject + agent.js          (project source tree)
# Also accept an extra nested folder created by unzipping on the headset, and
# the /storage/emulated/0 path.
KIT_DIR=""; INJ_SRC=""; PAY_SRC=""; HASH_SRC=""
find_kit() {
    for d in "$SCRIPT_DIR/libs" \
             "$SCRIPT_DIR/SeralythRootMenu/libs" \
             "/sdcard/Download/SeralythRootMenu/libs" \
             "/sdcard/Download/SeralythRootMenu/SeralythRootMenu/libs" \
             "/storage/emulated/0/Download/SeralythRootMenu/libs" \
             "/storage/emulated/0/Download/SeralythRootMenu/SeralythRootMenu/libs"; do
        if [ -f "$d/seralyth_injector" ] && [ -f "$d/libseralyth.js" ]; then
            KIT_DIR="$d"; INJ_SRC="$d/seralyth_injector"; PAY_SRC="$d/libseralyth.js"; HASH_SRC="$d/seralyth_injector.sha256"
            return 0
        fi
    done
    for d in "$SCRIPT_DIR/android" \
             "$SCRIPT_DIR/seralyth-menu-quest-android/android" \
             "/sdcard/Download/seralyth-menu-quest-android/android" \
             "/sdcard/Download/seralyth-menu-quest-android/seralyth-menu-quest-android/android" \
             "/sdcard/Download/SeralythRootMenu/android" \
             "/storage/emulated/0/Download/seralyth-menu-quest-android/android" \
             "/storage/emulated/0/Download/SeralythRootMenu/android"; do
        if [ -f "$d/vendor/frida-inject" ] && [ -f "$d/agent.js" ]; then
            KIT_DIR="$d"; INJ_SRC="$d/vendor/frida-inject"; PAY_SRC="$d/agent.js"; HASH_SRC="$d/vendor/frida-inject.sha256"
            return 0
        fi
    done
    return 1
}
if ! find_kit; then
    printf '  %s[!] ERROR:%s cannot find the payload kit\n' "$CR$CB" "$C0"
    say "Checked next to run.sh ($SCRIPT_DIR) and /sdcard/Download/."
    say "Need libs/seralyth_injector + libs/libseralyth.js, or android/vendor/frida-inject + android/agent.js."
    say "Copy run.sh together with its libs/ or android/ folder (flat, not doubly nested)."
    exit 1
fi
step "payload kit found"
note "$KIT_DIR"

if command -v sha256sum >/dev/null 2>&1 && [ -f "$HASH_SRC" ]; then
    EXPECTED_HASH=$(sed -n '1{s/[[:space:]].*$//;p;}' "$HASH_SRC")
    ACTUAL_HASH=$(sha256sum "$INJ_SRC" | sed 's/[[:space:]].*$//')
    if [ "$EXPECTED_HASH" != "$ACTUAL_HASH" ]; then
        fail "the bundled injector failed its SHA-256 integrity check ($INJ_SRC)"
    fi
    step "injector integrity OK (Frida 17.18.0, Android ARM64)"
fi

rm -f "$RUNLOG" 2>/dev/null
: > "$LOG" 2>/dev/null

mkdir -p "$RUNDIR" || fail "cannot create $RUNDIR"
cp "$INJ_SRC" "$INJ.tmp" && mv "$INJ.tmp" "$INJ" || fail "cannot copy injector to $RUNDIR"
chmod 755 "$INJ" || fail "cannot chmod injector"
step "injector staged in $RUNDIR"

cp "$PAY_SRC" "$AGENT.tmp" && mv "$AGENT.tmp" "$AGENT" || fail "cannot copy menu payload to $RUNDIR"
chmod 644 "$AGENT" || fail "cannot chmod menu payload"
if command -v restorecon >/dev/null 2>&1; then
    restorecon "$INJ" "$AGENT" >/dev/null 2>&1 || true
fi
step "menu payload (Seralyth Menu 5.0.1, ported-only) staged in $RUNDIR"

APK_PATH=$(pm path "$PKG" 2>/dev/null | sed -n 's/^package://p' | head -n 1)
if [ -z "$APK_PATH" ] || [ ! -f "$APK_PATH" ]; then
    for p in /data/app/*/"$PKG"-*/base.apk /data/app/"$PKG"-*/base.apk; do
        if [ -f "$p" ]; then APK_PATH="$p"; break; fi
    done
fi
if [ -z "$APK_PATH" ] || [ ! -f "$APK_PATH" ]; then
    fail "$PKG is not installed (or pm path failed)"
fi
step "$GAME is installed"

# Keep running if the terminal app closes when Gorilla Tag takes the foreground.
trap '' HUP

PID=$(game_pid 2>/dev/null) || PID=""
ALREADY_RUNNING=0
if [ -n "$PID" ]; then
    ALREADY_RUNNING=1
    if [ "$FORCE" != "1" ] && [ -f "$STATE" ]; then
        PREVIOUS_PID=$(cat "$STATE" 2>/dev/null || true)
        if [ "$PREVIOUS_PID" = "$PID" ]; then
            fail "this launcher already injected process $PID. Restart $GAME before reinjecting, or use --force at your own risk."
        fi
    fi
fi

ARM_TEXT="$GAME is starting..."
if [ "$ALREADY_RUNNING" = "1" ]; then
    ARM_TEXT="$GAME is running..."
elif [ "$AUTO_LAUNCH" != "1" ]; then
    ARM_TEXT="launch $GAME now!"
fi
printf '\n'
printf '  %s+-----------------------------------------+%s\n' "$CG" "$C0"
printf '  %s|%s  %s>> ARMED <<%s  %-26s%s|%s\n' "$CG" "$C0" "$CG$CB" "$C0" "$ARM_TEXT" "$CG" "$C0"
printf '  %s+-----------------------------------------+%s\n\n' "$CG" "$C0"

STARTED=0
if [ "$ALREADY_RUNNING" != "1" ]; then
    if [ "$AUTO_LAUNCH" = "1" ]; then
        say "Launching $GAME now (on-device, no PC needed)..."
        sleep 1
        if launch_game; then
            step "$GAME launch sent"
        else
            say "Auto-launch failed. Open $GAME from your library now."
        fi
    else
        say "Waiting for you to launch $GAME (up to ${WAIT}s)."
    fi
    say "Tap Secondary (Y) on your left hand in game to open the menu. Tap it again to close."

    ELAPSED=0
    while [ "$ELAPSED" -lt "$WAIT" ]; do
        PID=$(game_pid 2>/dev/null) || PID=""
        if [ -n "$PID" ]; then
            break
        fi
        sleep 1
        ELAPSED=$((ELAPSED + 1))
        if [ $((ELAPSED % 20)) -eq 0 ]; then
            if [ "$AUTO_LAUNCH" = "1" ]; then
                say "still waiting for $GAME process (${ELAPSED}s / ${WAIT}s)"
            else
                say "still waiting... launch $GAME now (${ELAPSED}s / ${WAIT}s)"
            fi
        fi
    done
    if [ -z "$PID" ]; then
        box "$CR" "GAME DID NOT START"
        say "$GAME did not start within ${WAIT}s. Open it yourself, then run again."
        exit 1
    fi
    STARTED=1
    step "$GAME is running (PID $PID)"
else
    say "Tap Secondary (Y) on your left hand in game to open the menu. Tap it again to close."
    step "$GAME is already running (PID $PID)"
fi

# A game opened by this launcher always waits the load delay. A game that was already
# running only waits when --launch-delay was given, so the common case injects right away.
if [ "$STARTED" = "1" ] || [ "$LAUNCH_DELAY_SET" = "1" ]; then
    if [ "$LAUNCH_DELAY" -gt 0 ]; then
        say "Waiting ${LAUNCH_DELAY}s for $GAME to load..."
        LEFT="$LAUNCH_DELAY"
        while [ "$LEFT" -gt 0 ]; do
            sleep 1
            LEFT=$((LEFT - 1))
            if ! game_pid >/dev/null 2>&1; then
                fail "$GAME closed while the launcher was waiting. Run again to reopen it."
            fi
        done
        PID=$(game_pid 2>/dev/null) || PID=""
        if [ -z "$PID" ]; then
            fail "$GAME closed while the launcher was waiting. Run again to reopen it."
        fi
        step "load wait done (PID $PID)"
    fi
fi

say "Waiting for the game's IL2CPP runtime (libil2cpp.so) to load..."
IL_WAIT=0
while [ "$IL_WAIT" -lt "$IL_WAIT_MAX" ]; do
    if il2cpp_mapped "$PID"; then
        break
    fi
    # The game restarted or closed while waiting.
    if ! kill -0 "$PID" 2>/dev/null; then
        PID=$(game_pid 2>/dev/null) || PID=""
        if [ -z "$PID" ]; then
            box "$CR" "GAME CLOSED"
            fail "$GAME closed before injection. Run again to reopen it."
        fi
    fi
    sleep 1
    IL_WAIT=$((IL_WAIT + 1))
done
if ! il2cpp_mapped "$PID"; then
    box "$CR" "IL2CPP NOT READY"
    say "libil2cpp.so was not mapped in PID $PID within ${IL_WAIT_MAX}s."
    say "Start $GAME fully into the main menu, then run again with --manual."
    exit 1
fi
step "IL2CPP runtime ready (PID $PID)"

if [ "$FOREGROUND" = "1" ]; then
    say "Foreground mode: press Ctrl-C to detach and unload the menu."
    say "Target: $PKG (PID $PID) | runtime: $RUNTIME"
    exec "$INJ" -p "$PID" -s "$AGENT" -R "$RUNTIME"
fi

say "Injecting Seralyth Menu 5.0.1..."
"$INJ" -p "$PID" -s "$AGENT" -R "$RUNTIME" -e >"$RUNLOG" 2>&1
RC=$?
{
    printf '[%s] inject pid=%s rc=%s\n' "$(date '+%H:%M:%S')" "$PID" "$RC"
    [ -f "$RUNLOG" ] && cat "$RUNLOG"
} >> "$LOG" 2>/dev/null

if [ "$RC" = "0" ]; then
    printf '%s\n' "$PID" > "$STATE" 2>/dev/null
    [ -s "$RUNLOG" ] && sed 's/^/  /' "$RUNLOG"
    box "$CG" "INJECTION OK - MENU IS LIVE"
    say "Seralyth Menu 5.0.1 is loaded. Have fun!"
    say "Tap Secondary (Y) on your left hand in game to open the menu. Tap it again to close."
    say "Log: $LOG"
    exit 0
fi
box "$CR" "INJECTION FAILED - SEE LOG"
tail -n 30 "$RUNLOG" 2>/dev/null | sed 's/^/  /'
say "If the game was still loading: rerun with --launch-delay 40."
say "If no text appeared at all: run su first, then sh /sdcard/Download/SeralythRootMenu/run.sh"
say "For live logs: rerun with --foreground, or restart $GAME and try --runtime v8."
say "Full log: $RUNLOG"
exit 1
