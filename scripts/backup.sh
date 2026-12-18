#!/usr/bin/env bash
# 6.157.4: the scheduled backup's settings written from Settings → Sao lưu (lib/backup.js, services/Backup.qml).
#   backup.sh schedule <OnCalendar>|default
#       the timer's schedule: a drop-in the shell owns (systemd/user/hoangducdt-backup.timer.d/schedule.conf;
#       the installer's own .timer is never edited — "default" removes the drop-in); only the forms
#       lib/backup.js calendar() makes. The timer is restarted when it runs (the next time follows).
#   backup.sh set-repo <folder>
#       the folder picked for the backups, saved where hoangducdt-dot keeps its picks
#       (~/.local/state/hoangducdt-dot/options.env, BACKUP_REPO=…, written as its savepicks does: %q);
#       then `install.sh --repair backup` (run by the shell in a terminal) makes the repository and the units.
#       The old file is backed up in ~/.local/state/hoangducdt/cfg-backups.
set -euo pipefail
unit=hoangducdt-backup
case "${1:-}" in
  schedule)
    cal="${2:-}"
    # (the same forms as lib/backup.js CAL_RE)
    [[ "$cal" == default || "$cal" == "00/6:00:00" || "$cal" =~ ^(Mon\ )?\*-\*-\*\ ([01][0-9]|2[0-3]):00:00$ ]] || { echo "lịch không hợp lệ: $cal" >&2; exit 2; }
    d="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user/$unit.timer.d"
    if [ "$cal" = default ]; then
      rm -f -- "$d/schedule.conf"
      rmdir -- "$d" 2>/dev/null || true
    else
      mkdir -p "$d"
      tmp="$(mktemp "$d/.schedule.XXXXXX")"
      trap 'rm -f -- "$tmp"' EXIT
      printf '# Settings → Sao lưu (hoangducdt-sell scripts/backup.sh)\n[Timer]\nOnCalendar=\nOnCalendar=%s\n' "$cal" > "$tmp"
      mv -f -- "$tmp" "$d/schedule.conf"
    fi
    systemctl --user daemon-reload
    if systemctl --user is-active --quiet "$unit.timer"; then systemctl --user restart "$unit.timer"; fi
    ;;
  set-repo)
    dir="${2:-}"
    [[ "$dir" == /* && "$dir" != *$'\n'* && "$dir" != *$'\r'* && "/$dir/" != */../* ]] || { echo "thư mục không hợp lệ: $dir" >&2; exit 2; }
    st="${XDG_STATE_HOME:-$HOME/.local/state}"
    f="$st/hoangducdt-dot/options.env"
    mkdir -p "$st/hoangducdt-dot" "$st/hoangducdt/cfg-backups"
    [ ! -f "$f" ] || cp -p -- "$f" "$st/hoangducdt/cfg-backups/options.env.$(date +%Y%m%d-%H%M%S)"
    tmp="$(mktemp "$st/hoangducdt-dot/.options.XXXXXX")"
    trap 'rm -f -- "$tmp"' EXIT
    if [ -f "$f" ]; then grep -v '^BACKUP_REPO=' -- "$f" > "$tmp" || true; fi
    printf 'BACKUP_REPO=%q\n' "$dir" >> "$tmp"
    chmod 600 "$tmp"
    mv -f -- "$tmp" "$f"
    ;;
  *) echo "dùng: backup.sh schedule <lịch>|default · backup.sh set-repo <thư mục>" >&2; exit 1 ;;
esac
