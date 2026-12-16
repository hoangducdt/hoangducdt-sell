const test = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const G = require("../lib/geoclue.js");

test("parse: off, in use with clients, in use without readable clients", () => {
    assert.deepEqual(G.parse("@off\n"), { running: false, inUse: false, apps: [] });
    assert.deepEqual(G.parse(""), { running: false, inUse: false, apps: [] });
    const t = ["@inuse b true", '@client b true|s "firefox"', '@client b false|s "org.gnome.Weather"',
               '@client b true|s ""', '@client b true|s "firefox"', "@client |"].join("\n");
    assert.deepEqual(G.parse(t), { running: true, inUse: true, apps: ["firefox", "?"] });
    assert.deepEqual(G.parse("@inuse b true\n"), { running: true, inUse: true, apps: ["?"] });
    assert.deepEqual(G.parse('@inuse b false\n@client b true|s "x"'), { running: true, inUse: false, apps: [] });
});

test("isChange: property / owner changes, not location updates", () => {
    assert.ok(G.isChange("/org/freedesktop/GeoClue2/Manager: org.freedesktop.DBus.Properties.PropertiesChanged ('org.freedesktop.GeoClue2.Manager', {'InUse': <true>}, @as [])"));
    assert.ok(G.isChange("The name org.freedesktop.GeoClue2 is now owned by :1.88"));
    assert.ok(G.isChange("The name org.freedesktop.GeoClue2 does not have an owner"));
    assert.ok(!G.isChange("/org/freedesktop/GeoClue2/Client/1: org.freedesktop.GeoClue2.Client.LocationUpdated (objectpath '/a', objectpath '/b')"));
    assert.ok(!G.isChange(""));
});

test("CHECK_SH: geoclue not running → @off (never starts it); running → state read", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gc-"));
    try {
        fs.writeFileSync(path.join(dir, "gdbus"), "#!/bin/sh\necho '(false,)'\n", { mode: 0o755 });
        fs.writeFileSync(path.join(dir, "busctl"), "#!/bin/sh\necho called >> \"$(dirname \"$0\")/busctl.log\"\n", { mode: 0o755 });
        const off = spawnSync("/bin/sh", ["-c", G.CHECK_SH], { env: { PATH: dir + ":/usr/bin:/bin" }, encoding: "utf8" });
        assert.equal(off.stdout, "@off\n");
        assert.ok(!fs.existsSync(path.join(dir, "busctl.log")));
        fs.writeFileSync(path.join(dir, "gdbus"), "#!/bin/sh\necho '(true,)'\n", { mode: 0o755 });
        fs.writeFileSync(path.join(dir, "busctl"), [
            "#!/bin/sh",
            'case "$*" in',
            '  *"--list tree"*) printf "/\\n/org/freedesktop/GeoClue2\\n/org/freedesktop/GeoClue2/Client/3\\n/org/freedesktop/GeoClue2/Client/3/Location/1\\n" ;;',
            '  *Manager*InUse*) echo "b true" ;;',
            '  *Client/3*Active*) echo "b true" ;;',
            '  *Client/3*DesktopId*) echo \'s "firefox"\' ;;',
            "esac"].join("\n") + "\n", { mode: 0o755 });
        const on = spawnSync("/bin/sh", ["-c", G.CHECK_SH], { env: { PATH: dir + ":/usr/bin:/bin" }, encoding: "utf8" });
        assert.deepEqual(G.parse(on.stdout), { running: true, inUse: true, apps: ["firefox"] });
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
