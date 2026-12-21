#!/usr/bin/env bash
set -o pipefail
cd "$(dirname "$0")/.." || exit 1
QMLLINT=${QMLLINT:-/usr/lib/qt6/bin/qmllint}
[ -x "$QMLLINT" ] || { echo "lint.sh: không có qmllint ($QMLLINT) — cài qt6-declarative hoặc đặt QMLLINT=<đường dẫn>" >&2; exit 2; }
raw=$(find . -name '*.qml' -not -path './.superpowers/*' -not -path './temp/*' -print0 | xargs -0 "$QMLLINT" 2>&1)
rc=$?
if [ "$rc" -ne 0 ] && { [ "$rc" -ne 123 ] || ! grep -qE '^(Error|Warning)' < <(printf '%s\n' "$raw"); }; then
  echo "lint.sh: qmllint chạy lỗi (mã $rc):" >&2; printf '%s\n' "$raw" | tail -n 5 >&2; exit 2
fi
out=$(printf '%s\n' "$raw" | grep -E '^(Error|Warning)' \
  | grep -vE '\[(import|unqualified|missing-property|unresolved-type|missing-type|unresolved-alias|incompatible-type|use-proper-function|restricted-type|non-list-property|prefix|signal-handler-parameters|uncreatable-type|duplicated-name|alias-cycle|attached-property-reuse|required)\]' \
  | grep -vE 'Type .* not declared as singleton'
  for s in "${PIPESTATUS[@]}"; do [ "$s" -le 1 ] || echo "@@lint-filter-failed"; done)
case "$out" in *@@lint-filter-failed*) echo "lint.sh: bước lọc kết quả qmllint lỗi" >&2; exit 2 ;; esac
if [ -n "$out" ]; then echo "$out"; exit 1; fi
echo "qmllint: OK"
