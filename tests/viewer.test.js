const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), { spawnSync } = require("node:child_process");
const V = require("../lib/viewer.js");
const root = path.join(__dirname, "..");
const sandbox = () => fs.mkdtempSync(path.join(os.tmpdir(), "hd-view-"));

test("viewer: which files are pictures, folder and address of odd names", () => {
    assert.ok(V.isImage("/a/B.PNG") && V.isImage("/a/x.avif") && !V.isImage("/a/.png") && !V.isImage("/a/x.txt"));
    assert.ok(V.moves("/a.gif") && !V.moves("/a.png") && V.vector("/a.svg"));
    assert.equal(V.dirOf("/a.png"), "/");
    assert.equal(V.dirOf("/x/y/a.png"), "/x/y");
    assert.equal(V.uriOf("/x/a #1?%.png"), "file:///x/a%20%231%3F%25.png");
    assert.equal(V.uriOf("a.png"), "");
});

test("viewer: arguments come from numbered variables, only absolute paths", () => {
    const e = { SELL_APP_ARGC: "3", SELL_APP_ARG0: "/a\nb.png", SELL_APP_ARG1: "rel.png", SELL_APP_ARG2: "/c.png" };
    assert.deepEqual(V.args(k => e[k]), ["/a\nb.png", "/c.png"]);
    assert.deepEqual(V.args(() => null), []);
});

test("viewer: next and previous go round", () => {
    assert.equal(V.step(2, 1, 3), 0);
    assert.equal(V.step(0, -1, 3), 2);
    assert.equal(V.step(0, 1, 0), -1);
});

test("viewer: fit never enlarges past the limit, a quarter turn swaps the sides", () => {
    assert.equal(V.fitScale(2000, 1000, 1000, 1000, 1), 0.5);
    assert.equal(V.fitScale(10, 10, 1000, 1000, 1), 1);
    assert.equal(V.fitScale(0, 0, 1000, 1000, 1), 1);
    assert.deepEqual(V.turned(30, 20, 90), { w: 20, h: 30 });
    assert.deepEqual(V.turned(30, 20, 180), { w: 30, h: 20 });
});

test("viewer: zooming keeps the point under the pointer, panning stops at the edge", () => {
    const v = V.zoomAt({ scale: 1, x: 10, y: -20 }, 2, 100, 50);
    assert.equal((100 - v.x) / v.scale, 100 - 10);
    assert.equal((50 - v.y) / v.scale, 50 + 20);
    assert.deepEqual(V.clampPan({ scale: 1, x: 999, y: 5 }, 400, 100, 200, 200), { scale: 1, x: 100, y: 0 });
    assert.equal(V.clampScale(1000, 1), V.MAX_SCALE);
    assert.equal(V.clampScale(0.0001, 0.005), 0.005);
    assert.equal(V.percent(0.5, 2), 100);
});

test("viewer: details of a file", () => {
    assert.deepEqual(V.parseInfo("12 100\nimage/png\n"), { size: 12, mtime: 100000, mime: "image/png" });
    assert.equal(V.parseInfo(""), null);
    const d = sandbox();
    try {
        const f = path.join(d, "-a b.svg");
        fs.writeFileSync(f, '<svg xmlns="http://www.w3.org/2000/svg"/>');
        const a = V.infoArgv(f), r = spawnSync(a[0], a.slice(1), { encoding: "utf8" });
        assert.equal(V.parseInfo(r.stdout).size, 41);
    } finally { fs.rmSync(d, { recursive: true }); }
});

