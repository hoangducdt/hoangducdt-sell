// 6.129: Folder View — a desktop widget showing a folder's items (docs/6.129-folder-view.md).

const EXT = {
    image: ["png", "jpg", "jpeg", "webp", "gif", "bmp", "svg", "avif", "heic", "jxl", "tif", "tiff", "ico"],
    video: ["mp4", "mkv", "webm", "mov", "avi", "m4v", "flv", "wmv"],
    audio: ["mp3", "flac", "ogg", "opus", "wav", "m4a", "aac", "wma"],
    text: ["txt", "md", "rst", "log", "csv", "org", "rtf", "odt", "doc", "docx"],
    code: ["js", "ts", "qml", "py", "rs", "go", "c", "h", "cpp", "hpp", "java", "kt", "sh", "fish", "json", "toml", "yaml", "yml", "kdl", "html", "css", "lua", "rb", "php"],
    archive: ["zip", "tar", "gz", "xz", "zst", "bz2", "7z", "rar", "tgz", "iso", "deb", "rpm", "pkg"],
    pdf: ["pdf"],
    app: ["desktop"]
};
const ICONS = { folder: "folder", image: "image", video: "movie", audio: "music_note", text: "description",
                code: "code", archive: "folder_zip", pdf: "picture_as_pdf", app: "apps", file: "draft" };

function kindOf(name, isDir) {
    if (isDir) return "folder";
    const n = String(name || "");
    const dot = n.lastIndexOf(".");
    if (dot <= 0) return "file";
    const ext = n.slice(dot + 1).toLowerCase();
    for (const k in EXT) if (EXT[k].indexOf(ext) >= 0) return k;
    return "file";
}
function iconFor(kind) { return ICONS[kind] || "draft"; }

// the widget's folder option, else what `xdg-user-dir DESKTOP` printed (it prints $HOME when unset),
// else ~/Desktop
function desktopFolder(option, xdg, home) {
    const strip = p => p.length > 1 ? p.replace(/\/+$/, "") : p;
    const o = String(option || "").trim();
    if (o) return strip(o === "~" ? home : o.indexOf("~/") === 0 ? home + o.slice(1) : o);
    const x = String(xdg || "").trim();
    if (x && strip(x) !== strip(home)) return strip(x);
    return home + "/Desktop";
}

const SORTS = ["name", "time", "type"];
function sortField(s) { return ({ time: "Time", type: "Type" })[s] || "Name"; }
function appTarget(path) {
    const m = /([^/]+\.desktop)$/.exec(String(path || ""));
    return m ? m[1] : "";
}

if (typeof module !== "undefined") module.exports = { kindOf, iconFor, desktopFolder, SORTS, sortField, appTarget };
