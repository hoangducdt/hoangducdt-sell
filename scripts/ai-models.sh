#!/usr/bin/env bash
# ai-models.sh <provider> <url> <auth-header|""> <auth-prefix> [extra headers...]
# GETs the provider's model list. The key comes from the keyring and reaches curl through
# a process-substitution file (never argv), like ai-request.sh.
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
  [ -n "$k" ] || { echo '{}'; exit 3; }
  exec curl -s --fail --max-time 15 "$url" "${extra[@]}" -H @<(printf '%s: %s%s\n' "$h" "$pre" "$k")
else
  exec curl -s --fail --max-time 5 "$url" "${extra[@]}"
fi
