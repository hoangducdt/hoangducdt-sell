// 6.105.1: a preview of the file selected in the launcher's "@" (find) and "*" (recent) results
// (services/FilePreview.qml): an image as is, the first page of a PDF (pdftoppm, cached), the first
// lines of a text file; size and date for all. Plain functions (no .pragma): also loaded by node for the tests.

const MAX_LINES = 40;
const IMAGE = ["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg", "avif", "tif", "tiff", "ico", "jxl"];
// no preview: media, archives, office files, executables and the like
const NONE = ["mkv", "mp4", "webm", "avi", "mov", "mp3", "flac", "ogg", "opus", "wav", "m4a", "zip", "7z", "rar", "gz", "xz",
    "zst", "bz2", "tar", "iso", "img", "deb", "rpm", "exe", "dll", "so", "o", "a", "bin", "doc", "docx", "xls", "xlsx", "ppt",
    "pptx", "odt", "ods", "odp", "epub", "ttf", "otf", "woff", "woff2", "psd", "kra", "xcf", "blend", "sqlite", "db", "pyc", "class", "jar"];

function _ext(p) { const b = p.split("/").pop(), i = b.lastIndexOf("."); return i > 0 ? b.slice(i + 1).toLowerCase() : ""; }
function kindOf(p) {
    if (typeof p !== "string" || p.charAt(0) !== "/") return "";
    const e = _ext(p);
    if (IMAGE.indexOf(e) >= 0) return "image";
    if (e === "pdf") return "pdf";
    return NONE.indexOf(e) >= 0 ? "" : "text";     // other files: shown as text unless `file` says binary
}

// $1 file, $2 kind, $3 cache dir for the PDF pages (kept 7 days)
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

// → { state: text | png | image | binary | missing | nopdftoppm | fail, size, mtime (ms), text, png }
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

// 6.105.2: the file as a text/uri-list entry for a drag out to another app
function uriOf(p) {
    if (typeof p !== "string" || p.charAt(0) !== "/") return "";
    return "file://" + p.split("/").map(encodeURIComponent).join("/");
}

if (typeof module !== "undefined") module.exports = { MAX_LINES, kindOf, argv, parse, PREVIEW_SH, uriOf };
