#!/usr/bin/env bash
# Kiểm tra cú pháp QML. Bỏ qua cảnh báo import/type (khi máy dev chưa có module Quickshell).
# Không có qmllint, hay qmllint chạy lỗi mà không báo gì → thoát 2, không bao giờ "OK" (audit 7 R1#H1).
# QMLLINT=<đường dẫn> dùng qmllint khác (vd của PySide6).
set -o pipefail
cd "$(dirname "$0")/.." || exit 1
QMLLINT=${QMLLINT:-/usr/lib/qt6/bin/qmllint}
[ -x "$QMLLINT" ] || { echo "lint.sh: không có qmllint ($QMLLINT) — cài qt6-declarative hoặc đặt QMLLINT=<đường dẫn>" >&2; exit 2; }
raw=$(find . -name '*.qml' -not -path './.superpowers/*' -not -path './temp/*' -print0 | xargs -0 "$QMLLINT" 2>&1)
rc=$?
# (xargs: 123 = qmllint thoát khác 0 — có cảnh báo, kể cả loại bỏ qua bên dưới; còn lại là lỗi chạy)
# (pipes, not here-strings: one that could not be written — no room for its temporary file — gave an empty
# filter and a false OK; a filter step failing is a failure, not "nothing found" — audit 6.160.8 R3-M4)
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
