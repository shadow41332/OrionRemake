#!/system/bin/sh
# Zako Launcher bypass watcher for Gilla 515899 (runs as root, started by deploy.sh / boot.sh).
# Keeps the Oculus appsafety process patched and injects the modded menu into
# Gilla when the game starts. Adapted from "frida bypass v2" (6.25-511325).
DIR=/data/adb/crimson
PKG=com.playgilla.gilla
ACT=com.gilla.guard.GillaGameActivity
APPSAFETY=com.oculus.appsafety
APPSAFETY_JS=$DIR/appsafety.js
INJECT=$DIR/frida-inject
BUNDLE=$DIR/run.js
BASE=$DIR/crimson_menu.js
LOG=$DIR/watch.log
PIDFILE=$DIR/watch.pid
SCRIPTS=$DIR/scripts
SPAWN_REQ=$DIR/spawn.req
SETTLE=${GILLA_SETTLE:-0}
MAPS_WAIT=${GILLA_MAPS_WAIT:-240}
SPAWN_WAIT=${GILLA_SPAWN_WAIT:-120}
STATUS_WAIT=${GILLA_STATUS_WAIT:-180}
EXPECTED_BUILD=0
ATTACHED_PID=""

installed_build() {
  dumpsys package "$PKG" 2>/dev/null | sed -n 's/.*versionCode=\([0-9][0-9]*\).*/\1/p' | head -n 1
}

installed_version() {
  dumpsys package "$PKG" 2>/dev/null | sed -n 's/.*versionName=\([^ ]*\).*/\1/p' | head -n 1
}

supported_build() {
  return 0  # accept any build
  [ "$1" = "523042" ] && return 0
  [ "$(installed_version)" = "5.2.3.0.4.2" ]
}

