const THUMB = 512, PIN_TEXT = 20000;

function binary(home, override) { return (override || home + "/.local/bin") + "/sell-clip"; }

function size(n) {
    const u = ["B", "KB", "MB", "GB"];
    let i = 0;
    while (n >= 1000 && i < u.length - 1) { n /= 1000; i++; }
    return (i === 0 || n >= 100 ? Math.round(n) : Math.round(n * 10) / 10) + " " + u[i];
}

function describe(it) {
    if (it.preview) return it.preview;
    const kind = String(it.mime || "").replace(/^(image|application)\//, "").replace(/^x-/, "");
    return kind + (it.w > 0 && it.h > 0 ? " " + it.w + "×" + it.h : "") + " · " + size(it.size || 0);
}

function parseList(text) {
    const entries = [], pins = [];
    let damaged = 0;
    for (const l of String(text).split("\n")) {
        if (!l) continue;
        let o;
        try { o = JSON.parse(l); } catch (e) { continue; }
        if (o.damaged > 0) damaged = o.damaged;
        if (!/^\d+$/.test(o.id || "")) continue;
        const tags = Array.isArray(o.tags) ? o.tags : [];
        if (o.pinned > 0 && typeof o.text === "string") pins.push({ id: o.id, text: o.text, at: o.pinned, tags });
        else entries.push({ line: o.id + "\t", id: o.id, preview: describe(o), isImage: /^image\//.test(o.mime || ""), tags });
    }
    pins.sort((a, b) => b.at - a.at);
    return { entries, pins, damaged };
}

function listCmd(bin) { return [bin, "list", "--pin-text", String(PIN_TEXT)]; }

function watchCmd(bin, type, skipFile, max) {
    return ["wl-paste", "--type", type, "--watch", bin, "store", "--skip-if", skipFile || ""].concat(max > 0 ? ["--max-items", String(max)] : []);
}

function keepCmd(bin, mark, skip) {
    return ["wl-paste", "--watch", "sh", "-c",
            'case "${CLIPBOARD_STATE:-data}" in '
            + 'nil) [ -e "$1" ] || exit 0; rm -f -- "$1"; "$3" get newest | wl-copy ;; '
            + 'data) cat >/dev/null; if [ -n "${2:-}" ] && [ -e "$2" ]; then rm -f -- "$1"; else : > "$1"; fi ;; '
            + '*) cat >/dev/null; rm -f -- "$1" ;; esac', "sh", mark, skip || "", bin];
}

function copyCmd(bin, id) { return ["sh", "-c", '"$1" get "$2" | wl-copy', "sh", bin, id]; }
function readCmd(bin, id, max) { return ["sh", "-c", '"$1" get "$2" | head -c "$3"', "sh", bin, id, String(max)]; }

function copySecretCmd(bin, text) {
    return { command: ["sh", "-c", 'printf %s "$SELL_SECRET" | wl-copy --sensitive 2>/dev/null && exit 0; printf %s "$SELL_SECRET" | wl-copy || exit 1; i=0; '
        + 'while [ $i -lt 5 ]; do sleep 0.4; i=$((i+1)); printf %s "$SELL_SECRET" | "$1" forget 2>/dev/null && exit 0; done', "sh", bin],
        environment: { SELL_SECRET: String(text) } };
}

function replaceCmd(bin, id, text) {
    return { command: ["sh", "-c", 'printf %s "$SELL_TEXT" | "$1" replace "$2"', "sh", bin, id], environment: { SELL_TEXT: String(text) } };
}

function wipeCmd(bin, dirs) { return ["sh", "-c", 'b=$1; shift; "$b" clear || exit $?; rm -rf -- "$@"', "sh", bin].concat(dirs); }

function startCmd(bin, flag, dirs) {
    return ["sh", "-c", 'b=$1 f=$2; shift 2; [ -e "$f" ] && exit 0; "$b" clear || exit $?; rm -rf -- "$@"; mkdir -p "$(dirname "$f")" && : > "$f"', "sh", bin, flag].concat(dirs);
}

function thumbCmd(bin, id, to) {
    return ["sh", "-c", 'umask 077; [ -s "$3" ] || "$1" thumb --side "$4" --to "$3" "$2"', "sh", bin, id, to, String(THUMB)];
}

function openCmd(bin, id, to, argv) {
    return argv.length ? ["sh", "-c", 'b=$1 i=$2 t=$3; shift 3; "$b" get --to "$t" "$i" && exec "$@"', "sh", bin, id, to].concat(argv) : [];
}

function count(text) {
    try { return Number(JSON.parse(String(text)).count) || 0; } catch (e) { return 0; }
}

function cryptCmd(bin, kind, plainDir) {
    if (kind === "disable") return [bin, "unseal"];
    if (kind === "discard") return [bin, "reset"];
    return ["sh", "-c", 'if [ -n "$3" ]; then "$1" seal "$3"; else "$1" seal; fi || exit $?; rm -rf -- "$2"', "sh", bin, plainDir, kind === "retry" ? "--no-ask" : ""];
}

const NEED_GO = 21, NO_BUILD = 20;
const SWITCH_SH = 'b=$1 build=$2 seal=$3; '
    + 'out=$(bash "$build" 2>&1) || { c=$?; printf "%s\\n" "$out" | tail -n 1; [ "$c" = 4 ] && exit 21; exit 20; }; '
    + 'if [ "$seal" = 1 ]; then "$b" seal || exit $?; fi; '
    + 'if [ -n "$6" ]; then { [ ! -f "$6" ] || cp -f -- "$6" "$6.prev"; } 2>/dev/null && printf "%s\\n" \'{"unknown":true}\' 2>/dev/null > "$6.wait" '
    + '&& mv -f -- "$6.wait" "$6" 2>/dev/null || { rm -f -- "$6.wait" "$6.prev"; echo "cannot keep the left count" >&2; exit 22; }; fi; '
    + 'if command -v cliphist >/dev/null 2>&1; then out=$("$b" import-cliphist --pins "$4" --tags "$5"); c=$?; else out=\'{"count":0,"unknown":true}\' c=0; fi; '
    + 'printf "%s\\n" "$out"; '
    + 'if [ "$c" != 0 ]; then [ -z "$6" ] || if [ -f "$6.prev" ]; then mv -f -- "$6.prev" "$6"; else rm -f -- "$6"; fi; exit "$c"; fi; '
    + '[ -z "$6" ] || rm -f -- "$6.prev"; '
    + '[ -z "$6" ] || { printf "%s\\n" "$out" > "$6.part" && mv -f -- "$6.part" "$6"; } 2>/dev/null || { rm -f -- "$6.part"; echo "left count not saved" >&2; }; exit 0';
function switchCmd(bin, build, sealed, pins, tags, left) { return ["sh", "-c", SWITCH_SH, "sh", bin, build, sealed ? "1" : "0", pins, tags, left || ""]; }

const OLD_HAS_SH = 'h=0; if [ -f "$1/db" ]; then if command -v cliphist >/dev/null 2>&1 && l=$(cliphist -db-path "$1/db" list 2>/dev/null); then [ -z "$l" ] || h=1; else h=1; fi; fi; '
    + '{ [ "$h" = 1 ] || [ -f "$3" ] || [ -f "$4" ] || [ -f "$5" ]; } || exit 1; [ -z "$7" ] || cat -- "$7" 2>/dev/null; exit 0';
const OLD_DROP_SH = 'if [ -L "$1" ]; then rm -f -- "$1"; else rm -f -- "$1/db"; fi; rm -f -- "$2/db" "$2/.loaded" "$3" "$4" "$5"; rm -f -- "$6"/clip-*; [ -z "$7" ] || rm -f -- "$7"; '
    + 'secret-tool clear service hoangducdt-sell kind clipboard-key 2>/dev/null; exit 0';
function oldCmd(drop, o) { return ["sh", "-c", drop ? OLD_DROP_SH : OLD_HAS_SH, "sh", o.cacheDir, o.runDir, o.file, o.pins, o.tags, o.undo, o.left || ""]; }

function autoStore(o) {
    return !!o && o.loaded === true && o.set === false && o.built === true && o.looked === true && o.old === false && o.encrypt === false;
}

function storeDecided(o) {
    return !!o && o.loaded === true && !o.auto && (o.set === true || o.built !== true || o.encrypt === true || o.looked === true);
}

function offPlan(tools) { return tools && tools.cliphist ? "off" : "install"; }

const ERRORS = {
    2: "Không mở được ví khoá của hệ thống: cần một ví khoá (GNOME hoặc KDE) đã mở",
    4: "Không giải mã được lịch sử đã lưu (khoá nằm ở ví khoá khác)",
    7: "Có mục clipboard hỏng, không đọc được",
    20: "Không dựng được kho clipboard",
    21: "Cần gói go để dựng kho clipboard"
};
function switchLeft(text, keep) {
    const lines = String(text || "").trim().split("\n");
    try {
        const o = JSON.parse(lines[lines.length - 1]);
        if (o && o.unknown) return keep > 0 ? keep : -1;
        return Math.max(0, (o.tooBig | 0) + (o.dropped | 0));
    } catch (e) { return keep || 0; }
}
function errorOf(code) { return code === 0 ? "" : ERRORS[code] || "Không ghi được tệp lịch sử"; }

if (typeof module !== "undefined") module.exports = { THUMB, PIN_TEXT, NEED_GO, NO_BUILD, binary, size, describe, parseList, listCmd, watchCmd, keepCmd, copyCmd, readCmd,
    copySecretCmd, replaceCmd, wipeCmd, startCmd, thumbCmd, openCmd, count, cryptCmd, switchCmd, switchLeft, oldCmd, autoStore, storeDecided, offPlan, errorOf };
