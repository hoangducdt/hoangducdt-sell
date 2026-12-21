#!/usr/bin/env bash
cli=${1:?cli}; shift
if ! command -v "$cli" >/dev/null 2>&1; then
    printf '{"type":"error","message":"%s chưa được cài (không thấy lệnh %s trong PATH)"}\n' "$cli" "$cli"
    exit 127
fi
exec "$cli" "$@"
