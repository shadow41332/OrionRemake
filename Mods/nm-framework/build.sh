#!/bin/bash
# NM Framework build script
# Builds the injector and per-game payloads using Android NDK r27c

set -e

NDK="/opt/android-ndk-r27c"
TOOLCHAIN="$NDK/toolchains/llvm/prebuilt/linux-x86_64"
CC="$TOOLCHAIN/bin/aarch64-linux-android24-clang"
CXX="$TOOLCHAIN/bin/aarch64-linux-android24-clang++"
STRIP="$TOOLCHAIN/bin/llvm-strip"
AR="$TOOLCHAIN/bin/llvm-ar"

ROOT="$(cd "$(dirname "$0")" && pwd)"
SRC="$ROOT/src"
INC="$ROOT/include"
IMGUI_DIR="$SRC/imgui"
BUILD="$ROOT/build"
OUT="$ROOT/out"

CFLAGS="-O2 -fPIC -DANDROID -D_GNU_SOURCE -I$INC -I$IMGUI_DIR"
CXXFLAGS="$CFLAGS -std=c++17 -fno-exceptions -fno-rtti"
LDFLAGS="-llog -lEGL -lGLESv3 -landroid -ldl"

GAME="${1:-ug}"

echo "=== NM Framework Build ==="
echo "Game: $GAME"
echo "NDK: $NDK"
echo ""

mkdir -p "$BUILD" "$OUT/$GAME"

# -------- Build Injector (static binary) --------
echo "[1/4] Building injector..."
$CC -O2 -static -DANDROID -D__ANDROID_API__=24 \
    "$SRC/injector/injector.c" \
    -o "$BUILD/nm_injector" \
    -ldl 2>/dev/null || \
$CC -O2 -DANDROID -D__ANDROID_API__=24 \
    "$SRC/injector/injector.c" \
    -o "$BUILD/nm_injector" \
    -ldl -static-libgcc

$STRIP "$BUILD/nm_injector"
echo "  -> nm_injector ($(stat -c%s "$BUILD/nm_injector") bytes)"

# -------- Compile ImGui --------
echo "[2/4] Compiling ImGui..."
IMGUI_OBJS=""
for f in imgui.cpp imgui_draw.cpp imgui_tables.cpp imgui_widgets.cpp imgui_impl_opengl3.cpp; do
    obj="$BUILD/imgui_$(basename $f .cpp).o"
    if [ ! -f "$obj" ] || [ "$IMGUI_DIR/$f" -newer "$obj" ]; then
        $CXX $CXXFLAGS -c "$IMGUI_DIR/$f" -o "$obj"
    fi
    IMGUI_OBJS="$IMGUI_OBJS $obj"
done
echo "  -> ImGui objects compiled"

# -------- Compile framework --------
echo "[3/4] Compiling framework..."
FW_OBJS=""
for f in "$SRC/payload/il2cpp_api.cpp" "$SRC/payload/gl_hook.cpp" \
         "$SRC/payload/hooks.cpp" "$SRC/payload/payload_main.cpp"; do
    obj="$BUILD/fw_$(basename $f .cpp).o"
    $CXX $CXXFLAGS -c "$f" -o "$obj"
    FW_OBJS="$FW_OBJS $obj"
done
echo "  -> Framework objects compiled"

# -------- Compile game module --------
echo "[4/4] Compiling $GAME module + linking..."
GAME_DIR="$ROOT/packs/$GAME/src"
GAME_OBJS=""
for f in "$GAME_DIR"/*.cpp; do
    [ -f "$f" ] || continue
    obj="$BUILD/game_$(basename $f .cpp).o"
    $CXX $CXXFLAGS -c "$f" -o "$obj"
    GAME_OBJS="$GAME_OBJS $obj"
done

# Link into shared library
$CXX -shared -o "$BUILD/libnm.so" \
    $FW_OBJS $IMGUI_OBJS $GAME_OBJS \
    $LDFLAGS

$STRIP "$BUILD/libnm.so"
SO_SIZE=$(stat -c%s "$BUILD/libnm.so")
echo "  -> libnm.so ($SO_SIZE bytes)"

# -------- Copy to output --------
cp "$BUILD/nm_injector" "$OUT/$GAME/"
cp "$BUILD/libnm.so" "$OUT/$GAME/"

echo ""
echo "=== Build Complete ==="
echo "Output: $OUT/$GAME/"
ls -la "$OUT/$GAME/"
