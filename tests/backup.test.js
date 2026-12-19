// 6.157.4: the scheduled restic backup in Settings (lib/backup.js, scripts/backup.sh)
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync, spawnSync } = require("node:child_process");
const B = require("../lib/backup.js");

// the unit as hoangducdt-dot modules/77-backup.sh writes it
const SERVICE = `[Unit]
Description=Sao lưu home (hoangducdt-dot, restic)
OnFailure=hoangducdt-backup-failed.service

[Service]
Type=oneshot
Nice=19
IOSchedulingClass=idle
ExecStart=/usr/bin/restic -r "/mnt/data/Backups" --password-file "/home/u/.config/hoangducdt-dot/backup.key" backup --one-file-system --exclude-caches --exclude "%h/.cache" "%h"
ExecStartPost=/usr/bin/restic -r "/mnt/data/Backups" --password-file "/home/u/.config/hoangducdt-dot/backup.key" forget --keep-daily 7 --keep-weekly 4 --keep-monthly 6 --prune
`;

test("parseService: the repository, its key, what is kept; another unit → null", () => {
    assert.deepStrictEqual(B.parseService(SERVICE), { repo: "/mnt/data/Backups", key: "/home/u/.config/hoangducdt-dot/backup.key", keep: { daily: 7, weekly: 4, monthly: 6 } });
    assert.strictEqual(B.parseService(""), null);
    assert.strictEqual(B.parseService("[Service]\nExecStart=/usr/bin/true\n"), null);
});

test("parseShow / stamp / status", () => {
    const svc = B.parseShow("ActiveState=inactive\nResult=success\nExecMainExitTimestamp=@1797606000\n");
    const timer = B.parseShow("NextElapseUSecRealtime=@1797609600\nLastTriggerUSec=@1797606000\nUnitFileState=enabled\n");
    assert.deepStrictEqual(B.status(svc, timer), { running: false, failed: false, last: 1797606000000, next: 1797609600000, enabled: true });
    assert.strictEqual(B.stamp(""), 0);
    assert.strictEqual(B.stamp("n/a"), 0);
    const bad = B.status(B.parseShow("ActiveState=failed\nResult=exit-code\nExecMainExitTimestamp=\n"), B.parseShow("UnitFileState=disabled\nLastTriggerUSec=@100\n"));
    assert.deepStrictEqual(bad, { running: false, failed: true, last: 100000, next: 0, enabled: false });
    assert.strictEqual(B.status(B.parseShow("ActiveState=activating\nResult=success\n"), {}).running, true);
    // a running backup is not "failed", whatever its last result
    assert.strictEqual(B.status(B.parseShow("ActiveState=activating\nResult=exit-code\n"), {}).failed, false);
    // nothing read (no systemd answering): neither
    assert.deepStrictEqual(B.status({}, {}), { running: false, failed: false, last: 0, next: 0, enabled: false });
});

test("parseSnapshots: newest first, the summary read; junk → null", () => {
    const json = JSON.stringify([
        { id: "a".repeat(64), short_id: "aaaaaaaa", time: "2026-12-01T00:10:00+07:00", paths: ["/home/u"], hostname: "pc", summary: { total_files_processed: 10, total_bytes_processed: 2048, data_added: 512 } },
        { id: "b".repeat(64), short_id: "bbbbbbbb", time: "2026-12-02T00:10:00+07:00", paths: ["/home/u"], hostname: "pc" },
        { id: "not-hex", time: "2026-12-03T00:00:00Z" }
    ]);
    const l = B.parseSnapshots(json);
    assert.deepStrictEqual(l.map(s => s.short), ["bbbbbbbb", "aaaaaaaa"]);
    assert.deepStrictEqual([l[1].files, l[1].bytes, l[1].added], [10, 2048, 512]);
    assert.deepStrictEqual([l[0].files, l[0].bytes], [0, 0]);
    assert.deepStrictEqual(B.parseSnapshots("[]"), []);
    assert.strictEqual(B.parseSnapshots("Fatal: wrong password"), null);
    assert.strictEqual(B.parseSnapshots("{}"), null);
});

test("calendar ↔ parseSchedule; only these forms (the script's check too)", () => {
    for (const [f, h] of [["6h", 0], ["daily", 3], ["daily", 0], ["weekly", 21]]) {
        const c = B.calendar(f, h);
        assert.match(c, B.CAL_RE);
        assert.deepStrictEqual(B.parseSchedule("[Timer]\nOnCalendar=\nOnCalendar=" + c + "\n"), { freq: f, hour: f === "6h" ? 0 : h });
    }
    assert.strictEqual(B.calendar("daily", 7), "*-*-* 07:00:00");
    assert.strictEqual(B.calendar("weekly", 30), "Mon *-*-* 23:00:00");
    assert.strictEqual(B.calendar("yearly", 1), null);
    assert.deepStrictEqual(B.parseSchedule(""), { freq: "daily", hour: 0, custom: false });
    assert.deepStrictEqual(B.parseSchedule("[Timer]\nOnCalendar=Sat 04:00\n"), { freq: "daily", hour: 0, custom: true });
});

test("unitArgv: this unit only, the known actions only", () => {
    assert.deepStrictEqual(B.unitArgv("start"), ["systemctl", "--user", "start", "--no-block", "hoangducdt-backup.service"]);
    assert.deepStrictEqual(B.unitArgv("disable"), ["systemctl", "--user", "disable", "--now", "hoangducdt-backup.timer"]);
    assert.strictEqual(B.unitArgv("mask"), null);
});

