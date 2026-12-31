#!/system/bin/sh
# BuniModRootMenu - root launcher (run inside Magisk su on the headset)
# Usage: su -c "sh /sdcard/Download/BuniModRootMenu/run.sh"
#        sh /sdcard/Download/BuniModRootMenu/run.sh --manual
#
# Runs fully on the headset with no PC: it plants the payload, starts the
# injector, prints ARMED, and launches Animal Company itself. It then waits up to
# TIMEOUT seconds for the game to start. Progress lines are printed every
# 20 s. Use --manual to skip auto-launch and open Animal Company yourself. If your
# su app hides all output until the command ends, run `su` first and then:
#   sh /sdcard/Download/BuniModRootMenu/run.sh

PKG="woosterGames.animalCompany"
TMP="/data/local/tmp"
INJ="$TMP/buni_injector"
RUNLOG="$TMP/BuniModRootMenu.run.log"
LOG="$TMP/S1lentsMenu.log"
TIMEOUT=240

# Colours only on a real terminal, so logs and pipes stay clean.
if [ -t 1 ] && [ "${TERM:-dumb}" != "dumb" ]; then
    C0=$(printf '\033[0m'); CB=$(printf '\033[1m'); CD=$(printf '\033[2m')
    CBL=$(printf '\033[94m'); CC=$(printf '\033[96m'); CG=$(printf '\033[92m')
    CY=$(printf '\033[93m'); CR=$(printf '\033[91m')
else
    C0=""; CB=""; CD=""; CBL=""; CC=""; CG=""; CY=""; CR=""
fi

print_banner() {
    printf '\n%s%s' "$CBL$CB"
    cat <<'BANNER'
   ####  #   # #   # # #   # #   # ####  ####
   #   # #   # ##  # # ##  # # # # #  #  #  #
   ####  #   # # # # # # # # # # # #  #  #  #
   #   # #   # #  ## # #  ## # # # #  #  #  #
   ####   ###  #   # # #   #  #   # ####  ####
BANNER
    printf '%s\n' "$C0"
    printf '  %sBUNIMOD%s   %s//  root launcher  //  v1.1%s\n\n' "$CB$CC" "$C0" "$CD" "$C0"
}
say() { printf '%s[BuniMod]%s %s\n' "$CBL" "$C0" "$*"; }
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

# Ask Android for Animal Company's launcher activity, then start it. All of this runs
# on the headset, so no PC or adb is needed.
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

# Keep running if the terminal app closes when Animal Company takes the foreground.
trap '' HUP

print_banner

AUTO_LAUNCH=1
for arg in "$@"; do
    case "$arg" in
        --manual|--no-launch) AUTO_LAUNCH=0 ;;
        --help|-h)
            printf 'usage: sh run.sh [--manual]\n'
            printf '  --manual   do not launch Animal Company automatically\n'
            exit 0
            ;;
        *) fail "unknown option: $arg (try --help)" ;;
    esac
done

if [ "$(id -u)" != "0" ]; then
    fail 'root required. Run: su -c "sh /sdcard/Download/BuniModRootMenu/run.sh"'
fi
step "root shell ready"

SCRIPT_DIR=$(CDPATH= cd "$(dirname "$0")" 2>/dev/null && pwd)
[ -n "$SCRIPT_DIR" ] || SCRIPT_DIR="/sdcard/Download/BuniModRootMenu"

# Find libs/ next to run.sh. Also accept an extra nested folder created by
# unzipping on the headset, and the /storage/emulated/0 path.
LIBS_DIR=""
for d in "$SCRIPT_DIR/libs" \
         "$SCRIPT_DIR/BuniModRootMenu/libs" \
         "/sdcard/Download/BuniModRootMenu/libs" \
         "/sdcard/Download/BuniModRootMenu/BuniModRootMenu/libs" \
         "/storage/emulated/0/Download/BuniModRootMenu/libs" \
         "/storage/emulated/0/Download/BuniModRootMenu/BuniModRootMenu/libs"; do
    if [ -f "$d/buni_injector" ] && [ -f "$d/libbunimod.so" ]; then
        LIBS_DIR="$d"
        break
    fi
