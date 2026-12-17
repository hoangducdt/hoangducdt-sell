#!/usr/bin/env bash
# 6.139.2: Claude Code's statusLine command for the bar's AI usage chips.
#   claude-statusline.sh            (Claude Code runs it: JSON on stdin) keep its rate_limits in
#                                   $XDG_CACHE_HOME/hoangducdt/ai-usage/claude.json (only that key,
#                                   mode 600, whole or not at all), then run the statusline the user
#                                   had before with the same JSON and print what it prints
#   claude-statusline.sh enable     point statusLine of ~/.claude/settings.json at this script, the
#                                   one before kept in $XDG_STATE_HOME/hoangducdt/claude-statusline.json
#   claude-statusline.sh disable    give the one before back (none before: statusLine removed)
#   claude-statusline.sh status     "on" when statusLine is this script, else "off"
# settings.json is only written through app-cfg-write.sh (backup, JSON check, --expect).
set -u
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
self="$here/claude-statusline.sh"
settings="$HOME/.claude/settings.json"
state="${XDG_STATE_HOME:-$HOME/.local/state}/hoangducdt/claude-statusline.json"
cache="${XDG_CACHE_HOME:-$HOME/.cache}/hoangducdt/ai-usage/claude.json"

if [ "$#" -eq 0 ]; then
    command -v python3 >/dev/null || exit 0
    input="$(cat)"
    # (prints the command to run after; a bad input keeps the cache as it was)
    prev="$(printf '%s' "$input" | python3 -c '
import json, os, sys, tempfile, time
cache, state = sys.argv[1], sys.argv[2]
try:
    rl = json.load(sys.stdin).get("rate_limits")
except Exception:
    rl = None
if isinstance(rl, dict) and rl:
    d = os.path.dirname(cache)
    os.makedirs(d, mode=0o700, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=d, prefix=".claude.")
    try:
        with os.fdopen(fd, "w") as f:
            json.dump({"rate_limits": rl, "at": int(time.time())}, f)
        os.chmod(tmp, 0o600)
        os.replace(tmp, cache)
    except Exception:
        try: os.unlink(tmp)
        except OSError: pass
try:
    p = json.load(open(state)).get("prev") or {}
    c = p.get("command") if isinstance(p, dict) else None
    if isinstance(c, str) and "claude-statusline.sh" not in c:
        sys.stdout.write(c)
except Exception:
    pass
' "$cache" "$state" 2>/dev/null)"
    [ -n "$prev" ] || exit 0
    printf '%s' "$input" | bash -c "$prev"
    exit $?
fi

command -v python3 >/dev/null || { echo "thiếu python3" >&2; exit 1; }
# Reads settings.json, prints on stdout the new settings (or nothing when nothing changes);
# enable also writes the state file. Exit 2: settings.json is not JSON.
edit() {
    python3 -c '
import json, os, shlex, sys
mode, settings, state, me = sys.argv[1:5]
try:
    s = json.load(open(settings)) if os.path.exists(settings) else {}
except Exception:
    sys.stderr.write("settings.json không phải JSON — không đổi\n"); sys.exit(2)
if not isinstance(s, dict):
    sys.exit(2)
cur = s.get("statusLine")
ours = isinstance(cur, dict) and "claude-statusline.sh" in str(cur.get("command", ""))
if mode == "status":
    print("on" if ours else "off"); sys.exit(0)
if mode == "enable":
    if ours: sys.exit(0)
    os.makedirs(os.path.dirname(state), exist_ok=True)
    fd = os.open(state + ".tmp", os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w") as f: json.dump({"prev": cur}, f)
    os.replace(state + ".tmp", state)
    new = {"type": "command", "command": shlex.quote(me)}
    if isinstance(cur, dict) and "padding" in cur: new["padding"] = cur["padding"]
    s["statusLine"] = new
else:
    if not ours: sys.exit(0)
    try: prev = json.load(open(state)).get("prev")
    except Exception: prev = None
    if prev is None: s.pop("statusLine", None)
    else: s["statusLine"] = prev
json.dump(s, sys.stdout, indent=2, ensure_ascii=False); sys.stdout.write("\n")
' "$1" "$settings" "$state" "$self"
}

case "${1:-}" in
    status) edit status ;;
    enable|disable)
        if [ -f "$settings" ]; then sum="$(md5sum < "$settings" | cut -d' ' -f1)"; else sum=none; fi
        new="$(edit "$1")" || exit $?
        if [ -n "$new" ]; then
            printf '%s\n' "$new" | "$here/app-cfg-write.sh" claude --expect "$sum" >/dev/null || exit $?
        fi
        if [ "$1" = disable ]; then rm -f -- "$state"; fi
        echo ok ;;
    *) echo "dùng: claude-statusline.sh [enable|disable|status]" >&2; exit 1 ;;
esac