test("viewer: open with takes only a plain id and passes the file as one word", () => {
    assert.equal(V.launchArgv("../x", "/a"), null);
    assert.equal(V.launchArgv("", "/a"), null);
    const d = sandbox();
    try {
        fs.mkdirSync(path.join(d, "data/applications"), { recursive: true });
        fs.writeFileSync(path.join(d, "data/applications/org.x.Y.desktop"), "");
        fs.writeFileSync(path.join(d, "gio"), '#!/bin/sh\nprintf "%s|" "$@"\n', { mode: 0o755 });
        const a = V.launchArgv("org.x.Y", "/p/a b;c.png");
        const r = spawnSync(a[0], a.slice(1), { encoding: "utf8", env: { PATH: d + ":" + process.env.PATH, XDG_DATA_HOME: path.join(d, "data"), XDG_DATA_DIRS: "/none" } });
        assert.equal(r.stdout, `launch|${d}/data/applications/org.x.Y.desktop|/p/a b;c.png|`);
    } finally { fs.rmSync(d, { recursive: true }); }
});

test("app.sh: paths and addresses reach the app whole; an unknown app is refused", () => {
    const d = sandbox();
    try {
        fs.writeFileSync(path.join(d, "qs"), '#!/bin/sh\nprintf "%s|" "$@" "$SELL_APP_ARGC" "$SELL_APP_ARG0" "$SELL_APP_ARG1" "$SELL_APP_ARG2" "$SELL_APP_ARG3"\n', { mode: 0o755 });
        const run = (...a) => spawnSync("bash", [path.join(root, "scripts/app.sh"), ...a], { encoding: "utf8", cwd: d, env: { ...process.env, PATH: d + ":" + process.env.PATH } });
        const r = run("view", "file:///p/a%20%25%5Cn%C3%A9.png", "x y.png", "/z\\n.png", "file://host/q.png");
        assert.equal(r.stdout, `-p|${root}/app-view.qml|4|/p/a %\\né.png|${fs.realpathSync(d)}/x y.png|/z\\n.png|/q.png|`);
        assert.equal(run("nope").status, 2);
        assert.equal(run("../x").status, 2);
    } finally { fs.rmSync(d, { recursive: true }); }
});

test("desktop-entries.sh: writes valid entries, keeps a file the user made, --remove takes only its own", () => {
    const d = sandbox();
    try {
        const env = { ...process.env, HOME: d, XDG_DATA_HOME: path.join(d, "da ta"), XDG_CONFIG_HOME: path.join(d, "c$f g") };
        const run = (...a) => spawnSync("bash", [path.join(root, "scripts/desktop-entries.sh"), ...a], { encoding: "utf8", env });
        const f = path.join(d, "da ta/applications/dev.hoangducdt.sell.view.desktop");
        assert.equal(run().status, 0);
        assert.equal(run().status, 0);
        const s = fs.readFileSync(f, "utf8");
        assert.ok(s.includes(`Exec="${d}/c\\\\$f g/quickshell/hoangducdt/scripts/app.sh" view %F\n`), s);
        assert.deepEqual(fs.readdirSync(path.dirname(f)).filter(x => x.startsWith(".")), []);
        const files = path.join(path.dirname(f), "dev.hoangducdt.sell.files.desktop");
        const fsrc = fs.readFileSync(files, "utf8");
        assert.ok(fsrc.includes(`Exec="${d}/c\\\\$f g/quickshell/hoangducdt/scripts/app.sh" files %F\n`), fsrc);
        assert.match(fsrc, /^MimeType=inode\/directory;application\/zip;/m);
        assert.match(fsrc, /^Categories=.*FileManager;/m);
        const M = require("../lib/mimeapps.js");
        const found = spawnSync("sh", ["-c", M.HANDLERS_SH, "sh", "inode/directory"], { encoding: "utf8", env: { ...env, XDG_DATA_DIRS: path.join(d, "none") } });
        assert.deepEqual(M.parseHandlers(found.stdout), ["dev.hoangducdt.sell.files.desktop"]);
        assert.deepEqual(M.candidates([{ id: "dev.hoangducdt.sell.files", name: "Files", categories: ["System", "FileTools", "FileManager"] }], M.kind("files").cat, []).map(x => x.id), ["dev.hoangducdt.sell.files"]);
        if (spawnSync("sh", ["-c", "command -v desktop-file-validate"]).status === 0) {
            for (const g of [f, files]) {
                const v = spawnSync("desktop-file-validate", [g], { encoding: "utf8" });
                assert.equal(v.status, 0, g + v.stdout);
            }
        }
        fs.writeFileSync(path.join(path.dirname(f), "other.desktop"), "X-Sell-App=true\n");
        assert.equal(run("--remove").status, 0);
        assert.deepEqual(fs.readdirSync(path.dirname(f)).filter(x => x.endsWith(".desktop")), ["other.desktop"]);
        fs.writeFileSync(f, "mine\n");
        run(); run("--remove");
        assert.equal(fs.readFileSync(f, "utf8"), "mine\n");
    } finally { fs.rmSync(d, { recursive: true }); }
});

