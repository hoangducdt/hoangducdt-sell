#!/usr/bin/env bash
set -uo pipefail
usage() {
  cat <<'TXT'
docker-auto.sh: Docker automation of Settings → Docker, run as the user by systemd (independent of the shell).
  apply          settings on stdin (key=value lines) → docker-auto.conf, the user units, on / off
  watch          sell-docker-watch.service: tells when a container dies or turns unhealthy, restarts unhealthy ones
  daily          sell-docker-daily.timer: backups, then new images (and the stacks set to update by themselves)
  status         what is on, the last log lines
Log: ~/.local/state/hoangducdt/docker-auto/log   (time TAB kind TAB name TAB detail)
Restore a backup: docker stop <container>; zstd -dc <file>.tar.zst | docker cp - <container>:<parent of the folder>
TXT
}
conf="${XDG_CONFIG_HOME:-$HOME/.config}/hoangducdt/docker-auto.conf"
state="${XDG_STATE_HOME:-$HOME/.local/state}/hoangducdt/docker-auto"
units="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
sock=/var/run/docker.sock
self="$(readlink -f -- "${BASH_SOURCE[0]}")"
tab=$'\t'
wait_step=3 wait_max=90 settle=2 gap=600
if [ -n "${NODE_TEST_CONTEXT:-}" ]; then wait_step=0 wait_max=2 settle=0; sock="${DOCKER_AUTO_SOCK:-$sock}"; fi

