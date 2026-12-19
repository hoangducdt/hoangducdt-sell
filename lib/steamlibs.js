// 6.157.10: Steam's game libraries in Settings → Gaming → "Thư viện Steam" (only when Steam is installed): the
// folders Steam keeps games in (libraryfolders.vdf, read with lib/games.js parseVdf), a folder added (an old
// library on another drive keeps its contentid: Steam finds its games again) or removed (only an empty one —
// never Steam's own, library 0). Written while Steam is not running (it writes the file over on exit) through
// scripts/app-cfg-write.sh (steam-libs / steam-libs-config: both copies Steam keeps), the new folder's marker by
// scripts/steam-lib-prep.sh. services/SteamLibs.qml; docs/6.157.10-steam-libraries.md.

const FILES = ["steamapps/libraryfolders.vdf", "config/libraryfolders.vdf"];   // under ~/.local/share/Steam

// the libraries → [{ key, path, apps (games installed), size (bytes of the drive, as Steam noted) }]
function libraries(root) {
    const lf = root && (root.libraryfolders || root.LibraryFolders);
    if (!lf || typeof lf !== "object") return [];
    return Object.keys(lf).filter(k => /^[0-9]+$/.test(k) && lf[k] && typeof lf[k] === "object" && typeof lf[k].path === "string")
        .sort((a, b) => Number(a) - Number(b))
        .map(k => ({ key: k, path: lf[k].path, apps: Object.keys(lf[k].apps || {}).length, size: Number(lf[k].totalsize) || 0 }));
}

// a folder Steam can take: absolute, on a drive (not /run, /proc…), nothing VDF must escape
function pathOk(p) {
    const s = String(p || "");
    return /^\/[^\x00-\x1f"\\]*$/.test(s) && s.length <= 512 && s.split("/").indexOf("..") < 0 && s.split("/").indexOf(".") < 0
        && !/^\/(run|proc|sys|dev|tmp)(\/|$)/.test(s) && s !== "/";
}
const clean = p => String(p).replace(/\/+$/, "") || "/";

// the root object with one more library (the next free key) → a new object; null when invalid / already there
function add(root, path, contentid, totalsize) {
    const p = clean(path);
    if (!pathOk(p) || !/^[0-9]{1,20}$/.test(String(contentid))) return null;
    const r = JSON.parse(JSON.stringify(root && root.libraryfolders ? root : { libraryfolders: {} }));
    const lf = r.libraryfolders;
    if (libraries(r).some(l => clean(l.path) === p)) return null;
    const k = String(Math.max(-1, ...Object.keys(lf).filter(x => /^[0-9]+$/.test(x)).map(Number)) + 1);
    lf[k] = { path: p, label: "", contentid: String(contentid), totalsize: String(Math.max(0, Math.round(Number(totalsize) || 0))),
              update_clean_bytes_tally: "0", time_last_update_verified: "0", apps: {} };
    return r;
}
// without the library at `path` — null for Steam's own (0), one with games, or one not there
function remove(root, path) {
    const p = clean(path), l = libraries(root).find(x => clean(x.path) === p);
    if (!l || l.key === "0" || l.apps > 0) return null;
    const r = JSON.parse(JSON.stringify(root));
    delete r.libraryfolders[l.key];
    return r;
}

// back to Steam's text (tabs, keys in order; \ and " escaped)
function dump(o, ind) {
    const t = "\t".repeat(ind || 0), q = s => '"' + String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"';
    let out = "";
    for (const k of Object.keys(o)) {
        const v = o[k];
        if (v && typeof v === "object") out += t + q(k) + "\n" + t + "{\n" + dump(v, (ind || 0) + 1) + t + "}\n";
        else out += t + q(k) + "\t\t" + q(v) + "\n";
    }
    return out;
}

// steam-lib-prep.sh's output "contentid<TAB>bytes" → { contentid, size } (null when not that)
function prep(text) {
    const m = /^([0-9]{1,20})\t([0-9]+)\s*$/.exec(String(text || "").trim());
    return m ? { contentid: m[1], size: Number(m[2]) } : null;
}

if (typeof module !== "undefined") module.exports = { FILES, libraries, pathOk, add, remove, dump, prep };
