// 6.49: folders in the launcher (apps mode, 2+ letters typed): home, the XDG user dirs (each with
// its English keywords too, so "down" finds a Downloads folder named in another language), GTK
// bookmarks, the folders of recently opened files (most files first) and the drives (mounted:
// opens it; not mounted: mounts, then opens — services/Drives). Enter opens it in the file manager.

const KINDS = {
    desktop: { icon: "desktop_windows", keys: "desktop" },
    download: { icon: "download", keys: "downloads download" },
    templates: { icon: "file_copy", keys: "templates" },
    publicshare: { icon: "folder_shared", keys: "public share" },
    documents: { icon: "description", keys: "documents docs" },
    music: { icon: "music_note", keys: "music" },
    pictures: { icon: "image", keys: "pictures photos images" },
    videos: { icon: "movie", keys: "videos movies" }
};

function _trim(p) { return p.length > 1 ? p.replace(/\/+$/, "") : p; }

// ~/.config/user-dirs.dirs → [{ kind, path }] ($HOME itself — a dir "turned off" — skipped)
function userDirs(text, home) {
    const out = [];
    for (const line of String(text || "").split("\n")) {
        const m = /^\s*XDG_([A-Z]+)_DIR\s*=\s*"?([^"]*)"?\s*$/.exec(line);
        if (!m) continue;
        const kind = m[1].toLowerCase();
        if (!KINDS[kind]) continue;
        const path = _trim(m[2].replace(/^\$HOME(?=\/|$)/, home));
        if (!path || path === _trim(home) || path[0] !== "/") continue;
        out.push({ kind, path });
    }
    return out;
}

// ~/.config/gtk-3.0/bookmarks → [{ path, label }]
function bookmarks(text) {
    const out = [];
    for (const line of String(text || "").split("\n")) {
        const m = /^file:\/\/(\/\S*)(?:\s+(.*))?$/.exec(line.trim());
        if (!m) continue;
        let path;
        try { path = decodeURIComponent(m[1]); } catch (e) { continue; }
        out.push({ path: _trim(path), label: (m[2] || "").trim() });
    }
    return out;
}

// the folders of recent files (lib/recentfiles.js entries: { path }), most files first
function frequent(recent, n) {
    const count = {}, order = [];
    for (const f of recent || []) {
        const p = String(f && f.path || "");
        const i = p.lastIndexOf("/");
        if (i <= 0) continue;                 // (no folder in it: lastIndexOf -1 cut "report.pdf" to "report.pd")
        const d = p.slice(0, i);
        if (!(d in count)) { count[d] = 0; order.push(d); }
        count[d]++;
    }
    return order.sort((a, b) => count[b] - count[a] || order.indexOf(a) - order.indexOf(b)).slice(0, n || 8);
}

function _base(p) { return p.slice(p.lastIndexOf("/") + 1) || p; }

// o = { home, dirs, bookmarks, frequent, volumes } → [{ kind, title, path, icon, keys, (drive: dev, mounted, vol) }]
function list(o) {
    const out = [], seen = {};
    const add = (kind, path, title, icon, keys) => {
        if (!path || seen[path]) return;
        seen[path] = true;
        out.push({ kind, path, title, icon, keys: (title + " " + (keys || "") + " " + path).toLowerCase() });
    };
    add("home", _trim(o.home || ""), _base(_trim(o.home || "")), "home", "home");
    for (const d of o.dirs || []) add(d.kind, d.path, _base(d.path), KINDS[d.kind].icon, KINDS[d.kind].keys);
    for (const b of o.bookmarks || []) add("bookmark", b.path, b.label || _base(b.path), "bookmark", "");
    for (const f of o.frequent || []) add("frequent", f, _base(f), "folder", "");
    for (const v of o.volumes || []) {
        const mounted = !!v.mount, key = mounted ? v.mount : v.path;
        if (!key || seen[key]) continue;
        seen[key] = true;
        out.push({ kind: "drive", path: mounted ? v.mount : "", dev: v.path, mounted, vol: v,
                   title: v.name || _base(key), icon: mounted ? "hard_drive" : "storage", keys: ((v.name || "") + " drive " + key).toLowerCase() });
    }
    return out;
}

if (typeof module !== "undefined") module.exports = { KINDS, userDirs, bookmarks, frequent, list };
