const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), { spawnSync } = require("node:child_process");
const L = require("../lib/syslook.js");
const root = path.join(__dirname, "..");

test("liveIcons: only while the theme in use is the shell's choice and not the one it started with", () => {
    const W = L.ICON_WRAPPER;
    assert.deepEqual(L.liveIcons("Adwaita", "Tela", "Tela", "", false), ["Tela"]);
    assert.deepEqual(L.liveIcons("Adwaita", W, "Tela", "breeze", false), ["Tela", "breeze"]);
    assert.deepEqual(L.liveIcons("Tela", "Tela", "Tela", "", true), [], "back to the one it started with");
    assert.deepEqual(L.liveIcons(W, W, "Tela", "breeze", false), [], "started with the wrapper");
    assert.deepEqual(L.liveIcons(W, W, "Tela", "Papirus", true), ["Tela", "Papirus"], "same wrapper name, another fallback picked");
    assert.deepEqual(L.liveIcons("Papirus", "Papirus", "Tela", "", false), [], "another tool changed the system's theme");
    assert.deepEqual(L.liveIcons("Adwaita", undefined, "Tela", "", false), [], "the system's theme not read yet");
    assert.deepEqual(L.liveIcons("Adwaita", "", "", "", false), []);
});

test("iconFile: the file of a name as a url; unknown names, paths and Object's own names give nothing", () => {
    const m = L.parseIconIndex("firefox\t/i/a b#1/firefox.svg\njunk\n\t/x\nnone\t\n");
    assert.equal(L.iconFile(m, "firefox"), "file:///i/a%20b%231/firefox.svg");
    assert.equal(L.iconFile(m, "image://icon/firefox"), "file:///i/a%20b%231/firefox.svg");
    for (const n of ["nope", "", undefined, "/abs/firefox.svg", "constructor", "none", "junk"]) assert.equal(L.iconFile(m, n), "", String(n));
});

test("icon-index.sh: first theme wins, then what they inherit, hicolor last; no panel / symbolic icons", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "hd-icons-"));
    try {
        const put = (t, f) => { const p = path.join(d, "data/icons", t, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, "x"); };
        const theme = (t, inh) => { put(t, "index.theme"); fs.writeFileSync(path.join(d, "data/icons", t, "index.theme"), "[Icon Theme]\nInherits=" + inh + "\nDirectories=x\n"); };
        theme("One", "hicolor,Base"); theme("Two", "One"); theme("Base", "One"); theme("hicolor", "");
        put("One", "16/apps/a.svg"); put("One", "scalable/apps/a.svg"); put("One", "22/panel/p.svg"); put("One", "symbolic/apps/s.svg");
        put("Two", "48x48/apps/a.png"); put("Two", "48x48/apps/b.png"); put("Two", "256x256/apps/b.png");
        put("Base", "apps/48/c.svg"); put("hicolor", "48x48/apps/c.png"); put("hicolor", "48x48/apps/d.png");
        const r = spawnSync("bash", [path.join(root, "scripts/icon-index.sh"), "One", "Two", "../x", "gone"], { encoding: "utf8",
            env: { PATH: process.env.PATH, HOME: path.join(d, "home"), XDG_DATA_HOME: path.join(d, "none"), XDG_DATA_DIRS: path.join(d, "data") } });
        const got = Object.fromEntries(r.stdout.trim().split("\n").map(l => l.split("\t")).map(([n, f]) => [n, path.relative(path.join(d, "data/icons"), f)]));
        assert.deepEqual(got, { a: "One/scalable/apps/a.svg", b: "Two/256x256/apps/b.png", c: "Base/apps/48/c.svg", d: "hicolor/48x48/apps/d.png" });
        assert.equal(r.stderr, "");
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test("every app icon goes through services/Icons.qml (else it keeps the theme the shell started with; an app in modules/apps reads the theme each time it opens)", () => {
    const bad = [];
    const walk = d => { for (const e of fs.readdirSync(path.join(root, d), { withFileTypes: true })) {
        const p = path.join(d, e.name);
        if (e.isDirectory()) { if (p !== path.join("modules", "apps")) walk(p); }
        else if (p.endsWith(".qml") && p !== path.join("services", "Icons.qml") && fs.readFileSync(path.join(root, p), "utf8").includes("Quickshell.iconPath(")) bad.push(p);
    } };
    for (const d of ["components", "modules", "services"]) walk(d);
    assert.deepEqual(bad, []);
});

test("a window or app without an icon name gets the fallback icon, not an address with no name in it", () => {
    const src = fs.readFileSync(path.join(root, "services/Icons.qml"), "utf8");
    const body = /function path\(name: string, fallback: var\): string \{([\s\S]*?)\n {4}\}/.exec(src)[1];
    const asked = [];
    const Quickshell = { iconPath: (n, f) => { asked.push(n); return "image://icon/" + n + (typeof f === "string" ? "?fallback=" + f : ""); } };
    const icon = new Function("name", "fallback", "L", "files", "known", "ask", "Quickshell", "path", body);
    const go = (n, f) => icon(n, f, L, {}, {}, () => {}, Quickshell, go);
    assert.equal(go("", "application-x-executable"), "image://icon/application-x-executable");
    assert.equal(go("firefox", "application-x-executable"), "image://icon/firefox?fallback=application-x-executable");
    assert.deepEqual(asked, ["application-x-executable", "firefox"]);
});
