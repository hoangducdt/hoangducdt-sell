#!/usr/bin/env bash
# Frame pacing from Qt's own render-loop log — no screen capture (grim back to back loads the
# compositor and itself delays frame callbacks: it reported half-rate opens that Qt never drew).
#   dev/frame-log.sh run <panel> [runs] [log]   restart the shell with qt.scenegraph.time.renderloop
#                                               on, open/close <panel> (IPC) <runs> times, summarise,
#                                               then restart the shell without the log
#   dev/frame-log.sh sum <log>                  summarise a log: per window that drew ≥ 20 frames,
#                                               frame-to-frame deltas (≤20 / 21–40 / >40 ms) and the
#                                               frames whose swap waited ≥ 8 ms (a vsync wait)
# A window id changes when the panel is created again (lazy). 60 Hz: ≤20 ms = on time.
set -euo pipefail
cfg="${QS_CONFIG:-hoangducdt}"
sum() {
    sed 's/\x1b\[[0-9;]*m//g' "$1" | grep 'rendered in' \
      | sed -E 's/.*\[window (0x[0-9a-f]+)\].*rendered in ([0-9]+)ms.*swap=([0-9]+), perWindowFrameDelta=([0-9]+).*/\1 \2 \3 \4/' \
      | awk '{ n[$1]++; d=$4+0; if (d<=20) a[$1]++; else if (d<=40) b[$1]++; else c[$1]++; if ($3+0>=8) s[$1]++ }
             END { printf "%-16s %6s %6s %6s %6s %10s\n", "window", "frames", "<=20", "21-40", ">40", "swap>=8ms"
                   for (w in n) if (n[w] >= 20) printf "%-16s %6d %6d %6d %6d %10d\n", w, n[w], a[w]+0, b[w]+0, c[w]+0, s[w]+0 }'
}
case "${1:-}" in
    sum) sum "${2:?log}" ;;
    run)
        panel="${2:?panel}"; runs="${3:-8}"; log="${4:-$(mktemp --suffix=.qslog)}"
        qs -c "$cfg" kill >/dev/null 2>&1 || true; sleep 1
        # through niri: the shell keeps the session's environment
        # shellcheck disable=SC2016  # ($1 $2: the inner sh's arguments)
        niri msg action spawn -- sh -c 'exec qs -c "$1" --log-rules "qt.scenegraph.time.renderloop.debug=true" > "$2" 2>&1' sh "$cfg" "$log"
        sleep 6
        for _ in $(seq 1 "$runs"); do
            qs -c "$cfg" ipc call shell toggle "$panel" >/dev/null; sleep 0.7
            qs -c "$cfg" ipc call shell toggle "$panel" >/dev/null; sleep 1.3
        done
        sum "$log"; echo "log: $log"
        qs -c "$cfg" kill >/dev/null 2>&1 || true; sleep 1
        niri msg action spawn -- qs -c "$cfg" ;;
    *) sed -n '2,12p' "$0"; exit 2 ;;
esac
