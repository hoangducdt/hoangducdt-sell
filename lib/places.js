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

function frequent(recent, n) {
    const count = {}, order = [];
    for (const f of recent || []) {
        const p = String(f && f.path || "");
        const i = p.lastIndexOf("/");
        if (i <= 0) continue;
        const d = p.slice(0, i);
        if (!(d in count)) { count[d] = 0; order.push(d); }
        count[d]++;
    }
    return order.sort((a, b) => count[b] - count[a] || order.indexOf(a) - order.indexOf(b)).slice(0, n || 8);
}

function _base(p) { return p.slice(p.lastIndexOf("/") + 1) || p; }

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
