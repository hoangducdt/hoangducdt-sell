const TOOLS = [
    { id: "satty", icon: "draw", label: "Ghi chú lên ảnh", argv: f => ["satty", "--filename", f] },
    { id: "swappy", icon: "draw", label: "Ghi chú lên ảnh", argv: f => ["swappy", "-f", f] },
    { id: "gimp", icon: "brush", label: "Mở bằng GIMP", argv: f => ["gimp", f] },
    { id: "krita", icon: "palette", label: "Mở bằng Krita", argv: f => ["krita", f] }
];
const NAMES = TOOLS.map(t => t.id);

function ext(preview) {
    const m = /\b(png|jpe?g|webp|gif|bmp|tiff?)\b/i.exec(String(preview || ""));
    if (!m) return "png";
    const e = m[1].toLowerCase();
    return e === "jpeg" ? "jpg" : e === "tif" ? "tiff" : e;
}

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

function toolArgv(tool, file) {
    const t = TOOLS.find(x => x.id === tool);
    return t && file ? t.argv(file) : [];
}

function openArgv(tool, src, dst) {
    const t = TOOLS.find(x => x.id === tool);
    if (!t || !src || !dst) return [];
    return ["sh", "-c", 'cp -f -- "$0" "$1" || exit 1; shift; exec "$@"', src, dst].concat(t.argv(dst));
}

if (typeof module !== "undefined") module.exports = { NAMES, ext, tools, fileName, toolArgv, openArgv };
