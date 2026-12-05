// Recent files from the freedesktop recently-used list (~/.local/share/recently-used.xbel, written
// by GTK/Qt apps and file pickers). Read only while the launcher shows "*" (recent files).

function unescapeXml(s) {
    return String(s).replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (m, e) =>
        e === "amp" ? "&" : e === "lt" ? "<" : e === "gt" ? ">" : e === "quot" ? "\"" : e === "apos" ? "'"
        : String.fromCodePoint(e.charAt(1) === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)));
}

// ISO time → ms; QML's engine may not take more than 3 fraction digits (GLib writes 6).
function isoMs(s) {
    const t = Date.parse(String(s || "").replace(/(\.\d{3})\d+/, "$1"));
    return isNaN(t) ? 0 : t;
}

// file:// URI → local path ("" when not local or not decodable)
function uriToPath(href) {
    const m = /^file:\/\/(?:localhost)?(\/.*)$/.exec(href);
    if (!m) return "";
    try { return decodeURIComponent(m[1]); } catch (e) { return ""; }
}

function parse(xml, max) {
    const seen = {}, out = [];
    const re = /<bookmark\b([^>]*)>([\s\S]*?)<\/bookmark>/g;
    let m;
    while ((m = re.exec(String(xml || ""))) !== null) {
        const attrs = {};
        const ar = /([\w:-]+)="([^"]*)"/g;
        let a;
        while ((a = ar.exec(m[1])) !== null) attrs[a[1]] = unescapeXml(a[2]);
        const path = uriToPath(attrs.href || "");
        if (!path) continue;
        const time = Math.max(isoMs(attrs.modified), isoMs(attrs.visited), isoMs(attrs.added));
        const mm = /<mime:mime-type\s+type="([^"]*)"/.exec(m[2]);
        const item = { path: path, name: path.slice(path.lastIndexOf("/") + 1) || path,
                       dir: path.slice(0, path.lastIndexOf("/")) || "/", mime: mm ? unescapeXml(mm[1]) : "", time: time };
        if (seen[path] !== undefined) {
            if (out[seen[path]].time < time) out[seen[path]] = item;
            continue;
        }
        seen[path] = out.length;
        out.push(item);
    }
    out.sort((x, y) => y.time - x.time);
    return out.slice(0, max);
}

function iconFor(mime) {
    const t = String(mime || "");
    if (t === "inode/directory") return "folder";
    if (t === "application/pdf") return "picture_as_pdf";
    if (/^image\//.test(t)) return "image";
    if (/^video\//.test(t)) return "movie";
    if (/^audio\//.test(t)) return "music_note";
    if (/zip|tar|compressed|archive|x-7z|rar/.test(t)) return "folder_zip";
    if (/^text\//.test(t) || /document|spreadsheet|presentation|json|xml/.test(t)) return "description";
    return "draft";
}

function openArgv(path) {
    return ["xdg-open", String(path)];
}

if (typeof module !== "undefined")
    module.exports = { parse, iconFor, openArgv, uriToPath };
