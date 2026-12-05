#!/usr/bin/env bash
# ai-files.sh list <dir>          → relative file paths (for @ completion)
# ai-files.sh read <dir> <relpath> → file content (text only, ≤ 200 KB, must stay inside <dir>)
set -uo pipefail
cmd="${1:-}"; dir="${2:-}"
[ -d "$dir" ] || exit 2
root=$(realpath -e -- "$dir") || exit 2
case "$cmd" in
  list)
    cd -- "$root" || exit 2
    find . -maxdepth 5 \( -name .git -o -name node_modules -o -name target -o -name build -o -name dist \
        -o -name .cache -o -name __pycache__ -o -name .venv -o -name temp \) -prune -o -type f -print 2>/dev/null \
      | sed 's|^\./||' | head -n 3000 ;;
  read)
    rel="${3:-}"
    f=$(realpath -e -- "$root/$rel" 2>/dev/null) || { echo "SELL_AI_FILE_ERROR: không tìm thấy"; exit 1; }
    case "$f" in "$root"/*) ;; *) echo "SELL_AI_FILE_ERROR: ngoài thư mục làm việc"; exit 1 ;; esac
    [ -f "$f" ] || { echo "SELL_AI_FILE_ERROR: không phải file"; exit 1; }
    size=$(stat -c %s -- "$f")
    [ "$size" -le 204800 ] || { echo "SELL_AI_FILE_ERROR: file quá lớn ($size byte)"; exit 1; }
    grep -Iq "" -- "$f" || [ "$size" -eq 0 ] || { echo "SELL_AI_FILE_ERROR: file nhị phân"; exit 1; }
    head -c 204800 -- "$f" ;;
  *) exit 2 ;;
esac
