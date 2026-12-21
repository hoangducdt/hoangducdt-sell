const P = 'umask 077; '
    + 'key() { secret-tool lookup service hoangducdt-sell kind clipboard-key 2>/dev/null; }; '
    + 'gpg_() { gpg --batch --yes --quiet --no-tty --pinentry-mode loopback --no-symkey-cache --passphrase-fd 0 "$@"; }; '
    + 'rundir() { mkdir -p "$2" && chmod 700 "$2"; }; '
    + 'link() { if [ -L "$1" ]; then [ "$(readlink "$1")" = "$2" ] && return 0; rm -f "$1"; fi; '
    + '  if [ -d "$1" ]; then rmdir "$1" 2>/dev/null || return 3; fi; '
    + '  mkdir -p "$(dirname "$1")" && ln -s "$2" "$1"; }; '
    + 'save() { [ -f "$2/.loaded" ] && [ -f "$2/db" ] || return 0; [ "$3" -nt "$2/db" ] && return 0; k=$(key); [ -n "$k" ] || return 2; '
    + '  mkdir -p "$(dirname "$3")" && printf "%s" "$k" | gpg_ --symmetric --cipher-algo AES256 -o "$3.tmp" "$2/db" '
    + '  && chmod 600 "$3.tmp" && mv -f "$3.tmp" "$3"; }; ';

const ENABLE_SH = P
    + 'k=$(key) || k=""; '
    + 'if [ -z "$k" ]; then k=$(head -c 32 /dev/urandom | base64 | tr -d "\\n"); '
    + '  printf "%s" "$k" | secret-tool store --label="Hoàng Đức Sell: clipboard" service hoangducdt-sell kind clipboard-key 2>/dev/null || exit 2; '
    + '  [ "$(key)" = "$k" ] || exit 2; fi; '
    + 'if [ ! -L "$1" ] && [ -d "$1" ]; then for f in "$1"/* "$1"/.[!.]*; do [ -e "$f" ] || continue; '
    + '  [ "$(basename "$f")" = db ] || exit 3; done; fi; '
    + 'rundir "$@" || exit 1; '
    + 'if [ ! -L "$1" ] && [ -f "$1/db" ]; then mv -f "$1/db" "$2/db" || exit 1; fi; '
    + 'link "$@" || exit $?; '
    + ': > "$2/.loaded"; save "$@"';

const LOAD_SH = P
    + 'rundir "$@" || exit 1; '
    + 'if [ ! -f "$2/.loaded" ]; then '
    + '  if [ -f "$3" ]; then k=$(key); [ -n "$k" ] || exit 2; '
    + '    printf "%s" "$k" | gpg_ -d -o "$2/db.new" "$3" 2>/dev/null || { rm -f "$2/db.new"; exit 4; }; '
    + '    mv -f "$2/db.new" "$2/db"; [ -L "$1" ] || rm -f "$1/db"; '
    + '  elif [ ! -L "$1" ] && [ -f "$1/db" ]; then mv -f "$1/db" "$2/db"; fi; '
    + '  : > "$2/.loaded"; fi; '
    + 'link "$@"';

const SAVE_SH = P + 'save "$@"';

const DISCARD_SH = 'rm -f "$3"; secret-tool clear service hoangducdt-sell kind clipboard-key 2>/dev/null; exit 0';

const DISABLE_SH = P
    + 'if [ -L "$1" ]; then rm -f "$1"; fi; '
    + 'mkdir -p "$1" && chmod 700 "$1" || exit 1; '
    + 'if [ -f "$2/.loaded" ] && [ -f "$2/db" ]; then mv -f "$2/db" "$1/db" || exit 1; '
    + 'elif [ -f "$3" ]; then k=$(key); [ -n "$k" ] || exit 2; '
    + '  printf "%s" "$k" | gpg_ -d -o "$1/db.new" "$3" 2>/dev/null || { rm -f "$1/db.new"; exit 4; }; '
    + '  mv -f "$1/db.new" "$1/db"; fi; '
    + 'rm -f "$3" "$2/.loaded"; secret-tool clear service hoangducdt-sell kind clipboard-key 2>/dev/null; exit 0';

function argv(script, cacheDir, runDir, file) { return ["sh", "-c", script, "sh", cacheDir, runDir, file]; }

const ERRORS = {
    1: "Không ghi được tệp lịch sử",
    2: "Không mở được ví khoá của hệ thống: cần một ví khoá (GNOME hoặc KDE) đã mở",
    3: "Thư mục lưu lịch sử clipboard có tệp lạ: không đụng tới",
    4: "Không giải mã được lịch sử đã lưu (khoá nằm ở ví khoá khác)"
};
function errorOf(code) { return code === 0 ? "" : ERRORS[code] || ERRORS[1]; }

if (typeof module !== "undefined") module.exports = { ENABLE_SH, LOAD_SH, SAVE_SH, DISABLE_SH, DISCARD_SH, argv, errorOf };
