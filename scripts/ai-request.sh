#!/usr/bin/env bash
# ai-request.sh <provider> <url> <auth-header|""> <auth-prefix> [extra headers...]
# Reads the JSON body on stdin and streams the HTTP response to stdout.
# The API key is read from the keyring (secret-tool) and handed to curl through a
# process-substitution file, so it never appears in any process's argv.
set -uo pipefail
p="$1"; url="$2"; h="$3"; pre="$4"; shift 4
extra=()
for x in "$@"; do extra+=(-H "$x"); done
if [ -n "$h" ]; then
  # the key only over https, or plain http to this machine (a local model server)
  # (exact hosts: "http://localhost:@evil.com/" must not pass)
  if ! [[ "$url" =~ ^https:// || "$url" =~ ^http://(localhost|127\.0\.0\.1|\[::1\])(:[0-9]+)?(/|$) ]]; then
    printf '{"error":"Không gửi API key qua kết nối không mã hoá (%s) — dùng https://"}\n' "$url"; exit 4
  fi
  k=$(secret-tool lookup service sell-ai provider "$p" 2>/dev/null)
  if [ -z "$k" ]; then
    printf '{"error":"Chưa có API key cho %s — đặt trong Cài đặt → Trợ lý AI"}\n' "$p"
    exit 3
  fi
  exec curl -sN --fail-with-body --max-time 600 -X POST "$url" -H 'Content-Type: application/json' "${extra[@]}" \
    -H @<(printf '%s: %s%s\n' "$h" "$pre" "$k") --data-binary @-
else
  exec curl -sN --fail-with-body --max-time 600 -X POST "$url" -H 'Content-Type: application/json' "${extra[@]}" --data-binary @-
fi
