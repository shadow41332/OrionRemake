#!/usr/bin/env bash
# Rebuilds libs/libscarybaboon.so (the ARM64 Scary Baboon payload) and
# libs/sb_injector (the ARM64 root injector) from src/.
#
# Needs the Android NDK (r26 or newer, aarch64 clang, API 32). Set
# ANDROID_NDK_HOME to your NDK folder, or edit NDK below. The default path is
# the NDK that ships with Unity 6000.3.
set -e
cd "$(dirname "$0")"

NDK="${ANDROID_NDK_HOME:-/c/Program Files/Unity/Hub/Editor/6000.3.27f1/Editor/Data/PlaybackEngines/AndroidPlayer/NDK}"
if [ ! -d "$NDK/toolchains/llvm/prebuilt" ] && [ -d "/c/Users/VirtualStripes/AppData/Local/Android/Sdk/ndk/27.0.12077973" ]; then
  NDK="/c/Users/VirtualStripes/AppData/Local/Android/Sdk/ndk/27.0.12077973"
fi
BIN="$NDK/toolchains/llvm/prebuilt"
case "$(uname -s)" in
  MINGW*|MSYS*|CYGWIN*) CXX="$BIN/windows-x86_64/bin/aarch64-linux-android32-clang++.cmd" ;;
  Darwin)               CXX="$BIN/darwin-x86_64/bin/aarch64-linux-android32-clang++" ;;
  *)                    CXX="$BIN/linux-x86_64/bin/aarch64-linux-android32-clang++" ;;
esac

OBJ="$(mktemp -d)"
trap 'rm -rf "$OBJ"' EXIT
mkdir -p libs

FLAGS="-O2 -DNDEBUG -std=c++17 -fPIC -fno-exceptions -fno-rtti -fvisibility=hidden"
for f in swrender imgui/imgui imgui/imgui_draw imgui/imgui_widgets imgui/imgui_tables; do
  "$CXX" $FLAGS -I src -I src/imgui -c "src/$f.cpp" -o "$OBJ/$(basename "$f").o"
done
"$CXX" $FLAGS -Wall -Wextra -Wno-unused-parameter -I src -I src/imgui -c src/menu.cpp -o "$OBJ/menu.o"

"$CXX" -shared -fPIC -Wl,--gc-sections -Wl,-z,max-page-size=16384 -Wl,-soname,libscarybaboon.so -nostdlib++ \
  "$OBJ/menu.o" "$OBJ/swrender.o" "$OBJ/imgui.o" "$OBJ/imgui_draw.o" "$OBJ/imgui_widgets.o" "$OBJ/imgui_tables.o" \
  -o libs/libscarybaboon.so -llog -ldl -lm

echo "built libs/libscarybaboon.so"

# Root injector (static ARM64 binary for the Quest).
case "$(uname -s)" in
  MINGW*|MSYS*|CYGWIN*) CC="$BIN/windows-x86_64/bin/aarch64-linux-android32-clang.cmd" ;;
  Darwin)               CC="$BIN/darwin-x86_64/bin/aarch64-linux-android32-clang" ;;
  *)                    CC="$BIN/linux-x86_64/bin/aarch64-linux-android32-clang" ;;
esac
"$CC" -O2 -static -o libs/sb_injector src/injector.c
echo "built libs/sb_injector"
