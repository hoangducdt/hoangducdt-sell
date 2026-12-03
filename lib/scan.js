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

// exit code + stdout → { ok: true, text } | { ok: false, reason: "none" | "error" }
function result(mode, code, out) {
    if (mode === "qr" && code === 4) return { ok: false, reason: "none" };
    if (code !== 0) return { ok: false, reason: "error" };
    let t = String(out || "");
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
