#!/usr/bin/env bash
# Rebuilds libs/libstripesarmenu.so (the ARM64 Stripes AR Menu payload) and
# libs/ar_injector from src/.
#
# Needs the Android NDK (aarch64 clang++, API 32). Set ANDROID_NDK_HOME to your
# NDK folder, or edit NDK below. The default path is the NDK that ships with
# Unity 6000.3.
set -e
cd "$(dirname "$0")"

NDK="${ANDROID_NDK_HOME:-/c/Program Files/Unity/Hub/Editor/6000.3.27f1/Editor/Data/PlaybackEngines/AndroidPlayer/NDK}"
BIN="$NDK/toolchains/llvm/prebuilt"
case "$(uname -s)" in
  MINGW*|MSYS*|CYGWIN*) CXX="$BIN/windows-x86_64/bin/aarch64-linux-android32-clang++.cmd" ;;
  Darwin)               CXX="$BIN/darwin-x86_64/bin/aarch64-linux-android32-clang++" ;;
  *)                    CXX="$BIN/linux-x86_64/bin/aarch64-linux-android32-clang++" ;;
esac

OBJ="$(mktemp -d)"
trap 'rm -rf "$OBJ"' EXIT
mkdir -p libs

# The menu is drawn by the StripesIMGUI template engine in src/ui/ (C++17, std::string,
# std::vector, std::thread), so libc++ is linked in statically and AAudio gives the
# template its click sounds.
FLAGS="-O2 -DNDEBUG -std=c++17 -fPIC -fno-exceptions -fno-rtti -fvisibility=hidden"
for f in ui/swrender ui/imgui/imgui ui/imgui/imgui_draw ui/imgui/imgui_widgets ui/imgui/imgui_tables ui/stripes; do
  "$CXX" $FLAGS -I src -I src/ui -I src/ui/imgui -c "src/$f.cpp" -o "$OBJ/$(basename "$f").o"
done
"$CXX" $FLAGS -Wall -Wextra -Wno-unused-parameter -I src -I src/ui -c src/menu.cpp -o "$OBJ/menu.o"
"$CXX" $FLAGS -Wall -Wextra -Wno-unused-parameter -I src -I src/ui -c src/armenu.cpp -o "$OBJ/armenu.o"

"$CXX" -shared -fPIC -Wl,--gc-sections -Wl,-z,max-page-size=16384 -Wl,-soname,libstripesarmenu.so \
  -static-libstdc++ -Wl,--exclude-libs,ALL \
  "$OBJ/menu.o" "$OBJ/armenu.o" "$OBJ/swrender.o" "$OBJ/stripes.o" "$OBJ/imgui.o" "$OBJ/imgui_draw.o" \
  "$OBJ/imgui_widgets.o" "$OBJ/imgui_tables.o" \
  -o libs/libstripesarmenu.so -llog -ldl -lm -laaudio

echo "built libs/libstripesarmenu.so"

# Root injector (static ARM64 binary for the Quest).
case "$(uname -s)" in
  MINGW*|MSYS*|CYGWIN*) CC="$BIN/windows-x86_64/bin/aarch64-linux-android32-clang.cmd" ;;
  Darwin)               CC="$BIN/darwin-x86_64/bin/aarch64-linux-android32-clang" ;;
  *)                    CC="$BIN/linux-x86_64/bin/aarch64-linux-android32-clang" ;;
esac
"$CC" -O2 -static -o libs/ar_injector src/injector.c
echo "built libs/ar_injector"
