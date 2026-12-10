#!/usr/bin/env bash
# Kiểm tra cú pháp QML. Bỏ qua cảnh báo import/type (khi máy dev chưa có module Quickshell).
cd "$(dirname "$0")/.." || exit 1
out=$(find . -name '*.qml' -not -path './.superpowers/*' -not -path './temp/*' -print0 | xargs -0 /usr/lib/qt6/bin/qmllint 2>&1 \
  | grep -E '^(Error|Warning)' \
  | grep -vE '\[(import|unqualified|missing-property|unresolved-type|missing-type|unresolved-alias|incompatible-type|use-proper-function|restricted-type|non-list-property|prefix|signal-handler-parameters|uncreatable-type|duplicated-name|alias-cycle|attached-property-reuse|required)\]' \
  | grep -vE 'Type .* not declared as singleton')
if [ -n "$out" ]; then echo "$out"; exit 1; fi
echo "qmllint: OK"