test("snapshotsArgv / restoreArgv: absolute paths, a snapshot id, no '..'", () => {
    const r = "/mnt/data/Backups", k = "/home/u/.config/hoangducdt-dot/backup.key", id = "a".repeat(64);
    assert.deepStrictEqual(B.snapshotsArgv(r, k), ["restic", "-r", r, "--password-file", k, "snapshots", "--json", "--no-lock"]);
    assert.strictEqual(B.snapshotsArgv("", k), null);
    assert.deepStrictEqual(B.restoreArgv(r, k, id, "/home/u/Restored", ""), ["restic", "-r", r, "--password-file", k, "restore", id, "--target", "/home/u/Restored"]);
    assert.deepStrictEqual(B.restoreArgv(r, k, id, "/tmp/x", "/home/u/Docs").slice(-2), ["--include", "/home/u/Docs"]);
    assert.strictEqual(B.restoreArgv(r, k, "latest; rm", "/tmp/x", ""), null);
    assert.strictEqual(B.restoreArgv(r, k, id, "relative", ""), null);
    assert.strictEqual(B.restoreArgv(r, k, id, "/", ""), null);
    assert.strictEqual(B.restoreArgv(r, k, id, "/tmp/../etc", ""), null);
    assert.strictEqual(B.restoreArgv(r, k, id, "/tmp/x", "Docs"), null);
    assert.strictEqual(B.restoreArgv(r, k, id, "/tmp/x\n", ""), null);
});

test("restoreTarget / sameDisk / size", () => {
    const t = B.restoreTarget("/home/u/", { time: new Date(2026, 11, 2, 1, 0).getTime(), short: "bbbbbbbb" }, "Bản khôi phục");
    assert.strictEqual(t, "/home/u/Bản khôi phục/2026-12-02-bbbbbbbb");
    assert.ok(B.sameDisk("/home/u/Backups", "/home/u"));
    assert.ok(!B.sameDisk("/home/user2/B", "/home/u"));
    assert.ok(!B.sameDisk("/mnt/data", "/home/u"));
    assert.strictEqual(B.size(512), "512 B");
    assert.strictEqual(B.size(1536), "1.5 KB");
    assert.strictEqual(B.size(20 * 1073741824), "20 GB");
});

// ── scripts/backup.sh on a HOME of its own (systemctl stubbed: never the real user manager) ──
function sandbox() {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "sell-backup-"));
    const bin = path.join(d, "bin"), log = path.join(d, "systemctl.log");
    fs.mkdirSync(bin);
    fs.writeFileSync(path.join(bin, "systemctl"), `#!/bin/sh\necho "$*" >> "${log}"\n[ "$2" = is-active ] && exit 0\nexit 0\n`, { mode: 0o755 });
    const env = { ...process.env, HOME: d, XDG_CONFIG_HOME: path.join(d, "config"), XDG_STATE_HOME: path.join(d, "state"), PATH: bin + ":" + process.env.PATH };
    const run = (...a) => spawnSync(path.join(__dirname, "..", "scripts", "backup.sh"), a, { env, encoding: "utf8" });
    return { d, log, run };
}

test("backup.sh schedule: the drop-in written / removed, a bad calendar refused, the timer restarted", () => {
    const s = sandbox();
    const f = path.join(s.d, "config", "systemd", "user", B.DROPIN);
    assert.strictEqual(s.run("schedule", B.calendar("weekly", 3)).status, 0);
    assert.deepStrictEqual(B.parseSchedule(fs.readFileSync(f, "utf8")), { freq: "weekly", hour: 3 });
    assert.match(fs.readFileSync(s.log, "utf8"), /--user daemon-reload\n[^]*--user restart hoangducdt-backup\.timer/);
    for (const bad of ["*-*-* 3:00", "daily\nExecStart=/bin/sh", "Mon *-*-* 24:00:00", ""]) {
        const r = s.run("schedule", bad);
        assert.strictEqual(r.status, 2, bad);
    }
    assert.deepStrictEqual(B.parseSchedule(fs.readFileSync(f, "utf8")), { freq: "weekly", hour: 3 });
    assert.strictEqual(s.run("schedule", "default").status, 0);
    assert.ok(!fs.existsSync(f) && !fs.existsSync(path.dirname(f)));
    fs.rmSync(s.d, { recursive: true, force: true });
});

test("backup.sh set-repo: options.env's BACKUP_REPO replaced (%q), the rest kept, backed up, 0600", () => {
    const s = sandbox();
    const dir = path.join(s.d, "state", "hoangducdt-dot"), f = path.join(dir, "options.env");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(f, "AUR_REVIEW=yes\nBACKUP_REPO=/old\n");
    assert.strictEqual(s.run("set-repo", "/mnt/My Backups").status, 0);
    const text = fs.readFileSync(f, "utf8");
    assert.strictEqual(text, "AUR_REVIEW=yes\nBACKUP_REPO=/mnt/My\\ Backups\n");
    // the mode as stat(1) prints it: no fs check of the path before it is read again (CodeQL js/file-system-race)
    assert.strictEqual(execFileSync("stat", ["-c", "%a", f], { encoding: "utf8" }).trim(), "600");
    // read back as the installer does (bash, printf %q undone without eval: here by bash itself)
    assert.strictEqual(execFileSync("bash", ["-c", 'v="$(sed -n "s/^BACKUP_REPO=//p" "$1")"; eval "printf %s $v"', "sh", f], { encoding: "utf8" }), "/mnt/My Backups");
    assert.strictEqual(fs.readdirSync(path.join(s.d, "state", "hoangducdt", "cfg-backups")).filter(n => n.startsWith("options.env.")).length, 1);
    for (const bad of ["relative", "/a/../etc", "/a\nAUR_REVIEW=no", ""]) assert.strictEqual(s.run("set-repo", bad).status, 2, bad);
    assert.strictEqual(fs.readFileSync(f, "utf8"), text);
    fs.rmSync(s.d, { recursive: true, force: true });
});
