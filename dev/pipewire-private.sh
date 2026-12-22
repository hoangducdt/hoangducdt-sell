#!/usr/bin/env bash
set -euo pipefail
usage() { echo "Dùng: $0 start | env | stop   (thư mục: SELL_PW_DIR, mặc định \$XDG_RUNTIME_DIR/hoangducdt-pw)" >&2; exit 2; }
D="${SELL_PW_DIR:-${XDG_RUNTIME_DIR:?XDG_RUNTIME_DIR}/hoangducdt-pw}"
UNIT="hoangducdt-pw-$(printf '%s' "$D" | md5sum | cut -c1-8).scope"

env_lines() {
  printf 'export PIPEWIRE_RUNTIME_DIR=%q PULSE_RUNTIME_PATH=%q PULSE_SERVER=%q\n' "$D" "$D/pulse" "unix:$D/pulse/native"
}
case "${1:-}" in
  env) env_lines; exit 0 ;;
  stop)
    systemctl --user stop "$UNIT" 2>/dev/null || true
    rm -rf -- "${D:?}"
    exit 0 ;;
  start) ;;
  *) usage ;;
esac
if [ -z "${SELL_PW_SCOPED:-}" ]; then
  systemctl --user is-active --quiet "$UNIT" && { echo "PipeWire riêng đang chạy (dừng: $0 stop)" >&2; exit 1; }
  SELL_PW_SCOPED=1 exec systemd-run --user --scope --quiet --collect --unit="$UNIT" "$0" start
fi
mkdir -p "$D/config/wireplumber/wireplumber.conf.d" "$D/state" "$D/pulse"
chmod 700 "$D"
cat > "$D/config/wireplumber/wireplumber.conf.d/50-no-hardware.conf" <<'CONF'
wireplumber.profiles = {
  main = {
    hardware.audio = disabled
    hardware.bluetooth = disabled
    hardware.video-capture = disabled
    support.reserve-device = disabled
    support.logind = disabled
    support.portal-permissionstore = disabled
  }
}
CONF
eval "$(env_lines)"
export XDG_RUNTIME_DIR="$D" XDG_CONFIG_HOME="$D/config" XDG_STATE_HOME="$D/state"
cat > "$D/run.sh" <<'RUN'
#!/bin/sh
pipewire & pipewire-pulse & sleep 1
wireplumber &
wait
RUN
chmod +x "$D/run.sh"
exec dbus-run-session -- "$D/run.sh"