done
if [ -z "$LIBS_DIR" ]; then
    printf '  %s[!] ERROR:%s cannot find libs/buni_injector and libs/libbunimod.so\n' "$CR$CB" "$C0"
    say "Checked next to run.sh ($SCRIPT_DIR) and /sdcard/Download/BuniModRootMenu/."
    say "Copy run.sh and the libs/ folder together (flat, not doubly nested)."
    exit 1
fi
INJ_SRC="$LIBS_DIR/buni_injector"
PAY_SRC="$LIBS_DIR/libbunimod.so"
step "payload kit found"
note "$LIBS_DIR"

cp "$INJ_SRC" "$INJ" || fail "cannot copy injector to $TMP"
chmod 755 "$INJ" || fail "cannot chmod injector"
step "injector staged in $TMP"

APK_PATH=$(pm path "$PKG" 2>/dev/null | sed -n 's/^package://p' | head -n 1)
if [ -z "$APK_PATH" ] || [ ! -f "$APK_PATH" ]; then
    for p in /data/app/*/"$PKG"-*/base.apk /data/app/"$PKG"-*/base.apk; do
        if [ -f "$p" ]; then APK_PATH="$p"; break; fi
    done
fi
if [ -z "$APK_PATH" ] || [ ! -f "$APK_PATH" ]; then
    fail "$PKG is not installed (or pm path failed)"
fi
APK_DIR=$(dirname "$APK_PATH")
LIBDIR=""
for d in "$APK_DIR/lib/arm64" "$APK_DIR/lib/arm64-v8a"; do
    if [ -f "$d/libil2cpp.so" ]; then LIBDIR="$d"; break; fi
done
[ -n "$LIBDIR" ] || fail "arm64 native lib dir not found under $APK_DIR"
PAYDIR="$LIBDIR/zz"
PAYLOAD="$PAYDIR/libbunimod.so"
REF="$LIBDIR/libbunimod.so"
[ -f "$REF" ] || REF="$LIBDIR/libil2cpp.so"
mkdir -p "$PAYDIR" || fail "cannot create $PAYDIR"
chmod 755 "$PAYDIR" || fail "chmod $PAYDIR failed"
OWNER=$(stat -c '%u:%g' "$REF" 2>/dev/null)
[ -n "$OWNER" ] && chown "$OWNER" "$PAYDIR" 2>/dev/null
if chcon --reference="$REF" "$PAYDIR" >/dev/null 2>&1; then
    :
else
    CTX=$(stat -c '%C' "$REF" 2>/dev/null)
    case "$CTX" in
        u:object_r:*) chcon "$CTX" "$PAYDIR" >/dev/null 2>&1 || CTX="" ;;
        *) CTX="" ;;
    esac
    if [ -z "$CTX" ]; then
        CTX=$(ls -Z "$REF" 2>/dev/null | awk '{for(i=1;i<=NF;i++) if ($i ~ /^u:object_r:/) {print $i; exit}}')
        [ -n "$CTX" ] && chcon "$CTX" "$PAYDIR" >/dev/null 2>&1
    fi
fi

cp "$PAY_SRC" "$PAYLOAD.tmp" || fail "cannot copy payload into $PAYDIR"
chmod 755 "$PAYLOAD.tmp" || fail "chmod payload failed"
[ -n "$OWNER" ] && chown "$OWNER" "$PAYLOAD.tmp" 2>/dev/null
if chcon --reference="$REF" "$PAYLOAD.tmp" >/dev/null 2>&1; then
    :
else
    CTX=$(stat -c '%C' "$REF" 2>/dev/null)
    case "$CTX" in
        u:object_r:*) chcon "$CTX" "$PAYLOAD.tmp" >/dev/null 2>&1 || CTX="" ;;
        *) CTX="" ;;
    esac
    if [ -z "$CTX" ]; then
        CTX=$(ls -Z "$REF" 2>/dev/null | awk '{for(i=1;i<=NF;i++) if ($i ~ /^u:object_r:/) {print $i; exit}}')
        [ -n "$CTX" ] && chcon "$CTX" "$PAYLOAD.tmp" >/dev/null 2>&1
    fi
