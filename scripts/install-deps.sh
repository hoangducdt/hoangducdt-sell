#!/usr/bin/env bash
# Lệnh cũ: giờ là scripts/install.sh với mọi nhóm gói, không bật dịch vụ (vẫn liên kết + tự chạy).
exec "$(dirname "$0")/install.sh" --groups all --no-services "$@"
