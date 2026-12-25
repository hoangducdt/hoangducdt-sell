const ACTIONS = ["up", "stop", "restart", "down", "update", "build"];
const ERRORS = {
    folder: "Không có thư mục này",
    name: "Chỉ sửa được tệp compose và .env",
    write: "Không ghi được tệp — tệp giữ nguyên",
    busy: "Tệp đang được ghi, thử lại sau",
    conflict: "Tệp đã đổi từ lúc mở: mở lại rồi sửa",
    big: "Tệp lớn hơn 1 MB, không mở ở đây",
    compose: "Máy chưa có Docker Compose: cài gói docker-compose",
    env: "Không còn tệp biến môi trường mà bộ này dùng lúc chạy",
    none: "Thư mục này không có tệp compose"
};
function cleanDir(path, home) {
    let p = String(path || "").trim();
    if (p === "~" || p.startsWith("~/")) p = String(home || "") + p.slice(1);
    if (!p.startsWith("/") || /[\x00-\x1f]/.test(p)) return "";
    return p.replace(/\/+/g, "/").replace(/(.)\/$/, "$1");
}
function dirs(list) { return Array.isArray(list) ? list.filter((d, i) => typeof d === "string" && cleanDir(d) === d && list.indexOf(d) === i) : []; }
const _base = p => String(p).split("/").pop();
const _dirOf = p => String(p).replace(/\/[^/]*$/, "") || "/";

function parse(text, containers) {
    const found = {}, order = [];
    let ls = [], json = false;
    for (const line of String(text || "").split("\n")) {
        if (line === "@@ls") { json = true; continue; }
        if (json) {
            try { const a = JSON.parse(line); if (Array.isArray(a)) ls = a; } catch (e) { /**/ }
            continue;
        }
        const m = /^@@found ([^\t]+)\t(.*)$/.exec(line);
        if (m && !found[m[1]]) { order.push(m[1]); found[m[1]] = m[2]; }
    }
    const up = ls.filter(o => o && o.Name && o.ConfigFiles).map(o => {
        const files = String(o.ConfigFiles).split(",").filter(f => f.startsWith("/"));
        return { project: String(o.Name), files, dir: files.length ? _dirOf(files[0]) : "" };
    }).filter(o => o.dir);
    const count = p => {
        const c = (containers || []).filter(x => x.project === p);
        return { total: c.length, running: c.filter(x => x.state === "running").length, bad: c.filter(x => x.health === "unhealthy" || x.state === "restarting").length };
    };
    const out = [];
    for (const d of order) {
        const here = up.filter(x => x.dir === d);
        (here.length ? here : [null]).forEach((o, i) => out.push(Object.assign({ id: d + "|" + (i ? o.project : ""), dir: d, name: o ? o.project : _base(d), project: o ? o.project : "",
            files: o ? o.files : [], file: found[d] || (o ? _base(o.files[0]) : ""), saved: true }, count(o ? o.project : null))));
    }
    for (const o of up) if (!(o.dir in found))
        out.push(Object.assign({ id: o.dir + "|" + o.project, dir: o.dir, name: o.project, project: o.project, files: o.files, file: _base(o.files[0]), saved: false }, count(o.project)));
    return out.sort((a, b) => a.name.localeCompare(b.name));
}

function listArgv(script, list) { return [script, "list"].concat(list); }
function runArgv(script, action, s) {
    if (ACTIONS.indexOf(action) < 0 || !s || !s.dir || !s.file) return null;
    return [script, "run", action, s.dir, s.project].concat(s.files);
}
function readArgv(script, s, name) { return [script, "read", s.dir, name]; }
function writeArgv(script, s, name, md5) { return [script, "write", s.dir, name, md5 || "none"]; }
function parseFile(text) {
    const i = String(text).indexOf("\n");
    const md5 = i < 0 ? "" : text.slice(0, i);
    return /^([0-9a-f]{32}|none)$/.test(md5) ? { md5, text: text.slice(i + 1) } : null;
}
function plain(text) { return String(text).replace(/\r\n?|\u2028|\u2029/g, "\n").replace(/\u00a0/g, " "); }
function withEol(text, original) { return /\r\n/.test(original) ? String(text).replace(/\r?\n/g, "\r\n") : text; }
function errorOf(text) {
    const m = /docker-stack: \[(\w+)\] ([\s\S]*)$/.exec(String(text || ""));
    if (m) return m[1] === "invalid" ? { raw: m[2].trim() } : { key: ERRORS[m[1]] || "", raw: ERRORS[m[1]] ? "" : m[2].trim() };
    return { raw: String(text || "").trim().split("\n").slice(-4).join("\n") };
}

if (typeof module !== "undefined") module.exports = { ACTIONS, ERRORS, cleanDir, dirs, parse, listArgv, runArgv, readArgv, writeArgv, parseFile, plain, withEol, errorOf };