test("desktop-entries.sh: each app's own icon is installed beside its entry, a file the user made is kept, --remove takes ours", () => {
    const d = sandbox();
    try {
        const env = { ...process.env, HOME: d, XDG_DATA_HOME: path.join(d, "data"), XDG_CONFIG_HOME: path.join(d, "conf") };
        const run = (...a) => spawnSync("bash", [path.join(root, "scripts/desktop-entries.sh"), ...a], { encoding: "utf8", env });
        const icons = path.join(d, "data/icons/hicolor/scalable/apps"), apps = path.join(d, "data/applications");
        fs.mkdirSync(icons, { recursive: true });
        fs.writeFileSync(path.join(icons, "other.svg"), "x");
        assert.equal(run().status, 0);
        const entries = fs.readdirSync(apps);
        assert.ok(entries.length >= 4);
        for (const e of entries) {
            const name = /^Icon=(.*)$/m.exec(fs.readFileSync(path.join(apps, e), "utf8"))[1];
            assert.equal(name + ".desktop", e);
            assert.equal(fs.readFileSync(path.join(icons, name + ".svg"), "utf8"), fs.readFileSync(path.join(root, "assets/apps/icons", name + ".svg"), "utf8"));
        }
        assert.equal(fs.statSync(path.join(icons, "dev.hoangducdt.sell.view.svg")).mode & 0o777, 0o644);
        assert.deepEqual(fs.readdirSync(icons).filter(x => x.startsWith(".")), []);
        fs.writeFileSync(path.join(icons, "dev.hoangducdt.sell.view.svg"), "<svg/>");
        assert.equal(run().status, 0);
        assert.equal(run("--remove").status, 0);
        assert.deepEqual(fs.readdirSync(icons).sort(), ["dev.hoangducdt.sell.view.svg", "other.svg"]);
        assert.deepEqual(fs.readdirSync(apps), []);
    } finally { fs.rmSync(d, { recursive: true }); }
});

test("every window app of Sell has a launcher entry and an icon", () => {
    const apps = fs.readdirSync(root).map(f => /^app-(\w+)\.qml$/.exec(f)).filter(m => m && m[1] !== "greeter").map(m => m[1]);
    assert.ok(apps.includes("disks"));
    for (const a of apps) {
        const id = "dev.hoangducdt.sell." + a;
        assert.ok(fs.readFileSync(path.join(root, "app-" + a + ".qml"), "utf8").includes("AppId " + id + "\n"), a);
        assert.match(fs.readFileSync(path.join(root, "assets/apps", id + ".desktop"), "utf8"), new RegExp("^Exec=@APP@ " + a + "\\b", "m"));
        assert.match(fs.readFileSync(path.join(root, "assets/apps/icons", id + ".svg"), "utf8"), /^<svg /);
    }
});

