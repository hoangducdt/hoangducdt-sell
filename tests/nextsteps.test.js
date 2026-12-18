// 4.16.1 (audit 3 R4#2/R3#4): what the installer couldn't do (a Microsoft sign-in, the rclone drive)
// is listed by id in a state file; the shell shows it with its own words and builds the command.
const test = require("node:test");
const assert = require("node:assert/strict");
const N = require("../lib/nextsteps.js");

test("parse: known ids, once each, in order; unknown ids and junk skipped", () => {
    assert.deepEqual(N.parse("onedrive-login\nweird\n\nonedrive-mount\nonedrive-login\n  onedrive-mount  \n").map(s => s.id), ["onedrive-login", "onedrive-mount"]);
    assert.deepEqual(N.parse(""), []);
    assert.deepEqual(N.parse(null), []);
    for (const s of N.parse("onedrive-login\nonedrive-mount")) { assert.ok(s.title); assert.ok(s.desc); assert.ok(s.icon); }
});

test("without: drops one id, keeps the rest (and unknown lines, a newer installer's)", () => {
    assert.equal(N.without("onedrive-login\nfuture-thing\nonedrive-mount\n", "onedrive-login"), "future-thing\nonedrive-mount\n");
    assert.equal(N.without("onedrive-login\n", "onedrive-login"), "");
});

test("command: built by the shell (the file holds only ids); dot dir as an argument, never in script text", () => {
    assert.deepEqual(N.command("onedrive-login", { dot: "/d", terminal: "kitty", closeText: "Xong" }), ["onedrivegui"]);
    const m = N.command("onedrive-mount", { dot: "/my dot", terminal: "foot", closeText: "Xong" });
    assert.equal(m[0], "foot");
    assert.equal(m[m.length - 2], "/my dot/scripts/onedrive.sh");
    assert.equal(m[m.length - 1], "--mount-only");
    assert.equal(N.command("onedrive-mount", { dot: "", terminal: "kitty" }), null, "no installer found: nothing to run");
    assert.equal(N.command("nope", { dot: "/d" }), null);
});

test("every step's words have en/zh", () => {
    const I = require("../lib/i18n.js");
    for (const s of N.parse(Object.keys(N.STEPS).join("\n"))) for (const w of [s.title, s.desc]) assert.ok(I.DICT[w], "en/zh for: " + w);
});

test("quickshell built on another Qt than the one installed → the rebuild step; same Qt / unknown → none (audit 3 R3#7)", () => {
    const N = require("../lib/nextsteps.js");
    assert.deepEqual(N.qtMismatch("6.12.0\n", "qt6-base 6.12.1-1\n"), { built: "6.12.0", installed: "6.12.1" });
    assert.equal(N.qtMismatch("6.12.1\n", "qt6-base 6.12.1-2\n"), null);
    assert.equal(N.qtMismatch("", "qt6-base 6.12.1-1\n"), null);
    assert.equal(N.qtMismatch("6.12.0\n", "error: package 'qt6-base' was not found\n"), null);
    assert.equal(N.parse("quickshell-rebuild\n")[0].title, "Build lại Quickshell");
    assert.deepEqual(N.command("quickshell-rebuild", { dot: "/d", terminal: "kitty" }).slice(-1), ["/d/scripts/rebuild-quickshell.sh"]);
});

test("steps are found done by themselves: a fixed check per step, ids from the file never in the script text", () => {
    const steps = N.parse("onedrive-login\nonedrive-mount\nquickshell-rebuild\n");
    const a = N.checkArgv(steps);
    assert.equal(a[0], "sh"); assert.equal(a[1], "-c");
    assert.match(a[2], /refresh_token[\s\S]*then echo onedrive-login/);
    assert.match(a[2], /is-enabled --quiet rclone-onedrive\.service; then echo onedrive-mount/);
    assert.doesNotMatch(a[2], /quickshell-rebuild/, "found by qtMismatch instead");
    assert.equal(N.checkArgv([{ id: "x; rm -rf ~" }]), null);
    assert.equal(N.checkArgv(N.parse("quickshell-rebuild")), null);
    assert.deepEqual(N.doneIds("onedrive-mount\njunk\nquickshell-rebuild\n"), ["onedrive-mount"]);
});

