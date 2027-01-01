#!/bin/bash
set -e
cd "$(dirname "$0")"

TOOLS="/opt/android-sdk/build-tools/34.0.0"
PLATFORM="/opt/android-sdk/platforms/android-34/android.jar"
KEYSTORE="../phobos/nm-debug.keystore"
KS_ALIAS="nm"
KS_PASS="android"

OUT="build"
rm -rf "$OUT"
mkdir -p "$OUT/compiled" "$OUT/gen" "$OUT/classes" "$OUT/dex"

echo "[1/6] Compiling resources..."
"$TOOLS/aapt2" compile --dir res -o "$OUT/compiled/"

echo "[2/6] Linking APK..."
"$TOOLS/aapt2" link \
    -o "$OUT/base.apk" \
    -I "$PLATFORM" \
    --manifest AndroidManifest.xml \
    --java "$OUT/gen" \
    --auto-add-overlay \
    "$OUT/compiled/"*.flat

echo "[3/6] Compiling Java..."
javac -encoding UTF-8 \
    -classpath "$PLATFORM" \
    -d "$OUT/classes" \
    "$OUT/gen/com/nm/ugbypass/R.java" \
    src/MainActivity.java

echo "[4/6] Dexing..."
find "$OUT/classes" -name "*.class" > "$OUT/classlist.txt"
"$TOOLS/d8" \
    --min-api 29 \
    --lib "$PLATFORM" \
    --output "$OUT/dex/" \
    $(cat "$OUT/classlist.txt")

echo "[5/6] Packaging..."
cp "$OUT/base.apk" "$OUT/unsigned.apk"
cd "$OUT"
zip -j unsigned.apk dex/classes.dex
cd ..

if [ -d assets ] && [ "$(ls -A assets 2>/dev/null)" ]; then
    cd "$OUT"
    cp -r ../assets .
    cd ..
    (cd "$OUT" && zip -r unsigned.apk assets/)
fi

echo "[6/6] Aligning & signing..."
"$TOOLS/zipalign" -f 4 "$OUT/unsigned.apk" "$OUT/aligned.apk"

"$TOOLS/apksigner" sign \
    --ks "$KEYSTORE" \
    --ks-key-alias "$KS_ALIAS" \
    --ks-pass "pass:$KS_PASS" \
    --key-pass "pass:$KS_PASS" \
    --out "dist/ug-unbanner-1.0.apk" \
    "$OUT/aligned.apk"

SIZE=$(du -h "dist/ug-unbanner-1.0.apk" | cut -f1)
echo ""
echo "=== BUILD SUCCESS ==="
echo "APK: dist/ug-unbanner-1.0.apk ($SIZE)"
echo "Package: com.nm.ugbypass"
echo "Install: adb install dist/ug-unbanner-1.0.apk"