build_bundle() {
  [ -f "$BASE" ] || return 1
  cat "$BASE" > "$BUNDLE"
  n=0
  if [ -d "$SCRIPTS" ]; then
    for f in "$SCRIPTS"/*.js; do
      [ -f "$f" ] || continue
      if grep -aq 'frida bypass by coolbacon' "$f" 2>/dev/null; then
        continue
      fi
      printf '\n;(function(){\n' >> "$BUNDLE"
      cat "$f" >> "$BUNDLE"
      printf '\n})();\n' >> "$BUNDLE"
      n=$((n + 1))
    done
  fi
  # Crimson Bypass in-game spoofer: identity vars from crimson_identity.js feed
  # crimson_spoofer.js in the same wrapper scope.
  if [ -f "$DIR/crimson_identity.js" ] && [ -f "$DIR/crimson_spoofer.js" ]; then
    printf '\n;(function(){\n' >> "$BUNDLE"
    cat "$DIR/crimson_identity.js" >> "$BUNDLE"
    cat "$DIR/crimson_spoofer.js" >> "$BUNDLE"
    printf '\n})();\n' >> "$BUNDLE"
    n=$((n + 1))
  fi
  # Crimson second stealth layer (adds to Zako's anti-root / anti-Frida hooks).
  if [ -f "$DIR/crimson_stealth.js" ]; then
    printf '\n' >> "$BUNDLE"
    cat "$DIR/crimson_stealth.js" >> "$BUNDLE"
    n=$((n + 1))
  fi
  chmod 644 "$BUNDLE"
  echo "bundle scripts=$n"
}

kill_injectors() {
  for p in $(pgrep -f "$INJECT" 2>/dev/null); do
    [ "$p" = "$$" ] && continue
    kill "$p" 2>/dev/null
  done
}

log_size() {
  if [ -f "$LOG" ]; then
    wc -c < "$LOG" 2>/dev/null | tr -d ' '
  else
    echo 0
  fi
}

fresh_log() {
  tail -c +$(( $1 + 1 )) "$LOG" 2>/dev/null
}

has_status() {
  # The rebranded menu prints "[crimson-ondevice] ready="; accept the old tag too.
  fresh_log "$1" | grep -qE '\[(zako|gilla)-ondevice\] ready=true'
}

wait_status() {
  i=0
  while [ "$i" -lt "$2" ]; do
    if has_status "$1"; then
      return 0
    fi
    if [ -n "$3" ] && ! kill -0 "$3" 2>/dev/null; then
      has_status "$1" && return 0
      return 1
    fi
    sleep 0.5
    i=$((i + 1))
  done
  return 1
}

wait_maps() {
  i=0
  while [ "$i" -lt "$MAPS_WAIT" ]; do
    if grep -q 'libil2cpp.so' "/proc/$1/maps" 2>/dev/null; then
      return 0
    fi
    kill -0 "$1" 2>/dev/null || return 1
    sleep 0.25
    i=$((i + 1))
  done
  return 1
}

inject_spawn() {
  kill_injectors
  sleep 0.2
  off=$(log_size)
  setsid "$INJECT" -f "$PKG" -s "$BUNDLE" -R v8 </dev/null >> "$LOG" 2>&1 &
  ip=$!
  echo "$(date '+%H:%M:%S') spawn inject pid=$ip" >> "$LOG"
  gp=""
  i=0
  while [ "$i" -lt "$SPAWN_WAIT" ]; do
    if ! kill -0 "$ip" 2>/dev/null; then
      echo "$(date '+%H:%M:%S') spawn injector exited before game started" >> "$LOG"
      return 1
    fi
    gp=$(pidof "$PKG" 2>/dev/null | tr ' ' '\n' | head -n 1)
    [ -n "$gp" ] && break
    sleep 0.25
    i=$((i + 1))
  done
  if [ -z "$gp" ]; then
    echo "$(date '+%H:%M:%S') spawn timeout, game pid never appeared" >> "$LOG"
    kill "$ip" 2>/dev/null
    return 1
  fi
  echo "$(date '+%H:%M:%S') spawn attached pid=$gp injector=$ip" >> "$LOG"
  if wait_status "$off" "$STATUS_WAIT" "$ip"; then
    ATTACHED_PID="$gp"
    return 0
  fi
  echo "$(date '+%H:%M:%S') spawn failed, no fresh status line" >> "$LOG"
  kill "$ip" 2>/dev/null
  return 1
}

inject_attach() {
  gp="$1"
  if [ -z "$gp" ] || ! kill -0 "$gp" 2>/dev/null; then
    gp=$(pidof "$PKG" 2>/dev/null | tr ' ' '\n' | head -n 1)
  fi
  if [ -z "$gp" ]; then
    launch_game
    i=0
    while [ "$i" -lt 40 ]; do
      gp=$(pidof "$PKG" 2>/dev/null | tr ' ' '\n' | head -n 1)
      [ -n "$gp" ] && break
      sleep 0.25
      i=$((i + 1))
    done
  fi
  if [ -z "$gp" ]; then
    echo "$(date '+%H:%M:%S') game did not start" >> "$LOG"
    return 1
  fi
  # Attach as early as possible so the anti-root hooks are live before Gilla
  # runs its startup integrity checks. Just wait until the process has libc.
  i=0
  while [ "$i" -lt 24 ]; do
    if grep -q 'libc\.so' "/proc/$gp/maps" 2>/dev/null; then break; fi
    kill -0 "$gp" 2>/dev/null || return 1
    sleep 0.25
    i=$((i + 1))
  done
  if [ "${SETTLE:-0}" != "0" ]; then sleep "$SETTLE"; fi
  gp=$(pidof "$PKG" 2>/dev/null | tr ' ' '\n' | head -n 1)
  if [ -z "$gp" ]; then
    echo "$(date '+%H:%M:%S') game gone before attach" >> "$LOG"
    return 1
  fi
  off=$(log_size)
  setsid "$INJECT" -p "$gp" -s "$BUNDLE" -R v8 </dev/null >> "$LOG" 2>&1 &
  ip=$!
  echo "$(date '+%H:%M:%S') attach pid=$gp" >> "$LOG"
  if wait_status "$off" 120 "$ip"; then
    ATTACHED_PID="$gp"
    return 0
  fi
  echo "$(date '+%H:%M:%S') no status line after attach, retrying" >> "$LOG"
  kill_injectors
  sleep 2
  gp=$(pidof "$PKG" 2>/dev/null | tr ' ' '\n' | head -n 1)
  [ -z "$gp" ] && return 1
  off=$(log_size)
  setsid "$INJECT" -p "$gp" -s "$BUNDLE" -R v8 </dev/null >> "$LOG" 2>&1 &
  ip=$!
  echo "$(date '+%H:%M:%S') reattach pid=$gp" >> "$LOG"
  if wait_status "$off" 120 "$ip"; then
    ATTACHED_PID="$gp"
    return 0
  fi
  echo "$(date '+%H:%M:%S') reattach failed" >> "$LOG"
  return 1
}

inject_game() {
  mode="$2"
  ATTACHED_PID=""
  kill_injectors
  rm -f "$DIR/license.json" "/data/user/0/$PKG/files/crimson-ui/license.json" 2>/dev/null
  if [ "$mode" = "spawn" ]; then
    if inject_spawn; then
      return 0
    fi
    echo "$(date '+%H:%M:%S') spawn path failed, falling back to launch and attach" >> "$LOG"
    kill_injectors
    am force-stop "$PKG" >/dev/null 2>&1
    i=0
    while [ -n "$(pidof "$PKG" 2>/dev/null)" ] && [ "$i" -lt 40 ]; do
      sleep 0.1
      i=$((i + 1))
    done
    [ -n "$(pidof "$PKG" 2>/dev/null)" ] && kill -9 $(pidof "$PKG") 2>/dev/null
    inject_attach ""
    return $?
  fi
  if [ "$mode" = "spawn-old" ]; then
    if inject_spawn; then
      return 0
    fi
    echo "$(date '+%H:%M:%S') spawn path failed, falling back to launch and attach" >> "$LOG"
    kill_injectors
    am force-stop "$PKG" >/dev/null 2>&1
    i=0
    while [ -n "$(pidof "$PKG" 2>/dev/null)" ] && [ "$i" -lt 40 ]; do
      sleep 0.1
      i=$((i + 1))
    done
    [ -n "$(pidof "$PKG" 2>/dev/null)" ] && kill -9 $(pidof "$PKG") 2>/dev/null
    inject_attach ""
    return $?
  fi
  inject_attach "$1"
}

wait_pid() {
  i=0
  while [ "$i" -lt 48 ]; do
    pidof "$PKG" >/dev/null 2>&1 && return 0
    sleep 0.25
    i=$((i + 1))
  done
  return 1
}

launch_game() {
  comp=$(cmd package resolve-activity --brief -c android.intent.category.LAUNCHER "$PKG" 2>/dev/null | tail -n 1)
  case "$comp" in
    */*)
      am start -n "$comp" >/dev/null 2>&1
      wait_pid && return 0
      ;;
  esac
  am start -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -n "$PKG/$ACT" >/dev/null 2>&1
  wait_pid && return 0
  monkey -p "$PKG" -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1
  wait_pid
}

