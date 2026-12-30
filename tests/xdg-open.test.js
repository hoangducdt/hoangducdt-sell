"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const { spawnSync } = require("node:child_process");

const root = path.join(__dirname, "..");
const has = (c) => spawnSync("sh", ["-c", `command -v ${c}`]).status === 0;

test("xdg-open on a plain desktop hands a folder to the shell's file manager, not to the browser", { skip: !has("xdg-open") || !has("xdg-mime") }, () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "sell-xdg-"));
    try {
        const app = path.join(home, ".config/quickshell/hoangducdt/scripts/app.sh"), log = path.join(home, "log"), bin = path.join(home, "bin"), folder = path.join(home, "Thư mục");
        for (const d of [path.dirname(app), bin, folder]) fs.mkdirSync(d, { recursive: true });
        fs.writeFileSync(app, `#!/bin/sh\nprintf '%s|' "$@" > '${log}'\n`, { mode: 0o755 });
        fs.writeFileSync(path.join(bin, "firefox"), `#!/bin/sh\necho browser > '${log}'\n`, { mode: 0o755 });
        const env = { PATH: `${bin}:/usr/bin:/bin`, HOME: home, XDG_CURRENT_DESKTOP: "niri", WAYLAND_DISPLAY: "none", BROWSER: "firefox", XDG_DATA_DIRS: "/nowhere", XDG_CONFIG_DIRS: "/nowhere" };
        assert.equal(spawnSync("bash", [path.join(root, "scripts/desktop-entries.sh")], { env }).status, 0);
        fs.writeFileSync(path.join(home, ".config/mimeapps.list"), "[Default Applications]\ninode/directory=dev.hoangducdt.sell.files.desktop\n");
        spawnSync("xdg-open", [folder], { env, timeout: 15000 });
        assert.equal(fs.readFileSync(log, "utf8"), `files|${folder}|`);
    } finally { fs.rmSync(home, { recursive: true, force: true }); }
});

test("desktop paths must fit on one line", t => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "sell-entry-"));
    t.after(() => fs.rmSync(home, { recursive: true, force: true }));
    const env = { HOME: home, PATH: "/usr/bin:/bin", XDG_CONFIG_HOME: path.join(home, "two\nlines") };
    assert.notEqual(spawnSync("bash", [path.join(root, "scripts/desktop-entries.sh")], { env }).status, 0);
});

test("a literal backslash in the executable survives both desktop-entry decoding steps", t => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "sell-entry-"));
    t.after(() => fs.rmSync(home, { recursive: true, force: true }));
    const env = { HOME: home, PATH: "/usr/bin:/bin", XDG_CONFIG_HOME: path.join(home, "a\\b") };
    assert.equal(spawnSync("bash", [path.join(root, "scripts/desktop-entries.sh")], { env }).status, 0);
    const entry = fs.readFileSync(path.join(home, ".local/share/applications/dev.hoangducdt.sell.files.desktop"), "utf8");
    assert.ok(entry.includes("a" + "\\".repeat(4) + "b/quickshell"));
});
