// Read a QR code / text (OCR) from a screen region: niri's screenshot UI saves the region to our
// own file (`--path`), its ScreenshotCaptured event says when, then zbarimg / tesseract read it.
// Only offered when the tool is installed; nothing runs until asked.

function tools(text) {
    const s = String(text || "");
    return { qr: /\/zbarimg$/m.test(s), ocr: /\/tesseract$/m.test(s) };
}
const TOOLS_ARGV = ["sh", "-c", "command -v zbarimg; command -v tesseract; true"];

function capturePath(runtimeDir, n) { return runtimeDir + "/sell-scan-" + n + ".png"; }
// `niri msg action …` arguments: the region UI, no pointer in the picture, saved where we look
function captureArgv(path) { return ["screenshot", "--show-pointer", "false", "--path", path]; }

// zbarimg exits 4 when it finds no code. tesseract uses the languages installed out of eng/vie/chi_*.
// The capture itself stays (niri's "Screenshot captured" notification shows it; the runtime dir is
// tmpfs): earlier captures are removed instead.
const CLEAN = 'for o in "${1%/*}"/sell-scan-*.png; do [ "$o" = "$1" ] || rm -f -- "$o"; done; exit $r';
const READ = {
    qr: 'zbarimg -q --raw "$1"; r=$?; ' + CLEAN,
    ocr: 'l=$(tesseract --list-langs 2>/dev/null | grep -xE "eng|vie|chi_sim|chi_tra" | paste -sd+); tesseract "$1" - ${l:+-l "$l"} 2>/dev/null; r=$?; ' + CLEAN
};
function readArgv(mode, path) { return ["sh", "-c", READ[mode === "ocr" ? "ocr" : "qr"], "sh", path]; }

// zbarimg guesses Latin-1 for QR bytes that are really UTF-8 ("lần" → "láº§n"). Text made only of
// U+0000–U+00FF whose bytes form valid UTF-8 with a multi-byte sequence is decoded again.
function _fixLatin1(t) {
    if (!/[\u0080-\u00ff]/.test(t) || /[^\u0000-\u00ff]/.test(t)) return t;
    let out = "";
    for (let i = 0; i < t.length;) {
        const b = t.charCodeAt(i);
        const n = b < 0x80 ? 0 : b >= 0xc2 && b < 0xe0 ? 1 : b >= 0xe0 && b < 0xf0 ? 2 : b >= 0xf0 && b < 0xf5 ? 3 : -1;
        if (n < 0 || i + n >= t.length + (n ? 0 : 1)) return t;
        let cp = n ? b & (0x3f >> n) : b;
        for (let k = 1; k <= n; k++) {
            const c = t.charCodeAt(i + k);
            if ((c & 0xc0) !== 0x80) return t;
            cp = (cp << 6) | (c & 0x3f);
        }
        if ((n === 2 && cp < 0x800) || (n === 3 && (cp < 0x10000 || cp > 0x10ffff)) || (cp >= 0xd800 && cp <= 0xdfff)) return t;
        out += String.fromCodePoint(cp);
        i += n + 1;
    }
    return out;
}

// exit code + stdout → { ok: true, text } | { ok: false, reason: "none" | "error" }
function result(mode, code, out) {
    if (mode === "qr" && code === 4) return { ok: false, reason: "none" };
    if (code !== 0) return { ok: false, reason: "error" };
    let t = String(out || "");
    if (mode === "qr") t = _fixLatin1(t);
    if (mode === "ocr")
        t = t.replace(/\f/g, "").split("\n").map(l => l.replace(/\s+$/, "")).join("\n").replace(/\n{3,}/g, "\n\n");
    t = t.replace(/^\s*\n/, "").replace(/\s+$/, "");
    return t ? { ok: true, text: t } : { ok: false, reason: "none" };
}

function preview(text, max) {
    const t = String(text || "").replace(/\n/g, " ⏎ ");
    return t.length > max ? t.slice(0, max - 1) + "…" : t;
}

if (typeof module !== "undefined") module.exports = { tools, TOOLS_ARGV, capturePath, captureArgv, readArgv, result, preview };