start_loop() {
  echo $$ > "$PIDFILE"
  boot_id=$(cat /proc/sys/kernel/random/boot_id 2>/dev/null)
  aps_done=$(cat "$DIR/aps_hidden" 2>/dev/null)
  attached=""
  retry_at=0
  while true; do
    aps=$(pidof "$APPSAFETY" 2>/dev/null | tr ' ' '\n' | head -n 1)
    if [ -n "$aps" ]; then
      aps_key="$boot_id:$aps"
      # Hide root artefacts inside Appsafety's own mount namespace so Meta's
      # platform attestation does not report su/magisk. No Frida in Appsafety.
      # Use the bundled busybox shell so a remount can never break the launcher.
      if [ "$aps_key" != "$aps_done" ]; then
        echo "$(date '+%H:%M:%S') appsafety hide pid=$aps" >> "$LOG"
        "$DIR/busybox" nsenter -t "$aps" -m "$DIR/busybox" sh "$DIR/aps_hide_inner.sh" >> "$LOG" 2>&1
        rc=$?
        echo "$(date '+%H:%M:%S') appsafety hide pid=$aps rc=$rc" >> "$LOG"
        if [ "$rc" = "0" ]; then
          aps_done="$aps_key"
          echo "$aps_key" > "$DIR/aps_hidden"
        fi
      fi
    fi
    gp=$(pidof "$PKG" 2>/dev/null | tr ' ' '\n' | head -n 1)
    if [ -f "$SPAWN_REQ" ]; then
      rm -f "$SPAWN_REQ"
      echo "$(date '+%H:%M:%S') intercept spawn" >> "$LOG"
      ib=$(installed_build)
      if ! supported_build "$ib"; then
        attached=""
      else
        build_bundle >/dev/null 2>&1
        if inject_game "" spawn; then
          attached="$ATTACHED_PID"
        else
          attached=""
        fi
      fi
    elif [ -z "$gp" ]; then
      attached=""
    elif [ "$gp" != "$attached" ]; then
      if [ "$attached" != "bad:$gp" ]; then
        now=$(date +%s)
        if [ "$now" -lt "$retry_at" ]; then
          sleep 0.25
          continue
        fi
        ib=$(installed_build)
        if ! supported_build "$ib"; then
          attached="bad:$gp"
        else
          echo "$(date '+%H:%M:%S') intercept pid=$gp" >> "$LOG"
          build_bundle >/dev/null 2>&1
          if inject_game "$gp" attach; then
            attached="$ATTACHED_PID"
          else
            attached=""
            retry_at=$((now + 5))
          fi
        fi
      fi
    fi
    sleep 0.25
  done
}

