const test = require("node:test");
const assert = require("node:assert");
const P = require("../lib/printers.js");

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
    assert.equal(P.parse("Ghost-7   me   10   date").jobs[0].printer, "Ghost");
});

test("cancelArgv / cancelAllArgv accept only names lpstat gives (no option injection)", () => {
    assert.deepEqual(P.cancelArgv("HP_LaserJet-12"), ["cancel", "HP_LaserJet-12"]);
    assert.equal(P.cancelArgv("-a"), null);
    assert.equal(P.cancelArgv("x-12; rm"), null);
    assert.equal(P.cancelArgv("Office"), null);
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

test("defaultArgv / testArgv: a queue name only, the person's default (lpoptions), CUPS's test page", () => {
    const P = require("../lib/printers.js");
    assert.deepStrictEqual(P.defaultArgv("HP_LaserJet"), ["lpoptions", "-d", "HP_LaserJet"]);
    assert.deepStrictEqual(P.testArgv("HP_LaserJet"), ["lp", "-d", "HP_LaserJet", "-t", "Test page", P.TEST_PAGE]);
    for (const bad of ["-x", "a b", "", "a;b", "../x"]) {
        assert.strictEqual(P.defaultArgv(bad), null, bad);
        assert.strictEqual(P.testArgv(bad), null, bad);
    }
});

const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const { spawnSync } = require("node:child_process");
const root = path.join(__dirname, "..");

test("parse with -l -v: the name people see, the address; CUPS's detail lines are not the reason", () => {
    const r = P.parse("printer HP is idle.  enabled since x\n\tForm mounted:\n\tContent types: any\n\tDescription: Máy phòng khách\n\tAlerts: none\n\tUsers allowed:\n\t\t(all)\n\tBanner required\n\tDefault pitch:\nprinter Old disabled since x -\n\tPaused by user\n\tDescription: \ndevice for HP: ipp://a.local/ipp/print\nHP-3   me   10   date\n\tStatus: x\n");
    assert.deepEqual(r.printers.map(p => [p.name, p.title, p.uri, p.reason]), [["HP", "Máy phòng khách", "ipp://a.local/ipp/print", ""], ["Old", "Old", "", "Paused by user"]]);
    assert.equal(r.jobs.length, 1);
});

test("addressOf: an IP, a host or an IPP address; nothing else reaches the root helper", () => {
    assert.equal(P.addressOf(" 192.168.1.9 "), "ipp://192.168.1.9/ipp/print");
    assert.equal(P.addressOf("printer.local:8631"), "ipp://printer.local:8631/ipp/print");
    assert.equal(P.addressOf("[fe80::1]"), "ipp://[fe80::1]/ipp/print");
    assert.equal(P.addressOf("ipps://h"), "ipps://h/ipp/print");
    assert.equal(P.addressOf("ipps://h:443/x/y"), "ipps://h:443/x/y");
    for (const s of ["", "-h", "a b", "a;b", "$(id)", "ipp://h/$(id)", "ipp://u:p@h/x", "file:///etc/passwd", "socket://h", "ipp://h/a\nb", "ipp://h/" + "a".repeat(2000)]) assert.equal(P.addressOf(s), "", s);
});

test("queueName: a CUPS name from any title, never one that is taken", () => {
    assert.equal(P.queueName("Máy in $(id) Đường 2", []), "May_in_id_Duong_2");
    assert.equal(P.queueName("打印机", []), "Printer");
    assert.equal(P.queueName("--", ["printer"]), "Printer_2");
    assert.equal(P.queueName("HP", ["hp", "HP_2"]), "HP_3");
});

test("newArgv / titleArgv / removeArgv: checked before the password is asked for", () => {
    assert.deepEqual(P.newArgv("A", "ipp://h/ipp/print", "Máy\n A\u202e"), ["pkexec", P.HELPER, "add", "A", "ipp://h/ipp/print", "Máy A"]);
    assert.deepEqual(P.titleArgv("A", "$(id)"), ["pkexec", P.HELPER, "title", "A", "$(id)"]);
    assert.deepEqual(P.removeArgv("A"), ["pkexec", P.HELPER, "remove", "A"]);
    assert.equal(P.newArgv("-x", "ipp://h/x", "t"), null);
    assert.equal(P.newArgv("A", "file:///x", "t"), null);
    assert.equal(P.newArgv("A", "ipp://h/x", " \n"), null);
    assert.equal(P.removeArgv("a b"), null);
});

function sandbox() {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "sell-print-")), f = path.join(d, "cups"), log = path.join(d, "log");
    fs.writeFileSync(f, "");
    const env = { ...process.env, PATH: path.join(root, "dev/fake-cups") + ":" + process.env.PATH, FAKE_CUPS: f, FAKE_CUPS_LOG: log, FAKE_CUPS_WAIT: "0", PRINTERS_BIN: path.join(root, "dev/fake-cups") };
    return { d, log, env, helper2: (bin, ...a) => spawnSync("bash", [path.join(root, "scripts/printers.sh"), ...a], { encoding: "utf8", env: { ...env, PRINTERS_BIN: bin } }), helper: (...a) => spawnSync("bash", [path.join(root, "scripts/printers.sh"), ...a], { encoding: "utf8", env }), run: a => spawnSync(a[0], a.slice(1), { encoding: "utf8", env }),
             list: () => P.parse(spawnSync(path.join(root, "dev/fake-cups/lpstat"), { encoding: "utf8", env }).stdout).printers, calls: () => fs.existsSync(log) ? fs.readFileSync(log, "utf8") : "" };
}

