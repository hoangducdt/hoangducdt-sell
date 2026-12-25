#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
sarif=""
[ "${1:-}" = "--sarif" ] && sarif="${2:?--sarif FILE}"

if command -v codeql >/dev/null 2>&1; then cq=(codeql)
elif command -v gh >/dev/null 2>&1 && grep -q 'github/gh-codeql' <<<"$(gh extension list 2>/dev/null)"; then cq=(gh codeql)
else
    echo "CodeQL is not installed: gh extension install github/gh-codeql (then gh codeql version downloads its CLI)" >&2
    exit 2
fi

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/src"
git -C "$root" ls-files -z | (cd "$root" && xargs -0 cp --parents -t "$tmp/src")

"${cq[@]}" database create "$tmp/db" --language=javascript-typescript --source-root="$tmp/src" \
    --overwrite --quiet >&2
"${cq[@]}" database analyze "$tmp/db" codeql/javascript-queries:codeql-suites/javascript-security-and-quality.qls \
    ${CODEQL_RAM:+--ram="$CODEQL_RAM"} ${CODEQL_THREADS:+--threads="$CODEQL_THREADS"} \
    --download --format=sarif-latest --output="$tmp/out.sarif" --quiet >&2
[ -n "$sarif" ] && cp "$tmp/out.sarif" "$sarif"

(cd "$root" && gh api "repos/{owner}/{repo}/code-scanning/alerts?state=dismissed&per_page=100" --paginate \
    --jq '.[] | [.rule.id, .most_recent_instance.location.path] | @tsv') > "$tmp/dismissed" 2>/dev/null \
    || : > "$tmp/dismissed"

(cd "$root" && node - "$tmp/out.sarif" "$tmp/dismissed") <<'JS'
const fs = require("fs");
const s = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const hidden = new Set(fs.readFileSync(process.argv[3], "utf8").split("\n").filter(Boolean));
const out = [];
let skipped = 0;
for (const run of s.runs) for (const r of run.results || []) {
    const l = r.locations?.[0]?.physicalLocation;
    if (hidden.has(r.ruleId + "\t" + l?.artifactLocation?.uri)) { skipped++; continue; }
    out.push(`${l?.artifactLocation?.uri}:${l?.region?.startLine}: ${r.ruleId} — ${r.message.text.split("\n")[0]}`);
}
out.sort().forEach(x => console.log(x));
console.error((out.length ? `${out.length} finding(s)` : "CodeQL: no findings") + (skipped ? ` (${skipped} dismissed on GitHub, not shown)` : ""));
process.exit(out.length ? 1 : 0);
JS