fi
mv -f "$PAYLOAD.tmp" "$PAYLOAD" || fail "cannot place $PAYLOAD"
step "payload planted in app lib dir (hidden zz/ subfolder)"

am force-stop "$PKG" >/dev/null 2>&1
sleep 1
step "Animal Company stopped"
printf '\n'

rm -f "$RUNLOG" 2>/dev/null
HAVE_LOGCAT=0
command -v logcat >/dev/null 2>&1 && HAVE_LOGCAT=1
BEFORE_LINES=0
if [ "$HAVE_LOGCAT" = "1" ]; then
    BEFORE_LINES=$(logcat -d -s S1lentsMenu 2>/dev/null | wc -l | tr -d ' ')
    [ -n "$BEFORE_LINES" ] || BEFORE_LINES=0
fi
"$INJ" --package "$PKG" --payload "$PAYLOAD" --timeout "$TIMEOUT" >"$RUNLOG" 2>&1 &
INJ_PID=$!
(
    i=0
    while [ "$i" -lt $((TIMEOUT + 30)) ]; do
        sleep 1
        i=$((i + 1))
    done
    kill "$INJ_PID" 2>/dev/null
) &
WATCH_PID=$!
trap 'kill "$INJ_PID" "$WATCH_PID" 2>/dev/null; exit 130' INT TERM

if [ "$AUTO_LAUNCH" = "1" ]; then
    ARM_TEXT="Animal Company is starting..."
else
    ARM_TEXT="launch Animal Company now!"
fi
printf '  %s+-----------------------------------------+%s\n' "$CG" "$C0"
printf '  %s|%s  %s>> ARMED <<%s  %-26s%s|%s\n' "$CG" "$C0" "$CG$CB" "$C0" "$ARM_TEXT" "$CG" "$C0"
printf '  %s+-----------------------------------------+%s\n' "$CG" "$C0"
LAUNCHED=0
if [ "$AUTO_LAUNCH" = "1" ]; then
    say "Launching Animal Company now (on-device, no PC needed)..."
    sleep 1
    if launch_game; then
        LAUNCHED=1
        step "Animal Company launch sent"
    else
        say "Auto-launch failed. Open Animal Company from your library now."
    fi
else
    say "Waiting for you to launch Animal Company (up to ${TIMEOUT}s)."
fi
note "This terminal stays open until the game starts."
ELAPSED=0
while kill -0 "$INJ_PID" 2>/dev/null; do
    sleep 2
    ELAPSED=$((ELAPSED + 2))
    if [ "$ELAPSED" -lt "$TIMEOUT" ] && [ $((ELAPSED % 20)) -eq 0 ]; then
        if [ "$LAUNCHED" = "1" ]; then
            say "still armed... waiting for Animal Company (${ELAPSED}s / ${TIMEOUT}s)"
        else
            say "still armed... launch Animal Company now (${ELAPSED}s / ${TIMEOUT}s)"
        fi
    fi
done
wait "$INJ_PID"
RC=$?
kill "$WATCH_PID" 2>/dev/null
trap - INT TERM
if [ "$RC" = "0" ]; then
    sleep 1
    tail -n 20 "$LOG" 2>/dev/null | sed 's/^/  /'
    box "$CG" "INJECTION OK - BUNIMOD LOADED"
    say "BuniMod is loaded into Animal Company."
    say "Injector log: $LOG"
    exit 0
fi
box "$CR" "INJECTION FAILED - SEE LOG"
tail -n 30 "$RUNLOG" 2>/dev/null | sed 's/^/  /'
say "If no text appeared at all: run su first, then sh /sdcard/Download/BuniModRootMenu/run.sh"
say "If the game did not open: run again with --manual and launch Animal Company yourself."
say "Full log: $RUNLOG"
exit 1