test("find: one row per printer however many ways it is announced, names cannot add rows, drivers told apart", () => {
    const s = sandbox();
    try {
        const l = P.found(s.run(P.findArgv()).stdout);
        assert.deepEqual(l.map(p => [p.uri, p.title, p.model, p.driverless]), [["ipps://laser.local:631/ipp/print", "Máy in $(id) phòng khách", "Acme Laser 9 · Tầng 2", true],
            ["ipp://absent.local:631/ipp/print", "Máy đã tắt", "Acme Ink 2", true], ["ipp://old.local:631/ipp", "Máy cũ", "Acme Dot 1", false]]);
        const evil = s.run(["env", "IPPFIND_SERVICE_URI=ipp://a/x", "IPPFIND_SERVICE_NAME=A\nipp://evil/x\tB", "IPPFIND_TXT_PDL=image/urf", "sh", "-c", P.EACH_SH]).stdout;
        assert.equal(evil.split("\n").length, 2);
        assert.deepEqual(P.found(evil).map(p => p.uri), ["ipp://a/x"]);
        assert.deepEqual(P.found("#usb\nDevice: uri = usb://HP/L1?serial=1\n        class = direct\n        info = HP\n        make-and-model = HP L1\n").map(p => [p.uri, p.title, p.driverless]), [["usb://HP/L1?serial=1", "HP L1", false]]);
        assert.ok(P.isAdded(l[0], [{ name: "X", uri: "ipp://laser.local:631/ipp/print" }]));
        assert.ok(P.isAdded({ uri: "ipp://me.local:631/printers/HP" }, [{ name: "HP", uri: "usb://x" }]));
        assert.ok(!P.isAdded(l[1], [{ name: "X", uri: "ipp://laser.local:631/ipp/print" }]));
    } finally { fs.rmSync(s.d, { recursive: true }); }
});

test("printers.sh: add, rename, remove; an existing queue is left alone, one that did not answer is taken away", () => {
    const s = sandbox();
    try {
        assert.equal(s.helper("add", "A", "ipp://h/ipp/print", "Máy A").status, 0);
        assert.deepEqual(s.list().map(p => [p.name, p.title, p.uri]), [["A", "Máy A", "ipp://h/ipp/print"]]);
        assert.match(s.calls(), /-m everywhere .*printer-is-shared=false/);
        const again = s.helper("add", "A", "ipp://other/ipp/print", "B");
        assert.equal(again.status, 1);
        assert.match(again.stderr, /already/);
        assert.equal(s.list()[0].uri, "ipp://h/ipp/print");
        const gone = s.helper("add", "C", "ipp://absent/ipp/print", "C");
        assert.equal(gone.status, 1);
        assert.match(gone.stderr, /timed out/);
        assert.deepEqual(s.list().map(p => p.name), ["A"]);
        assert.equal(s.helper("title", "A", "$(id); x").status, 0);
        assert.equal(s.list()[0].title, "$(id); x");
        assert.equal(s.helper("remove", "A").status, 0);
        assert.deepEqual(s.list(), []);
        assert.equal(s.helper("remove", "A").status, 1);
    } finally { fs.rmSync(s.d, { recursive: true }); }
});

