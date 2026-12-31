#!/system/bin/sh
# Pack entry point: starts the pack's own run.sh in the folder next to this file.
DIR=$(CDPATH= cd -- "$(dirname -- "$0")" 2>/dev/null && pwd)
for d in "$DIR/SeralythRootMenu" "$DIR/seralyth-menu-quest-android" "$DIR"/*/; do
    if [ -f "$d/run.sh" ]; then
        exec sh "$d/run.sh" "$@"
    fi
done
printf '%s\n' "[!] ERROR: no pack folder with run.sh found next to $0"
exit 1
