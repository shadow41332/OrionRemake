#!/bin/bash
set -e

NDK=/opt/android-sdk/ndk/25.2.9519653
TC=$NDK/toolchains/llvm/prebuilt/linux-x86_64/bin
CC=$TC/aarch64-linux-android30-clang
CXX=$TC/aarch64-linux-android30-clang++
STRIP=$TC/llvm-strip

DIR="$(cd "$(dirname "$0")" && pwd)"
SRC=$DIR/src
OUT=$DIR/libs

mkdir -p "$OUT"

echo "[1/3] Building nm_injector..."
$CC -O2 -pie \
    -o "$OUT/nm_injector" \
    "$SRC/injector.c" \
    -ldl 2>&1
$STRIP "$OUT/nm_injector"
echo "      $(wc -c < "$OUT/nm_injector") bytes"

echo "[2/3] Building ImGui objects..."
IMGUI_FLAGS="-O2 -fPIC -DIMGUI_IMPL_OPENGL_ES3 -I$SRC -I$SRC/imgui"

$CXX $IMGUI_FLAGS -c "$SRC/imgui/imgui.cpp" -o /tmp/imgui.o
$CXX $IMGUI_FLAGS -c "$SRC/imgui/imgui_draw.cpp" -o /tmp/imgui_draw.o
$CXX $IMGUI_FLAGS -c "$SRC/imgui/imgui_tables.cpp" -o /tmp/imgui_tables.o
$CXX $IMGUI_FLAGS -c "$SRC/imgui/imgui_widgets.cpp" -o /tmp/imgui_widgets.o
$CXX $IMGUI_FLAGS -c "$SRC/imgui/imgui_impl_opengl3.cpp" -o /tmp/imgui_impl_gl3.o
$CXX $IMGUI_FLAGS -c "$SRC/imgui_bridge.cpp" -o /tmp/imgui_bridge.o
echo "      ImGui compiled"

echo "[3/3] Building libnm_ug.so..."
$CC -O2 -fPIC -c "$SRC/il2cpp.c" -o /tmp/il2cpp.o -I$SRC
$CC -O2 -fPIC -c "$SRC/payload.c" -o /tmp/payload.o -I$SRC

$CXX -shared -o "$OUT/libnm_ug.so" \
    /tmp/payload.o \
    /tmp/il2cpp.o \
    /tmp/imgui_bridge.o \
    /tmp/imgui.o \
    /tmp/imgui_draw.o \
    /tmp/imgui_tables.o \
    /tmp/imgui_widgets.o \
    /tmp/imgui_impl_gl3.o \
    -llog -lEGL -lGLESv3 -ldl -lm -lc++_static -lc++abi \
    -Wl,--no-undefined \
    -Wl,-soname,libnm_ug.so

$STRIP "$OUT/libnm_ug.so"
echo "      $(wc -c < "$OUT/libnm_ug.so") bytes"

echo ""
echo "=== BUILD COMPLETE ==="
ls -la "$OUT/"
