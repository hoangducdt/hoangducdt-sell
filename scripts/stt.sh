#!/usr/bin/env bash
set -euo pipefail
engine="$1"; wav="$2"; lang="${3:-auto}"; out="$wav.out"; pid=""
[[ "$lang" =~ ^[a-z]{2,3}$ ]] || lang=auto
trap 'rm -f -- "$wav" "$out"' EXIT
trap '[ -z "$pid" ] || kill "$pid" 2>/dev/null; exit 143' TERM INT HUP
umask 077
run() {
  "$@" > "$out" & pid=$!
  local rc=0; wait "$pid" || rc=$?
  pid=""; return "$rc"
}
case "$engine" in
  local)
    model="$4"
    bin=$(command -v whisper-cli || command -v whisper-cpp || true)
    [ -n "$bin" ] || { echo "Chưa cài whisper-cpp (sudo pacman -S whisper-cpp)" >&2; exit 3; }
    [ -f "$model" ] || { echo "Chưa có model: $model" >&2; exit 4; }
    run "$bin" -m "$model" -f "$wav" -l "$lang" -nt -np 2>/dev/null
    sed 's/^[[:space:]]*//; s/\[BLANK_AUDIO\]//g' "$out" | tr '\n' ' ' | sed 's/[[:space:]]*$//'
    ;;
  openai)
    key=$(secret-tool lookup service sell-ai provider openai 2>/dev/null || true)
    [ -n "$key" ] || { echo "Chưa lưu API key OpenAI (Cài đặt → Trợ lý AI)" >&2; exit 5; }
    args=(-F model=whisper-1 -F "file=@$wav")
    [ "$lang" != auto ] && args+=(--form-string "language=$lang")
    run curl -sS --max-time 60 https://api.openai.com/v1/audio/transcriptions -H @<(printf 'Authorization: Bearer %s\n' "$key") "${args[@]}"
    python3 -Ic 'import json,sys; d=json.load(sys.stdin); print(d.get("text") or ""); sys.exit(0 if "text" in d else 6)' < "$out"
    ;;
  *) echo "engine?" >&2; exit 1 ;;
esac
