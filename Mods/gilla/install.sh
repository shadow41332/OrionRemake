#!/system/bin/sh
# Install NM Gilla mods into TruffleLoader's scripts directory.
# Run via: adb shell su -c "sh /data/local/tmp/install.sh"
# Or push to device and run as root.

SCRIPTS=/data/adb/gilla/scripts
SRC=$(dirname "$0")

if [ ! -d /data/adb/gilla ]; then
    echo "TruffleLoader not installed. Install it first."
    exit 1
fi

mkdir -p "$SCRIPTS"

echo "Installing NM Gilla mods..."
cp -f "$SRC/nm_staff_cosmetics.js" "$SCRIPTS/nm_staff_cosmetics.js"
chmod 644 "$SCRIPTS/nm_staff_cosmetics.js"
chown root:root "$SCRIPTS/nm_staff_cosmetics.js" 2>/dev/null || true

echo "Rebuilding bundle..."
sh /data/adb/gilla/watch.sh build

echo "Done. Restart Gilla or run: sh /data/adb/gilla/watch.sh auto"
echo ""
echo "Installed mods:"
echo "  - Staff cosmetics unlock (all staff/dev items)"
echo "  - Staff role spoof"
echo "  - Free shop (all prices = 0)"
echo "  - Infinite currency"
echo "  - Unkillable (damage nullified)"
echo "  - Monster mode hooks"
echo "  - Anti-ban (report/analytics blocked)"
