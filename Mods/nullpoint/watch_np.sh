#!/system/bin/sh
DIR=/data/adb/nullmod
PKG=com.nullpoint.game
ACT=com.unity3d.player.UnityPlayerActivity
INJECT=$DIR/frida-inject
BUNDLE=$DIR/np_run.js
BASE=$DIR/np_bypass.js
HIDE=$DIR/root_hide.js
LOG=$DIR/np_watch.log
PIDFILE=$DIR/np_watch.pid
SETTLE=${NP_SETTLE:-9}
MAPS_WAIT=${NP_MAPS_WAIT:-80}
STATUS_WAIT=${NP_STATUS_WAIT:-60}
ATTACHED_PID=""

build_bundle() {
  [ -f "$BASE" ] || return 1
  [ -f "$HIDE" ] && { cat "$HIDE" > "$BUNDLE"; printf '\n' >> "$BUNDLE"; }
  cat "$BASE" >> "$BUNDLE"
  chmod 644 "$BUNDLE"
  echo "bundle built"
}

kill_injectors() {
  for p in $(pgrep -f "$INJECT" 2>/dev/null); do
    [ "$p" = "$$" ] && continue
    kill "$p" 2>/dev/null
  done
}

log_size() {
  if [ -f "$LOG" ]; then wc -c < "$LOG" 2>/dev/null | tr -d ' '; else echo 0; fi
}

fresh_log() { tail -c +$(( $1 + 1 )) "$LOG" 2>/dev/null; }
has_status() { fresh_log "$1" | grep -q 'nullmod-np\] ready='; }

wait_status() {
  i=0
  while [ "$i" -lt "$2" ]; do
    if has_status "$1"; then return 0; fi
    if [ -n "$3" ] && ! kill -0 "$3" 2>/dev/null; then
      has_status "$1" && return 0; return 1
    fi
    sleep 0.5; i=$((i + 1))
  done
  return 1
}

wait_maps() {
  i=0
  while [ "$i" -lt "$MAPS_WAIT" ]; do
    if grep -q 'libil2cpp.so' "/proc/$1/maps" 2>/dev/null; then return 0; fi
    kill -0 "$1" 2>/dev/null || return 1
    sleep 0.25; i=$((i + 1))
  done
  return 1
}

inject_attach() {
  gp="$1"
  [ -z "$gp" ] || ! kill -0 "$gp" 2>/dev/null && gp=$(pidof "$PKG" 2>/dev/null | tr ' ' '\n' | head -n 1)
  if [ -z "$gp" ]; then
    am start -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -n "$PKG/$ACT" >/dev/null 2>&1
    i=0; while [ "$i" -lt 40 ]; do
      gp=$(pidof "$PKG" 2>/dev/null | tr ' ' '\n' | head -n 1)
      [ -n "$gp" ] && break; sleep 0.25; i=$((i + 1))
    done
  fi
  [ -z "$gp" ] && { echo "$(date '+%H:%M:%S') game did not start" >> "$LOG"; return 1; }
  wait_maps "$gp" || { echo "$(date '+%H:%M:%S') il2cpp never mapped pid=$gp" >> "$LOG"; return 1; }
  sleep "$SETTLE"
  gp=$(pidof "$PKG" 2>/dev/null | tr ' ' '\n' | head -n 1)
  [ -z "$gp" ] && return 1
  off=$(log_size)
  setsid "$INJECT" -p "$gp" -s "$BUNDLE" -R v8 </dev/null >> "$LOG" 2>&1 &
  ip=$!
  echo "$(date '+%H:%M:%S') attach pid=$gp" >> "$LOG"
  if wait_status "$off" 40 "$ip"; then ATTACHED_PID="$gp"; return 0; fi
  # Retry once
  kill_injectors; sleep 2
  gp=$(pidof "$PKG" 2>/dev/null | tr ' ' '\n' | head -n 1)
  [ -z "$gp" ] && return 1
  off=$(log_size)
  setsid "$INJECT" -p "$gp" -s "$BUNDLE" -R v8 </dev/null >> "$LOG" 2>&1 &
  ip=$!
  echo "$(date '+%H:%M:%S') reattach pid=$gp" >> "$LOG"
  if wait_status "$off" 40 "$ip"; then ATTACHED_PID="$gp"; return 0; fi
  return 1
}

start_loop() {
  echo $$ > "$PIDFILE"
  attached=""
  while true; do
    gp=$(pidof "$PKG" 2>/dev/null | tr ' ' '\n' | head -n 1)
    if [ -z "$gp" ]; then attached=""
    elif [ "$gp" != "$attached" ] && [ "$attached" != "bad:$gp" ]; then
      build_bundle >/dev/null 2>&1
      inject_attach "$gp" && attached="$ATTACHED_PID" || attached="bad:$gp"
    fi
    sleep 0.5
  done
}

case "$1" in
  start)
    pids=$(pgrep -f "watch_np.sh loop" 2>/dev/null)
    [ -n "$pids" ] && { echo "watcher running pid=$(echo $pids | cut -d' ' -f1)"; exit 0; }
    build_bundle >/dev/null 2>&1
    setsid sh "$DIR/watch_np.sh" loop </dev/null >> "$LOG" 2>&1 &
    echo "$!" > "$PIDFILE"; sleep 0.2; echo "watcher started pid=$!";;
  auto)
    sh "$DIR/watch_np.sh" start; kill_injectors
    am force-stop "$PKG" >/dev/null 2>&1
    i=0; while [ -n "$(pidof "$PKG" 2>/dev/null)" ] && [ "$i" -lt 40 ]; do sleep 0.1; i=$((i+1)); done
    : > "$LOG"; echo "$(date '+%H:%M:%S') launching NullPoint" >> "$LOG"
    am start -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -n "$PKG/$ACT" >/dev/null 2>&1
    echo "launching nullpoint";;
  stop)
    n=0; for p in $(pgrep -f "watch_np.sh loop" 2>/dev/null); do kill "$p" 2>/dev/null && n=$((n+1)); done
    kill_injectors; rm -f "$PIDFILE"; echo "stopped ($n)";;
  status)
    pids=$(pgrep -f "watch_np.sh loop" 2>/dev/null); gp=$(pidof "$PKG" 2>/dev/null | tr ' ' '\n' | head -n 1)
    [ -n "$pids" ] && echo "watcher=running np=${gp:-none}" || echo "watcher=stopped np=${gp:-none}"
    [ -f "$LOG" ] && tail -n 8 "$LOG" 2>/dev/null;;
  loop) start_loop;;
  *) echo "usage: $0 start|auto|stop|status"; exit 1;;
esac