test("printers.sh: nothing it was not made for reaches CUPS as root", () => {
    const s = sandbox();
    try {
        for (const a of [["add", "-x", "ipp://h/x", "t"], ["add", "A", "file:///etc/shadow", "t"], ["add", "A", "ipp://h/$(id)", "t"], ["add", "A", "ipp://h/x", "a\nb"], ["add", "A", "ipp://h/x", ""], ["add", "A", "ipp://h/x"],
                         ["title", "A/../b", "t"], ["remove", "-E"], ["remove", "a b"], ["remove"], ["enable", "A"], []])
            assert.notEqual(s.helper(...a).status, 0, a.join(" "));
        assert.equal(s.calls(), "");
    } finally { fs.rmSync(s.d, { recursive: true }); }
});

test("options: paper and sides are read back after they are set, for this person only (lpoptions)", () => {
    const s = sandbox(), read = () => P.options(s.run(P.optionsArgv("A")).stdout);
    try {
        assert.deepEqual(read(), { papers: ["A3", "A4", "A5", "Letter", "Legal"], paper: "A4", sides: ["one-sided", "two-sided-long-edge", "two-sided-short-edge"], side: "one-sided" });
        s.run(P.paperArgv("A", "A5"));
        s.run(P.sidesArgv("A", "two-sided-short-edge"));
        assert.deepEqual([read().paper, read().side], ["A5", "two-sided-short-edge"]);
        assert.deepEqual(P.options("PageSize/Media Size: A4 *Custom.1x2\n").papers, ["A4", "Custom.1x2"]);
        assert.equal(P.paperArgv("A", "a b"), null);
        assert.equal(P.sidesArgv("A", "x"), null);
        assert.equal(P.optionsArgv("-l"), null);
    } finally { fs.rmSync(s.d, { recursive: true }); }
});

test("printers.sh: a print server that does not answer is not a printer that is not there (real lpstat says the same for both)", () => {
    const s = sandbox();
    try {
        assert.equal(s.helper("add", "A", "ipp://h/ipp/print", "A").status, 0);
        const before = s.calls();
        fs.writeFileSync(path.join(s.d, "cups.down"), "");
        for (const a of [["add", "A", "ipp://absent/ipp/print", "B"], ["title", "A", "B"], ["remove", "A"]]) {
            const r = s.helper(...a);
            assert.equal(r.status, 1, a[0]);
            assert.match(r.stderr, /print server/, a[0]);
        }
        assert.equal(s.calls(), before);
        fs.rmSync(path.join(s.d, "cups.down"));
        assert.deepEqual(s.list().map(p => p.name), ["A"]);
    } finally { fs.rmSync(s.d, { recursive: true }); }
});

test("printers.sh: a queue of that name made meanwhile by another program is not taken away", () => {
    const s = sandbox();
    try {
        const bin = path.join(s.d, "bin");
        fs.mkdirSync(bin);
        fs.symlinkSync(path.join(root, "dev/fake-cups/lpstat"), path.join(bin, "lpstat"));
        fs.writeFileSync(path.join(bin, "lpadmin"), `#!/bin/sh\ncase "$1" in -x) exec ${path.join(root, "dev/fake-cups/lpadmin")} "$@" ;; esac\n${path.join(root, "dev/fake-cups/lpadmin")} -p A -v ipp://theirs/ipp/print -D Theirs\necho busy >&2; exit 1\n`, { mode: 0o755 });
        const r = s.helper2(bin, "add", "A", "ipp://absent/ipp/print", "Mine");
        assert.equal(r.status, 1);
        assert.deepEqual(s.list().map(p => p.uri), ["ipp://theirs/ipp/print"]);
    } finally { fs.rmSync(s.d, { recursive: true }); }
});

test("printers.sh: two of the same name at once give one printer, and the second is told", async () => {
    const s = sandbox();
    try {
        const { spawn } = require("node:child_process");
        const add = uri => new Promise(done => spawn("bash", [path.join(root, "scripts/printers.sh"), "add", "A", uri, "A"], { env: { ...s.env, FAKE_CUPS_WAIT: "0.4" }, stdio: "ignore" }).on("exit", done));
        const codes = await Promise.all([add("ipp://one/ipp/print"), add("ipp://two/ipp/print")]);
        assert.deepEqual(codes.sort(), [0, 1]);
        assert.equal(s.list().length, 1);
        assert.equal((s.calls().match(/ -m everywhere/g) || []).length, 1);
    } finally { fs.rmSync(s.d, { recursive: true }); }
});

