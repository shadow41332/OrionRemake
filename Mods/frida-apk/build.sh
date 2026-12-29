#!/bin/bash
set -e

# Build OD Mod Suite APK from source
# Uses Android SDK build-tools directly (no Gradle needed)

SDK="/opt/android-sdk"
BT="$SDK/build-tools/34.0.0"
PLATFORM="$SDK/platforms/android-32/android.jar"
DIR="$(cd "$(dirname "$0")" && pwd)"
BUILD="$DIR/build"
OUT="$DIR/out"

AAPT2="$BT/aapt2"
D8="$BT/d8"
ZIPALIGN="$BT/zipalign"
APKSIGNER="$BT/apksigner"

echo "=== Building OD Mod Suite APK ==="

# Clean
rm -rf "$BUILD" "$OUT"
mkdir -p "$BUILD/res" "$BUILD/compiled" "$BUILD/classes" "$OUT"

# 1. Compile resources
echo "[1/6] Compiling resources..."
$AAPT2 compile --dir "$DIR/res" -o "$BUILD/compiled/"

# 2. Link resources + generate R.java
echo "[2/6] Linking resources..."
$AAPT2 link \
    --proto-format \
    -o "$BUILD/app.apk.tmp" \
    -I "$PLATFORM" \
    --manifest "$DIR/AndroidManifest.xml" \
    --java "$BUILD/gen" \
    --auto-add-overlay \
    "$BUILD/compiled/"*.flat

# Convert from proto to binary format for final APK
$AAPT2 link \
    -o "$BUILD/app-binary.apk.tmp" \
    -I "$PLATFORM" \
    --manifest "$DIR/AndroidManifest.xml" \
    --auto-add-overlay \
    "$BUILD/compiled/"*.flat

# 3. Compile Java
echo "[3/6] Compiling Java..."
# Find R.java
R_JAVA=$(find "$BUILD/gen" -name "R.java" | head -1)
javac \
    -source 11 -target 11 \
    -classpath "$PLATFORM" \
    -d "$BUILD/classes" \
    -sourcepath "$DIR/src:$BUILD/gen" \
    $R_JAVA \
    "$DIR/src/com/nullmeridian/odmod/MainActivity.java" \
    2>&1

# 4. Dex
echo "[4/6] Creating DEX..."
$D8 --release --output "$BUILD" \
    --lib "$PLATFORM" \
    $(find "$BUILD/classes" -name "*.class")

# 5. Package APK
echo "[5/6] Packaging APK..."
cp "$BUILD/app-binary.apk.tmp" "$BUILD/app-unsigned.apk"

# Add classes.dex
cd "$BUILD"
zip -j "$BUILD/app-unsigned.apk" "$BUILD/classes.dex"

# Add assets
cd "$DIR"
if [ -d "$DIR/assets" ] && [ "$(ls -A $DIR/assets 2>/dev/null)" ]; then
    cd "$DIR"
    zip -r "$BUILD/app-unsigned.apk" assets/
fi

# Align
$ZIPALIGN -f 4 "$BUILD/app-unsigned.apk" "$BUILD/app-aligned.apk"

# 6. Sign
echo "[6/6] Signing APK..."
KEYSTORE="$BUILD/nm-debug.keystore"
if [ ! -f "$KEYSTORE" ]; then
    keytool -genkeypair \
        -keystore "$KEYSTORE" \
        -alias nm \
        -keyalg RSA -keysize 2048 \
        -validity 10000 \
        -storepass nullmeridian \
        -keypass nullmeridian \
        -dname "CN=Null Meridian, O=NM Interactive" \
        2>/dev/null
fi

$APKSIGNER sign \
    --ks "$KEYSTORE" \
    --ks-key-alias nm \
    --ks-pass pass:nullmeridian \
    --key-pass pass:nullmeridian \
    --out "$OUT/ODModSuite.apk" \
    "$BUILD/app-aligned.apk"

# Verify
$APKSIGNER verify "$OUT/ODModSuite.apk" && echo "[OK] APK signature verified"

SIZE=$(stat -c%s "$OUT/ODModSuite.apk" 2>/dev/null || stat -f%z "$OUT/ODModSuite.apk")
echo ""
echo "=== BUILD COMPLETE ==="
echo "  APK: $OUT/ODModSuite.apk"
echo "  Size: $((SIZE / 1024)) KB"
echo ""
echo "  Install: adb install $OUT/ODModSuite.apk"
echo ""
echo "  NOTE: frida-server and frida-inject arm64 binaries"
echo "  are NOT bundled (too large for git). Either:"
echo "    1. Push them manually: adb push frida-server /data/local/tmp/"
echo "    2. Or run setup_quest.sh from the frida/ folder"
echo "  The APK will detect them on the device automatically."