test("the check really runs: a refresh token under ~/.config/…onedrive… → login done", () => {
    const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), { spawnSync } = require("node:child_process");
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "ns-"));
    try {
        const a = N.checkArgv(N.parse("onedrive-login"));
        // (no user bus: never the machine's own services — Sell's OneDrive enabled there counted as signed in)
        const run = () => spawnSync(a[0], a.slice(1), { encoding: "utf8", env: { ...process.env, HOME: home,
            XDG_RUNTIME_DIR: home, DBUS_SESSION_BUS_ADDRESS: "unix:path=" + path.join(home, "no-bus") } }).stdout;
        assert.deepEqual(N.doneIds(run()), []);
        fs.mkdirSync(path.join(home, ".config/onedrive"), { recursive: true });
        fs.writeFileSync(path.join(home, ".config/onedrive/refresh_token"), "");
        assert.deepEqual(N.doneIds(run()), [], "an empty token is not a sign-in");
        fs.writeFileSync(path.join(home, ".config/onedrive/refresh_token"), "tok");
        assert.deepEqual(N.doneIds(run()), ["onedrive-login"]);
    } finally { fs.rmSync(home, { recursive: true, force: true }); }
});

// audit 4 R4#F3: since dot rebuilds quickshell by itself after a Qt update, the step and the READMEs
// say so — no more "wait for the repo" / "pacman -S quickshell" (the same old-Qt build again)
test("quickshell-rebuild: the step and the READMEs tell of the background rebuild", () => {
    assert.match(N.STEPS["quickshell-rebuild"].desc, /ở nền/);
    assert.doesNotMatch(N.STEPS["quickshell-rebuild"].desc, /Chờ kho/);
    const fs = require("node:fs"), path = require("node:path");
    for (const f of ["README.md", "README.En.md", "README.Zh.md"]) {
        const s = fs.readFileSync(path.join(__dirname, "..", f), "utf8");
        assert.match(s, /hoangducdt-quickshell-rebuild/, f);
        assert.doesNotMatch(s, /pacman -Syu\n\s*sudo pacman -S quickshell/, f);
    }
});

test("nextsteps: Quickshell other than 0.3 is a step the shell finds itself (never in the file's checks)", () => {
    assert.equal(N.qsUnsupported("quickshell 0.3.2, revision abc"), null);
    assert.equal(N.qsUnsupported("quickshell 0.3.5"), null);
    assert.equal(N.qsUnsupported("quickshell 0.4.0, revision x"), "0.4.0");
    assert.equal(N.qsUnsupported("quickshell 1.0.1"), "1.0.1");
    assert.equal(N.qsUnsupported(""), null, "unknown: no warning");
    assert.equal(N.qsUnsupported(undefined), null);
    const st = N.parse("quickshell-version\n");
    assert.equal(st[0].title, "Quickshell không phải bản 0.3");
    assert.equal(N.command("quickshell-version", { dot: "/d", terminal: "kitty" }), null, "no command: the text says what to do");
    assert.equal(N.checkArgv(st), null);
});

// dot 4.22: on quickshell-git (the AUR's) nothing rebuilds by itself after a Qt update (an AUR
// PKGBUILD never runs unattended) — its step says so, instead of "the machine rebuilds it in the background"
test("found steps: the Qt one is the git build's on quickshell-git, the installer's id then dropped; none when Qt matches", () => {
    const qt = { built: "6.12.0", installed: "6.12.1" };
    assert.deepEqual(N.parse(N.found("onedrive-login\nquickshell-rebuild\n", qt, false, null)).map(s => s.id), ["onedrive-login", "quickshell-rebuild"]);
    assert.deepEqual(N.parse(N.found("onedrive-login\nquickshell-rebuild\n", qt, true, null)).map(s => s.id), ["onedrive-login", "quickshell-rebuild-git"]);
    assert.deepEqual(N.parse(N.found("", null, true, "0.4.0")).map(s => s.id), ["quickshell-version"]);
    const git = N.parse("quickshell-rebuild-git")[0];
    assert.doesNotMatch(git.desc, /ở nền/, "no background rebuild promised");
    assert.match(git.desc, /AUR/);
    assert.deepEqual(N.command("quickshell-rebuild-git", { dot: "/d", terminal: "kitty" }).slice(-1), ["/d/scripts/rebuild-quickshell.sh"]);
    assert.equal(N.checkArgv(N.parse("quickshell-rebuild-git")), null, "found by qtMismatch, no check of its own");
});

