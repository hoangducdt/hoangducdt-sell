// 6.157.3: OneDrive in Settings (lib/onedrive.js)
const test = require("node:test");
const assert = require("node:assert");
const O = require("../lib/onedrive.js");

test("sections / parseConfig / syncDir / syncList / interval", () => {
    const s = O.sections("@@INSTALLED\nyes\n@@CONFIG\n# x\nsync_dir = \"/data/OneDrive\"\nmonitor_interval = \"600\"\n# sync_dir = \"/no\"\n@@LIST\nData/A\n# c\n\nData/B\n");
    assert.strictEqual(s.INSTALLED.trim(), "yes");
    const c = O.parseConfig(s.CONFIG);
    assert.deepStrictEqual(c, { sync_dir: "/data/OneDrive", monitor_interval: "600" });
    assert.strictEqual(O.syncDir(c, "/home/u"), "/data/OneDrive");
    assert.strictEqual(O.syncDir({}, "/home/u/"), "/home/u/OneDrive");
    assert.deepStrictEqual(O.syncList(s.LIST), ["Data/A", "Data/B"]);
    assert.deepStrictEqual(O.interval(c), { n: 10, unit: "min" });
    assert.deepStrictEqual(O.interval({ monitor_interval: "7200" }), { n: 2, unit: "h" });
    assert.deepStrictEqual(O.interval({ monitor_interval: "45" }), { n: 45, unit: "s" });
    assert.deepStrictEqual(O.interval({}), { n: 5, unit: "min" });
});

test("mountArgv: the rclone unit only, the known actions only; mountPoint", () => {
    assert.deepStrictEqual(O.mountArgv("start"), ["systemctl", "--user", "start", "rclone-onedrive.service"]);
    assert.strictEqual(O.mountArgv("mask"), null);
    assert.strictEqual(O.mountPoint("gdrive: /home/u/G\nonedrive: /data/One\\x20Drive\n"), "/data/One Drive");
    assert.strictEqual(O.mountPoint(""), "");
});
