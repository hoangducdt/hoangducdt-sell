#!/usr/bin/env bash
# 6.161: ask an AI CLI for its usage limits without a session of its own (no model call, no token read here):
#   ai-usage-probe.sh claude   `claude -p /usage` (JSON; its "result" is the /usage text) — no settings
#                              sources (no hooks, plugins of the user), no session saved
#   ai-usage-probe.sh codex    `codex app-server` → account/rateLimits/read (the JSON-RPC answer line)
# Prints nothing when the tool is missing, signed out, too old or slow (lib/aiusage.js reads the output).
set -u
cd "${XDG_RUNTIME_DIR:-/tmp}" 2>/dev/null || cd / || exit 0

case "${1:-}" in
    claude)
        command -v claude >/dev/null || exit 0
        exec timeout 60 claude -p /usage --output-format json --no-session-persistence --setting-sources '' 2>/dev/null ;;
    codex)
        command -v codex >/dev/null || exit 0
        coproc CX { exec timeout 30 codex app-server 2>/dev/null; }
        printf '%s\n' '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"clientInfo":{"name":"hoangducdt-sell","version":"1"}}}' \
            '{"jsonrpc":"2.0","method":"initialized"}' \
            '{"jsonrpc":"2.0","id":2,"method":"account/rateLimits/read"}' >&"${CX[1]}" || exit 0
        while IFS= read -r -t 30 line <&"${CX[0]}"; do
            case "$line" in
                *'"id":2,'*) printf '%s\n' "$line"; break ;;
            esac
        done
        kill "$CX_PID" 2>/dev/null
        exit 0 ;;
    *) echo "dùng: ai-usage-probe.sh claude|codex" >&2; exit 1 ;;
esac