test("apps run beside the shell: they start none of its background services", () => {
    const ok = new Set(["I18n", "Paths", "Sounds", "FilePicker", "Battery", "EditLang", "EmacsKeys"]);
    const asked = new Set(["modules/apps/play/PlayerTools.qml: Firewall"]);
    const names = fs.readdirSync(path.join(root, "services")).map(f => f.replace(/\.qml$/, ""));
    const seen = new Set(), bad = [];
    const visit = f => {
        if (seen.has(f)) return;
        seen.add(f);
        const s = fs.readFileSync(f, "utf8");
        for (const n of names) if (!ok.has(n) && !asked.has(path.relative(root, f) + ": " + n) && new RegExp("(^|[^\\w.\"/])" + n + "\\.[a-z]").test(s)) bad.push(path.relative(root, f) + ": " + n);
        for (const dir of [path.dirname(f), path.join(root, "components")])
            for (const c of fs.readdirSync(dir).filter(x => x.endsWith(".qml")))
                if (new RegExp("(^|[^\\w.])" + c.slice(0, -4) + "\\s*\\{").test(s)) visit(path.join(dir, c));
    };
    const walk = d => fs.readdirSync(d, { withFileTypes: true }).forEach(e => e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith(".qml") && visit(path.join(d, e.name)));
    walk(path.join(root, "modules/apps"));
    assert.ok(seen.size > 5);
    assert.deepEqual(bad, []);
});

test("the player reads the firewall only once its Play on a TV section is open", () => {
    const s = fs.readFileSync(path.join(root, "modules/apps/play/PlayerTools.qml"), "utf8");
    assert.match(s, /shut: section === "cast" && Firewall\.on/);
    assert.match(s, /win\.section === "cast" \? Firewall\.error/);
});

test("afterTrash: the viewer moves on from a trashed picture only if it is still showing it", () => {
    assert.equal(V.afterTrash("/a.png", "/a.png", "/b.png"), "/b.png");
    assert.equal(V.afterTrash("/c.png", "/a.png", "/b.png"), "/c.png");
    assert.equal(V.afterTrash("/a.png", "/a.png", ""), "");
    const w = require("node:fs").readFileSync(require("node:path").join(__dirname, "../modules/apps/view/ViewerWindow.qml"), "utf8");
    assert.match(w, /win\.file = V\.afterTrash\(win\.file, target, next\);/);
});

