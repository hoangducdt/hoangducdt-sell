#!/usr/bin/env bash
set -uo pipefail
usage() {
  cat <<'TXT'
docker-auto.sh: Docker automation of Settings → Docker, run as the user by systemd (independent of the shell).
  apply          settings on stdin (key=value lines) → docker-auto.conf, the user units, on / off
  watch          sell-docker-watch.service: tells when a container dies or turns unhealthy, restarts unhealthy ones
  daily          sell-docker-daily.timer: backups, then new images (and the stacks set to update by themselves)
  restore <container> <YYYYmmdd-HHMMSS>
                 stops it, backs up what it holds now, replaces that with the backup, starts it again;
                 anything that fails puts the data back as it was
  status         what is on, the backups, the last log lines
  remove         everything apply made: off and deleted (install.sh --uninstall)
Log: ~/.local/state/hoangducdt/docker-auto/log   (time TAB kind TAB name TAB detail)
TXT
}
conf="${XDG_CONFIG_HOME:-$HOME/.config}/hoangducdt/docker-auto.conf"
state="${XDG_STATE_HOME:-$HOME/.local/state}/hoangducdt/docker-auto"
units="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
sock=/var/run/docker.sock
self="$(readlink -f -- "${BASH_SOURCE[0]}")"
sep=$'\x1f'
wait_step=3 wait_max=90 steady=30 settle=2 gap=600 late=18
if [ -n "${NODE_TEST_CONTEXT:-}" ]; then wait_step=0 wait_max=2 steady=1 settle=0 late=0; sock="${DOCKER_AUTO_SOCK:-$sock}"; fi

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
  (
    flock -w 10 8 || exit 0
    { tail -n 199 "$state/log" 2>/dev/null; printf '%s\t%s\t%s\t%s\n' "$(date +%s)" "$kind" "$name" "$detail"; } > "$state/log.new" && mv -f -- "$state/log.new" "$state/log"
  ) 8> "$state/.log.lock"
  m="${msg[$kind]:-}"
  [ -n "$m" ] || return 0
  m="${m//%1/"$name"}"; m="${m//%2/"$detail"}"
  m="${m//&/"&amp;"}"; m="${m//</"&lt;"}"; m="${m//>/"&gt;"}"
  notify-send -a "Hoàng Đức Sell" -i docker ${4:+-u "$4"} -- "Docker" "$m" 2>/dev/null || true
}
why() { printf '%s' "${msg[why.$1]:-$1}"; }
slug() { printf '%s' "${1#/}" | tr -c 'A-Za-z0-9._-' '_'; }
info() { docker inspect --type container "$1" 2>/dev/null | jq -ce '.[0] // empty'; }
pick() { jq -r "$1" <<< "$2"; }
running() { [ "$(systemctl is-active docker.service 2>/dev/null)" = active ]; }

