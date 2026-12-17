// 6.133: clipboard history encrypted on disk (docs/6.133-clip-encrypt.md). While clipboard.encrypt is on
// the cliphist database lives on tmpfs and ~/.cache/cliphist is a symlink to it (the user's own cliphist
// commands use it too); on disk only a gpg file (symmetric AES-256), its passphrase a random 32-byte key
// kept in the Secret Service — never in an argv, never on disk.
//
// Every script: sh -c SCRIPT sh <cliphist folder> <tmpfs folder> <encrypted file>. Exit: 0 done ·
// 2 no Secret Service / no key (the keyring locked) · 3 the cliphist folder holds other files (left
// alone) · 4 the file does not decrypt (kept as it is) · 1 anything else.

const P = 'umask 077; '
    + 'key() { secret-tool lookup service hoangducdt-sell kind clipboard-key 2>/dev/null; }; '
    + 'gpg_() { gpg --batch --yes --quiet --no-tty --pinentry-mode loopback --no-symkey-cache --passphrase-fd 0 "$@"; }; '
    + 'rundir() { mkdir -p "$2" && chmod 700 "$2"; }; '
    // ~/.cache/cliphist → a symlink to the tmpfs folder (an empty real folder is replaced)
    + 'link() { if [ -L "$1" ]; then [ "$(readlink "$1")" = "$2" ] && return 0; rm -f "$1"; fi; '
    + '  if [ -d "$1" ]; then rmdir "$1" 2>/dev/null || return 3; fi; '
    + '  mkdir -p "$(dirname "$1")" && ln -s "$2" "$1"; }; '
    // only after a load (else an empty db made while the keyring was locked would replace the history)
    // (nothing new since the last save: nothing to do)
    + 'save() { [ -f "$2/.loaded" ] && [ -f "$2/db" ] || return 0; [ "$3" -nt "$2/db" ] && return 0; k=$(key); [ -n "$k" ] || return 2; '
    + '  mkdir -p "$(dirname "$3")" && printf "%s" "$k" | gpg_ --symmetric --cipher-algo AES256 -o "$3.tmp" "$2/db" '
    + '  && chmod 600 "$3.tmp" && mv -f "$3.tmp" "$3"; }; ';

// Turn on: the key (made when there is none), the db onto tmpfs, the symlink, a first save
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

// At start (on): decrypt into tmpfs once per login (a shell reload only checks the symlink). A plaintext
// db left in a real ~/.cache/cliphist (cliphist ran before the shell) is folded in when there is no
// encrypted history, else removed.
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

// 6.133.2: give up the saved history that no longer decrypts (another key): the file and the key go
const DISCARD_SH = 'rm -f "$3"; secret-tool clear service hoangducdt-sell kind clipboard-key 2>/dev/null; exit 0';

// Turn off: the db back in a real ~/.cache/cliphist (decrypted when this login never loaded it), the
// encrypted file and the key removed
const DISABLE_SH = P
    + 'if [ -L "$1" ]; then rm -f "$1"; fi; '
    + 'mkdir -p "$1" && chmod 700 "$1" || exit 1; '
    + 'if [ -f "$2/.loaded" ] && [ -f "$2/db" ]; then mv -f "$2/db" "$1/db" || exit 1; '
    + 'elif [ -f "$3" ]; then k=$(key); [ -n "$k" ] || exit 2; '
    + '  printf "%s" "$k" | gpg_ -d -o "$1/db.new" "$3" 2>/dev/null || { rm -f "$1/db.new"; exit 4; }; '
    + '  mv -f "$1/db.new" "$1/db"; fi; '
    + 'rm -f "$3" "$2/.loaded"; secret-tool clear service hoangducdt-sell kind clipboard-key 2>/dev/null; exit 0';

function argv(script, cacheDir, runDir, file) { return ["sh", "-c", script, "sh", cacheDir, runDir, file]; }

// What an exit code means, for the settings row (Vietnamese keys, translated by the caller)
const ERRORS = {
    1: "Không ghi được tệp lịch sử",
    2: "Không mở được keyring (Secret Service): cần gnome-keyring hoặc KWallet đã mở khoá",
    3: "Thư mục ~/.cache/cliphist có tệp lạ: không đụng tới",
    4: "Không giải mã được lịch sử đã lưu (khoá trong keyring khác)"
};
function errorOf(code) { return code === 0 ? "" : ERRORS[code] || ERRORS[1]; }

if (typeof module !== "undefined") module.exports = { ENABLE_SH, LOAD_SH, SAVE_SH, DISABLE_SH, DISCARD_SH, argv, errorOf };
