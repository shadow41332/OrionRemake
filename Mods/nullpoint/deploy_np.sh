#!/system/bin/sh
# NullPoint mod deployer - run via: adb shell su -c "sh /data/local/tmp/deploy_np.sh"
set -e
DIR=/data/adb/nullmod
SRC=/data/local/tmp/np_payload

umask 022
mkdir -p "$DIR"

# Stop existing watchers
for p in $(pgrep -f "watch_np.sh" 2>/dev/null); do kill "$p" 2>/dev/null || true; done
for p in $(pgrep -f "frida-inject" 2>/dev/null); do kill "$p" 2>/dev/null || true; done

# Copy files
cp -f "$SRC/np_bypass.js" "$DIR/np_bypass.js"
cp -f "$SRC/watch_np.sh" "$DIR/watch_np.sh"

# Copy frida-inject if not already present
if [ ! -x "$DIR/frida-inject" ]; then
  if [ -f "$SRC/frida-inject" ]; then
    cp -f "$SRC/frida-inject" "$DIR/frida-inject"
  else
    echo "WARNING: frida-inject not found. Copy it manually to $DIR/frida-inject"
  fi
fi

# Copy root_hide.js if available
if [ -f "$SRC/root_hide.js" ]; then
  cp -f "$SRC/root_hide.js" "$DIR/root_hide.js"
elif [ -f "$DIR/root_hide.js" ]; then
  echo "Using existing root_hide.js"
else
  echo "WARNING: root_hide.js not found"
fi

chmod 755 "$DIR/watch_np.sh" "$DIR/frida-inject" 2>/dev/null
chmod 644 "$DIR/np_bypass.js" "$DIR/root_hide.js" 2>/dev/null
restorecon -R "$DIR" 2>/dev/null || true

echo "NullPoint mods deployed to $DIR"
echo "Run: sh $DIR/watch_np.sh auto"
echo "  (this starts watcher + launches the game)"
