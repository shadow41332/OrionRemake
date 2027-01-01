#!/system/bin/sh
# NM | Gilla Frida Launcher v3.0
# Runs ON DEVICE as root. Injects Frida scripts into Gilla.
# Handles: root hide, anti-cheat kill, appsafety bypass, menu injection.

DIR="$(cd "$(dirname "$0")" && pwd)"
PKG=com.playgilla.gilla
ACT=com.gilla.guard.GillaGameActivity
INJECT="$DIR/frida-inject"
LOG="$DIR/watch.log"
BUNDLE="$DIR/run.js"

log() { echo "$(date '+%H:%M:%S') $1" >> "$LOG"; echo "[NM] $1"; }

# Build the combined script bundle
build_bundle() {
  : > "$BUNDLE"
  # 1. Root hide (Java layer)
  if [ -f "$DIR/root_hide.js" ]; then
    cat "$DIR/root_hide.js" >> "$BUNDLE"
    echo "" >> "$BUNDLE"
  fi
  # 2. Anti-cheat kill (IL2CPP layer)
  if [ -f "$DIR/anti_cheat_kill.js" ]; then
    echo ";(function(){" >> "$BUNDLE"
    cat "$DIR/anti_cheat_kill.js" >> "$BUNDLE"
    echo "})();" >> "$BUNDLE"
  fi
  # 3. Any extra scripts in scripts/ dir
  if [ -d "$DIR/scripts" ]; then
    for f in "$DIR/scripts"/*.js; do
      [ -f "$f" ] || continue
      echo ";(function(){" >> "$BUNDLE"
      cat "$f" >> "$BUNDLE"
      echo "})();" >> "$BUNDLE"
    done
  fi
  chmod 644 "$BUNDLE"
  log "Bundle built: $(wc -c < "$BUNDLE") bytes"
}

kill_injectors() {
  for p in $(pgrep -f "$INJECT" 2>/dev/null); do
    [ "$p" = "$$" ] && continue
    kill "$p" 2>/dev/null
  done
}

stop_game() {
  kill_injectors
  am force-stop "$PKG" >/dev/null 2>&1
  local i=0
  while [ -n "$(pidof "$PKG" 2>/dev/null)" ] && [ "$i" -lt 40 ]; do
    sleep 0.1
    i=$((i + 1))
  done
  [ -n "$(pidof "$PKG" 2>/dev/null)" ] && kill -9 $(pidof "$PKG") 2>/dev/null
  sleep 0.3
}

# Apply SELinux policy for Frida (needed on enforcing devices)
apply_sepolicy() {
  local RULE="$DIR/frida-selinux.rule"
  [ ! -f "$RULE" ] && return
  for k in /data/adb/ksud /data/adb/ksu/bin/ksud /data/adb/ap/bin/ksud /data/adb/sukisu/bin/ksud /data/adb/magisk/ksud; do
    if [ -x "$k" ]; then
      "$k" sepolicy apply "$RULE" >> "$DIR/selinux.log" 2>&1 && { log "sepolicy applied via $k"; return; }
    fi
  done
  command -v magiskpolicy >/dev/null 2>&1 && {
    magiskpolicy --live --apply "$RULE" >> "$DIR/selinux.log" 2>&1
    log "sepolicy applied via magiskpolicy"
  }
}

# Spawn mode: start game fresh and inject
inject_spawn() {
  local rt="${1:-v8}"
  kill_injectors
  sleep 0.2
  setsid "$INJECT" -f "$PKG" -s "$BUNDLE" -R "$rt" </dev/null >> "$LOG" 2>&1 &
  local ip=$!
  log "spawn inject runtime=$rt pid=$ip"

  # Wait for game to appear
  local gp="" i=0
  while [ "$i" -lt 120 ]; do
    if ! kill -0 "$ip" 2>/dev/null; then
      log "spawn injector exited early"
      return 1
    fi
    gp=$(pidof "$PKG" 2>/dev/null | tr ' ' '\n' | head -n 1)
    if [ -n "$gp" ]; then
      log "game spawned pid=$gp"
      break
    fi
    sleep 0.5
    i=$((i + 1))
  done

  if [ -z "$gp" ]; then
    log "spawn timeout, game never started"
    kill "$ip" 2>/dev/null
    return 1
  fi

  # Wait for injection to complete (check for status message in log)
  i=0
  while [ "$i" -lt 60 ]; do
    if grep -q '\[nm-anti\].*COMPLETE' "$LOG" 2>/dev/null; then
      log "injection confirmed!"
      return 0
    fi
    if ! kill -0 "$ip" 2>/dev/null; then
      # Injector exited, check if it was successful
      if grep -q '\[nm-anti\]' "$LOG" 2>/dev/null; then
        log "injector exited, but hooks were placed"
        return 0
      fi
      log "injector exited without hooking"
      return 1
    fi
    sleep 0.5
    i=$((i + 1))
  done
  log "injection timeout"
  return 1
}

# Attach mode: inject into running game
inject_attach() {
  local gp=$(pidof "$PKG" 2>/dev/null | tr ' ' '\n' | head -n 1)
  if [ -z "$gp" ]; then
    log "game not running for attach"
    return 1
  fi

  # Wait for libil2cpp.so to be loaded
  local i=0
  while [ "$i" -lt 80 ]; do
    if grep -q 'libil2cpp.so' "/proc/$gp/maps" 2>/dev/null; then
      log "libil2cpp.so loaded in pid=$gp"
      break
    fi
    kill -0 "$gp" 2>/dev/null || { log "game died waiting for il2cpp"; return 1; }
    sleep 0.25
    i=$((i + 1))
  done

  local rt="${1:-v8}"
  kill_injectors
  sleep 0.2
  setsid "$INJECT" -p "$gp" -s "$BUNDLE" -R "$rt" </dev/null >> "$LOG" 2>&1 &
  local ip=$!
  log "attach inject runtime=$rt game=$gp injector=$ip"

  i=0
  while [ "$i" -lt 40 ]; do
    if grep -q '\[nm-anti\]' "$LOG" 2>/dev/null; then
      log "attach hooks confirmed"
      return 0
    fi
    if ! kill -0 "$ip" 2>/dev/null; then
      grep -q '\[nm-anti\]' "$LOG" 2>/dev/null && { log "attach OK (injector exited)"; return 0; }
      log "attach failed runtime=$rt"
      return 1
    fi
    sleep 0.5
    i=$((i + 1))
  done
  log "attach timeout"
  return 1
}

# ================================================================
# Main
# ================================================================
case "$1" in
  start|"")
    : > "$LOG"
    log "=== NM | Gilla Launcher v3.0 ==="
    log "$(date)"

    # Permissions
    chmod 755 "$INJECT" 2>/dev/null

    # SELinux
    apply_sepolicy

    # Build script bundle
    build_bundle

    # Stop any existing game
    stop_game
    sleep 0.5

    # Try spawn mode first (preferred, most reliable)
    log "Attempting spawn injection..."
    if inject_spawn v8; then
      log "=== SPAWN INJECTION SUCCESS ==="
      exit 0
    fi

    # Spawn failed, try QJS runtime
    log "v8 spawn failed, trying QJS..."
    stop_game
    sleep 0.5
    if inject_spawn qjs; then
      log "=== SPAWN (QJS) INJECTION SUCCESS ==="
      exit 0
    fi

    # Both spawn modes failed, try attach
    log "Spawn modes failed, trying attach..."
    stop_game
    sleep 0.5
    am start -n "$PKG/$ACT" >/dev/null 2>&1
    sleep 3
    if inject_attach v8; then
      log "=== ATTACH INJECTION SUCCESS ==="
      exit 0
    fi

    log "=== ALL INJECTION METHODS FAILED ==="
    log "Diagnostics:"
    log "frida-inject exists: $([ -f "$INJECT" ] && echo yes || echo NO)"
    log "frida-inject exec: $([ -x "$INJECT" ] && echo yes || echo NO)"
    log "bundle exists: $([ -f "$BUNDLE" ] && echo yes || echo NO)"
    log "bundle size: $(wc -c < "$BUNDLE" 2>/dev/null || echo 0)"
    log "SELinux: $(getenforce 2>/dev/null || echo unknown)"
    log "game installed: $(pm list packages "$PKG" 2>/dev/null | grep -q "$PKG" && echo yes || echo NO)"
    exit 1
    ;;

  stop)
    kill_injectors
    stop_game
    log "Stopped"
    ;;

  *)
    echo "Usage: $0 [start|stop]"
    ;;
esac
