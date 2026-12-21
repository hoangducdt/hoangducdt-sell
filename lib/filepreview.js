const MAX_LINES = 40;
const IMAGE = ["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg", "avif", "tif", "tiff", "ico", "jxl"];
const NONE = ["mkv", "mp4", "webm", "avi", "mov", "mp3", "flac", "ogg", "opus", "wav", "m4a", "zip", "7z", "rar", "gz", "xz",
    "zst", "bz2", "tar", "iso", "img", "deb", "rpm", "exe", "dll", "so", "o", "a", "bin", "doc", "docx", "xls", "xlsx", "ppt",
    "pptx", "odt", "ods", "odp", "epub", "ttf", "otf", "woff", "woff2", "psd", "kra", "xcf", "blend", "sqlite", "db", "pyc", "class", "jar"];

function _ext(p) { const b = p.split("/").pop(), i = b.lastIndexOf("."); return i > 0 ? b.slice(i + 1).toLowerCase() : ""; }
function kindOf(p) {
    if (typeof p !== "string" || p.charAt(0) !== "/") return "";
    const e = _ext(p);
    if (IMAGE.indexOf(e) >= 0) return "image";
    if (e === "pdf") return "pdf";
    return NONE.indexOf(e) >= 0 ? "" : "text";
}

const PREVIEW_SH =
    'f=$1; k=$2; c=$3\n'
    + '[ -f "$f" ] && [ -r "$f" ] || { echo @missing; exit 0; }\n'
    + 'stat -c "@stat %s %Y" -- "$f"\n'
    + 'case $k in\n'
    + '  image) ;;\n'
    + '  pdf)\n'
    + '    command -v pdftoppm >/dev/null 2>&1 || { echo @nopdftoppm; exit 0; }\n'
    + '    mkdir -p -- "$c" || { echo @fail; exit 0; }\n'
    + '    find "$c" -name "*.png" -mtime +7 -delete 2>/dev/null\n'
    + '    h=$(stat -c "%n %Y %s" -- "$f" | md5sum | cut -c1-16)\n'
    + '    [ -s "$c/$h.png" ] || timeout 10 pdftoppm -f 1 -l 1 -singlefile -scale-to 600 -png "$f" "$c/$h" >/dev/null 2>&1\n'
    + '    if [ -s "$c/$h.png" ]; then echo "@png $c/$h.png"; else echo @fail; fi ;;\n'
    + '  *)\n'
    + '    if [ "$(file -b --mime-encoding -- "$f" 2>/dev/null)" = binary ]; then echo @binary; else echo @text; head -c 4096 -- "$f"; fi ;;\n'
    + 'esac\n';

function argv(p, cache) {
    const k = kindOf(p);
    return k ? ["sh", "-c", PREVIEW_SH, "sh", p, k, String(cache || "/tmp")] : null;
}

function parse(out) {
    const r = { state: "missing", size: 0, mtime: 0, text: "", png: "" };
    const lines = String(out || "").split("\n");
    const st = /^@stat (\d+) (\d+)$/.exec(lines[0] || "");
    if (!st) return r;
    r.size = Number(st[1]);
    r.mtime = Number(st[2]) * 1000;
    const tag = lines[1] || "";
    if (tag === "@text") {
        r.state = "text";
        r.text = lines.slice(2, 2 + MAX_LINES).join("\n").replace(/\s+$/, "");
    } else if (tag.startsWith("@png ")) { r.state = "png"; r.png = tag.slice(5); }
    else if (tag === "@binary" || tag === "@nopdftoppm" || tag === "@fail") r.state = tag.slice(1);
    else r.state = "image";
    return r;
}

function uriOf(p) {
    if (typeof p !== "string" || p.charAt(0) !== "/") return "";
    return "file://" + p.split("/").map(encodeURIComponent).join("/");
}

if (typeof module !== "undefined") module.exports = { MAX_LINES, kindOf, argv, parse, PREVIEW_SH, uriOf };
