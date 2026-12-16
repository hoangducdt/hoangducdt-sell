// 6.78: network / cloud drives (netdrives: [{ name, url }]) — GVFS locations (smb, sftp, ftp, WebDAV,
// afp, nfs) mounted with `gio mount`, rclone remotes ("rclone:<remote>:<path>") with `rclone mount`
// under ~/Cloud/<name>. Plain functions (no .pragma): also loaded by node for the tests.

var GVFS = ["smb", "sftp", "ftp", "ftps", "dav", "davs", "afp", "nfs"];

function kindOf(url) {
    var u = String(url == null ? "" : url);
    if (!u || /[\x00-\x1f]/.test(u)) return null;
    var m = u.match(/^([a-z]+):\/\/([^/\s]+)/i);
    if (m && GVFS.indexOf(m[1].toLowerCase()) >= 0) return "gvfs";
    if (/^rclone:[A-Za-z0-9_][A-Za-z0-9_ .-]*:/.test(u)) return "rclone";
    return null;
}
function _remote(url) { return url.slice("rclone:".length); }

function _nameOf(url) {
    if (kindOf(url) === "rclone") return _remote(url).split(":")[0];
    var p = url.replace(/^[a-z]+:\/\//i, "").replace(/\/+$/, "").split("/");
    return p[p.length - 1].replace(/^[^@]*@/, "");
}
function clean(list) {
    var out = [];
    var l = Array.isArray(list) ? list : (list && typeof list.length === "number" ? Array.prototype.slice.call(list) : []);
    for (var i = 0; i < l.length; i++) {
        var d = l[i];
        if (!d || typeof d.url !== "string") continue;
        var url = d.url.trim();
        if (kindOf(url) === "gvfs") url = url.replace(/\/+$/, "");
        if (!kindOf(url) || out.some(function (x) { return x.url === url; })) continue;
        var name = String(d.name == null ? "" : d.name).trim() || _nameOf(url);
        out.push({ name: name, url: url });
    }
    return out;
}

// where an rclone remote is mounted: ~/Cloud/<name> ("/" in the name made "_"; "." / ".." → the remote's name)
function mountDir(home, d) {
    var n = String(d.name || "").replace(/\//g, "_").trim();
    if (!n || n === "." || n === "..") n = _nameOf(d.url).replace(/\//g, "_");
    return home + "/Cloud/" + n;
}

function mountArgv(home, d) {
    var k = kindOf(d && d.url);
    if (k === "gvfs") return ["gio", "mount", "--", d.url];
    if (k === "rclone")
        return ["sh", "-c", 'mkdir -p -- "$1" && exec rclone mount "$2" "$1" --daemon --vfs-cache-mode writes', "sh", mountDir(home, d), _remote(d.url)];
    return null;
}
function unmountArgv(home, d) {
    var k = kindOf(d && d.url);
    if (k === "gvfs") return ["gio", "mount", "-u", "--", d.url];
    if (k === "rclone") return ["sh", "-c", 'fusermount3 -u -- "$1" 2>/dev/null || fusermount -u -- "$1"', "sh", mountDir(home, d)];
    return null;
}

// which entries are mounted: `gio mount -l` ("Mount(n): … -> <uri>") and /proc/mounts (fuse.rclone)
function mounted(list, gioText, procMounts, home) {
    var uris = [], dirs = {}, out = {};
    String(gioText || "").split("\n").forEach(function (l) {
        var m = l.match(/Mount\(\d+\):.* -> (\S+)\s*$/);
        if (m) uris.push(m[1].replace(/\/+$/, ""));
    });
    String(procMounts || "").split("\n").forEach(function (l) {
        var f = l.split(" ");
        if (f[2] === "fuse.rclone") dirs[f[1].replace(/\\(\d{3})/g, function (x, o) { return String.fromCharCode(parseInt(o, 8)); })] = true;
    });
    (list || []).forEach(function (d) {
        var k = kindOf(d.url);
        if (k === "gvfs" && uris.some(function (u) { return d.url === u || d.url.indexOf(u + "/") === 0; })) out[d.url] = true;
        if (k === "rclone" && dirs[mountDir(home, d)]) out[d.url] = true;
    });
    return out;
}

function openTarget(home, d) { return kindOf(d.url) === "rclone" ? mountDir(home, d) : d.url; }

if (typeof module !== "undefined") module.exports = { GVFS, kindOf, clean, mountDir, mountArgv, unmountArgv, mounted, openTarget };