// audit 5 R3#10 / R4#4: installed without hoangducdt-dot (the AUR package…) there is no rebuild
// service and no script: the Qt step said "rebuilt in the background" and offered nothing to press.
test("found: no rebuild service on this machine → a step saying how to rebuild by hand, with no button", () => {
    const qt = { built: "6.12.0", installed: "6.12.1" };
    const ids = (git) => N.parse(N.found("onedrive-login\nquickshell-rebuild\n", qt, git, null, true)).map(s => s.id);
    assert.deepEqual(ids(false), ["onedrive-login", "quickshell-rebuild-manual"]);
    assert.deepEqual(ids(true), ["onedrive-login", "quickshell-rebuild-manual"]);
    const s = N.STEPS["quickshell-rebuild-manual"];
    assert.match(s.desc, /paru -S --rebuild quickshell-git/);
    assert.doesNotMatch(s.desc, /ở nền|journalctl/);
    assert.equal(N.command("quickshell-rebuild-manual", { dot: "/x" }), null);
});

// audit 5 R1#15: the "stay open, Enter closes" wrapper was written out twice (here and maintenance.js)
test("command: a step runs through maintenance.inTerminal (one wrapper for both)", () => {
    const M = require("../lib/maintenance.js");
    assert.deepEqual(N.command("onedrive-mount", { dot: "/d", terminal: "foot", closeText: "Xong" }),
        M.inTerminal("foot", "Xong", ["/d/" + N.STEPS["onedrive-mount"].dot[0], ...N.STEPS["onedrive-mount"].dot.slice(1)]));
    let seen = null;
    N.command("onedrive-mount", { dot: "/d", terminal: "kitty", inTerminal: (...a) => { seen = a; return ["x"]; }, termArgv: () => [] });
    assert.equal(seen[0], "kitty");
});

// audit 5 R4#5: the Ollama part installs no model (hoangducdt-dot writes `ollama-model` when the store
// is empty): the first message to the AI tab failed. The step pulls one in a terminal, done once
// `ollama list` has a model.
test("ollama-model step: a terminal command pulling a model, done once ollama has one (audit 5 R4#5)", () => {
    const s = N.STEPS["ollama-model"];
    assert.ok(s && s.title && s.desc);
    assert.match(s.check, /ollama list/);
    const argv = N.command("ollama-model", { dot: "", terminal: "kitty", closeText: "Enter" });
    assert.ok(argv && argv.includes("ollama") && argv.includes("pull"), JSON.stringify(argv));
    assert.deepEqual(N.parse("ollama-model\n").map(x => x.id), ["ollama-model"]);
});

// audit 6 R5#P4: the Qt check (5 commands, ~0.15 s) ran again every 8 s while Settings was open, though
// only the Qt rebuild step (or a mismatch already found) can change with it
test("qtRecheck: only while the Qt rebuild step is listed or a mismatch was found", () => {
    const N = require("../lib/nextsteps.js");
    assert.equal(N.qtRecheck("ollama-models\nonedrive", null), false);
    assert.equal(N.qtRecheck("ollama-models\nquickshell-rebuild\n", null), true);
    assert.equal(N.qtRecheck("", { built: "6.9.0", pkg: "6.10.0" }), true);
    assert.equal(N.qtRecheck("", ""), false);
});

