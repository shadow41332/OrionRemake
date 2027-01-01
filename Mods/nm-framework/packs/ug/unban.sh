#!/system/bin/sh
# NM UG Unbanner v1.0
# Spoofs device identity at system level BEFORE game launch
# Must run as root (su)

PKG="com.ContinuumXR.UG"
TAG="[NM-UNBAN]"

log() { echo "$TAG $1"; }

# Generate random hex string
randhex() {
    head -c "$1" /dev/urandom | od -An -tx1 | tr -d ' \n' | head -c "$(($1 * 2))"
}

# Generate random UUID
randuuid() {
    local h=$(randhex 16)
    echo "${h:0:8}-${h:8:4}-4${h:13:3}-a${h:17:3}-${h:20:12}"
}

# Generate random MAC
randmac() {
    printf "02:%02x:%02x:%02x:%02x:%02x" $((RANDOM%256)) $((RANDOM%256)) $((RANDOM%256)) $((RANDOM%256)) $((RANDOM%256))
}

log "=== NM UG Unbanner v1.0 ==="
log "Generating new device identity..."

FAKE_SERIAL="QST$(randhex 5 | tr 'a-f' 'A-F')"
FAKE_ANDROID_ID=$(randhex 8)
FAKE_DEVICE_ID=$(randuuid)
FAKE_FINGERPRINT="meta/hollywood/hollywood:12/SQ3A.$(randhex 3 | tr 'a-f' 'A-F').$(randhex 2 | tr 'a-f' 'A-F')/$(randhex 4):user/release-keys"
FAKE_MAC=$(randmac)
FAKE_HOSTNAME="quest3-$(randhex 3)"

log "Serial:      $FAKE_SERIAL"
log "Android ID:  $FAKE_ANDROID_ID"
log "Device UUID: $FAKE_DEVICE_ID"
log "MAC:         $FAKE_MAC"

# Step 1: Force stop and clear game data
log "Step 1: Clearing UG data..."
am force-stop "$PKG" 2>/dev/null
pm clear "$PKG" 2>/dev/null
log "  Game data cleared"

# Step 2: Delete any cached ban/device files
log "Step 2: Removing ban cache files..."
rm -rf "/data/data/$PKG/shared_prefs/"*banned* 2>/dev/null
rm -rf "/data/data/$PKG/shared_prefs/"*device* 2>/dev/null
rm -rf "/data/data/$PKG/shared_prefs/"*hwid* 2>/dev/null
rm -rf "/data/data/$PKG/shared_prefs/"*identity* 2>/dev/null
rm -rf "/data/data/$PKG/cache/" 2>/dev/null
rm -rf "/data/data/$PKG/files/Unity/"*Analytics* 2>/dev/null
rm -rf "/data/data/$PKG/files/Unity/"*CrashReport* 2>/dev/null
rm -rf "/sdcard/Android/data/$PKG/cache/" 2>/dev/null
log "  Cache cleared"

# Step 3: Spoof system properties with resetprop (Magisk)
log "Step 3: Spoofing device properties..."
if command -v resetprop >/dev/null 2>&1; then
    resetprop ro.serialno "$FAKE_SERIAL"
    resetprop ro.boot.serialno "$FAKE_SERIAL"
    resetprop persist.sys.serialno "$FAKE_SERIAL"
    resetprop ro.boot.hardware.serial "$FAKE_SERIAL"
    resetprop ro.build.serial "$FAKE_SERIAL"
    resetprop gsm.serial "$FAKE_SERIAL"
    resetprop ro.build.fingerprint "$FAKE_FINGERPRINT"
    resetprop ro.bootimage.build.fingerprint "$FAKE_FINGERPRINT"
    resetprop net.hostname "$FAKE_HOSTNAME"
    resetprop persist.net.hostname "$FAKE_HOSTNAME"
    # Oculus-specific properties
    resetprop ro.oculus.deviceid "$FAKE_DEVICE_ID"
    resetprop ro.oculus.hwid "$FAKE_DEVICE_ID"
    resetprop ro.oculus.serial "$FAKE_SERIAL"
    resetprop persist.oculus.deviceid "$FAKE_DEVICE_ID"
    log "  Properties spoofed via resetprop"
else
    log "  WARNING: resetprop not found (need Magisk/KernelSU)"
    # Fallback: try setprop for writable props
    setprop net.hostname "$FAKE_HOSTNAME" 2>/dev/null
    setprop persist.net.hostname "$FAKE_HOSTNAME" 2>/dev/null
    log "  Limited spoof via setprop"
fi

# Step 4: Spoof Settings.Secure android_id
log "Step 4: Spoofing android_id..."
settings put secure android_id "$FAKE_ANDROID_ID" 2>/dev/null
log "  android_id -> $FAKE_ANDROID_ID"

# Step 5: Save the IDs so the native payload can read them
log "Step 5: Saving identity file..."
mkdir -p /data/local/tmp/NMUnderground
cat > /data/local/tmp/NMUnderground/identity.txt << EOF2
serial=$FAKE_SERIAL
android_id=$FAKE_ANDROID_ID
device_id=$FAKE_DEVICE_ID
fingerprint=$FAKE_FINGERPRINT
mac=$FAKE_MAC
hostname=$FAKE_HOSTNAME
timestamp=$(date +%s)
EOF2
chmod 644 /data/local/tmp/NMUnderground/identity.txt
log "  Saved to /data/local/tmp/NMUnderground/identity.txt"

# Step 6: Hide root indicators
log "Step 6: Hiding root..."
if command -v magisk >/dev/null 2>&1; then
    magisk --denylist add "$PKG" 2>/dev/null
    log "  Added to Magisk DenyList"
fi
# Disable SELinux temporarily
setenforce 0 2>/dev/null

# Step 7: Launch the game
log "Step 7: Launching UG with new identity..."
sleep 1
monkey -p "$PKG" -c android.intent.category.LAUNCHER 1 2>/dev/null

log "=== Unbanner complete ==="
log "Device now appears as: $FAKE_SERIAL"
log "If still banned: the ban may be account-based (tied to Oculus/Meta account)"
log "In that case, you need a different Meta account"
