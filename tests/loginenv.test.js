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

// The environment was read at the shell's start, then again only after a launch: an app opened right after a
// login script changed (the dot installer's ~/.config/fish/conf.d/dotnet.fish) got the old one — Antigravity
// started without DOTNET_ROOT and C# Doctor found no SDK. A launch now waits for a fresh read when the last
// one is older than a minute (at most LAUNCH_WAIT ms; then the old one).
test("launchNow: a read under a minute old is used at once; an older one, or none, is read again first", () => {
    assert.equal(E.launchNow(1000, 1000 + 59999, false), true);
    assert.equal(E.launchNow(1000, 1000 + 60000, false), false);
    assert.equal(E.launchNow(0, 5000, false), false);           // never read
    assert.equal(E.launchNow(1000, 2000, true), false);         // a read under way: wait for it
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

test("launchEnv: the Game HUD's 'all' mode reaches apps the shell launches — the shell itself may predate SELL_FPS in niri's environment (Steam from the launcher, then its games, had no FPS)", () => {
    assert.deepEqual(E.launchEnv({ PATH: "/p" }, true, null), { PATH: "/p", SELL_FPS: "1" });
    assert.deepEqual(E.launchEnv({ SELL_FPS: "0" }, true, null), { SELL_FPS: "1" });
    // turned off: an inherited SELL_FPS=1 (shell started while 'all' was on) no longer passed on
    assert.deepEqual(E.launchEnv({}, false, "1"), { SELL_FPS: "0" });
    // per-game mode, nothing inherited: untouched (a Steam launch option still sets it per game)
    assert.deepEqual(E.launchEnv({ PATH: "/p" }, false, null), { PATH: "/p" });
    const d = { A: "1" };
    E.launchEnv(d, true, null);
    assert.deepEqual(d, { A: "1" });
});
