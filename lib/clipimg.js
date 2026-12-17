// 6.97: an image in the clipboard history, opened in an editor from the launcher (buttons on the
// row, Ctrl+E the first): one annotator (satty, else swappy), then GIMP, Krita — those installed.
// The cached image (services/Clipboard.qml imageFile: <id>.img) is copied to a file named with its
// type in the runtime dir first: editors go by the name, and the cache stays as it was.
const TOOLS = [
    { id: "satty", icon: "draw", label: "Ghi chú lên ảnh", argv: f => ["satty", "--filename", f] },
    { id: "swappy", icon: "draw", label: "Ghi chú lên ảnh", argv: f => ["swappy", "-f", f] },
    { id: "gimp", icon: "brush", label: "Mở bằng GIMP", argv: f => ["gimp", f] },
    { id: "krita", icon: "palette", label: "Mở bằng Krita", argv: f => ["krita", f] }
];
const NAMES = TOOLS.map(t => t.id);

// "[[ binary data 12 KiB png 800x600 ]]" → png
function ext(preview) {
    const m = /\b(png|jpe?g|webp|gif|bmp|tiff?)\b/i.exec(String(preview || ""));
    if (!m) return "png";
    const e = m[1].toLowerCase();
    return e === "jpeg" ? "jpg" : e === "tif" ? "tiff" : e;
}

// have: { satty: true, … } (lib/proc.js present)
function tools(have) {
    const h = have || {};
    const out = [];
    const ann = h.satty ? "satty" : h.swappy ? "swappy" : "";
    for (const t of TOOLS) {
        if ((t.id === "satty" || t.id === "swappy") ? t.id === ann : h[t.id])
            out.push({ id: t.id, icon: t.icon, label: t.label });
    }
    return out;
}

function fileName(runtimeDir, app, entry) {
    return runtimeDir + "/" + app + "-clip-" + entry.id + "." + ext(entry.preview);
}

function openArgv(tool, src, dst) {
    const t = TOOLS.find(x => x.id === tool);
    if (!t || !src || !dst) return [];
    return ["sh", "-c", 'cp -f -- "$0" "$1" || exit 1; shift; exec "$@"', src, dst].concat(t.argv(dst));
}

if (typeof module !== "undefined") module.exports = { NAMES, ext, tools, fileName, openArgv };
