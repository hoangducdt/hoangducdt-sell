#!/usr/bin/env bash
# ai-cli.sh <cli> [args…] — runs a coding-agent CLI (claude / codex / agy) for the AI panel; the prompt
# comes on stdin. A missing CLI answers with one JSON error line (the panel shows it).
cli=${1:?cli}; shift
if ! command -v "$cli" >/dev/null 2>&1; then
    printf '{"type":"error","message":"%s chưa được cài (không thấy lệnh %s trong PATH)"}\n' "$cli" "$cli"
    exit 127
fi
exec "$cli" "$@"
