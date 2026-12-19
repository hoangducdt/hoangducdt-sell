const test = require("node:test");
const assert = require("node:assert");
const P = require("../lib/printers.js");

// LC_ALL=C lpstat -p -d -o (CUPS 2.4)
const OUT = [
    "printer Office is idle.  enabled since Wed 16 Dec 2026 03:00:00 PM",
    "printer HP_LaserJet now printing HP_LaserJet-12.  enabled since Wed 16 Dec 2026 03:05:00 PM",
    "printer Old-Brother disabled since Tue 15 Dec 2026 09:00:00 AM -",
    "\tPaused by user",
    "system default destination: HP_LaserJet",
    "HP_LaserJet-12          hoang             2048   Wed 16 Dec 2026 03:05:00 PM",
    "HP_LaserJet-13          lan             1048576   Wed 16 Dec 2026 03:06:00 PM",
    "Old-Brother-4           hoang              512   Tue 15 Dec 2026 08:59:00 AM",
    ""
].join("\n");

test("parse reads printers, their state, the default one and the queue", () => {
    const r = P.parse(OUT);
    assert.deepEqual(r.printers.map(p => [p.name, p.state, p.job, p.reason, p.isDefault]), [
        ["Office", "idle", "", "", false],
        ["HP_LaserJet", "printing", "HP_LaserJet-12", "", true],
        ["Old-Brother", "disabled", "", "Paused by user", false]]);
    assert.equal(r.default, "HP_LaserJet");
    assert.deepEqual(r.jobs.map(j => [j.id, j.printer, j.user, j.size, j.printing]), [
        ["HP_LaserJet-12", "HP_LaserJet", "hoang", 2048, true],
        ["HP_LaserJet-13", "HP_LaserJet", "lan", 1048576, false],
        ["Old-Brother-4", "Old-Brother", "hoang", 512, false]]);
    assert.equal(r.running, true);
});

test("parse: no printers, no scheduler, older 'is now printing' wording, junk", () => {
    assert.deepEqual(P.parse("lpstat: No destinations added.\nno system default destination\n"),
                     { running: true, printers: [], jobs: [], default: "" });
    assert.equal(P.parse("lpstat: Scheduler is not running.\n").running, false);
    assert.equal(P.parse("lpstat: Unable to connect to server: Connection refused\n").running, false);
    assert.equal(P.parse("printer X is now printing X-3.  enabled since …").printers[0].state, "printing");
    assert.deepEqual(P.parse(null).printers, []);
    assert.equal(P.parse("printer HP.Laser now printing HP.Laser-12.  enabled since …").printers[0].job, "HP.Laser-12");
    // a job line of a printer not listed: its printer from the id
    assert.equal(P.parse("Ghost-7   me   10   date").jobs[0].printer, "Ghost");
});

test("cancelArgv / cancelAllArgv accept only names lpstat gives (no option injection)", () => {
    assert.deepEqual(P.cancelArgv("HP_LaserJet-12"), ["cancel", "HP_LaserJet-12"]);
    assert.equal(P.cancelArgv("-a"), null);
    assert.equal(P.cancelArgv("x-12; rm"), null);
    assert.equal(P.cancelArgv("Office"), null);          // no job number
    assert.deepEqual(P.cancelAllArgv("Old-Brother"), ["cancel", "-a", "Old-Brother"]);
    assert.equal(P.cancelAllArgv("-u"), null);
    assert.equal(P.cancelAllArgv("a b"), null);
    assert.equal(P.cancelAllArgv(""), null);
});

test("addArgv opens the system printer tool, else the CUPS web page", () => {
    assert.deepEqual(P.addArgv(true), ["system-config-printer"]);
    assert.deepEqual(P.addArgv(false), ["xdg-open", "http://localhost:631/admin"]);
});

test("sizeText shows a job's size", () => {
    assert.equal(P.sizeText(512), "512 B");
    assert.equal(P.sizeText(2048), "2 KB");
    assert.equal(P.sizeText(1048576), "1.0 MB");
    assert.equal(P.sizeText(NaN), "");
});

// 6.68.1: how often the queue is read — 3 s while the panel shows it, 10 s for the bar chip (only once
// there is a printer: no printer, no job), else never
test("pollMs: panel 3 s, bar chip 10 s with a printer, else 0", () => {
    assert.equal(P.pollMs({ watching: true, chip: false, printers: 0 }), 3000);
    assert.equal(P.pollMs({ watching: false, chip: true, printers: 2 }), 10000);
    assert.equal(P.pollMs({ watching: false, chip: true, printers: 0 }), 0);
    assert.equal(P.pollMs({ watching: false, chip: false, printers: 2 }), 0);
    assert.equal(P.pollMs({}), 0);
});

test("chipTip sums up the queue for the bar chip's tooltip", () => {
    const jobs = [{ id: "HP-12", printer: "HP", printing: true }, { id: "HP-13", printer: "HP", printing: false }];
    assert.equal(P.chipTip(jobs, x => x), "HP: HP-12 · 2 lệnh in");
    assert.equal(P.chipTip([{ id: "HP-13", printer: "HP", printing: false }], x => x), "1 lệnh in");
    assert.equal(P.chipTip([], x => x), "");
});

// 6.157.9: Settings → Máy in
test("defaultArgv / testArgv: a queue name only, the person's default (lpoptions), CUPS's test page", () => {
    const P = require("../lib/printers.js");
    assert.deepStrictEqual(P.defaultArgv("HP_LaserJet"), ["lpoptions", "-d", "HP_LaserJet"]);
    assert.deepStrictEqual(P.testArgv("HP_LaserJet"), ["lp", "-d", "HP_LaserJet", "-t", "Test page", P.TEST_PAGE]);
    for (const bad of ["-x", "a b", "", "a;b", "../x"]) {
        assert.strictEqual(P.defaultArgv(bad), null, bad);
        assert.strictEqual(P.testArgv(bad), null, bad);
    }
});