test("printers.sh: a list that could not be read is not an empty list, and names differ by more than their case", () => {
    const s = sandbox();
    try {
        assert.equal(s.helper("add", "Office", "ipp://absent2/ipp/print", "A").status, 1);
        fs.appendFileSync(path.join(s.d, "cups"), "printer Office is idle.\n\tDescription: A\ndevice for Office: ipp://absent/ipp/print\n");
        const before = s.calls();
        fs.writeFileSync(path.join(s.d, "cups.broken"), "");
        for (const a of [["add", "Office", "ipp://absent/ipp/print", "A"], ["title", "Office", "B"], ["remove", "Office"]]) {
            const r = s.helper(...a);
            assert.equal(r.status, 1, a[0]);
            assert.match(r.stderr, /Internal server error/, a[0]);
        }
        fs.rmSync(path.join(s.d, "cups.broken"));
        assert.match(s.helper("add", "OFFICE", "ipp://absent/ipp/print", "A").stderr, /already/);
        assert.equal(s.calls(), before);
        assert.deepEqual(s.list().map(p => p.name), ["Office"]);
    } finally { fs.rmSync(s.d, { recursive: true }); }
});

test("printers.sh: CUPS ignoring the first delete is asked again until the queue is gone; still there → an error (B17)", () => {
    const s = sandbox();
    try {
        const bin = path.join(s.d, "bin"), real = path.join(root, "dev/fake-cups/lpadmin"), n = path.join(s.d, "x.count");
        fs.mkdirSync(bin);
        fs.symlinkSync(path.join(root, "dev/fake-cups/lpstat"), path.join(bin, "lpstat"));
        const lazy = skip => fs.writeFileSync(path.join(bin, "lpadmin"), `#!/bin/sh\ncase "$1" in -x) c=$(cat "${n}" 2>/dev/null || echo 0); c=$((c + 1)); echo $c > "${n}"; [ $c -gt ${skip} ] || exit 0 ;; esac\nexec ${real} "$@"\n`, { mode: 0o755 });
        lazy(1);
        assert.equal(s.helper("add", "A", "ipp://h/ipp/print", "A").status, 0);
        let r = s.helper2(bin, "remove", "A");
        assert.equal(r.status, 0, r.stderr);
        assert.deepEqual(s.list(), [], "remove said done while the queue was still there");
        assert.equal(s.helper("add", "A", "ipp://h/ipp/print", "A").status, 0);
        fs.rmSync(n); lazy(99);
        r = s.helper2(bin, "remove", "A");
        assert.equal(r.status, 1);
        assert.match(r.stderr, /still there/);
        fs.rmSync(n); lazy(1);
        fs.writeFileSync(path.join(bin, "lpadmin"), fs.readFileSync(path.join(bin, "lpadmin"), "utf8").replace(`exec ${real} "$@"`, `[ "$1" = -x ] && exec ${real} "$@"\n${real} -p B -v ipp://slow/ipp/print -D B\necho "timed out" >&2; exit 1`));
        r = s.helper2(bin, "add", "B", "ipp://slow/ipp/print", "B");
        assert.equal(r.status, 1);
        assert.deepEqual(s.list().map(p => p.name), ["A"], "the queue that did not answer stayed after the clean-up");
    } finally { fs.rmSync(s.d, { recursive: true }); }
});

test("printers.sh: a printer that never finishes answering is given up and CUPS starts afresh", () => {
    const s = sandbox();
    try {
        const { spawnSync } = require("node:child_process");
        const bin = path.join(s.d, "bin"), log = path.join(s.d, "restarts");
        fs.mkdirSync(bin);
        fs.symlinkSync(path.join(root, "dev/fake-cups/lpstat"), path.join(bin, "lpstat"));
        fs.writeFileSync(path.join(bin, "lpadmin"), `#!/bin/sh\ncase "$1" in -x) exec ${path.join(root, "dev/fake-cups/lpadmin")} "$@" ;; esac\nexec sleep 5\n`, { mode: 0o755 });
        fs.writeFileSync(path.join(bin, "systemctl"), `#!/bin/sh\necho "$*" >> "${log}"\n`, { mode: 0o755 });
        const add = () => spawnSync("bash", [path.join(root, "scripts/printers.sh"), "add", "A", "ipp://slow/ipp/print", "A"], { env: { ...s.env, PRINTERS_BIN: bin, PRINTERS_WAIT: "0.3" }, encoding: "utf8" });
        const r = add();
        assert.equal(r.status, 1, r.stderr);
        assert.equal(fs.readFileSync(log, "utf8"), "try-restart cups.service\n");
        fs.writeFileSync(path.join(bin, "lpadmin"), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
        assert.equal(add().status, 1);
        assert.equal(fs.readFileSync(log, "utf8"), "try-restart cups.service\n");
    } finally { fs.rmSync(s.d, { recursive: true }); }
});
