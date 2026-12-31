const test = require("node:test");
const assert = require("node:assert");
const E = require("../lib/loginenv.js");

test("parseEnv0 reads NUL-separated K=V after the marker, ignoring what login scripts print", () => {
    const out = "Welcome!\n" + E.MARKER + "\0PATH=/a:/b\0DOTNET_ROOT=/d\0MULTI=x\ny=1\0EQ=a=b\0bad\0";
    assert.deepEqual(E.parseEnv0(out), { PATH: "/a:/b", DOTNET_ROOT: "/d", MULTI: "x\ny=1", EQ: "a=b" });
    assert.deepEqual(E.parseEnv0("no marker\0PATH=/x\0"), {});
    assert.deepEqual(E.parseEnv0(""), {});
});

test("envDelta keeps only variables the login shell adds or changes", () => {
    const login = { PATH: "/home/u/.dotnet:/usr/bin", DOTNET_ROOT: "/home/u/.dotnet", HOME: "/home/u", PWD: "/tmp", SHLVL: "2", _: "/usr/bin/env" };
    const current = { PATH: "/usr/bin", HOME: "/home/u" };
    assert.deepEqual(E.envDelta(login, k => current[k] ?? null), { PATH: "/home/u/.dotnet:/usr/bin", DOTNET_ROOT: "/home/u/.dotnet" });
});

test("envDelta never forwards session-owned or volatile variables", () => {
    const login = { WAYLAND_DISPLAY: "wayland-9", DISPLAY: ":9", NIRI_SOCKET: "/x", XDG_RUNTIME_DIR: "/r", DBUS_SESSION_BUS_ADDRESS: "u", TERM: "dumb", OLDPWD: "/", FOO: "1" };
    assert.deepEqual(E.envDelta(login, () => null), { FOO: "1" });
});

test("loginCommand runs the user's shell as a login shell, falling back to sh", () => {
    assert.deepEqual(E.loginCommand("/usr/bin/fish").slice(0, 3), ["/usr/bin/fish", "-l", "-c"]);
    assert.deepEqual(E.loginCommand("").slice(0, 2), ["/bin/sh", "-l"]);
    assert.ok(E.loginCommand("/bin/bash")[3].includes(E.MARKER));
});

test("launchNow: a read under a minute old is used at once; an older one, or none, is read again first", () => {
    assert.equal(E.launchNow(1000, 1000 + 59999, false), true);
    assert.equal(E.launchNow(1000, 1000 + 60000, false), false);
    assert.equal(E.launchNow(0, 5000, false), false);
    assert.equal(E.launchNow(1000, 2000, true), false);
    assert.ok(E.LAUNCH_WAIT > 0 && E.LAUNCH_WAIT <= 3000);
});

test("every launch with the login environment goes through LoginEnv.launch (no stale delta passed directly)", () => {
    const fs = require("node:fs"), path = require("node:path"), root = path.join(__dirname, "..");
    for (const f of ["services/Apps.qml", "modules/dock/DockItem.qml", "modules/dock/DockMenu.qml"]) {
        const src = fs.readFileSync(path.join(root, f), "utf8");
        assert.doesNotMatch(src, /environment:\s*LoginEnv\.delta/, f + " passes LoginEnv.delta itself");
    }
    assert.match(fs.readFileSync(path.join(root, "services/Apps.qml"), "utf8"), /LoginEnv\.launch\(/);
});

test("a Steam game's link is opened the way the Play button does; Steam's own shortcuts keep theirs, nothing else changes (6.155)", () => {
    const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "sell-steam-")), log = path.join(d, "log");
    for (const [n, body] of [["opener", 'echo "$*" >> "$LOG"'], ["sleep", 'echo "sleep $1" >> "$LOG"'],
        ["niri", 'n=$(($(cat "$LOG.n" 2>/dev/null || echo 0) + 1)); echo $n > "$LOG.n"; echo "[$([ $n -gt "$AFTER" ] && echo "$WIN")]"']])
        fs.writeFileSync(path.join(d, n), "#!/bin/sh\n" + body + "\n", { mode: 0o755 });
    const library = '{"id":1,"title":"Steam","app_id":"steam"}', login = '{"id":1,"title":"Sign in to Steam","app_id":"steam"}';
    const opened = (cmd, after, win) => {
        fs.writeFileSync(log, "");
        fs.rmSync(log + ".n", { force: true });
        const c = E.launchCommand(cmd);
        assert.equal(require("node:child_process").spawnSync(c[0], c.slice(1), { env: { PATH: d + ":/usr/bin", LOG: log, AFTER: String(after), WIN: win } }).status, 0);
        return fs.readFileSync(log, "utf8").trim().split("\n");
    };
    const page = "steam://nav/games/details/2638890", start = "steam://launch/2638890/dialog";
    for (const url of ["steam://rungameid/2638890", "steam://launch/2638890/dialog"]) {
        const warm = opened(["opener", "-x", url], 0, library);
        assert.deepEqual([warm.slice().sort(), warm.at(-1)], [["-x " + start, "-x " + page, "sleep 2"], "-x " + start], "the game's page, then the game");
        const cold = opened(["opener", url], 3, library);
        assert.deepEqual([cold.filter(x => x === "sleep 1").length, cold.at(-1), cold.includes(page)], [3, start, true], "Steam is starting: wait for its library window");
        const signedOut = opened(["opener", url], 0, login);
        assert.deepEqual([signedOut.filter(x => x === "sleep 1").length, signedOut.at(-1)], [30, start], "no library window: give up waiting and hand the game over");
    }
    assert.deepEqual(E.launchCommand(["xdg-open", "steam://rungameid/4294967295"]).slice(-2), ["4294967295", "xdg-open"]);
    fs.rmSync(d, { recursive: true });
    const shortcut = ["steam", "steam://rungameid/13835058055282163712"];
    assert.deepEqual(E.launchCommand(shortcut), shortcut, "a non-Steam game has a 64-bit id that only rungameid knows");
    for (const c of [["steam", "steam://open/bigpicture"], ["steam", "steam://rungameid/1;rm"], ["xdg-open", "lutris:rungameid/3"], ["sh", "-c", "steam steam://rungameid/1"], []])
        assert.deepEqual(E.launchCommand(c), c);
});

