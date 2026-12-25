#!/usr/bin/env bash
set -euo pipefail
usage() {
  cat <<'TXT'
docker-stack.sh: the compose stacks of the Docker tab, run as the user.
  find <folder>                       the compose file of a folder (its name), "" when there is none
  list [<folder>...]                  @@found <folder>TAB<file> for each, then "docker compose ls"
  run <action> <folder> <project> [<file>...]
                                      action: up stop restart down update build
                                      project "" and no file: as "docker compose" does in that folder
  read <folder> <name>                md5 (or none), then the file
  write <folder> <name> <md5>         checks the text on stdin with compose, keeps a backup, writes it
<name>: a .yml / .yaml file or .env, in the folder itself.
TXT
}
fail() { echo "docker-stack: [$1] $2" >&2; exit "${3:-1}"; }
folder() {
  case "$1" in /*) ;; *) fail folder "not an absolute path: $1" ;; esac
  [ -d "$1" ] || fail folder "no such folder: $1"
}
compose_file() {
  local n
  for n in compose.yaml compose.yml docker-compose.yml docker-compose.yaml; do
    if [ -f "$1/$n" ]; then printf '%s' "$n"; return 0; fi
  done
}
file_name() {
  [[ "$1" =~ ^[A-Za-z0-9_][A-Za-z0-9._-]*\.ya?ml$ || "$1" = .env ]] || fail name "not a compose file or .env: $1"
}
sum_of() { if [ -f "$1" ]; then md5sum < "$1" | cut -d' ' -f1; else echo none; fi; }

have_compose() { docker compose version > /dev/null 2>&1 || fail compose "the compose plugin of docker is missing"; }
label=com.docker.compose.project
sep=$'\x1f'
memory="${XDG_STATE_HOME:-$HOME/.local/state}/hoangducdt/compose-launch"
l_project="" l_dir="" l_files="" l_envs=""
launched() {
  local id
  id="$(docker ps -aq --no-trunc --filter "$1" 2>/dev/null | head -n 1)" || true
  [ -n "$id" ] || return 0
  IFS="$sep" read -r l_project l_dir l_files l_envs < <(docker inspect "$id" 2>/dev/null \
    | jq -r --arg s "$sep" --arg l "$label" '.[0].Config.Labels | [.[$l], .[$l + ".working_dir"], .[$l + ".config_files"], .[$l + ".environment_file"]] | map((. // "") | gsub("[\\x00-\\x1f]"; " ")) | join($s)') || true
  case "$l_dir" in /*) ;; *) l_dir="" l_envs="" ;; esac
}
memory_of() { printf '%s/%s' "$memory" "$(printf '%s' "$1" | md5sum | cut -c1-16)"; }
keep_launch() {
  mkdir -p "$memory" && chmod 700 "$memory" || return 0
  printf '%s\n' "$l_project$sep$l_dir$sep$l_files$sep$l_envs" > "$(memory_of "$1")"
}
recall() {
  local m parts=(); m="$(memory_of "$1")"
  [ -f "$m" ] || return 0
  IFS="$sep" read -r l_project l_dir l_files l_envs < "$m" || true
  IFS=, read -ra parts <<< "$l_files"
  for m in "$l_dir" "${parts[@]}"; do [ -e "$m" ] || { l_project="" l_dir="" l_files="" l_envs=""; return 0; }; done
}

cmd_run() {
  local action="$1" dir="$2" project="$3" f="" files=()
  shift 3
  folder "$dir"; have_compose; cd -- "$dir"
  local c=(docker compose --progress plain) e=()
  if [ -n "$project" ]; then launched "label=$label=$project"; else recall "$dir"; fi
  if [ -z "$project" ] && [ -n "$l_project" ]; then
    project="$l_project"
    IFS=, read -ra files <<< "$l_files"; set -- "${files[@]}"
  fi
  [ -z "$l_dir" ] || keep_launch "$dir"
  [ -z "$project" ] || c+=(-p "$project")
  [ -z "$l_dir" ] || c+=(--project-directory "$l_dir")
  IFS=, read -ra e <<< "$l_envs"
  for f in "${e[@]}"; do
    if [ -f "$f" ]; then c+=(--env-file "$f"); else case "$action" in up|build|update) fail env "$f" ;; esac; fi
  done
  for f in "$@"; do c+=(-f "$f"); done
  case "$action" in stop|down|restart) c+=(--profile '*') ;; esac
  case "$action" in
    up)      exec "${c[@]}" up -d ;;
    stop)    exec "${c[@]}" stop ;;
    restart) exec "${c[@]}" restart ;;
    down)    exec "${c[@]}" down ;;
    build)   exec "${c[@]}" up -d --build ;;
    update)  "${c[@]}" pull --ignore-buildable && exec "${c[@]}" up -d ;;
    *) fail action "unknown action: $action" ;;
  esac
}

cmd_write() {
  local dir="$1" name="$2" expect="$3" real mode=600 bdir main
  folder "$dir"; file_name "$name"; have_compose
  real="$(realpath -m -- "$dir/$name")"
  umask 077
  work="$(mktemp -d)"; check=""; tmp=""
  trap 'rm -rf -- "${work:?}"; [ -z "$check" ] || rm -f -- "$check"; [ -z "$tmp" ] || rm -f -- "$tmp"' EXIT
  cat > "$work/new"
  cd -- "$dir"
  if [ "$name" = .env ]; then
    main="$(compose_file "$dir")"
    [ -z "$main" ] || docker compose --env-file "$work/new" config -q 2> "$work/err" || fail invalid "$(tail -n 5 "$work/err")" 2
  else
    check="$(mktemp "$dir/.hoangducdt-check.XXXXXX.yml")" || fail write "the folder cannot be written"
    cat "$work/new" > "$check"
    launched "label=$label.config_files=$dir/$name"
    [ -n "$l_dir" ] || recall "$dir"
    local c=(docker compose --project-directory "${l_dir:-$dir}") e=() err
    IFS=, read -ra e <<< "$l_envs"
    for main in "${e[@]}"; do [ ! -f "$main" ] || c+=(--env-file "$main"); done
    if ! "${c[@]}" -f "$check" config -q 2> "$work/err"; then
      err="$(tail -n 5 "$work/err")"; err="${err//"$check"/"$name"}"
      fail invalid "${err//"${check##*/}"/"$name"}" 2
    fi
  fi
  bdir="${XDG_STATE_HOME:-$HOME/.local/state}/hoangducdt/compose-backups"
  mkdir -p "$bdir"; chmod 700 "$bdir"
  exec 9> "$bdir/.lock"
  flock -w 10 9 || fail busy "the file is being written"
  [ "$(sum_of "$real")" = "$expect" ] || fail conflict "the file changed since it was read" 3
  if [ -f "$real" ]; then
    mode="$(stat -c %a -- "$real")"
    local key; key="$(printf '%s' "$real" | md5sum | cut -c1-12)-${name#.}"
    cp -- "$real" "$bdir/$key-$(date +%Y%m%d-%H%M%S)-$$"
    { ls -1t -- "$bdir/$key-"* | tail -n +31 | while IFS= read -r old; do rm -f -- "$old"; done; } || true
  elif [ "$name" != .env ]; then mode=644; fi
  tmp="$(mktemp "$(dirname -- "$real")/.hoangducdt-new.XXXXXX")" || fail write "the folder cannot be written"
  cat "$work/new" > "$tmp" && chmod "$mode" -- "$tmp" && mv -f -- "$tmp" "$real" || fail write "the file was left as it was"
  tmp=""
  sum_of "$real"
}

case "${1:-}" in
  find)  [ $# = 2 ] || { usage >&2; exit 64; }; folder "$2"; compose_file "$2" ;;
  list)
    shift
    for d in "$@"; do
      if [ -d "$d" ]; then printf '@@found %s\t%s\n' "$d" "$(compose_file "$d")"; else printf '@@found %s\t\n' "$d"; fi
    done
    echo "@@ls"; docker compose ls -a --format json 2>/dev/null || true ;;
  run)   [ $# -ge 4 ] || { usage >&2; exit 64; }; shift; cmd_run "$@" ;;
  read)
    [ $# = 3 ] || { usage >&2; exit 64; }
    folder "$2"; file_name "$3"
    [ ! -f "$2/$3" ] || [ "$(stat -Lc %s -- "$2/$3")" -le 1048576 ] || fail big "the file is over 1 MB"
    sum_of "$2/$3"
    if [ -f "$2/$3" ]; then cat -- "$2/$3"; fi ;;
  write) [ $# = 4 ] || { usage >&2; exit 64; }; cmd_write "$2" "$3" "$4" ;;
  *) usage; [ "${1:-}" = --help ] || exit 64 ;;
esac