cmd_apply() {
  local tmp on_daily="" hour changed="" reload=""
  mkdir -p "$(dirname "$conf")" "$units" "$state"
  tmp="$(mktemp "$conf.XXXXXX")" || exit 1
  cat > "$tmp"
  cmp -s -- "$tmp" "$conf" || changed=1
  [ -s "$tmp" ] && mv -f -- "$tmp" "$conf" || { rm -f -- "$tmp"; echo "docker-auto: cannot write $conf" >&2; exit 1; }
  load "$conf"
  hour="${set[hour]:-3}"
  if [ -n "${set[check]:-}" ] || [ ${#updates[@]} -gt 0 ] || { [ ${#backups[@]} -gt 0 ] && [ -n "${set[dir]:-}" ]; }; then on_daily=1; fi
  local exe="${self//\\/\\\\}"; exe="${exe//\"/\\\"}"; exe="${exe//%/%%}"; exe="${exe//\$/\$\$}"
  unit() {
    local new; new="$(cat)"
    [ "$(cat "$units/$1" 2>/dev/null)" = "$new" ] && return 0
    printf '%s\n' "$new" > "$units/$1" && changed=1 reload=1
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
  [ -z "$reload" ] || systemctl --user daemon-reload || exit 1
  start() {
    systemctl --user enable -q "$1" || return 1
    if [ -z "$changed" ] && [ "$(systemctl --user is-active "$1" 2>/dev/null)" = active ]; then return 0; fi
    systemctl --user restart "$1"
  }
  if [ -n "${set[watch]:-}${set[heal]:-}" ]; then
    start sell-docker-watch.service || exit 1
  else systemctl --user disable -q --now sell-docker-watch.service 2>/dev/null || true; fi
  if [ -n "$on_daily" ]; then
    start sell-docker-daily.timer || exit 1
  else systemctl --user disable -q --now sell-docker-daily.timer 2>/dev/null || true; fi
  if [ -n "${set[linger]:-}" ]; then
    [ "$(loginctl show-user "$(id -un)" -p Linger --value 2>/dev/null)" = yes ] || { loginctl enable-linger && : > "$state/linger"; } || exit 1
  else own_linger_off; fi
  return 0
}
own_linger_off() { [ ! -f "$state/linger" ] || { loginctl disable-linger && rm -f -- "$state/linger"; }; }
cmd_remove() {
  local u all=(sell-docker-watch.service sell-docker-daily.service sell-docker-daily.timer) left=""
  for u in "${all[@]}"; do [ ! -e "$units/$u" ] || left=1; done
  if [ -n "$left" ]; then
    systemctl --user disable -q --now sell-docker-watch.service sell-docker-daily.timer 2>/dev/null
    for u in "${all[@]}"; do rm -f -- "$units/$u"; done
    systemctl --user daemon-reload 2>/dev/null
  fi
  own_linger_off
  rm -f -- "$conf"
}

declare -A killed=() oomed=() told=() healed=()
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
  if docker restart "$id" >/dev/null 2>&1; then note healed "$name"; else note healfail "$name" "" critical; fi &
}
tell() { [ -n "${set[watch]:-}" ] || return 0; quiet "$1 $2" || note "$1" "$2" "$3" ${4:+"$4"}; }
on_event() {
  local action="$1" id="$2" name="$3" code="$4" signal="$5" j
  case "$action" in
    kill) case "$signal" in 1|10|12) ;; *) killed[$id]=1 ;; esac ;;
    oom)  oomed[$id]="$(date +%s)"; tell oom "$name" "" critical ;;
    die)
      if [ -n "${killed[$id]:-}" ]; then unset "killed[$id]"; return 0; fi
      if j="$(info "$id")"; then
        name="$(pick '.Name | ltrimstr("/")' "$j")"
        if [ "$(pick '.Config.Labels.exitCode != null' "$j")" = true ]; then code="$(pick '.State.ExitCode' "$j")"; fi
      fi
      if [ "$code" = 137 ] && [ $(($(date +%s) - ${oomed[$id]:-0})) -le 10 ]; then return 0; fi
      if [ "$code" = 0 ] || [ -z "${set[watch]:-}" ] || quiet "died $name"; then return 0; fi
      { sleep "$settle"; ! running || note died "$name" "$code" critical; } & ;;
    "health_status: unhealthy")
      if [ -n "${set[heal]:-}" ]; then heal "$id" "$name"; else tell sick "$name" ""; fi ;;
  esac
}
events() {
  local since; since="$(date +%s)"
  docker ps --no-trunc --filter health=unhealthy --format '{{json .}}' \
    | jq -r --arg s "$sep" '["health_status: unhealthy", .ID, .Names, "", ""] | join($s)'
  docker events --since "$since" --filter type=container --filter event=kill --filter event=die --filter event=oom --filter event=health_status --format '{{json .}}' \
    | jq -r --unbuffered --arg s "$sep" '.Actor as $a | $a.Attributes as $t | select($t["hoangducdt.helper"] | not)
        | [.Action, $a.ID, $t.name, $t.exitCode, $t.signal] | map((. // "") | tostring | gsub("[\\x00-\\x1f]"; " ")) | join($s)'
}
cmd_watch() {
  load "$conf"
  while :; do
    if running; then
      while IFS="$sep" read -r action id name code signal; do on_event "$action" "$id" "$name" "$code" "$signal"; done < <(events)
      killed=() oomed=() told=()
      if [ -n "${DOCKER_AUTO_ONCE:-}" ]; then wait; return 0; fi
    fi
    sleep 30
  done
}

paused="" made="" helper="" replacing=""
unpause() { [ -z "$paused" ] || docker unpause "$paused" >/dev/null 2>&1; paused=""; rm -f -- "$state/paused"; }
holds() {
  local a b k
  a="$(realpath -m -- "$1")"; b="$(realpath -m -- "$2")"; k="$(stat -Lc %d:%i -- "$a" 2>/dev/null)"
  while :; do
    if [ "$a" = "$b" ] || { [ -n "$k" ] && [ "$(stat -Lc %d:%i -- "$b" 2>/dev/null)" = "$k" ]; }; then return 0; fi
    [ "$b" != / ] || return 1
    b="$(dirname -- "$b")"
  done
}
mixed() {
  local name="$1" src b; shift
  for src in "$@"; do
    [[ "$src" == /* ]] || continue
    if holds "$src" "${set[dir]}"; then return 0; fi
    for b in "$name" "${backups[@]}"; do if holds "$src" "${set[dir]}/$b" || holds "${set[dir]}/$b" "$src"; then return 0; fi; done
  done
  return 1
}
mounts_of() { jq -r --arg s "$sep" '.Mounts[] | select(.Type != "tmpfs" and (.Destination | endswith(".sock") | not)) | [.Destination, (.RW | tostring), .Name // .Source, .Source // ""] | join($s)' <<< "$1"; }
half_of() { awk -F '\t' -v n="$1" '$1 == n { print $2; exit }' "$state/half" 2>/dev/null; }
half_set() { [ -n "$(half_of "$1")" ] || printf '%s\t%s\n' "$1" "$2" >> "$state/half"; }
half_clear() { [ ! -f "$state/half" ] || { awk -F '\t' -v n="$1" '$1 != n' "$state/half" > "$state/half.new" && mv -f -- "$state/half.new" "$state/half"; }; }
leftovers() {
  local name safe
  if [ -s "$state/paused" ]; then paused="$(cat "$state/paused")"; ! running || unpause; fi
  [ -s "$state/replacing" ] || return 0
  IFS=$'\t' read -r name safe < "$state/replacing"
  rm -f -- "$state/replacing"
  half_set "$name" "$safe"; note restorehalf "$name" "$safe" critical
}
backup_one() {
  local name="$1" prune="${2:-1}" dest stamp part file m pack=(gzip) ext=gz n=0 bad="" old j rw id src mounts=() sources=() half
  no_backup() { note backupfail "$name" "$1" critical; }
  j="$(info "$name")" || { no_backup "$(why gone)"; return 1; }
  [ -d "${set[dir]}" ] && [ -w "${set[dir]}" ] || { no_backup "${set[dir]}"; return 1; }
  while IFS="$sep" read -r m rw id src; do mounts+=("$m"); sources+=("$src"); done < <(mounts_of "$j")
  if mixed "$name" "${sources[@]}"; then no_backup "$(why inside)"; return 1; fi
  half="$(half_of "$name")"
  if [ "$prune" != 0 ] && [ -n "$half" ] && [ "$(pick .State.Status "$j")" != running ]; then no_backup "$(why half)"; return 1; fi
  if command -v zstd >/dev/null 2>&1; then pack=(zstd -q -T1) ext=zst; fi
  stamp="$(date +%Y%m%d-%H%M%S)"; dest="${set[dir]}/$name"; part="$dest/.part"
  while [ -e "$dest/$stamp" ]; do sleep 1; stamp="$(date +%Y%m%d-%H%M%S)"; done
  mkdir -p "$dest" && rm -rf -- "${dest:?}/.part" && mkdir "$part" || { no_backup "$dest"; return 1; }
  if [ "$(pick .State.Status "$j")" = running ]; then printf '%s' "$name" > "$state/paused"; docker pause "$name" >/dev/null 2>&1 && paused="$name"; fi
  for m in "${mounts[@]}"; do
    n=$((n + 1))
    file="$part/$(slug "$m").tar.$ext"
    [ ! -e "$file" ] || { bad="$m"; break; }
    docker cp "$name:$m" - 2> "$state/err" | "${pack[@]}" > "$file" || { bad="$m: $(tail -n 1 "$state/err")"; break; }
  done
  unpause
  if [ -n "$bad" ] || [ "$n" = 0 ]; then
    rm -rf -- "${dest:?}/.part"; rmdir -- "$dest" 2>/dev/null
    no_backup "${bad:-$(why empty)}"; return 1
  fi
  mv -- "$part" "$dest/$stamp" || { no_backup "$dest"; return 1; }
  made="$stamp"
  if [ "$prune" = 0 ]; then return 0; fi
  while IFS= read -r old; do if [ "$dest/$old" != "$half" ]; then rm -rf -- "${dest:?}/${old:?}"; fi; done < <(
    find "$dest" -mindepth 1 -maxdepth 1 -type d -regextype posix-extended -regex '.*/[0-9]{8}-[0-9]{6}' -printf '%f\n' | sort -r | tail -n +"$((${set[keep]:-7} + 1))")
  note backup "$name" "$stamp"
}

archive_of() {
  local f
  for f in "$1/$(slug "$2").tar.zst" "$1/$(slug "$2").tar.gz"; do if [ -f "$f" ]; then printf '%s' "$f"; return 0; fi; done
  return 1
}
unpack() { case "$1" in *.zst) zstd -q -dc -- "$1" ;; *) gzip -dc -- "$1" ;; esac; }
in_volumes() {
  docker run --rm -i --network none --user 0 --read-only --cap-drop ALL --cap-add DAC_OVERRIDE --cap-add FOWNER --security-opt no-new-privileges \
    --label hoangducdt.helper=1 --volumes-from "$1" --entrypoint sh "$2" -c "$3" sh "${@:4}"
}
put_back() {
  local name="$1" image="$2" from="$3" m f
  shift 3
  in_volumes "$name" "$image" 'for d; do [ ! -d "$d" ] || find "$d" -mindepth 1 -delete || exit 1; done' "$@" < /dev/null > /dev/null 2> "$state/err" || return 1
  for m in "$@"; do
    f="$(archive_of "$from" "$m")" || return 1
    case "$(unpack "$f" | tar -tf - 2>/dev/null | head -n 1)" in
      ""|*/) unpack "$f" | docker cp -a - "$helper:$(dirname -- "$m")" > /dev/null 2> "$state/err" || return 1 ;;
      *)     unpack "$f" | tar -xOf - | in_volumes "$name" "$image" 'cat > "$1"' "$m" > /dev/null 2> "$state/err" || return 1 ;;
    esac
  done
}
can_put_back() {
  local name="$1" image="$2" m; shift 2
  helper="$(docker create --network none --label hoangducdt.helper=1 --volumes-from "$name" --entrypoint sh "$image" 2> "$state/err")" || return 1
  in_volumes "$name" "$image" 'for d; do if [ -d "$d" ]; then : > "$d/.hoangducdt-try" && rm -f "$d/.hoangducdt-try" || exit 1; else [ -w "$d" ] || exit 1; fi; done' "$@" < /dev/null > /dev/null 2> "$state/err" || return 1
  for m in "$@"; do tar -cf - -T /dev/null | docker cp -a - "$helper:$(dirname -- "$m")" > /dev/null 2> "$state/err" || return 1; done
}
swapped() { replacing=""; rm -f -- "$state/replacing"; }
restore_one() {
  local name="$1" from="${set[dir]:-}/$1/$2" j st image dest rw src id m o f mounts=() ids=() sources=() all=() was="" ps=() safe
  no() { note restorefail "$name" "$1" critical; return 1; }
  j="$(info "$name")" || { no "$(why gone)"; return 1; }
  st="$(pick .State.Status "$j")"; image="$(pick .Image "$j")"
  [ -d "$from" ] || { no "$from"; return 1; }
  while IFS="$sep" read -r dest rw id src; do
    if [ "$rw" != true ] || ! f="$(archive_of "$from" "$dest")"; then continue; fi
    unpack "$f" > /dev/null 2>&1 || { no "$(why broken)"; return 1; }
    mounts+=("$dest"); ids+=("$id"); sources+=("$src")
  done < <(mounts_of "$j")
  [ ${#mounts[@]} -gt 0 ] || { no "$(why empty)"; return 1; }
  if mixed "$name" "${sources[@]}"; then no "$(why inside)"; return 1; fi
  mapfile -t all < <(pick '.Mounts[].Destination' "$j")
  for m in "${mounts[@]}"; do for o in "${all[@]}"; do case "$o" in "$m"/*) no "$(why nested)"; return 1 ;; esac; done; done
  in_volumes "$name" "$image" 'command -v find && command -v cat' < /dev/null > /dev/null 2>&1 || { no "$(why shell)"; return 1; }
  mapfile -t ps < <(docker ps -q --no-trunc)
  while IFS="$sep" read -r o id; do
    [ "$o" != "$name" ] || continue
    for m in "${ids[@]}"; do if [ "$id" = "$m" ]; then no "$(why shared) $o"; return 1; fi; done
  done < <([ ${#ps[@]} = 0 ] || docker inspect --type container "${ps[@]}" 2>/dev/null | jq -r --arg s "$sep" '.[] | (.Name | ltrimstr("/")) as $n | .Mounts[] | [$n, .Name // .Source] | join($s)')
  can_put_back "$name" "$image" "${mounts[@]}" || { no "$(why write)"; return 1; }
  case "$st" in running|paused|restarting) was=1 ;; esac
  resume() { [ -z "$was" ] || docker start "$name" > /dev/null 2> "$state/err"; }
  if [ -n "$was" ] && ! docker stop "$name" > /dev/null 2> "$state/err"; then no "$(tail -n 1 "$state/err")"; return 1; fi
  made=""
  if ! backup_one "$name" 0; then resume; no "$(why safety)"; return 1; fi
  safe="${set[dir]}/$name/$made"; replacing="$name"
  printf '%s\t%s\n' "$name" "$safe" > "$state/replacing"
  if put_back "$name" "$image" "$from" "${mounts[@]}"; then
    if resume; then swapped; half_clear "$name"; note restored "$name" "$2"; return 0; fi
  fi
  m="$(tail -n 1 "$state/err")"
  if put_back "$name" "$image" "$safe" "${mounts[@]}"; then swapped; resume; note restoreback "$name" "$m" critical
  else leftovers; replacing=""; fi
  return 1
}
restore_end() {
  unpause
  [ -z "$helper" ] || docker rm -f "$helper" > /dev/null 2>&1
  [ -z "$replacing" ] || leftovers
  rm -f -- "$state/restoring"
}
cmd_restore() {
  [[ "$1" =~ ^[A-Za-z0-9][A-Za-z0-9_.-]*$ && "$2" =~ ^[0-9]{8}-[0-9]{6}$ ]] || { usage >&2; exit 64; }
  load "$conf"; umask 077; mkdir -p "$state"
  exec 9> "$state/.lock"; flock -w 5 9 || { note restorefail "$1" "$(why busy)" critical; exit 1; }
  running || { note restorefail "$1" "$(why stopped)" critical; exit 1; }
  leftovers
  printf '%s' "$1" > "$state/restoring"
  trap restore_end EXIT
  trap 'exit 143' TERM INT HUP
  restore_one "$1" "$2"
}

remote_digest() {
  curl -fsS -m 30 --unix-socket "$sock" "http://localhost/distribution/$1/json" 2>/dev/null \
    | grep -o '"Descriptor":{[^}]*}' | grep -o 'sha256:[0-9a-f]\{64\}' | head -n 1
}
known() { grep -qsxF "$1" "$state/$2"; }
remember() { { tail -n 499 "$state/$2" 2>/dev/null; printf '%s\n' "$1"; } > "$state/$2.new" && mv -f -- "$state/$2.new" "$state/$2"; }

healthy() {
  local waited=0 limit=$wait_max calm=0 bad only_slow seen="" now id ids j n
  while :; do
    bad="" only_slow=1 now="" ids=()
    for s in "$@"; do
      mapfile -t -O "${#ids[@]}" ids < <("${compose[@]}" ps -q "$s" 2>/dev/null)
    done
    [ ${#ids[@]} -ge $# ] || { bad=1 only_slow=""; }
    for id in "${ids[@]}"; do
      j="$(info "$id")" || { bad=1 only_slow=""; continue; }
      case "$(pick '.State.Status + " " + (.State.Health.Status // "")' "$j")" in
        "running "|"running healthy") ;;
        "running starting") bad=1 ;;
        *) bad=1 only_slow="" ;;
      esac
      now+="$(pick '"\(.State.StartedAt) \(.RestartCount)"' "$j");"
      n="$(pick '.Config.Healthcheck // {} | if .Test == ["NONE"] or . == {} then 0 else ((.StartPeriod // 0) + (if (.Interval // 0) == 0 then 30e9 else .Interval end) * (if (.Retries // 0) == 0 then 3 else .Retries end)) / 1e9 + 10 | floor end' "$j")"
      if [ "$n" -gt "$limit" ]; then limit=$((n > 1800 ? 1800 : n)); fi
    done
    if [ "$now" != "$seen" ]; then seen="$now" calm=$waited; fi
    if [ -z "$bad" ] && [ $((waited - calm)) -ge "$steady" ]; then return 0; fi
    if [ "$waited" -ge "$limit" ]; then [ -n "$bad" ] && [ -n "$only_slow" ] && [ $((waited - calm)) -ge "$steady" ]; return; fi
    sleep "$wait_step"; waited=$((waited + (wait_step > 0 ? wait_step : 1)))
  done
}
update_stack() {
  local project="$1" dir="$2" files="$3" envs="$4" f e s name i kept=() services=() refs=() digests=() images=() d
  shift 4
  while [ $# -gt 0 ]; do services+=("$1"); refs+=("$2"); digests+=("$3"); images+=("$4"); shift 4; done
  fail() { note updatefail "$project" "$1" critical; }
  cd -- "$dir" 2>/dev/null || { fail "$dir"; return 1; }
  compose=(docker compose -p "$project" --project-directory "$dir")
  IFS=, read -ra e <<< "$envs"
  for s in "${e[@]}"; do [ -f "$s" ] || { fail "$(why envgone) $s"; return 1; }; compose+=(--env-file "$s"); done
  IFS=, read -ra f <<< "$files"
  for s in "${f[@]}"; do compose+=(-f "$s"); done
  "${compose[@]}" config -q 2> "$state/err" || { fail "$(tail -n 1 "$state/err")"; return 1; }
  s="$(sed -nE 's/.*\\?"([A-Za-z_][A-Za-z0-9_]*)\\?" variable is not set.*/\1/p' "$state/err" | sort -u | paste -sd ' ')"
  [ -z "$s" ] || { fail "$(why unset) $s"; return 1; }
  for i in "${!refs[@]}"; do
    name="hoangducdt-previous:$(printf '%s' "$project ${refs[i]}" | md5sum | cut -c1-16)"
    docker tag "${images[i]}" "$name" 2>/dev/null || { fail "${refs[i]}"; return 1; }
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
  for d in "${digests[@]}"; do remember "$project $d" skip; done
  back
  if "${compose[@]}" up -d --pull never --no-deps "${services[@]}" 2> "$state/err"; then note rolledback "$project" "${services[*]}" critical
  else fail "$(tail -n 1 "$state/err")"; fi
  drop
}
check_images() {
  local ids name ref image project service dir files envs digest here auto u key parts where
  declare -A digest_of=() stack=() place=()
  mapfile -t ids < <(docker ps -q --no-trunc)
  [ -n "${ids[*]}" ] || return 0
  while IFS="$sep" read -r name ref image project service dir files envs; do
    case "$ref" in ""|sha256:*|*@sha256:*) continue ;; esac
    if [ -z "${digest_of[$ref]+x}" ]; then digest_of[$ref]="$(remote_digest "$ref")"; fi
    digest="${digest_of[$ref]}"
    [ -n "$digest" ] || continue
    here="$(docker image inspect --format '{{range .RepoDigests}}{{println .}}{{end}}' "$image" 2>/dev/null)"
    case "$here" in *"@$digest"*) continue ;; esac
    auto=""
    for u in "${updates[@]}"; do if [ -n "$project" ] && [[ "$dir" == /* ]] && { [ "$u" = "$dir" ] || [ "$u" = "$(dirname -- "${files%%,*}")" ]; }; then auto=1; fi; done
    if [ -n "$auto" ] && ! known "$project $digest" skip; then
      case "$sep${stack[$project]:-}" in *"$sep$service$sep$ref$sep"*) ;; *) stack[$project]+="$service$sep$ref$sep$digest$sep$image$sep" ;; esac
      place[$project]="$dir$sep$files$sep$envs"
    elif [ -n "${set[check]:-}" ] && ! known "$name $digest" seen; then
      remember "$name $digest" seen; note newimage "$name" "$ref"
    fi
  done < <(docker inspect --type container "${ids[@]}" 2>/dev/null | jq -r --arg s "$sep" '.[] | (.Config.Labels // {}) as $l | "com.docker.compose." as $c
      | [(.Name | ltrimstr("/")), .Config.Image, .Image, $l[$c + "project"], $l[$c + "service"], $l[$c + "project.working_dir"], $l[$c + "project.config_files"], $l[$c + "project.environment_file"]]
      | map((. // "") | gsub("[\\x00-\\x1f]"; " ")) | join($s)')
  for key in "${!stack[@]}"; do
    IFS="$sep" read -ra parts <<< "${stack[$key]}"; IFS="$sep" read -ra where <<< "${place[$key]}"
    ( update_stack "$key" "${where[0]}" "${where[1]:-}" "${where[2]:-}" "${parts[@]}" )
  done
}
cmd_daily() {
  local b i
  load "$conf"; umask 077; mkdir -p "$state"
  exec 9> "$state/.lock"; flock -n 9 || return 0
  for ((i = 0; i < late; i++)); do if running; then break; fi; sleep 10; done
  if ! running; then
    if [ "$(tail -n 1 "$state/log" 2>/dev/null | cut -f2)" = skipped ]; then msg[skipped]=""; fi
    note skipped docker "$(why stopped)"
    return 0
  fi
  leftovers
  trap unpause EXIT
  trap 'exit 143' TERM INT HUP
  if [ -n "${set[dir]:-}" ]; then for b in "${backups[@]}"; do backup_one "$b" || true; done; fi
  if [ -n "${set[check]:-}" ] || [ ${#updates[@]} -gt 0 ]; then check_images; fi
  date +%s > "$state/last"
}
cmd_status() {
  echo "watch=$(systemctl --user is-active sell-docker-watch.service 2>/dev/null)"
  echo "daily=$(systemctl --user is-active sell-docker-daily.service 2>/dev/null)"
  echo "timer=$(systemctl --user is-active sell-docker-daily.timer 2>/dev/null)"
  echo "linger=$(loginctl show-user "$(id -un)" -p Linger --value 2>/dev/null)"
  echo "last=$(cat "$state/last" 2>/dev/null)"
  [ ! -f "$conf" ] || load "$conf"
  if [ -f "$state/restoring" ] || [ -f "$state/replacing" ]; then
    if flock -n 7; then leftovers; rm -f -- "$state/restoring"
    else echo "restoring=$(cat "$state/restoring" 2>/dev/null)"; fi 7> "$state/.lock"
  fi
  echo "@@backups"
  [ -z "${set[dir]:-}" ] || find "${set[dir]}" -mindepth 3 -maxdepth 3 -type f -name '*.tar.*' -printf '%P\t%s\n' 2>/dev/null
  echo "@@log"; tail -n 30 "$state/log" 2>/dev/null
  return 0
}

case "${1:-}" in
  apply) cmd_apply ;;
  watch) cmd_watch ;;
  daily) cmd_daily ;;
  restore) [ $# = 3 ] || { usage >&2; exit 64; }; cmd_restore "$2" "$3" ;;
  status) cmd_status ;;
  remove) cmd_remove ;;
  *) usage; [ "${1:-}" = --help ] || exit 64 ;;
esac