declare -A set=() msg=()
updates=() backups=()
load() {
  local k v
  set=() msg=() updates=() backups=()
  while IFS= read -r line || [ -n "$line" ]; do
    k="${line%%=*}"; v="${line#*=}"
    case "$k" in
      watch|heal|check|linger) [ "$v" = 1 ] && set[$k]=1 ;;
      hour)   [[ "$v" =~ ^([0-9]|1[0-9]|2[0-3])$ ]] && set[hour]="$v" ;;
      keep)   [[ "$v" =~ ^[1-9][0-9]{0,2}$ ]] && set[keep]="$v" ;;
      dir)    [[ "$v" == /* ]] && set[dir]="$v" ;;
      update) [[ "$v" == /* ]] && updates+=("$v") ;;
      backup) [[ "$v" =~ ^[A-Za-z0-9][A-Za-z0-9_.-]*$ ]] && backups+=("$v") ;;
      msg.*)  msg[${k#msg.}]="$v" ;;
    esac
  done < "$1"
  return 0
}

note() {
  local kind="$1" name="$2" detail="${3:-}" m
  mkdir -p "$state"
  detail="$(printf '%s' "$detail" | tr '\t\n' '  ' | cut -c1-300)"
  { tail -n 199 "$state/log" 2>/dev/null; printf '%s\t%s\t%s\t%s\n' "$(date +%s)" "$kind" "$name" "$detail"; } > "$state/log.new" && mv -f -- "$state/log.new" "$state/log"
  m="${msg[$kind]:-}"
  [ -n "$m" ] || return 0
  m="${m//%1/"$name"}"; m="${m//%2/"$detail"}"
  notify-send -a "Hoàng Đức Sell" -i docker ${4:+-u "$4"} -- "Docker" "$m" 2>/dev/null || true
}
running() { [ "$(systemctl is-active docker.service 2>/dev/null)" = active ]; }

cmd_apply() {
  local tmp on_daily="" hour changed=""
  mkdir -p "$(dirname "$conf")" "$units" "$state"
  tmp="$(mktemp "$conf.XXXXXX")" || exit 1
  cat > "$tmp" && mv -f -- "$tmp" "$conf" || { rm -f -- "$tmp"; echo "docker-auto: cannot write $conf" >&2; exit 1; }
  load "$conf"
  hour="${set[hour]:-3}"
  if [ -n "${set[check]:-}" ] || [ ${#updates[@]} -gt 0 ] || { [ ${#backups[@]} -gt 0 ] && [ -n "${set[dir]:-}" ]; }; then on_daily=1; fi
  local exe="${self//\\/\\\\}"; exe="${exe//\"/\\\"}"; exe="${exe//%/%%}"; exe="${exe//\$/\$\$}"
  unit() {
    local new; new="$(cat)"
    [ "$(cat "$units/$1" 2>/dev/null)" = "$new" ] && return 0
    printf '%s\n' "$new" > "$units/$1" && changed=1
  }
  unit sell-docker-watch.service <<UNIT
[Unit]
Description=Hoàng Đức Sell: Docker containers that fail

[Service]
ExecStart="$exe" watch
Restart=always
RestartSec=30
Nice=10

[Install]
WantedBy=default.target
UNIT
  unit sell-docker-daily.service <<UNIT
[Unit]
Description=Hoàng Đức Sell: Docker backups and new images

[Service]
Type=oneshot
ExecStart="$exe" daily
Nice=15
IOSchedulingClass=idle
TimeoutStartSec=6h
UNIT
  unit sell-docker-daily.timer <<UNIT
[Unit]
Description=Hoàng Đức Sell: Docker backups and new images

[Timer]
OnCalendar=*-*-* $(printf '%02d' "$hour"):00:00
RandomizedDelaySec=5min
Persistent=true

[Install]
WantedBy=timers.target
UNIT
  [ -z "$changed" ] || systemctl --user daemon-reload || exit 1
  if [ -n "${set[watch]:-}${set[heal]:-}" ]; then
    systemctl --user enable -q sell-docker-watch.service && systemctl --user restart sell-docker-watch.service || exit 1
  else systemctl --user disable -q --now sell-docker-watch.service 2>/dev/null || true; fi
  if [ -n "$on_daily" ]; then
    systemctl --user enable -q sell-docker-daily.timer && systemctl --user restart sell-docker-daily.timer || exit 1
  else systemctl --user disable -q --now sell-docker-daily.timer 2>/dev/null || true; fi
  if [ -n "${set[linger]:-}" ]; then
    [ "$(loginctl show-user "$(id -un)" -p Linger --value 2>/dev/null)" = yes ] || { loginctl enable-linger && : > "$state/linger"; } || exit 1
  elif [ -f "$state/linger" ]; then
    loginctl disable-linger && rm -f -- "$state/linger"
  fi
  return 0
}

declare -A killed=() told=() healed=()
quiet() {
  local key="$1" now; now="$(date +%s)"
  if [ $((now - ${told[$key]:-0})) -lt "$gap" ]; then return 0; fi
  told[$key]="$now"; return 1
}
heal() {
  local id="$1" name="$2" now t keep=()
  now="$(date +%s)"
  for t in ${healed[$name]:-}; do if [ $((now - t)) -lt 3600 ]; then keep+=("$t"); fi; done
  if [ ${#keep[@]} -ge 3 ]; then healed[$name]="${keep[*]}"; quiet "gaveup $name" || note gaveup "$name" 3 critical; return 0; fi
  healed[$name]="${keep[*]} $now"
  if docker restart "$id" >/dev/null 2>&1; then note healed "$name"; else note healfail "$name" "" critical; fi
}
on_event() {
  local action="$1" id="$2" name="$3" code="$4" signal="$5"
  case "$action" in
    kill) case "$signal" in 1|10|12) ;; *) killed[$id]=1 ;; esac ;;
    oom)  quiet "oom $name" || note oom "$name" "" critical; killed[$id]=1 ;;
    die)
      if [ -n "${killed[$id]:-}" ]; then unset "killed[$id]"; return 0; fi
      if [ "$code" = 0 ]; then return 0; fi
      sleep "$settle"; running || return 0
      quiet "died $name" || note died "$name" "$code" critical ;;
    "health_status: unhealthy")
      if [ -n "${set[heal]:-}" ]; then heal "$id" "$name"; else quiet "sick $name" || note sick "$name"; fi ;;
  esac
}
cmd_watch() {
  load "$conf"
  while :; do
    if running; then
      while IFS='|' read -r action id name code signal; do on_event "$action" "$id" "$name" "$code" "$signal"; done < <(
        exec docker events --filter type=container --filter event=kill --filter event=die --filter event=oom --filter event=health_status \
          --format '{{.Action}}|{{.Actor.ID}}|{{index .Actor.Attributes "name"}}|{{index .Actor.Attributes "exitCode"}}|{{index .Actor.Attributes "signal"}}')
      killed=()
      [ -z "${DOCKER_AUTO_ONCE:-}" ] || return 0
    fi
    sleep 30
  done
}

paused=""
unpause() { [ -z "$paused" ] || docker unpause "$paused" >/dev/null 2>&1; paused=""; }
backup_one() {
  local name="$1" dest stamp part m pack=(gzip) ext=gz n=0 bad="" old
  local st; st="$(docker inspect --type container --format '{{.State.Status}}' "$name" 2>/dev/null)" || { note backupfail "$name" "no such container" critical; return 1; }
  [ -d "${set[dir]}" ] && [ -w "${set[dir]}" ] || { note backupfail "$name" "${set[dir]}" critical; return 1; }
  if command -v zstd >/dev/null 2>&1; then pack=(zstd -q -T1) ext=zst; fi
  stamp="$(date +%Y%m%d-%H%M%S)"; dest="${set[dir]}/$name"; part="$dest/.part"
  mkdir -p "$dest" && rm -rf -- "${dest:?}/.part" && mkdir "$part" || { note backupfail "$name" "$dest" critical; return 1; }
  if [ "$st" = running ]; then docker pause "$name" >/dev/null 2>&1 && paused="$name"; fi
  while IFS= read -r m; do
    case "$m" in ""|*.sock) continue ;; esac
    n=$((n + 1))
    docker cp "$name:$m" - 2> "$state/err" | "${pack[@]}" > "$part/$(printf '%s' "${m#/}" | tr -c 'A-Za-z0-9._-' '_').tar.$ext" || { bad="$m: $(tail -n 1 "$state/err")"; break; }
  done < <(docker inspect --type container --format '{{range .Mounts}}{{println .Destination}}{{end}}' "$name")
  unpause
  if [ -n "$bad" ] || [ "$n" = 0 ]; then
    rm -rf -- "${dest:?}/.part"; rmdir -- "$dest" 2>/dev/null
    note backupfail "$name" "${bad:-no volume or folder}" critical; return 1
  fi
  mv -- "$part" "$dest/$stamp" || { note backupfail "$name" "$dest" critical; return 1; }
  while IFS= read -r old; do rm -rf -- "${dest:?}/${old:?}"; done < <(
    find "$dest" -mindepth 1 -maxdepth 1 -type d -regextype posix-extended -regex '.*/[0-9]{8}-[0-9]{6}' -printf '%f\n' | sort -r | tail -n +"$((${set[keep]:-7} + 1))")
  note backup "$name" "$stamp"
}

remote_digest() {
  curl -fsS -m 30 --unix-socket "$sock" "http://localhost/distribution/$1/json" 2>/dev/null \
    | grep -o '"Descriptor":{[^}]*}' | grep -o 'sha256:[0-9a-f]\{64\}' | head -n 1
}
known() { grep -qsxF "$1" "$state/$2"; }
remember() { { tail -n 499 "$state/$2" 2>/dev/null; printf '%s\n' "$1"; } > "$state/$2.new" && mv -f -- "$state/$2.new" "$state/$2"; }

healthy() {
  local waited=0 bad id
  while :; do
    bad=""
    for s in "$@"; do
      id="$("${compose[@]}" ps -q "$s" 2>/dev/null | head -n 1)"
      case "$([ -z "$id" ] || docker inspect --format '{{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{end}}' "$id" 2>/dev/null)" in
        "running "|"running healthy") ;;
        *) bad=1 ;;
      esac
    done
    if [ -z "$bad" ] && [ "$waited" -ge $((wait_max / 9)) ]; then return 0; fi
    if [ "$waited" -ge "$wait_max" ]; then return 1; fi
    sleep "$wait_step"; waited=$((waited + (wait_step > 0 ? wait_step : 1)))
  done
}
update_stack() {
  local project="$1" dir="$2" files="$3" f s ref digest name i kept=() services=() refs=() digests=()
  shift 3
  while [ $# -gt 0 ]; do services+=("$1"); refs+=("$2"); digests+=("$3"); shift 3; done
  cd -- "$dir" 2>/dev/null || { note updatefail "$project" "$dir" critical; return 1; }
  compose=(docker compose -p "$project")
  IFS=, read -ra f <<< "$files"
  for s in "${f[@]}"; do compose+=(-f "$s"); done
  for i in "${!refs[@]}"; do
    name="hoangducdt-previous:$(printf '%s' "$project ${refs[i]}" | md5sum | cut -c1-16)"
    docker tag "${refs[i]}" "$name" 2>/dev/null || { note updatefail "$project" "${refs[i]}" critical; return 1; }
    kept+=("$name")
  done
  back() { for i in "${!refs[@]}"; do docker tag "${kept[i]}" "${refs[i]}"; done; }
  drop() { docker image rm "${kept[@]}" >/dev/null 2>&1 || true; }
  if ! "${compose[@]}" pull -q "${services[@]}" 2> "$state/err"; then
    back; drop; note updatefail "$project" "$(tail -n 1 "$state/err")"; return 1
  fi
  if "${compose[@]}" up -d --no-deps "${services[@]}" 2> "$state/err" && healthy "${services[@]}"; then
    drop; note updated "$project" "${services[*]}"; return 0
  fi
  for digest in "${digests[@]}"; do remember "$project $digest" skip; done
  back
  if "${compose[@]}" up -d --no-deps "${services[@]}" 2> "$state/err"; then note rolledback "$project" "${services[*]}" critical
  else note updatefail "$project" "$(tail -n 1 "$state/err")" critical; fi
  drop
}
check_images() {
  local fmt='{{.Name}}|{{.Config.Image}}|{{.Image}}|{{index .Config.Labels "com.docker.compose.project"}}|{{index .Config.Labels "com.docker.compose.service"}}|{{index .Config.Labels "com.docker.compose.project.working_dir"}}|{{index .Config.Labels "com.docker.compose.project.config_files"}}'
  local ids name ref image project service dir files digest here auto u key
  declare -A digest_of=() stack=() place=()
  mapfile -t ids < <(docker ps -q --no-trunc)
  [ ${#ids[@]} -gt 0 ] || return 0
  while IFS='|' read -r name ref image project service dir files; do
    name="${name#/}"
    case "$ref" in ""|sha256:*|*@sha256:*) continue ;; esac
    if [ -z "${digest_of[$ref]+x}" ]; then digest_of[$ref]="$(remote_digest "$ref")"; fi
    digest="${digest_of[$ref]}"
    [ -n "$digest" ] || continue
    here="$(docker image inspect --format '{{range .RepoDigests}}{{println .}}{{end}}' "$image" 2>/dev/null)"
    case "$here" in *"@$digest"*) continue ;; esac
    auto=""
    for u in "${updates[@]}"; do if [ -n "$project" ] && [ "$u" = "$dir" ]; then auto=1; fi; done
    if [ -n "$auto" ] && ! known "$project $digest" skip; then
      stack[$project]+="$service$tab$ref$tab$digest$tab"; place[$project]="$dir$tab$files"
    elif [ -n "${set[check]:-}" ] && ! known "$name $digest" seen; then
      remember "$name $digest" seen; note newimage "$name" "$ref"
    fi
  done < <(docker inspect --type container --format "$fmt" "${ids[@]}")
  for key in "${!stack[@]}"; do
    local parts where
    IFS="$tab" read -ra parts <<< "${stack[$key]}"; IFS="$tab" read -ra where <<< "${place[$key]}"
    ( update_stack "$key" "${where[0]}" "${where[1]:-}" "${parts[@]}" )
  done
}
cmd_daily() {
  local b
  load "$conf"; umask 077; mkdir -p "$state"
  exec 9> "$state/.lock"; flock -n 9 || return 0
  running || return 0
  trap unpause EXIT
  if [ -n "${set[dir]:-}" ]; then for b in "${backups[@]}"; do backup_one "$b" || true; done; fi
  if [ -n "${set[check]:-}" ] || [ ${#updates[@]} -gt 0 ]; then check_images; fi
  date +%s > "$state/last"
}
cmd_status() {
  echo "exec=$(sed -n 's/^ExecStart="\(.*\)" watch$/\1/p' "$units/sell-docker-watch.service" 2>/dev/null)"
  echo "watch=$(systemctl --user is-active sell-docker-watch.service 2>/dev/null)"
  echo "daily=$(systemctl --user is-active sell-docker-daily.service 2>/dev/null)"
  echo "timer=$(systemctl --user is-active sell-docker-daily.timer 2>/dev/null)"
  echo "linger=$(loginctl show-user "$(id -un)" -p Linger --value 2>/dev/null)"
  echo "last=$(cat "$state/last" 2>/dev/null)"
  echo "@@log"; tail -n 30 "$state/log" 2>/dev/null
  return 0
}

case "${1:-}" in
  apply) cmd_apply ;;
  watch) cmd_watch ;;
  daily) cmd_daily ;;
  status) cmd_status ;;
  *) usage; [ "${1:-}" = --help ] || exit 64 ;;
esac
