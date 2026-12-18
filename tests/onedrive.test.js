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

test("setOption (6.157.3.1): in place, default / empty removes, appended when new, comments kept; junk refused", () => {
    const t = '# my notes\nsync_dir = "/data/One"\nmonitor_interval = "300"\n# skip_file = "old"\n';
    assert.strictEqual(O.setOption(t, "monitor_interval", "600"), '# my notes\nsync_dir = "/data/One"\nmonitor_interval = "600"\n# skip_file = "old"\n');
    assert.strictEqual(O.setOption(t, "monitor_interval", "300"), '# my notes\nsync_dir = "/data/One"\n# skip_file = "old"\n', "the default: no line");
    assert.strictEqual(O.setOption(t, "skip_dotfiles", "true"), t + 'skip_dotfiles = "true"\n');
    assert.strictEqual(O.setOption("", "threads", "4"), 'threads = "4"\n');
    for (const [k, v] of [["threads", "0"], ["threads", "17"], ["monitor_interval", "60"], ["skip_dotfiles", "yes"], ["skip_file", 'a"b'],
                          ["skip_file", "a\nsync_dir = \"/\""], ["sync_dir", "relative"], ["nope", "1"], ["rate_limit", "-1"]])
        assert.strictEqual(O.setOption(t, k, v), null, k + "=" + v);
});

test("mode ↔ upload_only / download_only; valueOf defaults; listText; resync command", () => {
    assert.strictEqual(O.modeOf({}), "both");
    assert.strictEqual(O.modeOf({ download_only: "true" }), "download");
    const up = O.setMode('sync_dir = "/x"\ndownload_only = "true"\n', "upload");
    assert.strictEqual(up, 'sync_dir = "/x"\nupload_only = "true"\n');
    assert.strictEqual(O.setMode(up, "both"), 'sync_dir = "/x"\n');
    assert.strictEqual(O.valueOf({}, "threads"), "8");
    assert.strictEqual(O.listText([" Data/A ", "", "!Data/A/tmp"]), "Data/A\n!Data/A/tmp\n");
    assert.strictEqual(O.listText([]), "");
    assert.strictEqual(O.listText(["a\u0001"]), null);
    assert.match(O.RESYNC_CMD, /--resync --resync-auth/);
    assert.ok(O.OPTIONS.filter(o => o.resync).map(o => o.key).includes("sync_dir"));
});

test("app-cfg-write.sh onedrive / onedrive-list: the client's form only, backup kept", () => {
    const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), { spawnSync } = require("node:child_process");
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "hd-od-"));
    try {
        const env = { ...process.env, HOME: home, XDG_CONFIG_HOME: path.join(home, ".config"), XDG_STATE_HOME: path.join(home, ".state") };
        const w = (kind, input) => spawnSync("bash", [path.join(__dirname, "../scripts/app-cfg-write.sh"), kind], { encoding: "utf8", env, input });
        assert.equal(w("onedrive", '# c\nsync_dir = "/x"\n\nthreads = "4"\n').status, 0);
        assert.equal(fs.readFileSync(path.join(home, ".config/onedrive/config"), "utf8"), '# c\nsync_dir = "/x"\n\nthreads = "4"\n');
        for (const bad of ['sync_dir = /x\n', 'sync_dir = "a"b"\n', 'rm -rf /\n', 'x = "a\\"\n'])
            assert.equal(w("onedrive", bad).status, 2, bad);
        assert.equal(w("onedrive-list", "Data/A\n!Data/A/tmp\n").status, 0);
        assert.equal(w("onedrive-list", "a\u0007b\n").status, 2);
        assert.equal(w("onedrive", 'threads = "2"\n').status, 0, "a second write: the first one backed up");
        assert.ok(fs.readdirSync(path.join(home, ".state/hoangducdt/cfg-backups")).some(f => f.startsWith("onedrive-")));
    } finally { fs.rmSync(home, { recursive: true, force: true }); }
});