test("app names carry no brand suffix", () => {
    const dir = path.join(__dirname, "../assets/apps");
    for (const f of fs.readdirSync(dir).filter(x => x.endsWith(".desktop")))
        for (const line of fs.readFileSync(path.join(dir, f), "utf8").split("\n").filter(x => /^Name(\[|=)/.test(x)))
            assert.doesNotMatch(line, /Sell/i, f);
});

test("open with: one row for each app that can open the file, with its id and name, without the app itself", () => {
    const M = require("../lib/mimeapps.js");
    const apps = [{ id: "org.b", name: "B" }, { id: "org.a", name: "A" }, { id: "org.hid", name: "H", noDisplay: true }, { id: "me", name: "Me" }, { id: "org.no", name: "N" }];
    assert.deepEqual(M.openers(apps, ["org.a.desktop", "me.desktop", "org.hid.desktop"].concat(["org.b.desktop", "org.a.desktop"]), "me").map(a => [a.id, a.name]), [["org.a", "A"], ["org.b", "B"]]);
});

test("open with: an entry in a subfolder is found by its id; a failure is told", () => {
    const d = sandbox();
    try {
        fs.mkdirSync(path.join(d, "data/applications/sub"), { recursive: true });
        fs.writeFileSync(path.join(d, "data/applications/sub/x.desktop"), "");
        fs.writeFileSync(path.join(d, "gio"), '#!/bin/sh\nprintf "%s|" "$@"\n[ -z "$BAD" ]\n', { mode: 0o755 });
        fs.writeFileSync(path.join(d, "notify-send"), '#!/bin/sh\nprintf "NOTE:%s|" "$@"\n', { mode: 0o755 });
        const env = { PATH: d + ":" + process.env.PATH, XDG_DATA_HOME: path.join(d, "data"), XDG_DATA_DIRS: "/none" };
        const run = (id, more) => { const a = V.launchArgv(id, "/p/a", "không mở"); return spawnSync(a[0], a.slice(1), { encoding: "utf8", env: Object.assign({}, env, more) }).stdout; };
        assert.equal(run("sub-x"), `launch|${d}/data/applications/sub/x.desktop|/p/a|`);
        assert.match(run("sub-x", { BAD: "1" }), /NOTE:không mở\|$/);
        assert.match(run("gone"), /^NOTE:.*NOTE:không mở\|$/);
    } finally { fs.rmSync(d, { recursive: true }); }
});

test("app.sh: two files opened at the same moment go to one editor, also while it is still starting", async () => {
    const { spawn } = require("node:child_process");
    const d = sandbox();
    try {
        fs.writeFileSync(path.join(d, "qs"), `#!/bin/bash
if [ "$1" = ipc ]; then
    [ -e "${d}/ready" ] || exit 1
    case "$*" in *" raise") echo ok ;; *" openFile "*) echo "\${@: -1}" >> "${d}/handed"; echo ok ;; esac
    exit 0
fi
echo "$SELL_APP_ARG0" >> "${d}/started"
sleep 1; touch "${d}/ready"; sleep 4
`, { mode: 0o755 });
        const env = { ...process.env, PATH: d + ":" + process.env.PATH, XDG_RUNTIME_DIR: d };
        const go = f => new Promise(r => spawn("bash", [path.join(root, "scripts/app.sh"), "edit", f], { env, stdio: "ignore" }).on("exit", r));
        await Promise.all([go("/a.txt"), go("/b.txt")]);
        const lines = f => fs.readFileSync(path.join(d, f), "utf8").trim().split("\n");
        assert.equal(lines("started").length, 1);
        assert.deepEqual(lines("started").concat(lines("handed")).sort(), ["/a.txt", "/b.txt"]);
    } finally { fs.rmSync(d, { recursive: true }); }
});

test("app.sh: a link the window did not answer for is kept and handed over again; a refused one is not asked twice", async () => {
    const { spawn } = require("node:child_process");
    const d = sandbox();
    try {
        fs.writeFileSync(path.join(d, "qs"), `#!/bin/bash
if [ "$1" = ipc ]; then
    case "$*" in
        *" raise") echo ok ;;
        *" add bad"*|*"/bad") echo asked >> "${d}/bad"; echo no ;;
        *" add "*) if [ -e "${d}/fell" ]; then echo "\${@: -1}" >> "${d}/handed"; echo ok; else touch "${d}/fell"; exit 1; fi ;;
    esac
    exit 0
fi
echo "$SELL_APP_ARGC $SELL_APP_ARG0" >> "${d}/started"
`, { mode: 0o755 });
        const env = { ...process.env, PATH: d + ":" + process.env.PATH, XDG_RUNTIME_DIR: d };
        await new Promise(r => spawn("bash", [path.join(root, "scripts/app.sh"), "get", "/bad", "https://x.example/a"], { env, stdio: "ignore" }).on("exit", r));
        assert.equal(fs.readFileSync(path.join(d, "bad"), "utf8"), "asked\n");
        assert.equal(fs.readFileSync(path.join(d, "started"), "utf8"), "1 https://x.example/a\n", "the window left: a new one takes the link");
    } finally { fs.rmSync(d, { recursive: true }); }
});

test("app.sh: an editor that runs but does not answer is not joined by a second one; the user is told", async () => {
    const { spawn } = require("node:child_process");
    const d = sandbox();
    const stuck = spawn("bash", ["-c", 'exec -a "qs -p x/app-edit.qml" sleep 30']);
    try {
        fs.writeFileSync(path.join(d, "qs"), `#!/bin/bash\n[ "$1" = ipc ] && exit 1\necho x >> "${d}/started"\n`, { mode: 0o755 });
        fs.writeFileSync(path.join(d, "notify-send"), `#!/bin/bash\necho told >> "${d}/told"\n`, { mode: 0o755 });
        fs.writeFileSync(path.join(d, "sell-edit.pid"), String(stuck.pid));
        const env = { ...process.env, PATH: d + ":" + process.env.PATH, XDG_RUNTIME_DIR: d, SELL_APP_WAIT: "1" };
        const code = await new Promise(r => spawn("bash", [path.join(root, "scripts/app.sh"), "edit", "/a.txt"], { env, stdio: "ignore" }).on("exit", r));
        assert.equal(code, 1);
        assert.ok(!fs.existsSync(path.join(d, "started")));
        assert.equal(fs.readFileSync(path.join(d, "told"), "utf8"), "told\n");
    } finally { stuck.kill(); fs.rmSync(d, { recursive: true }); }
});

test("folders, disk images and 'show in folder' belong to Sell: the entries say so, the bus service is ours, a user's own is kept", () => {
    const d = sandbox();
    try {
        const env = { ...process.env, HOME: d, XDG_DATA_HOME: path.join(d, "data"), XDG_CONFIG_HOME: path.join(d, "conf"), DBUS_SESSION_BUS_ADDRESS: "" };
        const run = (...a) => spawnSync("bash", [path.join(root, "scripts/desktop-entries.sh"), ...a], { encoding: "utf8", env });
        const f = path.join(d, "data/dbus-1/services/org.freedesktop.FileManager1.service");
        assert.equal(run().status, 0);
        assert.equal(fs.readFileSync(f, "utf8"), `[D-BUS Service]\nName=org.freedesktop.FileManager1\nExec=${d}/conf/quickshell/hoangducdt/scripts/show-files.sh\n`);
        assert.match(fs.readFileSync(path.join(d, "data/applications/dev.hoangducdt.sell.disks.desktop"), "utf8"), /^Exec=.* disks %f\nMimeType=application\/x-raw-disk-image;/m);
        assert.equal(run("--remove").status, 0);
        assert.deepEqual(fs.readdirSync(path.dirname(f)), []);
        fs.writeFileSync(f, "mine\n");
        run(); run("--remove");
        assert.equal(fs.readFileSync(f, "utf8"), "mine\n");
        const spaced = { ...env, XDG_DATA_HOME: path.join(d, "two"), XDG_CONFIG_HOME: path.join(d, "a b") };
        const go = (...a) => spawnSync("bash", [path.join(root, "scripts/desktop-entries.sh"), ...a], { env: spaced });
        const g = path.join(d, "two/dbus-1/services/org.freedesktop.FileManager1.service");
        go();
        assert.ok(fs.readFileSync(g, "utf8").endsWith(`Exec="${d}/a b/quickshell/hoangducdt/scripts/show-files.sh"\n`));
        go("--remove");
        assert.ok(!fs.existsSync(g));
    } finally { fs.rmSync(d, { recursive: true }); }
});

test("show-files.sh: Sell unless another file manager was chosen or Sell's helper is missing", () => {
    const d = sandbox();
    try {
        const stub = (n, b) => fs.writeFileSync(path.join(d, n), "#!/bin/bash\n" + b + "\n", { mode: 0o755 });
        for (const n of ["nautilus", "sell-files"]) stub(n, `echo "${n} $*"`);
        const go = chosen => {
            stub("xdg-mime", `echo ${chosen}`);
            return spawnSync("bash", [path.join(root, "scripts/show-files.sh")], { encoding: "utf8", env: { PATH: d + ":/usr/bin:/bin", HOME: d, SELL_FILES_BINDIR: d, SELL_FILES_BUILD: path.join(d, "none") } }).stdout.trim();
        };
        const ours = `sell-files show --app ${root}/scripts/app.sh`;
        assert.equal(go("dev.hoangducdt.sell.files.desktop"), ours);
        assert.equal(go(""), ours);
        assert.equal(go("org.gnome.Nautilus.desktop"), "nautilus --gapplication-service");
        fs.rmSync(path.join(d, "sell-files"));
        assert.equal(go("dev.hoangducdt.sell.files.desktop"), "nautilus --gapplication-service");
    } finally { fs.rmSync(d, { recursive: true }); }
});

test("the dock pins Sell's file manager, not another one", () => {
    assert.doesNotMatch(fs.readFileSync(path.join(root, "lib/defaults.js"), "utf8"), /Nautilus/);
    assert.deepEqual(require("../lib/filebrowser.js").showList('["/a%20b",3,"x"]'), ["/a%20b"]);
    assert.deepEqual(require("../lib/filebrowser.js").showList("no"), []);
});
