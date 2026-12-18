#!/usr/bin/env bash
# What closing the lid does, from Settings → Thông báo & Nguồn → Nguồn & nghỉ (6.157.7; lib/lid.js).
#   lid.sh set <on battery> <on power> <docked>   (root, via pkexec) suspend|hibernate|lock|ignore (docked:
#       ignore|suspend) into /etc/systemd/logind.conf.d/zz-hoangducdt-lid.conf, then logind reloaded
#   lid.sh clear                                  (root) removes the file (logind's defaults again)
# hoangducdt-dot's Laptop part writes the same file (its exact form, no marker line): that one is ours too.
# A file there that neither wrote is left as it is. LID_CONF / LID_RELOAD: tests only (pkexec drops the
# environment).
set -euo pipefail

CONF=${LID_CONF:-/etc/systemd/logind.conf.d/zz-hoangducdt-lid.conf}
RELOAD=${LID_RELOAD:-}   # (tests: a program run instead of the reload)
MARK="# hoangducdt: closing the lid (Settings → Power / hoangducdt-dot). Delete to go back to logind's defaults."
A='(suspend|hibernate|lock|ignore)'
DOT_RE="^\\[Login\\]
HandleLidSwitch=$A
HandleLidSwitchExternalPower=$A
HandleLidSwitchDocked=$A$"
die() { echo "lid: $*" >&2; exit 1; }

ours() {
    [ -e "$CONF" ] || [ -L "$CONF" ] || return 0
    [ -f "$CONF" ] && ! [ -L "$CONF" ] || return 1
    local text first
    text=$(cat -- "$CONF")
    IFS= read -r first <<< "$text"
    [ "$first" = "$MARK" ] || [[ "$text" =~ $DOT_RE ]]
}
reload() { { if [ -n "$RELOAD" ]; then "$RELOAD"; else systemctl reload systemd-logind; fi; } || echo "lid: logind not reloaded — from the next start" >&2; }

case "${1:-}" in
set)
    [ $# -eq 4 ] || die "set <on battery> <on power> <docked>"
    [[ "$2" =~ ^$A$ ]] && [[ "$3" =~ ^$A$ ]] && [[ "$4" =~ ^(ignore|suspend)$ ]] || die "bad action"
    ours || die "$CONF was not written by the shell or the installer: left as it is"
    mkdir -p -- "$(dirname -- "$CONF")"
    printf '%s\n[Login]\nHandleLidSwitch=%s\nHandleLidSwitchExternalPower=%s\nHandleLidSwitchDocked=%s\n' "$MARK" "$2" "$3" "$4" > "$CONF.new"
    chmod 644 -- "$CONF.new"
    mv -f -- "$CONF.new" "$CONF"
    reload
    ;;
clear)
    [ -e "$CONF" ] || [ -L "$CONF" ] || exit 0
    ours || die "$CONF was not written by the shell or the installer: left as it is"
    rm -f -- "$CONF"
    reload
    ;;
*) sed -n '2,8p' "$0"; exit 2 ;;
esac