// audit 6 R4 F3: the backup key sits on the home disk; losing that disk loses the key and every backup
// with it — said once in the install log only. A lasting step, marked done by hand (no way to check).
test("backup-key: a manual step (no command, no check), marked done by the person", () => {
    const N = require("../lib/nextsteps.js");
    const s = N.STEPS["backup-key"];
    assert.ok(s && s.manual === true && /backup\.key/.test(s.desc));
    assert.equal(N.command("backup-key", { dot: "/d" }), null);
    assert.equal(N.checkArgv([{ id: "backup-key" }]), null);
    const about = require("node:fs").readFileSync(require("node:path").join(__dirname, "../modules/settings/pages/AboutPage.qml"), "utf8");
    assert.match(about, /visible: Ns\.STEPS\[modelData\.id\]\?\.manual === true[^\n]*onClicked: NextSteps\.done\(modelData\.id\)/);
});

// audit 7 R4#F9: the installer's manual steps (sign-ins, playwright's browser, a finger to enrol) were
// only lines in its log — now steps here, each one checked done by itself, the command run in a terminal
test("nextsteps: sign-ins, playwright's browser and the fingerprint are steps, found done by themselves (audit 7 R4#F9)", () => {
    // (antigravity-login: the Antigravity part had none — audit 8 R4#M2)
    for (const id of ["codex-login", "claude-login", "gh-login", "antigravity-login", "playwright-browser", "fingerprint-enroll"]) {
        assert.ok(N.STEPS[id], id);
        assert.ok(N.STEPS[id].check, id + ": checked");
        assert.notEqual(N.STEPS[id].manual, true, id);
    }
    const t = N.command("codex-login", { terminal: "kitty", closeText: "x" });
    assert.deepEqual(t.slice(-2), ["codex", "login"]);
    assert.deepEqual(N.command("gh-login", { terminal: "kitty", closeText: "x" }).slice(-3), ["gh", "auth", "login"]);
    assert.deepEqual(N.command("antigravity-login", { terminal: "kitty", closeText: "x" }).slice(-1), ["agy"]);
    assert.match(N.STEPS["antigravity-login"].check, /^timeout \d+ agy models /);
    assert.equal(N.command("fingerprint-enroll", { dot: "/d" }), null, "done in Settings: nothing to run");
    const argv = N.checkArgv([{ id: "fingerprint-enroll" }, { id: "gh-login" }]);
    assert.match(argv[2], /fprintd-list/);
    assert.match(argv[2], /gh auth status/);
});

// audit 9 R1/R5: "agy models" asks Google's server (up to 15 s, the keyring maybe) — every 8 s while
// Settings was open it ran again. A slow check runs at most once in SLOW_EVERY; the others as before.
test("a slow check (Antigravity) runs at most once in a while, the quick ones every time (audit 9)", () => {
    const st = N.parse("antigravity-login\ngh-login");
    const last = {};
    const first = N.due(st, last, 1000);
    assert.deepEqual(first.map(s => s.id), ["antigravity-login", "gh-login"]);
    assert.equal(last["antigravity-login"], 1000, "the slow run is noted");
    assert.deepEqual(N.due(st, last, 1000 + 8000).map(s => s.id), ["gh-login"], "not again 8 s later");
    assert.deepEqual(N.due(st, last, 1000 + N.SLOW_EVERY).map(s => s.id), ["antigravity-login", "gh-login"]);
    assert.ok(N.SLOW_EVERY >= 5 * 60 * 1000);
    const qml = require("node:fs").readFileSync(require("node:path").join(__dirname, "../services/NextSteps.qml"), "utf8");
    assert.match(qml, /N\.checkArgv\(N\.due\(/, "the service asks only the due checks");
});

test("Sell's own OneDrive on (6.159.9): the older client's sign-in / mount steps count as done", () => {
    for (const id of ["onedrive-login", "onedrive-mount"])
        assert.match(N.STEPS[id].check, /^systemctl --user is-enabled --quiet sell-onedrive\.service \|\| /, id);
});
