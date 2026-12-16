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

// ── 6.129.2: drag and drop ──
// what was dropped (Qt's drop.urls, or a text/uri-list text) → { copy: [paths], links: [http(s) URLs] };
// what already sits in the folder (or is the folder) is left out
function dropPlan(items, folder) {
    const list = Array.isArray(items) ? items.map(String) : String(items || "").split(/\r?\n/);
    const out = { copy: [], links: [] };
    for (const raw of list) {
        const u = raw.trim();
        if (u === "" || u[0] === "#") continue;
        if (/^file:\/\//i.test(u)) {
            let p;
            try { p = decodeURIComponent(u.slice(7)); } catch (e) { continue; }
            if (!p.startsWith("/") || p === folder || p.slice(0, p.lastIndexOf("/")) === folder) continue;
            out.copy.push(p);
        } else if (/^https?:\/\/[^\s]+$/i.test(u)) out.links.push(u);
    }
    return out;
}
// a web link as a .desktop Link file, named from its address ("example.com a b")
function linkFile(url) {
    const u = String(url).replace(/[\r\n]/g, "");
    const name = u.replace(/^[a-z]+:\/\//i, "").replace(/^www\./i, "").replace(/[?#].*$/, "")
        .split("/").filter(x => x).join(" ").replace(/[\\:*?"<>|%=;&$`'\u0000-\u001f]/g, "").slice(0, 80).trim() || "link";
    return { name: name + ".desktop", text: "[Desktop Entry]\nType=Link\nName=" + name + "\nURL=" + u + "\nIcon=text-html\n" };
}
// a free name in $d for $b: "b", else "stem (n).ext" (a folder: "b (n)")
const FREE_SH = 'free() { t="$1/$2"; stem=$2; ext=; case $2 in ?*.*) [ -d "$3" ] || { stem=${2%.*}; ext=.${2##*.}; };; esac; ' +
    'n=1; while [ -e "$t" ]; do t="$1/$stem ($n)$ext"; n=$((n+1)); done; }; ';
// $1 = the folder, then the paths to copy in (never over an existing name)
const COPY_SH = FREE_SH + 'd=$1; shift; for s; do b=${s##*/}; [ -n "$b" ] || continue; free "$d" "$b" "$s"; cp -r -- "$s" "$t"; done';
// $1 = the folder, $2 = the name; stdin = the text
const WRITE_SH = FREE_SH + 'free "$1" "$2" ""; cat > "$t"';
// the URI an icon carries when dragged out
function uriOf(p) { return "file://" + String(p).split("/").map(encodeURIComponent).join("/"); }

if (typeof module !== "undefined") module.exports = { dropPlan, linkFile, COPY_SH, WRITE_SH, uriOf, kindOf, iconFor, desktopFolder, SORTS, sortField, appTarget };