cleanup_legacy() {
  # Drop old Kai's Loader (both signers) and old Zako launcher packages.
  # New package is com.zako.launcher, so these can never be ourselves.
  for legacy_pkg in com.gilla.launcher com.audiohelper.app; do
    pm uninstall "$legacy_pkg" >/dev/null 2>&1 || \
      pm uninstall --user 0 "$legacy_pkg" >/dev/null 2>&1 || true
  done
}

case "$1" in
  start)
    cleanup_legacy
    pids=$(pgrep -f "$DIR/crimson_watch.sh loop" 2>/dev/null)
    if [ -n "$pids" ]; then
      echo "watcher already running pid=$(printf '%s' "$pids" | cut -d' ' -f1)"
      exit 0
    fi
    [ -f "$LOG" ] && [ "$(wc -c < "$LOG" 2>/dev/null)" -gt 400000 ] && : > "$LOG"
    mkdir -p "$SCRIPTS"
    build_bundle >/dev/null 2>&1
    setsid sh "$DIR/crimson_watch.sh" loop </dev/null >> "$LOG" 2>&1 &
    echo "$!" > "$PIDFILE"
    sleep 0.2
    echo "watcher started pid=$!"
    ;;
  auto)
    sh "$DIR/crimson_watch.sh" start
    kill_injectors
    am force-stop "$PKG" >/dev/null 2>&1
    i=0
    while [ -n "$(pidof "$PKG" 2>/dev/null)" ] && [ "$i" -lt 40 ]; do
      sleep 0.1
      i=$((i + 1))
    done
    [ -n "$(pidof "$PKG" 2>/dev/null)" ] && kill -9 $(pidof "$PKG") 2>/dev/null
    rm -f "$DIR/license.json" "$SPAWN_REQ" 2>/dev/null
    : > "$LOG"
    echo "$(date '+%H:%M:%S') launching game" >> "$LOG"
    launch_game
    if ! pidof "$PKG" >/dev/null 2>&1; then
      echo "$(date '+%H:%M:%S') launch failed, game did not start" >> "$LOG"
      echo "launch failed"
      exit 1
    fi
    echo "launching gilla"
    ;;
  restart)
    sh "$DIR/crimson_watch.sh" stop >/dev/null 2>&1
    sh "$DIR/crimson_watch.sh" auto
    ;;
  launch)
    sh "$DIR/crimson_watch.sh" auto
    ;;
  inject)
    ib=$(installed_build)
    if ! supported_build "$ib"; then
      exit 1
    fi
    gp=$(pidof "$PKG" 2>/dev/null | tr ' ' '\n' | head -n 1)
    if [ -z "$gp" ]; then
      echo "gilla not running"
      exit 1
    fi
    build_bundle >/dev/null 2>&1
    if inject_game "$gp" attach; then
      echo "injected pid=$ATTACHED_PID"
    else
      echo "inject failed"
      exit 1
    fi
    ;;
  stop)
    n=0
    for p in $(pgrep -f "$DIR/crimson_watch.sh loop" 2>/dev/null); do
      kill "$p" 2>/dev/null && n=$((n + 1))
    done
    kill_injectors
    rm -f "$PIDFILE" "$SPAWN_REQ"
    echo "watcher stopped ($n)"
    ;;
  status)
    pids=$(pgrep -f "$DIR/crimson_watch.sh loop" 2>/dev/null)
    gp=$(pidof "$PKG" 2>/dev/null | tr ' ' '\n' | head -n 1)
    if [ -n "$pids" ]; then
      echo "watcher=running pid=$(printf '%s' "$pids" | cut -d' ' -f1) gilla=${gp:-none}"
    else
      echo "watcher=stopped gilla=${gp:-none}"
    fi
    if [ -f "$LOG" ]; then
      tail -n 8 "$LOG" 2>/dev/null
    fi
    ;;
  build)
    mkdir -p "$SCRIPTS"
    build_bundle
    ;;
  scripts)
    mkdir -p "$SCRIPTS"
    n=0
    for f in "$SCRIPTS"/*.js; do
      [ -f "$f" ] || continue
      echo "script $(basename "$f") $(wc -c < "$f" | tr -d ' ')"
      n=$((n + 1))
    done
    echo "scripts=$n"
    ;;
  loop)
    start_loop
    ;;
  *)
    echo "usage: $0 start|auto|restart|launch|inject|stop|status|build|scripts"
    exit 1
    ;;
esac