test("a second click while Steam is still opening the game does not open it twice (6.155)", () => {
    const own = ["steam", "steam://rungameid/42"], steam = { id: 1, app_id: "steam" };
    const opening = E.openingWith({}, "42", 1000, []), warm = E.openingWith({}, "42", 1000, [steam]);
    assert.equal(E.steamGame(own), "42");
    assert.equal(E.steamGame(["xdg-open", "steam://launch/42/dialog"]), "42");
    assert.equal(E.steamGame(["steam", "steam://rungameid/13835058055282163712"]), "");
    assert.equal(E.steamGame(["kitty"]), "");
    assert.equal(E.stillOpening(opening, "42", 1000 + E.OPENING_MAX - 1, [steam]), true);
    assert.equal(E.stillOpening(opening, "42", 1000 + E.OPENING_MAX, []), false, "gave up waiting: a new click works again");
    assert.equal(E.stillOpening(opening, "7", 1001, []), false, "another game");
    assert.equal(E.stillOpening({}, "42", 1001, []), false);
    assert.equal(E.stillOpening(warm, "42", 1000 + E.OPENING_WARM - 1, [steam]), true);
    assert.equal(E.stillOpening(warm, "42", 1000 + E.OPENING_WARM, [steam]), false, "Steam was running: its dialog was dismissed, a new click works soon");
    const src = require("node:fs").readFileSync(require("node:path").join(__dirname, "../services/LoginEnv.qml"), "utf8");
    assert.match(src, /if \(E\.stillOpening\(root\.opening, game, Date\.now\(\), Niri\.windows\)\) return;/);
    assert.match(src, /ShellState\.osdText\(/);
    for (const app_id of ["steam_app_42", "hl2_linux"]) {
        assert.equal(E.stillOpening(opening, "42", 1001, [{ id: 9, app_id }]), false, "the game's window is there");
        const shown = E.openingAfter(E.openingAfter(opening, []), [{ id: 9, app_id }]);
        assert.equal(E.stillOpening(shown, "42", 1000 + 35000, []), false, "opened, quit early, opened again: not held back");
    }
    const beside = E.openingWith({}, "42", 1000, [{ id: 3, app_id: "kitty" }]);
    assert.equal(E.stillOpening(beside, "42", 1001, [{ id: 3, app_id: "kitty" }, steam]), true, "windows that were there before and Steam's own say nothing");
    const two = E.openingWith(opening, "7", 2000, []);
    assert.deepEqual(["42", "7"].map(id => E.stillOpening(two, id, 3000, [])), [true, true], "one game, another, the first again: held back");
    assert.match(src, /function onWindowsChanged\(\) \{ if \(Object\.keys\(root\.opening\)\.length\) root\.opening = E\.openingAfter\(root\.opening, Niri\.windows\); \}/);
});

test("every program Sell starts goes through launchCommand", () => {
    const src = require("node:fs").readFileSync(require("node:path").join(__dirname, "../services/LoginEnv.qml"), "utf8");
    assert.match(src, /execDetached\(Object\.assign\(\{\}, spec, \{ command: E\.launchCommand\(spec\.command\), environment: root\.delta \}\)\)/);
});
