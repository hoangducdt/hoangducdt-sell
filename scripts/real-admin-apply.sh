#!/usr/bin/env bash
set -uo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"
inst="${1:-$HOME/.local/share/hoangducdt-sell}"
log="${2:-$HOME/.local/state/hoangducdt/real-admin-apply.log}"
mkdir -p -- "$(dirname "$log")"
echo "Hoàng Đức Sell: cài helper root + polkit từ $inst ($(git -C "$inst" log --oneline -1 2>/dev/null))"
echo "Chỉ phần cần quyền quản trị: --groups none --no-services (không thêm gói tuỳ chọn, không bật dịch vụ)."
echo "Nhật ký: $log"
read -r -p "Nhấn Enter để bắt đầu (sudo sẽ hỏi mật khẩu một lần), Ctrl+C để huỷ… " _
{
    echo "== $(date -Is) apply $(git -C "$inst" rev-parse HEAD 2>/dev/null)"
    bash "$inst/scripts/install.sh" --groups none --no-services
    echo "== install exit $?"
    bash "$here/scripts/real-admin-check.sh" "$inst"
    echo "== check exit $?"
} 2>&1 | tee -a "$log"
read -r -p "Xong. Nhấn Enter để đóng cửa sổ… " _
